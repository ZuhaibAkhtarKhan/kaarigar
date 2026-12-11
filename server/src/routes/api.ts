import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.ts';
import { all, get, newId, now, run, tx, ACTIVE_STATUSES, type JobRow, type ProRow, type UserRow } from '../db.ts';
import { CATEGORIES, categoryByKey, cleanSkills, proCovers, taskByKey } from '../catalog.ts';
import {
  checkDevCode, issueToken, normalisePhone, phoneFromFirebase, requireAdmin, requireAuth, requireRole, sendDevCode, type AuthedRequest,
} from '../auth.ts';
import { issueTicket, readTicket } from '../tickets.ts';
import { bad, conflict, HttpError, notFound } from '../errors.ts';
import { distanceKm } from '../geo.ts';
import { parseJobText, type JobMedia } from '../services/ai.ts';
import { fairPrice } from '../services/pricing.ts';
import {
  ALLOWED_IMAGE_TYPES, CONTENT_TYPE, readImage, resolveFile, saveImage, saveVideo, sniffVideo, storedSize, usingS3,
} from '../services/storage.ts';
import { makePlayable, videoCopiesOn } from '../services/playable.ts';
import { geminiEnabled, geminiStatus } from '../services/gemini.ts';
import { readCardFront } from '../services/cardReader.ts';
import * as jobs from '../services/jobs.ts';
import { assertPlace, inPakistan, locations } from '../services/locations.ts';
import { geocode } from '../services/geocode.ts';
import { decideVerification, listVerifications, submitVerification, verificationImage } from '../services/verification.ts';
import { jobCard, jobView, meView, publicPro } from '../views.ts';

export const api = Router();

const me = (req: Request) => (req as AuthedRequest).user;
function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw bad(r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '));
  return r.data;
}
const price = z.coerce.number().int().min(100).max(1_000_000);
const lang = z.enum(['en', 'ur', 'roman']);
/** Links to files this app stored for jobs (never CNIC images). */
const photoPath = z.string().regex(/^\/files\/jobs\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, 'Not a photo uploaded here');
const videoPath = z.string().regex(/^\/files\/jobs\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(mp4|webm|mov|3gp)$/, 'Not a video uploaded here');

/** A simple per-person limit kept in memory: true once they have used `max` tries in the last hour. */
function overLimit(log: Map<string, number[]>, userId: string, max: number) {
  const hourAgo = Date.now() - 3_600_000;
  const recent = (log.get(userId) ?? []).filter((t) => t > hourAgo);
  if (recent.length >= max) return true;
  log.set(userId, [...recent, Date.now()]);
  return false;
}

// ---------------- Public ----------------

api.get('/health', async (_req, res) => {
  const ai = geminiStatus();
  res.json({
    ok: true,
    storage: usingS3() ? 's3' : 'local',
    videoCopies: await videoCopiesOn(),
    phoneAuth: config.firebaseEnabled ? 'firebase' : config.devLogin ? 'dev' : config.openLogin ? 'open' : 'off',
    ai: ai.enabled ? 'gemini' : 'off',
    aiModel: ai.model,
  });
});

/** What the browser needs to start: the Firebase web config (public by design) and which sign-in is on. */
api.get('/config', (_req, res) => {
  res.json({
    firebase: config.firebaseEnabled ? config.firebase : null,
    devLogin: config.devLogin,
    openLogin: config.openLogin && !config.devLogin,
    storage: usingS3() ? 's3' : 'local',
    ai: geminiEnabled(),
    maxVideoMb: config.maxVideoMb,
  });
});

api.get('/locations', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json(locations());
});

api.get('/geocode', async (req, res) => {
  const q = parse(z.object({
    province: z.string().min(2).max(60), district: z.string().max(80).optional(),
    city: z.string().max(80).optional(), locality: z.string().max(120).optional(),
  }), req.query);
  res.json(await geocode(q));
});

api.get('/catalog', (_req, res) => {
  res.json({
    categories: CATEGORIES.map((c) => ({
      key: c.key, icon: c.icon, name: c.name,
      tasks: c.tasks.map((t) => ({ key: t.key, name: t.name, fair: fairPrice(c.key, t.key) })),
    })),
    jobExpiryMinutes: config.jobExpiryMinutes,
  });
});

/** The latest reviews someone received, with the reviewer's first name only. */
function reviewsAbout(userId: string) {
  return all<{ stars: number; comment: string; tags: string; created_at: number; name: string }>(
    `SELECT r.stars, r.comment, r.tags, r.created_at, u.name FROM reviews r JOIN users u ON u.id = r.from_user
     WHERE r.to_user = ? ORDER BY r.created_at DESC LIMIT 20`, [userId],
  ).map((r) => ({ stars: r.stars, comment: r.comment, tags: JSON.parse(r.tags) as string[], at: r.created_at, by: r.name.split(' ')[0] }));
}

api.get('/public/pros/:id', (req, res) => {
  const pro = publicPro(req.params.id);
  if (!pro) throw notFound('Profile not found');
  res.json({ pro, reviews: reviewsAbout(pro.id) });
});

// ---------------- Auth ----------------
// 1. Prove the phone number (Firebase SMS, or the console code in development).
// 2. Known number: log in. New number: a short-lived ticket lets them finish signing up.

const addressSchema = z.object({
  province: z.string().min(2).max(60),
  district: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  locality: z.string().trim().min(2, 'Please write your area, mohalla or sector').max(120),
  addressLine: z.string().trim().max(200).default(''),
  landmark: z.string().trim().max(120).default(''),
  lat: z.number(),
  lng: z.number(),
});
type AddressIn = z.infer<typeof addressSchema>;
function checkAddress(a: AddressIn) {
  assertPlace(a.province, a.district, a.city);
  if (!inPakistan(a.lat, a.lng)) throw bad('The map pin must be inside Pakistan');
}

function afterPhoneProof(phone: string) {
  const user = get<UserRow>('SELECT * FROM users WHERE phone = ?', [phone]);
  if (user) return { token: issueToken(user.id), user: meView(user) };
  return { needsProfile: true, ticket: issueTicket(phone), phone };
}

api.post('/auth/firebase', async (req, res) => {
  const { idToken } = parse(z.object({ idToken: z.string().min(20).max(4096) }), req.body);
  res.json(afterPhoneProof(await phoneFromFirebase(idToken)));
});

// Open sign-in (no Firebase): the number is taken as given, no code.
api.post('/auth/open', (req, res) => {
  if (!config.openLogin) throw new HttpError(404, 'Not found');
  const phone = normalisePhone(parse(z.object({ phone: z.string() }), req.body).phone);
  if (!phone) throw bad('Enter a Pakistani mobile number like 0300 1234567');
  res.json(afterPhoneProof(phone));
});

api.post('/auth/dev/send', (req, res) => {
  const phone = normalisePhone(parse(z.object({ phone: z.string() }), req.body).phone);
  if (!phone) throw bad('Enter a Pakistani mobile number like 0300 1234567');
  sendDevCode(phone);
  res.json({ ok: true });
});

api.post('/auth/dev/verify', (req, res) => {
  const body = parse(z.object({ phone: z.string(), code: z.string().trim() }), req.body);
  const phone = normalisePhone(body.phone);
  if (!phone) throw bad('Enter a Pakistani mobile number like 0300 1234567');
  checkDevCode(phone, body.code);
  res.json(afterPhoneProof(phone));
});

api.post('/auth/register', (req, res) => {
  const body = parse(z.object({
    ticket: z.string(),
    name: z.string().trim().min(2).max(60),
    role: z.enum(['customer', 'pro']),
    lang: lang.default('roman'),
    skills: z.array(z.string()).optional(),
    tasks: z.array(z.string()).optional(),
    address: addressSchema,
  }), req.body);
  const phone = readTicket(body.ticket);
  if (!phone) throw bad('Your verification expired. Please verify your number again.');
  checkAddress(body.address);
  if (get('SELECT 1 FROM users WHERE phone = ?', [phone])) throw conflict('This number already has an account. Please log in.');
  const { skills, tasks } = cleanSkills(body.skills ?? [], body.tasks);
  if (body.role === 'pro' && skills.length === 0) throw bad('Pick at least one skill');
  const a = body.address;
  const id = newId('usr');
  tx(() => {
    run(`INSERT INTO users (id, phone, name, role, lang, province, district, city, locality, address_line, landmark, lat, lng, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, phone, body.name, body.role, body.lang, a.province, a.district, a.city, a.locality, a.addressLine, a.landmark, a.lat, a.lng, now()]);
    // Handymen start offline and unverified: they must pass the CNIC check first.
    if (body.role === 'pro') run('INSERT INTO pro_profiles (user_id, skills, tasks, online) VALUES (?,?,?,0)', [id, JSON.stringify(skills), JSON.stringify(tasks)]);
  });
  const user = get<UserRow>('SELECT * FROM users WHERE id = ?', [id])!;
  res.status(201).json({ token: issueToken(user.id), user: meView(user) });
});

// Everything below needs a logged-in user.
api.use(requireAuth);

/** A customer's record as handymen see it: rating, reviews, how many jobs they posted and finished. Never the address. */
api.get('/customers/:id', (req, res) => {
  const u = get<UserRow>("SELECT * FROM users WHERE id = ? AND role = 'customer'", [req.params.id]);
  if (!u) throw notFound('Profile not found');
  const n = get<{ posted: number; done: number; cancelled: number }>(
    `SELECT COUNT(*) AS posted,
            COALESCE(SUM(CASE WHEN status IN ('completed', 'paid') THEN 1 ELSE 0 END), 0) AS done,
            COALESCE(SUM(CASE WHEN status = 'cancelled' AND cancelled_by = 'customer' AND pro_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS cancelled
     FROM jobs WHERE customer_id = ?`, [u.id])!;
  res.json({
    customer: {
      id: u.id, name: u.name, area: u.city ?? null, rating: u.rating_avg, ratingCount: u.rating_count,
      jobsPosted: n.posted, jobsDone: n.done, cancelledAfterHire: n.cancelled, memberSince: u.created_at,
    },
    reviews: reviewsAbout(u.id),
  });
});

api.get('/me', (req, res) => {
  res.json(meView(me(req)));
});

api.patch('/me', (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2).max(60).optional(),
    lang: lang.optional(),
    address: addressSchema.optional(),
  }), req.body);
  const u = me(req);
  if (body.name && u.role === 'pro' && get('SELECT 1 FROM pro_profiles WHERE user_id = ? AND cnic_verified = 1', [u.id]) && body.name !== u.name) {
    throw bad('Your name comes from your verified CNIC and cannot be changed here');
  }
  const a = body.address;
  if (a) checkAddress(a);
  run(`UPDATE users SET name = ?, lang = ?, province = ?, district = ?, city = ?, locality = ?, address_line = ?, landmark = ?, lat = ?, lng = ?
       WHERE id = ?`, [
    body.name ?? u.name, body.lang ?? u.lang,
    a?.province ?? u.province, a?.district ?? u.district, a?.city ?? u.city, a?.locality ?? u.locality,
    a?.addressLine ?? u.address_line, a?.landmark ?? u.landmark, a?.lat ?? u.lat, a?.lng ?? u.lng, u.id,
  ]);
  res.json(meView(get<UserRow>('SELECT * FROM users WHERE id = ?', [u.id])!));
});

api.patch('/me/pro', requireRole('pro'), (req, res) => {
  const body = parse(z.object({
    skills: z.array(z.string()).optional(),
    tasks: z.array(z.string()).optional(),
    bio: z.string().max(300).optional(),
    experienceYears: z.number().int().min(0).max(60).optional(),
    radiusKm: z.number().min(1).max(50).optional(),
    online: z.boolean().optional(),
  }), req.body);
  const u = me(req);
  const p = get<ProRow>('SELECT * FROM pro_profiles WHERE user_id = ?', [u.id])!;
  const { skills, tasks } = cleanSkills(body.skills ?? JSON.parse(p.skills), body.tasks ?? JSON.parse(p.tasks));
  if ((body.skills || body.tasks) && !skills.length) throw bad('Pick at least one skill');
  if (body.online && !p.cnic_verified) throw conflict('Your CNIC must be verified before you can go online');
  run('UPDATE pro_profiles SET skills = ?, tasks = ?, bio = ?, experience_years = ?, radius_km = ?, online = ? WHERE user_id = ?', [
    JSON.stringify(skills), JSON.stringify(tasks), body.bio ?? p.bio, body.experienceYears ?? p.experience_years,
    body.radiusKm ?? p.radius_km, body.online === undefined ? p.online : Number(body.online), u.id,
  ]);
  res.json(meView(u));
});

/** The handyman's business at a glance: earnings, jobs, rating, trend. */
api.get('/me/stats', requireRole('pro'), (req, res) => {
  const u = me(req);
  const done = all<JobRow>(`SELECT * FROM jobs WHERE pro_id = ? AND status = 'completed' ORDER BY completed_at DESC`, [u.id]);
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const t0 = dayStart.getTime();
  const sum = (from: number) => done.filter((j) => (j.completed_at ?? 0) >= from).reduce((s, j) => s + (j.final_amount ?? 0), 0);
  const count = (from: number) => done.filter((j) => (j.completed_at ?? 0) >= from).length;
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = t0 - (6 - i) * 86_400_000;
    const to = from + 86_400_000;
    const js = done.filter((j) => (j.completed_at ?? 0) >= from && (j.completed_at ?? 0) < to);
    return { day: from, amount: js.reduce((s, j) => s + (j.final_amount ?? 0), 0), jobs: js.length };
  });
  const offers = get<{ n: number; won: number }>(`SELECT COUNT(*) n, SUM(status = 'accepted') won FROM offers WHERE pro_id = ?`, [u.id])!;
  const unpaid = done.filter((j) => !j.paid_at && (j.final_amount ?? 0) > 0);
  const byCategory = Object.entries(done.reduce<Record<string, number>>((acc, j) => {
    acc[j.category] = (acc[j.category] ?? 0) + (j.final_amount ?? 0); return acc;
  }, {})).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  const reviews = all<{ stars: number; comment: string; tags: string; created_at: number; name: string }>(
    `SELECT r.stars, r.comment, r.tags, r.created_at, u.name FROM reviews r JOIN users u ON u.id = r.from_user
     WHERE r.to_user = ? ORDER BY r.created_at DESC LIMIT 5`, [u.id]);
  res.json({
    today: { amount: sum(t0), jobs: count(t0) },
    week: { amount: sum(t0 - 6 * 86_400_000), jobs: count(t0 - 6 * 86_400_000) },
    month: { amount: sum(t0 - 29 * 86_400_000), jobs: count(t0 - 29 * 86_400_000) },
    allTime: { amount: sum(0), jobs: done.length },
    days,
    winRate: offers.n ? Math.round(((offers.won ?? 0) / offers.n) * 100) : null,
    unpaid: unpaid.map((j) => ({ id: j.id, title: { en: j.title_en, ur: j.title_ur, roman: j.title_roman }, amount: j.final_amount, completedAt: j.completed_at })),
    byCategory,
    rating: u.rating_avg,
    ratingCount: u.rating_count,
    reviews: reviews.map((r) => ({ stars: r.stars, comment: r.comment, tags: JSON.parse(r.tags), at: r.created_at, by: r.name.split(' ')[0] })),
  });
});

// ---------------- Understanding the request + pricing ----------------

api.post('/ai/parse', async (req, res) => {
  const { text, photoUrl, videoUrl, videoPosterUrl } = parse(z.object({
    text: z.string().trim().max(1000).default(''),
    photoUrl: photoPath.nullish(),
    videoUrl: videoPath.nullish(),
    videoPosterUrl: photoPath.nullish(),
  }), req.body);
  if (text.length < 3 && !photoUrl && !videoUrl) throw bad('Describe the problem, or add a photo or video');
  const media = geminiEnabled() ? await mediaForGemini(photoUrl, videoUrl, videoPosterUrl) : {};
  const parsed = await parseJobText(text, media);
  const t = taskByKey(parsed.taskKey);
  res.json({ ...parsed, fair: fairPrice(parsed.category, parsed.taskKey), taskName: t?.task.name ?? null });
});

/** Gemini takes at most 20 MB per request, and base64 makes files a third bigger. */
const INLINE_MEDIA_BYTES = 14_000_000;
const GEMINI_VIDEO_TYPE: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/mov', '3gp': 'video/3gpp' };

/**
 * The job's photo and video, read back from storage for Gemini, with the
 * video's still frame (sent instead of a video too big to send whole, or one
 * Gemini can't use). A missing file is skipped.
 */
async function mediaForGemini(photoUrl?: string | null, videoUrl?: string | null, posterUrl?: string | null): Promise<JobMedia> {
  const keyOf = (url: string) => url.slice('/files/'.length);
  const read = (url: string, types: Record<string, string>) =>
    readImage(keyOf(url)).then((data) => ({ data, mime: types[url.split('.').pop()!] })).catch(() => undefined);
  const media: JobMedia = {};
  if (photoUrl) media.photo = await read(photoUrl, CONTENT_TYPE);
  if (videoUrl) {
    const size = await storedSize(keyOf(videoUrl)).catch(() => Infinity);
    if (size + (media.photo?.data.length ?? 0) <= INLINE_MEDIA_BYTES) media.video = await read(videoUrl, GEMINI_VIDEO_TYPE);
    if (posterUrl) media.videoFrame = await read(posterUrl, CONTENT_TYPE);
  }
  return media;
}

api.get('/price', (req, res) => {
  const q = parse(z.object({ category: z.string(), task: z.string().optional() }), req.query);
  if (!categoryByKey(q.category)) throw bad('Unknown service type');
  res.json(fairPrice(q.category, q.task));
});

// ---------------- Photos ----------------

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED_IMAGE_TYPES.includes(file.mimetype)),
});
api.post('/uploads', upload.single('file'), async (req, res) => {
  if (!req.file) throw bad('Please choose a JPG, PNG or WEBP photo under 6 MB');
  res.json({ url: await saveImage(req.file.buffer, req.file.mimetype) });
});

// ---------------- Videos ----------------

/**
 * A short video of the problem, with a still frame the phone took from it.
 * Videos are written to a temp file as they arrive (never held in memory), then
 * streamed to S3. What the file really is comes from its first bytes.
 */
const videoUpload = multer({
  dest: config.tmpDir,
  limits: { fileSize: config.maxVideoMb * 1024 * 1024, files: 2, fields: 5 },
  // Some phones send videos as application/octet-stream; the bytes are checked below.
  fileFilter: (_req, file, cb) => cb(null, file.fieldname === 'video' || ALLOWED_IMAGE_TYPES.includes(file.mimetype)),
});
const videoUploads = new Map<string, number[]>();
function videoQuota(req: Request, _res: Response, next: NextFunction) {
  if (overLimit(videoUploads, me(req).id, 20)) throw new HttpError(429, 'Too many videos in the last hour. Please try again later.');
  next();
}
async function firstBytes(file: string, n = 16) {
  const fh = await fs.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}
api.post('/uploads/video', requireRole('customer'), videoQuota,
  videoUpload.fields([{ name: 'video', maxCount: 1 }, { name: 'poster', maxCount: 1 }]), async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const video = files?.video?.[0];
    const poster = files?.poster?.[0];
    try {
      if (!video) throw bad(`Please choose a video under ${config.maxVideoMb} MB`);
      const ext = sniffVideo(await firstBytes(video.path));
      if (!ext) throw bad('That file is not a video we can use. Please record an MP4 or WebM video.');
      const url = await saveVideo(video.path, ext);
      if (await videoCopiesOn()) {
        // A copy every phone can play is made in the background (see services/playable.ts).
        if (usingS3()) {
          const keep = path.join(config.tmpDir, `${crypto.randomUUID()}.${ext}`);
          await fs.rename(video.path, keep);
          makePlayable(keep, ext, url, true);
        } else {
          const local = await resolveFile(url.slice('/files/'.length));
          if (local && 'file' in local) makePlayable(local.file, ext, url, false);
        }
      }
      const posterUrl = poster && poster.size <= 3 * 1024 * 1024 ? await saveImage(await fs.readFile(poster.path), poster.mimetype) : null;
      res.status(201).json({ url, posterUrl, sizeMb: Math.round((video.size / 1048576) * 10) / 10 });
    } finally {
      // The temp files are gone after this, whether or not the upload worked.
      await Promise.all([video, poster].map((f) => f && fs.rm(f.path, { force: true })));
    }
  });

// ---------------- CNIC verification (handymen) ----------------

const idUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED_IMAGE_TYPES.includes(file.mimetype)),
});
api.post('/verification', requireRole('pro'), idUpload.fields([{ name: 'front', maxCount: 1 }, { name: 'back', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]), async (req, res) => {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const front = files?.front?.[0];
  const back = files?.back?.[0];
  const selfie = files?.selfie?.[0];
  if (!front || !back || !selfie) throw bad('Please add photos of the front and back of your CNIC, and a selfie (JPG, PNG or WEBP, under 8 MB)');
  const body = parse(z.object({
    cnic: z.string().min(13).max(15),
    fullName: z.string().trim().min(3).max(80),
    fatherName: z.string().trim().min(3).max(80),
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD'),
  }), req.body);
  await submitVerification(me(req), {
    ...body,
    front: { data: front.buffer, mime: front.mimetype },
    back: { data: back.buffer, mime: back.mimetype },
    selfie: { data: selfie.buffer, mime: selfie.mimetype },
  });
  res.status(201).json(meView(me(req)));
});

/** Gemini reads the card front so the form fills itself. The photo is not stored here. */
const cardReads = new Map<string, number[]>();
api.post('/verification/read-card', requireRole('pro'), idUpload.single('front'), async (req, res) => {
  if (!geminiEnabled()) throw notFound('Automatic card reading is not switched on');
  if (!req.file) throw bad('Please add a photo of the front of your CNIC');
  if (overLimit(cardReads, me(req).id, 10)) throw new HttpError(429, 'Too many tries. Please type the details.');
  try {
    const card = await readCardFront({ data: req.file.buffer, mime: req.file.mimetype });
    res.json({ isCnicFront: card.isCnicFront, cnic: card.cnic, fullName: card.name, fatherName: card.fatherName, dob: card.dob, expiry: card.expiry });
  } catch (e) {
    console.warn('[gemini] card reading failed:', (e as Error).message);
    throw new HttpError(503, 'Could not read the card right now. Please type the details.');
  }
});

// ---------------- Reviewers ----------------

api.get('/admin/verifications', requireAdmin, (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['pending', 'approved', 'rejected']).default('pending') }), req.query);
  res.json(listVerifications(status));
});
api.get('/admin/verifications/:id/image/:which', requireAdmin, async (req, res) => {
  const which = parse(z.enum(['front', 'back', 'selfie']), req.params.which);
  const img = await verificationImage(req.params.id as string, which);
  res.set('Cache-Control', 'private, no-store');
  res.type(CONTENT_TYPE[img.ext] ?? 'application/octet-stream').send(img.data);
});
api.post('/admin/verifications/:id/decide', requireAdmin, (req, res) => {
  const body = parse(z.object({ approve: z.boolean(), reason: z.string().max(300).default('') }), req.body);
  decideVerification(me(req), req.params.id as string, body.approve, body.reason);
  res.json({ ok: true });
});

// ---------------- Jobs ----------------

const newJobSchema = z.object({
  category: z.string(),
  taskKey: z.string().nullish(),
  title: z.object({ en: z.string().min(2).max(80), ur: z.string().min(1).max(80), roman: z.string().min(2).max(80) }).nullish(),
  description: z.string().max(1000).default(''),
  photoUrl: photoPath.nullish(),
  videoUrl: videoPath.nullish(),
  videoPosterUrl: photoPath.nullish(),
  address: addressSchema,
  timing: z.enum(['now', 'today', 'tomorrow', 'flexible']),
  offerPrice: price,
  saveAddress: z.boolean().default(false),
});

api.post('/jobs', requireRole('customer'), (req, res) => {
  const input = parse(newJobSchema, req.body);
  checkAddress(input.address);
  const u = me(req);
  const job = jobs.createJob(u, input);
  if (input.saveAddress || !u.city) {
    const a = input.address;
    run(`UPDATE users SET province = ?, district = ?, city = ?, locality = ?, address_line = ?, landmark = ?, lat = ?, lng = ? WHERE id = ?`,
      [a.province, a.district, a.city, a.locality, a.addressLine, a.landmark, a.lat, a.lng, u.id]);
  }
  res.status(201).json(jobView(job, u));
});

/** Customer: my requests. Handyman: jobs I'm hired for. */
api.get('/jobs/mine', (req, res) => {
  const u = me(req);
  const rows = u.role === 'customer'
    ? all<JobRow>('SELECT * FROM jobs WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100', [u.id])
    : all<JobRow>('SELECT * FROM jobs WHERE pro_id = ? ORDER BY updated_at DESC LIMIT 100', [u.id]);
  res.json(rows.map((j) => jobCard(j, u)));
});

/** Handyman: open requests near me that match my skills. */
api.get('/jobs/feed', requireRole('pro'), (req, res) => {
  const u = me(req);
  const p = get<ProRow>('SELECT * FROM pro_profiles WHERE user_id = ?', [u.id])!;
  const skills = JSON.parse(p.skills) as string[];
  if (!p.cnic_verified) {
    res.json({ online: false, verified: false, radiusKm: p.radius_km, skills, jobs: [], activeJobId: null });
    return;
  }
  const open = all<JobRow>(`SELECT * FROM jobs WHERE status = 'open' ORDER BY created_at DESC LIMIT 300`);
  const feed = open
    .filter((j) => proCovers(p, j) && j.customer_id !== u.id)
    .filter((j) => u.lat == null || u.lng == null || distanceKm(u.lat, u.lng, j.lat, j.lng) <= p.radius_km)
    .map((j) => jobCard(j, u))
    .filter((c) => c.myOffer?.status !== 'declined');
  const active = get<JobRow>(`SELECT * FROM jobs WHERE pro_id = ? AND status IN (${ACTIVE_STATUSES.map(() => '?').join(',')}) LIMIT 1`, [u.id, ...ACTIVE_STATUSES]);
  res.json({ online: Boolean(p.online), verified: true, radiusKm: p.radius_km, skills, jobs: feed, activeJobId: active?.id ?? null });
});

api.get('/jobs/:id', (req, res) => {
  const u = me(req);
  const job = jobs.getJob(req.params.id as string);
  if (u.role === 'customer' && job.customer_id !== u.id) throw notFound('Job not found');
  if (u.role === 'pro' && job.pro_id !== u.id && job.status !== 'open' && !get('SELECT 1 FROM offers WHERE job_id = ? AND pro_id = ?', [job.id, u.id])) {
    throw notFound('This job is no longer available');
  }
  res.json(jobView(job, u));
});

const id = (req: Request) => req.params.id as string;
const ok = { ok: true };

api.post('/jobs/:id/raise', requireRole('customer'), (req, res) => {
  jobs.raiseOffer(me(req), id(req), parse(z.object({ offerPrice: price }), req.body).offerPrice);
  res.json(ok);
});
api.post('/jobs/:id/cancel', (req, res) => {
  jobs.cancelJob(me(req), id(req), parse(z.object({ reason: z.string().max(200).default('') }), req.body).reason);
  res.json(ok);
});
api.post('/jobs/:id/offers', requireRole('pro'), (req, res) => {
  const body = parse(z.object({ price, etaMin: z.coerce.number().int().min(5).max(24 * 60), note: z.string().max(200).optional() }), req.body);
  jobs.makeOffer(me(req), id(req), body);
  res.json(ok);
});
api.post('/jobs/:id/offers/withdraw', requireRole('pro'), (req, res) => {
  jobs.withdrawOffer(me(req), id(req));
  res.json(ok);
});
api.post('/jobs/:id/offers/:offerId/accept', requireRole('customer'), (req, res) => {
  const job = jobs.acceptOffer(me(req), id(req), req.params.offerId as string);
  res.json(jobView(job, me(req)));
});
api.post('/jobs/:id/offers/:offerId/decline', requireRole('customer'), (req, res) => {
  jobs.declineOffer(me(req), id(req), req.params.offerId as string);
  res.json(ok);
});
api.post('/jobs/:id/status', requireRole('pro'), (req, res) => {
  jobs.advanceStatus(me(req), id(req), parse(z.object({ status: z.enum(['on_the_way', 'arrived']) }), req.body).status);
  res.json(ok);
});
api.post('/jobs/:id/start', requireRole('pro'), (req, res) => {
  jobs.startWork(me(req), id(req));
  res.json(ok);
});
api.post('/jobs/:id/extras', requireRole('pro'), (req, res) => {
  const body = parse(z.object({ amount: z.coerce.number().int().min(50).max(500_000), reason: z.string().trim().min(3).max(200), photoUrl: photoPath.nullish() }), req.body);
  res.json({ id: jobs.requestExtra(me(req), id(req), body) });
});
api.post('/jobs/:id/extras/:extraId/decide', requireRole('customer'), (req, res) => {
  jobs.decideExtra(me(req), id(req), req.params.extraId as string, parse(z.object({ approve: z.boolean() }), req.body).approve);
  res.json(ok);
});
api.post('/jobs/:id/complete', requireRole('pro'), (req, res) => {
  jobs.completeJob(me(req), id(req));
  res.json(ok);
});
api.post('/jobs/:id/paid', requireRole('pro'), (req, res) => {
  jobs.markPaid(me(req), id(req), parse(z.object({ method: z.enum(jobs.PAYMENT_METHODS) }), req.body).method);
  res.json(ok);
});
api.post('/jobs/:id/review', (req, res) => {
  const body = parse(z.object({ stars: z.number().int().min(1).max(5), tags: z.array(z.string().max(40)).max(6).default([]), comment: z.string().max(500).default('') }), req.body);
  jobs.review(me(req), id(req), body);
  res.json(ok);
});
api.post('/jobs/:id/messages', (req, res) => {
  jobs.sendMessage(me(req), id(req), parse(z.object({ text: z.string().trim().min(1).max(500) }), req.body).text);
  res.json(ok);
});

api.use((_req, _res) => {
  throw conflict('Unknown API route');
});
