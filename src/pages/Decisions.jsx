import React, { useMemo, useState } from 'react';
import { BrainCircuit, MapPin, ArrowRight } from 'lucide-react';
import { useSupply } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';

const LEVELS = ['all', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const KIND_LABEL = {
  stockout: 'Stockout prediction',
  proposal: 'Transfer proposal',
  expiry: 'Expiry risk',
  procurement: 'Procurement risk'
};

const RISK_STYLES = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 ring-rose-400/40',
  HIGH: 'bg-orange-500/20 text-orange-300 ring-orange-400/40',
  MEDIUM: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  LOW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

export default function Decisions() {
  const { decisions } = useSupply();
  const [filterLevel, setFilterLevel] = useState('all');

  const counts = useMemo(() => {
    const c = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const d of decisions) c[d.level] += 1;
    return c;
  }, [decisions]);

  const filtered =
    filterLevel === 'all' ? decisions : decisions.filter((d) => d.level === filterLevel);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="06 · AI Decision Intelligence"
        title="Why the Engine Decided That"
        desc="Every major prediction and proposal, explained in plain language: the numbers behind it, the facilities it affects, and the action that reduces the risk. Nothing here is a black box — each reason is computed from the same inventory data."
      />

      <div className="panel flex flex-wrap items-center gap-2 p-4 font-mono text-xs">
        <span className="mr-1 flex items-center gap-1 text-slate-400">
          <BrainCircuit className="h-3.5 w-3.5" /> Severity:
        </span>
        {LEVELS.map((l) => (
          <button
            key={l}
            onClick={() => setFilterLevel(l)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 uppercase transition ${
              filterLevel === l
                ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                : 'border-cyan-400/10 text-slate-400 hover:bg-white/5'
            }`}
          >
            {l} {l !== 'all' ? `(${counts[l]})` : `(${decisions.length})`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
          No decisions at this severity level.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((d) => (
            <article key={d.id} className="panel panel-corners space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="label text-cyan-300">{KIND_LABEL[d.kind] || d.kind}</span>
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[d.level] || RISK_STYLES.LOW}`}
                  >
                    {d.level}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-500">{d.id}</span>
              </div>
              <h2 className="text-lg font-bold text-white">{d.title}</h2>
              <p className="text-sm text-slate-300">{d.summary}</p>
              <div>
                <div className="label mb-2">Why this happened</div>
                <ul className="space-y-1.5">
                  {d.why.map((w, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="label">Affected</span>
                {d.affected.map((f) => (
                  <span
                    key={f}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-mono text-[11px] text-slate-200"
                  >
                    <MapPin className="h-3 w-3 text-cyan-300" /> {f}
                  </span>
                ))}
              </div>
              <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-sm text-emerald-200">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                  Recommended action —{' '}
                </span>
                {d.action}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
