/**
 * @file types.js
 * Shared JSDoc contracts for MediStock's domain layer.
 *
 * The application intentionally remains JavaScript, but these contracts are
 * checked with TypeScript's strict null/indexed-access settings for the
 * data, services, security, constants, utils, and hooks layers. UI code can
 * consume the same contracts without a framework or language migration.
 */

/** @typedef {'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'} RiskBand */
/** @typedef {'PENDING' | 'APPROVED' | 'DENIED'} ProposalStatus */
/** @typedef {'approve' | 'deny'} TransferDecision */
/** @typedef {'Redistribute' | 'Use first (FEFO)' | 'No action'} ExpiryAction */

/**
 * Structured validation result. Callers must inspect `ok` before using
 * `value`; failures carry a safe, user-presentable message.
 * @template T
 * @typedef {{ ok: true, value: T } | { ok: false, error: string }} ValidationResult
 */

/**
 * @typedef {object} Facility
 * @property {string} id
 * @property {string} code
 * @property {string} name
 * @property {string} fullName
 * @property {string} type
 * @property {number} lat
 * @property {number} lng
 * @property {string} [shortName] - optional spoken alias (chatbot matching)
 */

/**
 * @typedef {object} Medicine
 * @property {string} id
 * @property {string} code
 * @property {string} name
 * @property {string} category
 * @property {number} unitCost
 * @property {number} leadTimeDays
 */

/**
 * @typedef {object} InventoryBatch
 * @property {string} batchId
 * @property {number} qty
 * @property {number} expiryDays
 */

/**
 * One raw inventory record (input to the engine).
 * @typedef {object} StockRecord
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {number} stock
 * @property {number[]} history - daily consumption history
 * @property {InventoryBatch[]} batches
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
 * @property {RiskBand} band
 * @property {string} stockoutDate - ISO date
 * @property {number} trendPct
 * @property {number[]} history
 * @property {number} leadTimeDays
 * @property {number} demandStdDev - daily demand variability (population std dev)
 * @property {number} safetyStock - z * sigma * sqrt(lead time), whole units
 * @property {number} reorderPoint - lead-time demand + safety stock
 * @property {boolean} belowReorderPoint
 * @property {number} forecastDaily - Holt forecast demand/day, next 7 days
 * @property {number} forecastTrendPerDay
 * @property {number} forecastHoldoutMae - measured last-7-days holdout MAE
 * @property {number} forecastNaiveMae - naive-mean baseline holdout MAE
 * @property {number} unitCost
 * @property {string} explanation
 */

/**
 * One batch expiring inside the policy window.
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
 * @property {ExpiryAction} action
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
 * @property {RiskBand} urgency - the destination's risk band
 * @property {number} distanceKm
 * @property {string} sourceBatchId
 * @property {number} sourceExpiryDays
 * @property {number} daysToStockout
 * @property {number} transportHours - estimated road time at policy speed
 * @property {boolean} arrivesBeforeStockout
 * @property {'FEASIBLE' | 'LATE'} feasibility - LATE = arrival after stockout
 * @property {number} arrivalMarginHours - hours to spare (negative = late)
 * @property {number} destinationDaysAfter - destination cover after transfer
 * @property {number} safetyStock - destination safety stock (units)
 * @property {number} reorderPoint - destination reorder point (units)
 * @property {ProposalStatus} status
 * @property {string} reason
 */

/**
 * @typedef {object} ProcurementRow
 * @property {string} facilityId
 * @property {string} medicineId
 * @property {string} facilityName
 * @property {string} medicineName
 * @property {number} qty
 * @property {number} unitCost
 * @property {number} totalCost
 * @property {number} leadTimeDays
 * @property {string} stockoutDate
 * @property {string} arrivalDate
 * @property {boolean} arrivesAfterStockout
 * @property {number} safetyStock
 * @property {number} reorderPoint
 * @property {boolean} belowReorderPoint
 * @property {number} forecastDaily - Holt forecast demand/day, next 7 days
 * @property {number} forecastTrendPerDay
 * @property {number} forecastHoldoutMae - measured last-7-days holdout MAE
 * @property {number} forecastNaiveMae - naive-mean baseline holdout MAE
 * @property {number} stockoutGapDays - days stocked out before arrival (0 if none)
 * @property {number} daysToStockout
 * @property {RiskBand} band
 * @property {string} reason
 */

/**
 * @typedef {object} DecisionCard
 * @property {string} id
 * @property {'stockout' | 'proposal' | 'expiry' | 'procurement'} kind
 * @property {RiskBand} level
 * @property {string} title
 * @property {string} summary
 * @property {string[]} why
 * @property {string[]} affected
 * @property {string} action
 */

/**
 * @typedef {object} AuditEntryFields
 * @property {string} id
 * @property {number} ts
 * @property {string} actor
 * @property {string} action
 * @property {string} target
 * @property {string} type
 */

/**
 * @typedef {AuditEntryFields & { prevHash: string, hash: string }} AuditEntry
 */

/**
 * @typedef {object} AuditVerification
 * @property {boolean} intact
 * @property {number} brokenIndex
 * @property {string | null} reason
 */

/**
 * One validation problem found while checking an inventory dataset.
 * @typedef {object} ValidationIssue
 * @property {string} row - e.g. "FAC-A / MED-X"
 * @property {string} issue - human-readable description
 */

/**
 * @typedef {object} AnalysisKpis
 * @property {number} predictedStockouts
 * @property {number} criticalCount
 * @property {number} expiringSoon
 * @property {number} wastageValue
 * @property {number} transfersProposed
 * @property {number} procurementNeeded
 * @property {number} totalProcurementCost
 * @property {number} totalPairs
 */

/**
 * One FEFO batch movement inside an executed transfer.
 * @typedef {object} TransferAllocation
 * @property {string} sourceBatchId
 * @property {string} receiverBatchId
 * @property {number} qty
 * @property {number} expiryDays
 */

/**
 * Structured result of an atomic transfer execution attempt. On failure,
 * `stock` is the original inventory reference, unchanged.
 * @typedef {object} TransferResult
 * @property {boolean} ok
 * @property {string} code
 * @property {string | null} error
 * @property {StockRecord[]} stock
 * @property {ProposalRow} [proposal]
 * @property {TransferAllocation[]} allocations
 * @property {string[]} [executedIds]
 * @property {{ actor: string, action: string, target: string, type: string } | null} audit
 */

/**
 * Complete deterministic engine snapshot consumed by the UI.
 * @typedef {object} AnalysisResult
 * @property {StockoutRow[]} stockouts
 * @property {ExpiryRow[]} expiry
 * @property {ProposalRow[]} proposals
 * @property {ProcurementRow[]} procurement
 * @property {DecisionCard[]} decisions
 * @property {AuditEntry[]} auditLog
 * @property {ValidationIssue[]} validationIssues
 * @property {AnalysisKpis} kpis
 */

/**
 * Engine snapshot plus reference data consumed by the deterministic
 * chatbot. Structurally a subset of AnalysisResult + facilities/medicines,
 * so the supply context can be passed directly.
 * @typedef {object} ChatData
 * @property {StockoutRow[]} stockouts
 * @property {ExpiryRow[]} expiry
 * @property {ProposalRow[]} proposals
 * @property {ProcurementRow[]} procurement
 * @property {AnalysisKpis} kpis
 * @property {Facility[]} facilities
 * @property {Medicine[]} medicines
 */

/**
 * Optional-backend wire contracts (backend/server.js + backend/db.js).
 * The client is inert unless VITE_API_URL is configured; these describe
 * exactly what the server sends, nothing more.
 */

/** @typedef {'admin' | 'operator' | 'viewer'} ApiRole */

/**
 * @typedef {object} ApiHealth
 * @property {true} ok
 * @property {string} service
 * @property {string} data
 */

/**
 * @typedef {object} ApiUser
 * @property {string} username
 * @property {ApiRole} role
 */

/**
 * @typedef {object} ApiLoginResult
 * @property {string} token
 * @property {ApiUser} user
 */

/** @typedef {{ ok: true }} ApiLogoutResult */

/**
 * One persisted transfer row (GET /api/transfers). Decided rows carry the
 * actor/timestamp; pending rows have nulls there.
 * @typedef {object} ApiTransfer
 * @property {string} id
 * @property {string} medicineId
 * @property {string} medicineName
 * @property {string} fromFacilityId
 * @property {string} toFacilityId
 * @property {number} qty
 * @property {RiskBand} urgency
 * @property {number} distanceKm
 * @property {string} sourceBatchId
 * @property {string} reason
 * @property {ProposalStatus} status
 * @property {string | null} decidedBy
 * @property {string | null} decidedAt
 */

/**
 * One FEFO allocation as persisted by the backend (batchId, unlike the
 * in-browser engine's source/receiver batch pair).
 * @typedef {object} ApiTransferAllocation
 * @property {string} batchId
 * @property {number} qty
 * @property {number} expiryDays
 */

/**
 * @typedef {object} ApiTransferDecisionResult
 * @property {string} id
 * @property {'APPROVED' | 'DENIED'} status
 * @property {ApiTransferAllocation[]} [allocations] - approvals only
 * @property {string} auditHash
 */

/** @typedef {{ inventory: StockRecord[] }} ApiInventoryResult */
/** @typedef {{ transfers: ApiTransfer[] }} ApiTransfersResult */

export {};
