import React from 'react';
import { useSupply } from '../context/AppContext';

export default function LiveTicker() {
  const { stockouts, expiry, proposals } = useSupply();

  const items = [];
  stockouts
    .filter((r) => r.band === 'CRITICAL')
    .slice(0, 4)
    .forEach((r) => {
      items.push(
        `CRITICAL STOCKOUT · ${r.medicineName} @ ${r.facilityName} — ${r.days.toFixed(1)} days left`
      );
    });
  expiry
    .filter((r) => r.atRiskQty > 0)
    .slice(0, 3)
    .forEach((r) => {
      items.push(
        `EXPIRING SOON · ${r.medicineName} @ ${r.facilityName} — ${r.atRiskQty} units at risk`
      );
    });
  const pending = proposals.filter((p) => p.status === 'PENDING').length;
  if (pending > 0) {
    items.push(`${pending} TRANSFER PROPOSALS AWAITING DECISION`);
  }
  if (items.length === 0) {
    items.push('ALL FACILITIES WITHIN SAFE STOCK LIMITS');
  }

  return (
    <div className="flex h-9 w-full shrink-0 items-center gap-3 overflow-hidden border-b border-cyan-400/10 bg-[#030712] px-4">
      <span className="flex shrink-0 items-center gap-2 font-mono text-[10px] font-bold tracking-[0.2em] text-cyan-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500"></span>
        SIMULATED DATA
      </span>
      <div className="flex-1 overflow-hidden whitespace-nowrap [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
        <div className="animate-ticker inline-block">
          {items.map((item, idx) => (
            <span key={idx} className="mx-6 font-mono text-[11px] text-slate-300">
              {item}
            </span>
          ))}
        </div>
        <div className="animate-ticker inline-block">
          {items.map((item, idx) => (
            <span key={idx} className="mx-6 font-mono text-[11px] text-slate-300">
              {item}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
