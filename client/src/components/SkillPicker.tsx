import { Check, Plus } from 'lucide-react';
import { useApp, useT, useText3 } from '../lib/app';
import type { Catalog } from '../lib/types';

type Trade = Catalog['categories'][number];

/** Trades, and the jobs ticked inside them. A trade with none listed in tasks covers all of its jobs. */
export interface SkillSet { skills: string[]; tasks: string[] }

/** The jobs a handyman takes in one trade. */
export function tradeTasks(trade: Trade, tasks: string[]) {
  const mine = trade.tasks.filter((k) => tasks.includes(k.key));
  return mine.length ? mine : trade.tasks;
}

/**
 * Pick a trade, then the jobs inside it. A trade opens with every job ticked
 * and the handyman unticks what they don't do; unticking the last job drops
 * the trade. Only part of a trade is stored, so "all" also covers jobs added
 * to the catalog later.
 */
export function SkillPicker({ value, onChange, onCard }: { value: SkillSet; onChange: (v: SkillSet) => void; onCard?: boolean }) {
  const t = useT();
  const text3 = useText3();
  const { catalog } = useApp();
  if (!catalog) return null;

  const outside = (trade: Trade) => value.tasks.filter((k) => !trade.tasks.some((x) => x.key === k));
  const setTrade = (trade: Trade, picked: string[]) => {
    if (picked.length === 0) {
      onChange({ skills: value.skills.filter((s) => s !== trade.key), tasks: outside(trade) });
      return;
    }
    const skills = value.skills.includes(trade.key) ? value.skills : [...value.skills, trade.key];
    onChange({ skills, tasks: picked.length === trade.tasks.length ? outside(trade) : [...outside(trade), ...picked] });
  };

  return (
    <div className="space-y-2">
      {catalog.categories.map((trade) => {
        const on = value.skills.includes(trade.key);
        const mine = on ? tradeTasks(trade, value.tasks).map((k) => k.key) : [];
        const total = trade.tasks.length;
        const all = mine.length === total;
        return (
          <div key={trade.key} data-trade={trade.key}
            className={`rounded-2xl border-2 transition-colors ${on ? 'border-ink bg-card' : `border-line ${onCard ? 'bg-paper' : 'bg-card'}`}`}>
            <button type="button" aria-pressed={on} onClick={() => setTrade(trade, on ? [] : trade.tasks.map((k) => k.key))}
              className="flex w-full items-center gap-3 p-2.5 text-start">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl ${on ? 'bg-brand-soft' : onCard ? 'bg-card' : 'bg-paper'}`}>{trade.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="urdu-adjust block text-sm font-extrabold">{text3(trade.name)}</span>
                <span className={`urdu-adjust block text-xs ${on ? 'font-bold text-money' : 'text-muted'}`}>
                  {!on ? t(`${total} kinds of jobs`, `${total} qisam ke kaam`, `${total} قسم کے کام`)
                    : all ? t(`All ${total} jobs`, `Saaray ${total} kaam`, `سارے ${total} کام`)
                      : t(`${mine.length} of ${total} jobs`, `${total} mein se ${mine.length} kaam`, `${total} میں سے ${mine.length} کام`)}
                </span>
              </span>
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-ink bg-ink text-white' : 'border-line bg-card'}`}>
                {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            </button>
            {on && (
              <div className="border-t border-line px-3 pb-3 pt-2.5">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <p className="urdu-adjust text-[11px] font-bold text-muted">
                    {t("Tap a job you don't do to remove it", 'Jo kaam nahi karte, us par tap kar ke hata dein', 'جو کام نہیں کرتے، اس پر ٹیپ کر کے ہٹا دیں')}
                  </p>
                  {!all && (
                    <button type="button" onClick={() => setTrade(trade, trade.tasks.map((k) => k.key))} className="shrink-0 text-[11px] font-extrabold text-brand-dark">
                      {t('Select all', 'Sab chunein', 'سب چنیں')}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {trade.tasks.map((k) => {
                    const sel = mine.includes(k.key);
                    return (
                      <button type="button" key={k.key} data-task={k.key} aria-pressed={sel}
                        onClick={() => setTrade(trade, sel ? mine.filter((x) => x !== k.key) : [...mine, k.key])}
                        className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-start text-xs font-bold transition-colors ${sel ? 'border-money bg-money-soft text-money' : 'border-line bg-card text-muted'}`}>
                        {sel ? <Check className="h-3 w-3 shrink-0" strokeWidth={3} /> : <Plus className="h-3 w-3 shrink-0" />}
                        {text3(k.name)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
