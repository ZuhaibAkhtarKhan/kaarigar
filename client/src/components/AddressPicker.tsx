import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { api } from '../lib/api';
import { useApp, useT } from '../lib/app';
import type { Address, Locations } from '../lib/types';

/**
 * Pakistan-wide address entry in the order people think about it:
 * province → district → city/tehsil (from the official lists), then the
 * mohalla/sector, house/street and a landmark in their own words, then a pin
 * on the map they can drag to their exact gate (or set with GPS).
 */

export type AddressDraft = Omit<Address, 'lat' | 'lng'> & { lat: number | null; lng: number | null };

export const emptyAddress = (from?: Address | null): AddressDraft =>
  from ? { ...from } : { province: '', district: '', city: '', locality: '', addressLine: '', landmark: '', lat: null, lng: null };

export const addressComplete = (a: AddressDraft): a is Address =>
  Boolean(a.province && a.district && a.city && a.locality.trim().length >= 2 && a.lat != null && a.lng != null);

export const addressText = (a: Pick<Address, 'locality' | 'city' | 'district'> & Partial<Address>) =>
  [a.addressLine, a.locality, a.city, a.city !== a.district ? a.district : ''].filter(Boolean).join(', ');

let locationsP: Promise<Locations> | null = null;
const loadLocations = () => (locationsP ??= api<Locations>('/locations').catch((e) => { locationsP = null; throw e; }));

const PIN = L.divIcon({
  className: '',
  html: '<div style="transform:translate(-50%,-100%);width:34px;height:34px"><svg viewBox="0 0 24 24" width="34" height="34"><path fill="#ff7a1a" stroke="#fff" stroke-width="1.5" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg></div>',
  iconSize: [0, 0],
});

function Recenter({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center[0], center[1], zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function TapToPin({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

const inputCls = 'mt-1 h-12 w-full rounded-2xl border border-line bg-paper px-3 text-sm font-semibold outline-none focus:border-ink disabled:opacity-50';

export function AddressPicker({ value, onChange, privacyNote = true }: { value: AddressDraft; onChange: (a: AddressDraft) => void; privacyNote?: boolean }) {
  const t = useT();
  const { toast } = useApp();
  const [data, setData] = useState<Locations | null>(null);
  const [view, setView] = useState<{ center: [number, number]; zoom: number }>(() =>
    value.lat != null && value.lng != null ? { center: [value.lat, value.lng], zoom: 16 } : { center: [30.4, 69.3], zoom: 5 });
  const [pinTouched, setPinTouched] = useState(value.lat != null);
  const [locating, setLocating] = useState(false);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    loadLocations().then(setData).catch(() => toast(t('Could not load the list of places', 'Jagahon ki list load nahi hui', 'جگہوں کی فہرست لوڈ نہیں ہوئی'), 'bad'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const province = data?.provinces.find((p) => p.name === value.province);
  const district = province?.districts.find((d) => d.name === value.district);
  const set = (patch: Partial<AddressDraft>) => onChange({ ...latest.current, ...patch });

  // Move the map (and the pin, until the person places it) to whatever they've picked so far.
  const lookup = async (parts: Partial<AddressDraft>, zoom: number) => {
    const q = new URLSearchParams(Object.entries(parts).filter(([, v]) => typeof v === 'string' && v.trim()) as [string, string][]);
    try {
      const r = await api<{ lat: number; lng: number; precise: boolean } | null>(`/geocode?${q}`);
      if (!r) return;
      setView({ center: [r.lat, r.lng], zoom });
      if (!pinTouched) set({ lat: r.lat, lng: r.lng });
    } catch { /* map just stays where it is */ }
  };

  useEffect(() => {
    if (value.city) void lookup({ province: value.province, district: value.district, city: value.city }, 13);
  }, [value.city]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!value.city || value.locality.trim().length < 3) return;
    const id = setTimeout(() => void lookup({ province: value.province, district: value.district, city: value.city, locality: value.locality }, 15), 900);
    return () => clearTimeout(id);
  }, [value.locality]); // eslint-disable-line react-hooks/exhaustive-deps

  const pin = (lat: number, lng: number) => {
    setPinTouched(true);
    set({ lat, lng });
  };

  const useGps = () => {
    if (!navigator.geolocation) return toast(t('Location is not available on this device', 'Is device par location nahi', 'اس ڈیوائس پر لوکیشن دستیاب نہیں'), 'bad');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        pin(p.coords.latitude, p.coords.longitude);
        setView({ center: [p.coords.latitude, p.coords.longitude], zoom: 17 });
      },
      () => {
        setLocating(false);
        toast(t('Please allow location access, or drag the pin', 'Location ki ijazat dein ya pin khud lagayein', 'لوکیشن کی اجازت دیں یا پن خود لگائیں'), 'bad');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const markerHandlers = useMemo(() => ({
    dragend: (e: L.LeafletEvent) => {
      const ll = (e.target as L.Marker).getLatLng();
      pin(ll.lat, ll.lng);
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <div>
        <label className="text-xs font-bold text-ink-2">{t('Province / territory', 'Soobah', 'صوبہ')}</label>
        <select value={value.province} onChange={(e) => set({ province: e.target.value, district: '', city: '' })} className={inputCls} disabled={!data}>
          <option value="">{data ? t('Choose…', 'Chunein…', 'چنیں…') : t('Loading…', 'Load ho raha hai…', 'لوڈ ہو رہا ہے…')}</option>
          {data?.provinces.map((p) => <option key={p.name}>{p.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs font-bold text-ink-2">{t('District', 'Zila', 'ضلع')}</label>
          <select value={value.district} onChange={(e) => set({ district: e.target.value, city: '' })} className={inputCls} disabled={!province}>
            <option value="">{t('Choose…', 'Chunein…', 'چنیں…')}</option>
            {province?.districts.map((d) => <option key={d.name}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-bold text-ink-2">{t('City / tehsil', 'Shehar / tehsil', 'شہر / تحصیل')}</label>
          <select value={value.city} onChange={(e) => set({ city: e.target.value })} className={inputCls} disabled={!district}>
            <option value="">{t('Choose…', 'Chunein…', 'چنیں…')}</option>
            {district?.cities.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="text-xs font-bold text-ink-2">{t('Area / mohalla / sector', 'Ilaqa / mohalla / sector', 'علاقہ / محلہ / سیکٹر')} *</label>
        <input value={value.locality} onChange={(e) => set({ locality: e.target.value })} maxLength={120} disabled={!value.city} dir="auto"
          placeholder={t('e.g. G-11/2, Gulberg III, Model Colony', 'Maslan G-11/2, Gulberg III, Model Colony', 'مثلاً G-11/2، گلبرگ III، ماڈل کالونی')} className={inputCls} />
      </div>
      <div>
        <label className="text-xs font-bold text-ink-2">{t('House / street', 'Ghar / gali', 'گھر / گلی')}</label>
        <input value={value.addressLine} onChange={(e) => set({ addressLine: e.target.value })} maxLength={200} disabled={!value.city} dir="auto"
          placeholder={t('House 12, Street 7', 'Ghar 12, Gali 7', 'مکان 12، گلی 7')} className={inputCls} />
      </div>
      <div>
        <label className="text-xs font-bold text-ink-2">{t('Nearest landmark', 'Qareebi nishani', 'قریبی نشانی')}</label>
        <input value={value.landmark} onChange={(e) => set({ landmark: e.target.value })} maxLength={120} disabled={!value.city} dir="auto"
          placeholder={t('Near Jamia Masjid / opposite the school', 'Jamia Masjid ke paas / school ke saamne', 'جامع مسجد کے پاس / اسکول کے سامنے')} className={inputCls} />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-xs font-bold text-ink-2"><MapPin className="h-3.5 w-3.5" />{t('Pin your exact gate', 'Apna gate pin karein', 'اپنا گیٹ پن کریں')} *</span>
          <button type="button" onClick={useGps} disabled={locating}
            className="inline-flex items-center gap-1 rounded-full bg-paper px-3 py-1.5 text-xs font-bold text-ink-2 disabled:opacity-50">
            <LocateFixed className={`h-3.5 w-3.5 ${locating ? 'animate-spin' : ''}`} /> {t('Use GPS', 'GPS lagayein', 'جی پی ایس')}
          </button>
        </div>
        <div className="mt-1 h-56 overflow-hidden rounded-2xl border border-line" dir="ltr">
          <MapContainer center={view.center} zoom={view.zoom} scrollWheelZoom={false} attributionControl={false} style={{ height: '100%' }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Recenter center={view.center} zoom={view.zoom} />
            <TapToPin onPick={pin} />
            {value.lat != null && value.lng != null && <Marker position={[value.lat, value.lng]} draggable icon={PIN} eventHandlers={markerHandlers} />}
          </MapContainer>
        </div>
        <p className="mt-1 text-[11px] text-muted">
          {pinTouched
            ? t('Pin set. Drag it or tap the map to adjust.', 'Pin lag gaya. Theek karne ke liye kheenchein ya map par tap karein.', 'پن لگ گیا۔ درست کرنے کے لیے کھینچیں یا نقشے پر ٹیپ کریں۔')
            : t('Tap the map or drag the pin to your exact door.', 'Map par tap karein ya pin ko apne darwaze tak kheenchein.', 'نقشے پر ٹیپ کریں یا پن کو اپنے دروازے تک کھینچیں۔')}
          {privacyNote && ' ' + t('Your house and pin are shown only to the handyman you hire.', 'Ghar aur pin sirf hire kiye gaye kaarigar ko dikhte hain.', 'گھر اور پن صرف ہائر کیے گئے کاریگر کو دکھتے ہیں۔')}
        </p>
      </div>
    </div>
  );
}
