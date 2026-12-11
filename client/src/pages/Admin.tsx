import { useEffect, useState } from 'react';
import { Check, CircleAlert, CircleCheck, CircleHelp, Sparkles, TriangleAlert, X } from 'lucide-react';
import { apiImage, post } from '../lib/api';
import { onLive, useApp, useResource } from '../lib/app';
import type { AdminVerification } from '../lib/types';
import { timeAgo } from '../lib/util';
import { Button, Card, Empty, Sheet, Spinner } from '../components/ui';

/**
 * Reviewers approve or reject handyman CNICs. The automatic checks (Gemini or
 * on-server OCR) only advise; a person makes every decision, and a rejection
 * always carries a reason. (Reviewer screens are in English only.)
 */

function SecureImg({ src, alt }: { src: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    apiImage(src).then((x) => setUrl((u = x))).catch(() => setUrl(null));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [src]);
  if (!url) return <div className="grid h-40 place-items-center rounded-xl bg-paper text-xs text-muted">Loading…</div>;
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className="h-40 w-full rounded-xl border border-line object-contain bg-paper" /></a>;
}

/** Where what the card says differs from what was typed. */
function Mismatches({ o, v }: { o: AdminVerification['checks']['ocr']; v: AdminVerification }) {
  const rows: [string, string | null | undefined][] = [];
  if (o.cnicMatch === false) rows.push(['Number', o.cnicFound]);
  if (o.nameMatch === false && o.engine === 'gemini') rows.push(['Name', o.nameFound]);
  if (o.fatherMatch === false) rows.push(['Father / husband', o.fatherFound]);
  if (o.dobMatch === false && o.engine === 'gemini') rows.push(['Date of birth', o.dobFound]);
  if (!rows.length) return null;
  return (
    <div className="rounded-xl bg-danger/5 p-2.5 text-xs">
      <p className="font-bold text-danger">Card reads differently from what {v.fullName.split(' ')[0]} typed:</p>
      {rows.map(([k, val]) => <p key={k} className="mt-1"><span className="text-muted">{k}:</span> <b className="num">{val || 'not readable'}</b></p>)}
    </div>
  );
}

const Check3 = ({ ok, label }: { ok: boolean | undefined; label: string }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold ${ok === undefined ? 'bg-paper text-muted' : ok ? 'bg-money-soft text-money' : 'bg-danger/10 text-danger'}`}>
    {ok === undefined ? <CircleHelp className="h-3.5 w-3.5" /> : ok ? <CircleCheck className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}{label}
  </span>
);

export default function Admin() {
  const { toast } = useApp();
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const { data, loading, reload } = useResource<AdminVerification[]>(`/admin/verifications?status=${tab}`, { pollMs: 30000 });
  const [rejecting, setRejecting] = useState<AdminVerification | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => onLive((e) => { if (e.type === 'verifications:changed') void reload(); }), [reload]);

  const decide = async (v: AdminVerification, approve: boolean, why = '') => {
    setBusy(v.id);
    try {
      await post(`/admin/verifications/${v.id}/decide`, { approve, reason: why });
      toast(approve ? `${v.fullName} approved` : `${v.fullName} rejected`, approve ? 'good' : 'info');
      setRejecting(null);
      setReason('');
      void reload();
    } catch (e) {
      toast((e as Error).message, 'bad');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="px-4 pb-10" dir="ltr">
      <h1 className="pb-4 pt-[calc(var(--sat)_+_1rem)] text-xl font-extrabold">CNIC reviews</h1>
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-card p-1">
        {(['pending', 'approved', 'rejected'] as const).map((s) => (
          <button key={s} onClick={() => setTab(s)} className={`rounded-xl py-2 text-sm font-bold capitalize ${tab === s ? 'bg-ink text-white' : 'text-ink-2'}`}>{s}</button>
        ))}
      </div>
      {loading && !data ? <Spinner /> : !data?.length ? (
        <Empty icon={<CircleCheck className="h-8 w-8" />} title={tab === 'pending' ? 'Nothing waiting for review' : `No ${tab} verifications`} />
      ) : (
        <div className="space-y-4">
          {data.map((v) => {
            const c = v.checks;
            return (
              <Card key={v.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-extrabold">{v.fullName}</p>
                    <p className="text-xs text-muted">s/o {v.fatherName} · born {v.dob} ({c.age})</p>
                    <p className="num mt-1 font-bold tracking-wide">{v.cnic}</p>
                    <p className="text-xs text-muted">Account: {v.accountName} · <span className="num">{v.phone}</span>{v.city ? ` · ${v.city}` : ''}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(v.createdAt, (en) => en)}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Check3 ok={c.adult} label="18+" />
                  <Check3 ok={!c.duplicate} label="Unique CNIC" />
                  {c.ocr.status === 'pending' && <span className="rounded-full bg-paper px-2 py-1 text-[11px] font-bold text-muted">Reading card…</span>}
                  {c.ocr.status === 'failed' && <span className="rounded-full bg-paper px-2 py-1 text-[11px] font-bold text-muted">Card could not be read automatically</span>}
                  {c.ocr.status === 'done' && (
                    <>
                      <Check3 ok={c.ocr.cnicMatch} label="Number on card" />
                      <Check3 ok={c.ocr.nameMatch} label="Name on card" />
                      {c.ocr.engine === 'gemini' && <Check3 ok={c.ocr.fatherMatch} label="Father name" />}
                      <Check3 ok={c.ocr.dobMatch} label="DOB on card" />
                      {c.ocr.engine === 'gemini' && (
                        <>
                          <Check3 ok={c.ocr.notExpired} label={c.ocr.expiry === 'lifetime' ? 'Valid for life' : c.ocr.expiry ? `Valid till ${c.ocr.expiry}` : 'Expiry not read'} />
                          <Check3 ok={c.ocr.isCard} label="Looks like a real CNIC" />
                          <Check3 ok={c.ocr.selfieWithCard} label="Selfie with card" />
                          <Check3 ok={c.ocr.faceMatch === 'unclear' ? undefined : c.ocr.faceMatch === 'same'}
                            label={c.ocr.faceMatch === 'unclear' ? 'Face: can’t tell' : c.ocr.faceMatch === 'same' ? 'Face matches card' : 'Face differs from card'} />
                        </>
                      )}
                    </>
                  )}
                </div>
                {c.ocr.status === 'done' && <Mismatches o={c.ocr} v={v} />}
                {c.ocr.status === 'done' && !!c.ocr.concerns?.length && (
                  <div className="rounded-xl bg-brand-soft p-2.5 text-xs text-ink-2">
                    {c.ocr.concerns.map((x) => <p key={x} className="flex gap-1.5"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-dark" />{x}</p>)}
                  </div>
                )}
                {c.ocr.status === 'done' && (
                  <p className="flex items-center gap-1 text-[11px] text-muted">
                    <Sparkles className="h-3 w-3" />
                    {c.ocr.engine === 'gemini' ? `Read by Google Gemini${c.ocr.model ? ` (${c.ocr.model})` : ''}` : `Read by on-server OCR${c.ocr.aiError ? ' (Gemini was unavailable)' : ''}`} · advice only, you decide
                  </p>
                )}
                {c.cnicRegion && <p className="text-xs text-muted">CNIC issued in: {c.cnicRegion}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <SecureImg src={v.images.front} alt="CNIC front" />
                  <SecureImg src={v.images.back} alt="CNIC back" />
                </div>
                <SecureImg src={v.images.selfie} alt="Selfie with card" />
                {v.status === 'pending' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="ghost" disabled={busy === v.id} onClick={() => { setRejecting(v); setReason(''); }}><X className="h-4 w-4" />Reject…</Button>
                    <Button loading={busy === v.id} onClick={() => decide(v, true)}><Check className="h-4 w-4" />Approve</Button>
                  </div>
                ) : (
                  <p className="text-xs text-muted">{v.status === 'approved' ? 'Approved' : `Rejected: ${v.reason}`}{v.reviewedAt ? ` · ${new Date(v.reviewedAt).toLocaleString()}` : ''}</p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Sheet open={Boolean(rejecting)} onClose={() => setRejecting(null)} title={`Reject ${rejecting?.fullName ?? ''}?`}>
        <p className="text-sm text-muted">The handyman sees this reason and can submit again.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {['Card photo is blurry or cut off', 'Name does not match the card', 'Selfie does not show your face and card clearly', 'CNIC number does not match the card'].map((r) => (
            <button key={r} onClick={() => setReason(r)} className="rounded-full bg-paper px-3 py-1.5 text-xs font-bold text-ink-2">{r}</button>
          ))}
        </div>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} placeholder="Reason"
          className="mt-3 w-full resize-none rounded-2xl border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-ink" />
        <Button variant="danger" className="mt-3 w-full" disabled={reason.trim().length < 5} loading={busy === rejecting?.id}
          onClick={() => rejecting && decide(rejecting, false, reason)}>Reject with this reason</Button>
      </Sheet>
    </div>
  );
}
