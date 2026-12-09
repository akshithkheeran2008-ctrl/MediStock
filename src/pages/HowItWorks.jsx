import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';

/**
 * How This Solves the Problem — the problem statement's 5 requirements,
 * each mapped to the screen that solves it. Every number below comes from
 * the engine at render time; nothing is hardcoded and nothing here is a
 * live claim — all data is simulated.
 */
function buildRows({ stockouts, proposals, procurement, decisions }) {
  const exampleX = stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
  const lateOrders = procurement.filter((p) => p.arrivesAfterStockout).length;

  return [
    {
      n: 1,
      requirement: 'Predict medicine shortages and when they will occur.',
      page: 'stockouts',
      screen: 'Stockout Intelligence',
      solves: `Every medicine × facility pair ranked by days of cover (stock ÷ average daily consumption).${exampleX ? ` Facility A runs out of Medicine X in ${exampleX.days.toFixed(1)} days.` : ''}`
    },
    {
      n: 2,
      requirement: 'Identify expiry risk and recommend actions to reduce wastage.',
      page: 'expiry',
      screen: 'Expiry Intelligence',
      solves:
        'Batches expiring within 30 days, the quantity at risk of expiring unused, and the recommended action for each batch — redistribute it or dispense it first (FEFO).'
    },
    {
      n: 3,
      requirement:
        'Match surplus facilities with facilities facing predicted shortages, considering expiry and transport constraints.',
      page: 'redistribution',
      screen: 'Smart Redistribution',
      solves: `${proposals.length} transfer proposals. Each shows the distance in km, the estimated travel time, and the batch being moved with its expiry date — surplus above a facility's own 30-day buffer only.`
    },
    {
      n: 4,
      requirement:
        'Generate procurement recommendations from consumption, stock, expected demand, and lead times.',
      page: 'procurement',
      screen: 'Procurement Planning',
      solves: `${procurement.length} recommendations. Reorder quantity = (lead time + 14 days buffer) × average daily consumption − current stock. ${lateOrders} would arrive after the stockout date and are flagged ARRIVES LATE.`
    },
    {
      n: 5,
      requirement:
        'Explain why a shortage may occur, which facilities are affected, and which action reduces risk.',
      page: 'decisions',
      screen: 'AI Decision Intelligence',
      solves: `${decisions.length} decision cards. Each one states why the risk exists (consumption vs stock, trend, lead time), which facilities are affected, and the recommended action — the same why and action also appear on the critical stockout cards.`
    }
  ];
}

function RequirementRow({ row, onOpen }) {
  return (
    <button
      onClick={() => onOpen(row.page)}
      className="panel block w-full cursor-pointer space-y-2 p-5 text-left transition hover:border-cyan-400/40"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-cyan-400 font-display text-sm font-bold text-[#05081a]">
          {row.n}
        </span>
        <span className="text-base font-bold leading-snug text-white">{row.requirement}</span>
      </div>
      <p className="text-sm leading-relaxed text-slate-300">{row.solves}</p>
      <span className="flex min-h-[44px] items-center gap-1 font-mono text-xs font-bold text-cyan-300">
        Solved in {row.screen} <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}

export default function HowItWorks() {
  const supply = useSupply();
  const { setPage } = useUi();
  const rows = buildRows(supply);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="How MediStock Helps"
        title="How This Solves the Problem"
        desc="The last-mile healthcare crisis: preventing essential medicine stockouts before they happen. Each requirement below maps to the screen that solves it — tap a row to open that screen."
      />

      <div className="space-y-3">
        {rows.map((row) => (
          <RequirementRow key={row.n} row={row} onOpen={setPage} />
        ))}
      </div>

      <p className="text-center font-mono text-[10px] leading-relaxed text-slate-400">
        All data is simulated. Nothing here is live stock, a real order, or a real patient record.
        Predictions are computed by a deterministic rules engine from simulated inventory records.
      </p>

      <button
        onClick={() => setPage('dashboard')}
        className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg border border-cyan-400/30 px-4 py-2 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Command Center
      </button>
    </div>
  );
}
