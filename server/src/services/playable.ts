import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.ts';
import { get, run } from '../db.ts';
import { saveVideo, type VideoExt } from './storage.ts';

/**
 * Phones record video in different formats: iPhones HEVC in MOV, Chrome VP9 or
 * H.264 in MP4, Firefox VP8 in WebM. Not every phone plays every format. After
 * an upload, ffmpeg makes an H.264/AAC MP4 copy, which every phone and browser
 * plays, and /files/<original> serves that copy from then on. The original stays
 * (Gemini reads it). Without ffmpeg, or if a conversion fails, the original is
 * served as before. VIDEO_CONVERT=0 turns this off.
 */

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const ENABLED = process.env.VIDEO_CONVERT !== '0';

function ffmpeg(args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    let stderr = '';
    const child = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stderr.on('data', (d: Buffer) => { if (stderr.length < 64_000) stderr += d.toString(); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, stderr: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stderr }); });
  });
}

let ready: Promise<boolean> | null = null;
/** ffmpeg is installed (the Docker image has it) and conversion isn't switched off. */
export const videoCopiesOn = () => (ready ??= ENABLED ? ffmpeg(['-hide_banner', '-version'], 10_000).then((r) => r.code === 0) : Promise.resolve(false));

interface Streams { video: string | null; audio: string | null }

/** The codecs of the first video and audio streams, from ffmpeg's description of the file. */
async function probe(file: string): Promise<Streams> {
  const { stderr } = await ffmpeg(['-hide_banner', '-nostdin', '-i', file], 30_000); // exits 1: no output given
  return {
    video: /Stream #\d+:\d+\S*: Video: ([\w-]+)/.exec(stderr)?.[1] ?? null,
    audio: /Stream #\d+:\d+\S*: Audio: ([\w-]+)/.exec(stderr)?.[1] ?? null,
  };
}

type Plan = 'keep' | 'remux' | 'audio' | 'transcode';

/** H.264 video with AAC (or no) audio in MP4 plays everywhere; anything else needs work. */
export function planFor(ext: VideoExt, s: Streams): Plan {
  if (s.video !== 'h264') return 'transcode';
  const audioOk = !s.audio || s.audio === 'aac';
  if (!audioOk) return 'audio';
  return ext === 'mp4' ? 'keep' : 'remux';
}

const PLAN_ARGS: Record<Exclude<Plan, 'keep'>, string[]> = {
  remux: ['-c', 'copy'],
  audio: ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k'],
  transcode: [
    // At most 1280 px on the long side, even sizes (H.264 needs them); phones' rotation is applied.
    '-vf', "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-threads', '2',
    '-c:a', 'aac', '-b:a', '96k',
  ],
};

const keyOf = (url: string) => url.replace(/^\/files\//, '');

async function makeCopy(src: string, ext: VideoExt, originalUrl: string) {
  const started = Date.now();
  const streams = await probe(src);
  const plan = planFor(ext, streams);
  const what = `${ext} ${streams.video ?? '?'}/${streams.audio ?? 'no audio'}`;
  if (plan === 'keep') {
    console.log(`[video] ${what} already plays everywhere`);
    return;
  }
  const out = path.join(config.tmpDir, `${crypto.randomUUID()}.mp4`);
  try {
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
      ...PLAN_ARGS[plan], '-movflags', '+faststart', '-f', 'mp4', out];
    const r = await ffmpeg(args, 10 * 60_000);
    if (r.code !== 0) throw new Error(r.stderr.trim().split('\n').pop() || `ffmpeg exited with ${r.code}`);
    const check = await probe(out);
    if (check.video !== 'h264') throw new Error(`the copy is ${check.video ?? 'not a video'}`);
    const copyUrl = await saveVideo(out, 'mp4');
    run('INSERT OR REPLACE INTO video_copies (original, playable, created_at) VALUES (?, ?, ?)', [keyOf(originalUrl), keyOf(copyUrl), Date.now()]);
    console.log(`[video] ${what}: ${plan} to H.264 MP4 in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  } finally {
    await fs.rm(out, { force: true });
  }
}

let queue: Promise<void> = Promise.resolve();

/**
 * Makes a playable copy of an uploaded video in the background, one at a time
 * (a small server has little memory). `src` is a file on this disk; it is
 * deleted afterwards if `removeSrc`.
 */
export function makePlayable(src: string, ext: VideoExt, originalUrl: string, removeSrc: boolean) {
  queue = queue.then(async () => {
    try {
      await makeCopy(src, ext, originalUrl);
    } catch (e) {
      console.warn('[video] could not make a playable copy, serving the original:', (e as Error).message);
    } finally {
      if (removeSrc) await fs.rm(src, { force: true });
    }
  });
}

/** The storage key of a video's playable copy, if one was made. */
export function playableKey(key: string): string | null {
  return get<{ playable: string }>('SELECT playable FROM video_copies WHERE original = ?', [key])?.playable ?? null;
}
