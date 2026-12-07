/**
 * @file types.js
 * Shared JSDoc typedefs for the engine's row shapes. Services reference
 * these (e.g. `@param {StockoutRow} row`) so `tsc -p jsconfig.json` checks
 * property access instead of treating rows as untyped objects.
 */

/**
 * One medicine × facility pair with its stockout forecast.
 * @typedef {object} StockoutRow
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} facilityName
 * @property {string} facilityFullName
 * @property {string} medicineName
 * @property {string} category
 * @property {number} stock
 * @property {number} avgDaily
 * @property {number} days - days of cover until stockout
 * @property {string} band - CRITICAL | HIGH | MEDIUM | LOW
 * @property {string} stockoutDate - ISO date
 * @property {number} trendPct
 * @property {number[]} history - 30-day consumption history
 * @property {number} leadTimeDays
 * @property {number} unitCost
 * @property {string} explanation
 */

/**
 * One batch at risk of expiring before it can be consumed.
 * @typedef {object} ExpiryRow
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} facilityName
 * @property {string} medicineName
 * @property {string} batchId
 * @property {number} qty
 * @property {number} expiryDays
 * @property {string} expiryDate - ISO date
 * @property {number} projectedConsumption
 * @property {number} atRiskQty
 * @property {number} wastageValue
 * @property {string} action - Redistribute | Use first (FEFO) | No action
 * @property {string} reason
 * @property {string | null} shortageFacilityName
 */

/**
 * A proposed transfer of surplus stock to a facility facing a shortage.
 * @typedef {object} ProposalRow
 * @property {string} id
 * @property {string} medicineId
 * @property {string} medicineName
 * @property {string} fromFacilityId
 * @property {string} fromFacilityName
 * @property {string} toFacilityId
 * @property {string} toFacilityName
 * @property {number} qty
 * @property {string} urgency - the destination's risk band
 * @property {number} distanceKm
 * @property {string} sourceBatchId
 * @property {number} sourceExpiryDays
 * @property {number} daysToStockout
 * @property {string} status - PENDING | APPROVED | DENIED
 * @property {string} reason
 */

/**
 * One raw inventory record (input to the engine).
 * @typedef {object} StockRecord
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {number} stock
 * @property {number[]} history - 30-day consumption history
 * @property {Array<{ batchId: string, qty: number, expiryDays: number }>} batches
 */

/**
 * One validation problem found by validateStock().
 * @typedef {object} ValidationIssue
 * @property {string} row - e.g. "FAC-A / MED-X"
 * @property {string} issue - human-readable description
 */

export {};
