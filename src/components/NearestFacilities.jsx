import { MapPin, Navigation, Loader2 } from 'lucide-react';
import { useSupply } from '../context/AppContext.jsx';
import { useNearestFacilities } from '../hooks/useNearestFacilities.js';

/**
 * Nearest-facility card on the Dashboard. The user taps once to share
 * their location; the 6 facilities are then sorted by the engine's
 * haversine distance, each with its live critical-stockout count. If
 * geolocation is denied or unavailable, the card says so and shows the
 * facilities without distances — never a crash, never a fake location.
 */
/** Critical-stockout count per facility, in one pass over the rows. */
function countCriticalByFacility(stockouts) {
  const counts = new Map();
  for (const r of stockouts) {
    if (r.band === 'CRITICAL') counts.set(r.facilityId, (counts.get(r.facilityId) ?? 0) + 1);
  }
  return counts;
}

export default function NearestFacilities() {
  const { facilities, stockouts } = useSupply();
  const { status, sorted, error, locate } = useNearestFacilities(facilities);

  const criticalByFacility = countCriticalByFacility(stockouts);

  const list =
    status === 'ready' ? sorted : facilities.map((facility) => ({ ...facility, distanceKm: null }));

  return (
    <section aria-label="Nearest facilities" className="panel space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-400/10 pb-3">
        <div>
          <span className="label text-cyan-300">Field Support</span>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <MapPin className="h-5 w-5 text-cyan-300" /> Nearest Facilities
          </h2>
        </div>
        {status !== 'ready' && (
          <button
            onClick={locate}
            disabled={status === 'locating'}
            className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg btn-neon px-4 py-2 font-sans text-xs font-bold text-white transition hover:bg-cyan-300 disabled:opacity-60"
          >
            {status === 'locating' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Navigation className="h-4 w-4" />
            )}
            {status === 'locating' ? 'Finding you…' : 'Use my location'}
          </button>
        )}
      </div>

      {status === 'idle' && (
        <p className="text-sm leading-relaxed text-slate-400">
          Tap “Use my location” to sort the 6 facilities by distance from you. Your location stays
          on this device — it is only used to sort this list.
        </p>
      )}
      {status === 'unavailable' && error && (
        <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200">
          {error}
        </p>
      )}

      <ul className="space-y-2">
        {list.map((f, idx) => {
          const critical = criticalByFacility.get(f.id) ?? 0;
          return (
            <li
              key={f.id}
              className="flex min-h-[48px] items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-cyan-400/10 font-mono text-xs font-bold text-cyan-300">
                {status === 'ready' ? idx + 1 : f.code}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-white">{f.fullName}</span>
                <span className="block font-mono text-[10px] text-slate-400">{f.type}</span>
              </span>
              {typeof f.distanceKm === 'number' && (
                <span className="shrink-0 font-mono text-xs font-bold text-cyan-300">
                  {f.distanceKm.toFixed(1)} km
                </span>
              )}
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ring-1 ${
                  critical > 0
                    ? 'bg-rose-500/20 text-rose-300 ring-rose-400/40'
                    : 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30'
                }`}
              >
                {critical} CRITICAL
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
