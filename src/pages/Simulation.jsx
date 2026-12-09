import React, { useMemo, useState } from 'react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { inr } from '../services';
import { runScenario } from '../services/simulation.js';

const INPUT_CLASS =
  'rounded-lg border border-cyan-400/20 bg-[#070b20] px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400/60';

const ROWS = [
  { key: 'critical', label: 'Critical stockouts' },
  { key: 'high', label: 'High-risk stockouts' },
  { key: 'predictedStockouts', label: 'Predicted stockouts' },
  { key: 'expiringBatches', label: 'Batches expiring soon' },
  { key: 'wastageValue', label: 'Wastage value', money: true },
  { key: 'transferRequirements', label: 'Transfer requirements' },
  { key: 'procurementRecommendations', label: 'Procurement orders' },
  { key: 'procurementCost', label: 'Procurement cost', money: true }
];

function NumberControl({ label, value, onChange, min, max, suffix }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          onChange={(e) => onChange(Number(e.target.value))}
          className={`w-full ${INPUT_CLASS}`}
        />
        {suffix ? <span className="text-xs text-slate-400">{suffix}</span> : null}
      </span>
    </label>
  );
}

function FacilityStockoutSelect({ facilities, value, onChange }) {
  return (
    <label className="block">
      <span className="label">Facility stockout</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-1 w-full cursor-pointer ${INPUT_CLASS}`}
      >
        <option value="">None</option>
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} — {f.fullName}
          </option>
        ))}
      </select>
    </label>
  );
}

function RedistributionToggle({ checked, onChange }) {
  return (
    <label className="flex items-center gap-3 self-end rounded-lg border border-cyan-400/15 px-3 py-3 text-sm font-bold text-white">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 accent-cyan-400"
      />
      Apply redistribution in simulation
    </label>
  );
}

function ScenarioControls({
  demandChangePct,
  setDemandChangePct,
  shipmentDelayDays,
  setShipmentDelayDays,
  expiryAdvanceDays,
  setExpiryAdvanceDays,
  stockoutFacilityId,
  setStockoutFacilityId,
  facilities,
  emergencyUnits,
  setEmergencyUnits,
  applyRedistribution,
  setApplyRedistribution,
  announce,
  result
}) {
  return (
    <section className="panel p-5" aria-label="Scenario controls">
      <h2 className="mb-4 text-lg font-bold text-white">Scenario controls</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <NumberControl
          label="Demand change"
          value={demandChangePct}
          onChange={setDemandChangePct}
          min={-90}
          max={500}
          suffix="%"
        />
        <NumberControl
          label="Shipment delay"
          value={shipmentDelayDays}
          onChange={setShipmentDelayDays}
          min={0}
          max={60}
          suffix="days"
        />
        <NumberControl
          label="Expiry wave"
          value={expiryAdvanceDays}
          onChange={setExpiryAdvanceDays}
          min={0}
          max={365}
          suffix="days"
        />
        <FacilityStockoutSelect
          facilities={facilities}
          value={stockoutFacilityId}
          onChange={setStockoutFacilityId}
        />
        <NumberControl
          label="Emergency procurement / at-risk record"
          value={emergencyUnits}
          onChange={setEmergencyUnits}
          min={0}
          max={100000}
          suffix="units"
        />
        <RedistributionToggle checked={applyRedistribution} onChange={setApplyRedistribution} />
      </div>
      <button
        type="button"
        onClick={announce}
        className="btn-neon mt-5 min-h-[44px] cursor-pointer rounded-lg px-4 py-2 text-sm font-bold"
      >
        Announce simulation result
      </button>
      {applyRedistribution && (
        <p className="mt-3 text-sm text-slate-300">
          {result.appliedTransfers.length} transfers applied in clone,{' '}
          {result.failedTransfers.length} failed.
        </p>
      )}
    </section>
  );
}

function ResultsTable({ result }) {
  return (
    <section
      className="panel panel-corners overflow-x-auto"
      aria-label="Baseline versus simulated results"
    >
      <table
        className="w-full min-w-[560px] text-left text-sm"
        aria-label="Baseline versus simulated"
      >
        <thead>
          <tr className="border-b border-cyan-400/10 font-mono text-[10px] uppercase tracking-wider text-slate-400">
            <th scope="col" className="px-4 py-3">
              Measure
            </th>
            <th scope="col" className="px-4 py-3">
              Baseline
            </th>
            <th scope="col" className="px-4 py-3">
              Simulated
            </th>
            <th scope="col" className="px-4 py-3">
              Change
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => {
            const base = result.baseline[row.key];
            const sim = result.simulated[row.key];
            const delta = result.delta[row.key];
            const fmt = (v) => (row.money ? inr(v) : v);
            return (
              <tr key={row.key} className="border-b border-white/[0.04]">
                <th scope="row" className="px-4 py-3 font-bold text-white">
                  {row.label}
                </th>
                <td className="px-4 py-3 text-slate-200">{fmt(base)}</td>
                <td className="px-4 py-3 font-bold text-cyan-300">{fmt(sim)}</td>
                <td className="px-4 py-3 text-slate-200">
                  {delta > 0 ? '+' : ''}
                  {fmt(delta)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export default function Simulation() {
  const { inventory, facilities } = useSupply();
  const { addToast } = useUi();
  const [demandChangePct, setDemandChangePct] = useState(25);
  const [shipmentDelayDays, setShipmentDelayDays] = useState(0);
  const [expiryAdvanceDays, setExpiryAdvanceDays] = useState(0);
  const [stockoutFacilityId, setStockoutFacilityId] = useState('');
  const [emergencyUnits, setEmergencyUnits] = useState(0);
  const [applyRedistribution, setApplyRedistribution] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const result = useMemo(
    () =>
      runScenario(inventory, {
        demandChangePct,
        shipmentDelayDays,
        expiryAdvanceDays,
        stockoutFacilityId: stockoutFacilityId || null,
        emergencyProcurementUnits: emergencyUnits,
        applyRedistribution
      }),
    [
      inventory,
      demandChangePct,
      shipmentDelayDays,
      expiryAdvanceDays,
      stockoutFacilityId,
      emergencyUnits,
      applyRedistribution
    ]
  );

  const announce = () => {
    const text = `Simulation complete. Critical ${result.baseline.critical} → ${result.simulated.critical}. Dataset unchanged.`;
    setAnnouncement(text);
    addToast('Simulation complete', text, 'green');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Scenario Simulation · Simulated Data"
        title="What-If Scenario Simulation"
        desc="What-if analysis on a clone of the simulated inventory — the original dataset is never mutated."
      />
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>

      <ScenarioControls
        demandChangePct={demandChangePct}
        setDemandChangePct={setDemandChangePct}
        shipmentDelayDays={shipmentDelayDays}
        setShipmentDelayDays={setShipmentDelayDays}
        expiryAdvanceDays={expiryAdvanceDays}
        setExpiryAdvanceDays={setExpiryAdvanceDays}
        stockoutFacilityId={stockoutFacilityId}
        setStockoutFacilityId={setStockoutFacilityId}
        facilities={facilities}
        emergencyUnits={emergencyUnits}
        setEmergencyUnits={setEmergencyUnits}
        applyRedistribution={applyRedistribution}
        setApplyRedistribution={setApplyRedistribution}
        announce={announce}
        result={result}
      />

      <ResultsTable result={result} />
      <p className="text-xs text-slate-400">Simulated data only; simulation uses a deep clone.</p>
    </div>
  );
}
