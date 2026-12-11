import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, MapPin, ShieldCheck, Wrench } from 'lucide-react';
import { api } from '../lib/api';
import { useApp, useCategory, useT, useText3 } from '../lib/app';
import type { PublicPro, Review } from '../lib/types';
import { timeAgo, typedText } from '../lib/util';
import { Avatar, Button, Card, DemoDataBadge, LangSwitch, SectionTitle, Spinner, Stars } from '../components/ui';
import { tradeTasks } from '../components/SkillPicker';

/** The handyman's shareable page: what a customer sees when the link arrives on WhatsApp. */
export default function PublicProfile() {
  const { id } = useParams();
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const { me } = useApp();
  const nav = useNavigate();
  const back = () => (window.history.length > 1 ? nav(-1) : nav('/'));
  const [data, setData] = useState<{ pro: PublicPro; reviews: Review[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ pro: PublicPro; reviews: Review[] }>(`/public/pros/${id}`).then(setData).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="mx-auto max-w-[440px] bg-paper p-8 text-center text-sm text-danger">{error}</div>;
  if (!data) return <div className="mx-auto h-full max-w-[440px] bg-paper"><Spinner /></div>;
  const { pro, reviews } = data;

  return (
    <div className="mx-auto min-h-full max-w-[440px] bg-paper pb-10">
      <div className="rounded-b-[36px] bg-ink px-5 pb-8 pt-[calc(var(--sat)_+_1.25rem)] text-white">
        <div className="flex items-center justify-between">
          {me
            ? <button onClick={back} className="flex items-center gap-1 text-sm font-bold text-white/80"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{t('Back', 'Wapis', 'واپس')}</button>
            : <span className="flex items-center gap-2 font-extrabold"><span className="grid h-8 w-8 place-items-center rounded-xl bg-brand"><Wrench className="h-4 w-4" /></span>Kaarigar</span>}
          {!me && <div className="rounded-full bg-white/90"><LangSwitch compact /></div>}
        </div>
        <div className="mt-6 flex items-center gap-4">
          <Avatar name={pro.name} size={72} />
          <div>
            <p className="text-2xl font-extrabold">{pro.name}</p>
            {pro.area && <p className="flex items-center gap-1 text-sm text-white/70"><MapPin className="h-3.5 w-3.5" />{pro.area}</p>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 py-3"><p className="num text-lg font-extrabold">★ {pro.rating.toFixed(1)}</p><p className="text-[10px] text-white/60">{pro.ratingCount} {t('reviews', 'reviews', 'ریویوز')}</p></div>
          <div className="rounded-2xl bg-white/10 py-3"><p className="num text-lg font-extrabold">{pro.jobsDone}</p><p className="text-[10px] text-white/60">{t('jobs done', 'jobs ki', 'کام کیے')}</p></div>
          <div className="rounded-2xl bg-white/10 py-3"><p className="num text-lg font-extrabold">{pro.experienceYears}</p><p className="text-[10px] text-white/60">{t('years', 'saal', 'سال')}</p></div>
        </div>
      </div>
      <div className="px-4">
        <Card className="mt-4">
          <div className="space-y-3">
            {pro.skills.map((s) => {
              const c = cat(s);
              if (!c) return null;
              return (
                <div key={s} className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper text-xl">{c.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="urdu-adjust text-sm font-extrabold">{text3(c.name)}</p>
                    <p className="urdu-adjust text-xs leading-relaxed text-muted">{tradeTasks(c, pro.tasks ?? []).map((k) => text3(k.name)).join(' · ')}</p>
                  </div>
                </div>
              );
            })}
          </div>
          {pro.bio && <p dir="auto" className={`mt-3 text-start text-sm text-ink-2 ${typedText(pro.bio)}`}>{pro.bio}</p>}
          {pro.cnicVerified && <p className="mt-3 flex items-center gap-1.5 text-sm font-bold text-sky"><ShieldCheck className="h-4 w-4" />{t('CNIC verified by Kaarigar', 'Kaarigar ne CNIC verify kiya', 'کاریگر نے شناختی کارڈ کی تصدیق کی')}</p>}
        </Card>
        {!me && <Link to="/login"><Button className="mt-4 w-full" size="lg">{t('Book a job on Kaarigar', 'Kaarigar par kaam book karein', 'کاریگر پر کام بک کریں')}</Button></Link>}
        <SectionTitle><Stars value={pro.rating} /> {t('What customers say', 'Customers kya kehte hain', 'گاہک کیا کہتے ہیں')}</SectionTitle>
        {reviews.length === 0 && <Card className="text-center text-sm text-muted">{t('No reviews yet', 'Abhi koi review nahi', 'ابھی کوئی ریویو نہیں')}</Card>}
        <div className="space-y-2">
          {reviews.map((r, i) => (
            <Card key={i} className="py-3">
              <div className="flex items-center justify-between text-xs text-muted"><span className="font-bold text-ink">{r.by}</span><span>{'★'.repeat(r.stars)} · {timeAgo(r.at, t)}</span></div>
              {r.comment && <p dir="auto" className={`mt-1 text-start text-sm ${typedText(r.comment)}`}>{r.comment}</p>}
            </Card>
          ))}
        </div>
        {pro.isDemoData && <div className="mt-4 flex justify-center"><DemoDataBadge /></div>}
      </div>
    </div>
  );
}
