import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { GitCompareArrows, ArrowRight, ArrowLeftRight } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import {
  compareFacilities,
  compareMedicine,
  transferImpact,
  travelTimeLabel,
  formatDate,
  addDays,
  SIM_DATE,
  inr
} from '../services';

const RISK_STYLES = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 ring-rose-400/40',
  HIGH: 'bg-orange-500/20 text-orange-300 ring-orange-400/40',
  MEDIUM: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  LOW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

const MODES = [
  { id: 'facilities', label: 'Facilities' },
  { id: 'medicine', label: 'Medicine' },
  { id: 'transfer', label: 'Transfer impact' }
];

function BandBadge({ band }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[band] || RISK_STYLES.LOW}`}
    >
      {band}
    </span>
  );
}
BandBadge.propTypes = { band: PropTypes.string.isRequired };

function Select({ label, value, onChange, options }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="label">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full cursor-pointer rounded-lg border border-cyan-400/20 bg-[#0a0f1e] px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400/50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
Select.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(
    PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.string.isRequired })
  ).isRequired
};

function SummaryCard({ name, fullName, summary }) {
  const stats = [
    { label: 'Critical medicines', value: summary.critical, tone: 'text-rose-400' },
    { label: 'Predicted stockouts', value: summary.predicted, tone: 'text-orange-300' },
    { label: 'Batches expiring soon', value: summary.expiringBatches, tone: 'text-amber-300' },
    { label: 'Wastage value', value: inr(summary.wastageValue), tone: 'text-amber-300' },
    { label: 'Transfers out (pending)', value: summary.transfersOut, tone: 'text-cyan-300' },
    { label: 'Transfers in (pending)', value: summary.transfersIn, tone: 'text-cyan-300' }
  ];
  return (
    <div className="panel panel-corners p-4">
      <div className="font-display text-base font-bold text-white">{name}</div>
      <div className="mt-0.5 text-xs text-slate-400">{fullName}</div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <div key={s.label}>
            <div className="label">{s.label}</div>
            <div className={`font-display text-xl font-bold ${s.tone}`}>{s.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
SummaryCard.propTypes = {
  name: PropTypes.string.isRequired,
  fullName: PropTypes.string.isRequired,
  summary: PropTypes.object.isRequired
};

function FacilitiesMode({ data, facilities, facilityA, facilityB, onA, onB }) {
  const comp = useMemo(
    () => compareFacilities(data, facilityA, facilityB),
    [data, facilityA, facilityB]
  );
  const facilityName = (id) => {
    const f = facilities.find((x) => x.id === id);
    return f ? f.name : id;
  };
  const facilityFullName = (id) => {
    const f = facilities.find((x) => x.id === id);
    return f ? f.fullName : '';
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        <Select
          label="Facility A"
          value={facilityA}
          onChange={onA}
          options={facilities.map((f) => ({ value: f.id, label: `${f.name} — ${f.fullName}` }))}
        />
        <Select
          label="Facility B"
          value={facilityB}
          onChange={onB}
          options={facilities.map((f) => ({ value: f.id, label: `${f.name} — ${f.fullName}` }))}
        />
      </div>
      {facilityA === facilityB && (
        <div className="panel p-4 text-sm text-amber-300">
          Pick two different facilities to compare them.
        </div>
      )}
      {facilityA !== facilityB && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <SummaryCard
              name={facilityName(facilityA)}
              fullName={facilityFullName(facilityA)}
              summary={comp.a}
            />
            <SummaryCard
              name={facilityName(facilityB)}
              fullName={facilityFullName(facilityB)}
              summary={comp.b}
            />
          </div>
          <div className="panel panel-corners overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-cyan-400/10 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">{facilityName(facilityA)} — stock / days</th>
                  <th className="px-4 py-3">{facilityName(facilityB)} — stock / days</th>
                  <th className="px-4 py-3">Worse off</th>
                </tr>
              </thead>
              <tbody>
                {comp.rows.map((r) => (
                  <tr key={r.medicineId} className="border-b border-white/[0.04]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">{r.medicineName}</div>
                      <div className="text-[11px] text-slate-400">{r.category}</div>
                    </td>
                    <td className="px-4 py-3">
                      {r.a ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-slate-200">
                            {r.a.stock} units · {r.a.days.toFixed(1)} days
                          </span>
                          <BandBadge band={r.a.band} />
                        </span>
                      ) : (
                        <span className="text-slate-500">Not stocked</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.b ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-slate-200">
                            {r.b.stock} units · {r.b.days.toFixed(1)} days
                          </span>
                          <BandBadge band={r.b.band} />
                        </span>
                      ) : (
                        <span className="text-slate-500">Not stocked</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-white">
                      {r.worse === 'tie'
                        ? 'Even'
                        : r.worse === 'A'
                          ? facilityName(facilityA)
                          : facilityName(facilityB)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
FacilitiesMode.propTypes = {
  data: PropTypes.object.isRequired,
  facilities: PropTypes.array.isRequired,
  facilityA: PropTypes.string.isRequired,
  facilityB: PropTypes.string.isRequired,
  onA: PropTypes.func.isRequired,
  onB: PropTypes.func.isRequired
};

function MedicineMode({ data, medicines, medicineId, onMedicine }) {
  const comp = useMemo(() => compareMedicine(data, medicineId), [data, medicineId]);
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        <Select
          label="Medicine"
          value={medicineId}
          onChange={onMedicine}
          options={medicines.map((m) => ({ value: m.id, label: m.name }))}
        />
      </div>
      <div className="panel panel-corners overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-cyan-400/10 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <th className="px-4 py-3">Facility</th>
              <th className="px-4 py-3">Stock</th>
              <th className="px-4 py-3">Daily use</th>
              <th className="px-4 py-3">Days left</th>
              <th className="px-4 py-3">Risk</th>
              <th className="px-4 py-3">Expiry risk</th>
            </tr>
          </thead>
          <tbody>
            {comp.rows.map((r) => (
              <tr key={r.facilityId} className="border-b border-white/[0.04]">
                <td className="px-4 py-3">
                  <div className="font-bold text-white">{r.facilityName}</div>
                  <div className="text-[11px] text-slate-400">{r.facilityFullName}</div>
                </td>
                {r.stocked ? (
                  <>
                    <td className="px-4 py-3 text-slate-200">{r.stock} units</td>
                    <td className="px-4 py-3 text-slate-200">{r.avgDaily.toFixed(2)}/day</td>
                    <td className="px-4 py-3 font-bold text-white">
                      {r.days.toFixed(1)} days · {formatDate(r.stockoutDate)}
                    </td>
                    <td className="px-4 py-3">
                      <BandBadge band={r.band} />
                    </td>
                    <td className="px-4 py-3 text-slate-200">
                      {r.atRiskQty > 0
                        ? `${r.atRiskQty} units · ${inr(r.wastageValue)} wastage`
                        : '—'}
                    </td>
                  </>
                ) : (
                  <td colSpan={5} className="px-4 py-3 text-slate-500">
                    Not stocked at this facility
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Least cover first. {comp.medicineName} is stocked at{' '}
        {comp.rows.filter((r) => r.stocked).length} of {comp.rows.length} facilities in this
        simulated snapshot.
      </p>
    </div>
  );
}
MedicineMode.propTypes = {
  data: PropTypes.object.isRequired,
  medicines: PropTypes.array.isRequired,
  medicineId: PropTypes.string.isRequired,
  onMedicine: PropTypes.func.isRequired
};

function TransferMode({ data, pending, proposalId, onProposal, onReview }) {
  const selected = pending.find((p) => p.id === proposalId) || pending[0] || null;
  const impact = useMemo(
    () => (selected ? transferImpact(data, selected) : null),
    [data, selected]
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        <Select
          label="Transfer proposal (pending)"
          value={selected ? selected.id : ''}
          onChange={onProposal}
          options={pending.map((p) => ({
            value: p.id,
            label: `${p.id} — ${p.qty} units of ${p.medicineName}: ${p.fromFacilityName} → ${p.toFacilityName}`
          }))}
        />
      </div>
      {impact && selected && impact.destination && impact.source && (
        <>
          <div className="panel panel-corners p-4 text-sm leading-relaxed text-slate-300">
            {selected.reason}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="panel panel-corners p-4">
              <div className="label">Destination — {impact.destination.facilityName}</div>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex-1 text-center">
                  <div className="label">Before</div>
                  <div className="font-display text-2xl font-bold text-white">
                    {impact.destination.daysBefore.toFixed(1)} days
                  </div>
                  <BandBadge band={impact.destination.bandBefore} />
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-cyan-300" />
                <div className="flex-1 text-center">
                  <div className="label">After transfer</div>
                  <div className="font-display text-2xl font-bold text-emerald-300">
                    {impact.destination.daysAfter.toFixed(1)} days
                  </div>
                  <BandBadge band={impact.destination.bandAfter} />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Receives {impact.qty} units of {impact.medicineName}; cover rises by{' '}
                {(impact.destination.daysAfter - impact.destination.daysBefore).toFixed(1)} days.
              </p>
            </div>
            <div className="panel panel-corners p-4">
              <div className="label">Source — {impact.source.facilityName}</div>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex-1 text-center">
                  <div className="label">Before</div>
                  <div className="font-display text-2xl font-bold text-white">
                    {impact.source.daysBefore.toFixed(1)} days
                  </div>
                  <BandBadge band={impact.source.bandBefore} />
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-cyan-300" />
                <div className="flex-1 text-center">
                  <div className="label">After transfer</div>
                  <div className="font-display text-2xl font-bold text-white">
                    {impact.source.daysAfter.toFixed(1)} days
                  </div>
                  <BandBadge band={impact.source.bandAfter} />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Surplus above its 30-day buffer: {impact.source.surplusBefore} units before,{' '}
                {impact.source.surplusAfter} units after. It stays safe.
              </p>
            </div>
          </div>
          <div className="panel panel-corners p-4">
            <div className="label">Transport &amp; expiry</div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-200">
              <span>
                <GitCompareArrows className="mr-1 inline h-4 w-4 text-cyan-300" />
                {selected.distanceKm} km · {travelTimeLabel(selected.distanceKm)}
              </span>
              <span>
                Batch {selected.sourceBatchId} expires{' '}
                {formatDate(addDays(SIM_DATE, selected.sourceExpiryDays))} (in{' '}
                {selected.sourceExpiryDays} days)
              </span>
            </div>
            <button
              onClick={onReview}
              className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-cyan-400 px-4 py-2 font-display text-sm font-bold text-[#030712] shadow-glow transition hover:bg-cyan-300"
            >
              <ArrowLeftRight className="h-4 w-4" /> Review in Redistribution
            </button>
          </div>
        </>
      )}
    </div>
  );
}
TransferMode.propTypes = {
  data: PropTypes.object.isRequired,
  pending: PropTypes.array.isRequired,
  proposalId: PropTypes.string.isRequired,
  onProposal: PropTypes.func.isRequired,
  onReview: PropTypes.func.isRequired
};

export default function Compare() {
  const { stockouts, expiry, proposals, facilities, medicines } = useSupply();
  const { setPage } = useUi();
  const [mode, setMode] = useState('facilities');
  const [facilityA, setFacilityA] = useState('FAC-A');
  const [facilityB, setFacilityB] = useState('FAC-B');
  const [medicineId, setMedicineId] = useState('MED-X');
  const pending = useMemo(() => proposals.filter((p) => p.status === 'PENDING'), [proposals]);
  const [proposalId, setProposalId] = useState(pending[0] ? pending[0].id : '');
  const data = useMemo(() => ({ stockouts, expiry, proposals }), [stockouts, expiry, proposals]);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Compare"
        title="Compare Facilities, Medicines and Transfers"
        desc="GitHub-style comparison for supply data. Pick two facilities, one medicine across every facility, or a transfer proposal — and see the before-and-after side by side. Every number comes from the same engine as the other pages."
      />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Compare modes">
        {MODES.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
            className={`min-h-[44px] cursor-pointer rounded-lg px-4 py-2 font-display text-sm font-bold transition ${
              mode === m.id
                ? 'bg-cyan-400 text-[#030712] shadow-glow'
                : 'border border-cyan-400/20 bg-[#0a0f1e] text-slate-300 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode === 'facilities' && (
        <FacilitiesMode
          data={data}
          facilities={facilities}
          facilityA={facilityA}
          facilityB={facilityB}
          onA={setFacilityA}
          onB={setFacilityB}
        />
      )}
      {mode === 'medicine' && (
        <MedicineMode
          data={data}
          medicines={medicines}
          medicineId={medicineId}
          onMedicine={setMedicineId}
        />
      )}
      {mode === 'transfer' && (
        <TransferMode
          data={data}
          pending={pending}
          proposalId={proposalId}
          onProposal={setProposalId}
          onReview={() => setPage('redistribution')}
        />
      )}
    </div>
  );
}
