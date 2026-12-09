/**
 * @file core.js
 * Shared helpers for the MediStock engine. All dates are relative to a fixed
 * simulated "today" so every number the platform shows is deterministic and
 * reproducible in headless checks.
 */
import { FACILITIES, MEDICINES } from '../data/index.js';
import { ENGINE_POLICY, RISK_BAND_LIMITS } from '../constants/policy.js';
import { validateInventoryDataset } from '../security/validators.js';

export const SIM_DATE = '2026-12-07';
export const SIM_DATE_LABEL = '7 Dec 2026';

// Risk bands are centralized in constants/policy.js:
// CRITICAL: 5 days of stock or less. HIGH: 10 days or less.
// MEDIUM: 20 days or less. LOW: more than 20 days.
export const RISK_BANDS = RISK_BAND_LIMITS;

/**
 * @param {number} days
 * @returns {import('./types.js').RiskBand}
 */
export function riskBand(days) {
  if (!Number.isFinite(days)) return days === Infinity ? 'LOW' : 'CRITICAL';
  if (days <= RISK_BANDS.CRITICAL) return 'CRITICAL';
  if (days <= RISK_BANDS.HIGH) return 'HIGH';
  if (days <= RISK_BANDS.MEDIUM) return 'MEDIUM';
  return 'LOW';
}

/**
 * @param {number} stock
 * @param {number} avgDaily
 * @returns {number}
 */
export function daysToStockout(stock, avgDaily) {
  // Defensive: invalid or negative stock is treated as empty, never as
  // negative cover. Zero/invalid consumption means no forecastable depletion.
  const safeStock = Number.isFinite(stock) ? Math.max(0, stock) : 0;
  if (!Number.isFinite(avgDaily) || avgDaily <= 0) return Infinity;
  return safeStock / avgDaily;
}

/**
 * Validate raw inventory records before the engine runs. Returns one issue
 * per problem found (empty list = clean). The detailed schema, bounds, and
 * cross-reference checks live in src/security/validators.js.
 * @param {unknown} stock
 * @returns {import('./types.js').ValidationIssue[]}
 */
export function validateStock(stock) {
  return validateInventoryDataset(stock, FACILITIES, MEDICINES);
}

/**
 * Mean of finite values only. Invalid entries are ignored rather than
 * poisoning every downstream forecast with NaN.
 * @param {number[]} values
 * @returns {number}
 */
export function mean(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * Population standard deviation of finite values (daily demand variability).
 * @param {number[]} values
 * @returns {number}
 */
export function stdDev(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const avg = mean(values);
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (Number.isFinite(value)) {
      sum += (value - avg) ** 2;
      count += 1;
    }
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

/**
 * Safety stock for demand variability over the replenishment lead time:
 * z * sigma_daily * sqrt(leadTimeDays), rounded up to whole units.
 * @param {number[]} history
 * @param {number} leadTimeDays
 * @returns {number}
 */
export function safetyStockUnits(history, leadTimeDays) {
  const lead = Number.isFinite(leadTimeDays) ? Math.max(0, leadTimeDays) : 0;
  return Math.ceil(ENGINE_POLICY.safetyStockZ * stdDev(history) * Math.sqrt(lead));
}

/**
 * Estimated road transport time in hours at the policy travel speed.
 * @param {number} distanceKm
 * @returns {number}
 */
export function transportHours(distanceKm) {
  const km = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  return Math.round((km / ENGINE_POLICY.travelSpeedKmh) * 10) / 10;
}

// Date helpers — ISO 'YYYY-MM-DD' in, ISO out. Pure string math, no timezone.
/**
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addDays(isoDate, days) {
  const safeDays = Number.isFinite(days) ? Math.trunc(days) : 0;
  const [y = 1970, m = 1, d = 1] = String(isoDate).split('-').map(Number);
  const t = Date.UTC(y, m - 1, d) + safeDays * 86400000;
  const dt = new Date(t);
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDate(isoDate) {
  const [y = 1970, m = 1, d = 1] = String(isoDate).split('-').map(Number);
  return `${d} ${MONTHS[m - 1] ?? 'Jan'} ${y}`;
}

// Great-circle distance in km between two lat/lng points.
/**
 * @param {number} lat1
 * @param {number} lng1
 * @param {number} lat2
 * @param {number} lng2
 * @returns {number}
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return 0;
  const R = ENGINE_POLICY.earthRadiusKm;
  /** @param {number} deg */
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

// One shared formatter: constructing Intl.NumberFormat per call is slow
// and inr() runs for every money figure on every page.
const INR_FORMAT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

/**
 * @param {number} n
 * @returns {string}
 */
export function inr(n) {
  return INR_FORMAT.format(Number.isFinite(n) ? n : 0);
}

/**
 * Display-only travel estimate using the centralized rural-road speed policy.
 * The engine's matching logic is untouched — this only surfaces the
 * transport constraint a proposal already carries (distanceKm).
 */
/**
 * @param {number} distanceKm
 * @returns {string}
 */
export function travelTimeLabel(distanceKm) {
  const safeDistance = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  const mins = Math.round((safeDistance / ENGINE_POLICY.travelSpeedKmh) * 60);
  if (mins < 60) return `≈ ${mins} min by road`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `≈ ${h} h by road` : `≈ ${h} h ${m} min by road`;
}

// Deterministic PRNG (mulberry32) — simulated data must be identical on every load.
/**
 * @param {number} seed
 * @returns {() => number}
 */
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
