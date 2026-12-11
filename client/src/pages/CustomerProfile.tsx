import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, MapPin } from 'lucide-react';
import { api } from '../lib/api';
import { useT } from '../lib/app';
import type { CustomerProfile as Profile, Review } from '../lib/types';
import { timeAgo, typedText } from '../lib/util';
import { Avatar, Card, SectionTitle, Spinner, Stars } from '../components/ui';

/** A customer as handymen see them: rating, what other handymen said, and how many jobs they finished. */
export default function CustomerProfile() {
  const { id } = useParams();
  const t = useT();
  const nav = useNavigate();
  const [data, setData] = useState<{ customer: Profile; reviews: Review[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ customer: Profile; reviews: Review[] }>(`/customers/${id}`).then(setData).catch((e) => setError(e.message)); }, [id]);

  const back = () => (window.history.length > 1 ? nav(-1) : nav('/'));
  if (error) return <div className="p-8 text-center text-sm text-danger">{error}</div>;
  if (!data) return <Spinner />;
  const { customer: c, reviews } = data;

  return (
    <div className="pb-10">
      <div className="rounded-b-[36px] bg-ink px-5 pb-8 pt-[calc(var(--sat)_+_1.25rem)] text-white">
        <button onClick={back} className="flex items-center gap-1 text-sm font-bold text-white/80"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{t('Back', 'Wapis', 'واپس')}</button>
        <div className="mt-5 flex items-center gap-4">
          <Avatar name={c.name} size={72} />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-white/50">{t('Customer', 'Customer', 'گاہک')}</p>
            <p className="text-2xl font-extrabold">{c.name}</p>
            {c.area && <p className="flex items-center gap-1 text-sm text-white/70"><MapPin className="h-3.5 w-3.5" />{c.area}</p>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 py-3">
            <p className="num text-lg font-extrabold">{c.ratingCount ? `★ ${c.rating.toFixed(1)}` : '—'}</p>
            <p className="text-[10px] text-white/60">{c.ratingCount} {t('reviews', 'reviews', 'ریویوز')}</p>
          </div>
          <div className="rounded-2xl bg-white/10 py-3"><p className="num text-lg font-extrabold">{c.jobsPosted}</p><p className="text-[10px] text-white/60">{t('jobs posted', 'jobs post kiye', 'کام پوسٹ کیے')}</p></div>
          <div className="rounded-2xl bg-white/10 py-3"><p className="num text-lg font-extrabold">{c.jobsDone}</p><p className="text-[10px] text-white/60">{t('jobs finished', 'jobs mukammal', 'کام مکمل')}</p></div>
        </div>
      </div>
      <div className="px-4">
        <Card className="mt-4 space-y-1 text-sm">
          <p>{t('On Kaarigar since', 'Kaarigar par', 'کاریگر پر')} <b>{new Date(c.memberSince).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' })}</b></p>
          <p className={c.cancelledAfterHire ? 'font-bold text-danger' : 'text-muted'}>
            {t('Cancelled after hiring', 'Hire karke cancel kiya', 'ہائر کر کے منسوخ کیا')}: <span className="num">{c.cancelledAfterHire}</span>
          </p>
          <p className="text-xs text-muted">{t('The exact address is shared only after you are hired.', 'Poora pata sirf hire hone ke baad milta hai.', 'پورا پتہ صرف ہائر ہونے کے بعد ملتا ہے۔')}</p>
        </Card>
        <SectionTitle><Stars value={c.rating} /> {t('What handymen say', 'Kaarigar kya kehte hain', 'کاریگر کیا کہتے ہیں')}</SectionTitle>
        {reviews.length === 0 && <Card className="text-center text-sm text-muted">{t('No reviews yet', 'Abhi koi review nahi', 'ابھی کوئی ریویو نہیں')}</Card>}
        <div className="space-y-2">
          {reviews.map((r, i) => (
            <Card key={i} className="py-3">
              <div className="flex items-center justify-between text-xs text-muted"><span className="font-bold text-ink">{r.by}</span><span>{'★'.repeat(r.stars)} · {timeAgo(r.at, t)}</span></div>
              {r.comment && <p dir="auto" className={`mt-1 text-start text-sm ${typedText(r.comment)}`}>{r.comment}</p>}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
