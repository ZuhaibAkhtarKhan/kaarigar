/** Job videos: what this phone can record, how long a chosen video is, and a still frame for lists. */

export const MAX_VIDEO_SECONDS = 60;

/** Recording formats in order of preference. MP4 (H.264) plays on every phone; WebM is the fallback. */
const RECORD_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,opus',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/** The format to record in, '' to let the browser choose, or null if this browser cannot record. */
export function recordType(): string | null {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return null;
  return RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

/** The frame a <video> is showing now, as a JPEG at most maxSide wide; null if it can't be drawn. */
export function grabFrame(video: HTMLVideoElement | null, maxSide = 960): Promise<Blob | null> {
  const w = video?.videoWidth ?? 0;
  const h = video?.videoHeight ?? 0;
  if (!video || !w || !h) return Promise.resolve(null);
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  try {
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
  } catch {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8));
}

/**
 * A chosen video's length in seconds and a still frame from near its start.
 * Either can be null when this browser cannot open the file (the upload still
 * goes ahead; the server checks the file itself).
 */
export function videoInfo(file: Blob): Promise<{ duration: number | null; poster: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    let duration: number | null = null;
    let done = false;
    const finish = (poster: Blob | null) => {
      if (done) return;
      done = true;
      clearTimeout(giveUp);
      clearTimeout(nudge);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve({ duration, poster });
    };
    const giveUp = setTimeout(() => finish(null), 8000);
    let nudge: ReturnType<typeof setTimeout> | undefined;
    v.onloadedmetadata = () => {
      duration = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null;
      v.currentTime = duration ? Math.min(1, duration / 3) : 0.1;
      // Some phones load no picture until the video plays; a muted play is allowed.
      nudge = setTimeout(() => { void v.play().then(() => v.pause()).catch(() => {}); }, 1500);
    };
    v.onseeked = () => { void grabFrame(v).then(finish); };
    v.onerror = () => finish(null);
    v.src = url;
  });
}

export const megabytes = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
