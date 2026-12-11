import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Clock, MapPin, MessageCircle, Phone, RotateCcw, ShieldCheck, TrendingUp } from 'lucide-react';
import { post } from '../../lib/api';
import { useApp, useCategory, useResource, useT, useText3 } from '../../lib/app';
import type { JobDetail, Offer } from '../../lib/types';
import { ding, jobsWord, minutesLeft, paidWith, rs, round50, timingLabel, typedText, whatsappLink } from '../../lib/util';
import { AvatarLink, Button, Card, JobHeader, ProLine, SectionTitle, Sheet, Spinner, StarPicker, Stars } from '../../components/ui';
import { Chat, JobMap, Progress, Timeline } from '../../components/job';
import { JobVideo } from '../../components/video';
import { Row } from './NewJob';

export default function CustomerJobPage() {
  const { id } = useParams();
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const nav = useNavigate();
  const { toast } = useApp();
  const { data: job, error, reload } = useResource<JobDetail>(`/jobs/${id}`, { live: (e) => e.jobId === id, pollMs: 8000 });
  const [hire, setHire] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const seenOffers = useRef<Set<string>>(new Set());

  // A soft chime when a new offer lands, like a ride-hailing app.
  useEffect(() => {
    if (!job) return;
    const fresh = job.offers.filter((o) => !seenOffers.current.has(o.id));
    if (seenOffers.current.size > 0 && fresh.length > 0 && job.status === 'open') ding('new');
    job.offers.forEach((o) => seenOffers.current.add(o.id));
  }, [job]);

  if (error) return <div className="p-6 text-center text-sm text-danger">{error}</div>;
  if (!job) return <Spinner />;

  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    try {
      await fn();
      if (okText) toast(okText, 'good');
      await reload();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const c = cat(job.category);
  const pendingExtra = job.extras.find((x) => x.status === 'pending');
  const canCancel = ['open', 'assigned', 'on_the_way', 'arrived'].includes(job.status);

  return (
    <div className="pb-10">
      <JobHeader title={<>{c?.icon} {text3(job.title)}</>} sub={`${job.area} · ${timingLabel(job.timing, t)}`} onBack={() => nav('/')}>
        {job.status === 'open' && <SearchPanel job={job} busy={busy} act={act} />}
      </JobHeader>

      <div className="space-y-4 px-4">
        {job.status === 'open' && <OfferList job={job} busy={busy} onHire={setHire} act={act} />}

        {['assigned', 'on_the_way', 'arrived', 'in_progress'].includes(job.status) && job.pro && (
          <>
            <Card><Progress status={job.status} /></Card>
            <ProCard job={job} />
            {pendingExtra && (
              <Card className="animate-pop border-2 border-sky">
                <p className="text-xs font-extrabold uppercase tracking-wide text-sky">{t('Needs your approval', 'Aap ki manzoori chahiye', 'آپ کی منظوری چاہیے')}</p>
                <p className="mt-1 text-lg font-extrabold">{t('Extra cost', 'Extra kharcha', 'اضافی خرچہ')}: <span className="num">{rs(pendingExtra.amount)}</span></p>
                <p dir="auto" className={`mt-1 text-start text-sm text-ink-2 ${typedText(pendingExtra.reason)}`}>{pendingExtra.reason}</p>
                {pendingExtra.photoUrl && <img src={pendingExtra.photoUrl} alt="" className="mt-2 h-36 w-full rounded-2xl object-cover" />}
                <p className="mt-2 text-xs text-muted">
                  {t(`New total if approved: ${rs((job.agreedPrice ?? 0) + job.extrasTotal + pendingExtra.amount)}`,
                    `Manzoori par naya total: ${rs((job.agreedPrice ?? 0) + job.extrasTotal + pendingExtra.amount)}`,
                    `منظوری پر نیا ٹوٹل: ${rs((job.agreedPrice ?? 0) + job.extrasTotal + pendingExtra.amount)}`)}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="danger" disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/extras/${pendingExtra.id}/decide`, { approve: false }))}>{t('Decline', 'Nahi', 'نہیں')}</Button>
                  <Button variant="money" disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/extras/${pendingExtra.id}/decide`, { approve: true }), t('Approved', 'Manzoor', 'منظور'))}>{t('Approve', 'Manzoor', 'منظور')}</Button>
                </div>
              </Card>
            )}
            <Card>
              <Row k={t('Agreed price', 'Tay shuda qeemat', 'طے شدہ قیمت')} v={rs(job.agreedPrice)} />
              {job.extrasTotal > 0 && <div className="mt-1"><Row k={t('Approved extras', 'Manzoor extras', 'منظور شدہ اضافی')} v={`+ ${rs(job.extrasTotal)}`} /></div>}
              <p className="mt-2 text-xs text-muted">{t('Pay after the work is done: cash, JazzCash, Easypaisa or bank transfer.', 'Kaam ke baad payment: cash, JazzCash, Easypaisa ya bank transfer.', 'کام کے بعد ادائیگی: کیش، جاز کیش، ایزی پیسہ یا بینک ٹرانسفر۔')}</p>
            </Card>
            <SectionTitle>{t('Chat', 'Chat', 'چیٹ')}</SectionTitle>
            <Card><Chat job={job} role="customer" /></Card>
            <JobMap lat={job.lat} lng={job.lng} />
          </>
        )}

        {job.status === 'completed' && <CompletedState job={job} act={act} busy={busy} />}

        {(job.status === 'cancelled' || job.status === 'expired') && (
          <Card className="text-center">
            <p className="text-lg font-extrabold">{job.status === 'expired' ? t('No handyman was hired in time', 'Waqt par koi kaarigar hire nahi hua', 'وقت پر کوئی کاریگر ہائر نہیں ہوا') : t('Request cancelled', 'Request cancel ho gayi', 'درخواست منسوخ')}</p>
            {job.cancelReason && <p className="mt-1 text-sm text-muted">{job.cancelReason}</p>}
            <Button className="mt-4" onClick={() => nav('/new', { state: { prefill: { category: job.category, taskKey: job.taskKey, description: job.description, offerPrice: round50(job.offerPrice * 1.1) } } })}>
              <RotateCcw className="h-4 w-4" /> {t('Post again at a better price', 'Behtar qeemat par dobara', 'بہتر قیمت پر دوبارہ')}
            </Button>
          </Card>
        )}

        {(job.description || job.photoUrl || job.videoUrl) && (
          <>
            <SectionTitle>{t('Details', 'Tafseel', 'تفصیل')}</SectionTitle>
            <Card className="space-y-3">
              {job.description && <p dir="auto" className={`text-start text-sm ${typedText(job.description)}`}>{job.description}</p>}
              {job.photoUrl && <img src={job.photoUrl} alt="" className="h-44 w-full rounded-2xl object-cover" />}
              {job.videoUrl && <JobVideo src={job.videoUrl} poster={job.videoPosterUrl} />}
              <p dir="auto" className="flex items-start gap-1 text-start text-xs text-muted"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />{[job.address, job.locality, job.city, job.district !== job.city ? job.district : ''].filter(Boolean).join(', ')}{job.landmark ? ` · ${job.landmark}` : ''}</p>
            </Card>
          </>
        )}

        {job.events.length > 0 && (
          <>
            <SectionTitle>{t('Timeline', 'Waqt ki tarteeb', 'ٹائم لائن')}</SectionTitle>
            <Card><Timeline job={job} /></Card>
          </>
        )}

        {canCancel && (
          <button onClick={() => setCancelOpen(true)} className="w-full py-3 text-sm font-bold text-danger">{t('Cancel request', 'Request cancel karein', 'درخواست منسوخ کریں')}</button>
        )}
      </div>

      <Sheet open={Boolean(hire)} onClose={() => setHire(null)} title={t('Hire this handyman?', 'Is kaarigar ko hire karein?', 'اس کاریگر کو ہائر کریں؟')}>
        {hire && (
          <>
            <div className="flex items-center gap-3 rounded-2xl bg-card p-3">
              <AvatarLink to={`/u/${hire.pro.id}`} name={hire.pro.name} />
              <div className="min-w-0 flex-1">
                <ProLine name={hire.pro.name} verified={hire.pro.cnicVerified} to={`/u/${hire.pro.id}`} />
                <p className="text-xs text-muted"><Stars value={hire.pro.rating} size={12} /> · {hire.pro.jobsDone} {jobsWord(hire.pro.jobsDone, t)}</p>
              </div>
              <p className="num text-xl font-extrabold">{rs(hire.price)}</p>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-muted">
              <li>• {t('You pay after the work, directly to the handyman.', 'Payment kaam ke baad, seedha kaarigar ko.', 'ادائیگی کام کے بعد، سیدھا کاریگر کو۔')}</li>
              <li>• {t('Any extra cost (parts) needs your approval in the app.', 'Koi bhi extra kharcha (parts) app mein aap ki manzoori se.', 'کوئی بھی اضافی خرچہ (پرزے) ایپ میں آپ کی منظوری سے۔')}</li>
              <li>• {t('Your phone and address are shared with the handyman only now.', 'Aap ka number aur pata sirf ab usay dikhega.', 'آپ کا نمبر اور پتہ صرف اب اسے دکھے گا۔')}</li>
            </ul>
            <Button variant="money" size="lg" className="mt-4 w-full" loading={busy}
              onClick={() => act(async () => { await post(`/jobs/${job.id}/offers/${hire.id}/accept`); setHire(null); ding('good'); }, t('Handyman hired!', 'Kaarigar hire ho gaya!', 'کاریگر ہائر ہو گیا!'))}>
              {t('Confirm & hire for', 'Confirm, hire karein', 'تصدیق، ہائر کریں')} <span className="num">{rs(hire.price)}</span>
            </Button>
          </>
        )}
      </Sheet>

      <Sheet open={cancelOpen} onClose={() => setCancelOpen(false)} title={t('Cancel this request?', 'Request cancel karein?', 'درخواست منسوخ کریں؟')}>
        <div className="flex flex-wrap gap-2">
          {[t('Found someone else', 'Kisi aur se karwa liya', 'کسی اور سے کروا لیا'), t('Problem fixed itself', 'Masla khud theek ho gaya', 'مسئلہ خود ٹھیک ہو گیا'), t('Too expensive', 'Bohat mehnga', 'بہت مہنگا'), t('Handyman is late', 'Kaarigar late hai', 'کاریگر لیٹ ہے')].map((r) => (
            <button key={r} onClick={() => setReason(r)} className={`rounded-full border px-3 py-2 text-xs font-bold ${reason === r ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>{r}</button>
          ))}
        </div>
        <Button variant="danger" className="mt-4 w-full" loading={busy} onClick={() => act(async () => { await post(`/jobs/${job.id}/cancel`, { reason }); setCancelOpen(false); })}>
          {t('Yes, cancel', 'Haan, cancel', 'ہاں، منسوخ')}
        </Button>
      </Sheet>
    </div>
  );
}

/** Live state of an open request, in the dark header: who has answered, time left, and a quick way to raise the price. */
function SearchPanel({ job, busy, act }: { job: JobDetail; busy: boolean; act: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const t = useT();
  const [, force] = useState(0);
  useEffect(() => {
    const i = setInterval(() => force((n) => n + 1), 30000);
    return () => clearInterval(i);
  }, []);
  const left = minutesLeft(job.expiresAt);
  const count = job.offers.filter((o) => o.status === 'pending').length;
  const timeLeft = left != null && <><Clock className="inline h-3.5 w-3.5 align-[-2px]" /> <span className="num">{left}</span> {t('min left', 'min baqi', 'منٹ باقی')}</>;
  const raise = (
    <div className={`flex items-center gap-2 ${count ? 'mt-4 border-t border-white/10 pt-3.5' : 'mt-4 justify-center'}`}>
      <TrendingUp className="h-4 w-4 shrink-0 text-white/50" />
      <span className={`text-xs font-bold text-white/70 ${count ? 'flex-1' : ''}`}>{t('Raise offer', 'Offer barhayein', 'آفر بڑھائیں')}</span>
      {[50, 100, 200].map((d) => (
        <button key={d} disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/raise`, { offerPrice: job.offerPrice + d }), t('Offer raised', 'Offer barh gayi', 'آفر بڑھ گئی'))}
          className="num rounded-full bg-brand-soft px-3 py-1.5 text-xs font-extrabold text-brand-dark active:scale-95 disabled:opacity-50">+{d}</button>
      ))}
    </div>
  );

  // Nobody has answered yet: the big "searching" pulse, like a ride-hailing app.
  if (count === 0) {
    return (
      <div className="pt-1 text-center">
        <div className="relative mx-auto my-2 grid h-24 w-24 place-items-center">
          <span className="animate-pulse-ring absolute inset-0 rounded-full bg-brand/45" />
          <span className="animate-pulse-ring absolute inset-0 rounded-full bg-brand/30 [animation-delay:0.8s]" />
          <span className="relative grid h-16 w-16 place-items-center rounded-full bg-brand text-3xl">🔎</span>
        </div>
        <p className="mt-1 text-lg font-extrabold">{t('Asking handymen nearby…', 'Qareeb ke kaarigaron se pooch rahe hain…', 'قریب کے کاریگروں سے پوچھ رہے ہیں…')}</p>
        <p className="mt-1 text-sm text-white/60">
          {t('Your offer', 'Aap ki offer', 'آپ کی آفر')}: <span className="num font-extrabold text-white">{rs(job.offerPrice)}</span>{left != null && <> · {timeLeft}</>}
        </p>
        {raise}
      </div>
    );
  }

  // Offers are in: keep this short so they show without scrolling.
  return (
    <div className="rounded-3xl bg-white/[0.07] p-4">
      <div className="flex items-center gap-3">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center">
          <span className="animate-pulse-ring absolute inset-0 rounded-full bg-money/60" />
          <span className="num relative grid h-11 w-11 place-items-center rounded-full bg-money text-lg font-extrabold">{count}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="urdu-adjust font-extrabold leading-snug">
            {t(`${count} offer${count > 1 ? 's' : ''} so far`, `${count} offer${count > 1 ? 's' : ''} aa gayi`, `${count} آفرز آ گئیں`)}
          </p>
          <p className="text-xs text-white/60">{left != null ? timeLeft : t('More may come', 'Aur bhi aa sakti hain', 'اور بھی آ سکتی ہیں')}</p>
        </div>
        <div className="shrink-0 text-end">
          <p className="text-[11px] font-semibold text-white/60">{t('Your offer', 'Aap ki offer', 'آپ کی آفر')}</p>
          <p className="num text-lg font-extrabold">{rs(job.offerPrice)}</p>
        </div>
      </div>
      {raise}
    </div>
  );
}

function OfferList({ job, busy, onHire, act }: { job: JobDetail; busy: boolean; onHire: (o: Offer) => void; act: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const t = useT();
  const offers = job.offers.filter((o) => o.status === 'pending');
  if (offers.length === 0) return null;

  return (
    <>
      <SectionTitle>{t('Offers', 'Offers', 'آفرز')}</SectionTitle>
      <div className="space-y-3">
        {offers.map((o) => (
          <Card key={o.id} className="animate-slide-up shadow-[0_10px_30px_-18px_rgba(22,19,15,0.35)]">
            <div className="flex items-start gap-3">
              <AvatarLink to={`/u/${o.pro.id}`} name={o.pro.name} size={48} />
              <div className="min-w-0 flex-1">
                <ProLine name={o.pro.name} verified={o.pro.cnicVerified} to={`/u/${o.pro.id}`} />
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                  <Stars value={o.pro.rating} size={12} />
                  <span>({o.pro.ratingCount})</span>
                  <span>· {o.pro.jobsDone} {jobsWord(o.pro.jobsDone, t)}</span>
                  <span>· {o.pro.experienceYears} {t('yrs', 'saal', 'سال')}</span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-xs text-muted">
                  {o.distanceKm != null && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /><span className="num">{o.distanceKm} km</span></span>}
                  <span className="flex items-center gap-1" title={t('Can reach in', 'Pohanch sakta hai', 'پہنچ سکتا ہے')}>
                    <Clock className="h-3 w-3" />{t(`in ${o.etaMin} min`, `${o.etaMin} min mein`, `${o.etaMin} منٹ میں`)}
                  </span>
                </p>
              </div>
              <div className="shrink-0 text-end">
                <p className="num text-xl font-extrabold">{rs(o.price)}</p>
                {o.atYourPrice
                  ? <span className="mt-0.5 inline-block rounded-full bg-money-soft px-2 py-0.5 text-[11px] font-bold text-money">{t('Your price', 'Aap ki qeemat', 'آپ کی قیمت')}</span>
                  : <span className="mt-0.5 inline-block rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-dark">{t('Counter-offer', 'Jawabi offer', 'جوابی آفر')}</span>}
              </div>
            </div>
            {o.note && <p dir="auto" className={`mt-2 rounded-xl bg-paper px-3 py-2 text-xs italic text-ink-2 ${typedText(o.note)}`}>“{o.note}”</p>}
            <div className="mt-3 grid grid-cols-[1fr_2fr] gap-2">
              <Button variant="ghost" size="md" disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/offers/${o.id}/decline`))}>{t('Decline', 'Nahi', 'نہیں')}</Button>
              <Button variant="money" size="md" disabled={busy} onClick={() => onHire(o)}>{t('Accept', 'Qubool', 'قبول')} · <span className="num">{rs(o.price)}</span></Button>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

function ProCard({ job }: { job: JobDetail }) {
  const t = useT();
  const pro = job.pro!;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <AvatarLink to={`/u/${pro.id}`} name={pro.name} size={52} />
        <div className="min-w-0 flex-1">
          <ProLine name={pro.name} verified={pro.cnicVerified} to={`/u/${pro.id}`} />
          <p className="text-xs text-muted"><Stars value={pro.rating} size={12} /> ({pro.ratingCount}) · {pro.jobsDone} {jobsWord(pro.jobsDone, t)}</p>
          {pro.cnicVerified && <p className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-sky"><ShieldCheck className="h-3.5 w-3.5" />{t('CNIC verified', 'CNIC verified', 'شناختی کارڈ تصدیق شدہ')}</p>}
        </div>
      </div>
      {pro.phone && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={`tel:${pro.phone}`} className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-paper text-sm font-bold"><Phone className="h-4 w-4" />{t('Call', 'Call', 'کال')}</a>
          <a href={whatsappLink(pro.phone, `Assalam o Alaikum, Kaarigar app se: ${job.title.roman}`)} target="_blank" rel="noreferrer"
            className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-sm font-bold text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>
        </div>
      )}
    </Card>
  );
}

const CUSTOMER_TAGS: [string, string, string][] = [
  ['On time', 'Waqt par', 'وقت پر'], ['Neat work', 'Saaf kaam', 'صاف کام'], ['Fair price', 'Munasib qeemat', 'مناسب قیمت'],
  ['Polite', 'Achha rawaiya', 'اچھا رویہ'], ['Fixed first time', 'Pehli baar mein theek', 'پہلی بار میں ٹھیک'],
];

function CompletedState({ job, act, busy }: { job: JobDetail; act: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; busy: boolean }) {
  const t = useT();
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');

  return (
    <>
      <Card className="text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-money-soft text-2xl">✅</div>
        <p className="mt-2 text-lg font-extrabold">{t('Job done!', 'Kaam ho gaya!', 'کام ہو گیا!')}</p>
        <div className="mt-3 space-y-1 rounded-2xl bg-paper p-3 text-start text-sm">
          <Row k={t('Agreed price', 'Tay shuda qeemat', 'طے شدہ قیمت')} v={rs(job.agreedPrice)} />
          {job.extrasTotal > 0 && <Row k={t('Approved extras', 'Manzoor extras', 'منظور شدہ اضافی')} v={`+ ${rs(job.extrasTotal)}`} />}
          <div className="my-1 h-px bg-line" />
          <Row k={t('Total', 'Kul', 'کل')} v={rs(job.finalAmount)} strong />
          <p className="pt-1 text-xs text-muted">
            {job.paidAt
              ? job.paymentMethod === 'other'
                ? t('Paid another way', 'Kisi aur tareeqay se ada', 'کسی اور طریقے سے ادا')
                : t(`Paid by ${paidWith(job.paymentMethod, t)}`, `${paidWith(job.paymentMethod, t)} se ada`, `${paidWith(job.paymentMethod, t)} سے ادا`)
              : t('Waiting for the handyman to confirm payment', 'Kaarigar payment confirm karega', 'کاریگر ادائیگی کی تصدیق کرے گا')}
          </p>
        </div>
      </Card>

      {job.myReviewStars == null ? (
        <Card>
          <p className="text-center font-extrabold">{t(`Rate ${job.pro?.name}`, `${job.pro?.name} ko rate karein`, `${job.pro?.name} کو ریٹ کریں`)}</p>
          <div className="mt-2"><StarPicker value={stars} onChange={setStars} /></div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {CUSTOMER_TAGS.map((tag) => {
              const label = t(...tag);
              const on = tags.includes(tag[0]);
              return (
                <button key={tag[0]} onClick={() => setTags(on ? tags.filter((x) => x !== tag[0]) : [...tags, tag[0]])}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold ${on ? 'border-money bg-money-soft text-money' : 'border-line'}`}>{label}</button>
              );
            })}
          </div>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={500}
            placeholder={t('Say something (optional)', 'Kuch kehna chahein (zaroori nahi)', 'کچھ کہنا چاہیں (ضروری نہیں)')}
            className="mt-3 w-full resize-none rounded-2xl border border-line bg-paper px-3 py-2 text-sm outline-none" />
          <Button className="mt-3 w-full" loading={busy} onClick={() => act(() => post(`/jobs/${job.id}/review`, { stars, tags, comment }), t('Thank you!', 'Shukriya!', 'شکریہ!'))}>
            {t('Submit rating', 'Rating bhejein', 'ریٹنگ بھیجیں')}
          </Button>
        </Card>
      ) : (
        <Card className="text-center text-sm">{t('You rated', 'Aap ne rating di', 'آپ نے ریٹنگ دی')} <Stars value={job.myReviewStars} /></Card>
      )}

    </>
  );
}
