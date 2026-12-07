import React, { useMemo } from 'react';
import { ArrowRight, Check, X, MapPin, Share2 } from 'lucide-react';
import { useSupply, useUi } from '../context/AppContext.jsx';
import SectionHeader from '../components/SectionHeader.jsx';
import { haversineKm } from '../services/core.js';
import { addDays, formatDate, SIM_DATE } from '../services';
import { shareText, proposalShareText } from '../utils/share.js';

const RISK_STYLES = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 ring-rose-400/40',
  HIGH: 'bg-orange-500/20 text-orange-300 ring-orange-400/40',
  MEDIUM: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  LOW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
};

const STATUS_STYLES = {
  PENDING: 'bg-amber-500/20 text-amber-300 ring-amber-400/40',
  APPROVED: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30',
  DENIED: 'bg-rose-500/20 text-rose-300 ring-rose-400/40'
};

/**
 * Display-only travel estimate for a rural road trip (40 km/h average).
 * The engine's matching logic is untouched — this only surfaces the
 * transport constraint the proposal already carries (distanceKm).
 */
export function travelTimeLabel(distanceKm) {
  const mins = Math.round((distanceKm / 40) * 60);
  if (mins < 60) return `≈ ${mins} min by road`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `≈ ${h} h by road` : `≈ ${h} h ${m} min by road`;
}

export default function Redistribution() {
  const { proposals, decideProposal, facilities, stockouts } = useSupply();
  const { addToast } = useUi();

  const handleShare = async (p) => {
    const travel = travelTimeLabel(p.distanceKm);
    const expiryDate = formatDate(addDays(SIM_DATE, p.sourceExpiryDays));
    const text = proposalShareText(p, travel, expiryDate);
    const result = await shareText({ title: `Transfer ${p.id} — MediStock`, text });
    if (result === 'shared') {
      addToast('Proposal shared', `${p.id} was sent from the share sheet.`, 'green');
    } else if (result === 'copied') {
      addToast('Proposal copied', `${p.id} summary copied to the clipboard.`, 'green');
    } else if (result === 'unavailable') {
      addToast('Sharing unavailable', 'This device cannot share or copy right now.', 'red');
    }
  };

  const stats = useMemo(() => {
    const pending = proposals.filter((p) => p.status === 'PENDING');
    const approved = proposals.filter((p) => p.status === 'APPROVED');
    const denied = proposals.filter((p) => p.status === 'DENIED');
    return {
      pending: pending.length,
      approved: approved.length,
      denied: denied.length,
      unitsPending: pending.reduce((s, p) => s + p.qty, 0)
    };
  }, [proposals]);

  const facilitySummary = useMemo(
    () =>
      facilities.map((f) => {
        const critical = stockouts.filter(
          (r) => r.facilityId === f.id && r.band === 'CRITICAL'
        ).length;
        const nearest = facilities
          .filter((o) => o.id !== f.id)
          .map((o) => ({ name: o.name, km: Math.round(haversineKm(f.lat, f.lng, o.lat, o.lng)) }))
          .sort((a, b) => a.km - b.km)[0];
        return { ...f, critical, nearest };
      }),
    [facilities, stockouts]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="04 · Smart Resource Redistribution"
        title="Move Surplus to Where It Runs Out"
        desc="Each proposal matches a facility facing a predicted shortage with a facility holding surplus of the same medicine — earliest-expiring surplus first, then nearest. Transfers start PENDING; an authorised pharmacist approves or denies them, and every decision is written to the audit trail."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="panel panel-corners p-4 space-y-1">
          <div className="label">Proposals Awaiting Decision</div>
          <div className="font-display text-2xl font-bold text-amber-300">{stats.pending}</div>
          <div className="text-[10px] text-slate-400">Pending approval</div>
        </div>
        <div className="panel panel-corners p-4 space-y-1">
          <div className="label">Units Awaiting Transfer</div>
          <div className="font-display text-2xl font-bold text-cyan-300">{stats.unitsPending}</div>
          <div className="text-[10px] text-slate-400">Across pending proposals</div>
        </div>
        <div className="panel panel-corners p-4 space-y-1">
          <div className="label">Transfers Approved</div>
          <div className="font-display text-2xl font-bold text-emerald-400">{stats.approved}</div>
          <div className="text-[10px] text-slate-400">Authorised and logged</div>
        </div>
        <div className="panel panel-corners p-4 space-y-1">
          <div className="label">Transfers Denied</div>
          <div className="font-display text-2xl font-bold text-rose-400">{stats.denied}</div>
          <div className="text-[10px] text-slate-400">Blocked and logged</div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="mb-3 border-b border-cyan-400/10 pb-3">
          <h2 className="text-lg font-bold text-white">Transfer Proposals</h2>
        </div>
        {proposals.length === 0 ? (
          <div className="panel flex items-center justify-center p-8 text-center font-mono text-xs text-slate-400">
            No redistribution is needed right now — no facility is short of a medicine another holds
            in surplus.
          </div>
        ) : (
          <div className="space-y-3">
            {proposals.map((p) => (
              <div key={p.id} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
                    <span className="font-bold text-white">{p.id}</span>
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${RISK_STYLES[p.urgency] || RISK_STYLES.LOW}`}
                    >
                      {p.urgency}
                    </span>
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${STATUS_STYLES[p.status] || STATUS_STYLES.PENDING}`}
                    >
                      {p.status}
                    </span>
                  </div>
                  {p.status === 'PENDING' ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => decideProposal(p.id, 'approve')}
                        className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 font-sans text-xs font-bold text-black transition hover:bg-emerald-300"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => decideProposal(p.id, 'deny')}
                        className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 font-sans text-xs font-bold text-white transition hover:bg-rose-400"
                      >
                        <X className="h-3.5 w-3.5" /> Deny
                      </button>
                      <button
                        onClick={() => handleShare(p)}
                        aria-label={`Share transfer proposal ${p.id}`}
                        className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/30 px-3 py-1.5 font-sans text-xs font-bold text-cyan-300 transition hover:bg-cyan-400/10"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono text-[10px] text-slate-500">
                      Decision recorded in the audit trail
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-base font-bold text-white">
                  <span>{p.fromFacilityName}</span>
                  <ArrowRight className="h-4 w-4 text-cyan-300" />
                  <span>{p.toFacilityName}</span>
                  <span className="font-mono text-sm font-normal text-slate-400">
                    · {p.qty} units of {p.medicineName} · {p.distanceKm} km ·{' '}
                    {travelTimeLabel(p.distanceKm)} · batch {p.sourceBatchId} (expires{' '}
                    {formatDate(addDays(SIM_DATE, p.sourceExpiryDays))})
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{p.reason}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel p-5">
        <div className="mb-3 border-b border-cyan-400/10 pb-3">
          <span className="label text-cyan-300">Facility Network</span>
          <h2 className="text-lg font-bold text-white">Facilities and Nearest Neighbours</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {facilitySummary.map((f) => (
            <div key={f.id} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                <div>
                  <div className="text-sm font-bold text-white">{f.fullName}</div>
                  <div className="font-mono text-[10px] text-slate-500">{f.type}</div>
                </div>
              </div>
              <div className="mt-3 space-y-1 font-mono text-xs text-slate-400">
                <div>
                  Nearest facility:{' '}
                  <span className="text-slate-200">
                    {f.nearest.name} ({f.nearest.km} km)
                  </span>
                </div>
                <div>
                  Critical stockouts:{' '}
                  <span className={f.critical > 0 ? 'font-bold text-rose-300' : 'text-emerald-300'}>
                    {f.critical}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
