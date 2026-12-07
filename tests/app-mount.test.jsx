import { describe, it, expect, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from '../src/context/AppContext.jsx';
import App from '../src/App.jsx';

// Temporary diagnostic: mount the FULL App shell (boot screen -> shell)
// and verify the dashboard renders after entering. The SSR smoke test
// only renders pages, never the shell (Sidebar/Header/LiveTicker).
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

describe('full App mount', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
  });

  it('boot screen shows, then Enter renders the dashboard shell', async () => {
    const { el, root } = mountApp();
    expect(el.textContent).toContain('MEDISTOCK');
    // boot logs advance 220ms per step (7 steps); poll for the Enter button
    let btn;
    for (let i = 0; i < 25 && !btn; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 200));
      });
      btn = [...el.querySelectorAll('button')].find((b) =>
        b.textContent.includes('Enter Command Center')
      );
    }
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.click();
      await new Promise((r) => setTimeout(r, 800));
    });
    expect(el.textContent).toContain('Medicine Supply Command Center');
    expect(el.textContent).toContain('Facility A runs out of Medicine X in');
    act(() => root.unmount());
  });

  it('shell renders immediately when boot is already done', async () => {
    sessionStorage.setItem('medistock-boot', '1');
    const { el, root } = mountApp();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800));
    });
    expect(el.textContent).toContain('Medicine Supply Command Center');
    act(() => root.unmount());
  });
});
