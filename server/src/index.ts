import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { config } from './config.ts';
import { api } from './routes/api.ts';
import { HttpError } from './errors.ts';
import { initRealtime } from './realtime.ts';
import { resolveFile } from './services/storage.ts';
import { playableKey, videoCopiesOn } from './services/playable.ts';
import { expireStaleJobs } from './services/jobs.ts';
import { resumeOcr } from './services/verification.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));

app.use('/api', api);

app.get('/files/*key', async (req, res) => {
  const key = (req.params as { key: string[] }).key.join('/');
  // A video's H.264 copy, once made, is served in place of the original.
  const target = await resolveFile(playableKey(key) ?? key);
  if (!target) throw new HttpError(404, 'File not found');
  if ('redirect' in target) res.redirect(target.redirect);
  else res.sendFile(target.file, { maxAge: '7d' });
});

// The built React app; every non-API route falls through to it (client-side routing).
if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof multer.MulterError) {
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    const what = err.field === 'video' ? `Video must be under ${config.maxVideoMb} MB` : 'Photo is too big. Please choose a smaller one.';
    res.status(tooBig ? 413 : 400).json({ error: tooBig ? what : 'Could not read the upload. Please try again.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

/** Temp files of uploads that never finished (a dropped connection) are deleted after an hour. */
function sweepTmp(olderThanMs: number) {
  for (const name of fs.readdirSync(config.tmpDir)) {
    const file = path.join(config.tmpDir, name);
    try {
      if (Date.now() - fs.statSync(file).mtimeMs > olderThanMs) fs.rmSync(file, { force: true, recursive: true });
    } catch { /* already gone */ }
  }
}

const server = http.createServer(app);
// A video upload on slow mobile data can take longer than Node's default 5 minutes.
server.requestTimeout = 15 * 60_000;
initRealtime(server);
setInterval(expireStaleJobs, 60_000).unref();
expireStaleJobs();
resumeOcr();
sweepTmp(0);
setInterval(() => sweepTmp(3_600_000), 600_000).unref();

server.listen(config.port, () => {
  console.log(`Kaarigar running on http://localhost:${config.port}`);
  console.log(`  Phone sign-in: ${config.firebaseEnabled ? `Firebase (${config.firebase.projectId})` : config.devLogin ? 'DEV_LOGIN (codes printed here; not for real users)' : config.openLogin ? 'OPEN - any number signs in without a code (set FIREBASE_* for SMS)' : 'NOT CONFIGURED - set FIREBASE_* (see .env.example)'}`);
  console.log(`  Images: ${config.aws.s3Bucket ? `Amazon S3 (${config.aws.s3Bucket})` : 'local disk (set S3_BUCKET for Amazon S3)'}`);
  void videoCopiesOn().then((on) => console.log(`  Videos: ${on ? 'an H.264 MP4 copy of each upload, playable on every phone (ffmpeg)' : 'served as uploaded (no ffmpeg found)'}`));
  console.log(`  CNIC reviewers: ${config.adminPhones.length ? config.adminPhones.length + ' number(s) in ADMIN_PHONES' : 'none - set ADMIN_PHONES'}`);
});
