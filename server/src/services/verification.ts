import path from 'node:path';
import fs from 'node:fs';
import { createWorker, type Worker } from 'tesseract.js';
import { config } from '../config.ts';
import { all, get, newId, now, run, tx, type UserRow, type VerificationRow } from '../db.ts';
import { bad, conflict, notFound } from '../errors.ts';
import { notifyUsers } from '../realtime.ts';
import { CONTENT_TYPE, readImage, saveIdentityImage } from './storage.ts';
import { geminiEnabled } from './gemini.ts';
import { readIdentity } from './cardReader.ts';

/**
 * Handyman identity check, in two layers:
 *
 * 1. Automatic checks the moment the CNIC is submitted: number format, age 18+,
 *    the same CNIC not already used by another account. Then, in the background,
 *    the card is read: by Google Gemini if configured (number, name, father's
 *    name, date of birth, expiry, whether the photos look like a real CNIC, and
 *    whether the selfie face matches the card photo), otherwise by on-server OCR
 *    (number, name, date of birth). The server compares what was read with what
 *    was typed.
 * 2. A person (a reviewer listed in ADMIN_PHONES) looks at the card, the selfie
 *    and the automatic checks, then approves or rejects with a reason. The app
 *    never rejects anyone on its own: mismatches are only flagged.
 *
 * Until approved, a handyman cannot see the job feed or send offers.
 */

export const CNIC_RE = /^\d{5}-\d{7}-\d$/;

/** First digit of a CNIC is the region of the issuing office. Shown as a hint only. */
const REGION_BY_DIGIT: Record<string, string> = {
  '1': 'Khyber Pakhtunkhwa', '2': 'FATA (now Khyber Pakhtunkhwa)', '3': 'Punjab', '4': 'Sindh',
  '5': 'Balochistan', '6': 'Islamabad Capital Territory', '7': 'Gilgit-Baltistan',
};

export interface Checks {
  format: boolean;
  age: number | null;
  adult: boolean;
  duplicate: boolean;
  cnicRegion: string | null;
  ocr: {
    status: 'pending' | 'done' | 'failed';
    /** Who read the card: Gemini, or on-server OCR (tesseract). */
    engine?: 'gemini' | 'ocr';
    model?: string;
    cnicFound?: string | null;
    cnicMatch?: boolean;
    nameMatch?: boolean;
    dobMatch?: boolean;
    // Gemini only
    nameFound?: string | null;
    fatherFound?: string | null;
    fatherMatch?: boolean;
    dobFound?: string | null;
    expiry?: string | null;
    notExpired?: boolean;
    /** Front and back both look like a Pakistani CNIC. */
    isCard?: boolean;
    selfieWithCard?: boolean;
    faceMatch?: 'same' | 'different' | 'unclear';
    concerns?: string[];
    error?: string;
    /** Why Gemini's reading was not used, when OCR stepped in. */
    aiError?: string;
  };
}

export function normaliseCnic(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  return d.length === 13 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : null;
}

function ageOn(dob: string, at = new Date()): number | null {
  const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = at.getFullYear() - y;
  if (at.getMonth() + 1 < mo || (at.getMonth() + 1 === mo && at.getDate() < d)) age--;
  return age;
}

export interface SubmitInput {
  cnic: string;
  fullName: string;
  fatherName: string;
  dob: string; // YYYY-MM-DD
  front: { data: Buffer; mime: string };
  back: { data: Buffer; mime: string };
  selfie: { data: Buffer; mime: string };
}

export async function submitVerification(user: UserRow, input: SubmitInput) {
  if (user.role !== 'pro') throw bad('Only handymen need CNIC verification');
  const cnic = normaliseCnic(input.cnic);
  if (!cnic || !CNIC_RE.test(cnic)) throw bad('CNIC must be 13 digits, like 35202-1234567-1');
  const age = ageOn(input.dob);
  if (age == null || age > 100) throw bad('Please enter a valid date of birth');
  if (age < 18) throw bad('You must be at least 18 years old to work on Kaarigar');

  const latest = get<VerificationRow>('SELECT * FROM verifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [user.id]);
  if (latest?.status === 'pending') throw conflict('Your CNIC is already being reviewed');
  if (latest?.status === 'approved') throw conflict('Your CNIC is already verified');
  const taken = get(`SELECT 1 FROM verifications WHERE cnic = ? AND user_id != ? AND status IN ('pending','approved')`, [cnic, user.id]);
  if (taken) throw conflict('This CNIC is already registered with another account. Contact support if this is a mistake.');

  const [frontKey, backKey, selfieKey] = await Promise.all([
    saveIdentityImage(input.front.data, input.front.mime),
    saveIdentityImage(input.back.data, input.back.mime),
    saveIdentityImage(input.selfie.data, input.selfie.mime),
  ]);
  const checks: Checks = {
    format: true,
    age,
    adult: age >= 18,
    duplicate: false,
    cnicRegion: REGION_BY_DIGIT[cnic[0]] ?? null,
    ocr: { status: 'pending' },
  };
  const id = newId('ver');
  run(
    `INSERT INTO verifications (id, user_id, cnic, full_name, father_name, dob, front_key, back_key, selfie_key, status, checks, created_at)
     VALUES (?,?,?,?,?,?,?,?,?, 'pending', ?, ?)`,
    [id, user.id, cnic, input.fullName.trim(), input.fatherName.trim(), input.dob, frontKey, backKey, selfieKey, JSON.stringify(checks), now()],
  );
  queueOcr(id);
  notifyAdmins();
  return id;
}

/* ---------- OCR (one card at a time; it is CPU heavy) ---------- */

let worker: Promise<Worker> | null = null;
function ocrWorker() {
  if (!worker) {
    const cachePath = path.join(config.dataDir, 'ocr-cache');
    fs.mkdirSync(cachePath, { recursive: true });
    worker = createWorker('eng', 1, { cachePath });
    worker.catch(() => { worker = null; });
  }
  return worker;
}

let queue: Promise<void> = Promise.resolve();
function queueOcr(verificationId: string) {
  queue = queue.then(() => readCard(verificationId)).catch((err) => console.warn('[card check]', (err as Error).message));
}

const digitsOnly = (s: string) => s.replace(/\D/g, '');
const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);

/** Edit distance, to forgive OCR slips like q→g or l→1 in names. */
function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}
const nameWordOnCard = (w: string, cardWords: string[]) => cardWords.some((c) => c === w || (w.length >= 4 && editDistance(w, c) <= 1));

/** Same name both ways (forgiving one-letter slips), so "Kamran" alone does not match "Kamran Ali". */
function sameName(typed: string, onCard: string | null) {
  if (!onCard) return false;
  const a = words(typed);
  const b = words(onCard);
  return a.length > 0 && a.every((w) => nameWordOnCard(w, b)) && b.every((w) => nameWordOnCard(w, a));
}

async function readCard(id: string) {
  const v = get<VerificationRow>('SELECT * FROM verifications WHERE id = ?', [id]);
  if (!v) return;
  const checks = JSON.parse(v.checks) as Checks;
  let aiError: string | undefined;
  if (geminiEnabled()) {
    try {
      checks.ocr = await geminiCheck(v);
    } catch (err) {
      aiError = (err as Error).message.slice(0, 200);
      console.warn('[gemini] CNIC check fell back to OCR:', aiError);
    }
  }
  if (checks.ocr.status !== 'done') checks.ocr = { ...(await ocrCheck(v)), ...(aiError ? { aiError } : {}) };
  run('UPDATE verifications SET checks = ? WHERE id = ?', [JSON.stringify(checks), id]);
  notifyAdmins();
}

async function geminiCheck(v: VerificationRow): Promise<Checks['ocr']> {
  const image = async (key: string) => ({ data: await readImage(key), mime: CONTENT_TYPE[key.split('.').pop()!] ?? 'image/jpeg' });
  const [front, back, selfie] = await Promise.all([image(v.front_key), image(v.back_key), image(v.selfie_key)]);
  const r = await readIdentity(front, back, selfie);
  const today = new Date().toISOString().slice(0, 10);
  return {
    status: 'done',
    engine: 'gemini',
    model: r.model,
    cnicFound: r.front.cnic ?? r.back.cnic,
    cnicMatch: r.front.cnic === v.cnic || r.back.cnic === v.cnic,
    nameFound: r.front.name,
    nameMatch: sameName(v.full_name, r.front.name),
    fatherFound: r.front.fatherName,
    fatherMatch: sameName(v.father_name, r.front.fatherName),
    dobFound: r.front.dob,
    dobMatch: r.front.dob === v.dob,
    expiry: r.front.expiry,
    ...(r.front.expiry ? { notExpired: r.front.expiry === 'lifetime' || r.front.expiry >= today } : {}),
    isCard: r.front.isCnicFront && r.back.isCnicBack,
    selfieWithCard: r.selfie.faceVisible && r.selfie.holdingCard,
    faceMatch: r.selfie.faceMatch,
    concerns: r.concerns,
  };
}

async function ocrCheck(v: VerificationRow): Promise<Checks['ocr']> {
  try {
    const w = await ocrWorker();
    const texts: string[] = [];
    for (const key of [v.front_key, v.back_key]) {
      const { data } = await w.recognize(await readImage(key));
      texts.push(data.text);
    }
    const text = texts.join('\n');
    // CNIC numbers print as 12345-1234567-1; OCR often drops or garbles the dashes.
    const found = [...text.matchAll(/\d{5}\s*[-–—]?\s*\d{7}\s*[-–—]?\s*\d/g)].map((m) => digitsOnly(m[0]));
    const want = digitsOnly(v.cnic);
    const nameWords = words(v.full_name);
    const textWords = words(text);
    const [y, m, d] = v.dob.split('-');
    return {
      status: 'done',
      engine: 'ocr',
      cnicFound: found[0] ? normaliseCnic(found[0]) : null,
      cnicMatch: found.includes(want),
      nameMatch: nameWords.length > 0 && nameWords.every((n) => nameWordOnCard(n, textWords)),
      // Cards print dates as DD.MM.YYYY.
      dobMatch: new RegExp(`${d}\\s*[./-]\\s*${m}\\s*[./-]\\s*${y}`).test(text),
    };
  } catch (err) {
    return { status: 'failed', error: (err as Error).message.slice(0, 200) };
  }
}

/** On restart, finish OCR for anything left pending. */
export function resumeOcr() {
  for (const v of all<VerificationRow>(`SELECT * FROM verifications WHERE status = 'pending'`)) {
    if ((JSON.parse(v.checks) as Checks).ocr.status === 'pending') queueOcr(v.id);
  }
}

/* ---------- Reviewer side ---------- */

function notifyAdmins() {
  if (config.adminPhones.length === 0) return;
  const ids = all<{ id: string }>(`SELECT id FROM users WHERE phone IN (${config.adminPhones.map(() => '?').join(',')})`, config.adminPhones);
  notifyUsers(ids.map((r) => r.id), 'verifications:changed', {});
}

export function listVerifications(status: 'pending' | 'approved' | 'rejected') {
  const rows = all<VerificationRow & { phone: string; account_name: string; user_city: string | null }>(
    `SELECT v.*, u.phone, u.name account_name, u.city user_city FROM verifications v JOIN users u ON u.id = v.user_id
     WHERE v.status = ? ORDER BY v.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 100`,
    [status],
  );
  return rows.map((v) => ({
    id: v.id,
    userId: v.user_id,
    phone: v.phone,
    accountName: v.account_name,
    city: v.user_city,
    cnic: v.cnic,
    fullName: v.full_name,
    fatherName: v.father_name,
    dob: v.dob,
    status: v.status,
    checks: JSON.parse(v.checks) as Checks,
    reason: v.reason,
    createdAt: v.created_at,
    reviewedAt: v.reviewed_at,
    images: { front: `/api/admin/verifications/${v.id}/image/front`, back: `/api/admin/verifications/${v.id}/image/back`, selfie: `/api/admin/verifications/${v.id}/image/selfie` },
  }));
}

export async function verificationImage(id: string, which: 'front' | 'back' | 'selfie') {
  const v = get<VerificationRow>('SELECT * FROM verifications WHERE id = ?', [id]);
  if (!v) throw notFound('Not found');
  const key = which === 'front' ? v.front_key : which === 'back' ? v.back_key : v.selfie_key;
  return { data: await readImage(key), ext: key.split('.').pop()! };
}

/** A person decides. Rejection always carries a reason the handyman will see. */
export function decideVerification(reviewer: UserRow, id: string, approve: boolean, reason: string) {
  if (!approve && reason.trim().length < 5) throw bad('Please write a reason the handyman will understand');
  const v = tx(() => {
    const v = get<VerificationRow>('SELECT * FROM verifications WHERE id = ?', [id]);
    if (!v) throw notFound('Not found');
    if (v.status !== 'pending') throw conflict('Already decided');
    if (approve && get(`SELECT 1 FROM verifications WHERE cnic = ? AND status = 'approved' AND id != ?`, [v.cnic, id])) {
      throw conflict('Another account is already verified with this CNIC');
    }
    run('UPDATE verifications SET status = ?, reviewer_id = ?, reason = ?, reviewed_at = ? WHERE id = ?',
      [approve ? 'approved' : 'rejected', reviewer.id, reason.trim() || null, now(), id]);
    run('UPDATE pro_profiles SET cnic_verified = ? WHERE user_id = ?', [approve ? 1 : 0, v.user_id]);
    if (approve) run('UPDATE users SET name = ? WHERE id = ?', [v.full_name, v.user_id]);
    return v;
  });
  notifyUsers([v.user_id], 'me:changed', { kind: approve ? 'verified' : 'verification_rejected' });
  notifyAdmins();
}
