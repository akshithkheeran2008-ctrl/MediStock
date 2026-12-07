import React, { useMemo } from 'react';
import { AlertTriangle, Hourglass, ArrowLeftRight, ShoppingCart, ChevronRight } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import { formatDate, SIM_DATE_LABEL } from '../services';

/**
 * Mobile home — "Today's actions" (visible below md only).
 * A field worker's day, ordered by urgency: critical stockouts, batches
 * expiring soon, pending transfers, late-arriving orders. Every item shows
 * its recommended action and goes to the right screen in one tap. All
 * numbers come from the engine; nothing here is new state.
 */
const KIND_META = {
  stockout: { icon: AlertTriangle, chip: 'text-rose-300 bg-rose-500/15' },
  expiry: { icon: Hourglass, chip: 'text-amber-300 bg-amber-500/15' },
  transfer: { icon: ArrowLeftRight, chip: 'text-cyan-300 bg-cyan-400/15' },
  order: { icon: ShoppingCart, chip: 'text-purple-300 bg-purple-500/15' }
};

export default function TodaysActions() {
  const { stockouts, expiry, proposals, procurement, decisions } = useSupply();
  const { setPage } = useUi();

  const items = useMemo(() => {
    const decisionByPair = new Map();
    for (const d of decisions) {
      if (d.kind === 'stockout') decisionByPair.set(d.id, d);
    }
    const list = [];

    for (const r of stockouts.filter((x) => x.band === 'CRITICAL')) {
      const decision = decisionByPair.get(`DEC-STK-${r.facilityId}-${r.medicineId}`);
      list.push({
        key: `stk-${r.facilityId}-${r.medicineId}`,
        kind: 'stockout',
        days: r.days,
        title: `${r.medicineName} runs out at ${r.facilityName}`,
        sub: `${r.days.toFixed(1)} days left — ${r.stock} units at ${r.avgDaily.toFixed(2)}/day`,
        action: decision ? decision.action : 'Review the transfer options.',
        page: 'stockouts'
      });
    }
    for (const e of expiry.filter((x) => x.atRiskQty > 0)) {
      list.push({
        key: `exp-${e.batchId}`,
        kind: 'expiry',
        days: e.expiryDays,
        title: `Batch ${e.batchId} — ${e.medicineName} at ${e.facilityName}`,
        sub: `${e.atRiskQty} units may expire unused in ${e.expiryDays} days`,
        action:
          e.action === 'Redistribute'
            ? 'Redistribute this batch to the shortage facility.'
            : 'Dispense this batch first (FEFO) and hold new receipts behind it.',
        page: 'expiry'
      });
    }
    for (const p of proposals.filter((x) => x.status === 'PENDING')) {
      list.push({
        key: `trf-${p.id}`,
        kind: 'transfer',
        days: p.daysToStockout,
        title: `Transfer ${p.id}: ${p.qty} units of ${p.medicineName}`,
        sub: `${p.fromFacilityName} → ${p.toFacilityName} · ${p.distanceKm} km · stockout in ${p.daysToStockout.toFixed(1)} days`,
        action: `Approve transfer ${p.id} in the Redistribution queue.`,
        page: 'redistribution'
      });
    }
    for (const p of procurement.filter((x) => x.arrivesAfterStockout)) {
      list.push({
        key: `ord-${p.facilityId}-${p.medicineId}`,
        kind: 'order',
        days: p.daysToStockout,
        title: `Late order: ${p.medicineName} at ${p.facilityName}`,
        sub: `Arrives ${formatDate(p.arrivalDate)}, after the stockout on ${formatDate(p.stockoutDate)}`,
        action: 'Approve a transfer to bridge the gap, and place the order today.',
        page: 'procurement'
      });
    }

    list.sort((a, b) => a.days - b.days);
    return list.slice(0, 6);
  }, [stockouts, expiry, proposals, procurement, decisions]);

  return (
    <section aria-label="Today's actions" className="panel panel-corners space-y-3 p-4 md:hidden">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="label text-cyan-300">Field Worker&apos;s Day</span>
          <h2 className="text-lg font-bold text-white">Today&apos;s Actions</h2>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            Data as of {SIM_DATE_LABEL} · Simulated — most urgent first
          </p>
        </div>
        <span className="rounded-full bg-rose-500 px-2 py-1 font-mono text-[10px] font-bold text-white">
          {items.length} TO DO
        </span>
      </div>

      {items.length === 0 ? (
        <p className="py-3 text-center text-sm text-emerald-300">
          Nothing urgent today — all facilities are within safe stock limits.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const Meta = KIND_META[item.kind];
            const Icon = Meta.icon;
            return (
              <li key={item.key}>
                <button
                  onClick={() => setPage(item.page)}
                  className="flex min-h-[64px] w-full cursor-pointer items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-left transition hover:bg-cyan-400/5"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-cyan-400/15 bg-[#05081a]">
                    <Icon className="h-5 w-5 text-cyan-300" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="block truncate text-sm font-bold text-white">
                        {item.title}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${Meta.chip}`}
                      >
                        {item.days.toFixed(1)}d
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">{item.sub}</span>
                    <span className="mt-1 block text-xs font-semibold text-cyan-300">
                      Action: {item.action}
                    </span>
                  </span>
                  <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-500" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
