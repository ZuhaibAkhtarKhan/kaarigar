export type Lang = 'en' | 'ur' | 'roman';
export type Text3 = Record<Lang, string>;
export type Role = 'customer' | 'pro';
export type JobStatus = 'open' | 'assigned' | 'on_the_way' | 'arrived' | 'in_progress' | 'completed' | 'cancelled' | 'expired';
export type Timing = 'now' | 'today' | 'tomorrow' | 'flexible';
export type Verdict = 'low' | 'fair' | 'good';

export interface FairPrice { min: number; max: number; suggested: number; basedOnJobs: number; source: 'history' | 'blended' | 'catalog' }

export interface Catalog {
  categories: { key: string; icon: string; name: Text3; tasks: { key: string; name: Text3; fair: FairPrice }[] }[];
  jobExpiryMinutes: number;
}

export interface Address {
  province: string; district: string; city: string; locality: string;
  addressLine: string; landmark: string; lat: number; lng: number;
}

export interface Locations {
  source: string; asOf: string;
  provinces: { name: string; districts: { name: string; cities: string[] }[] }[];
}

export interface AppConfig {
  firebase: { apiKey: string; authDomain: string; projectId: string; appId: string } | null;
  devLogin: boolean;
  /** No phone check: the number typed is the account. */
  openLogin: boolean;
  storage: 's3' | 'local';
  /** Google Gemini is configured (request and card reading). */
  ai: boolean;
  /** Largest job video the server takes, in MB. */
  maxVideoMb: number;
}

/** A job video once uploaded: the file and a still frame of it. */
export interface UploadedVideo { url: string; posterUrl: string | null }

/** What Gemini read from a CNIC front, to fill the verification form. */
export interface CardRead {
  isCnicFront: boolean; cnic: string | null; fullName: string | null; fatherName: string | null; dob: string | null; expiry: string | null;
}

export interface VerificationStatus {
  id: string; status: 'pending' | 'approved' | 'rejected'; reason: string | null; cnicLast4: string;
  submittedAt: number; reviewedAt: number | null;
}

export interface Me {
  id: string; phone: string; name: string; role: Role; lang: Lang; isAdmin: boolean;
  address: Address | null; area: string;
  lat: number | null; lng: number | null; rating: number; ratingCount: number;
  pro: null | {
    /** Trades, and the jobs ticked inside them. A trade with none listed in tasks covers all of its jobs. */
    skills: string[]; tasks: string[]; bio: string; experienceYears: number; radiusKm: number; online: boolean;
    cnicVerified: boolean; verification: VerificationStatus | null; jobsDone: number; cancellations: number;
  };
}

export interface PublicPro {
  id: string; name: string; area: string | null; rating: number; ratingCount: number; jobsDone: number;
  experienceYears: number; cnicVerified: boolean; skills: string[]; tasks: string[]; bio: string;
  isDemoData: boolean; memberSince: number; phone?: string | null;
}

export interface MyOffer { id: string; price: number; etaMin: number; note: string; status: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired' }

export interface JobCard {
  id: string; category: string; title: Text3; description: string; photoUrl: string | null; area: string;
  videoUrl: string | null; videoPosterUrl: string | null;
  timing: Timing; offerPrice: number; fair: { min: number; max: number } | null; verdict: Verdict; status: JobStatus;
  agreedPrice: number | null; finalAmount: number | null; createdAt: number;
  expiresAt: number | null; distanceKm: number | null; etaMin: number | null; offerCount: number;
  customer: { id: string; name: string; rating: number; ratingCount: number; area: string | null };
  myOffer: MyOffer | null; isDemoData: boolean;
}

export interface Offer {
  id: string; price: number; etaMin: number; note: string; status: 'pending' | 'accepted';
  atYourPrice: boolean; distanceKm: number | null; createdAt: number; pro: PublicPro;
}

export interface Extra { id: string; amount: number; reason: string; photoUrl: string | null; status: 'pending' | 'approved' | 'rejected'; createdAt: number }

export interface JobDetail extends Omit<JobCard, 'etaMin' | 'offerCount' | 'customer'> {
  taskKey: string | null; province: string; district: string; city: string; locality: string;
  address: string | null; landmark: string | null; lat: number; lng: number;
  extrasTotal: number; paymentMethod: string | null; paidAt: number | null;
  cancelReason: string | null; cancelledBy: string | null;
  assignedAt: number | null; startedAt: number | null; completedAt: number | null;
  customer: { id: string; name: string; rating: number; ratingCount: number; area: string | null; phone: string | null };
  pro: PublicPro | null;
  role: 'customer' | 'pro' | 'viewer';
  offers: Offer[];
  extras: Extra[];
  messages: { id: string; fromMe: boolean; text: string; createdAt: number }[];
  events: { type: string; data: Record<string, unknown>; at: number }[];
  myReviewStars: number | null;
}

export interface Feed { online: boolean; verified: boolean; radiusKm: number; skills: string[]; jobs: JobCard[]; activeJobId: string | null }

export interface Stats {
  today: { amount: number; jobs: number }; week: { amount: number; jobs: number };
  month: { amount: number; jobs: number }; allTime: { amount: number; jobs: number };
  days: { day: number; amount: number; jobs: number }[];
  winRate: number | null;
  unpaid: { id: string; title: Text3; amount: number; completedAt: number }[];
  byCategory: { category: string; amount: number }[];
  rating: number; ratingCount: number;
  reviews: Review[];
}
export interface Review { stars: number; comment: string; tags: string[]; at: number; by: string }

/** What a handyman sees about a customer: never the address. */
export interface CustomerProfile {
  id: string; name: string; area: string | null; rating: number; ratingCount: number;
  jobsPosted: number; jobsDone: number; cancelledAfterHire: number; memberSince: number;
}

export interface ParsedJob {
  category: string; taskKey: string | null; title: Text3; urgency: 'now' | 'today' | 'flexible';
  confidence: number; source: 'gemini' | 'rules'; fair: FairPrice; taskName: Text3 | null;
}

export interface AdminVerification {
  id: string; userId: string; phone: string; accountName: string; city: string | null;
  cnic: string; fullName: string; fatherName: string; dob: string;
  status: 'pending' | 'approved' | 'rejected'; reason: string | null; createdAt: number; reviewedAt: number | null;
  checks: {
    format: boolean; age: number | null; adult: boolean; duplicate: boolean; cnicRegion: string | null;
    ocr: {
      status: 'pending' | 'done' | 'failed'; engine?: 'gemini' | 'ocr'; model?: string;
      cnicFound?: string | null; cnicMatch?: boolean; nameMatch?: boolean; dobMatch?: boolean;
      nameFound?: string | null; fatherFound?: string | null; fatherMatch?: boolean; dobFound?: string | null;
      expiry?: string | null; notExpired?: boolean; isCard?: boolean; selfieWithCard?: boolean;
      faceMatch?: 'same' | 'different' | 'unclear'; concerns?: string[]; error?: string; aiError?: string;
    };
  };
  images: { front: string; back: string; selfie: string };
}
