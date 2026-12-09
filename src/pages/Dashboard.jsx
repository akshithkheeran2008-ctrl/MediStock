import React from 'react';
import { ArrowRight, AlertTriangle, CheckCircle2, Bot, User, Cpu } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import TodaysActions from '../components/TodaysActions.jsx';
import InstallCard from '../components/InstallCard.jsx';
import NearestFacilities from '../components/NearestFacilities.jsx';
import { inr, formatDate, projectedImpact } from '../services';
import { RISK_STYLES } from '../constants/risk.js';

function KpiGrid({ kpis }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Predicted Stockouts</div>
        <div className="font-display text-2xl font-bold text-rose-400">
          {kpis.predictedStockouts}
        </div>
        <div className="text-[10px] text-slate-400">Critical + high risk pairs</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Critical — ≤5 Days</div>
        <div className="font-display text-2xl font-bold text-rose-400">{kpis.criticalCount}</div>
        <div className="text-[10px] text-slate-400">Needs action today</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Batches Expiring ≤30d</div>
        <div className="font-display text-2xl font-bold text-amber-300">{kpis.expiringSoon}</div>
        <div className="text-[10px] text-slate-400">Across all facilities</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Wastage Value at Risk</div>
        <div className="font-display text-2xl font-bold text-amber-300">
          {inr(kpis.wastageValue)}
        </div>
        <div className="text-[10px] text-slate-400">Stock that may expire unused</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Transfers Proposed</div>
        <div className="font-display text-2xl font-bold text-cyan-300">
          {kpis.transfersProposed}
        </div>
        <div className="text-[10px] text-slate-400">Awaiting authorised decision</div>
      </div>
      <div className="panel panel-corners card-hover p-4 space-y-1">
        <div className="label">Orders Recommended</div>
        <div className="font-display text-2xl font-bold text-purple-300">
          {kpis.procurementNeeded}
        </div>
        <div className="text-[10px] text-slate-400">
          {inr(kpis.totalProcurementCost)} total cost
        </div>
      </div>
    </div>
  );
}

function ProjectedImpactPanel({ impact, setPage }) {
  return (
    <div className="panel panel-corners p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-cyan-400/10 pb-3">
        <div>
          <span className="label text-cyan-300">Projected Impact · Simulated Data</span>
          <h2 className="text-lg font-bold text-white">If every pending transfer is approved</h2>
        </div>
        <button
          onClick={() => setPage('redistribution')}
          className="cursor-pointer font-mono text-xs text-cyan-300 hover:underline"
        >
          Review {impact.transfers} proposals →
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div>
          <div className="label">Critical stockouts resolved</div>
          <div className="font-display text-2xl font-bold text-emerald-300">
            {impact.criticalResolved}
          </div>
          <div className="text-[10px] text-slate-400">Critical → safe after transfer</div>
        </div>
        <div>
          <div className="label">Days of cover gained</div>
          <div className="font-display text-2xl font-bold text-cyan-300">
            {impact.daysCoverGained.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-400">Across all receiving facilities</div>
        </div>
        <div>
          <div className="label">Wastage avoided</div>
          <div className="font-display text-2xl font-bold text-amber-300">
            {inr(impact.wastageAvoidedValue)}
          </div>
          <div className="text-[10px] text-slate-400">
            {impact.wastageAvoidedUnits} units that would have expired
          </div>
        </div>
        <div>
          <div className="label">Transfers pending</div>
          <div className="font-display text-2xl font-bold text-purple-300">{impact.transfers}</div>
          <div className="text-[10px] text-slate-400">Awaiting authorised decision</div>
        </div>
      </div>
      <p className="mt-3 font-mono text-[10px] text-slate-400">
        Projected from simulated inventory, consumption and expiry records. No real patients, stock
        or money are involved, and no savings are guaranteed.
      </p>
    </div>
  );
}

function ExampleBanner({ exampleX, expiry, setPage }) {
  return (
    <div className="panel panel-corners flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
        <div>
          <div className="label text-rose-300">The brief&apos;s example — live from the engine</div>
          <p className="mt-1 text-sm text-slate-200">
            <span className="font-semibold text-white">
              Facility A runs out of Medicine X in {exampleX.days.toFixed(1)} days
            </span>
            {' — '}5 units left at 1.25/day. Facility B holds 100 units, and{' '}
            {expiry.find((e) => e.batchId === 'BX-101')?.atRiskQty ?? 0} of them may expire before
            use. A transfer proposal is already waiting in Redistribution.
          </p>
        </div>
      </div>
      <button
        onClick={() => setPage('redistribution')}
        className="flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 px-3 py-2 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10"
      >
        Review transfer <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function HighestRiskPanel({ topRisk, kpis, setPage }) {
  return (
    <div className="panel space-y-3 p-5 lg:col-span-3">
      <div className="flex items-center justify-between border-b border-cyan-400/10 pb-3">
        <div>
          <span className="label text-cyan-300">Highest Risk</span>
          <h2 className="text-lg font-bold text-white">Medicines Closest to Stockout</h2>
        </div>
        <button
          onClick={() => setPage('stockouts')}
          className="cursor-pointer font-mono text-xs text-cyan-300 hover:underline"
        >
          All {kpis.totalPairs} pairs →
        </button>
      </div>
      <div className="overflow-x-auto">
        <table
          className="w-full text-left font-mono text-xs"
          aria-label="Medicines closest to stockout"
        >
          <thead>
            <tr className="border-b border-cyan-400/10 text-slate-400">
              <th scope="col" className="pb-2 font-normal">
                Medicine
              </th>
              <th scope="col" className="pb-2 font-normal">
                Facility
              </th>
              <th scope="col" className="pb-2 text-right font-normal">
                Stock
              </th>
              <th scope="col" className="pb-2 text-right font-normal">
                Days Left
              </th>
              <th scope="col" className="pb-2 text-right font-normal">
                Risk
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan-400/5">
            {topRisk.map((r) => (
              <tr key={`${r.facilityId}-${r.medicineId}`} className="hover:bg-white/5">
                <td className="py-2.5 text-slate-100">{r.medicineName}</td>
                <td className="py-2.5 text-slate-400">{r.facilityName}</td>
                <td className="py-2.5 text-right text-slate-300">{r.stock}</td>
                <td className="py-2.5 text-right font-bold text-white">{r.days.toFixed(1)}</td>
                <td className="py-2.5 text-right">
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[r.band] || RISK_STYLES.LOW}`}
                  >
                    {r.band}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RecentActivityPanel({ recentEvents, setPage }) {
  return (
    <div className="panel space-y-3 p-5 lg:col-span-2">
      <div className="border-b border-cyan-400/10 pb-3">
        <span className="label text-cyan-300">Latest Activity</span>
        <h2 className="text-lg font-bold text-white">Recent Audit Events</h2>
      </div>
      <ul className="space-y-2">
        {recentEvents.map((e) => {
          const Icon = e.type === 'human' ? User : e.type === 'agent' ? Bot : Cpu;
          return (
            <li
              key={e.id}
              className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
            >
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-slate-200">
                  {e.action}
                </span>
                <span className="block font-mono text-[10px] text-slate-400">
                  {e.id} · {new Date(e.ts).toLocaleTimeString('en-GB')} · {e.actor}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <button
        onClick={() => setPage('audit')}
        className="block cursor-pointer font-mono text-xs text-cyan-300 hover:underline"
      >
        Open the full audit log →
      </button>
    </div>
  );
}

function ExpiringPanel({ expiry, setPage }) {
  return (
    <div className="panel p-5">
      <div className="mb-3 border-b border-cyan-400/10 pb-3">
        <span className="label text-cyan-300">Network Snapshot</span>
        <h2 className="text-lg font-bold text-white">Expiring Stock Worth Saving</h2>
      </div>
      {expiry.filter((e) => e.atRiskQty > 0).length === 0 ? (
        <p className="flex items-center gap-2 font-mono text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> No stock is projected to expire unused.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {expiry
            .filter((e) => e.atRiskQty > 0)
            .slice(0, 6)
            .map((e) => (
              <div
                key={e.batchId}
                className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3"
              >
                <div className="font-mono text-xs font-bold text-amber-200">
                  {e.medicineName} · {e.facilityName}
                </div>
                <div className="mt-1 text-xs text-slate-300">
                  Batch {e.batchId}: {e.atRiskQty} units ({inr(e.wastageValue)}) expire in{' '}
                  {e.expiryDays} days.
                </div>
                <div className="mt-1 font-mono text-[10px] text-slate-400">Action: {e.action}</div>
              </div>
            ))}
        </div>
      )}
      <div className="mt-4">
        <button
          onClick={() => setPage('expiry')}
          className="cursor-pointer font-mono text-xs text-cyan-300 hover:underline"
        >
          Open Expiry Intelligence →
        </button>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { kpis, stockouts, expiry, proposals } = useSupply();
  const { auditLogs, setPage } = useUi();
  const topRisk = stockouts.slice(0, 8);
  const recentEvents = [...auditLogs].slice(-6).reverse();
  const exampleX = stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
  const impact = projectedImpact({ stockouts, expiry, proposals });

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="01 · Command Center"
        title="Medicine Supply Command Center"
        desc="Every facility's stock, predicted shortages, expiring batches and transfer proposals — in one place. All figures are computed live by the engine from simulated inventory records."
        right={
          <button
            onClick={() => setPage('audit')}
            className="flex cursor-pointer items-center gap-2 rounded-lg btn-neon px-4 py-2 font-sans text-xs font-bold text-white transition hover:bg-cyan-300"
          >
            Open Audit Trail <ArrowRight className="h-4 w-4" />
          </button>
        }
      />

      {/* Mobile home — a field worker's day, most urgent first (desktop keeps the KPI grid first) */}
      <TodaysActions />
      <InstallCard />

      <KpiGrid kpis={kpis} />

      {/* Projected impact — what approving every pending transfer would do.
          Computed from the engine's own rows, labelled projected: these are
          forecasts from simulated data, not measured real-world outcomes. */}
      <ProjectedImpactPanel impact={impact} setPage={setPage} />

      {exampleX ? <ExampleBanner exampleX={exampleX} expiry={expiry} setPage={setPage} /> : null}

      <NearestFacilities />

      <div className="grid gap-4 lg:grid-cols-5">
        <HighestRiskPanel topRisk={topRisk} kpis={kpis} setPage={setPage} />

        <RecentActivityPanel recentEvents={recentEvents} setPage={setPage} />
      </div>

      <ExpiringPanel expiry={expiry} setPage={setPage} />

      <p className="text-center font-mono text-[10px] text-slate-400">
        Earliest predicted stockout in the network: {stockouts[0].medicineName} at{' '}
        {stockouts[0].facilityName} on {formatDate(stockouts[0].stockoutDate)} (
        {stockouts[0].days.toFixed(1)} days of cover left).
      </p>
    </div>
  );
}
