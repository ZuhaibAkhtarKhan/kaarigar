import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, BadgeCheck, Camera, Clock, IdCard, Loader2, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useApp, useT } from '../../lib/app';
import type { CardRead, Me } from '../../lib/types';
import { getConfig } from '../../lib/phoneAuth';
import { compressImage } from '../../lib/util';
import { Button, Card } from '../../components/ui';

/** CNIC as the person types it: 3520212345671 → 35202-1234567-1 */
const formatCnic = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 13);
  return [d.slice(0, 5), d.slice(5, 12), d.slice(12)].filter(Boolean).join('-');
};

type Slot = 'front' | 'back' | 'selfie';

function ImageSlot({ label, hint, icon, file, onPick, selfie, busy, busyText }: {
  label: string; hint: string; icon: React.ReactNode; file: Blob | null; onPick: (b: Blob | null) => void; selfie?: boolean;
  busy?: boolean; busyText?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <label className="block cursor-pointer">
      <span className="text-xs font-bold text-ink-2">{label}</span>
      {url ? (
        <span className="relative mt-1 block">
          <img src={url} alt="" className="h-36 w-full rounded-2xl border border-line object-cover" />
          {busy && (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-2xl bg-black/55 text-white">
              <Loader2 className="h-6 w-6 animate-spin" /><span className="px-2 text-center text-[11px] font-bold">{busyText}</span>
            </span>
          )}
        </span>
      ) : (
        <span className="mt-1 flex h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line bg-paper text-muted">
          {icon}<span className="px-3 text-center text-[11px] font-semibold">{hint}</span>
        </span>
      )}
      <input type="file" accept="image/*" capture={selfie ? 'user' : 'environment'} className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          onPick(f ? await compressImage(f, 1800, 0.9) : null);
          e.target.value = '';
        }} />
    </label>
  );
}

export default function Verify() {
  const t = useT();
  const nav = useNavigate();
  const { me, setMe, toast } = useApp();
  const [cnic, setCnic] = useState('');
  const [fullName, setFullName] = useState(me?.name ?? '');
  const [fatherName, setFatherName] = useState('');
  const [dob, setDob] = useState('');
  const [files, setFiles] = useState<Record<Slot, Blob | null>>({ front: null, back: null, selfie: null });
  const [busy, setBusy] = useState(false);
  const [aiOn, setAiOn] = useState(false);
  const [reading, setReading] = useState(false);
  const [filled, setFilled] = useState(false);
  useEffect(() => { getConfig().then((c) => setAiOn(c.ai)).catch(() => {}); }, []);
  if (!me?.pro) return null;
  const v = me.pro.verification;

  /** Gemini reads the card front and fills the form; the handyman checks it. */
  const pickFront = async (b: Blob | null) => {
    setFiles((f) => ({ ...f, front: b }));
    if (!b || !aiOn) return;
    setReading(true);
    try {
      const form = new FormData();
      form.append('front', b, 'front.jpg');
      const r = await api<CardRead>('/verification/read-card', { method: 'POST', form });
      if (!r.cnic && !r.fullName && !r.dob) {
        toast(t('Could not read this card. Please retake it flat, in good light.', 'Card parha nahi gaya. Seedha, achi roshni mein dobara tasveer lein.', 'کارڈ پڑھا نہیں گیا۔ سیدھا، اچھی روشنی میں دوبارہ تصویر لیں۔'), 'bad');
        return;
      }
      if (r.cnic) setCnic(r.cnic);
      if (r.fullName) setFullName(r.fullName);
      if (r.fatherName) setFatherName(r.fatherName);
      if (r.dob) setDob(r.dob);
      setFilled(true);
      if (r.expiry && r.expiry !== 'lifetime' && r.expiry < new Date().toISOString().slice(0, 10)) {
        toast(t('This CNIC looks expired. Please renew it first.', 'Yeh CNIC expire lagta hai. Pehle renew karwa lein.', 'یہ شناختی کارڈ ایکسپائر لگتا ہے۔ پہلے تجدید کروا لیں۔'), 'bad');
      } else if (!r.isCnicFront) {
        toast(t('This does not look like the front of a CNIC. Please check.', 'Yeh CNIC ka saamna nahi lagta. Check karein.', 'یہ شناختی کارڈ کا سامنا نہیں لگتا۔ چیک کریں۔'));
      }
    } catch {
      // Reading is a convenience; typing always works.
    } finally {
      setReading(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('cnic', cnic);
      form.append('fullName', fullName);
      form.append('fatherName', fatherName);
      form.append('dob', dob);
      (Object.keys(files) as Slot[]).forEach((k) => form.append(k, files[k]!, `${k}.jpg`));
      setMe(await api<Me>('/verification', { method: 'POST', form }));
      toast(t('Submitted for review', 'Review ke liye bhej diya', 'جائزے کے لیے بھیج دیا'), 'good');
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="flex items-center gap-3 pb-3 pt-[calc(var(--sat)_+_0.75rem)]">
      <button onClick={() => nav(-1)} className="grid h-10 w-10 place-items-center rounded-2xl bg-card" aria-label="Back"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></button>
      <h1 className="urdu-adjust text-lg font-extrabold">{t('CNIC verification', 'CNIC tasdeeq', 'شناختی کارڈ کی تصدیق')}</h1>
    </div>
  );

  if (me.pro.cnicVerified) {
    return (
      <div className="px-4 pb-10">{header}
        <Card className="text-center">
          <BadgeCheck className="mx-auto h-12 w-12 text-sky" />
          <p className="mt-2 text-lg font-extrabold">{t('Your CNIC is verified', 'Aap ka CNIC verified hai', 'آپ کا شناختی کارڈ تصدیق شدہ ہے')}</p>
          <p className="mt-1 text-sm text-muted">{t('Customers see the verified badge on your offers.', 'Customers ko aap ki offers par verified nishan dikhta hai.', 'گاہکوں کو آپ کی آفرز پر تصدیق کا نشان دکھتا ہے۔')}</p>
        </Card>
      </div>
    );
  }

  if (v?.status === 'pending') {
    return (
      <div className="px-4 pb-10">{header}
        <Card className="text-center">
          <Clock className="mx-auto h-12 w-12 text-brand" />
          <p className="mt-2 text-lg font-extrabold">{t('Under review', 'Review ho raha hai', 'جائزہ جاری ہے')}</p>
          <p className="mt-1 text-sm text-muted">
            {t(`CNIC ending ${v.cnicLast4}. A reviewer checks your card and selfie, usually within a day. You will be notified here.`,
              `CNIC jis ke aakhir mein ${v.cnicLast4} hai. Reviewer aap ka card aur selfie check karta hai, aksar ek din mein. Aap ko yahin bataya jayega.`,
              `شناختی کارڈ جس کے آخر میں ${v.cnicLast4} ہے۔ ریویوور آپ کا کارڈ اور سیلفی چیک کرتا ہے، اکثر ایک دن میں۔ آپ کو یہیں بتایا جائے گا۔`)}
          </p>
        </Card>
      </div>
    );
  }

  const ready = /^\d{5}-\d{7}-\d$/.test(cnic) && fullName.trim().length >= 3 && fatherName.trim().length >= 3 && dob && files.front && files.back && files.selfie;

  return (
    <div className="px-4 pb-10">{header}
      {v?.status === 'rejected' && (
        <div className="mb-4 flex gap-2 rounded-2xl bg-danger/10 p-3 text-sm text-danger">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <div><b>{t('Not approved', 'Manzoor nahi hua', 'منظور نہیں ہوا')}:</b> <span dir="auto">{v.reason}</span><br />
            <span className="text-xs">{t('Please fix this and submit again.', 'Theek kar ke dobara bhejein.', 'درست کر کے دوبارہ بھیجیں۔')}</span></div>
        </div>
      )}
      <p className="mb-4 text-sm text-muted">
        {t('Customers let you into their homes, so every handyman on Kaarigar is identity-checked. Your CNIC images are stored privately and seen only by our reviewers.',
          'Customers aap ko ghar mein bulate hain, is liye har kaarigar ki shanakht check hoti hai. CNIC ki tasveerein private rehti hain, sirf reviewers dekhte hain.',
          'گاہک آپ کو گھر بلاتے ہیں، اس لیے ہر کاریگر کی شناخت چیک ہوتی ہے۔ شناختی کارڈ کی تصاویر نجی رہتی ہیں، صرف ریویوورز دیکھتے ہیں۔')}
      </p>
      <Card className="space-y-4">
        {aiOn && !filled && (
          <p className="flex items-start gap-2 rounded-2xl bg-brand-soft p-3 text-xs font-semibold text-brand-dark">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            {t('Take a photo of the card front first. We will fill in your details from it.', 'Pehle card ke saamnay ki tasveer lein. Hum aap ki tafseelat khud bhar denge.', 'پہلے کارڈ کے سامنے کی تصویر لیں۔ ہم آپ کی تفصیلات خود بھر دیں گے۔')}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <ImageSlot label={t('Card front', 'Card ka saamna', 'کارڈ کا سامنا')} hint={t('Flat, in good light, all text readable', 'Seedha, achi roshni, sab likha parha jaye', 'سیدھا، اچھی روشنی، سب لکھا پڑھا جائے')}
            icon={<IdCard className="h-6 w-6" />} file={files.front} onPick={pickFront}
            busy={reading} busyText={t('Reading your card…', 'Card parh rahe hain…', 'کارڈ پڑھ رہے ہیں…')} />
          <ImageSlot label={t('Card back', 'Card ki pusht', 'کارڈ کی پشت')} hint={t('Flat, in good light', 'Seedha, achi roshni', 'سیدھا، اچھی روشنی')}
            icon={<IdCard className="h-6 w-6" />} file={files.back} onPick={(b) => setFiles((f) => ({ ...f, back: b }))} />
        </div>
        {filled && (
          <p className="flex items-start gap-2 rounded-2xl bg-money-soft p-3 text-xs font-semibold text-money">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            {t('Filled from your card. Please check every detail before sending.', 'Card se bhar diya. Bhejne se pehle har cheez check karein.', 'کارڈ سے بھر دیا۔ بھیجنے سے پہلے ہر چیز چیک کریں۔')}
          </p>
        )}
        <div>
          <label className="text-xs font-bold text-ink-2">{t('CNIC number', 'CNIC number', 'شناختی کارڈ نمبر')}</label>
          <input value={cnic} onChange={(e) => setCnic(formatCnic(e.target.value))} inputMode="numeric" placeholder="35202-1234567-1" dir="ltr"
            className="num mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 text-lg font-bold tracking-wider outline-none focus:border-ink" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-2">{t('Name (exactly as on the card)', 'Naam (bilkul card jaisa)', 'نام (بالکل کارڈ جیسا)')}</label>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} dir="ltr" className="mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 font-semibold outline-none focus:border-ink" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-2">{t('Father / husband name', 'Walid / shohar ka naam', 'والد / شوہر کا نام')}</label>
          <input value={fatherName} onChange={(e) => setFatherName(e.target.value)} dir="ltr" className="mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 font-semibold outline-none focus:border-ink" />
        </div>
        <div>
          <label className="text-xs font-bold text-ink-2">{t('Date of birth', 'Tareekh-e-paidaish', 'تاریخ پیدائش')}</label>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} max={new Date().toISOString().slice(0, 10)} dir="ltr"
            className="mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 font-semibold outline-none focus:border-ink" />
        </div>
        <ImageSlot selfie label={t('Selfie holding your card', 'Card haath mein pakar kar selfie', 'کارڈ ہاتھ میں پکڑ کر سیلفی')}
          hint={t('Your face and the card front both visible', 'Chehra aur card dono nazar aayein', 'چہرہ اور کارڈ دونوں نظر آئیں')}
          icon={<span className="flex gap-1"><UserRound className="h-6 w-6" /><Camera className="h-6 w-6" /></span>} file={files.selfie} onPick={(b) => setFiles((f) => ({ ...f, selfie: b }))} />
        <Button className="w-full" size="lg" loading={busy} disabled={!ready || reading} onClick={submit}>
          {t('Submit for review', 'Review ke liye bhejein', 'جائزے کے لیے بھیجیں')}
        </Button>
        <p className="text-center text-[11px] text-muted">
          {t('You must be 18 or older. One CNIC can be used by only one account.', 'Umar 18 saal ya zyada honi chahiye. Ek CNIC sirf ek account par.', 'عمر 18 سال یا زیادہ ہونی چاہیے۔ ایک شناختی کارڈ صرف ایک اکاؤنٹ پر۔')}
        </p>
      </Card>
    </div>
  );
}
