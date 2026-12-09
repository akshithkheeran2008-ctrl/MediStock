import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useSupply } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { inr, formatDate } from '../services/index.js';
import { StatGrid, RiskBadge, Th, EmptyPanel } from '../components/ui.jsx';

function ProcurementStats({ stats }) {
  return (
    <StatGrid
      items={[
        ['Orders Recommended', stats.count, 'text-cyan-300', 'Medicine × facility pairs'],
        ['Total Units to Order', stats.totalUnits, 'text-white', 'Across all recommendations'],
        ['Total Estimated Cost', inr(stats.totalCost), 'text-purple-300', 'At current unit costs'],
        ['Orders Arriving Late', stats.late, 'text-rose-400', 'Arrival after stockout date']
      ]}
    />
  );
}

function ProcurementTable({ procurement }) {
  return procurement.length === 0 ? (
    <EmptyPanel>
      No orders are needed — every facility holds enough stock for its lead time plus buffer.
    </EmptyPanel>
  ) : (
    <div className="hidden overflow-x-auto md:block">
      <table
        className="w-full text-left font-mono text-xs"
        aria-label="Procurement recommendations"
      >
        <thead>
          <tr className="border-b border-cyan-400/10 text-slate-400">
            <Th>Medicine</Th>
            <Th>Facility</Th>
            <Th right>Order Qty</Th>
            <Th right>Unit Cost</Th>
            <Th right>Total Cost</Th>
            <Th right>Lead Time</Th>
            <Th>Stockout Date</Th>
            <Th>Arrival Date</Th>
            <Th>Timing</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-cyan-400/5">
          {procurement.map((p) => (
            <tr key={`${p.facilityId}-${p.medicineId}`} className="align-top hover:bg-white/5">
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
  );
}

function ProcurementMobileCards({ procurement }) {
  return (
    <div className="space-y-3 md:hidden">
      {procurement.map((p) => (
        <article
          key={`${p.facilityId}-${p.medicineId}`}
          className={`panel space-y-2 p-4 ${p.arrivesAfterStockout ? 'border-rose-400/40' : ''}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-white">{p.medicineName}</h3>
              <p className="truncate font-mono text-[11px] text-slate-400">{p.facilityName}</p>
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
            {[
              ['Lead Time', `${p.leadTimeDays} days`, 'text-white'],
              ['Stockout', formatDate(p.stockoutDate), 'text-white'],
              [
                'Arrival',
                formatDate(p.arrivalDate),
                p.arrivesAfterStockout ? 'text-rose-300' : 'text-white'
              ]
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-lg bg-white/[0.03] p-2">
                <div className="label">{label}</div>
                <div className={`mt-0.5 text-sm font-bold ${tone}`}>{value}</div>
              </div>
            ))}
          </div>
          <p className="text-sm leading-relaxed text-slate-400">{p.reason}</p>
        </article>
      ))}
    </div>
  );
}

function RecommendationsPanel({ procurement, stats }) {
  return (
    <div className="panel p-5">
      <div className="mb-3 flex items-center justify-between border-b border-cyan-400/10 pb-3">
        <h2 className="text-lg font-bold text-white">Purchase Recommendations</h2>
        <span className="font-mono text-xs text-slate-400">Most urgent first</span>
      </div>
      <ProcurementTable procurement={procurement} />
      {/* Mobile cards — lead time, arrival date and the late flag up front
              (desktop keeps the table above). */}
      {procurement.length > 0 && <ProcurementMobileCards procurement={procurement} />}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-cyan-400/10 pt-4 font-mono text-xs">
        <span className="text-slate-400">
          {stats.count} recommendations · {stats.totalUnits} units · {inr(stats.totalCost)} total
        </span>
        <span className="text-slate-400">
          Risk of the first row: <RiskBadge band={procurement[0]?.band || 'LOW'} />
        </span>
      </div>
    </div>
  );
}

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

      <ProcurementStats stats={stats} />

      <RecommendationsPanel procurement={procurement} stats={stats} />
    </div>
  );
}
