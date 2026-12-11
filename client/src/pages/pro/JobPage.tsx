import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Banknote, CheckCircle2, Ellipsis, Landmark, MapPin, MessageCircle, Navigation, Phone, PlusCircle } from 'lucide-react';
import { post } from '../../lib/api';
import { useApp, useCategory, useResource, useT, useText3 } from '../../lib/app';
import type { JobCard, JobDetail } from '../../lib/types';
import { ding, paidWith, rs, timingLabel, typedText, whatsappLink } from '../../lib/util';
import { AvatarLink, Button, Card, JobHeader, PriceStepper, SectionTitle, Sheet, Spinner, StarPicker, Stars, VerdictPill } from '../../components/ui';
import { Chat, JobMap, PhotoPicker, Progress, SpeakButton, Timeline, directionsLink } from '../../components/job';
import { JobVideo } from '../../components/video';
import { CounterSheet } from './Feed';
import { Row } from '../customer/NewJob';

export default function ProJobPage() {
  const { id } = useParams();
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const nav = useNavigate();
  const { me, toast } = useApp();
  const { data: job, error, reload } = useResource<JobDetail>(`/jobs/${id}`, { live: (e) => e.jobId === id, pollMs: 8000 });
  const [busy, setBusy] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);

  if (error) return (
    <div className="p-6 text-center">
      <p className="text-sm text-danger">{error}</p>
      <Button variant="ghost" className="mt-4" onClick={() => nav('/pro')}>{t('Back to requests', 'Requests par wapis', 'درخواستوں پر واپس')}</Button>
    </div>
  );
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

  const mineHired = job.role === 'pro';
  const c = cat(job.category);
  const pendingExtra = job.extras.find((x) => x.status === 'pending');
  const meLoc = me?.lat != null && me?.lng != null ? { lat: me.lat, lng: me.lng } : null;
  const total = (job.agreedPrice ?? 0) + job.extrasTotal;

  return (
    <div className="pb-10">
      <JobHeader title={<>{c?.icon} {text3(job.title)}</>} sub={`${job.area} · ${timingLabel(job.timing, t)}`} onBack={() => nav('/pro')} />

      <div className="space-y-4 px-4">
        {/* ---------- Not hired (yet): job details and offer ---------- */}
        {!mineHired && (
          <>
            <Card>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-muted">{t('Customer offers', 'Customer ki offer', 'گاہک کی آفر')}</p>
                  <p className="num text-3xl font-extrabold">{rs(job.offerPrice)}</p>
                  <div className="mt-1 flex items-center gap-2"><VerdictPill verdict={job.verdict} />{job.fair && <span className="num text-xs text-muted">{rs(job.fair.min)}–{job.fair.max.toLocaleString('en-PK')}</span>}</div>
                </div>
                <SpeakButton text={`${text3(job.title)}. ${job.description}. ${job.offerPrice} ${t('rupees', 'rupay', 'روپے')}`} />
              </div>
              {job.description && <p dir="auto" className={`mt-3 text-start text-sm ${typedText(job.description)}`}>{job.description}</p>}
              {job.photoUrl && <img src={job.photoUrl} alt="" className="mt-3 h-44 w-full rounded-2xl object-cover" />}
              {job.videoUrl && <div className="mt-3"><JobVideo src={job.videoUrl} poster={job.videoPosterUrl} /></div>}
              <p className="mt-3 text-xs text-muted"><Link to={`/customers/${job.customer.id}`} className="font-bold text-ink underline decoration-dotted underline-offset-2">{job.customer.name}</Link> · <Stars value={job.customer.rating} size={11} /> · {job.distanceKm != null && <span className="num">{job.distanceKm} km</span>}</p>
              <p className="mt-1 text-[11px] text-muted">{t('Exact address and phone are shared once you are hired.', 'Pura pata aur number hire hone ke baad milega.', 'پورا پتہ اور نمبر ہائر ہونے کے بعد ملے گا۔')}</p>
            </Card>
            <JobMap lat={job.lat} lng={job.lng} me={meLoc} />
            {job.status === 'open' && (
              job.myOffer?.status === 'pending' ? (
                <Card className="bg-money-soft text-center">
                  <p className="font-extrabold text-money">{t('Offer sent', 'Offer chali gayi', 'آفر چلی گئی')}: <span className="num">{rs(job.myOffer.price)}</span></p>
                  <p className="text-xs text-ink-2">{t('You will be notified if the customer picks you.', 'Customer ne chuna to aap ko foran pata chalega.', 'گاہک نے چنا تو آپ کو فوراً پتہ چلے گا۔')}</p>
                  <button className="mt-2 text-xs font-bold text-danger" disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/offers/withdraw`))}>{t('Withdraw offer', 'Offer wapis lein', 'آفر واپس لیں')}</button>
                </Card>
              ) : job.myOffer?.status === 'declined' ? (
                <Card className="text-center text-sm text-muted">{t('The customer declined your offer.', 'Customer ne aap ki offer mana kar di.', 'گاہک نے آپ کی آفر منع کر دی۔')}</Card>
              ) : (
                <div className="grid grid-cols-[1fr_1.4fr] gap-2">
                  <Button variant="ghost" size="lg" className="whitespace-nowrap px-2" onClick={() => setCounterOpen(true)}>{t('Counter', 'Apni qeemat', 'اپنی قیمت')}</Button>
                  <Button variant="money" size="lg" loading={busy}
                    onClick={() => act(() => post(`/jobs/${job.id}/offers`, { price: job.offerPrice, etaMin: 30 }), t('Offer sent', 'Offer chali gayi', 'آفر چلی گئی'))}>
                    {t('Accept', 'Qubool', 'قبول')} <span className="num">{rs(job.offerPrice)}</span>
                  </Button>
                </div>
              )
            )}
            {job.status !== 'open' && <Card className="text-center text-sm text-muted">{t('This job is no longer available.', 'Yeh job ab dastyab nahi.', 'یہ کام اب دستیاب نہیں۔')}</Card>}
          </>
        )}

        {/* ---------- Hired: one big next step at a time ---------- */}
        {mineHired && ['assigned', 'on_the_way', 'arrived', 'in_progress'].includes(job.status) && (
          <>
            <Card><Progress status={job.status} /></Card>
            <Card>
              <div className="flex items-center gap-3">
                <AvatarLink to={`/customers/${job.customer.id}`} name={job.customer.name} />
                <div className="min-w-0 flex-1">
                  <Link to={`/customers/${job.customer.id}`} className="font-extrabold underline decoration-dotted underline-offset-2">{job.customer.name}</Link>
                  <p dir="auto" className="flex items-start gap-1 text-start text-xs text-muted"><MapPin className="mt-0.5 h-3 w-3 shrink-0" />{[job.address, job.locality, job.city].filter(Boolean).join(', ')}</p>
                  {job.landmark && <p dir="auto" className="text-start text-xs text-muted">{t('Landmark', 'Nishani', 'نشانی')}: {job.landmark}</p>}
                </div>
                <p className="num text-xl font-extrabold">{rs(total)}</p>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {job.customer.phone && <a href={`tel:${job.customer.phone}`} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-paper text-sm font-bold"><Phone className="h-4 w-4" />{t('Call', 'Call', 'کال')}</a>}
                {job.customer.phone && <a href={whatsappLink(job.customer.phone, `Assalam o Alaikum, main ${me?.name} Kaarigar app se.`)} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#25D366] text-sm font-bold text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
                <a href={directionsLink(job.lat, job.lng)} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-sky text-sm font-bold text-white"><Navigation className="h-4 w-4" />{t('Route', 'Rasta', 'راستہ')}</a>
              </div>
            </Card>

            {job.status === 'assigned' && (
              <Button size="lg" className="h-16 w-full text-lg" loading={busy} onClick={() => act(() => post(`/jobs/${job.id}/status`, { status: 'on_the_way' }))}>
                🛵 {t("I'm on my way", 'Main nikal gaya hoon', 'میں نکل گیا ہوں')}
              </Button>
            )}
            {job.status === 'on_the_way' && (
              <Button size="lg" className="h-16 w-full text-lg" loading={busy} onClick={() => act(() => post(`/jobs/${job.id}/status`, { status: 'arrived' }))}>
                📍 {t("I've arrived", 'Main pohanch gaya', 'میں پہنچ گیا')}
              </Button>
            )}
            {job.status === 'arrived' && (
              <Button size="lg" variant="money" className="h-16 w-full text-lg" loading={busy}
                onClick={() => act(() => post(`/jobs/${job.id}/start`), t('Work started', 'Kaam shuru', 'کام شروع'))}>
                🔧 {t('Start work', 'Kaam shuru karein', 'کام شروع کریں')}
              </Button>
            )}
            {job.status === 'in_progress' && (
              <>
                {pendingExtra && (
                  <Card className="border-2 border-sky bg-sky-soft text-sm">
                    <p className="font-extrabold">{t('Waiting for customer approval', 'Customer ki manzoori ka intezar', 'گاہک کی منظوری کا انتظار')}: <span className="num">{rs(pendingExtra.amount)}</span></p>
                    <p className="text-xs text-ink-2">{pendingExtra.reason}</p>
                  </Card>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="soft" size="lg" disabled={Boolean(pendingExtra)} onClick={() => setExtraOpen(true)}><PlusCircle className="h-5 w-5" />{t('Extra cost', 'Extra kharcha', 'اضافی خرچہ')}</Button>
                  <Button variant="money" size="lg" disabled={Boolean(pendingExtra)} onClick={() => setDoneOpen(true)}><CheckCircle2 className="h-5 w-5" />{t('Job done', 'Kaam mukammal', 'کام مکمل')}</Button>
                </div>
              </>
            )}

            <SectionTitle>{t('Chat', 'Chat', 'چیٹ')}</SectionTitle>
            <Card><Chat job={job} role="pro" /></Card>
            <JobMap lat={job.lat} lng={job.lng} me={meLoc} />
            {(job.description || job.photoUrl || job.videoUrl) && (
              <Card className="space-y-3">
                {job.description && <p dir="auto" className={`text-start text-sm ${typedText(job.description)}`}>{job.description}</p>}
                {job.photoUrl && <img src={job.photoUrl} alt="" className="h-40 w-full rounded-2xl object-cover" />}
                {job.videoUrl && <JobVideo src={job.videoUrl} poster={job.videoPosterUrl} />}
              </Card>
            )}
            {job.status !== 'in_progress' && (
              <button onClick={() => setCancelOpen(true)} className="w-full py-3 text-sm font-bold text-danger">{t("I can't do this job", 'Main yeh kaam nahi kar sakta', 'میں یہ کام نہیں کر سکتا')}</button>
            )}
          </>
        )}

        {mineHired && job.status === 'completed' && <ProCompleted job={job} act={act} busy={busy} />}
        {mineHired && job.status === 'cancelled' && <Card className="text-center"><p className="font-extrabold">{t('Customer cancelled this job', 'Customer ne job cancel kar di', 'گاہک نے کام منسوخ کر دیا')}</p><p className="text-sm text-muted">{job.cancelReason}</p></Card>}

        {mineHired && job.events.length > 0 && (
          <>
            <SectionTitle>{t('Timeline', 'Waqt ki tarteeb', 'ٹائم لائن')}</SectionTitle>
            <Card><Timeline job={job} /></Card>
          </>
        )}
      </div>

      <ExtraSheet open={extraOpen} onClose={() => setExtraOpen(false)} busy={busy}
        onSend={(body) => act(async () => { await post(`/jobs/${job.id}/extras`, body); setExtraOpen(false); }, t('Sent to customer for approval', 'Customer ko manzoori ke liye bheja', 'گاہک کو منظوری کے لیے بھیجا'))} />

      <Sheet open={doneOpen} onClose={() => setDoneOpen(false)} title={t('Mark job as done?', 'Kaam mukammal karein?', 'کام مکمل کریں؟')}>
        <div className="space-y-1 rounded-2xl bg-card p-4 text-sm">
          <Row k={t('Agreed', 'Tay shuda', 'طے شدہ')} v={rs(job.agreedPrice)} />
          {job.extrasTotal > 0 && <Row k={t('Approved extras', 'Manzoor extras', 'منظور شدہ اضافی')} v={`+ ${rs(job.extrasTotal)}`} />}
          <Row k={t('Collect from customer', 'Customer se lein', 'گاہک سے لیں')} v={rs(total)} strong />
        </div>
        <Button variant="money" size="lg" className="mt-4 w-full" loading={busy}
          onClick={() => act(async () => { await post(`/jobs/${job.id}/complete`); setDoneOpen(false); ding('good'); }, t('Well done!', 'Shabash!', 'شاباش!'))}>
          {t('Yes, job is done', 'Haan, kaam ho gaya', 'ہاں، کام ہو گیا')}
        </Button>
      </Sheet>

      <CancelSheet open={cancelOpen} onClose={() => setCancelOpen(false)} busy={busy}
        onCancel={(reason) => act(async () => { await post(`/jobs/${job.id}/cancel`, { reason }); setCancelOpen(false); nav('/pro'); })} />

      {counterOpen && (
        <CounterSheet job={{ ...job, etaMin: 30, offerCount: 0, customer: job.customer } as unknown as JobCard} onClose={() => setCounterOpen(false)}
          onSent={() => { setCounterOpen(false); void reload(); }} />
      )}
    </div>
  );
}

function ExtraSheet({ open, onClose, onSend, busy }: { open: boolean; onClose: () => void; busy: boolean; onSend: (b: { amount: number; reason: string; photoUrl: string | null }) => void }) {
  const t = useT();
  const [amount, setAmount] = useState(300);
  const [reason, setReason] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const presets: [string, string, string][] = [
    ['New part needed', 'Naya part lagana hai', 'نیا پرزہ لگانا ہے'],
    ['Bigger problem than described', 'Masla bataye gaye se bara hai', 'مسئلہ بتائے گئے سے بڑا ہے'],
    ['Extra item to fix', 'Ek aur cheez theek karni hai', 'ایک اور چیز ٹھیک کرنی ہے'],
  ];
  return (
    <Sheet open={open} onClose={onClose} title={t('Ask for extra cost', 'Extra kharcha mangein', 'اضافی خرچہ مانگیں')}>
      <p className="mb-3 text-xs text-muted">{t('The customer must approve before you spend their money.', 'Customer ki manzoori ke baghair un ka paisa kharch nahi hoga.', 'گاہک کی منظوری کے بغیر ان کا پیسہ خرچ نہیں ہوگا۔')}</p>
      <PriceStepper value={amount} onChange={setAmount} min={50} />
      <div className="mt-4 flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p[0]} onClick={() => setReason(t(...p))} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${reason === t(...p) ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>{t(...p)}</button>
        ))}
      </div>
      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={t('What is it for?', 'Kis cheez ka kharcha?', 'کس چیز کا خرچہ؟')}
        className="mt-3 h-12 w-full rounded-2xl border border-line bg-card px-3 text-sm outline-none" />
      <div className="mt-3"><PhotoPicker value={photoUrl} onChange={setPhotoUrl} /></div>
      <Button className="mt-4 w-full" size="lg" loading={busy} disabled={reason.trim().length < 3 || amount < 50} onClick={() => onSend({ amount, reason, photoUrl })}>
        {t('Send for approval', 'Manzoori ke liye bhejein', 'منظوری کے لیے بھیجیں')} · <span className="num">{rs(amount)}</span>
      </Button>
    </Sheet>
  );
}

function CancelSheet({ open, onClose, onCancel, busy }: { open: boolean; onClose: () => void; busy: boolean; onCancel: (r: string) => void }) {
  const t = useT();
  const [reason, setReason] = useState('');
  const options: [string, string, string][] = [
    ['Emergency at home', 'Ghar mein emergency', 'گھر میں ایمرجنسی'],
    ['Bike broke down', 'Bike kharab ho gayi', 'بائیک خراب ہو گئی'],
    ['Job needs other tools', 'Is kaam ke liye aur auzaar chahiye', 'اس کام کے لیے اور اوزار چاہئیں'],
  ];
  return (
    <Sheet open={open} onClose={onClose} title={t('Why are you cancelling?', 'Cancel kyun kar rahe hain?', 'منسوخ کیوں کر رہے ہیں؟')}>
      <p className="mb-3 text-xs text-muted">{t('The request goes back to other handymen. Frequent cancellations lower your ranking.', 'Request doosray kaarigaron ke paas wapis jayegi. Baar baar cancel karne se ranking girti hai.', 'درخواست دوسرے کاریگروں کے پاس واپس جائے گی۔ بار بار منسوخ کرنے سے رینکنگ گرتی ہے۔')}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o[0]} onClick={() => setReason(t(...o))} className={`rounded-full border px-3 py-2 text-xs font-bold ${reason === t(...o) ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>{t(...o)}</button>
        ))}
      </div>
      <Button variant="danger" className="mt-4 w-full" loading={busy} disabled={!reason} onClick={() => onCancel(reason)}>{t('Cancel job', 'Job cancel karein', 'کام منسوخ کریں')}</Button>
    </Sheet>
  );
}

function ProCompleted({ job, act, busy }: { job: JobDetail; act: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; busy: boolean }) {
  const t = useT();
  const [stars, setStars] = useState(5);
  // Three on the first row, two wider ones on the second (a 6-column grid).
  const methods: { k: string; label: ReactNode; cls: string }[] = [
    { k: 'cash', label: <><Banknote className="h-4 w-4" />{t('Cash', 'Cash', 'نقد')}</>, cls: 'col-span-2 bg-ink text-white' },
    { k: 'jazzcash', label: 'JazzCash', cls: 'col-span-2 bg-[#E21B22] text-white' },
    { k: 'easypaisa', label: 'Easypaisa', cls: 'col-span-2 bg-[#1DB954] text-white' },
    { k: 'bank', label: <><Landmark className="h-4 w-4" />{t('Bank', 'Bank', 'بینک')}</>, cls: 'col-span-3 bg-sky text-white' },
    { k: 'other', label: <><Ellipsis className="h-4 w-4" />{t('Others', 'Others', 'دیگر')}</>, cls: 'col-span-3 border-2 border-line bg-card text-ink' },
  ];
  return (
    <>
      <Card className="text-center">
        <p className="text-sm font-bold text-muted">{t('You earned', 'Aap ki kamai', 'آپ کی کمائی')}</p>
        <p className="num text-4xl font-extrabold text-money">{rs(job.finalAmount)}</p>
        {job.paidAt
          ? <p className="mt-2 text-sm font-bold text-money">✓ {t('Payment received', 'Payment mil gayi', 'ادائیگی مل گئی')} ({paidWith(job.paymentMethod, t)})</p>
          : (
            <>
              <p className="mt-3 text-sm font-bold">{t('How did the customer pay?', 'Customer ne kaise payment ki?', 'گاہک نے کیسے ادائیگی کی؟')}</p>
              <div className="mt-2 grid grid-cols-6 gap-2">
                {methods.map((m) => (
                  <button key={m.k} disabled={busy} onClick={() => act(() => post(`/jobs/${job.id}/paid`, { method: m.k }), t('Saved in your earnings', 'Kamai mein save', 'کمائی میں محفوظ'))}
                    className={`flex h-12 items-center justify-center gap-1.5 rounded-2xl text-sm font-extrabold disabled:opacity-50 ${m.cls}`}>{m.label}</button>
                ))}
              </div>
            </>
          )}
      </Card>
      {job.myReviewStars == null ? (
        <Card>
          <p className="text-center font-extrabold">{t('Rate the customer', 'Customer ko rate karein', 'گاہک کو ریٹ کریں')}</p>
          <div className="mt-2"><StarPicker value={stars} onChange={setStars} /></div>
          <Button variant="dark" className="mt-3 w-full" loading={busy} onClick={() => act(() => post(`/jobs/${job.id}/review`, { stars, tags: [], comment: '' }), t('Thanks!', 'Shukriya!', 'شکریہ!'))}>{t('Submit', 'Bhejein', 'بھیجیں')}</Button>
        </Card>
      ) : null}
    </>
  );
}
