import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');

const env = process.env;
const bool = (v: string | undefined, dflt: boolean) => (v === undefined || v === '' ? dflt : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()));
const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const dataDir = path.resolve(ROOT, env.DATA_DIR ?? 'data');
fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
/** Videos land here while they upload (the server clears it when it starts). */
const tmpDir = path.join(dataDir, 'tmp');
fs.mkdirSync(tmpDir, { recursive: true });

function loadSecret(): string {
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  const file = path.join(dataDir, '.auth-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

/** Pakistani mobile numbers in +923XXXXXXXXX form. */
function normalise(raw: string) {
  const m = raw.replace(/[^\d+]/g, '').match(/^(?:\+?92|0)?(3\d{9})$/);
  return m ? `+92${m[1]}` : null;
}

const firebase = {
  apiKey: env.FIREBASE_API_KEY ?? '',
  authDomain: env.FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.FIREBASE_PROJECT_ID ?? '',
  appId: env.FIREBASE_APP_ID ?? '',
};

export const config = {
  port: Number(env.PORT ?? 8080),
  dataDir,
  dbFile: path.join(dataDir, 'kaarigar.db'),
  uploadsDir: path.join(dataDir, 'uploads'),
  tmpDir,
  /** Largest job video a customer can upload. The app also caps videos at one minute. */
  maxVideoMb: Math.max(5, Number(env.MAX_VIDEO_MB) || 100),
  clientDist: path.join(ROOT, 'client', 'dist'),
  authSecret: loadSecret(),
  /** Phone verification by Firebase Authentication (SMS). The web config is public by design. */
  firebase,
  firebaseEnabled: Boolean(firebase.apiKey && firebase.projectId),
  /**
   * Local development only: log in with a one-time code printed in the server console,
   * no SMS. Refused when NODE_ENV=production.
   */
  devLogin: bool(env.DEV_LOGIN, false) && env.NODE_ENV !== 'production',
  /**
   * No phone check at all: typing a number signs you in. On by default when
   * Firebase is not configured; OPEN_LOGIN=0 turns it off.
   */
  openLogin: bool(env.OPEN_LOGIN, true) && !(firebase.apiKey && firebase.projectId),
  /** Phones of people who review handyman CNIC verifications. */
  adminPhones: list(env.ADMIN_PHONES).map(normalise).filter((p): p is string => Boolean(p)),
  jobExpiryMinutes: Number(env.JOB_EXPIRY_MINUTES ?? 60),
  /**
   * Optional Google Gemini: reads job requests (text and photo) and CNIC images.
   * Empty key = no AI; every feature has a non-AI fallback. Empty model = try the
   * newest Flash models in turn and keep the first that answers.
   */
  gemini: {
    apiKey: env.GEMINI_API_KEY ?? '',
    model: env.GEMINI_MODEL ?? '',
    /** Only for tests against a local stand-in. */
    apiBase: env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta',
  },
  aws: {
    region: env.AWS_REGION ?? env.AWS_DEFAULT_REGION ?? 'ap-southeast-2',
    /** Amazon S3 bucket for job photos and CNIC images. Empty = local disk (development). */
    s3Bucket: env.S3_BUCKET ?? '',
  },
};

export { normalise as normalisePhone };
