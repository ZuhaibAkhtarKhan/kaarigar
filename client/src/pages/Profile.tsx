import { useEffect, useState } from 'react';
import { BadgeCheck, ChevronRight, Clock, LogOut, Server, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { useApp, useT, useText3 } from '../lib/app';
import type { Me } from '../lib/types';
import { Avatar, Button, Card, LangSwitch, SectionTitle, Stars } from '../components/ui';
import { AddressPicker, addressComplete, emptyAddress, type AddressDraft } from '../components/AddressPicker';

interface Health { storage: 's3' | 'local'; phoneAuth: 'firebase' | 'dev' | 'open' | 'off'; ai: 'gemini' | 'off'; aiModel: string | null }

export default function Profile() {
  const t = useT();
  const text3 = useText3();
  const { me, setMe, signOut, catalog, toast } = useApp();
  const [name, setName] = useState(me?.name ?? '');
  const [address, setAddress] = useState<AddressDraft>(() => emptyAddress(me?.address));
  const [skills, setSkills] = useState<string[]>(me?.pro?.skills ?? []);
  const [radius, setRadius] = useState(me?.pro?.radiusKm ?? 12);
  const [bio, setBio] = useState(me?.pro?.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => { api<Health>('/health').then(setHealth).catch(() => {}); }, []);
  if (!me) return null;

  const save = async () => {
    setBusy(true);
    try {
      let updated = await api<Me>('/me', { method: 'PATCH', body: { name: name !== me.name ? name : undefined, address: addressComplete(address) ? address : undefined } });
      if (me.role === 'pro') updated = await api<Me>('/me/pro', { method: 'PATCH', body: { skills, radiusKm: radius, bio } });
      setMe(updated);
      toast(t('Saved', 'Save ho gaya', 'محفوظ ہو گیا'), 'good');
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 pb-10">
      <div className="flex items-center gap-3 py-6">
        <Avatar name={me.name} size={60} tone={me.role === 'pro' ? 'dark' : 'brand'} />
        <div>
          <p className="text-xl font-extrabold">{me.name}</p>
          <p className="num text-sm text-muted">{me.phone}</p>
          <p className="text-xs"><Stars value={me.rating} size={12} /> <span className="text-muted">({me.ratingCount})</span></p>
        </div>
      </div>

      {me.pro && (
        <Link to="/pro/verify" className="mb-3 block">
          <Card className={`flex items-center gap-3 ${me.pro.cnicVerified ? '' : 'border-2 border-brand'}`}>
            {me.pro.cnicVerified ? <BadgeCheck className="h-7 w-7 text-sky" />
              : me.pro.verification?.status === 'pending' ? <Clock className="h-7 w-7 text-brand" />
                : <ShieldAlert className="h-7 w-7 text-brand" />}
            <div className="flex-1">
              <p className="font-extrabold">
                {me.pro.cnicVerified ? t('CNIC verified', 'CNIC verified', 'شناختی کارڈ تصدیق شدہ')
                  : me.pro.verification?.status === 'pending' ? t('CNIC under review', 'CNIC review mein', 'شناختی کارڈ زیر جائزہ')
                    : me.pro.verification?.status === 'rejected' ? t('CNIC not approved — try again', 'CNIC manzoor nahi — dobara bhejein', 'شناختی کارڈ منظور نہیں — دوبارہ بھیجیں')
                      : t('Verify your CNIC to start getting jobs', 'Kaam lene ke liye CNIC verify karein', 'کام لینے کے لیے شناختی کارڈ تصدیق کریں')}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted rtl:rotate-180" />
          </Card>
        </Link>
      )}
      {me.isAdmin && (
        <Link to="/admin" className="mb-3 block">
          <Card className="flex items-center gap-3"><ShieldCheck className="h-7 w-7 text-money" /><p className="flex-1 font-extrabold">Review handyman CNICs</p><ChevronRight className="h-5 w-5 text-muted rtl:rotate-180" /></Card>
        </Link>
      )}

      <Card>
        <p className="mb-2 text-sm font-bold text-ink-2">{t('Language', 'Zubaan', 'زبان')}</p>
        <LangSwitch />
      </Card>

      <SectionTitle>{t('Profile', 'Profile', 'پروفائل')}</SectionTitle>
      <Card className="space-y-4">
        <div>
          <label className="text-sm font-bold text-ink-2">{t('Name', 'Naam', 'نام')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={Boolean(me.pro?.cnicVerified)} dir="auto" className="mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 font-semibold outline-none" />
        </div>
        <div>
          <p className="mb-2 text-sm font-bold text-ink-2">{me.role === 'pro' ? t('Where you work from', 'Kahan se kaam karte hain', 'کہاں سے کام کرتے ہیں') : t('Home address', 'Ghar ka pata', 'گھر کا پتہ')}</p>
          <AddressPicker value={address} onChange={setAddress} privacyNote={me.role === 'customer'} />
        </div>
        {me.role === 'pro' && (
          <>
            <div>
              <p className="mb-2 text-sm font-bold text-ink-2">{t('Skills', 'Hunar', 'ہنر')}</p>
              <div className="grid grid-cols-2 gap-2">
                {catalog?.categories.map((c) => {
                  const on = skills.includes(c.key);
                  return (
                    <button key={c.key} onClick={() => setSkills(on ? skills.filter((s) => s !== c.key) : [...skills, c.key])}
                      className={`flex items-center gap-2 rounded-2xl border-2 p-2.5 text-start text-xs font-bold ${on ? 'border-ink bg-ink text-white' : 'border-line bg-paper'}`}>
                      <span className="text-lg">{c.icon}</span>{text3(c.name)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="flex justify-between text-sm font-bold text-ink-2">{t('How far will you travel?', 'Kitni door tak jayenge?', 'کتنی دور تک جائیں گے؟')}<span className="num">{radius} km</span></label>
              <input type="range" min={2} max={40} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="mt-2 w-full accent-brand" />
            </div>
            <div>
              <label className="text-sm font-bold text-ink-2">{t('About you', 'Apne baare mein', 'اپنے بارے میں')}</label>
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={2} maxLength={300} className="mt-1 w-full resize-none rounded-2xl border border-line bg-paper px-3 py-2 text-sm outline-none" />
            </div>
          </>
        )}
        <Button className="w-full" loading={busy} onClick={save}>{t('Save', 'Save karein', 'محفوظ کریں')}</Button>
      </Card>

      {health && (
        <>
          <SectionTitle>{t('How Kaarigar runs', 'Kaarigar kaise chalta hai', 'کاریگر کیسے چلتا ہے')}</SectionTitle>
          <Card className="space-y-2 text-xs text-ink-2">
            <p className="flex items-center gap-2"><Server className="h-4 w-4 text-muted" />{t('Phone verification', 'Phone tasdeeq', 'فون کی تصدیق')}: <b>{health.phoneAuth === 'firebase' ? 'SMS (Firebase Authentication)' : health.phoneAuth === 'dev' ? 'development codes' : health.phoneAuth === 'open' ? 'off (number only)' : 'off'}</b></p>
            <p className="flex items-center gap-2"><Server className="h-4 w-4 text-muted" />{t('Reading requests and CNICs', 'Request aur CNIC parhna', 'درخواست اور شناختی کارڈ پڑھنا')}: <b>{health.ai === 'gemini' ? `Google Gemini${health.aiModel ? ` (${health.aiModel})` : ''}` : 'keyword rules and on-server OCR'}</b></p>
            <p className="flex items-center gap-2"><Server className="h-4 w-4 text-muted" />{t('Photos & CNIC images', 'Tasveerein aur CNIC', 'تصاویر اور شناختی کارڈ')}: <b>{health.storage === 's3' ? 'Amazon S3 (private, encrypted)' : t('server disk', 'server disk', 'سرور ڈسک')}</b></p>
          </Card>
        </>
      )}

      <Button variant="ghost" className="mt-6 w-full" onClick={signOut}><LogOut className="h-4 w-4" />{t('Log out', 'Log out', 'لاگ آؤٹ')}</Button>
    </div>
  );
}
