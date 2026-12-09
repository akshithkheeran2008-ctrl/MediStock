import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { analyseAll, projectedImpact } from '../src/services/index';
import { safetyStockUnits, stdDev, transportHours } from '../src/services/core';
import { answerQuestion } from '../src/services/chatbot';
import { FACILITIES, MEDICINES } from '../src/data/inventory';
import Chatbot from '../src/components/Chatbot.jsx';
import { AppProvider } from '../src/context/AppContext';
import { validateBackendEnv } from '../backend/config.js';
import { createSessionToken, verifySessionToken } from '../backend/auth.js';

const analysis = analyseAll();
const chatData = { ...analysis, facilities: FACILITIES, medicines: MEDICINES };

describe('safety stock forecasting', () => {
  it('computes demand variability and safety stock deterministically', () => {
    expect(stdDev([1, 1, 1, 1])).toBe(0);
    expect(safetyStockUnits([1, 1, 1, 1], 7)).toBe(0);
    expect(safetyStockUnits([0, 2, 0, 2], 4)).toBe(Math.ceil(1.65 * 1 * 2));
    expect(transportHours(37)).toBe(0.9);
    expect(transportHours(-5)).toBe(0);
  });

  it('Medicine X at Facility A: 4 days, below reorder point, KPIs unchanged', () => {
    const row = analysis.stockouts.find(
      (r) => r.medicineName === 'Medicine X' && r.facilityName === 'Facility A'
    );
    expect(row.stock).toBe(5);
    expect(row.days).toBe(4);
    expect(row.safetyStock).toBe(2);
    expect(row.reorderPoint).toBe(11);
    expect(row.belowReorderPoint).toBe(true);
    expect(analysis.kpis.criticalCount).toBe(15);
    expect(analysis.kpis.totalProcurementCost).toBe(411075);
  });

  it('TRF-004 carries transport, expiry and cover-after fields', () => {
    const trf = analysis.proposals.find((p) => p.id === 'TRF-004');
    expect(trf.qty).toBe(21);
    expect(trf.fromFacilityName).toBe('Facility B');
    expect(trf.toFacilityName).toBe('Facility A');
    expect(trf.transportHours).toBe(0.9);
    expect(trf.arrivesBeforeStockout).toBe(true);
    expect(trf.destinationDaysAfter).toBe(20.8);
    expect(trf.reason).toContain('transport');
  });

  it('procurement rows expose safety stock and stockout gap', () => {
    for (const row of analysis.procurement) {
      expect(row.safetyStock).toBeGreaterThanOrEqual(0);
      expect(row.stockoutGapDays).toBeGreaterThanOrEqual(0);
      if (row.arrivesAfterStockout) expect(row.stockoutGapDays).toBeGreaterThan(0);
    }
  });

  it('projected impact reports arrival feasibility and transport time', () => {
    const impact = projectedImpact(analysis);
    expect(impact.transfers).toBe(23);
    expect(impact.arrivingBeforeStockout).toBeGreaterThan(0);
    expect(impact.arrivingBeforeStockout).toBeLessThanOrEqual(impact.transfers);
    expect(impact.totalTransportHours).toBeGreaterThan(0);
  });
});

describe('chatbot decision explanations', () => {
  it('explains why TRF-004 from engine data', () => {
    const answer = answerQuestion('Why TRF-004?', chatData);
    expect(answer).toContain('Transfer 21 units');
    expect(answer).toContain('Reorder point 11 units');
    expect(answer).toContain('expiring in 21 days');
    expect(answer).toContain('0.9 h transport');
    expect(answer).not.toContain('undefined');
  });

  it('explains why Medicine X is critical', () => {
    const answer = answerQuestion('Why is Medicine X critical?', chatData);
    expect(answer).toContain('4.0 days cover (CRITICAL)');
    expect(answer).toContain('safety stock 2 units');
    expect(answer).toContain('below the reorder point');
  });

  it('pending transfers answer shows real quantities, never undefined', () => {
    const answer = answerQuestion('Show pending transfers', chatData);
    expect(answer).toContain('23 transfers are pending');
    expect(answer).toContain('units of');
    expect(answer).not.toContain('undefined');
  });

  it('unknown transfer id is answered honestly', () => {
    expect(answerQuestion('Why TRF-999?', chatData)).toContain('No proposal TRF-999');
  });
});

describe('chatbot keyboard accessibility', () => {
  it('Escape closes the panel and returns focus to the toggle', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(
        <AppProvider>
          <Chatbot />
        </AppProvider>
      );
    });
    const toggle = el.querySelector('button[aria-label="Open MediStock Assistant chatbot"]');
    act(() => toggle.click());
    const panel = el.querySelector('#medistock-chat-panel');
    expect(panel).toBeTruthy();
    act(() => {
      panel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(el.querySelector('#medistock-chat-panel')).toBeNull();
    expect(document.activeElement).toBe(toggle);
    act(() => root.unmount());
  });
});

describe('backend hardening', () => {
  it('production rejects demo seed passwords', () => {
    expect(() =>
      validateBackendEnv({
        NODE_ENV: 'production',
        SESSION_SECRET: 'x'.repeat(40)
      })
    ).toThrow(/non-demo/);
    const ok = validateBackendEnv({
      NODE_ENV: 'production',
      SESSION_SECRET: 'x'.repeat(40),
      ADMIN_PASSWORD: 'a-strong-admin-password',
      OPERATOR_PASSWORD: 'a-strong-operator-password',
      VIEWER_PASSWORD: 'a-strong-viewer-password'
    });
    expect(ok.isProduction).toBe(true);
  });

  it('session tokens reject unknown roles and over-long lifetimes', () => {
    const secret = 'test-session-secret-at-least-32-characters';
    const good = createSessionToken({ username: 'admin', role: 'admin' }, secret, 1000);
    expect(verifySessionToken(good, secret, 1001)?.role).toBe('admin');
    const badRole = createSessionToken({ username: 'eve', role: 'superuser' }, secret, 1000);
    expect(verifySessionToken(badRole, secret, 1001)).toBeNull();
    const future = createSessionToken({ username: 'admin', role: 'admin' }, secret, 999999);
    expect(verifySessionToken(future, secret, 1001)).toBeNull();
  });
});
