import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bad } from '../errors.ts';

/**
 * Pakistan's administrative places: province/territory → district → city or
 * tehsil. The list is bundled (data/pk-locations.json) so address entry works
 * the same everywhere and keeps the data consistent for matching handymen to jobs.
 */

export interface LocationTree {
  source: string;
  asOf: string;
  provinces: { name: string; districts: { name: string; cities: string[] }[] }[];
}

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'pk-locations.json');
let tree: LocationTree | null = null;

export function locations(): LocationTree {
  if (!tree) {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as LocationTree;
    const sortName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
    tree = {
      source: raw.source,
      asOf: raw.asOf,
      provinces: raw.provinces.map((p) => ({
        name: p.name,
        districts: [...p.districts].sort(sortName).map((d) => ({ name: d.name, cities: [...new Set(d.cities)].sort((a, b) => a.localeCompare(b)) })),
      })),
    };
  }
  return tree;
}

/** Rejects places that are not in the list, so every address is province → district → city consistent. */
export function assertPlace(province: string, district: string, city: string) {
  const p = locations().provinces.find((x) => x.name === province);
  if (!p) throw bad('Please choose a province');
  const d = p.districts.find((x) => x.name === district);
  if (!d) throw bad('Please choose a district in ' + province);
  if (!d.cities.includes(city)) throw bad('Please choose a city or tehsil in ' + district);
}

/** Pakistan's bounding box (with a margin): pins outside it are mistakes. */
export const inPakistan = (lat: number, lng: number) => lat >= 23.5 && lat <= 37.2 && lng >= 60.8 && lng <= 77.9;
