import { useMemo, useState } from 'react';
import { useSupply } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { inr } from '../services/index.js';

const BAND_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const BAND_COLOR = { CRITICAL: '#fb7185', HIGH: '#fb923c', MEDIUM: '#fbbf24', LOW: '#34d399' };

function buildSummaries({ facilities, stockouts, expiry, proposals }) {
  const lats = facilities.map((f) => f.lat);
  const lngs = facilities.map((f) => f.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return facilities.map((facility) => {
    const rows = stockouts.filter((r) => r.facilityId === facility.id);
    const worst = rows.reduce(
      (acc, r) => (BAND_ORDER[r.band] < BAND_ORDER[acc] ? r.band : acc),
      'LOW'
    );
    const critical = rows.filter((r) => r.band === 'CRITICAL').length;
    const high = rows.filter((r) => r.band === 'HIGH').length;
    const surplusTransfersOut = proposals.filter(
      (p) => p.fromFacilityId === facility.id && p.status === 'PENDING'
    ).length;
    const shortageTransfersIn = proposals.filter(
      (p) => p.toFacilityId === facility.id && p.status === 'PENDING'
    ).length;
    const wastage = expiry
      .filter((e) => e.facilityId === facility.id)
      .reduce((sum, e) => sum + e.wastageValue, 0);
    const x = 60 + ((facility.lng - minLng) / Math.max(0.0001, maxLng - minLng)) * 680;
    const y = 60 + (1 - (facility.lat - minLat) / Math.max(0.0001, maxLat - minLat)) * 300;
    return {
      facility,
      worst,
      critical,
      high,
      surplusTransfersOut,
      shortageTransfersIn,
      wastage,
      x,
      y,
      statusText: critical
        ? `${critical} critical shortages`
        : high
          ? `${high} high-risk shortages`
          : 'No critical/high shortage'
    };
  });
}

function NetworkMap({ facilities, pending, byId, summaries, selected }) {
  return (
    <section className="panel panel-corners p-4" aria-label="Supply network map">
      <svg
        viewBox="0 0 800 420"
        role="img"
        aria-label={`Supply network: ${facilities.length} facilities, ${pending.length} pending transfer routes`}
        className="h-auto w-full"
      >
        <desc>Positions from simulated lat/lng. Lines are pending transfers.</desc>
        {pending.map((p) => {
          const from = byId.get(p.fromFacilityId);
          const to = byId.get(p.toFacilityId);
          if (!from || !to) return null;
          return (
            <line
              key={p.id}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={p.urgency === 'CRITICAL' ? '#fb7185' : '#22d3ee'}
              strokeOpacity="0.45"
              strokeWidth="1.5"
            >
              <title>{`${p.id}: ${p.qty} units of ${p.medicineName} from ${p.fromFacilityName} to ${p.toFacilityName}`}</title>
            </line>
          );
        })}
        {summaries.map((s) => (
          <g key={s.facility.id}>
            <circle
              cx={s.x}
              cy={s.y}
              r={selected?.facility.id === s.facility.id ? 20 : 15}
              fill="#070b20"
              stroke={BAND_COLOR[s.worst]}
              strokeWidth="3"
            >
              <title>{`${s.facility.name}: ${s.statusText}`}</title>
            </circle>
            <text
              x={s.x}
              y={s.y + 4}
              textAnchor="middle"
              fill="#fff"
              fontSize="12"
              fontWeight="700"
            >
              {s.facility.code}
            </text>
            <text x={s.x} y={s.y + 54} textAnchor="middle" fill={BAND_COLOR[s.worst]} fontSize="11">
              {s.worst}
            </text>
          </g>
        ))}
      </svg>
    </section>
  );
}

function FacilitySelection({ summaries, selected, setSelectedId }) {
  return (
    <section aria-label="Facility selection" className="panel panel-corners p-5">
      <h2 className="mb-3 text-lg font-bold text-white">Select a facility</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {summaries.map((s) => (
          <button
            key={s.facility.id}
            type="button"
            aria-pressed={selected?.facility.id === s.facility.id}
            onClick={() => setSelectedId(s.facility.id)}
            className={`min-h-[44px] cursor-pointer rounded-xl border px-3 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-cyan-300 ${
              selected?.facility.id === s.facility.id
                ? 'border-cyan-300 bg-cyan-400/10'
                : 'border-cyan-400/15 bg-white/[0.02] hover:bg-cyan-400/5'
            }`}
          >
            {/* No aria-label: the accessible name is the visible text
                (WCAG 2.5.3 label-in-name), prefixed for screen readers. */}
            <span className="sr-only">Select </span>
            <span className="block font-bold text-white">
              {s.facility.name} · {s.worst}
            </span>
            <span className="block text-xs text-slate-400">
              {s.statusText} · {s.shortageTransfersIn} transfers in · {s.surplusTransfersOut}{' '}
              surplus transfers out
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function SelectedFacility({ selected, pending }) {
  return (
    <section
      className="panel panel-corners p-5"
      aria-label="Selected facility detail"
      aria-live="polite"
    >
      <h2 className="text-lg font-bold text-white">
        {selected.facility.name} — {selected.facility.fullName}
      </h2>
      <p className="mt-1 text-sm text-slate-300">
        Status: <strong>{selected.worst}</strong> · {selected.statusText}.{' '}
        {selected.shortageTransfersIn} transfers in · {selected.surplusTransfersOut} surplus out ·
        wastage
        {inr(selected.wastage)}.
      </p>
      <ul className="mt-3 space-y-1 text-sm text-slate-300">
        {pending
          .filter(
            (p) =>
              p.fromFacilityId === selected.facility.id || p.toFacilityId === selected.facility.id
          )
          .slice(0, 5)
          .map((p) => (
            <li key={p.id}>
              {p.id}: {p.qty} units of {p.medicineName}, {p.fromFacilityName} → {p.toFacilityName} (
              {p.urgency})
            </li>
          ))}
      </ul>
    </section>
  );
}

function MobileFallback({ summaries }) {
  return (
    <section className="panel p-5 md:hidden" aria-label="Mobile network fallback list">
      <h2 className="mb-2 text-base font-bold text-white">Network list (mobile fallback)</h2>
      <ul className="space-y-2 text-sm text-slate-300">
        {summaries.map((s) => (
          <li key={s.facility.id}>
            {s.facility.name}: {s.worst} — {s.statusText}; {s.shortageTransfersIn} in,{' '}
            {s.surplusTransfersOut} out.
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Accessible supply-network visualization. The SVG is decorative support for
 * the keyboard-operable facility list: every facility can be selected with
 * real buttons, status is conveyed in text (not colour alone), and a
 * mobile-friendly list fallback carries the same information.
 */
export default function Network() {
  const { facilities, stockouts, expiry, proposals } = useSupply();
  const [selectedId, setSelectedId] = useState(facilities[0]?.id ?? '');

  const summaries = useMemo(
    () => buildSummaries({ facilities, stockouts, expiry, proposals }),
    [facilities, stockouts, expiry, proposals]
  );

  const byId = new Map(summaries.map((s) => [s.facility.id, s]));
  const selected = byId.get(selectedId) ?? summaries[0];
  const pending = proposals.filter((p) => p.status === 'PENDING');

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Supply Network · Simulated Data"
        title="Supply Network Visualization"
        desc="Facilities as nodes, pending transfers as routes. Risk is shown in text and colour; select a facility below."
      />

      <NetworkMap
        facilities={facilities}
        pending={pending}
        byId={byId}
        summaries={summaries}
        selected={selected}
      />

      <FacilitySelection summaries={summaries} selected={selected} setSelectedId={setSelectedId} />

      {selected && <SelectedFacility selected={selected} pending={pending} />}

      <MobileFallback summaries={summaries} />
    </div>
  );
}
