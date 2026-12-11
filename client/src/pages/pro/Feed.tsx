import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Clock, IdCard, MapPin, Navigation, Power } from 'lucide-react';
import { api, post } from '../../lib/api';
import { useApp, useCategory, useResource, useT, useText3 } from '../../lib/app';
import type { Feed, JobCard, Me, Stats } from '../../lib/types';
import { ding, rs, round50, timeAgo, timingLabel, typedText } from '../../lib/util';
import { Button, Card, Empty, PriceStepper, Sheet, Spinner, Stars, VerdictPill } from '../../components/ui';
import { SpeakButton } from '../../components/job';
import { JobVideo } from '../../components/video';

export default function ProFeed() {
  const t = useT();
  const { me, setMe, toast } = useApp();
  const nav = useNavigate();
  const feed = useResource<Feed>('/jobs/feed', { live: () => true, pollMs: 10000 });
  const stats = useResource<Stats>('/me/stats', { live: (e) => e.kind === 'completed' || e.kind === 'paid' });
  const [counter, setCounter] = useState<JobCard | null>(null);
  const seen = useRef<Set<string> | null>(null);

  // Ring when a new request lands in the feed.
  useEffect(() => {
    if (!feed.data) return;
    const ids = feed.data.jobs.map((j) => j.id);
    if (seen.current && feed.data.online && ids.some((id) => !seen.current!.has(id))) ding('new');
    seen.current = new Set(ids);
  }, [feed.data]);

  const toggleOnline = async () => {
    try {
      const updated = await api<Me>('/me/pro', { method: 'PATCH', body: { online: !feed.data?.online } });
      setMe(updated);
      await feed.reload();
    } catch (e) {
      toast((e as Error).message, 'bad');
    }
  };

  const online = feed.data?.online ?? me?.pro?.online ?? false;
  const verified = me?.pro?.cnicVerified ?? false;
  const vStatus = me?.pro?.verification?.status;
  // Re-check the feed when a reviewer approves the CNIC.
  useEffect(() => { void feed.reload(); }, [verified]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="pb-8">
      <div className="rounded-b-[32px] bg-ink px-5 pb-5 pt-[calc(var(--sat)_+_1.25rem)] text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-white/60">{t('Kaarigar Pro', 'Kaarigar Pro', 'کاریگر پرو')}</p>
            <p className="truncate text-xl font-extrabold">{me?.name}</p>
          </div>
          {verified && (
            <button onClick={toggleOnline} role="switch" aria-checked={online}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full ps-1.5 pe-4 text-sm font-extrabold transition active:scale-95 ${online ? 'bg-money text-white shadow-[0_6px_18px_-6px_rgba(14,159,110,0.8)]' : 'bg-white/10 text-white/75'}`}>
              <span className={`grid h-8 w-8 place-items-center rounded-full ${online ? 'bg-white text-money' : 'bg-white/15 text-white'}`}><Power className="h-4 w-4" /></span>
              {online ? t('Online', 'Online', 'آن لائن') : t('Offline', 'Offline', 'آف لائن')}
            </button>
          )}
        </div>
        {!verified && (
          <button onClick={() => nav('/pro/verify')} className="mt-4 flex w-full items-center justify-between rounded-3xl bg-brand p-4 text-start">
            <div>
              <p className="urdu-adjust text-lg font-extrabold">
                {vStatus === 'pending' ? t('CNIC under review', 'CNIC review ho raha hai', 'شناختی کارڈ کا جائزہ جاری ہے')
                  : vStatus === 'rejected' ? t('CNIC not approved', 'CNIC manzoor nahi hua', 'شناختی کارڈ منظور نہیں ہوا')
                    : t('Verify your CNIC', 'Apna CNIC verify karein', 'اپنا شناختی کارڈ تصدیق کریں')}
              </p>
              <p className="urdu-adjust text-xs text-white/85">
                {vStatus === 'pending' ? t('You can take jobs once it is approved', 'Manzoori ke baad kaam le sakenge', 'منظوری کے بعد کام لے سکیں گے')
                  : t('Required before you can see requests', 'Requests dekhne se pehle zaroori hai', 'درخواستیں دیکھنے سے پہلے ضروری ہے')}
              </p>
            </div>
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/20"><IdCard /></span>
          </button>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Mini label={t('Today', 'Aaj', 'آج')} value={rs(stats.data?.today.amount)} />
          <Mini label={t('This week', 'Is hafte', 'اس ہفتے')} value={rs(stats.data?.week.amount)} />
          <Mini label={t('Rating', 'Rating', 'ریٹنگ')} value={stats.data ? `★ ${stats.data.rating.toFixed(1)}` : '—'} />
        </div>
      </div>

      <div className="px-4">
        {feed.data?.activeJobId && (
          <button onClick={() => nav(`/pro/jobs/${feed.data!.activeJobId}`)}
            className="animate-pop mt-4 flex w-full items-center gap-3 rounded-3xl bg-brand p-4 text-start text-white shadow-lg">
            <Navigation className="h-6 w-6 shrink-0" />
            <div className="flex-1">
              <p className="font-extrabold">{t('You have an active job', 'Aap ki ek job chal rahi hai', 'آپ کا ایک کام جاری ہے')}</p>
              <p className="text-xs text-white/80">{t('Open it to update the customer', 'Customer ko update dene ke liye kholein', 'گاہک کو اپڈیٹ دینے کے لیے کھولیں')}</p>
            </div>
            <ArrowRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        )}

        <div className="mb-2 mt-5 flex items-center justify-between px-1">
          <h2 className="urdu-adjust flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-muted">
            {online && verified && (
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-money opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-money" />
              </span>
            )}
            {t('Requests near you', 'Qareeb ki requests', 'قریب کی درخواستیں')}
          </h2>
          {feed.data && <span className="num text-xs font-bold text-muted">{feed.data.radiusKm} km</span>}
        </div>

        {!feed.data && <Spinner />}
        {feed.data && !verified && (
          <Empty icon="🪪" title={t('Verification needed', 'Tasdeeq zaroori hai', 'تصدیق ضروری ہے')}
            body={t('Customers let handymen into their homes, so we check every CNIC first.', 'Customers ghar mein bulate hain, is liye pehle har CNIC check hota hai.', 'گاہک گھر بلاتے ہیں، اس لیے پہلے ہر شناختی کارڈ چیک ہوتا ہے۔')}
            action={vStatus !== 'pending' ? <Button onClick={() => nav('/pro/verify')}>{t('Verify now', 'Abhi verify karein', 'ابھی تصدیق کریں')}</Button> : undefined} />
        )}
        {feed.data && verified && !online && (
          <Empty icon="😴" title={t('You are offline', 'Aap offline hain', 'آپ آف لائن ہیں')} body={t('Go online to see and accept requests.', 'Requests dekhne ke liye online ho jayein.', 'درخواستیں دیکھنے کے لیے آن لائن ہو جائیں۔')}
            action={<Button variant="money" onClick={toggleOnline}>{t('Go online', 'Online ho jayein', 'آن لائن ہو جائیں')}</Button>} />
        )}
        {feed.data && online && feed.data.jobs.length === 0 && (
          <Empty icon="📭" title={t('No requests right now', 'Abhi koi request nahi', 'ابھی کوئی درخواست نہیں')} body={t('We will ring when one comes in.', 'Nayi request aate hi ghanti bajegi.', 'نئی درخواست آتے ہی گھنٹی بجے گی۔')} />
        )}
        {online && (
          <div className="space-y-3">
            {feed.data?.jobs.map((j) => <RequestCard key={j.id} job={j} onCounter={() => setCounter(j)} reload={feed.reload} busyJob={Boolean(feed.data?.activeJobId)} />)}
          </div>
        )}
      </div>

      <CounterSheet job={counter} onClose={() => setCounter(null)} onSent={() => { setCounter(null); void feed.reload(); }} />
    </div>
  );
}

const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-2xl bg-white/10 px-2 py-2.5">
    <p className="num text-sm font-extrabold">{value}</p>
    <p className="text-[10px] font-semibold text-white/60">{label}</p>
  </div>
);

function RequestCard({ job, onCounter, reload, busyJob }: { job: JobCard; onCounter: () => void; reload: () => Promise<void>; busyJob: boolean }) {
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const nav = useNavigate();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const mine = job.myOffer && job.myOffer.status === 'pending' ? job.myOffer : null;

  const accept = async () => {
    setBusy(true);
    try {
      await post(`/jobs/${job.id}/offers`, { price: job.offerPrice, etaMin: job.etaMin ?? 30 });
      toast(t('Offer sent. Waiting for the customer.', 'Offer chali gayi. Customer ka intezar.', 'آفر چلی گئی۔ گاہک کا انتظار۔'), 'good');
      await reload();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    try {
      await post(`/jobs/${job.id}/offers/withdraw`);
      await reload();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const readAloud = `${text3(job.title)}. ${job.area}. ${t('Offer', 'Offer', 'آفر')} ${job.offerPrice} ${t('rupees', 'rupay', 'روپے')}. ${job.description}`;

  return (
    <Card className="animate-slide-up">
      <div className="flex items-start gap-3" onClick={() => nav(`/pro/jobs/${job.id}`)}>
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-paper text-2xl">{cat(job.category)?.icon}</div>
        <div className="min-w-0 flex-1">
          <p className="urdu-adjust font-extrabold leading-snug">{text3(job.title)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" />{job.area.split(',')[0]}</span>
            {job.distanceKm != null && <span className="num">· {job.distanceKm} km</span>}
            <span className="flex items-center gap-0.5">· <Clock className="h-3 w-3" />{timingLabel(job.timing, t)}</span>
          </div>
        </div>
        <SpeakButton text={readAloud} />
      </div>
      {job.description && <p dir="auto" className={`mt-2 line-clamp-2 text-start text-sm text-ink-2 ${typedText(job.description)}`}>{job.description}</p>}
      {job.videoUrl
        ? <div className="mt-2"><JobVideo src={job.videoUrl} poster={job.videoPosterUrl} className="h-48" /></div>
        : job.photoUrl && (
          <button onClick={() => nav(`/pro/jobs/${job.id}`)} className="mt-2 block w-full">
            <img src={job.photoUrl} alt="" className="h-32 w-full rounded-2xl object-cover" />
          </button>
        )}
      <div className="mt-3 flex items-center justify-between">
        <div>
          <p className="num text-2xl font-extrabold">{rs(job.offerPrice)}</p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <VerdictPill verdict={job.verdict} />
            {job.fair && <span className="num text-[11px] text-muted">{rs(job.fair.min)}–{job.fair.max.toLocaleString('en-PK')}</span>}
          </div>
        </div>
        <div className="text-end text-xs text-muted">
          <Link to={`/customers/${job.customer.id}`} className="block">
            <span className="font-bold text-ink underline decoration-dotted underline-offset-2">{job.customer.name.split(' ')[0]}</span> <Stars value={job.customer.rating} size={11} />
          </Link>
          <p>{timeAgo(job.createdAt, t)}</p>
        </div>
      </div>
      {mine ? (
        <div className="mt-3 flex items-center justify-between rounded-2xl bg-money-soft px-3 py-2.5">
          <p className="text-sm font-bold text-money">{t('Your offer', 'Aap ki offer', 'آپ کی آفر')} <span className="num">{rs(mine.price)}</span> · {t('waiting', 'intezar', 'انتظار')}</p>
          <button disabled={busy} onClick={withdraw} className="text-xs font-bold text-danger">{t('Withdraw', 'Wapis lein', 'واپس لیں')}</button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-[1fr_1.4fr] gap-2">
          <Button variant="ghost" className="whitespace-nowrap px-2" disabled={busy || busyJob} onClick={onCounter}>{t('Counter', 'Apni qeemat', 'اپنی قیمت')}</Button>
          <Button variant="money" className="whitespace-nowrap px-2" loading={busy} disabled={busyJob} onClick={accept}>{t('Accept', 'Qubool', 'قبول')} <span className="num">{rs(job.offerPrice)}</span></Button>
        </div>
      )}
    </Card>
  );
}

export function CounterSheet({ job, onClose, onSent }: { job: JobCard | null; onClose: () => void; onSent: () => void }) {
  const t = useT();
  const { toast } = useApp();
  const [price, setPrice] = useState(0);
  const [eta, setEta] = useState(30);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (job) {
      setPrice(round50(Math.max(job.offerPrice * 1.15, job.fair?.min ?? 0)));
      setEta(job.etaMin ?? 30);
      setNote('');
    }
  }, [job]);
  if (!job) return null;
  const send = async () => {
    setBusy(true);
    try {
      await post(`/jobs/${job.id}/offers`, { price, etaMin: eta, note });
      toast(t('Counter-offer sent', 'Apni offer bhej di', 'اپنی آفر بھیج دی'), 'good');
      onSent();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title={t('Your price', 'Apni qeemat', 'اپنی قیمت')}>
      <p className="mb-3 text-center text-sm text-muted">{t('Customer offered', 'Customer ki offer', 'گاہک کی آفر')} <span className="num font-bold text-ink">{rs(job.offerPrice)}</span></p>
      <div className="mb-3 flex justify-center gap-2">
        {[100, 200, 500].map((d) => (
          <button key={d} onClick={() => setPrice(job.offerPrice + d)} className="num rounded-full bg-brand-soft px-4 py-2 text-sm font-extrabold text-brand-dark">+{d}</button>
        ))}
      </div>
      <PriceStepper value={price} onChange={setPrice} />
      {job.fair && <p className="mt-2 text-center text-xs text-muted">{t('Fair range', 'Munasib range', 'مناسب رینج')}: <span className="num">{rs(job.fair.min)} – {rs(job.fair.max)}</span></p>}
      <p className="mb-2 mt-5 text-sm font-bold text-ink-2">{t('I can reach in', 'Main pohanch sakta hoon', 'میں پہنچ سکتا ہوں')}</p>
      <div className="grid grid-cols-4 gap-2">
        {[15, 30, 60, 120].map((m) => (
          <button key={m} onClick={() => setEta(m)} className={`num rounded-xl py-2.5 text-sm font-bold ${eta === m ? 'bg-ink text-white' : 'bg-card'}`}>{m < 60 ? `${m} min` : `${m / 60} h`}</button>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
        placeholder={t('Note for the customer (optional)', 'Customer ke liye note (zaroori nahi)', 'گاہک کے لیے نوٹ (ضروری نہیں)')}
        className="mt-4 h-12 w-full rounded-2xl border border-line bg-card px-3 text-sm outline-none" />
      <Button className="mt-4 w-full" size="lg" loading={busy} onClick={send}>{t('Send offer', 'Offer bhejein', 'آفر بھیجیں')} · <span className="num">{rs(price)}</span></Button>
    </Sheet>
  );
}
