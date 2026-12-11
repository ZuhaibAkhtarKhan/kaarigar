import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { ArrowLeft, BadgeCheck, ChevronRight, Loader2, Minus, Plus, Star, X } from 'lucide-react';
import { useApp, useT } from '../lib/app';
import type { JobStatus, Lang, Verdict } from '../lib/types';
import { rs, statusLabel, statusTone, verdictLabel, verdictTone } from '../lib/util';

type Variant = 'brand' | 'money' | 'dark' | 'ghost' | 'danger' | 'soft';
const VARIANTS: Record<Variant, string> = {
  brand: 'bg-brand text-white active:bg-brand-dark shadow-[0_6px_16px_-6px_rgba(255,122,26,0.7)]',
  money: 'bg-money text-white active:brightness-95 shadow-[0_6px_16px_-6px_rgba(14,159,110,0.7)]',
  dark: 'bg-ink text-white active:bg-ink-2',
  ghost: 'bg-transparent text-ink-2 active:bg-line/60 border border-line',
  danger: 'bg-danger-soft text-danger active:brightness-95',
  soft: 'bg-brand-soft text-brand-dark active:brightness-95',
};

export function Button({ variant = 'brand', size = 'md', loading, className = '', children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  const sizes = { sm: 'h-9 px-3 text-sm rounded-xl', md: 'h-12 px-4 text-[15px] rounded-2xl', lg: 'h-14 px-5 text-base rounded-2xl' };
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex select-none items-center justify-center gap-2 font-bold transition disabled:opacity-50 ${VARIANTS[variant]} ${sizes[size]} ${className}`}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export const Card = ({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) => (
  <div onClick={onClick} className={`rounded-3xl border border-line bg-card p-4 ${onClick ? 'cursor-pointer active:scale-[0.99] transition' : ''} ${className}`}>{children}</div>
);

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/45" onClick={onClose}>
      <div className="animate-slide-up max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" />
        {title && (
          <div className="mb-4 flex items-start justify-between gap-3">
            <h3 className="urdu-adjust text-lg font-extrabold">{title}</h3>
            <button onClick={onClose} className="rounded-full p-1.5 text-muted active:bg-line" aria-label="Close"><X className="h-5 w-5" /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500">
      <Star style={{ width: size, height: size }} className="fill-current" />
      <span className="num text-ink-2 font-bold" style={{ fontSize: size - 1 }}>{value ? value.toFixed(1) : '—'}</span>
    </span>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex justify-center gap-2" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onClick={() => onChange(n)} aria-label={`${n} stars`} className="p-1 transition active:scale-90">
          <Star className={`h-10 w-10 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-line'}`} />
        </button>
      ))}
    </div>
  );
}

/** Soft colours for initials, picked from the name so a person always gets the same one. */
const AVATAR_TONES = [
  'bg-brand-soft text-brand-dark', 'bg-sky-soft text-sky', 'bg-money-soft text-money',
  'bg-violet-100 text-violet-700', 'bg-amber-100 text-amber-700', 'bg-rose-100 text-rose-600',
];
type AvatarTone = 'auto' | 'brand' | 'dark';

export function Avatar({ name, size = 44, tone = 'auto' }: { name: string; size?: number; tone?: AvatarTone }) {
  const initials = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const hash = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const colours = tone === 'dark' ? 'bg-ink text-white' : tone === 'brand' ? AVATAR_TONES[0] : AVATAR_TONES[hash % AVATAR_TONES.length];
  return (
    <div style={{ width: size, height: size, fontSize: size * 0.36 }}
      className={`grid shrink-0 place-items-center rounded-2xl font-extrabold ${colours}`}>
      <span className="num">{initials}</span>
    </div>
  );
}

export function StatusPill({ status }: { status: JobStatus }) {
  const t = useT();
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${statusTone(status)}`}>{statusLabel(status, t)}</span>;
}

export function VerdictPill({ verdict }: { verdict: Verdict }) {
  const t = useT();
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${verdictTone(verdict)}`}>{verdictLabel(verdict, t)}</span>;
}

export const VerifiedBadge = () => <BadgeCheck className="h-4 w-4 shrink-0 text-sky" aria-label="CNIC verified" />;

export function DemoDataBadge({ className = '' }: { className?: string }) {
  const t = useT();
  return (
    <span className={`inline-flex items-center rounded-full border border-dashed border-muted/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted ${className}`}>
      {t('Made-up demo data', 'Demo data (farzi)', 'فرضی ڈیمو ڈیٹا')}
    </span>
  );
}

export function PriceStepper({ value, onChange, step = 50, min = 100 }: { value: number; onChange: (n: number) => void; step?: number; min?: number }) {
  return (
    <div className="flex items-center justify-between gap-3" dir="ltr">
      <button type="button" onClick={() => onChange(Math.max(min, value - step))} aria-label="Lower price"
        className="grid h-14 w-14 place-items-center rounded-2xl bg-card border border-line active:scale-95"><Minus /></button>
      <div className="flex flex-1 items-baseline justify-center gap-1">
        <span className="text-lg font-bold text-muted">Rs</span>
        <input
          inputMode="numeric"
          value={value || ''}
          onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 7)) || 0)}
          className="num w-36 bg-transparent text-center text-4xl font-extrabold outline-none"
          aria-label="Price in rupees"
        />
      </div>
      <button type="button" onClick={() => onChange(value + step)} aria-label="Raise price"
        className="grid h-14 w-14 place-items-center rounded-2xl bg-card border border-line active:scale-95"><Plus /></button>
    </div>
  );
}

export function FairHint({ min, max, value }: { min: number; max: number; value: number }) {
  const t = useT();
  const lo = min * 0.6;
  const hi = max * 1.3;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  const tone = value < min * 0.9 ? 'text-danger' : value > max ? 'text-money' : 'text-sky';
  return (
    <div className="mt-3">
      <div className="relative h-2.5 rounded-full bg-line" dir="ltr">
        <div className="absolute inset-y-0 rounded-full bg-sky/30" style={{ left: pos(min), right: `calc(100% - ${pos(max)})` }} />
        <div className="absolute -top-1 h-4.5 w-4.5 -translate-x-1/2 rounded-full border-[3px] border-white bg-ink shadow" style={{ left: pos(value) }} />
      </div>
      <p className={`mt-2 text-center text-sm font-semibold ${tone}`}>
        {t('Fair price in your area', 'Aap ke ilaqay mein munasib qeemat', 'آپ کے علاقے میں مناسب قیمت')}: <span className="num">{rs(min)} – {rs(max)}</span>
      </p>
      {value < min * 0.9 && (
        <p className="mt-1 text-center text-xs text-danger">{t('Low offers get fewer handymen.', 'Kam qeemat par kam kaarigar aate hain.', 'کم قیمت پر کم کاریگر آتے ہیں۔')}</p>
      )}
    </div>
  );
}

export function LangSwitch({ compact }: { compact?: boolean }) {
  const { lang, setLang } = useApp();
  const opts: { k: Lang; label: string }[] = [{ k: 'roman', label: 'Roman' }, { k: 'ur', label: 'اردو' }, { k: 'en', label: 'English' }];
  return (
    <div className={`inline-flex rounded-full bg-black/5 p-1 ${compact ? 'text-xs' : 'text-sm'}`} dir="ltr">
      {opts.map((o) => (
        <button key={o.k} onClick={() => setLang(o.k)}
          className={`rounded-full px-3 py-1.5 font-bold transition ${lang === o.k ? 'bg-ink text-white' : 'text-ink-2'} ${o.k === 'ur' ? 'font-urdu leading-none' : ''}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-muted">
      <Loader2 className="h-7 w-7 animate-spin" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <div className="mb-2 grid h-16 w-16 place-items-center rounded-3xl bg-card text-3xl">{icon}</div>
      <p className="text-base font-extrabold">{title}</p>
      {body && <p className="text-sm text-muted">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Phone-sized app frame with an optional bottom tab bar. */
export function Shell({ children, nav, header }: { children: ReactNode; nav?: { to: string; icon: ReactNode; label: string; badge?: number }[]; header?: ReactNode }) {
  return (
    <div className="mx-auto flex h-full max-w-[440px] flex-col bg-paper shadow-2xl sm:my-0">
      {header}
      <main className="no-scrollbar flex-1 overflow-y-auto">{children}</main>
      {nav && (
        <nav className="grid border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end
              className={({ isActive }) => `relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold ${isActive ? 'text-brand-dark' : 'text-muted'}`}>
              {n.icon}
              <span className="leading-tight">{n.label}</span>
              {!!n.badge && <span className="num absolute top-1.5 ms-6 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[10px] text-white">{n.badge}</span>}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

/** A handyman's name; with `to`, a link to their profile (rating and reviews). */
export function ProLine({ name, verified, to }: { name: string; verified?: boolean; to?: string }) {
  const inner = (
    <>
      <span className="truncate font-extrabold">{name}</span>
      {verified && <VerifiedBadge />}
      {to && <ChevronRight className="h-4 w-4 shrink-0 text-muted rtl:rotate-180" />}
    </>
  );
  return to
    ? <Link to={to} className="flex min-w-0 items-center gap-1.5">{inner}</Link>
    : <span className="flex min-w-0 items-center gap-1.5">{inner}</span>;
}

/** A person's avatar that opens their profile. */
export function AvatarLink({ to, ...props }: { to: string; name: string; size?: number; tone?: AvatarTone }) {
  return <Link to={to} className="shrink-0"><Avatar {...props} /></Link>;
}

/**
 * Dark top bar of a job page: back, title, place and time. It stays put while the page
 * scrolls; `children` (live status) sit in the dark area under it.
 */
export function JobHeader({ title, sub, onBack, children }: { title: ReactNode; sub: ReactNode; onBack: () => void; children?: ReactNode }) {
  return (
    <>
      <div className={`sticky top-0 z-10 flex items-center gap-3 bg-ink px-4 pt-[calc(var(--sat)_+_0.75rem)] text-white ${children ? 'pb-3' : 'mb-4 rounded-b-[28px] pb-4'}`}>
        <button onClick={onBack} className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/10 active:bg-white/20" aria-label="Back"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-extrabold leading-snug">{title}</p>
          <p className="truncate text-xs text-white/60">{sub}</p>
        </div>
      </div>
      {children && <div className="mb-4 rounded-b-[32px] bg-ink px-4 pb-5 pt-1 text-white">{children}</div>}
    </>
  );
}

export const SectionTitle = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="mb-2 mt-6 flex items-center justify-between px-1">
    <h2 className="urdu-adjust text-[13px] font-extrabold uppercase tracking-wide text-muted">{children}</h2>
    {action}
  </div>
);
