import type { JobStatus, Lang, Timing, Verdict } from './types';

export const rs = (n: number | null | undefined) => `Rs ${Math.round(n ?? 0).toLocaleString('en-PK')}`;

type T = (en: string, roman: string, ur: string) => string;

export function timeAgo(ts: number, t: T) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return t('just now', 'abhi abhi', 'ابھی ابھی');
  const m = Math.floor(s / 60);
  if (m < 60) return t(`${m} min ago`, `${m} min pehle`, `${m} منٹ پہلے`);
  const h = Math.floor(m / 60);
  if (h < 24) return t(`${h} h ago`, `${h} ghante pehle`, `${h} گھنٹے پہلے`);
  const d = Math.floor(h / 24);
  return t(`${d} d ago`, `${d} din pehle`, `${d} دن پہلے`);
}

export function minutesLeft(ts: number | null) {
  return ts == null ? null : Math.max(0, Math.ceil((ts - Date.now()) / 60000));
}

/** Class for text someone typed: Nastaliq needs taller lines when it is written in Urdu script. */
export const typedText = (s: string | null | undefined) => (s && /[\u0600-\u06FF]/.test(s) ? 'urdu-typed' : '');

/** "1 job", "3 jobs" (Urdu uses one word for both). */
export const jobsWord = (n: number, t: T) => (n === 1 ? t('job', 'job', 'کام') : t('jobs', 'jobs', 'کام'));

/** How the customer paid, as the handyman recorded it. */
export function paidWith(method: string | null | undefined, t: T) {
  switch (method) {
    case 'cash': return t('Cash', 'Cash', 'نقد');
    case 'jazzcash': return 'JazzCash';
    case 'easypaisa': return 'Easypaisa';
    case 'bank': return t('Bank transfer', 'Bank transfer', 'بینک ٹرانسفر');
    case 'other': return t('Other', 'Other', 'دیگر');
    default: return method ?? '';
  }
}

export function statusLabel(s: JobStatus, t: T) {
  const map: Record<JobStatus, [string, string, string]> = {
    open: ['Finding handymen', 'Kaarigar dhoond rahe hain', 'کاریگر ڈھونڈ رہے ہیں'],
    assigned: ['Handyman hired', 'Kaarigar mil gaya', 'کاریگر مل گیا'],
    on_the_way: ['On the way', 'Raste mein hai', 'راستے میں ہے'],
    arrived: ['Arrived', 'Pohanch gaya', 'پہنچ گیا'],
    in_progress: ['Work in progress', 'Kaam jaari hai', 'کام جاری ہے'],
    completed: ['Completed', 'Kaam mukammal', 'کام مکمل'],
    cancelled: ['Cancelled', 'Cancel ho gaya', 'منسوخ'],
    expired: ['Expired', 'Waqt khatam', 'وقت ختم'],
  };
  return t(...map[s]);
}

export const statusTone = (s: JobStatus) =>
  s === 'open' ? 'bg-brand-soft text-brand-dark'
    : s === 'completed' ? 'bg-money-soft text-money'
      : s === 'cancelled' || s === 'expired' ? 'bg-line text-muted'
        : 'bg-sky-soft text-sky';

export function timingLabel(x: Timing, t: T) {
  const map: Record<Timing, [string, string, string]> = {
    now: ['Right now', 'Abhi', 'ابھی'],
    today: ['Today', 'Aaj', 'آج'],
    tomorrow: ['Tomorrow', 'Kal', 'کل'],
    flexible: ['Anytime', 'Jab bhi', 'جب بھی'],
  };
  return t(...map[x]);
}

export function verdictLabel(v: Verdict, t: T) {
  const map: Record<Verdict, [string, string, string]> = {
    low: ['Below market', 'Kam qeemat', 'کم قیمت'],
    fair: ['Fair price', 'Munasib qeemat', 'مناسب قیمت'],
    good: ['Above market', 'Achi qeemat', 'اچھی قیمت'],
  };
  return t(...map[v]);
}
export const verdictTone = (v: Verdict) =>
  v === 'low' ? 'bg-danger-soft text-danger' : v === 'good' ? 'bg-money-soft text-money' : 'bg-sky-soft text-sky';

export const round50 = (n: number) => Math.max(100, Math.round(n / 50) * 50);

/** WhatsApp is how Pakistan talks business: deep links cost nothing and need no API. */
export function whatsappLink(phone: string | null | undefined, text: string) {
  const digits = (phone ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
export const shareOnWhatsApp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

// ---------------- Voice ----------------

type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };

export function speechRecognition(): SR | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}
export const voiceInputSupported = () => Boolean(speechRecognition());

/** Read text aloud, in Urdu where the phone has an Urdu voice. Helps handymen who read slowly. */
export function speak(text: string, lang: Lang) {
  if (!('speechSynthesis' in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices();
  const want = lang === 'en' ? ['en-PK', 'en-IN', 'en-GB', 'en'] : ['ur-PK', 'ur', 'hi-IN', 'en-IN'];
  const voice = want.map((code) => voices.find((v) => v.lang.toLowerCase().startsWith(code.toLowerCase()))).find(Boolean);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? want[0];
  u.rate = 0.95;
  synth.speak(u);
  return true;
}

// ---------------- Photos ----------------

/** Shrink photos on the phone before upload: saves the customer's mobile data. */
export async function compressImage(file: File, maxSide = 1280, quality = 0.78): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', quality));
}

// ---------------- Alerts ----------------

let audio: AudioContext | null = null;
export function ding(kind: 'new' | 'good' = 'new') {
  try {
    audio ??= new AudioContext();
    const notes = kind === 'new' ? [880, 1175] : [660, 880, 1320];
    notes.forEach((f, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      const t0 = audio!.currentTime + i * 0.12;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.connect(g).connect(audio!.destination);
      o.start(t0);
      o.stop(t0 + 0.3);
    });
    navigator.vibrate?.(kind === 'new' ? [120, 60, 120] : 80);
  } catch {
    /* sound is a nice-to-have */
  }
}
