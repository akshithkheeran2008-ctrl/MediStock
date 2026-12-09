/**
 * @file validators.js
 * Boundary validation for untrusted or externally supplied values.
 *
 * MediStock's shipped dataset is local and simulated, but the engine should
 * not silently accept malformed records if data later comes from an import,
 * API, or form. Validators return structured results and safe messages;
 * they never expose stack traces or mutate their input.
 */
import { INPUT_BOUNDS } from '../constants/policy.js';
import { sanitizeInput } from '../utils/sanitize.js';

const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively detect prototype-polluting keys in an unknown payload.
 * Cycles and excessive nesting are treated as unsafe.
 * @param {unknown} payload
 * @param {number} [depth]
 * @param {WeakSet<object>} [seen]
 * @returns {boolean}
 */
export function hasPrototypePollutionKey(payload, depth = 0, seen = new WeakSet()) {
  if (depth > INPUT_BOUNDS.maxObjectDepth) return true;
  if (typeof payload !== 'object' || payload === null) return false;
  if (seen.has(payload)) return true;
  seen.add(payload);

  try {
    if (Array.isArray(payload)) {
      return payload.some((item) => hasPrototypePollutionKey(item, depth + 1, seen));
    }

    for (const key of Reflect.ownKeys(payload)) {
      if (typeof key === 'string' && POLLUTION_KEYS.has(key)) return true;
      const value = /** @type {Record<PropertyKey, unknown>} */ (payload)[key];
      if (hasPrototypePollutionKey(value, depth + 1, seen)) return true;
    }
    return false;
  } finally {
    seen.delete(payload);
  }
}

/**
 * Validate a finite number inside explicit bounds.
 * @param {unknown} value
 * @param {{ label: string, min: number, max: number, integer?: boolean }} options
 * @returns {import('../services/types.js').ValidationResult<number>}
 */
export function validateBoundedNumber(value, { label, min, max, integer = false }) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, error: `${label} must be a finite number.` };
  }
  if (integer && !Number.isInteger(value)) {
    return { ok: false, error: `${label} must be a whole number.` };
  }
  if (value < min || value > max) {
    return { ok: false, error: `${label} must be between ${min} and ${max}.` };
  }
  return { ok: true, value };
}

/**
 * Validate a compact domain identifier such as FAC-A, MED-X, or BX-101.
 * @param {unknown} value
 * @param {string} label
 * @returns {import('../services/types.js').ValidationResult<string>}
 */
export function validateSafeIdentifier(value, label) {
  if (typeof value !== 'string') {
    return { ok: false, error: `${label} must be a string identifier.` };
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > INPUT_BOUNDS.maxIdentifierLength ||
    !IDENTIFIER_PATTERN.test(trimmed)
  ) {
    return { ok: false, error: `${label} contains unsupported characters or is too long.` };
  }
  return { ok: true, value: trimmed };
}

/**
 * Normalize a search query for filtering. Hostile markup is neutralized by
 * the existing sanitizer; control characters and excessive length are cut.
 * @param {unknown} raw
 * @returns {import('../services/types.js').ValidationResult<string>}
 */
export function validateSearchQuery(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Search query must be text.' };
  }
  const withoutControls = [...raw]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127 ? ' ' : character;
    })
    .join('');
  return {
    ok: true,
    value: sanitizeInput(withoutControls, INPUT_BOUNDS.maxSearchLength)
  };
}

/**
 * @param {unknown} value
 * @returns {import('../services/types.js').ValidationResult<import('../services/types.js').TransferDecision>}
 */
export function validateTransferDecision(value) {
  if (value === 'approve' || value === 'deny') return { ok: true, value };
  return { ok: false, error: 'Transfer decision must be approve or deny.' };
}

/**
 * Validate a proposed transfer quantity against the donor's available stock.
 * @param {unknown} value
 * @param {unknown} maxAvailable
 * @returns {import('../services/types.js').ValidationResult<number>}
 */
export function validateTransferQuantity(value, maxAvailable) {
  const available = validateBoundedNumber(maxAvailable, {
    label: 'Available quantity',
    min: 0,
    max: INPUT_BOUNDS.maxStockQuantity,
    integer: true
  });
  if (!available.ok) return available;
  return validateBoundedNumber(value, {
    label: 'Transfer quantity',
    min: available.value > 0 ? 1 : 0,
    max: available.value,
    integer: true
  });
}

/**
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @param {string} row
 * @param {string} issue
 */
function addIssue(issues, row, issue) {
  issues.push({ row, issue });
}

/**
 * @param {unknown} value
 * @param {string} label
 * @param {string} row
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {string | null}
 */
function checkedText(value, label, row, issues) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    addIssue(issues, row, `${label} is missing.`);
    return null;
  }
  return value.trim();
}

/**
 * @param {unknown} facilities
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {Set<string>}
 */
function validateFacilities(facilities, issues) {
  const facilityIds = new Set();
  if (!Array.isArray(facilities)) {
    addIssue(issues, '-', 'Facilities data is not an array.');
    return facilityIds;
  }

  for (const facility of facilities) {
    if (!isRecord(facility)) {
      addIssue(issues, '-', 'Facility record is not an object.');
      continue;
    }
    const id = validateSafeIdentifier(facility.id, 'Facility id');
    const row = id.ok ? id.value : '?';
    if (!id.ok) addIssue(issues, row, id.error);
    else if (facilityIds.has(id.value)) addIssue(issues, row, 'Duplicate facility id.');
    else facilityIds.add(id.value);

    checkedText(facility.code, 'Facility code', row, issues);
    checkedText(facility.name, 'Facility name', row, issues);
    checkedText(facility.fullName, 'Facility full name', row, issues);
    checkedText(facility.type, 'Facility type', row, issues);

    const lat = validateBoundedNumber(facility.lat, {
      label: 'Facility latitude',
      min: INPUT_BOUNDS.minLatitude,
      max: INPUT_BOUNDS.maxLatitude
    });
    if (!lat.ok) addIssue(issues, row, lat.error);
    const lng = validateBoundedNumber(facility.lng, {
      label: 'Facility longitude',
      min: INPUT_BOUNDS.minLongitude,
      max: INPUT_BOUNDS.maxLongitude
    });
    if (!lng.ok) addIssue(issues, row, lng.error);
  }
  return facilityIds;
}

/**
 * @param {unknown} medicines
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {Set<string>}
 */
function validateMedicines(medicines, issues) {
  const medicineIds = new Set();
  if (!Array.isArray(medicines)) {
    addIssue(issues, '-', 'Medicines data is not an array.');
    return medicineIds;
  }

  for (const medicine of medicines) {
    if (!isRecord(medicine)) {
      addIssue(issues, '-', 'Medicine record is not an object.');
      continue;
    }
    const id = validateSafeIdentifier(medicine.id, 'Medicine id');
    const row = id.ok ? id.value : '?';
    if (!id.ok) addIssue(issues, row, id.error);
    else if (medicineIds.has(id.value)) addIssue(issues, row, 'Duplicate medicine id.');
    else medicineIds.add(id.value);

    checkedText(medicine.code, 'Medicine code', row, issues);
    checkedText(medicine.name, 'Medicine name', row, issues);
    checkedText(medicine.category, 'Medicine category', row, issues);

    const unitCost = validateBoundedNumber(medicine.unitCost, {
      label: 'Medicine unit cost',
      min: 0,
      max: INPUT_BOUNDS.maxUnitCost
    });
    if (!unitCost.ok) addIssue(issues, row, unitCost.error);
    const leadTime = validateBoundedNumber(medicine.leadTimeDays, {
      label: 'Medicine lead time',
      min: 0,
      max: INPUT_BOUNDS.maxLeadTimeDays,
      integer: true
    });
    if (!leadTime.ok) addIssue(issues, row, leadTime.error);
  }
  return medicineIds;
}

/**
 * @param {unknown} history
 * @param {string} row
 * @param {import('../services/types.js').ValidationIssue[]} issues
 */
function validateHistory(history, row, issues) {
  if (!Array.isArray(history) || history.length === 0) {
    addIssue(issues, row, 'Empty consumption history — no forecast possible.');
    return;
  }
  if (history.length > INPUT_BOUNDS.maxHistoryLength) {
    addIssue(issues, row, 'Consumption history is longer than the supported bound.');
  }
  const invalid = history.some(
    (value) =>
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > INPUT_BOUNDS.maxDailyConsumption
  );
  if (invalid) addIssue(issues, row, 'Consumption history contains an invalid or negative value.');
}

/**
 * @param {Record<string, unknown>} batch
 * @param {string} row
 * @param {Set<string>} seenBatches
 * @param {import('../services/types.js').ValidationIssue[]} issues
 */
function validateBatchId(batch, row, seenBatches, issues) {
  const batchId = validateSafeIdentifier(batch.batchId, 'Batch id');
  if (!batchId.ok) addIssue(issues, row, 'Batch id is missing or invalid.');
  else if (seenBatches.has(batchId.value)) {
    addIssue(issues, row, `Duplicate batch id ${batchId.value}.`);
  } else seenBatches.add(batchId.value);
}

/**
 * @param {Record<string, unknown>} batch
 * @param {string} row
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @param {{ field: string, label: string, max: number }} options
 * @returns {import('../services/types.js').ValidationResult<number>}
 */
function validateBatchField(batch, row, issues, { field, label, max }) {
  const result = validateBoundedNumber(batch[field], { label, min: 0, max });
  if (!result.ok) {
    const value = batch[field];
    addIssue(
      issues,
      row,
      typeof value === 'number' && value < 0
        ? `Batch ${String(batch.batchId)} has negative ${field}.`
        : result.error
    );
  }
  return result;
}

/**
 * Validate one stock record's facility/medicine references and pair
 * uniqueness, in the original issue order. Returns the display row label.
 * @param {Record<string, unknown>} record
 * @param {{ facilities: unknown, medicines: unknown, facilityIds: Set<string>, medicineIds: Set<string>, seenPairs: Set<string> }} refs
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {string}
 */
function validateRecordRefs(record, refs, issues) {
  const { facilities, medicines, facilityIds, medicineIds, seenPairs } = refs;
  const facilityId = validateSafeIdentifier(record.facilityId, 'Facility id');
  const medicineId = validateSafeIdentifier(record.medicineId, 'Medicine id');
  const row = `${facilityId.ok ? facilityId.value : '?'} / ${medicineId.ok ? medicineId.value : '?'}`;

  if (!facilityId.ok) addIssue(issues, row, 'Missing or invalid facility id.');
  else if (Array.isArray(facilities) && !facilityIds.has(facilityId.value)) {
    addIssue(issues, row, 'Unknown facility id.');
  }
  if (!medicineId.ok) addIssue(issues, row, 'Missing or invalid medicine id.');
  else if (Array.isArray(medicines) && !medicineIds.has(medicineId.value)) {
    addIssue(issues, row, 'Unknown medicine id.');
  }

  if (facilityId.ok && medicineId.ok) {
    const pair = `${facilityId.value}|${medicineId.value}`;
    if (seenPairs.has(pair)) addIssue(issues, row, 'Duplicate facility × medicine record.');
    seenPairs.add(pair);
  }
  return row;
}

/**
 * @param {Record<string, unknown>} record
 * @param {string} row
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {import('../services/types.js').ValidationResult<number>}
 */
function validateStockQuantity(record, row, issues) {
  const stockQty = validateBoundedNumber(record.stock, {
    label: 'Stock',
    min: 0,
    max: INPUT_BOUNDS.maxStockQuantity
  });
  if (!stockQty.ok) {
    addIssue(
      issues,
      row,
      typeof record.stock === 'number' && record.stock < 0
        ? `Negative stock (${record.stock}) — treated as 0.`
        : stockQty.error
    );
  }
  return stockQty;
}

/**
 * @param {unknown} batches
 * @param {string} row
 * @param {Set<string>} seenBatches
 * @param {import('../services/types.js').ValidationIssue[]} issues
 * @returns {number | null} reliable batch total, or null when it cannot be trusted
 */
function validateBatches(batches, row, seenBatches, issues) {
  if (!Array.isArray(batches)) {
    addIssue(issues, row, 'Batch list is missing.');
    return null;
  }

  let total = 0;
  let reliable = true;
  for (const batch of batches) {
    if (!isRecord(batch)) {
      addIssue(issues, row, 'Batch record is not an object.');
      reliable = false;
      continue;
    }

    validateBatchId(batch, row, seenBatches, issues);

    const qty = validateBatchField(batch, row, issues, {
      field: 'qty',
      label: 'Batch quantity',
      max: INPUT_BOUNDS.maxBatchQuantity
    });
    if (!qty.ok) reliable = false;
    else total += qty.value;

    validateBatchField(batch, row, issues, {
      field: 'expiryDays',
      label: 'Batch expiryDays',
      max: INPUT_BOUNDS.maxExpiryDays
    });
  }
  return reliable ? total : null;
}

/**
 * Validate the complete inventory dataset, including cross-references and
 * the invariant that batch quantities compose each stock record.
 * @param {unknown} stock
 * @param {unknown} facilities
 * @param {unknown} medicines
 * @returns {import('../services/types.js').ValidationIssue[]}
 */
export function validateInventoryDataset(stock, facilities, medicines) {
  /** @type {import('../services/types.js').ValidationIssue[]} */
  const issues = [];

  if (hasPrototypePollutionKey({ stock, facilities, medicines })) {
    addIssue(issues, '-', 'Inventory payload contains an unsafe object key or cycle.');
  }

  const facilityIds = validateFacilities(facilities, issues);
  const medicineIds = validateMedicines(medicines, issues);
  if (!Array.isArray(stock)) {
    addIssue(issues, '-', 'Inventory data is not an array.');
    return issues;
  }

  const seenPairs = new Set();
  const seenBatches = new Set();
  for (const record of stock) {
    if (!isRecord(record)) {
      addIssue(issues, '? / ?', 'Stock record is not an object.');
      continue;
    }

    const row = validateRecordRefs(
      record,
      { facilities, medicines, facilityIds, medicineIds, seenPairs },
      issues
    );
    const stockQty = validateStockQuantity(record, row, issues);

    validateHistory(record.history, row, issues);
    const batchTotal = validateBatches(record.batches, row, seenBatches, issues);
    if (stockQty.ok && batchTotal !== null && Math.abs(batchTotal - stockQty.value) > 0.001) {
      addIssue(
        issues,
        row,
        `Batch quantities total ${batchTotal}, which does not match stock ${stockQty.value}.`
      );
    }
  }

  return issues;
}
