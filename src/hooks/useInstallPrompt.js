/**
 * @file useInstallPrompt.js
 * Captures the browser's beforeinstallprompt event so the app can offer its
 * own install UI (Dashboard card + More sheet) instead of relying on the
 * browser's own prompt. iOS Safari never fires the event — callers show
 * "Share → Add to Home Screen" instructions instead. Never fires on a
 * device where the app is already installed (standalone mode).
 */
import { useState, useEffect, useCallback } from 'react';

function detectIOS() {
  try {
    if (typeof navigator === 'undefined') return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

function detectStandalone() {
  try {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
    }
    return Boolean(/** @type {Navigator & { standalone?: boolean }} */ (navigator).standalone);
  } catch {
    return false;
  }
}

export function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(
    /** @type {(Event & { prompt: () => Promise<void>, userChoice: Promise<{ outcome: string }> }) | null} */ (
      null
    )
  );
  const [dismissed, setDismissed] = useState(() => {
    try {
      return (
        typeof sessionStorage !== 'undefined' &&
        sessionStorage.getItem('medistock-install-dismissed') === '1'
      );
    } catch {
      return false;
    }
  });
  const [isIOS] = useState(detectIOS);
  const [isStandalone] = useState(detectStandalone);

  useEffect(() => {
    /** @param {Event} event */
    const handler = (event) => {
      event.preventDefault();
      setDeferredPrompt(
        /** @type {Event & { prompt: () => Promise<void>, userChoice: Promise<{ outcome: string }> }} */ (
          event
        )
      );
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return choice && choice.outcome === 'accepted';
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  const dismissInstall = useCallback(() => {
    setDismissed(true);
    try {
      sessionStorage.setItem('medistock-install-dismissed', '1');
    } catch {
      /* storage unavailable — the card simply shows again next visit */
    }
  }, []);

  return {
    canInstall: Boolean(deferredPrompt),
    isIOS,
    isStandalone,
    showInstallCard: Boolean(deferredPrompt) && !dismissed && !isStandalone,
    showIosInstructions: isIOS && !dismissed && !isStandalone,
    promptInstall,
    dismissInstall
  };
}
