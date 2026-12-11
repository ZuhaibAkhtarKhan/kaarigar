import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronRight, MapPin, Sparkles } from 'lucide-react';
import { useApp, useCategory, useResource, useT, useText3 } from '../../lib/app';
import type { JobCard } from '../../lib/types';
import { rs, timeAgo } from '../../lib/util';
import { Button, Card, SectionTitle, StatusPill } from '../../components/ui';
import { VoiceButton } from '../../components/job';

export default function CustomerHome() {
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const { me, catalog, toast } = useApp();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  // The button always looks ready; with nothing typed it points to the box instead of doing nothing.
  const go = () => {
    if (text.trim().length < 3) {
      box.current?.focus();
      toast(t('Type or say what needs fixing first', 'Pehle kaam likhein ya mic dabayein', 'پہلے کام لکھیں یا مائیک دبائیں'));
      return;
    }
    nav('/new', { state: { text } });
  };
  const mine = useResource<JobCard[]>('/jobs/mine', { live: (e) => e.type === 'job:changed' });
  const active = (mine.data ?? []).filter((j) => !['completed', 'cancelled', 'expired'].includes(j.status));

  return (
    <div className="pb-8">
      <div className="rounded-b-[32px] bg-ink px-5 pb-6 pt-[calc(var(--sat)_+_1.25rem)] text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-white/60">{t('Assalam o Alaikum', 'Assalam o Alaikum', 'السلام علیکم')}</p>
            <p className="text-xl font-extrabold">{me?.name.split(' ')[0]} 👋</p>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1 text-xs text-white/60"><MapPin className="h-3.5 w-3.5" /> {me?.area}</div>

        <div className="mt-5 rounded-3xl bg-white p-4 text-ink">
          <p className="urdu-adjust text-lg font-extrabold">{t('What needs fixing?', 'Kya kaam karwana hai?', 'کیا کام کروانا ہے؟')}</p>
          <p className="urdu-adjust text-xs text-muted">{t('Type or speak in Urdu, Roman Urdu or English', 'Urdu, Roman Urdu ya English mein likhein ya bolein', 'اردو، رومن اردو یا انگریزی میں لکھیں یا بولیں')}</p>
          <div className="mt-3 flex gap-2">
            <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000}
              placeholder={t('e.g. AC is not cooling, maybe gas is low', 'misal: AC thanda nahi kar raha, gas kam lagti hai', 'مثلاً: اے سی ٹھنڈا نہیں کر رہا')}
              className="min-h-12 flex-1 resize-none rounded-2xl border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-ink" />
            <VoiceButton onText={(s) => setText((x) => (x ? `${x} ${s}` : s))} />
          </div>
          <Button className="mt-3 w-full" onClick={go}>
            <Sparkles className="h-4 w-4" /> {t('Find me a handyman', 'Kaarigar dhoondein', 'کاریگر ڈھونڈیں')}
          </Button>
        </div>
      </div>

      <div className="px-5">
        {active.length > 0 && (
          <>
            <SectionTitle>{t('Your requests', 'Aap ki requests', 'آپ کی درخواستیں')}</SectionTitle>
            <div className="space-y-2.5">
              {active.map((j) => (
                <Card key={j.id} onClick={() => nav(`/jobs/${j.id}`)} className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-paper text-2xl">{cat(j.category)?.icon}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold">{text3(j.title)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <StatusPill status={j.status} />
                      {j.status === 'open' && j.offerCount > 0 && (
                        <span className="whitespace-nowrap rounded-full bg-money-soft px-2 py-1 text-xs font-bold text-money">{j.offerCount} {j.offerCount === 1 ? t('offer', 'offer', 'آفر') : t('offers', 'offers', 'آفرز')}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-end">
                    <p className="num font-extrabold">{rs(j.agreedPrice ?? j.offerPrice)}</p>
                    <p className="text-[11px] text-muted">{timeAgo(j.createdAt, t)}</p>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}

        <SectionTitle>{t('Or pick a service', 'Ya service chunein', 'یا سروس چنیں')}</SectionTitle>
        <div className="grid grid-cols-4 gap-2.5">
          {catalog?.categories.map((c) => (
            <button key={c.key} onClick={() => nav(`/new?cat=${c.key}`)}
              className="flex flex-col items-center gap-1.5 rounded-3xl border border-line bg-card px-1 py-3 active:scale-95">
              <span className="text-[28px] leading-none">{c.icon}</span>
              <span className="urdu-adjust text-center text-[11px] font-bold leading-tight">{text3(c.name)}</span>
            </button>
          ))}
        </div>

        <SectionTitle>{t('How it works', 'Kaise kaam karta hai', 'یہ کیسے کام کرتا ہے')}</SectionTitle>
        <Card className="space-y-3">
          {[
            ['1', t('Describe the job and offer your price', 'Kaam batayein aur apni qeemat lagayein', 'کام بتائیں اور اپنی قیمت لگائیں')],
            ['2', t('Nearby verified handymen accept or send a counter-offer', 'Qareeb ke kaarigar haan kehte hain ya apni offer bhejte hain', 'قریب کے کاریگر ہاں کہتے ہیں یا اپنی آفر بھیجتے ہیں')],
            ['3', t('You choose by price, rating and distance. Pay after the work.', 'Aap qeemat, rating aur faasla dekh kar chunein. Payment kaam ke baad.', 'آپ قیمت، ریٹنگ اور فاصلہ دیکھ کر چنیں۔ ادائیگی کام کے بعد۔')],
          ].map(([n, s]) => (
            <div key={n} className="flex items-center gap-3">
              <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-soft font-extrabold text-brand-dark">{n}</span>
              <span className="urdu-adjust text-sm font-semibold">{s}</span>
            </div>
          ))}
        </Card>
        <button onClick={() => nav('/jobs')} className="mt-4 flex w-full items-center justify-between rounded-2xl px-1 py-2 text-sm font-bold text-ink-2">
          {t('All my jobs', 'Meri tamam jobs', 'میری تمام جابز')} <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}
