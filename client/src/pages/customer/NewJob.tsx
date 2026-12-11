import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { api, post } from '../../lib/api';
import { getConfig } from '../../lib/phoneAuth';
import { useApp, useT, useText3 } from '../../lib/app';
import type { FairPrice, JobDetail, ParsedJob, Text3, Timing, UploadedVideo } from '../../lib/types';
import { rs, timingLabel } from '../../lib/util';
import { Button, Card, FairHint, PriceStepper, Sheet } from '../../components/ui';
import { PhotoPicker, VoiceButton } from '../../components/job';
import { VideoPicker } from '../../components/video';
import { AddressPicker, addressComplete, addressText, emptyAddress, type AddressDraft } from '../../components/AddressPicker';

export default function NewJob() {
  const t = useT();
  const text3 = useText3();
  const { me, catalog, toast } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const initialText = (loc.state as { text?: string; prefill?: Partial<JobDetail> } | null)?.text ?? '';
  const prefill = (loc.state as { prefill?: Partial<JobDetail> } | null)?.prefill;

  const [category, setCategory] = useState(params.get('cat') ?? prefill?.category ?? '');
  const [taskKey, setTaskKey] = useState<string | null>(prefill?.taskKey ?? null);
  const [title, setTitle] = useState<Text3 | null>(null);
  const [description, setDescription] = useState(initialText || prefill?.description || '');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [video, setVideo] = useState<UploadedVideo | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [address, setAddress] = useState<AddressDraft>(() => emptyAddress(me?.address));
  const [saveAddress, setSaveAddress] = useState(false);
  const [timing, setTiming] = useState<Timing>('now');
  const [fair, setFair] = useState<FairPrice | null>(null);
  const [price, setPrice] = useState(prefill?.offerPrice ?? 0);
  const [ai, setAi] = useState<ParsedJob | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiOn, setAiOn] = useState(false);
  useEffect(() => { getConfig().then((c) => setAiOn(c.ai)).catch(() => {}); }, []);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const category0 = catalog?.categories.find((c) => c.key === category);

  /** Text, photo, video or any mix: Gemini (or the keyword rules) suggests the service; the customer checks it. */
  const understand = async (text: string, media: { photo: string | null; video: UploadedVideo | null } = { photo: photoUrl, video }) => {
    if (text.trim().length < 3 && !((media.photo || media.video) && aiOn)) return;
    setAiBusy(true);
    try {
      const r = await post<ParsedJob>('/ai/parse', {
        text, photoUrl: media.photo, videoUrl: media.video?.url ?? null, videoPosterUrl: media.video?.posterUrl ?? null,
      });
      setAi(r);
      if (r.confidence < 0.2) {
        toast(t('Please pick the service below', 'Neechay service chunein', 'نیچے سروس چنیں'));
        return;
      }
      setCategory(r.category);
      setTaskKey(r.taskKey);
      setTitle(r.taskKey ? null : r.title);
      setTiming(r.urgency === 'flexible' ? 'flexible' : r.urgency);
      setFair(r.fair);
      setPrice(r.fair.suggested);
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setAiBusy(false);
    }
  };

  useEffect(() => {
    if (initialText) void understand(initialText);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fair price follows the selected job type.
  useEffect(() => {
    if (!category) return;
    api<FairPrice>(`/price?category=${category}${taskKey ? `&task=${taskKey}` : ''}`).then((f) => {
      setFair(f);
      setPrice((p) => (p && prefill ? p : f.suggested));
    }).catch(() => {});
  }, [category, taskKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!addressComplete(address)) return;
    setBusy(true);
    try {
      const job = await post<JobDetail>('/jobs', {
        category, taskKey, title, description, photoUrl, address, timing, offerPrice: price, saveAddress,
        videoUrl: video?.url ?? null, videoPosterUrl: video?.posterUrl ?? null,
      });
      nav(`/jobs/${job.id}`, { replace: true });
    } catch (e) {
      toast((e as Error).message, 'bad');
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  const jobName = taskKey ? text3(category0?.tasks.find((x) => x.key === taskKey)?.name) : title ? text3(title) : text3(category0?.name);

  return (
    <div className="pb-28">
      <div className="sticky top-0 z-10 flex items-center gap-3 bg-paper/95 px-4 pb-3 pt-[calc(var(--sat)_+_0.75rem)] backdrop-blur">
        <button onClick={() => nav(-1)} className="grid h-10 w-10 place-items-center rounded-2xl bg-card" aria-label="Back"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></button>
        <h1 className="urdu-adjust text-lg font-extrabold">{t('New request', 'Nayi request', 'نئی درخواست')}</h1>
      </div>

      <div className="space-y-5 px-4">
        <Card>
          <label className="text-sm font-bold text-ink-2">{t('Describe the problem', 'Masla batayein', 'مسئلہ بتائیں')}</label>
          <div className="mt-2 flex gap-2">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000}
              className="flex-1 resize-none rounded-2xl border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
            <VoiceButton onText={(s) => { const next = description ? `${description} ${s}` : s; setDescription(next); void understand(next); }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <button onClick={() => understand(description)} disabled={aiBusy || (description.trim().length < 3 && !((photoUrl || video) && aiOn))}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand-dark disabled:opacity-50">
              <Sparkles className={`h-3.5 w-3.5 ${aiBusy ? 'animate-spin' : ''}`} /> {aiBusy ? t('Understanding…', 'Samajh rahe hain…', 'سمجھ رہے ہیں…') : t('Auto-fill', 'Khud bharein', 'خود بھریں')}
            </button>
            {ai && ai.confidence >= 0.2 && (
              <span className="text-[11px] font-semibold text-muted">
                {ai.source === 'gemini' ? 'Gemini · ' : ''}{t('Check the service below', 'Neechay service check karein', 'نیچے سروس چیک کریں')}
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <PhotoPicker compact value={photoUrl} onChange={(url) => {
              setPhotoUrl(url);
              // A photo alone is enough for Gemini to suggest the service, unless one was already chosen.
              if (url && aiOn && !category) void understand(description, { photo: url, video });
            }} />
            <VideoPicker value={video} onBusyChange={setVideoBusy} onChange={(v) => {
              setVideo(v);
              // Gemini watches the video (and listens to it) to suggest the service.
              if (v && aiOn && !category) void understand(description, { photo: photoUrl, video: v });
            }} />
          </div>
          {aiOn && !photoUrl && !video && (
            <p className="mt-1.5 text-center text-[11px] text-muted">{t('A photo or video helps: we can tell the problem from it', 'Tasveer ya video se hum masla samajh sakte hain', 'تصویر یا ویڈیو سے ہم مسئلہ سمجھ سکتے ہیں')}</p>
          )}
        </Card>

        <div>
          <p className="mb-2 px-1 text-sm font-bold text-ink-2">{t('Service', 'Service', 'سروس')}</p>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {catalog?.categories.map((c) => (
              <button key={c.key} onClick={() => { setCategory(c.key); setTaskKey(null); setTitle(null); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-2 text-sm font-bold ${category === c.key ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>
                <span>{c.icon}</span>{text3(c.name)}
              </button>
            ))}
          </div>
          {category0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {category0.tasks.map((x) => (
                <button key={x.key} onClick={() => { setTaskKey(x.key); setTitle(null); }}
                  className={`rounded-2xl border px-3 py-2 text-start text-xs font-bold ${taskKey === x.key ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-card text-ink-2'}`}>
                  {text3(x.name)}
                </button>
              ))}
            </div>
          )}
        </div>

        <Card>
          <label className="text-sm font-bold text-ink-2">{t('Where?', 'Kahan?', 'کہاں؟')}</label>
          <div className="mt-2"><AddressPicker value={address} onChange={setAddress} /></div>
          {me?.address && (
            <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-ink-2">
              <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="h-4 w-4 accent-brand" />
              {t('Save as my home address', 'Isay mera ghar ka pata bana dein', 'اسے میرا گھر کا پتہ بنا دیں')}
            </label>
          )}
          <p className="mt-4 text-sm font-bold text-ink-2">{t('When?', 'Kab?', 'کب؟')}</p>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {(['now', 'today', 'tomorrow', 'flexible'] as Timing[]).map((x) => (
              <button key={x} onClick={() => setTiming(x)} className={`rounded-xl py-2 text-xs font-bold ${timing === x ? 'bg-ink text-white' : 'bg-paper text-ink-2'}`}>{timingLabel(x, t)}</button>
            ))}
          </div>
        </Card>

        <Card>
          <p className="text-center text-sm font-bold text-ink-2">{t('Your offer', 'Aap ki offer', 'آپ کی آفر')}</p>
          <div className="mt-3"><PriceStepper value={price} onChange={setPrice} /></div>
          {fair && <FairHint min={fair.min} max={fair.max} value={price} />}
          {fair && fair.basedOnJobs > 0 && (
            <p className="mt-1 text-center text-[11px] text-muted">
              {t(`Based on ${fair.basedOnJobs} jobs done on Kaarigar`, `Kaarigar par ${fair.basedOnJobs} jobs ki bunyad par`, `کاریگر پر ${fair.basedOnJobs} کاموں کی بنیاد پر`)}
            </p>
          )}
          <p className="mt-2 text-center text-xs text-muted">{t('Labour only. Parts are agreed separately and need your approval.', 'Sirf mazdoori. Parts ka kharcha alag, aap ki manzoori se.', 'صرف مزدوری۔ پرزوں کا خرچہ الگ، آپ کی منظوری سے۔')}</p>
        </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[440px] border-t border-line bg-paper/95 p-4 backdrop-blur">
        <Button className="w-full" size="lg" disabled={!category || price < 100 || !addressComplete(address) || videoBusy} onClick={() => setConfirm(true)}>
          {videoBusy
            ? t('Wait for the video to upload…', 'Video upload hone dein…', 'ویڈیو اپلوڈ ہونے دیں…')
            : <>{t('Post request', 'Request bhejein', 'درخواست بھیجیں')} · <span className="num">{rs(price)}</span></>}
        </Button>
      </div>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('Send this request?', 'Yeh request bhejein?', 'یہ درخواست بھیجیں؟')}>
        <div className="space-y-2 rounded-2xl bg-card p-4 text-sm">
          <Row k={t('Job', 'Kaam', 'کام')} v={jobName} />
          <Row k={t('Where', 'Kahan', 'کہاں')} v={addressComplete(address) ? addressText(address) : ''} />
          <Row k={t('When', 'Kab', 'کب')} v={timingLabel(timing, t)} />
          <Row k={t('Your offer', 'Aap ki offer', 'آپ کی آفر')} v={rs(price)} strong />
        </div>
        <p className="mt-3 text-xs text-muted">
          {t('Nearby handymen will see this and can accept or counter. Nobody is hired and no money is spent until you choose an offer.',
            'Qareeb ke kaarigar yeh dekh kar haan ya apni offer bhejenge. Jab tak aap offer na chunein, koi hire nahi hota aur koi paisa kharch nahi hota.',
            'قریب کے کاریگر یہ دیکھ کر ہاں یا اپنی آفر بھیجیں گے۔ جب تک آپ آفر نہ چنیں، کوئی ہائر نہیں ہوتا اور کوئی پیسہ خرچ نہیں ہوتا۔')}
        </p>
        <Button className="mt-4 w-full" size="lg" loading={busy} onClick={submit}>{t('Yes, send', 'Haan, bhejein', 'ہاں، بھیجیں')}</Button>
      </Sheet>
    </div>
  );
}

const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-muted">{k}</span>
    <span className={`text-end ${strong ? 'num text-lg font-extrabold' : 'font-bold'}`}>{v}</span>
  </div>
);

export { Row };
