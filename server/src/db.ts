import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import crypto from 'node:crypto';
import { config } from './config.ts';

export const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','pro')),
  lang TEXT NOT NULL DEFAULT 'roman',
  province TEXT,
  district TEXT,
  city TEXT,
  locality TEXT,
  address_line TEXT,
  landmark TEXT,
  lat REAL,
  lng REAL,
  rating_avg REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  is_demo_data INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pro_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  skills TEXT NOT NULL DEFAULT '[]',
  -- Jobs ticked inside those trades. A trade with none ticked covers all of its jobs.
  tasks TEXT NOT NULL DEFAULT '[]',
  bio TEXT NOT NULL DEFAULT '',
  experience_years INTEGER NOT NULL DEFAULT 1,
  radius_km REAL NOT NULL DEFAULT 10,
  online INTEGER NOT NULL DEFAULT 0,
  cnic_verified INTEGER NOT NULL DEFAULT 0,
  jobs_done INTEGER NOT NULL DEFAULT 0,
  cancellations INTEGER NOT NULL DEFAULT 0
);

-- One row per CNIC submission. Images live in S3 under cnic/ and are shown only to reviewers.
CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cnic TEXT NOT NULL,
  full_name TEXT NOT NULL,
  father_name TEXT NOT NULL DEFAULT '',
  dob TEXT NOT NULL,
  front_key TEXT NOT NULL,
  back_key TEXT NOT NULL,
  selfie_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  checks TEXT NOT NULL DEFAULT '{}',
  reviewer_id TEXT REFERENCES users(id),
  reason TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS verifications_status ON verifications(status, created_at);
CREATE INDEX IF NOT EXISTS verifications_cnic ON verifications(cnic);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES users(id),
  pro_id TEXT REFERENCES users(id),
  category TEXT NOT NULL,
  task_key TEXT,
  title_en TEXT NOT NULL,
  title_ur TEXT NOT NULL,
  title_roman TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  photo_url TEXT,
  video_url TEXT,
  video_poster_url TEXT,
  province TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  locality TEXT NOT NULL,
  address_line TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  timing TEXT NOT NULL DEFAULT 'now',
  offer_price INTEGER NOT NULL,
  fair_min INTEGER,
  fair_max INTEGER,
  agreed_price INTEGER,
  extras_total INTEGER NOT NULL DEFAULT 0,
  final_amount INTEGER,
  status TEXT NOT NULL DEFAULT 'open',
  payment_method TEXT,
  paid_at INTEGER,
  cancel_reason TEXT,
  cancelled_by TEXT,
  is_demo_data INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  assigned_at INTEGER,
  started_at INTEGER,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, category);
CREATE INDEX IF NOT EXISTS jobs_customer ON jobs(customer_id);
CREATE INDEX IF NOT EXISTS jobs_pro ON jobs(pro_id);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  pro_id TEXT NOT NULL REFERENCES users(id),
  price INTEGER NOT NULL,
  eta_min INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (job_id, pro_id)
);

CREATE TABLE IF NOT EXISTS extras (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  from_user TEXT NOT NULL REFERENCES users(id),
  to_user TEXT NOT NULL REFERENCES users(id),
  stars INTEGER NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  comment TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (job_id, from_user)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  from_user TEXT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS job_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  actor TEXT,
  data TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

-- Development-only login codes (DEV_LOGIN=1). Production uses Firebase.
CREATE TABLE IF NOT EXISTS dev_codes (
  phone TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- A job video as uploaded, and its H.264/AAC MP4 copy that every phone can play.
CREATE TABLE IF NOT EXISTS video_copies (
  original TEXT PRIMARY KEY,
  playable TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);

// Columns added after the first release: add them to databases made before.
function addColumns(table: string, columns: Record<string, string>) {
  const have = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  for (const [name, type] of Object.entries(columns)) {
    if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}
addColumns('jobs', { video_url: 'TEXT', video_poster_url: 'TEXT' });
addColumns('pro_profiles', { tasks: "TEXT NOT NULL DEFAULT '[]'" });

type Params = Record<string, SQLInputValue> | SQLInputValue[];

function bind(params?: Params): SQLInputValue[] | [Record<string, SQLInputValue>] {
  if (params === undefined) return [];
  return Array.isArray(params) ? params : [params];
}

export function all<T>(sql: string, params?: Params): T[] {
  return db.prepare(sql).all(...(bind(params) as SQLInputValue[])) as T[];
}
export function get<T>(sql: string, params?: Params): T | undefined {
  return db.prepare(sql).get(...(bind(params) as SQLInputValue[])) as T | undefined;
}
export function run(sql: string, params?: Params) {
  return db.prepare(sql).run(...(bind(params) as SQLInputValue[]));
}

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('base64url')}`;
export const now = () => Date.now();

export function logEvent(jobId: string, type: string, actor: string | null, data: Record<string, unknown> = {}) {
  run('INSERT INTO job_events (job_id, type, actor, data, created_at) VALUES (?,?,?,?,?)', [jobId, type, actor, JSON.stringify(data), now()]);
}

// ---------- Row types ----------
export interface UserRow {
  id: string; phone: string; name: string; role: 'customer' | 'pro'; lang: string;
  province: string | null; district: string | null; city: string | null; locality: string | null;
  address_line: string | null; landmark: string | null; lat: number | null; lng: number | null;
  rating_avg: number; rating_count: number; is_demo_data: number; created_at: number;
}
export interface ProRow {
  user_id: string; skills: string; tasks: string; bio: string; experience_years: number; radius_km: number;
  online: number; cnic_verified: number; jobs_done: number; cancellations: number;
}
export interface JobRow {
  id: string; customer_id: string; pro_id: string | null; category: string; task_key: string | null;
  title_en: string; title_ur: string; title_roman: string; description: string; photo_url: string | null;
  video_url: string | null; video_poster_url: string | null;
  province: string; district: string; city: string; locality: string; address_line: string; landmark: string;
  lat: number; lng: number; timing: string; offer_price: number;
  fair_min: number | null; fair_max: number | null; agreed_price: number | null; extras_total: number;
  final_amount: number | null; status: JobStatus; payment_method: string | null;
  paid_at: number | null; cancel_reason: string | null;
  cancelled_by: string | null; is_demo_data: number; created_at: number; updated_at: number;
  assigned_at: number | null; started_at: number | null; completed_at: number | null;
}
export type JobStatus = 'open' | 'assigned' | 'on_the_way' | 'arrived' | 'in_progress' | 'completed' | 'cancelled' | 'expired';
export const ACTIVE_STATUSES: JobStatus[] = ['assigned', 'on_the_way', 'arrived', 'in_progress'];

export interface VerificationRow {
  id: string; user_id: string; cnic: string; full_name: string; father_name: string; dob: string;
  front_key: string; back_key: string; selfie_key: string; status: 'pending' | 'approved' | 'rejected';
  checks: string; reviewer_id: string | null; reason: string | null; created_at: number; reviewed_at: number | null;
}

export interface OfferRow {
  id: string; job_id: string; pro_id: string; price: number; eta_min: number; note: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired'; created_at: number; updated_at: number;
}
export interface ExtraRow {
  id: string; job_id: string; amount: number; reason: string; photo_url: string | null;
  status: 'pending' | 'approved' | 'rejected'; created_at: number; decided_at: number | null;
}
