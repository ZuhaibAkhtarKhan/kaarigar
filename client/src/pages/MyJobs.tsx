import { useNavigate } from 'react-router';
import { useApp, useCategory, useResource, useT, useText3 } from '../lib/app';
import type { JobCard } from '../lib/types';
import { rs, timeAgo } from '../lib/util';
import { Card, Empty, Spinner, StatusPill } from '../components/ui';

export default function MyJobs() {
  const t = useT();
  const text3 = useText3();
  const cat = useCategory();
  const nav = useNavigate();
  const { me } = useApp();
  const { data, loading } = useResource<JobCard[]>('/jobs/mine', { live: (e) => e.type === 'job:changed' });
  const base = me?.role === 'pro' ? '/pro/jobs' : '/jobs';

  return (
    <div className="px-4 pb-8">
      <h1 className="urdu-adjust pb-5 pt-[calc(var(--sat)_+_1.25rem)] text-2xl font-extrabold">{me?.role === 'pro' ? t('My work', 'Mera kaam', 'میرا کام') : t('My requests', 'Meri requests', 'میری درخواستیں')}</h1>
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <Empty icon="🧰" title={t('Nothing here yet', 'Abhi kuch nahi', 'ابھی کچھ نہیں')}
          body={me?.role === 'pro' ? t('Jobs you are hired for will show here.', 'Jin jobs par aap hire honge woh yahan dikhengi.', 'جن کاموں پر آپ ہائر ہوں گے وہ یہاں دکھیں گے۔') : t('Post your first request from the home screen.', 'Home se pehli request bhejein.', 'ہوم سے پہلی درخواست بھیجیں۔')} />
      )}
      <div className="space-y-2.5">
        {data?.map((j) => (
          <Card key={j.id} onClick={() => nav(`${base}/${j.id}`)} className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-paper text-2xl">{cat(j.category)?.icon}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-extrabold">{text3(j.title)}</p>
              <p className="truncate text-xs text-muted">{me?.role === 'pro' ? j.customer.name : j.area} · {timeAgo(j.createdAt, t)}</p>
              <div className="mt-1"><StatusPill status={j.status} /></div>
            </div>
            <p className="num font-extrabold">{rs(j.finalAmount ?? j.agreedPrice ?? j.offerPrice)}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
