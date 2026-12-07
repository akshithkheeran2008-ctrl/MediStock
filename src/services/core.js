/**
 * @file core.js
 * Shared helpers for the MediStock engine. All dates are relative to a fixed
 * simulated "today" so every number the platform shows is deterministic and
 * reproducible in headless checks.
 */
import { facilityById, medicineById } from '../data/index.js';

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
  // Defensive: a negative stock record is treated as empty, never as
  // negative cover. Zero consumption means the stock never runs out.
  const safeStock = Math.max(0, stock);
  if (avgDaily <= 0) return Infinity;
  return safeStock / avgDaily;
}

/**
 * Validate raw inventory records before the engine runs. Returns one issue
 * per problem found (empty list = clean). The engine itself is defensive
 * (unknown facilities are skipped, bad numbers are clamped), but callers
 * that load new data should surface these instead of silently accepting them.
 * @param {import('./types.js').StockRecord[]} stock
 * @returns {import('./types.js').ValidationIssue[]}
 */
export function validateStock(stock) {
  const issues = [];
  if (!Array.isArray(stock)) return [{ row: '-', issue: 'Inventory data is not an array.' }];
  const seen = new Set();
  for (const s of stock) {
    const row = `${s.facilityId || '?'} / ${s.medicineId || '?'}`;
    if (!s.facilityId || !s.medicineId) {
      issues.push({ row, issue: 'Missing facility or medicine id.' });
      continue;
    }
    const key = `${s.facilityId}|${s.medicineId}`;
    if (seen.has(key)) issues.push({ row, issue: 'Duplicate facility × medicine record.' });
    seen.add(key);
    if (!facilityById(s.facilityId)) issues.push({ row, issue: 'Unknown facility id.' });
    if (!medicineById(s.medicineId)) issues.push({ row, issue: 'Unknown medicine id.' });
    if (typeof s.stock !== 'number' || Number.isNaN(s.stock)) {
      issues.push({ row, issue: 'Stock is not a number.' });
    } else if (s.stock < 0) {
      issues.push({ row, issue: `Negative stock (${s.stock}) — treated as 0.` });
    }
    if (!Array.isArray(s.history) || s.history.length === 0) {
      issues.push({ row, issue: 'Empty consumption history — no forecast possible.' });
    } else if (s.history.some((v) => typeof v !== 'number' || v < 0)) {
      issues.push({ row, issue: 'Consumption history contains a negative value.' });
    }
    if (Array.isArray(s.batches)) {
      for (const b of s.batches) {
        if (b.qty < 0) issues.push({ row, issue: `Batch ${b.batchId} has negative qty.` });
        if (b.expiryDays < 0) {
          issues.push({ row, issue: `Batch ${b.batchId} has negative expiryDays.` });
        }
      }
    }
  }
  return issues;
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
