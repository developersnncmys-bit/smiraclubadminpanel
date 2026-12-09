import { useEffect, useState } from 'react';
import { Ticket, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { inr } from '../../data/mockData.js';

/** What a coupon takes off, in a few words. */
const worth = (o) =>
  o.kind === 'Percent off'
    ? `${o.value}% off${o.maxDiscount ? ` (max ${inr(o.maxDiscount)})` : ''}`
    : o.kind === 'Flat off'
      ? `${inr(o.value)} off`
      : o.name || o.kind;

const day = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');

/**
 * Coupons Sales gives this lead.
 *
 * Only coupons set to "Only customers Sales gives it to" on Offers &
 * Promotions are listed. Once given, the customer sees it under "Offers for
 * you" on the website after logging in with this lead's mobile number, and
 * the code works for that number only.
 */
export default function LeadCoupons({ lead, canEdit, toast, onChanged }) {
  const id = lead?._id;
  const [data, setData] = useState({ given: [], available: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [pick, setPick] = useState('');

  const load = () => {
    if (!id) return;
    setLoading(true);
    api
      .get(`/leads/${id}/coupons`)
      .then((res) => setData(res.data || { given: [], available: [] }))
      .catch(() => setData({ given: [], available: [] }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setPick('');
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!id) return null;

  const give = async () => {
    if (!pick || busy) return;
    setBusy(pick);
    try {
      const res = await api.post(`/leads/${id}/coupons`, { offer: pick });
      toast(res.message || 'Coupon given');
      setPick('');
      load();
      onChanged?.();
    } catch (e) {
      toast(e.message || 'Could not give that coupon', 'danger');
    } finally {
      setBusy('');
    }
  };

  const takeBack = async (o) => {
    if (busy) return;
    setBusy(o._id);
    try {
      const res = await api.del(`/leads/${id}/coupons/${o._id}`);
      toast(res.message || 'Coupon taken back');
      load();
      onChanged?.();
    } catch (e) {
      toast(e.message || 'Could not take that coupon back', 'danger');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="border-b border-ink-900/[0.07] px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500">
        <Ticket size={13} className="text-brand-600" /> Coupons for this customer
      </p>

      {loading ? (
        <p className="mt-2 text-xs text-ink-400">Loading…</p>
      ) : (
        <>
          {data.given.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {data.given.map((o) => (
                <li key={o._id} className="flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink-900">
                      {o.couponCode} <span className="font-semibold text-emerald-700">· {worth(o)}</span>
                    </p>
                    <p className="truncate text-[11px] text-ink-500">
                      {o.status === 'Live' ? 'Showing on the website' : `${o.status} — not showing on the website`}
                      {o.endsOn ? ` · ends ${day(o.endsOn)}` : ''}
                      {o.givenByName ? ` · given by ${o.givenByName}` : ''}
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      onClick={() => takeBack(o)}
                      disabled={Boolean(busy)}
                      title="Take this coupon back"
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <X size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-xs text-ink-500">None given yet.</p>
          )}

          {canEdit &&
            (data.available.length > 0 ? (
              <div className="mt-2 flex gap-2">
                <select className="input h-9 min-w-0 flex-1 py-1 text-sm" value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">Pick a coupon…</option>
                  {data.available.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.couponCode} — {worth(o)}
                      {o.endsOn ? ` (ends ${day(o.endsOn)})` : ''}
                    </option>
                  ))}
                </select>
                <button onClick={give} disabled={!pick || Boolean(busy)} className="btn-primary btn-sm shrink-0 disabled:opacity-50">
                  Give coupon
                </button>
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] text-ink-400">
                No coupons to give. On Offers &amp; Promotions, set a live coupon to &ldquo;Only customers Sales gives it to&rdquo;.
              </p>
            ))}
        </>
      )}
    </div>
  );
}
