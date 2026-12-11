import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config.ts';

/**
 * Photos and videos. With S3_BUCKET set they go to Amazon S3 (private bucket,
 * short-lived signed links); without it, to local disk for development.
 *
 * Two areas:
 *  - jobs/  job photos and videos and extra-work photos, served by /files/<key>
 *           (the key is a random UUID, so only people shown the job can find it)
 *  - cnic/  identity documents, readable only by reviewers via the admin API
 */

const IMAGE_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const ALLOWED_IMAGE_TYPES = Object.keys(IMAGE_EXT);
export const CONTENT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', '3gp': 'video/3gpp',
};

export type VideoExt = 'mp4' | 'webm' | 'mov' | '3gp';

let s3: S3Client | null = null;
const client = () => (s3 ??= new S3Client({ region: config.aws.region }));
export const usingS3 = () => Boolean(config.aws.s3Bucket);

const KEY_RE = /^(jobs|cnic)\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov|3gp)$/;
const newKey = (area: 'jobs' | 'cnic', ext: string) => `${area}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;

async function put(area: 'jobs' | 'cnic', data: Buffer, mime: string): Promise<string> {
  const ext = IMAGE_EXT[mime];
  if (!ext) throw new Error('Only JPG, PNG or WEBP photos are allowed');
  const key = newKey(area, ext);
  if (usingS3()) {
    await client().send(
      new PutObjectCommand({
        Bucket: config.aws.s3Bucket,
        Key: key,
        Body: data,
        ContentType: mime,
        ...(area === 'cnic' ? { ServerSideEncryption: 'AES256' as const } : {}),
      }),
    );
  } else {
    const file = path.join(config.uploadsDir, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data, { mode: 0o600 });
  }
  return key;
}

/** A job photo; returns the public app path /files/<key>. */
export async function saveImage(data: Buffer, mime: string): Promise<string> {
  return `/files/${await put('jobs', data, mime)}`;
}

/** A CNIC or selfie image; returns the bare key (never exposed publicly). */
export const saveIdentityImage = (data: Buffer, mime: string) => put('cnic', data, mime);

/**
 * What a video file really is, from its first bytes (never from the name or the
 * type the browser claims). null = not a video we accept.
 */
export function sniffVideo(head: Buffer): VideoExt | null {
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'webm'; // WebM / Matroska
  if (head.length < 12) return null;
  const box = head.toString('latin1', 4, 8);
  if (box === 'ftyp') {
    const brand = head.toString('latin1', 8, 12);
    if (brand === 'qt  ') return 'mov';
    if (brand.startsWith('3g')) return '3gp';
    return 'mp4';
  }
  // Older QuickTime files start straight with one of these boxes.
  return ['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(box) ? 'mov' : null;
}

/**
 * A job video that the upload left on disk. Streams it to S3 (or moves it into
 * the local uploads folder) and returns the public app path /files/<key>.
 */
export async function saveVideo(tmpFile: string, ext: VideoExt): Promise<string> {
  const key = newKey('jobs', ext);
  if (usingS3()) {
    const { size } = await fs.stat(tmpFile);
    await client().send(
      new PutObjectCommand({
        Bucket: config.aws.s3Bucket,
        Key: key,
        Body: createReadStream(tmpFile),
        ContentLength: size,
        ContentType: CONTENT_TYPE[ext],
      }),
    );
  } else {
    const file = path.join(config.uploadsDir, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.rename(tmpFile, file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
      await fs.copyFile(tmpFile, file); // the temp folder is on another disk
    }
    await fs.chmod(file, 0o600);
  }
  return `/files/${key}`;
}

/** Where to send the browser for a job photo or video: a signed S3 link, or a local file. */
export async function resolveFile(key: string): Promise<{ redirect: string } | { file: string } | null> {
  if (!KEY_RE.test(key) || !key.startsWith('jobs/')) return null;
  if (usingS3()) {
    const url = await getSignedUrl(client(), new GetObjectCommand({ Bucket: config.aws.s3Bucket, Key: key }), { expiresIn: 3600 });
    return { redirect: url };
  }
  return { file: path.join(config.uploadsDir, key) };
}

/** Raw bytes of any stored file (used for OCR, Gemini and the reviewer's view). */
export async function readImage(key: string): Promise<Buffer> {
  if (!KEY_RE.test(key)) throw new Error('Bad key');
  if (usingS3()) {
    const out = await client().send(new GetObjectCommand({ Bucket: config.aws.s3Bucket, Key: key }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }
  return fs.readFile(path.join(config.uploadsDir, key));
}

/** Size in bytes of a stored file, without reading it. */
export async function storedSize(key: string): Promise<number> {
  if (!KEY_RE.test(key)) throw new Error('Bad key');
  if (usingS3()) {
    const out = await client().send(new HeadObjectCommand({ Bucket: config.aws.s3Bucket, Key: key }));
    return out.ContentLength ?? 0;
  }
  return (await fs.stat(path.join(config.uploadsDir, key))).size;
}
