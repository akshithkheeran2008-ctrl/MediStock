/**
 * @file useOnlineStatus.js
 * Tracks navigator.onLine via the browser's online/offline events.
 * All MediStock data is local and simulated, so the app keeps working
 * offline — the Header just shows an "Offline" pill so field staff know
 * they are looking at saved data.
 */
import { useState, useEffect } from 'react';

export function useOnlineStatus() {
  const [online, setOnline] = useState(() => {
    try {
      return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return online;
}
