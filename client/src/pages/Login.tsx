import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Hammer, Home, ShieldCheck, Wrench } from 'lucide-react';
import { post } from '../lib/api';
import { useApp, useT, useText3 } from '../lib/app';
import { getConfig, openSignIn, sendCode, type AuthResult } from '../lib/phoneAuth';
import type { Me, Role } from '../lib/types';
import { Button, LangSwitch } from '../components/ui';
import { AddressPicker, addressComplete, emptyAddress, type AddressDraft } from '../components/AddressPicker';

export default function Login() {
  const t = useT();
  const text3 = useText3();
  const { signIn, toast, catalog, lang } = useApp();
  const nav = useNavigate();
  const [step, setStep] = useState<'phone' | 'code' | 'profile'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [via, setVia] = useState<'sms' | 'dev'>('sms');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [address, setAddress] = useState<AddressDraft>(emptyAddress());
  const [resendIn, setResendIn] = useState(0);
  const confirmRef = useRef<((code: string) => Promise<AuthResult>) | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => { void getConfig().then((c) => setOpen(c.openLogin)).catch(() => {}); }, []);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  const done = (token: string, user: Me) => {
    signIn(token, user);
    nav(user.role === 'pro' ? '/pro' : '/', { replace: true });
  };

  const requestCode = async () => {
    setBusy(true);
    try {
      const r = await sendCode(phone, 'recaptcha');
      confirmRef.current = r.confirm;
      setVia(r.via);
      setCode('');
      setStep('code');
      setResendIn(60);
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const after = (r: AuthResult) => {
    if ('needsProfile' in r) {
      setTicket(r.ticket);
      setStep('profile');
    } else done(r.token, r.user);
  };

  const enter = async () => {
    setBusy(true);
    try {
      after(await openSignIn(phone));
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  // The button always looks ready; a short number gets a hint instead of a dead button.
  const phoneBox = useRef<HTMLInputElement>(null);
  const submitPhone = () => {
    if (busy) return;
    if (phone.replace(/\D/g, '').length < 10) {
      phoneBox.current?.focus();
      toast(t('Enter your mobile number, like 0300 1234567', 'Apna mobile number likhein, jaise 0300 1234567', 'اپنا موبائل نمبر لکھیں، جیسے 0300 1234567'));
      return;
    }
    void (open ? enter() : requestCode());
  };

  const verify = async () => {
    if (!confirmRef.current) return;
    setBusy(true);
    try {
      after(await confirmRef.current(code));
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const register = async () => {
    if (!addressComplete(address)) return;
    setBusy(true);
    try {
      const r = await post<{ token: string; user: Me }>('/auth/register', { ticket, name, role, lang, skills, address });
      done(r.token, r.user);
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-full max-w-[440px] flex-col bg-paper">
      <div className="relative overflow-hidden rounded-b-[36px] bg-ink px-6 pb-10 pt-[calc(var(--sat)_+_1.5rem)] text-white">
        <div className="absolute -end-16 -top-16 h-56 w-56 rounded-full bg-brand/25 blur-2xl" />
        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-brand"><Wrench className="h-5 w-5" /></div>
            <span className="text-xl font-extrabold tracking-tight">Kaarigar</span>
          </div>
          <div className="rounded-full bg-white/90"><LangSwitch /></div>
        </div>
        <h1 className="urdu-adjust relative mt-10 text-[34px] font-extrabold leading-[1.1]">
          {t('Your job.', 'Apna kaam.', 'اپنا کام۔')}<br />
          <span className="text-brand">{t('Your price.', 'Apni qeemat.', 'اپنی قیمت۔')}</span>
        </h1>
        <p className="urdu-adjust relative mt-3 text-sm text-white/70">
          {t('Post a chore, name your price. Verified handymen nearby accept or counter in minutes.',
            'Kaam batayein, qeemat khud lagayein. Qareeb ke kaarigar minton mein haan ya apni offer bhejte hain.',
            'کام بتائیں، قیمت خود لگائیں۔ قریب کے کاریگر منٹوں میں ہاں یا اپنی آفر بھیجتے ہیں۔')}
        </p>
      </div>

      <div className="flex-1 px-6 py-6">
        {step === 'phone' && (
          <div className="animate-slide-up">
            <label className="text-sm font-bold text-ink-2">{t('Mobile number', 'Mobile number', 'موبائل نمبر')}</label>
            <div className="mt-2 flex h-14 items-center gap-2 rounded-2xl border border-line bg-card px-4 focus-within:border-ink" dir="ltr">
              <span className="font-bold text-muted">🇵🇰</span>
              <input ref={phoneBox} inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitPhone()}
                className="num flex-1 bg-transparent text-lg font-bold outline-none" />
            </div>
            <Button className="mt-4 w-full" size="lg" loading={busy} onClick={submitPhone}>
              {open ? t('Continue', 'Aagay barhein', 'آگے بڑھیں') : t('Get code', 'Code bhejein', 'کوڈ بھیجیں')}
            </Button>

            <p className="mt-4 flex items-start gap-2 text-xs text-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-money" />
              {open ? t('Your mobile number is your account. Handymen verify their CNIC before they can take jobs.',
                'Aap ka mobile number hi aap ka account hai. Kaarigar kaam lene se pehle apna CNIC verify karte hain.',
                'آپ کا موبائل نمبر ہی آپ کا اکاؤنٹ ہے۔ کاریگر کام لینے سے پہلے اپنا شناختی کارڈ تصدیق کرواتے ہیں۔') : t('We send a 6-digit code by SMS to prove the number is yours. Handymen also verify their CNIC before they can take jobs.',
                'Hum SMS se 6 hindson ka code bhejte hain taa ke number aap ka sabit ho. Kaarigar kaam lene se pehle apna CNIC bhi verify karte hain.',
                'ہم ایس ایم ایس سے 6 ہندسوں کا کوڈ بھیجتے ہیں تاکہ نمبر آپ کا ثابت ہو۔ کاریگر کام لینے سے پہلے اپنا شناختی کارڈ بھی تصدیق کرواتے ہیں۔')}
            </p>
          </div>
        )}

        {step === 'code' && (
          <div className="animate-slide-up">
            <button onClick={() => setStep('phone')} className="mb-4 flex items-center gap-1 text-sm font-bold text-muted"><ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {phone}</button>
            <label className="text-sm font-bold text-ink-2">{t('Enter the 6-digit code from the SMS', 'SMS wala 6 hindson ka code likhein', 'ایس ایم ایس والا 6 ہندسوں کا کوڈ لکھیں')}</label>
            <input inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className="num mt-2 h-16 w-full rounded-2xl border border-line bg-card text-center text-3xl font-extrabold tracking-[0.4em] outline-none focus:border-ink" dir="ltr" />
            {via === 'dev' && (
              <p className="mt-2 rounded-xl bg-brand-soft px-3 py-2 text-center text-xs font-semibold text-brand-dark">
                Development sign-in: the code is printed in the server console.
              </p>
            )}
            <Button className="mt-4 w-full" size="lg" loading={busy} disabled={code.length !== 6} onClick={verify}>
              {t('Continue', 'Aagay barhein', 'آگے بڑھیں')}
            </Button>
            <button disabled={resendIn > 0 || busy} onClick={requestCode} className="mt-3 w-full text-center text-sm font-bold text-brand-dark disabled:text-muted">
              {resendIn > 0 ? t(`Resend code in ${resendIn}s`, `${resendIn}s baad dobara bhejein`, `${resendIn} سیکنڈ بعد دوبارہ بھیجیں`) : t('Resend code', 'Code dobara bhejein', 'کوڈ دوبارہ بھیجیں')}
            </button>
          </div>
        )}

        {step === 'profile' && (
          <div className="animate-slide-up space-y-5">
            <div>
              <p className="mb-2 text-sm font-bold text-ink-2">{t('I want to…', 'Main…', 'میں…')}</p>
              <div className="grid grid-cols-2 gap-3">
                {([
                  ['customer', <Home key="h" />, t('Get work done', 'Kaam karwana chahta hoon', 'کام کروانا چاہتا ہوں')],
                  ['pro', <Hammer key="p" />, t('Find work (handyman)', 'Kaarigar hoon, kaam chahiye', 'کاریگر ہوں، کام چاہیے')],
                ] as const).map(([r, icon, label]) => (
                  <button key={r} onClick={() => setRole(r)}
                    className={`flex flex-col items-start gap-3 rounded-3xl border-2 p-4 text-start ${role === r ? 'border-brand bg-brand-soft' : 'border-line bg-card'}`}>
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${r === 'pro' ? 'bg-ink text-brand' : 'bg-brand text-white'}`}>{icon}</span>
                    <span className="urdu-adjust text-sm font-extrabold">{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-bold text-ink-2">{t('Your name', 'Aap ka naam', 'آپ کا نام')}</label>
              <input value={name} onChange={(e) => setName(e.target.value)} dir="auto" autoComplete="name" className="mt-2 h-12 w-full rounded-2xl border border-line bg-card px-4 font-semibold outline-none focus:border-ink" />
            </div>
            {role === 'pro' && (
              <div>
                <p className="mb-2 text-sm font-bold text-ink-2">{t('What work do you do?', 'Aap kya kaam karte hain?', 'آپ کیا کام کرتے ہیں؟')}</p>
                <div className="grid grid-cols-2 gap-2">
                  {catalog?.categories.map((c) => {
                    const on = skills.includes(c.key);
                    return (
                      <button key={c.key} onClick={() => setSkills(on ? skills.filter((s) => s !== c.key) : [...skills, c.key])}
                        className={`flex items-center gap-2 rounded-2xl border-2 p-3 text-start text-sm font-bold ${on ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>
                        <span className="text-xl">{c.icon}</span> {text3(c.name)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {role && (
              <div>
                <p className="mb-2 text-sm font-bold text-ink-2">
                  {role === 'pro' ? t('Where are you based?', 'Aap kahan se kaam karte hain?', 'آپ کہاں سے کام کرتے ہیں؟') : t('Your address', 'Aap ka pata', 'آپ کا پتہ')}
                </p>
                <AddressPicker value={address} onChange={setAddress} privacyNote={role === 'customer'} />
              </div>
            )}
            {role === 'pro' && (
              <p className="rounded-2xl bg-sky-soft p-3 text-xs text-sky">
                {t('Next you will verify your CNIC. Requests appear once a reviewer approves it.',
                  'Agla qadam: apna CNIC verify karein. Manzoori ke baad requests nazar aayengi.',
                  'اگلا قدم: اپنا شناختی کارڈ تصدیق کریں۔ منظوری کے بعد درخواستیں نظر آئیں گی۔')}
              </p>
            )}
            <Button className="w-full" size="lg" loading={busy} disabled={!role || name.trim().length < 2 || (role === 'pro' && !skills.length) || !addressComplete(address)}
              onClick={register}>
              {t('Create account', 'Account banayein', 'اکاؤنٹ بنائیں')}
            </Button>
          </div>
        )}
      </div>
      <div id="recaptcha" />
    </div>
  );
}
