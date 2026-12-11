import { useEffect, useMemo, useRef, useState } from 'react';
import { Film, Loader2, Play, SwitchCamera, Upload, Video, X } from 'lucide-react';
import { ApiError, uploadWithProgress } from '../lib/api';
import { useApp, useT } from '../lib/app';
import { getConfig } from '../lib/phoneAuth';
import type { UploadedVideo } from '../lib/types';
import { clock, grabFrame, MAX_VIDEO_SECONDS, megabytes, recordType, videoInfo } from '../lib/video';
import { Sheet } from './ui';

/**
 * The customer's video of the problem: recorded here (small, about 1.2 Mbit/s,
 * kind to mobile data) or chosen from the phone. Shows upload progress and can
 * be cancelled. Built to sit in a two-column grid next to the photo picker.
 */
export function VideoPicker({ value, onChange, onBusyChange }: {
  value: UploadedVideo | null;
  onChange: (v: UploadedVideo | null) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const t = useT();
  const { toast } = useApp();
  const [maxMb, setMaxMb] = useState(100);
  useEffect(() => { getConfig().then((c) => setMaxMb(c.maxVideoMb || 100)).catch(() => {}); }, []);
  const canRecord = useMemo(() => recordType() !== null, []);
  const [choose, setChoose] = useState(false);
  const [recorder, setRecorder] = useState(false);
  /** null = idle; 'prep' = reading the file; 0..1 = uploading. */
  const [progress, setProgress] = useState<number | 'prep' | null>(null);
  const abort = useRef<(() => void) | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const busy = progress !== null;
  useEffect(() => { onBusyChange?.(busy); }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => abort.current?.(), []);

  const upload = async (file: File, poster: Blob | null) => {
    const form = new FormData();
    form.append('video', file, file.name || 'video');
    if (poster) form.append('poster', poster, 'poster.jpg');
    setProgress(0);
    const job = uploadWithProgress<UploadedVideo>('/uploads/video', form, (f) => setProgress(f));
    abort.current = job.abort;
    try {
      onChange(await job.promise);
    } catch (e) {
      if ((e as ApiError).status !== -1) toast((e as Error).message, 'bad');
    } finally {
      abort.current = null;
      setProgress(null);
    }
  };

  const pick = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    if (file.size > maxMb * 1048576) {
      toast(t(`This video is ${megabytes(file.size)} MB; the limit is ${maxMb} MB. Record a shorter one here instead.`,
        `Yeh video ${megabytes(file.size)} MB hai; hadd ${maxMb} MB hai. Yahan chhoti video record karein.`,
        `یہ ویڈیو ${megabytes(file.size)} MB ہے؛ حد ${maxMb} MB ہے۔ یہاں چھوٹی ویڈیو ریکارڈ کریں۔`), 'bad');
      return;
    }
    setProgress('prep');
    const info = await videoInfo(file);
    if (info.duration && info.duration > MAX_VIDEO_SECONDS + 1) {
      setProgress(null);
      toast(t(`Please choose a video of up to 1 minute (this one is ${clock(info.duration)}).`,
        `1 minute tak ki video chunein (yeh ${clock(info.duration)} ki hai).`,
        `1 منٹ تک کی ویڈیو چنیں (یہ ${clock(info.duration)} کی ہے)۔`), 'bad');
      return;
    }
    await upload(file, info.poster);
  };

  const openChooser = () => (canRecord ? setChoose(true) : fileInput.current?.click());

  let body;
  if (progress !== null) {
    const pct = typeof progress === 'number' ? Math.round(progress * 100) : 0;
    body = (
      <div className="flex h-28 flex-col justify-center gap-2 rounded-2xl border border-line bg-card px-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink-2">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <span className="flex-1">{progress === 'prep' ? t('Preparing…', 'Tayyar…', 'تیار…') : <span className="num">{pct}%</span>}</span>
          {typeof progress === 'number' && (
            <button type="button" onClick={() => abort.current?.()} className="grid h-7 w-7 place-items-center rounded-full bg-paper" aria-label={t('Cancel upload', 'Upload rokein', 'اپلوڈ روکیں')}><X className="h-4 w-4" /></button>
          )}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-paper">
          <div className="h-2 rounded-full bg-brand transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-[11px] text-muted">{t('Uploading video', 'Video upload ho rahi hai', 'ویڈیو اپلوڈ ہو رہی ہے')}</p>
      </div>
    );
  } else if (value) {
    body = (
      <div className="relative">
        <JobVideo src={value.url} poster={value.posterUrl} className="h-28" />
        <button type="button" onClick={() => onChange(null)} className="absolute end-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white" aria-label={t('Remove video', 'Video hatayein', 'ویڈیو ہٹائیں')}><X className="h-4 w-4" /></button>
      </div>
    );
  } else {
    body = (
      <button type="button" onClick={openChooser} className="flex h-28 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line bg-card text-muted">
        <Video className="h-6 w-6" />
        <span className="text-xs font-bold">{t('Add a video', 'Video lagayein', 'ویڈیو لگائیں')}</span>
        <span className="text-[10px]">{t('up to 1 min', '1 minute tak', '1 منٹ تک')}</span>
      </button>
    );
  }

  return (
    <>
      {body}
      <input ref={fileInput} type="file" accept="video/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <Sheet open={choose} onClose={() => setChoose(false)} title={t('Add a video', 'Video lagayein', 'ویڈیو لگائیں')}>
        <div className="space-y-2">
          <button type="button" onClick={() => { setChoose(false); setRecorder(true); }} className="flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><Video className="h-5 w-5" /></span>
            <span>
              <span className="block font-bold">{t('Record now', 'Abhi record karein', 'ابھی ریکارڈ کریں')}</span>
              <span className="block text-xs text-muted">{t('Show the problem and say what is wrong. Uses little data.', 'Masla dikhayein aur batayein. Kam data lagta hai.', 'مسئلہ دکھائیں اور بتائیں۔ کم ڈیٹا لگتا ہے۔')}</span>
            </span>
          </button>
          <button type="button" onClick={() => { setChoose(false); fileInput.current?.click(); }} className="flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-paper text-ink-2"><Upload className="h-5 w-5" /></span>
            <span>
              <span className="block font-bold">{t('Choose from phone', 'Phone se chunein', 'فون سے چنیں')}</span>
              <span className="block text-xs text-muted">{t(`Up to 1 minute and ${maxMb} MB`, `1 minute aur ${maxMb} MB tak`, `1 منٹ اور ${maxMb} MB تک`)}</span>
            </span>
          </button>
        </div>
      </Sheet>
      {recorder && (
        <VideoRecorder
          onClose={() => setRecorder(false)}
          onPickInstead={() => { setRecorder(false); fileInput.current?.click(); }}
          onDone={(file, poster) => { setRecorder(false); void upload(file, poster); }}
        />
      )}
    </>
  );
}

/** Full-screen camera that records up to a minute, back camera first. */
function VideoRecorder({ onDone, onClose, onPickInstead }: {
  onDone: (file: File, poster: Blob | null) => void;
  onClose: () => void;
  onPickInstead: () => void;
}) {
  const t = useT();
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const poster = useRef<Promise<Blob | null>>(Promise.resolve(null));
  const startedAt = useRef(0);
  const cancelled = useRef(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [failed, setFailed] = useState(false);

  // Open the camera (again when the person switches between back and front).
  useEffect(() => {
    let closed = false;
    const video = { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } };
    (async () => {
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      } catch {
        s = await navigator.mediaDevices.getUserMedia({ video, audio: false }); // no microphone: a silent video still helps
      }
      if (closed) return s.getTracks().forEach((tr) => tr.stop());
      stream.current = s;
      if (preview.current) {
        preview.current.srcObject = s;
        await preview.current.play().catch(() => {});
      }
      setReady(true);
    })().catch(() => setFailed(true));
    return () => {
      closed = true;
      setReady(false);
      stream.current?.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
    };
  }, [facing]);

  // Leaving mid-recording throws the recording away.
  useEffect(() => {
    cancelled.current = false; // (React's development mode mounts twice)
    return () => {
      cancelled.current = true;
      if (rec.current?.state === 'recording') rec.current.stop();
    };
  }, []);

  const stop = () => {
    if (rec.current?.state === 'recording') rec.current.stop();
    setRecording(false);
  };

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setSecs(s);
      if (s >= MAX_VIDEO_SECONDS) stop();
    }, 250);
    return () => clearInterval(id);
  }, [recording]);

  const start = () => {
    const s = stream.current;
    if (!s) return;
    const type = recordType() ?? '';
    const chunks: Blob[] = [];
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 1_200_000, audioBitsPerSecond: 64_000 });
    } catch {
      setFailed(true);
      return;
    }
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      if (cancelled.current) return;
      const mime = (r.mimeType || type || 'video/webm').split(';')[0];
      const file = new File(chunks, `video.${mime.includes('mp4') ? 'mp4' : 'webm'}`, { type: mime });
      onDone(file, await poster.current);
    };
    r.start(1000);
    rec.current = r;
    startedAt.current = Date.now();
    setSecs(0);
    setRecording(true);
    // A still frame for lists, taken a moment in (the camera stays on until it is taken).
    poster.current = new Promise((resolve) => setTimeout(() => void grabFrame(preview.current).then(resolve), 600));
  };

  return (
    <div className="fixed inset-0 z-[2000] flex flex-col bg-black text-white">
      <video ref={preview} muted playsInline autoPlay className={`min-h-0 flex-1 object-cover ${facing === 'user' ? '-scale-x-100' : ''}`} />
      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
        <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-black/50" aria-label={t('Close', 'Band karein', 'بند کریں')}><X className="h-6 w-6" /></button>
        <span className={`num rounded-full px-3 py-1 text-sm font-bold ${recording ? 'bg-danger' : 'bg-black/50'}`}>
          {recording ? '● ' : ''}{clock(secs)} / {clock(MAX_VIDEO_SECONDS)}
        </span>
        <button type="button" disabled={recording || !ready} onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
          className="grid h-11 w-11 place-items-center rounded-full bg-black/50 disabled:opacity-30" aria-label={t('Switch camera', 'Camera badlein', 'کیمرہ بدلیں')}><SwitchCamera className="h-6 w-6" /></button>
      </div>
      {failed ? (
        <div className="absolute inset-x-6 top-1/3 rounded-3xl bg-paper p-5 text-center text-ink">
          <Film className="mx-auto h-8 w-8 text-muted" />
          <p className="mt-2 font-bold">{t('Could not open the camera', 'Camera nahi khul saka', 'کیمرہ نہیں کھل سکا')}</p>
          <p className="mt-1 text-xs text-muted">{t('Allow camera access in your browser, or choose a video from your phone.', 'Browser mein camera ki ijazat dein, ya phone se video chunein.', 'براؤزر میں کیمرے کی اجازت دیں، یا فون سے ویڈیو چنیں۔')}</p>
          <button type="button" onClick={onPickInstead} className="mt-4 w-full rounded-2xl bg-ink py-3 text-sm font-bold text-white">{t('Choose from phone', 'Phone se chunein', 'فون سے چنیں')}</button>
        </div>
      ) : (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-black/80 to-transparent p-6 pb-10">
          <p className="text-center text-sm font-semibold">
            {recording ? t('Say what is wrong while you film', 'Film karte hue masla batayein', 'فلم بناتے ہوئے مسئلہ بتائیں') : t('Point at the problem, then tap to record', 'Masle ki taraf karein, phir record dabayein', 'مسئلے کی طرف کریں، پھر ریکارڈ دبائیں')}
          </p>
          <button type="button" disabled={!ready} onClick={recording ? stop : start}
            className="grid h-20 w-20 place-items-center rounded-full border-4 border-white disabled:opacity-40"
            aria-label={recording ? t('Stop recording', 'Recording rokein', 'ریکارڈنگ روکیں') : t('Start recording', 'Recording shuru karein', 'ریکارڈنگ شروع کریں')}>
            <span className={recording ? 'h-8 w-8 rounded-lg bg-danger' : 'h-16 w-16 rounded-full bg-danger'} />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A job video. It loads nothing until played when there is a still frame (data
 * costs money); if this phone can't play the format, it offers the file instead.
 */
export function JobVideo({ src, poster, className = 'h-56' }: { src: string; poster: string | null; className?: string }) {
  const t = useT();
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <a href={src} target="_blank" rel="noreferrer" className={`relative grid w-full place-items-center overflow-hidden rounded-2xl bg-ink text-white ${className}`}>
        {poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />}
        <span className="relative inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold">
          <Play className="h-3.5 w-3.5 fill-current" />{t('Open the video', 'Video kholein', 'ویڈیو کھولیں')}
        </span>
      </a>
    );
  }
  return (
    <video src={src} poster={poster ?? undefined} controls playsInline preload={poster ? 'none' : 'metadata'}
      onError={() => setFailed(true)} className={`w-full rounded-2xl bg-black object-contain ${className}`} />
  );
}

/** Small picture for lists: the photo, or the video's still frame, marked when there is a video. */
export function MediaThumb({ photo, video, poster, className = 'mt-2 h-32' }: { photo: string | null; video: string | null; poster: string | null; className?: string }) {
  const t = useT();
  const img = photo ?? poster;
  if (!img && !video) return null;
  return (
    <div className={`relative w-full overflow-hidden rounded-2xl bg-ink ${className}`}>
      {img && <img src={img} alt="" className="h-full w-full object-cover" />}
      {!img && <Play className="absolute inset-0 m-auto h-10 w-10 fill-white/80 text-white/80" />}
      {video && (
        <span className="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[11px] font-bold text-white">
          <Play className="h-3 w-3 fill-current" />{t('Video', 'Video', 'ویڈیو')}
        </span>
      )}
    </div>
  );
}
