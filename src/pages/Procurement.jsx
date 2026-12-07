import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useSupply } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { inr, formatDate } from '../services';

const RISK_STYLES = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 ring-rose-400/40',
  HIGH: 'bg-orange-500/20 text-orange-300 ring-orange-400/40',
  MEDIUM: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  LOW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

export default function Procurement() {
  const { procurement } = useSupply();

  const stats = useMemo(() => {
    const late = procurement.filter((p) => p.arrivesAfterStockout).length;
    return {
      count: procurement.length,
      totalCost: procurement.reduce((s, p) => s + p.totalCost, 0),
      totalUnits: procurement.reduce((s, p) => s + p.qty, 0),
      late
    };
  }, [procurement]);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="05 · Intelligent Procurement Planning"
        title="Order Before the Stockout — Not After"
        desc="Reorder quantity = (lead time + 14 days buffer) × average daily consumption − current stock. Only positive quantities become recommendations. If an order would arrive after the predicted stockout date, it is flagged — a transfer must bridge the gap."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Orders Recommended</div>
          <div className="font-display text-2xl font-bold text-cyan-300">{stats.count}</div>
          <div className="text-[10px] text-slate-400">Medicine × facility pairs</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Total Units to Order</div>
          <div className="font-display text-2xl font-bold text-white">{stats.totalUnits}</div>
          <div className="text-[10px] text-slate-400">Across all recommendations</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Total Estimated Cost</div>
          <div className="font-display text-2xl font-bold text-purple-300">
            {inr(stats.totalCost)}
          </div>
          <div className="text-[10px] text-slate-400">At current unit costs</div>
        </div>
        <div className="panel panel-corners card-hover p-4 space-y-1">
          <div className="label">Orders Arriving Late</div>
          <div className="font-display text-2xl font-bold text-rose-400">{stats.late}</div>
          <div className="text-[10px] text-slate-400">Arrival after stockout date</div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="mb-3 flex items-center justify-between border-b border-cyan-400/10 pb-3">
          <h2 className="text-lg font-bold text-white">Purchase Recommendations</h2>
          <span className="font-mono text-xs text-slate-400">Most urgent first</span>
        </div>
        {procurement.length === 0 ? (
          <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
            No orders are needed — every facility holds enough stock for its lead time plus buffer.
          </div>
        ) : (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-cyan-400/10 text-slate-400">
                  <th className="pb-2 font-normal">Medicine</th>
                  <th className="pb-2 font-normal">Facility</th>
                  <th className="pb-2 text-right font-normal">Order Qty</th>
                  <th className="pb-2 text-right font-normal">Unit Cost</th>
                  <th className="pb-2 text-right font-normal">Total Cost</th>
                  <th className="pb-2 text-right font-normal">Lead Time</th>
                  <th className="pb-2 font-normal">Stockout Date</th>
                  <th className="pb-2 font-normal">Arrival Date</th>
                  <th className="pb-2 font-normal">Timing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-400/5">
                {procurement.map((p) => (
                  <tr
                    key={`${p.facilityId}-${p.medicineId}`}
                    className="align-top hover:bg-white/5"
                  >
                    <td className="py-3 text-slate-100">{p.medicineName}</td>
                    <td className="py-3 text-slate-400">{p.facilityName}</td>
                    <td className="py-3 text-right font-bold text-white">{p.qty}</td>
                    <td className="py-3 text-right text-slate-300">₹{p.unitCost}</td>
                    <td className="py-3 text-right font-bold text-white">{inr(p.totalCost)}</td>
                    <td className="py-3 text-right text-slate-300">{p.leadTimeDays}d</td>
                    <td className="py-3 text-slate-400">{formatDate(p.stockoutDate)}</td>
                    <td className="py-3 text-slate-400">{formatDate(p.arrivalDate)}</td>
                    <td className="max-w-xs py-3">
                      {p.arrivesAfterStockout ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 ring-1 ring-rose-400/40">
                          <AlertTriangle className="h-3 w-3" /> ARRIVES LATE
                        </span>
                      ) : (
                        <span className="inline-flex rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                          ON TIME
                        </span>
                      )}
                      <span className="mt-1 block font-sans text-[11px] leading-snug text-slate-400">
                        {p.reason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {/* Mobile cards — lead time, arrival date and the late flag up front
            (desktop keeps the table above). */}
        {procurement.length > 0 && (
          <div className="space-y-3 md:hidden">
            {procurement.map((p) => (
              <article
                key={`${p.facilityId}-${p.medicineId}`}
                className={`panel space-y-2 p-4 ${
                  p.arrivesAfterStockout ? 'border-rose-400/40' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-white">{p.medicineName}</h3>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {p.facilityName}
                    </p>
                  </div>
                  {p.arrivesAfterStockout ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 ring-1 ring-rose-400/40">
                      <AlertTriangle className="h-3.5 w-3.5" /> ARRIVES LATE
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 rounded bg-emerald-400/15 px-2 py-1 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                      ON TIME
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-bold text-white">Order {p.qty}</span>
                  <span className="font-mono text-xs text-slate-400">
                    units · {inr(p.totalCost)} total
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="rounded-lg bg-white/[0.03] p-2">
                    <div className="label">Lead Time</div>
                    <div className="mt-0.5 text-sm font-bold text-white">{p.leadTimeDays} days</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-2">
                    <div className="label">Stockout</div>
                    <div className="mt-0.5 text-sm font-bold text-white">
                      {formatDate(p.stockoutDate)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-2">
                    <div className="label">Arrival</div>
                    <div
                      className={`mt-0.5 text-sm font-bold ${
                        p.arrivesAfterStockout ? 'text-rose-300' : 'text-white'
                      }`}
                    >
                      {formatDate(p.arrivalDate)}
                    </div>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-slate-400">{p.reason}</p>
              </article>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-cyan-400/10 pt-4 font-mono text-xs">
          <span className="text-slate-400">
            {stats.count} recommendations · {stats.totalUnits} units · {inr(stats.totalCost)} total
          </span>
          <span className="text-slate-400">
            Risk of the first row:{' '}
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[procurement[0]?.band || 'LOW']}`}
            >
              {procurement[0]?.band || 'LOW'}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
