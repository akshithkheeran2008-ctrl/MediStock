import React, { useMemo, useState } from 'react';
import { useSupply } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { inr, formatDate } from '../services';

const WINDOWS = [7, 14, 30];

const ACTION_STYLES = {
  Redistribute: 'bg-cyan-400/15 text-cyan-300 ring-cyan-400/30',
  'Use first (FEFO)': 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  'No action': 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

export default function Expiry() {
  const { expiry } = useSupply();
  const [windowDays, setWindowDays] = useState(30);

  const stats = useMemo(() => {
    const le = (d) => expiry.filter((e) => e.expiryDays <= d);
    return {
      d7: le(7).length,
      d14: le(14).length,
      d30: expiry.length,
      wastage: Math.round(expiry.reduce((s, e) => s + e.wastageValue, 0))
    };
  }, [expiry]);

  const filtered = expiry.filter((e) => e.expiryDays <= windowDays);
  const windowWastage = Math.round(filtered.reduce((s, e) => s + e.wastageValue, 0));

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="03 · Medicine Expiry Intelligence"
        title="Stop Medicines Expiring Unused"
        desc="Every batch expiring within 30 days, with the quantity projected to expire before it can be consumed and the money that wastage represents. At-risk quantity = batch quantity − (daily consumption × days until expiry)."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Batches Expiring ≤7 Days</div>
          <div className="font-display text-2xl font-bold text-rose-400">{stats.d7}</div>
          <div className="text-[10px] text-slate-400">Act this week</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Batches Expiring ≤14 Days</div>
          <div className="font-display text-2xl font-bold text-orange-300">{stats.d14}</div>
          <div className="text-[10px] text-slate-400">Within two weeks</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Batches Expiring ≤30 Days</div>
          <div className="font-display text-2xl font-bold text-amber-300">{stats.d30}</div>
          <div className="text-[10px] text-slate-400">Full watch window</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Total Wastage Value</div>
          <div className="font-display text-2xl font-bold text-amber-300">{inr(stats.wastage)}</div>
          <div className="text-[10px] text-slate-400">Stock projected to expire unused</div>
        </div>
      </div>

      <div className="panel flex flex-wrap items-center justify-between gap-4 p-4 font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-400">Expiry window:</span>
          {WINDOWS.map((w) => (
            <button
              key={w}
              onClick={() => setWindowDays(w)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 transition ${
                windowDays === w
                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                  : 'border-cyan-400/10 text-slate-400 hover:bg-white/5'
              }`}
            >
              {w} days
            </button>
          ))}
        </div>
        <span className="text-slate-400">
          {filtered.length} batches ·{' '}
          <span className="font-bold text-amber-300">{inr(windowWastage)}</span> at risk in this
          window
        </span>
      </div>

      <div className="panel p-5">
        <div className="mb-3 border-b border-cyan-400/10 pb-3">
          <h2 className="text-lg font-bold text-white">
            Batches Expiring Within {windowDays} Days
          </h2>
        </div>
        {filtered.length === 0 ? (
          <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
            No batches expire within {windowDays} days.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-cyan-400/10 text-slate-400">
                  <th className="pb-2 font-normal">Batch</th>
                  <th className="pb-2 font-normal">Medicine</th>
                  <th className="pb-2 font-normal">Facility</th>
                  <th className="pb-2 text-right font-normal">Qty</th>
                  <th className="pb-2 font-normal">Expires</th>
                  <th className="pb-2 text-right font-normal">Days Left</th>
                  <th className="pb-2 text-right font-normal">At Risk</th>
                  <th className="pb-2 text-right font-normal">Wastage</th>
                  <th className="pb-2 font-normal">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-400/5">
                {filtered.map((e) => (
                  <tr key={e.batchId} className="align-top hover:bg-white/5">
                    <td className="py-3 font-bold text-slate-200">{e.batchId}</td>
                    <td className="py-3 text-slate-100">{e.medicineName}</td>
                    <td className="py-3 text-slate-400">{e.facilityName}</td>
                    <td className="py-3 text-right text-slate-300">{e.qty}</td>
                    <td className="py-3 text-slate-400">{formatDate(e.expiryDate)}</td>
                    <td
                      className={`py-3 text-right font-bold ${e.expiryDays <= 7 ? 'text-rose-300' : e.expiryDays <= 14 ? 'text-orange-300' : 'text-amber-300'}`}
                    >
                      {e.expiryDays}d
                    </td>
                    <td className="py-3 text-right font-bold text-white">{e.atRiskQty}</td>
                    <td className="py-3 text-right text-amber-300">{inr(e.wastageValue)}</td>
                    <td className="max-w-xs py-3">
                      <span
                        className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${ACTION_STYLES[e.action] || ACTION_STYLES['No action']}`}
                      >
                        {e.action.toUpperCase()}
                      </span>
                      <span className="mt-1 block font-sans text-[11px] leading-snug text-slate-400">
                        {e.reason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
