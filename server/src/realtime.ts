import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { verifyToken } from './auth.ts';
import { proCovers } from './catalog.ts';
import { all, get, type JobRow, type ProRow, type UserRow } from './db.ts';
import { distanceKm } from './geo.ts';

/**
 * Real-time is deliberately thin: the server only says "job X changed" or "your
 * feed changed" to the right people, and clients re-fetch over HTTP. One source
 * of truth, no state drift between tabs or phones.
 */

let io: Server | null = null;

export function initRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: true } });
  io.on('connection', (socket) => {
    const userId = verifyToken(socket.handshake.auth?.token as string | undefined);
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    socket.join(`user:${userId}`);
  });
}

export function notifyUsers(userIds: (string | null | undefined)[], event: string, payload: Record<string, unknown>) {
  if (!io) return;
  for (const id of new Set(userIds.filter(Boolean) as string[])) io.to(`user:${id}`).emit(event, payload);
}

/** Tell the customer, the hired handyman and every handyman who made an offer. */
export function notifyJob(jobId: string, kind: string, extra: Record<string, unknown> = {}) {
  const job = get<JobRow>('SELECT customer_id, pro_id FROM jobs WHERE id = ?', [jobId]);
  if (!job) return;
  const offerers = all<{ pro_id: string }>('SELECT pro_id FROM offers WHERE job_id = ?', [jobId]).map((r) => r.pro_id);
  notifyUsers([job.customer_id, job.pro_id, ...offerers], 'job:changed', { jobId, kind, ...extra });
}

/** Handymen whose skills and service radius cover this job. */
export function matchingPros(job: Pick<JobRow, 'category' | 'task_key' | 'lat' | 'lng'>, opts: { onlineOnly?: boolean } = {}) {
  const rows = all<ProRow & Pick<UserRow, 'lat' | 'lng' | 'name'>>(
    `SELECT p.*, u.lat, u.lng, u.name FROM pro_profiles p JOIN users u ON u.id = p.user_id WHERE p.cnic_verified = 1 ${opts.onlineOnly ? 'AND p.online = 1' : ''}`,
  );
  return rows.filter((p) => {
    if (!proCovers(p, job) || p.lat == null || p.lng == null) return false;
    return distanceKm(p.lat, p.lng, job.lat, job.lng) <= p.radius_km;
  });
}

export function notifyFeed(job: Pick<JobRow, 'id' | 'category' | 'task_key' | 'lat' | 'lng'>, kind: 'new' | 'updated' | 'closed') {
  notifyUsers(matchingPros(job).map((p) => p.user_id), 'feed:changed', { jobId: job.id, kind });
}
