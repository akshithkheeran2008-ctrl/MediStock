/**
 * @file share.js
 * Share a transfer proposal (or any text) from a phone: navigator.share
 * when the browser offers it, clipboard copy when it does not. Returns
 * 'shared' | 'copied' | 'unavailable' so callers can toast the outcome.
 * Pure logic over navigator — unit-tested with stubbed globals.
 */
export async function shareText({ title, text }) {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title, text });
      return 'shared';
    } catch (err) {
      // User cancelled the share sheet — not an error, and not a copy.
      if (err && /** @type {any} */ (err).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    /* clipboard unavailable — fall through to unavailable */
  }
  return 'unavailable';
}

/** One-line summary of a transfer proposal, used for share + clipboard. */
export function proposalShareText(p, travelLabel, expiryDate) {
  return (
    `MediStock transfer ${p.id}: ${p.qty} units of ${p.medicineName} from ` +
    `${p.fromFacilityName} to ${p.toFacilityName} (${p.distanceKm} km, ${travelLabel}). ` +
    `Batch ${p.sourceBatchId}, expires ${expiryDate}. ${p.reason}`
  );
}
