import crypto from 'node:crypto';
import { config } from './config.ts';

/**
 * A signup ticket: proof that this browser verified a phone number in the last
 * 30 minutes, so a new user can fill in their profile without a second SMS.
 */

const TTL = 30 * 60_000;
const sign = (s: string) => crypto.createHmac('sha256', config.authSecret).update(`ticket:${s}`).digest('base64url');

export function issueTicket(phone: string) {
  const payload = Buffer.from(`${phone}|${Date.now() + TTL}`).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readTicket(ticket: string): string | null {
  const [payload, sig] = ticket.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [phone, exp] = Buffer.from(payload, 'base64url').toString().split('|');
  return phone && Number(exp) > Date.now() ? phone : null;
}
