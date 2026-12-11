import { config } from '../config.ts';
import {
  ACTIVE_STATUSES, all, get, logEvent, newId, now, run, tx,
  type ExtraRow, type JobRow, type OfferRow, type ProRow, type UserRow,
} from '../db.ts';
import { categoryByKey, proCovers, taskByKey } from '../catalog.ts';
import { bad, conflict, forbidden, notFound } from '../errors.ts';
import { distanceKm } from '../geo.ts';
import { fairPrice } from './pricing.ts';
import { notifyFeed, notifyJob, notifyUsers } from '../realtime.ts';

export const getJob = (id: string) => {
  const job = get<JobRow>('SELECT * FROM jobs WHERE id = ?', [id]);
  if (!job) throw notFound('Job not found');
  return job;
};
const getPro = (userId: string) => get<ProRow>('SELECT * FROM pro_profiles WHERE user_id = ?', [userId]);

function touch(jobId: string, fields: Record<string, string | number | null>) {
  const keys = Object.keys(fields);
  run(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...keys.map((k) => fields[k]), now(), jobId]);
}

// ---------------- Customer: post & manage ----------------

export interface NewJobInput {
  category: string;
  taskKey?: string | null;
  title?: { en: string; ur: string; roman: string } | null;
  description: string;
  photoUrl?: string | null;
  /** A short video of the problem, and a still frame of it for lists. */
  videoUrl?: string | null;
  videoPosterUrl?: string | null;
  address: Address;
  timing: 'now' | 'today' | 'tomorrow' | 'flexible';
  offerPrice: number;
}

/** A Pakistani address: picked from the province/district/city lists, then typed, then pinned on the map. */
export interface Address {
  province: string;
  district: string;
  city: string;
  locality: string;
  addressLine: string;
  landmark: string;
  lat: number;
  lng: number;
}

export function createJob(customer: UserRow, input: NewJobInput) {
  const cat = categoryByKey(input.category);
  if (!cat) throw bad('Unknown service type');
  const t = taskByKey(input.taskKey);
  const task = t && t.category.key === cat.key ? t.task : undefined;
  const openCount = get<{ n: number }>(`SELECT COUNT(*) n FROM jobs WHERE customer_id = ? AND status = 'open'`, [customer.id])!.n;
  if (openCount >= 3) throw conflict('You already have 3 open requests. Hire or cancel one first.');

  const fair = fairPrice(cat.key, task?.key);
  // Hard floor: offers far below the going rate only waste handymen's time.
  const floor = Math.round(fair.min * 0.4);
  if (input.offerPrice < floor) throw bad(`Offer is too low. Fair price for this job is Rs ${fair.min}–${fair.max}.`);

  const title = input.title ?? task?.name ?? cat.name;
  const a = input.address;
  const id = newId('job');
  const ts = now();
  run(
    `INSERT INTO jobs (id, customer_id, category, task_key, title_en, title_ur, title_roman, description, photo_url,
      video_url, video_poster_url,
      province, district, city, locality, address_line, landmark, lat, lng, timing, offer_price, fair_min, fair_max, status,
      created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'open', ?,?)`,
    [id, customer.id, cat.key, task?.key ?? null, title.en, title.ur, title.roman, input.description.trim(), input.photoUrl ?? null,
      input.videoUrl ?? null, input.videoUrl ? input.videoPosterUrl ?? null : null,
      a.province, a.district, a.city, a.locality.trim(), a.addressLine.trim(), a.landmark.trim(), a.lat, a.lng,
      input.timing, input.offerPrice, fair.min, fair.max, ts, ts],
  );
  logEvent(id, 'posted', customer.id, { offerPrice: input.offerPrice });
  const job = getJob(id);
  notifyFeed(job, 'new');
  return job;
}

export function raiseOffer(customer: UserRow, jobId: string, newPrice: number) {
  const job = getJob(jobId);
  if (job.customer_id !== customer.id) throw forbidden();
  if (job.status !== 'open') throw conflict('This request is no longer open');
  if (newPrice <= job.offer_price) throw bad('New offer must be higher than the current one');
  touch(jobId, { offer_price: newPrice });
  logEvent(jobId, 'raised', customer.id, { from: job.offer_price, to: newPrice });
  notifyFeed(job, 'updated');
  notifyJob(jobId, 'raised');
}

/** The customer hires one handyman. This is the money decision, so it only happens on an explicit tap. */
export function acceptOffer(customer: UserRow, jobId: string, offerId: string) {
  const job = tx(() => {
    const job = getJob(jobId);
    if (job.customer_id !== customer.id) throw forbidden();
    if (job.status !== 'open') throw conflict('This request is no longer open');
    const offer = get<OfferRow>('SELECT * FROM offers WHERE id = ? AND job_id = ?', [offerId, jobId]);
    if (!offer || offer.status !== 'pending') throw conflict('This offer is no longer available');
    const busy = get<{ n: number }>(
      `SELECT COUNT(*) n FROM jobs WHERE pro_id = ? AND status IN (${ACTIVE_STATUSES.map(() => '?').join(',')})`,
      [offer.pro_id, ...ACTIVE_STATUSES],
    )!.n;
    if (busy > 0) throw conflict('This handyman just took another job. Please pick another offer.');
    const ts = now();
    run(`UPDATE offers SET status = 'accepted', updated_at = ? WHERE id = ?`, [ts, offer.id]);
    run(`UPDATE offers SET status = 'expired', updated_at = ? WHERE job_id = ? AND id != ? AND status = 'pending'`, [ts, jobId, offer.id]);
    touch(jobId, { status: 'assigned', pro_id: offer.pro_id, agreed_price: offer.price, assigned_at: ts });
    logEvent(jobId, 'hired', customer.id, { proId: offer.pro_id, price: offer.price });
    return getJob(jobId);
  });
  notifyJob(jobId, 'hired');
  notifyFeed(job, 'closed');
  return job;
}

export function declineOffer(customer: UserRow, jobId: string, offerId: string) {
  const job = getJob(jobId);
  if (job.customer_id !== customer.id) throw forbidden();
  const offer = get<OfferRow>('SELECT * FROM offers WHERE id = ? AND job_id = ?', [offerId, jobId]);
  if (!offer || offer.status !== 'pending') throw conflict('This offer is no longer available');
  run(`UPDATE offers SET status = 'declined', updated_at = ? WHERE id = ?`, [now(), offerId]);
  notifyUsers([offer.pro_id], 'job:changed', { jobId, kind: 'offer_declined' });
  notifyJob(jobId, 'offer_declined');
}

export function cancelJob(user: UserRow, jobId: string, reason: string) {
  const job = getJob(jobId);
  if (user.id === job.customer_id) {
    if (!['open', 'assigned', 'on_the_way', 'arrived'].includes(job.status)) throw conflict('This job can no longer be cancelled');
    tx(() => {
      touch(jobId, { status: 'cancelled', cancel_reason: reason || 'No reason given', cancelled_by: 'customer' });
      run(`UPDATE offers SET status = 'expired', updated_at = ? WHERE job_id = ? AND status = 'pending'`, [now(), jobId]);
      logEvent(jobId, 'cancelled', user.id, { by: 'customer', reason });
    });
    notifyJob(jobId, 'cancelled');
    notifyFeed(job, 'closed');
    return;
  }
  if (user.id === job.pro_id) {
    if (!['assigned', 'on_the_way', 'arrived'].includes(job.status)) throw conflict('This job can no longer be cancelled');
    if (!reason.trim()) throw bad('Please tell the customer why you are cancelling');
    // Like a ride-hailing app: the request goes back on the market instead of dying.
    tx(() => {
      run(`UPDATE offers SET status = 'withdrawn', updated_at = ? WHERE job_id = ? AND pro_id = ?`, [now(), jobId, user.id]);
      run(`UPDATE offers SET status = 'pending', updated_at = ? WHERE job_id = ? AND status = 'expired'`, [now(), jobId]);
      run(`UPDATE pro_profiles SET cancellations = cancellations + 1 WHERE user_id = ?`, [user.id]);
      touch(jobId, { status: 'open', pro_id: null, agreed_price: null, assigned_at: null, created_at: now() });
      logEvent(jobId, 'pro_cancelled', user.id, { reason });
    });
    notifyUsers([job.customer_id, user.id], 'job:changed', { jobId, kind: 'pro_cancelled' });
    notifyJob(jobId, 'reopened');
    notifyFeed(job, 'new');
    return;
  }
  throw forbidden();
}

// ---------------- Handyman: offers & work ----------------

export function makeOffer(pro: UserRow, jobId: string, input: { price: number; etaMin: number; note?: string }) {
  const job = getJob(jobId);
  const profile = getPro(pro.id);
  if (!profile) throw forbidden('Only handymen can send offers');
  if (!profile.cnic_verified) throw forbidden('Your CNIC must be verified before you can send offers');
  if (job.status !== 'open') throw conflict('This request is no longer open');
  if (!profile.online) throw conflict('Go online to send offers');
  if (!proCovers(profile, job)) throw forbidden('This job is outside your skills');
  if (pro.lat != null && pro.lng != null && distanceKm(pro.lat, pro.lng, job.lat, job.lng) > profile.radius_km * 1.5) {
    throw forbidden('This job is outside your area');
  }
  if (input.price < 100 || input.price > job.offer_price * 3) throw bad('Offer must be between Rs 100 and three times the customer’s price');
  const existing = get<OfferRow>('SELECT * FROM offers WHERE job_id = ? AND pro_id = ?', [jobId, pro.id]);
  const ts = now();
  if (existing) {
    if (existing.status === 'declined') throw conflict('The customer declined your offer for this job');
    run(`UPDATE offers SET price = ?, eta_min = ?, note = ?, status = 'pending', updated_at = ? WHERE id = ?`,
      [input.price, input.etaMin, input.note ?? '', ts, existing.id]);
  } else {
    run(`INSERT INTO offers (id, job_id, pro_id, price, eta_min, note, status, created_at, updated_at) VALUES (?,?,?,?,?,?, 'pending', ?, ?)`,
      [newId('off'), jobId, pro.id, input.price, input.etaMin, input.note ?? '', ts, ts]);
  }
  logEvent(jobId, 'offer', pro.id, { price: input.price, etaMin: input.etaMin });
  notifyJob(jobId, 'offer');
}

export function withdrawOffer(pro: UserRow, jobId: string) {
  const r = run(`UPDATE offers SET status = 'withdrawn', updated_at = ? WHERE job_id = ? AND pro_id = ? AND status = 'pending'`, [now(), jobId, pro.id]);
  if (r.changes === 0) throw conflict('No active offer to withdraw');
  notifyJob(jobId, 'offer_withdrawn');
}

const NEXT: Record<string, string[]> = { on_the_way: ['assigned'], arrived: ['assigned', 'on_the_way'] };

export function advanceStatus(pro: UserRow, jobId: string, status: 'on_the_way' | 'arrived') {
  const job = getJob(jobId);
  if (job.pro_id !== pro.id) throw forbidden();
  if (!NEXT[status]?.includes(job.status)) throw conflict('Cannot change status from here');
  touch(jobId, { status });
  logEvent(jobId, status, pro.id);
  notifyJob(jobId, status);
}

export function startWork(pro: UserRow, jobId: string) {
  const job = getJob(jobId);
  if (job.pro_id !== pro.id) throw forbidden();
  if (job.status !== 'arrived') throw conflict('Mark yourself as arrived first');
  touch(jobId, { status: 'in_progress', started_at: now() });
  logEvent(jobId, 'started', pro.id);
  notifyJob(jobId, 'started');
}

export function requestExtra(pro: UserRow, jobId: string, input: { amount: number; reason: string; photoUrl?: string | null }) {
  const job = getJob(jobId);
  if (job.pro_id !== pro.id) throw forbidden();
  if (!['arrived', 'in_progress'].includes(job.status)) throw conflict('Extra costs can be added once you are at the job');
  if (get(`SELECT 1 FROM extras WHERE job_id = ? AND status = 'pending'`, [jobId])) throw conflict('Wait for the customer to answer your last request');
  const id = newId('ext');
  run(`INSERT INTO extras (id, job_id, amount, reason, photo_url, status, created_at) VALUES (?,?,?,?,?, 'pending', ?)`,
    [id, jobId, input.amount, input.reason.trim(), input.photoUrl ?? null, now()]);
  logEvent(jobId, 'extra_requested', pro.id, { amount: input.amount, reason: input.reason });
  notifyJob(jobId, 'extra_requested');
  return id;
}

/** Extra spending never happens without the customer saying yes. */
export function decideExtra(customer: UserRow, jobId: string, extraId: string, approve: boolean) {
  const job = getJob(jobId);
  if (job.customer_id !== customer.id) throw forbidden();
  tx(() => {
    const extra = get<ExtraRow>('SELECT * FROM extras WHERE id = ? AND job_id = ?', [extraId, jobId]);
    if (!extra || extra.status !== 'pending') throw conflict('Already answered');
    run(`UPDATE extras SET status = ?, decided_at = ? WHERE id = ?`, [approve ? 'approved' : 'rejected', now(), extraId]);
    if (approve) touch(jobId, { extras_total: job.extras_total + extra.amount });
    logEvent(jobId, approve ? 'extra_approved' : 'extra_rejected', customer.id, { amount: extra.amount });
  });
  notifyJob(jobId, 'extra_decided');
}

export function completeJob(pro: UserRow, jobId: string) {
  const job = getJob(jobId);
  if (job.pro_id !== pro.id) throw forbidden();
  if (job.status !== 'in_progress') throw conflict('Start the job first');
  if (get(`SELECT 1 FROM extras WHERE job_id = ? AND status = 'pending'`, [jobId])) throw conflict('The customer has not answered your extra cost request yet');
  const ts = now();
  tx(() => {
    touch(jobId, {
      status: 'completed', completed_at: ts,
      final_amount: (job.agreed_price ?? 0) + job.extras_total,
    });
    run('UPDATE pro_profiles SET jobs_done = jobs_done + 1 WHERE user_id = ?', [pro.id]);
    logEvent(jobId, 'completed', pro.id, { amount: (job.agreed_price ?? 0) + job.extras_total });
  });
  notifyJob(jobId, 'completed');
}

export const PAYMENT_METHODS = ['cash', 'jazzcash', 'easypaisa', 'bank', 'other'] as const;

export function markPaid(pro: UserRow, jobId: string, method: (typeof PAYMENT_METHODS)[number]) {
  const job = getJob(jobId);
  if (job.pro_id !== pro.id) throw forbidden();
  if (job.status !== 'completed') throw conflict('Finish the job first');
  if (job.paid_at) throw conflict('Already marked as paid');
  touch(jobId, { payment_method: method, paid_at: now() });
  logEvent(jobId, 'paid', pro.id, { method, amount: job.final_amount });
  notifyJob(jobId, 'paid');
}

export function review(user: UserRow, jobId: string, input: { stars: number; tags: string[]; comment: string }) {
  const job = getJob(jobId);
  if (job.status !== 'completed') throw conflict('You can rate after the job is completed');
  const target = user.id === job.customer_id ? job.pro_id : user.id === job.pro_id ? job.customer_id : null;
  if (!target) throw forbidden();
  tx(() => {
    if (get('SELECT 1 FROM reviews WHERE job_id = ? AND from_user = ?', [jobId, user.id])) throw conflict('You already rated this job');
    run(`INSERT INTO reviews (id, job_id, from_user, to_user, stars, tags, comment, created_at) VALUES (?,?,?,?,?,?,?,?)`,
      [newId('rev'), jobId, user.id, target, input.stars, JSON.stringify(input.tags), input.comment.trim(), now()]);
    const agg = get<{ a: number; n: number }>('SELECT AVG(stars) a, COUNT(*) n FROM reviews WHERE to_user = ?', [target])!;
    run('UPDATE users SET rating_avg = ?, rating_count = ? WHERE id = ?', [Math.round(agg.a * 10) / 10, agg.n, target]);
  });
  notifyJob(jobId, 'reviewed');
}

export function sendMessage(user: UserRow, jobId: string, text: string) {
  const job = getJob(jobId);
  if (user.id !== job.customer_id && user.id !== job.pro_id) throw forbidden();
  if (!job.pro_id) throw conflict('Chat opens once a handyman is hired');
  run('INSERT INTO messages (id, job_id, from_user, text, created_at) VALUES (?,?,?,?,?)', [newId('msg'), jobId, user.id, text.trim(), now()]);
  notifyJob(jobId, 'message');
}

// ---------------- Housekeeping ----------------

export function expireStaleJobs() {
  const cutoff = now() - config.jobExpiryMinutes * 60_000;
  const stale = all<JobRow>(`SELECT * FROM jobs WHERE status = 'open' AND created_at < ?`, [cutoff]);
  for (const job of stale) {
    touch(job.id, { status: 'expired' });
    run(`UPDATE offers SET status = 'expired', updated_at = ? WHERE job_id = ? AND status = 'pending'`, [now(), job.id]);
    logEvent(job.id, 'expired', null);
    notifyJob(job.id, 'expired');
    notifyFeed(job, 'closed');
  }
}
