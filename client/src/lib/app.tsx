import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, tokenStore } from './api';
import type { Catalog, Lang, Me, Text3 } from './types';

// ---------------- Live events ----------------

export interface LiveEvent { type: 'job:changed' | 'feed:changed' | 'verifications:changed' | 'me:changed'; jobId?: string; kind?: string }
type Listener = (e: LiveEvent) => void;
const listeners = new Set<Listener>();
export function onLive(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const emitLive = (e: LiveEvent) => listeners.forEach((fn) => fn(e));

// ---------------- Context ----------------

interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad' }

interface AppState {
  me: Me | null;
  ready: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  catalog: Catalog | null;
  signIn: (token: string, me: Me) => void;
  signOut: () => void;
  refreshMe: () => Promise<void>;
  setMe: (me: Me) => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  connected: boolean;
}

const Ctx = createContext<AppState | null>(null);
const LANG_KEY = 'kaarigar.lang';

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(LANG_KEY) as Lang) || 'roman');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!tokenStore.get()) return;
    try {
      setMe(await api<Me>('/me'));
    } catch {
      /* 401 handled by logout event */
    }
  }, []);

  useEffect(() => {
    api<Catalog>('/catalog').then(setCatalog).catch(() => toast('Could not load services. Check your connection.', 'bad'));
    (async () => {
      if (tokenStore.get()) await refreshMe();
      setReady(true);
    })();
    const onLogout = () => setMe(null);
    window.addEventListener('kaarigar:logout', onLogout);
    return () => window.removeEventListener('kaarigar:logout', onLogout);
  }, [refreshMe, toast]);

  // Language follows the user's saved preference once logged in.
  useEffect(() => {
    if (me?.lang) setLangState(me.lang);
  }, [me?.lang]);
  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang === 'ur' ? 'ur' : 'en';
  }, [lang]);

  // One socket per logged-in session.
  useEffect(() => {
    const token = tokenStore.get();
    if (!me || !token) return;
    const s = io(window.location.origin, { auth: { token }, transports: ['websocket', 'polling'] });
    socketRef.current = s;
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('job:changed', (p: { jobId: string; kind: string }) => emitLive({ type: 'job:changed', ...p }));
    s.on('feed:changed', (p: { jobId: string; kind: string }) => emitLive({ type: 'feed:changed', ...p }));
    s.on('verifications:changed', () => emitLive({ type: 'verifications:changed' }));
    s.on('me:changed', (p: { kind: string }) => {
      void refreshMe();
      emitLive({ type: 'me:changed', ...p });
      if (p.kind === 'verified') toast('CNIC verified ✓ — you can now go online and take jobs', 'good');
      if (p.kind === 'verification_rejected') toast('CNIC not approved. Open your profile to see why.', 'bad');
    });
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    if (tokenStore.get()) api<Me>('/me', { method: 'PATCH', body: { lang: l } }).then(setMe).catch(() => {});
  }, []);

  const value = useMemo<AppState>(() => ({
    me, ready, lang, setLang, catalog, toast, connected, setMe,
    refreshMe,
    signIn: (token, user) => {
      tokenStore.set(token);
      setMe(user);
    },
    signOut: () => {
      tokenStore.clear();
      setMe(null);
    },
  }), [me, ready, lang, setLang, catalog, toast, connected, refreshMe]);

  return (
    <Ctx.Provider value={value}>
      <div dir={lang === 'ur' ? 'rtl' : 'ltr'} className="h-full">
        {children}
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--sat)_+_0.75rem)] z-[2000] flex flex-col items-center gap-2 px-4">
          {toasts.map((t) => (
            <div key={t.id} className={`animate-pop pointer-events-auto max-w-sm rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg ${
              t.tone === 'good' ? 'bg-money text-white' : t.tone === 'bad' ? 'bg-danger text-white' : 'bg-ink text-white'}`}>
              {t.text}
            </div>
          ))}
        </div>
      </div>
    </Ctx.Provider>
  );
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

/** Inline translations: t('English', 'Roman Urdu', 'اردو'). Keeps each string next to where it is used. */
export function useT() {
  const { lang } = useApp();
  return useCallback((en: string, roman: string, ur: string) => (lang === 'en' ? en : lang === 'ur' ? ur : roman), [lang]);
}

export function useText3() {
  const { lang } = useApp();
  return useCallback((t: Text3 | null | undefined) => (t ? t[lang] : ''), [lang]);
}

export function useCategory() {
  const { catalog } = useApp();
  return useCallback((key: string) => catalog?.categories.find((c) => c.key === key), [catalog]);
}

/**
 * Fetch a resource and keep it fresh: re-fetches on matching live events, and
 * every `pollMs` as a safety net when the socket drops (patchy mobile data).
 */
export function useResource<T>(path: string | null, opts: { live?: (e: LiveEvent) => boolean; pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const liveRef = useRef(opts.live);
  liveRef.current = opts.live;

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      setData(d);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setLoading(Boolean(path));
    void load();
    const off = onLive((e) => {
      if (liveRef.current?.(e)) void load();
    });
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), opts.pollMs ?? 15000);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [load, opts.pollMs]);

  return { data, error, loading, reload: load, setData };
}
