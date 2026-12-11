import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Copy, Share2, TrendingUp, Wallet } from 'lucide-react';
import { useApp, useCategory, useResource, useT, useText3 } from '../../lib/app';
import type { Stats } from '../../lib/types';
import { jobsWord, rs, shareOnWhatsApp, timeAgo, typedText } from '../../lib/util';
import { Card, SectionTitle, Spinner, Stars } from '../../components/ui';

export default function Earnings() {
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const nav = useNavigate();
  const { me, toast, lang } = useApp();
  const { data: s } = useResource<Stats>('/me/stats', { live: (e) => e.type === 'job:changed' });
  if (!s || !me) return <Spinner />;

  const profileUrl = `${window.location.origin}/u/${me.id}`;
  const shareText = t(
    `Need an electrician/plumber? I'm ${me.name} on Kaarigar — ★${s.rating.toFixed(1)} from ${s.ratingCount} customers. Book me here: ${profileUrl}`,
    `Kaarigar app par mera profile: ${me.name} — ★${s.rating.toFixed(1)} (${s.ratingCount} customers). Yahan se book karein: ${profileUrl}`,
    `کاریگر ایپ پر میرا پروفائل: ${me.name} — ★${s.rating.toFixed(1)} (${s.ratingCount} گاہک)۔ یہاں سے بک کریں: ${profileUrl}`,
  );
  const unpaidTotal = s.unpaid.reduce((a, j) => a + (j.amount ?? 0), 0);

  return (
    <div className="pb-10">
      <div className="rounded-b-[32px] bg-ink px-5 pb-6 pt-[calc(var(--sat)_+_1.5rem)] text-white">
        <p className="urdu-adjust text-sm text-white/60">{t('My business', 'Mera karobar', 'میرا کاروبار')}</p>
        <p className="mt-1 text-sm text-white/80">{t('Earned in the last 7 days', 'Pichlay 7 din ki kamai', 'پچھلے 7 دن کی کمائی')}</p>
        <p className="num text-4xl font-extrabold">{rs(s.week.amount)}</p>
        <p className="mt-1 text-xs text-white/60"><span className="num">{s.week.jobs}</span> {jobsWord(s.week.jobs, t)}</p>
        <div className="mt-4 rounded-3xl bg-white p-3 text-ink">
          <WeekChart days={s.days} lang={lang} />
        </div>
      </div>

      <div className="px-4">
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Tile label={t('Today', 'Aaj', 'آج')} value={rs(s.today.amount)} sub={`${s.today.jobs} ${jobsWord(s.today.jobs, t)}`} />
          <Tile label={t('30 days', '30 din', '30 دن')} value={rs(s.month.amount)} sub={`${s.month.jobs} ${jobsWord(s.month.jobs, t)}`} />
          <Tile label={t('Offers won', 'Offers jeetin', 'جیتی آفرز')} value={s.winRate == null ? '—' : `${s.winRate}%`} sub={t('win rate', 'kamyabi', 'کامیابی')} />
        </div>

        {s.unpaid.length > 0 && (
          <>
            <SectionTitle>{t('Payment pending', 'Baqaya payment', 'بقایا ادائیگی')}</SectionTitle>
            <Card className="border-danger/30">
              <div className="flex items-center gap-2 text-danger"><Wallet className="h-5 w-5" /><span className="num text-lg font-extrabold">{rs(unpaidTotal)}</span></div>
              <div className="mt-2 space-y-2">
                {s.unpaid.map((j) => (
                  <button key={j.id} onClick={() => nav(`/pro/jobs/${j.id}`)} className="flex w-full items-center justify-between text-start text-sm">
                    <span className="truncate font-semibold">{text3(j.title)}</span>
                    <span className="num shrink-0 font-bold">{rs(j.amount)}</span>
                  </button>
                ))}
              </div>
            </Card>
          </>
        )}

        <SectionTitle>{t('Grow your business', 'Apna karobar barhayein', 'اپنا کاروبار بڑھائیں')}</SectionTitle>
        <Card className="bg-gradient-to-br from-brand to-brand-dark text-white">
          <p className="font-extrabold">{t('Your digital visiting card', 'Aap ka digital visiting card', 'آپ کا ڈیجیٹل وزیٹنگ کارڈ')}</p>
          <p className="mt-1 text-xs text-white/85">{t('Share it in WhatsApp groups and with old customers. Ratings travel with you.', 'WhatsApp groups aur purane customers ko bhejein. Aap ki rating saath jaati hai.', 'واٹس ایپ گروپس اور پرانے گاہکوں کو بھیجیں۔ آپ کی ریٹنگ ساتھ جاتی ہے۔')}</p>
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
            <a href={shareOnWhatsApp(shareText)} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-white text-sm font-extrabold text-brand-dark"><Share2 className="h-4 w-4" />{t('Share on WhatsApp', 'WhatsApp par bhejein', 'واٹس ایپ پر بھیجیں')}</a>
            <button onClick={() => { void navigator.clipboard?.writeText(profileUrl); toast(t('Link copied', 'Link copy ho gaya', 'لنک کاپی ہو گیا'), 'good'); }}
              className="grid h-11 w-11 place-items-center rounded-2xl bg-white/20" aria-label="Copy link"><Copy className="h-4 w-4" /></button>
          </div>
          <button onClick={() => nav(`/u/${me.id}`)} className="mt-2 text-xs font-bold text-white/90 underline">{t('Preview my public page', 'Apna public page dekhein', 'اپنا پبلک پیج دیکھیں')}</button>
        </Card>

        {s.byCategory.length > 0 && (
          <>
            <SectionTitle>{t('Where your money comes from', 'Kamai kahan se', 'کمائی کہاں سے')}</SectionTitle>
            <Card className="space-y-3">
              {s.byCategory.map((b) => {
                const max = s.byCategory[0].amount || 1;
                return (
                  <div key={b.category}>
                    <div className="flex justify-between text-sm"><span className="font-bold">{cat(b.category)?.icon} {text3(cat(b.category)?.name)}</span><span className="num font-bold">{rs(b.amount)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-paper"><div className="h-2 rounded-full bg-ink-2" style={{ width: `${(b.amount / max) * 100}%` }} /></div>
                  </div>
                );
              })}
            </Card>
          </>
        )}

        <SectionTitle action={<span className="flex items-center gap-1 text-sm"><Stars value={s.rating} /> <span className="num text-xs text-muted">({s.ratingCount})</span></span>}>
          {t('Latest reviews', 'Taaza reviews', 'تازہ ریویوز')}
        </SectionTitle>
        <div className="space-y-2">
          {s.reviews.map((r, i) => (
            <Card key={i} className="py-3">
              <div className="flex items-center justify-between text-xs text-muted"><span className="font-bold text-ink">{r.by}</span><span>{'★'.repeat(r.stars)} · {timeAgo(r.at, t)}</span></div>
              {r.comment && <p dir="auto" className={`mt-1 text-start text-sm ${typedText(r.comment)}`}>{r.comment}</p>}
            </Card>
          ))}
        </div>
        <p className="mt-4 flex items-center justify-center gap-1 text-xs text-muted"><TrendingUp className="h-3.5 w-3.5" />{t('All-time', 'Ab tak', 'اب تک')}: <span className="num font-bold">{rs(s.allTime.amount)}</span> · <span className="num">{s.allTime.jobs}</span> {jobsWord(s.allTime.jobs, t)}</p>
      </div>
    </div>
  );
}

const Tile = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <Card className="px-3 py-3">
    <p className="text-[11px] font-bold text-muted">{label}</p>
    <p className="num mt-0.5 text-base font-extrabold">{value}</p>
    <p className="text-[10px] text-muted">{sub}</p>
  </Card>
);

/** Earnings per day, last 7 days. One series: no legend; tap a bar for the exact figure. */
function WeekChart({ days, lang }: { days: Stats['days']; lang: string }) {
  const [sel, setSel] = useState(days.length - 1);
  const W = 340, H = 130, top = 22, bottom = 20;
  const max = Math.max(1, ...days.map((d) => d.amount));
  const slot = W / days.length;
  const barW = Math.min(30, slot - 10);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const dayName = (ts: number) => new Date(ts).toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-PK', { weekday: 'short' });
  const d = days[sel];
  const baseline = H - bottom;

  return (
    <div dir="ltr">
      <div className="flex items-baseline justify-between px-1">
        <span className="text-xs font-bold text-muted">{new Date(d.day).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'short' })}</span>
        <span className="num text-sm font-extrabold">{rs(d.amount)} <span className="text-xs font-semibold text-muted">· {d.jobs} {d.jobs === 1 ? 'job' : 'jobs'}</span></span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label="Earnings per day, last 7 days">
        <line x1={0} x2={W} y1={baseline} y2={baseline} stroke="#e8e1d6" strokeWidth={1} />
        {days.map((day, i) => {
          const x = i * slot + (slot - barW) / 2;
          const h = Math.max(day.amount > 0 ? 3 : 0, baseline - y(day.amount));
          const r = Math.min(4, h / 2);
          const active = i === sel;
          return (
            <g key={day.day} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} className="cursor-pointer">
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${baseline} V${baseline - h + r} Q${x},${baseline - h} ${x + r},${baseline - h} H${x + barW - r} Q${x + barW},${baseline - h} ${x + barW},${baseline - h + r} V${baseline} Z`}
                  fill={active ? '#e0620a' : '#f3b48a'}
                />
              )}
              {active && day.amount > 0 && (
                <text x={x + barW / 2} y={baseline - h - 6} textAnchor="middle" fontSize={10} fontWeight={700} fill="#16130f">
                  {day.amount >= 1000 ? `${(day.amount / 1000).toFixed(1)}k` : day.amount}
                </text>
              )}
              <text x={x + barW / 2} y={H - 5} textAnchor="middle" fontSize={10} fontWeight={active ? 800 : 600} fill={active ? '#16130f' : '#7a7166'}>{dayName(day.day)}</text>
              <title>{`${new Date(day.day).toDateString()}: Rs ${day.amount} (${day.jobs} jobs)`}</title>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>Earnings per day</caption>
        <tbody>{days.map((day) => <tr key={day.day}><td>{new Date(day.day).toDateString()}</td><td>{day.amount}</td><td>{day.jobs}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
