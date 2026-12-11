import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet';
import { Camera, Check, Loader2, Mic, MicOff, Send, Volume2, X } from 'lucide-react';
import { api, post } from '../lib/api';
import { useApp, useT } from '../lib/app';
import type { JobDetail, JobStatus } from '../lib/types';
import { compressImage, speak, speechRecognition, statusLabel, timeAgo, typedText } from '../lib/util';

export function JobMap({ lat, lng, me, height = 170 }: { lat: number; lng: number; me?: { lat: number; lng: number } | null; height?: number }) {
  const center: [number, number] = me ? [(lat + me.lat) / 2, (lng + me.lng) / 2] : [lat, lng];
  return (
    <div style={{ height }} className="overflow-hidden rounded-2xl border border-line" dir="ltr">
      <MapContainer center={center} zoom={me ? 12 : 14} scrollWheelZoom={false} zoomControl={false} attributionControl={false} style={{ height: '100%' }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <CircleMarker center={[lat, lng]} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#ff7a1a', fillOpacity: 1 }}>
          <Tooltip permanent direction="top" offset={[0, -10]}>Job</Tooltip>
        </CircleMarker>
        {me && <CircleMarker center={[me.lat, me.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#16130f', fillOpacity: 1 }} />}
      </MapContainer>
    </div>
  );
}

export const directionsLink = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

const STEPS: JobStatus[] = ['assigned', 'on_the_way', 'arrived', 'in_progress', 'completed'];

export function Progress({ status }: { status: JobStatus }) {
  const t = useT();
  const idx = STEPS.indexOf(status);
  return (
    <div className="flex items-start gap-1" >
      {STEPS.map((s, i) => (
        <div key={s} className="flex flex-1 flex-col items-center gap-1.5 text-center">
          <div className={`h-1.5 w-full rounded-full ${i <= idx ? 'bg-money' : 'bg-line'}`} />
          <span className={`text-[10px] font-bold leading-tight ${i === idx ? 'text-ink' : 'text-muted'}`}>{statusLabel(s, t)}</span>
        </div>
      ))}
    </div>
  );
}

const QUICK = {
  customer: [
    ['Where are you?', 'Aap kahan hain?', 'آپ کہاں ہیں؟'],
    ['Please call me', 'Mujhe call karein', 'مجھے کال کریں'],
    ['Gate is open', 'Gate khula hai', 'گیٹ کھلا ہے'],
  ],
  pro: [
    ['On my way', 'Main raste mein hoon', 'میں راستے میں ہوں'],
    ['Reaching in 10 min', '10 minute mein pohanch raha hoon', '10 منٹ میں پہنچ رہا ہوں'],
    ['I am at the gate', 'Main gate par hoon', 'میں گیٹ پر ہوں'],
  ],
} as const;

export function Chat({ job, role }: { job: JobDetail; role: 'customer' | 'pro' }) {
  const t = useT();
  const { toast } = useApp();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [job.messages.length]);

  const send = async (msg: string) => {
    if (!msg.trim()) return;
    setSending(true);
    try {
      await post(`/jobs/${job.id}/messages`, { text: msg });
      setText('');
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <div className="max-h-64 space-y-2 overflow-y-auto">
        {job.messages.length === 0 && <p className="py-2 text-center text-xs text-muted">{t('No messages yet', 'Abhi koi message nahi', 'ابھی کوئی پیغام نہیں')}</p>}
        {job.messages.map((m) => (
          <div key={m.id} className={`flex ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
            <div dir="auto" className={`max-w-[80%] rounded-2xl px-3 py-2 text-start text-sm ${typedText(m.text)} ${m.fromMe ? 'bg-ink text-white' : 'bg-paper text-ink'}`}>
              {m.text}
              <div className={`num mt-0.5 text-[10px] ${m.fromMe ? 'text-white/60' : 'text-muted'}`}>{timeAgo(m.createdAt, t)}</div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {QUICK[role].map((q) => (
          <button key={q[0]} onClick={() => send(t(q[0], q[1], q[2]))} className="shrink-0 rounded-full border border-line bg-paper px-3 py-1.5 text-xs font-bold">
            {t(q[0], q[1], q[2])}
          </button>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
          placeholder={t('Type a message…', 'Message likhein…', 'پیغام لکھیں…')}
          className="h-11 flex-1 rounded-2xl border border-line bg-paper px-3 text-sm outline-none focus:border-ink" />
        <button disabled={sending || !text.trim()} className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-white disabled:opacity-40" aria-label="Send">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}

/** Speak instead of type. Chrome on Android supports Urdu (ur-PK) speech recognition for free, on the phone. */
export function VoiceButton({ onText }: { onText: (text: string) => void }) {
  const { lang, toast } = useApp();
  const t = useT();
  const [listening, setListening] = useState(false);
  const recRef = useRef<ReturnType<typeof speechRecognition>>(null);

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = speechRecognition();
    if (!rec) {
      toast(t('Voice typing is not supported in this browser. Try Chrome.', 'Is browser mein voice typing nahi chalti. Chrome try karein.', 'اس براؤزر میں آواز سے لکھنا نہیں چلتا۔ کروم استعمال کریں۔'), 'bad');
      return;
    }
    rec.lang = lang === 'en' ? 'en-PK' : 'ur-PK';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results).map((r) => r[0].transcript).join(' ');
      if (text) onText(text);
    };
    rec.onerror = (e) => e.error !== 'aborted' && toast(t('Could not hear you. Try again.', 'Awaaz nahi aayi. Dobara koshish karein.', 'آواز نہیں آئی۔ دوبارہ کوشش کریں۔'), 'bad');
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <button type="button" onClick={toggle} aria-label="Speak"
      className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${listening ? 'bg-danger text-white' : 'bg-ink text-white'}`}>
      {listening && <span className="animate-pulse-ring absolute inset-0 rounded-2xl bg-danger" />}
      {listening ? <MicOff className="relative h-5 w-5" /> : <Mic className="h-5 w-5" />}
    </button>
  );
}

export function SpeakButton({ text }: { text: string }) {
  const { lang } = useApp();
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); speak(text, lang); }} aria-label="Read aloud"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-paper text-ink-2 active:scale-95">
      <Volume2 className="h-4.5 w-4.5" />
    </button>
  );
}

export function PhotoPicker({ value, onChange, compact }: { value: string | null; onChange: (url: string | null) => void; compact?: boolean }) {
  const t = useT();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const form = new FormData();
      form.append('file', blob, 'photo.jpg');
      const { url } = await api<{ url: string }>('/uploads', { method: 'POST', form });
      onChange(url);
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  if (value) {
    return (
      <div className="relative">
        <img src={value} alt="" className={`${compact ? 'h-28' : 'h-40'} w-full rounded-2xl object-cover`} />
        <button type="button" onClick={() => onChange(null)} className="absolute end-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white" aria-label="Remove photo"><X className="h-4 w-4" /></button>
      </div>
    );
  }
  return (
    <label className={`flex ${compact ? 'h-28' : 'h-24'} cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line bg-card text-muted`}>
      {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
      <span className="text-xs font-bold">{compact ? t('Add a photo', 'Tasveer lagayein', 'تصویر لگائیں') : t('Add a photo (optional)', 'Tasveer lagayein (zaroori nahi)', 'تصویر لگائیں (ضروری نہیں)')}</span>
      {compact && <span className="text-[10px]">{t('optional', 'zaroori nahi', 'ضروری نہیں')}</span>}
      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </label>
  );
}

const EVENT_TEXT: Record<string, [string, string, string]> = {
  posted: ['Request posted', 'Request post hui', 'درخواست پوسٹ ہوئی'],
  offer: ['Offer received', 'Offer aayi', 'آفر آئی'],
  raised: ['Price raised', 'Qeemat barhai', 'قیمت بڑھائی'],
  hired: ['Handyman hired', 'Kaarigar hire hua', 'کاریگر ہائر ہوا'],
  on_the_way: ['On the way', 'Raste mein', 'راستے میں'],
  arrived: ['Arrived', 'Pohanch gaya', 'پہنچ گیا'],
  started: ['Work started (code verified)', 'Kaam shuru (code verify)', 'کام شروع (کوڈ تصدیق)'],
  extra_requested: ['Extra cost requested', 'Extra kharcha manga', 'اضافی خرچہ مانگا'],
  extra_approved: ['Extra cost approved', 'Extra kharcha manzoor', 'اضافی خرچہ منظور'],
  extra_rejected: ['Extra cost declined', 'Extra kharcha namanzoor', 'اضافی خرچہ نامنظور'],
  completed: ['Job completed', 'Kaam mukammal', 'کام مکمل'],
  paid: ['Payment received', 'Payment mil gayi', 'ادائیگی مل گئی'],
  cancelled: ['Cancelled', 'Cancel hua', 'منسوخ ہوا'],
  pro_cancelled: ['Handyman cancelled; request reopened', 'Kaarigar ne cancel kiya; request dobara khuli', 'کاریگر نے منسوخ کیا؛ درخواست دوبارہ کھلی'],
  expired: ['Expired', 'Waqt khatam', 'وقت ختم'],
};

export function Timeline({ job }: { job: JobDetail }) {
  const t = useT();
  const events = job.events.filter((e, i, arr) => e.type !== 'offer' || arr.findIndex((x) => x.type === 'offer') === i);
  return (
    <ol className="space-y-3">
      {events.map((e, i) => (
        <li key={i} className="flex items-center gap-3 text-sm">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-money-soft text-money"><Check className="h-3.5 w-3.5" /></span>
          <span className="flex-1 font-semibold">{EVENT_TEXT[e.type] ? t(...EVENT_TEXT[e.type]) : e.type}</span>
          <span className="num text-xs text-muted">{new Date(e.at).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</span>
        </li>
      ))}
    </ol>
  );
}
