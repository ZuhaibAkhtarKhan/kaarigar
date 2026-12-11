/**
 * Finds map coordinates for a place name so the address map opens in the right
 * spot ("G-11, Islamabad"). Uses OpenStreetMap's Nominatim service from the
 * server, with a cache and at most one request per second as its usage policy
 * asks. The person then drags the pin to their exact door, so this only needs
 * to be roughly right.
 */

const UA = 'Kaarigar/1.0 (hackathon project; home-services marketplace)';
const cache = new Map<string, { lat: number; lng: number } | null>();
let last = 0;

// Fallback centres if the lookup service is unreachable.
const PROVINCE_CENTRES: Record<string, { lat: number; lng: number }> = {
  Punjab: { lat: 31.17, lng: 72.71 },
  Sindh: { lat: 25.89, lng: 68.52 },
  'Khyber Pakhtunkhwa': { lat: 34.95, lng: 72.33 },
  Balochistan: { lat: 28.49, lng: 65.1 },
  'Islamabad Capital Territory': { lat: 33.69, lng: 73.05 },
  'Gilgit-Baltistan': { lat: 35.8, lng: 74.98 },
  'Azad Jammu and Kashmir': { lat: 33.93, lng: 73.78 },
};

async function nominatim(q: string) {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=pk&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`geocode ${res.status}`);
  const rows = (await res.json()) as { lat: string; lon: string }[];
  return rows[0] ? { lat: Number(rows[0].lat), lng: Number(rows[0].lon) } : null;
}

/** Tries the most specific query first and widens until something is found. */
export async function geocode(parts: { province: string; district?: string; city?: string; locality?: string }) {
  // City names in the official lists can be administrative ("Islamabad Urban", "Lahore Cantt"),
  // so the locality is also tried against the district, which is usually the city people know.
  const tries = [
    [parts.locality, parts.city],
    [parts.locality, parts.district],
    [parts.city, parts.district],
    [parts.district, parts.province],
  ]
    .filter((t) => t.every(Boolean))
    .map((t) => [...t, 'Pakistan'].join(', '));
  for (const q of [...new Set(tries)]) {
    const key = q.toLowerCase();
    if (!cache.has(key)) {
      try {
        cache.set(key, await nominatim(q));
      } catch {
        continue; // network trouble: don't cache, fall through
      }
    }
    const hit = cache.get(key);
    if (hit) return { ...hit, precise: Boolean(parts.locality) && q.startsWith(`${parts.locality},`) };
  }
  const centre = PROVINCE_CENTRES[parts.province];
  return centre ? { ...centre, precise: false } : null;
}
