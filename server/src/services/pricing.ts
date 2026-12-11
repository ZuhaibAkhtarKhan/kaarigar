import { all } from '../db.ts';
import { categoryByKey, taskByKey } from '../catalog.ts';

export interface FairPrice {
  min: number;
  max: number;
  suggested: number;
  /** How many completed jobs on the platform back this range (0 = catalog estimate only). */
  basedOnJobs: number;
  source: 'history' | 'blended' | 'catalog';
}

const round50 = (n: number) => Math.max(100, Math.round(n / 50) * 50);

function quantile(sorted: number[], q: number) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Fair price for a job: the catalog estimate, pulled toward what customers in
 * this city actually paid for the same task once enough jobs are completed.
 */
export function fairPrice(category: string, taskKey?: string | null): FairPrice {
  const t = taskByKey(taskKey);
  let base: { min: number; max: number };
  if (t) base = { min: t.task.min, max: t.task.max };
  else {
    const c = categoryByKey(category);
    const tasks = c?.tasks ?? [];
    base = tasks.length
      ? { min: Math.min(...tasks.map((x) => x.min)), max: Math.round(tasks.reduce((s, x) => s + x.max, 0) / tasks.length) }
      : { min: 500, max: 3000 };
  }

  const rows = t
    ? all<{ p: number }>(`SELECT agreed_price AS p FROM jobs WHERE status='completed' AND task_key=? AND agreed_price > 0 ORDER BY completed_at DESC LIMIT 200`, [t.task.key])
    : all<{ p: number }>(`SELECT agreed_price AS p FROM jobs WHERE status='completed' AND category=? AND agreed_price > 0 ORDER BY completed_at DESC LIMIT 200`, [category]);
  const prices = rows.map((r) => r.p).sort((a, b) => a - b);
  const n = prices.length;

  if (n < 3) {
    return { min: round50(base.min), max: round50(base.max), suggested: round50((base.min + base.max) / 2), basedOnJobs: n, source: 'catalog' };
  }
  const hist = { min: quantile(prices, 0.25), max: quantile(prices, 0.75), mid: quantile(prices, 0.5) };
  // Trust history more as it grows: full weight at 20+ completed jobs.
  const w = Math.min(1, n / 20);
  const min = round50(base.min * (1 - w) + hist.min * w);
  const max = round50(Math.max(min + 100, base.max * (1 - w) + hist.max * w));
  const suggested = round50(Math.min(max, Math.max(min, ((base.min + base.max) / 2) * (1 - w) + hist.mid * w)));
  return { min, max, suggested, basedOnJobs: n, source: w >= 1 ? 'history' : 'blended' };
}

export type PriceVerdict = 'low' | 'fair' | 'good';
export function priceVerdict(price: number, min: number | null, max: number | null): PriceVerdict {
  if (min == null || max == null) return 'fair';
  if (price < min * 0.9) return 'low';
  if (price > max) return 'good';
  return 'fair';
}
