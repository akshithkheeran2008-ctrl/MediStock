import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppProvider } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';
import Dashboard from '../src/pages/Dashboard.jsx';
import { useInstallPrompt } from '../src/hooks/useInstallPrompt.js';
import { sortFacilitiesByDistance } from '../src/hooks/useNearestFacilities.js';
import { shareText } from '../src/utils/share.js';
import { FACILITIES } from '../src/data/index.js';
import { analyseAll } from '../src/services/index.js';
import { travelTimeLabel } from '../src/pages/Redistribution.jsx';
import Redistribution from '../src/pages/Redistribution.jsx';
import Stockouts from '../src/pages/Stockouts.jsx';

// Mobile + PWA tests: bottom tab bar, manifest, nearest-facility sort,
// share fallback, install prompt hook, and the Today's-actions ordering.

function mountApp() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => {
    root.render(
      <AppProvider>
        <App />
      </AppProvider>
    );
  });
  return { el, root };
}

async function waitFor(el, text, tries = 25) {
  for (let i = 0; i < tries; i++) {
    if (el.textContent.includes(text)) return true;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
  }
  return el.textContent.includes(text);
}

describe('mobile bottom tab bar', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    sessionStorage.setItem('medistock-boot', '1');
    window.location.hash = '';
  });

  it('renders all five primary tabs plus More, and navigates on tap', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);

    for (const label of ['Home', 'Stockouts', 'Expiry', 'Transfers', 'Orders', 'More options']) {
      const btn = [...el.querySelectorAll('nav[aria-label="Primary"] button')].find(
        (b) => b.getAttribute('aria-label') === label
      );
      expect(btn, `${label} tab exists`).toBeTruthy();
    }

    const stockoutsTab = [...el.querySelectorAll('nav[aria-label="Primary"] button')].find(
      (b) => b.getAttribute('aria-label') === 'Stockouts'
    );
    await act(async () => {
      stockoutsTab.click();
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await waitFor(el, 'Which Medicines Run Out')).toBe(true);
    expect(window.location.hash).toBe('#/stockouts');

    const moreBtn = [...el.querySelectorAll('nav[aria-label="Primary"] button')].find(
      (b) => b.getAttribute('aria-label') === 'More options'
    );
    await act(async () => {
      moreBtn.click();
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(el.textContent).toContain('How This Solves the Problem');
    act(() => root.unmount());
  });

  it('shows live badges on the tabs', async () => {
    const { el, root } = mountApp();
    expect(await waitFor(el, 'Medicine Supply Command Center')).toBe(true);
    const nav = el.querySelector('nav[aria-label="Primary"]');
    // Critical stockouts (15) on Stockouts, expiring batches on Expiry,
    // pending transfers (23) on Transfers — same numbers as the Sidebar.
    expect(nav.textContent).toContain('15');
    expect(nav.textContent).toContain('23');
    act(() => root.unmount());
  });
});

describe('PWA manifest', () => {
  it('is valid JSON with name, icons and shortcuts', () => {
    const raw = readFileSync(join(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8');
    const manifest = JSON.parse(raw);
    expect(manifest.name).toBe('MediStock');
    expect(manifest.short_name).toBe('MediStock');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#030712');
    expect(manifest.background_color).toBe('#030712');
    expect(manifest.start_url).toBe('/');
    const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose || 'any'}`);
    expect(sizes).toContain('192x192:any');
    expect(sizes).toContain('512x512:any');
    expect(sizes).toContain('512x512:maskable');
    expect(manifest.shortcuts).toHaveLength(3);
    expect(manifest.shortcuts.map((s) => s.url)).toEqual([
      '/#/stockouts',
      '/#/redistribution',
      '/#/audit'
    ]);
  });

  it('has icon files on disk at the referenced paths', () => {
    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8')
    );
    for (const icon of manifest.icons) {
      const buf = readFileSync(join(process.cwd(), 'public', icon.src.replace(/^\//, '')));
      expect(buf.length).toBeGreaterThan(1000);
    }
  });
});

describe('nearest-facility sort', () => {
  it('orders facilities by haversine distance, nearest first', () => {
    // Standing at Facility A (District Hospital, Chikkamagaluru).
    const sorted = sortFacilitiesByDistance(FACILITIES, 13.3161, 75.772);
    expect(sorted).toHaveLength(6);
    expect(sorted[0].id).toBe('FAC-A');
    expect(sorted[0].distanceKm).toBe(0);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].distanceKm).toBeGreaterThanOrEqual(sorted[i - 1].distanceKm);
    }
    // Kadur (~34 km) is nearer than Sringeri (~56 km) from Chikkamagaluru.
    const byId = Object.fromEntries(sorted.map((f) => [f.id, f.distanceKm]));
    expect(byId['FAC-B']).toBeLessThan(byId['FAC-D']);
  });
});

describe('share fallback', () => {
  let origShare;
  let origClipboard;

  beforeEach(() => {
    origShare = navigator.share;
    origClipboard = navigator.clipboard;
  });

  afterEach(() => {
    if (origShare === undefined) delete navigator.share;
    else navigator.share = origShare;
    if (origClipboard === undefined) delete navigator.clipboard;
    else navigator.clipboard = origClipboard;
  });

  it('copies to clipboard when navigator.share is missing', async () => {
    delete navigator.share;
    let copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (t) => {
          copied = t;
        }
      },
      configurable: true
    });
    const result = await shareText({ title: 'Transfer TRF-004', text: '21 units of Medicine X' });
    expect(result).toBe('copied');
    expect(copied).toBe('21 units of Medicine X');
  });

  it('uses navigator.share when it exists', async () => {
    let shared = null;
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        shared = data;
      },
      configurable: true
    });
    const result = await shareText({ title: 'Transfer TRF-004', text: '21 units' });
    expect(result).toBe('shared');
    expect(shared.text).toBe('21 units');
  });

  it('reports unavailable when neither share nor clipboard exists', async () => {
    delete navigator.share;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const result = await shareText({ title: 'T', text: 'x' });
    expect(result).toBe('unavailable');
  });
});

describe('install prompt hook', () => {
  function Probe({ onState }) {
    const state = useInstallPrompt();
    onState(state);
    return null;
  }

  it('does not crash when beforeinstallprompt never fires', async () => {
    let seen = null;
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Probe
            onState={(s) => {
              seen = s;
            }}
          />
        </AppProvider>
      );
    });
    expect(seen).not.toBeNull();
    expect(seen.canInstall).toBe(false);
    expect(seen.showInstallCard).toBe(false);
    expect(typeof seen.promptInstall).toBe('function');
    act(() => root.unmount());
  });

  it('becomes installable when beforeinstallprompt fires', async () => {
    let seen = null;
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Probe
            onState={(s) => {
              seen = s;
            }}
          />
        </AppProvider>
      );
    });
    expect(seen.canInstall).toBe(false);
    await act(async () => {
      window.dispatchEvent(new Event('beforeinstallprompt'));
    });
    expect(seen.canInstall).toBe(true);
    expect(seen.showInstallCard).toBe(true);
    act(() => root.unmount());
  });
});

describe('transfer transport constraints', () => {
  it('estimates road travel time from the engine distance (40 km/h)', () => {
    expect(travelTimeLabel(34)).toBe('≈ 51 min by road');
    expect(travelTimeLabel(80)).toBe('≈ 2 h by road');
    expect(travelTimeLabel(100)).toBe('≈ 2 h 30 min by road');
  });

  it('shows distance, travel time, batch and expiry date on TRF-004', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Redistribution />
        </AppProvider>
      );
    });
    expect(el.textContent).toContain('TRF-004');
    expect(el.textContent).toContain('21 units of Medicine X');
    expect(el.textContent).toContain('37 km');
    expect(el.textContent).toContain('≈ 56 min by road');
    expect(el.textContent).toContain('batch BX-101 (expires 28 Dec 2026)');
    expect(el.textContent).toContain('Share');
    act(() => root.unmount());
  });
});

describe('critical stockout cards explain themselves', () => {
  it('shows why + recommended action on the Medicine X card', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Stockouts />
        </AppProvider>
      );
    });
    const card = [...el.querySelectorAll('article')].find(
      (a) => a.textContent.includes('Medicine X') && a.textContent.includes('Facility A')
    );
    expect(card, 'Medicine X / Facility A card exists').toBeTruthy();
    expect(card.textContent).toContain('4.0');
    expect(card.textContent).toContain('Recommended action:');
    expect(card.textContent).toContain('Approve a transfer');
    expect(card.textContent).toContain('Find a transfer');
    act(() => root.unmount());
  });
});

describe("Today's actions ordering", () => {
  it('lists the most urgent item first (days ascending)', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Dashboard />
        </AppProvider>
      );
    });
    const section = el.querySelector('section[aria-label="Today\'s actions"]');
    expect(section).not.toBeNull();
    const chips = [...section.querySelectorAll('span')]
      .map((s) => s.textContent)
      .filter((t) => /^\d+\.\d+d$/.test(t))
      .map((t) => parseFloat(t));
    expect(chips.length).toBeGreaterThan(0);
    for (let i = 1; i < chips.length; i++) {
      expect(chips[i]).toBeGreaterThanOrEqual(chips[i - 1]);
    }
    // The single most urgent item is the true engine minimum across all
    // four sources (critical stockouts, expiring batches, pending transfers,
    // late orders) — Cetirizine at Facility C, 3.3 days, ahead of the
    // 4.0-day Medicine X example.
    const a = analyseAll();
    const expectedMin = Math.min(
      ...a.stockouts.filter((r) => r.band === 'CRITICAL').map((r) => r.days),
      ...a.expiry.filter((e) => e.atRiskQty > 0).map((e) => e.expiryDays),
      ...a.proposals.filter((p) => p.status === 'PENDING').map((p) => p.daysToStockout),
      ...a.procurement.filter((p) => p.arrivesAfterStockout).map((p) => p.daysToStockout)
    );
    expect(chips[0]).toBe(parseFloat(expectedMin.toFixed(1)));
    expect(section.textContent).toContain('Cetirizine');
    act(() => root.unmount());
  });
});
