/**
 * @file useNearestFacilities.js
 * Nearest-facility lookup for field staff: browser geolocation (asked once,
 * on tap — never on load) plus the engine's existing haversine, to list the
 * 6 facilities sorted by distance from the user. Degrades gracefully when
 * geolocation is denied or unavailable: no crash, just a note.
 */
import { useState, useCallback } from 'react';
import { haversineKm } from '../services/core.js';

/**
 * Pure helper — facilities sorted by distance from a point, nearest first.
 * Each entry gains a distanceKm field (1 decimal). Testable without a browser.
 * @param {import('../services/types.js').Facility[]} facilities
 * @param {number} lat
 * @param {number} lng
 * @returns {Array<import('../services/types.js').Facility & { distanceKm: number }>}
 */
export function sortFacilitiesByDistance(facilities, lat, lng) {
  return facilities
    .map((f) => ({
      ...f,
      distanceKm: Math.round(haversineKm(lat, lng, f.lat, f.lng) * 10) / 10
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * @param {import('../services/types.js').Facility[]} facilities
 */
export function useNearestFacilities(facilities) {
  const [status, setStatus] = useState(
    /** @type {'idle' | 'locating' | 'ready' | 'unavailable'} */ ('idle')
  );
  const [sorted, setSorted] = useState(
    /** @type {Array<import('../services/types.js').Facility & { distanceKm: number }>} */ ([])
  );
  const [error, setError] = useState(/** @type {string | null} */ (null));

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      setError('Geolocation is not available on this device.');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSorted(sortFacilitiesByDistance(facilities, pos.coords.latitude, pos.coords.longitude));
        setError(null);
        setStatus('ready');
      },
      () => {
        setStatus('unavailable');
        setError('Location unavailable — permission denied or GPS off. Distances are hidden.');
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  }, [facilities]);

  return { status, sorted, error, locate };
}
