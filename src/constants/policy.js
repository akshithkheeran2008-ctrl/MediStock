/**
 * @file policy.js
 * Central, immutable policy values for MediStock's deterministic engine.
 * Keeping thresholds and bounds here prevents the same operational rule from
 * drifting between services, pages, tests, and documentation.
 */

export const ENGINE_POLICY = Object.freeze({
  historyDays: 30,
  trendWindowDays: 7,
  expiryWindowDays: 30,
  donorBufferDays: 30,
  procurementBufferDays: 14,
  travelSpeedKmh: 40,
  // 95% in-stock service level for safety stock: z * sigma_daily * sqrt(lead time).
  safetyStockZ: 1.65,
  earthRadiusKm: 6371
});

export const RISK_BAND_LIMITS = Object.freeze({
  CRITICAL: 5,
  HIGH: 10,
  MEDIUM: 20
});

export const INPUT_BOUNDS = Object.freeze({
  maxObjectDepth: 8,
  maxSearchLength: 200,
  maxIdentifierLength: 64,
  maxStockQuantity: 1000000,
  maxBatchQuantity: 1000000,
  maxDailyConsumption: 100000,
  maxHistoryLength: 366,
  maxExpiryDays: 3650,
  maxLeadTimeDays: 365,
  maxUnitCost: 10000000,
  minLatitude: -90,
  maxLatitude: 90,
  minLongitude: -180,
  maxLongitude: 180
});
