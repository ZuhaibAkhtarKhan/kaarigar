import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config, normalisePhone } from './config.ts';
import { get, run, type UserRow } from './db.ts';
import { HttpError } from './errors.ts';

export { normalisePhone };

const TOKEN_DAYS = 30;

const sign = (payload: string) => crypto.createHmac('sha256', config.authSecret).update(payload).digest('base64url');

/** Our own session token, issued once the phone number is proven. */
export function issueToken(userId: string): string {
  const payload = `${userId}.${Date.now() + TOKEN_DAYS * 86_400_000}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [userId, exp] = payload.split('.');
  if (!userId || Number(exp) < Date.now()) return null;
  return userId;
}

/* ---------- Phone proof ---------- */

// Google's public keys for Firebase Authentication ID tokens (cached and rotated by jose).
const firebaseKeys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

/**
 * Checks a Firebase ID token from the browser (after the user typed the SMS code)
 * and returns the phone number Firebase verified.
 */
export async function phoneFromFirebase(idToken: string): Promise<string> {
  if (!config.firebaseEnabled) throw new HttpError(503, 'Phone sign-in is not configured on this server');
  try {
    const { payload } = await jwtVerify(idToken, firebaseKeys, {
      issuer: `https://securetoken.google.com/${config.firebase.projectId}`,
      audience: config.firebase.projectId,
      algorithms: ['RS256'],
    });
    const phone = typeof payload.phone_number === 'string' ? normalisePhone(payload.phone_number) : null;
    if (!phone) throw new HttpError(400, 'Only Pakistani mobile numbers (03XX…) can sign up');
    // Firebase requires auth_time in the past; reject stale proofs (older than 10 minutes).
    if (typeof payload.auth_time === 'number' && Date.now() / 1000 - payload.auth_time > 600) {
      throw new HttpError(401, 'Verification expired. Please request a new code.');
    }
    return phone;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, 'Phone verification failed. Please try again.');
  }
}

/** Development only (DEV_LOGIN=1, never in production): a code printed in the server console. */
export function sendDevCode(phone: string) {
  if (!config.devLogin) throw new HttpError(404, 'Not found');
  const code = String(crypto.randomInt(100000, 1000000));
  run('INSERT OR REPLACE INTO dev_codes (phone, code, expires_at) VALUES (?, ?, ?)', [phone, code, Date.now() + 5 * 60_000]);
  console.log(`[dev-login] code for ${phone}: ${code}`);
}

export function checkDevCode(phone: string, code: string) {
  if (!config.devLogin) throw new HttpError(404, 'Not found');
  const row = get<{ code: string; expires_at: number }>('SELECT code, expires_at FROM dev_codes WHERE phone = ?', [phone]);
  if (!row || row.expires_at < Date.now() || row.code !== code) throw new HttpError(400, 'Wrong or expired code');
  run('DELETE FROM dev_codes WHERE phone = ?', [phone]);
}

/* ---------- Middleware ---------- */

export interface AuthedRequest extends Request {
  user: UserRow;
}

export const isAdmin = (user: UserRow) => config.adminPhones.includes(user.phone);

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const userId = verifyToken(header?.startsWith('Bearer ') ? header.slice(7) : undefined);
  const user = userId ? get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]) : undefined;
  if (!user) {
    res.status(401).json({ error: 'Please log in again' });
    return;
  }
  (req as AuthedRequest).user = user;
  next();
}

export function requireRole(role: 'customer' | 'pro') {
  return (req: Request, res: Response, next: NextFunction) => {
    if ((req as AuthedRequest).user.role !== role) {
      res.status(403).json({ error: role === 'pro' ? 'Only handymen can do this' : 'Only customers can do this' });
      return;
    }
    next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!isAdmin((req as AuthedRequest).user)) {
    res.status(403).json({ error: 'Only reviewers can do this' });
    return;
  }
  next();
}
