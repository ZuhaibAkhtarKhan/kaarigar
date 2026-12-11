import { config } from './config.ts';
import { isAdmin } from './auth.ts';
import { all, get, type ExtraRow, type JobRow, type OfferRow, type ProRow, type UserRow, type VerificationRow } from './db.ts';
import { distanceKm, etaMinutes } from './geo.ts';
import { priceVerdict } from './services/pricing.ts';

/** What anyone may see about a handyman. */
export function publicPro(userId: string) {
  const u = get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  const p = get<ProRow>('SELECT * FROM pro_profiles WHERE user_id = ?', [userId]);
  if (!u || !p) return null;
  return {
    id: u.id,
    name: u.name,
    area: areaOf(u),
    rating: u.rating_avg,
    ratingCount: u.rating_count,
    jobsDone: p.jobs_done,
    experienceYears: p.experience_years,
    cnicVerified: Boolean(p.cnic_verified),
    skills: JSON.parse(p.skills) as string[],
    tasks: JSON.parse(p.tasks) as string[],
    bio: p.bio,
    isDemoData: Boolean(u.is_demo_data),
    memberSince: u.created_at,
  };
}

/** Short public place name: "G-11, Islamabad". Never the house or street. */
export const areaOf = (a: { locality: string | null; city: string | null }) => [a.locality, a.city].filter(Boolean).join(', ');

const publicCustomer = (u: UserRow) => ({ id: u.id, name: u.name, rating: u.rating_avg, ratingCount: u.rating_count, area: areaOf(u) });

const coarse = (n: number) => Math.round(n * 100) / 100; // ~1 km: enough to judge distance, not to find the house

export function jobView(job: JobRow, viewer: UserRow) {
  const isCustomer = viewer.id === job.customer_id;
  const isPro = viewer.id === job.pro_id;
  const hired = Boolean(job.pro_id) && !['open', 'expired'].includes(job.status);
  const customer = get<UserRow>('SELECT * FROM users WHERE id = ?', [job.customer_id])!;
  const proUser = job.pro_id ? get<UserRow>('SELECT * FROM users WHERE id = ?', [job.pro_id]) : undefined;

  const base = {
    id: job.id,
    category: job.category,
    taskKey: job.task_key,
    title: { en: job.title_en, ur: job.title_ur, roman: job.title_roman },
    description: job.description,
    photoUrl: job.photo_url,
    videoUrl: job.video_url,
    videoPosterUrl: job.video_poster_url,
    area: areaOf(job),
    province: job.province,
    district: job.district,
    city: job.city,
    locality: job.locality,
    // The exact house is shared only with the hired handyman.
    address: isCustomer || (isPro && hired) ? job.address_line : null,
    landmark: isCustomer || (isPro && hired) ? job.landmark : null,
    lat: isCustomer || (isPro && hired) ? job.lat : coarse(job.lat),
    lng: isCustomer || (isPro && hired) ? job.lng : coarse(job.lng),
    timing: job.timing,
    offerPrice: job.offer_price,
    fair: job.fair_min != null && job.fair_max != null ? { min: job.fair_min, max: job.fair_max } : null,
    verdict: priceVerdict(job.offer_price, job.fair_min, job.fair_max),
    status: job.status,
    agreedPrice: job.agreed_price,
    extrasTotal: job.extras_total,
    finalAmount: job.final_amount,
    paymentMethod: job.payment_method,
    paidAt: job.paid_at,
    cancelReason: job.cancel_reason,
    cancelledBy: job.cancelled_by,
    isDemoData: Boolean(job.is_demo_data),
    createdAt: job.created_at,
    expiresAt: job.status === 'open' ? job.created_at + config.jobExpiryMinutes * 60_000 : null,
    assignedAt: job.assigned_at,
    startedAt: job.started_at,
    completedAt: job.completed_at,
    customer: {
      ...publicCustomer(customer),
      phone: isPro && hired ? customer.phone : null,
    },
    pro: proUser ? { ...publicPro(proUser.id)!, phone: isCustomer && hired ? proUser.phone : null } : null,
    distanceKm: viewer.lat != null && viewer.lng != null ? Math.round(distanceKm(viewer.lat, viewer.lng, job.lat, job.lng) * 10) / 10 : null,
  };

  const participant = isCustomer || isPro;
  const myReview = participant ? get<{ stars: number }>('SELECT stars FROM reviews WHERE job_id = ? AND from_user = ?', [job.id, viewer.id]) : undefined;

  return {
    ...base,
    role: isCustomer ? 'customer' : isPro ? 'pro' : 'viewer',
    offers: isCustomer ? offersFor(job) : [],
    myOffer: !isCustomer ? myOffer(job.id, viewer.id) : null,
    extras: participant ? all<ExtraRow>('SELECT * FROM extras WHERE job_id = ? ORDER BY created_at', [job.id]).map(extraView) : [],
    messages: participant
      ? all<{ id: string; from_user: string; text: string; created_at: number }>('SELECT * FROM messages WHERE job_id = ? ORDER BY created_at', [job.id])
        .map((m) => ({ id: m.id, fromMe: m.from_user === viewer.id, text: m.text, createdAt: m.created_at }))
      : [],
    events: participant
      ? all<{ type: string; data: string; created_at: number }>('SELECT type, data, created_at FROM job_events WHERE job_id = ? ORDER BY id', [job.id])
        .map((e) => ({ type: e.type, data: JSON.parse(e.data), at: e.created_at }))
      : [],
    myReviewStars: myReview?.stars ?? null,
  };
}

function offersFor(job: JobRow) {
  const rows = all<OfferRow & { plat: number | null; plng: number | null }>(
    `SELECT o.*, u.lat plat, u.lng plng FROM offers o JOIN users u ON u.id = o.pro_id
     WHERE o.job_id = ? AND o.status IN ('pending','accepted') ORDER BY o.price ASC, o.created_at ASC`, [job.id]);
  return rows.map((o) => {
    const km = o.plat != null && o.plng != null ? distanceKm(o.plat, o.plng, job.lat, job.lng) : null;
    return {
      id: o.id,
      price: o.price,
      etaMin: o.eta_min,
      note: o.note,
      status: o.status,
      atYourPrice: o.price === job.offer_price,
      distanceKm: km == null ? null : Math.round(km * 10) / 10,
      createdAt: o.created_at,
      pro: publicPro(o.pro_id),
    };
  });
}

function myOffer(jobId: string, proId: string) {
  const o = get<OfferRow>('SELECT * FROM offers WHERE job_id = ? AND pro_id = ?', [jobId, proId]);
  return o ? { id: o.id, price: o.price, etaMin: o.eta_min, note: o.note, status: o.status } : null;
}

const extraView = (e: ExtraRow) => ({
  id: e.id, amount: e.amount, reason: e.reason, photoUrl: e.photo_url, status: e.status, createdAt: e.created_at,
});

/** Compact card for lists and the handyman's feed. */
export function jobCard(job: JobRow, viewer: UserRow) {
  const km = viewer.lat != null && viewer.lng != null ? distanceKm(viewer.lat, viewer.lng, job.lat, job.lng) : null;
  const offerCount = get<{ n: number }>(`SELECT COUNT(*) n FROM offers WHERE job_id = ? AND status = 'pending'`, [job.id])!.n;
  const customer = get<UserRow>('SELECT * FROM users WHERE id = ?', [job.customer_id])!;
  return {
    id: job.id,
    category: job.category,
    title: { en: job.title_en, ur: job.title_ur, roman: job.title_roman },
    description: job.description,
    photoUrl: job.photo_url,
    videoUrl: job.video_url,
    videoPosterUrl: job.video_poster_url,
    area: areaOf(job),
    timing: job.timing,
    offerPrice: job.offer_price,
    fair: job.fair_min != null && job.fair_max != null ? { min: job.fair_min, max: job.fair_max } : null,
    verdict: priceVerdict(job.offer_price, job.fair_min, job.fair_max),
    status: job.status,
    agreedPrice: job.agreed_price,
    finalAmount: job.final_amount,
    createdAt: job.created_at,
    expiresAt: job.status === 'open' ? job.created_at + config.jobExpiryMinutes * 60_000 : null,
    distanceKm: km == null ? null : Math.round(km * 10) / 10,
    etaMin: km == null ? null : etaMinutes(km),
    offerCount,
    customer: publicCustomer(customer),
    myOffer: viewer.role === 'pro' ? myOffer(job.id, viewer.id) : null,
    isDemoData: Boolean(job.is_demo_data),
  };
}

export function verificationView(userId: string) {
  const v = get<VerificationRow>('SELECT * FROM verifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', [userId]);
  if (!v) return null;
  return { id: v.id, status: v.status, reason: v.reason, cnicLast4: v.cnic.slice(-5).replace('-', ''), submittedAt: v.created_at, reviewedAt: v.reviewed_at };
}

export function meView(u: UserRow) {
  const pro = u.role === 'pro' ? get<ProRow>('SELECT * FROM pro_profiles WHERE user_id = ?', [u.id]) : undefined;
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    role: u.role,
    lang: u.lang,
    isAdmin: isAdmin(u),
    address: u.city
      ? {
        province: u.province, district: u.district, city: u.city, locality: u.locality,
        addressLine: u.address_line ?? '', landmark: u.landmark ?? '', lat: u.lat, lng: u.lng,
      }
      : null,
    area: areaOf(u),
    lat: u.lat,
    lng: u.lng,
    rating: u.rating_avg,
    ratingCount: u.rating_count,
    pro: pro
      ? {
        skills: JSON.parse(pro.skills) as string[],
        tasks: JSON.parse(pro.tasks) as string[],
        bio: pro.bio,
        experienceYears: pro.experience_years,
        radiusKm: pro.radius_km,
        online: Boolean(pro.online),
        cnicVerified: Boolean(pro.cnic_verified),
        verification: verificationView(u.id),
        jobsDone: pro.jobs_done,
        cancellations: pro.cancellations,
      }
      : null,
  };
}
