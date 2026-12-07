/**
 * @file core.js
 * Shared helpers for the MediStock engine. All dates are relative to a fixed
 * simulated "today" so every number the platform shows is deterministic and
 * reproducible in headless checks.
 */

export const SIM_DATE = '2026-12-07';
export const SIM_DATE_LABEL = '7 Dec 2026';

// Risk bands — documented here and used by every page.
// CRITICAL: 5 days of stock or less. HIGH: 10 days or less.
// MEDIUM: 20 days or less. LOW: more than 20 days.
export const RISK_BANDS = { CRITICAL: 5, HIGH: 10, MEDIUM: 20 };

export function riskBand(days) {
  if (days <= RISK_BANDS.CRITICAL) return 'CRITICAL';
  if (days <= RISK_BANDS.HIGH) return 'HIGH';
  if (days <= RISK_BANDS.MEDIUM) return 'MEDIUM';
  return 'LOW';
}

export function daysToStockout(stock, avgDaily) {
  if (avgDaily <= 0) return Infinity;
  return stock / avgDaily;
}

export function mean(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

// Date helpers — ISO 'YYYY-MM-DD' in, ISO out. Pure string math, no timezone.
export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 86400000;
  const dt = new Date(t);
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function daysBetween(fromIso, toIso) {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// Great-circle distance in km between two lat/lng points.
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function inr(n) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(n);
}

/**
 * Display-only travel estimate for a rural road trip (40 km/h average).
 * The engine's matching logic is untouched — this only surfaces the
 * transport constraint a proposal already carries (distanceKm).
 */
export function travelTimeLabel(distanceKm) {
  const mins = Math.round((distanceKm / 40) * 60);
  if (mins < 60) return `≈ ${mins} min by road`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `≈ ${h} h by road` : `≈ ${h} h ${m} min by road`;
}

// Deterministic PRNG (mulberry32) — simulated data must be identical on every load.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
