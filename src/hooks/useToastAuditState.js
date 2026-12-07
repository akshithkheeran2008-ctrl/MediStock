import { useState } from 'react';
import { appendEntry, verifyChain } from '../services/audit';
import { TIMEOUTS } from '../constants';

/**
 * Manages toast notifications and the tamper-evident audit trail.
 * The audit log is seeded with the engine's hash-chained decision log and
 * every new entry is appended through the same hash chain.
 * @param {Array<any>} initialAuditLogs - Engine-built audit entries to seed the log
 */
export function useToastAuditState(initialAuditLogs) {
  const [toasts, setToasts] = useState(/** @type {any[]} */ ([]));
  const [auditLogs, setAuditLogs] = useState(initialAuditLogs);

  const addToast = (title, body, tone = 'cyan') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    setToasts((prev) => [...prev, { id, title, body, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TIMEOUTS.TOAST_AUTO_DISMISS_MS);
  };

  const logAudit = (actor, action, target, type = 'human') => {
    const ts = Date.now();
    setAuditLogs((prev) =>
      appendEntry(prev, {
        id: `MS-${String(prev.length + 1).padStart(4, '0')}`,
        ts,
        actor,
        action,
        target,
        type
      })
    );
  };

  const verifyLedger = () => {
    const result = verifyChain(auditLogs);
    if (result.intact) {
      addToast(
        'Ledger Verified',
        `All ${auditLogs.length} audit entries re-verified — every hash matches and every link holds.`,
        'green'
      );
    } else {
      addToast('Ledger Broken', result.reason || 'Hash chain verification failed.', 'red');
    }
    return result;
  };

  const simulateTamper = () => {
    setAuditLogs((prev) =>
      prev.map((entry, i) =>
        i === 2 ? { ...entry, action: '[TAMPERED] Altered audit entry' } : entry
      )
    );
    addToast(
      'Tamper Simulated',
      'Audit entry #3 was altered without re-hashing. Run Verify Chain to see the break.',
      'red'
    );
  };

  return {
    toasts,
    setToasts,
    addToast,
    auditLogs,
    setAuditLogs,
    logAudit,
    verifyLedger,
    simulateTamper
  };
}
