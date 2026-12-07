import { describe, it, expect } from 'vitest';
import React, { act } from 'react';
import { renderToString } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { AppProvider } from '../src/context/AppContext.jsx';
import Compare from '../src/pages/Compare.jsx';
import { analyseAll } from '../src/services';
import {
  compareFacilities,
  compareMedicine,
  transferImpact
} from '../src/services/compare.js';

const analysis = analyseAll();

describe('compare service — facilities', () => {
  it('compares Facility A vs B medicine by medicine (worked example)', () => {
    const comp = compareFacilities(analysis, 'FAC-A', 'FAC-B');
    // Summaries match direct counts from the engine rows.
    const aRows = analysis.stockouts.filter((r) => r.facilityId === 'FAC-A');
    expect(comp.a.critical).toBe(aRows.filter((r) => r.band === 'CRITICAL').length);
    expect(comp.a.predicted).toBe(
      aRows.filter((r) => r.band === 'CRITICAL' || r.band === 'HIGH').length
    );
    // Medicine X: A 5 units / 4.0 days CRITICAL vs B 100 units — A is worse off.
    const x = comp.rows.find((r) => r.medicineId === 'MED-X');
    expect(x.a.stock).toBe(5);
    expect(x.a.days).toBe(4.0);
    expect(x.a.band).toBe('CRITICAL');
    expect(x.b.stock).toBe(100);
    expect(x.worse).toBe('A');
  });

  it('sorts the biggest cover gap first', () => {
    const comp = compareFacilities(analysis, 'FAC-A', 'FAC-B');
    const gaps = comp.rows.map((r) =>
      r.a && r.b ? Math.abs(r.a.days - r.b.days) : Infinity
    );
    const sorted = [...gaps].sort((a, b) => b - a);
    expect(gaps).toEqual(sorted);
  });
});

describe('compare service — medicine', () => {
  it('shows Medicine X across every facility, least cover first', () => {
    const comp = compareMedicine(analysis, 'MED-X');
    expect(comp.medicineName).toBe('Medicine X');
    expect(comp.rows.length).toBe(6);
    expect(comp.rows[0].facilityId).toBe('FAC-A');
    expect(comp.rows[0].stock).toBe(5);
    expect(comp.rows[0].days).toBe(4.0);
    expect(comp.rows[0].band).toBe('CRITICAL');
    const b = comp.rows.find((r) => r.facilityId === 'FAC-B');
    expect(b.stock).toBe(100);
    const days = comp.rows.map((r) => r.days);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });
});

describe('compare service — transfer impact', () => {
  it('TRF-004 lifts Facility A from CRITICAL 4.0 days to LOW 20.8 days', () => {
    const proposal = analysis.proposals.find((p) => p.id === 'TRF-004');
    expect(proposal).toBeTruthy();
    expect(proposal.qty).toBe(21);
    const impact = transferImpact(analysis, proposal);
    expect(impact.destination.daysBefore).toBe(4.0);
    expect(impact.destination.bandBefore).toBe('CRITICAL');
    expect(impact.destination.daysAfter).toBeCloseTo(20.8, 5);
    expect(impact.destination.bandAfter).toBe('LOW');
    // Source B: 100 units at 2.5/day = 40 days; after sending 21 it keeps 31.6.
    expect(impact.source.daysBefore).toBe(40.0);
    expect(impact.source.bandBefore).toBe('LOW');
    expect(impact.source.daysAfter).toBeCloseTo(31.6, 5);
    expect(impact.source.bandAfter).toBe('LOW');
    expect(impact.source.surplusBefore).toBe(25);
    expect(impact.source.surplusAfter).toBe(4);
  });
});

describe('Compare page renders', () => {
  it('default facilities mode shows A vs B with the worked example', () => {
    const html = renderToString(
      <AppProvider>
        <Compare />
      </AppProvider>
    );
    expect(html).toContain('Compare Facilities, Medicines and Transfers');
    expect(html).toContain('Facility A');
    expect(html).toContain('Facility B');
    expect(html).toContain('Medicine X');
    expect(html).toContain('CRITICAL');
  });

  it('mode tabs switch to medicine and transfer views', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <AppProvider>
          <Compare />
        </AppProvider>
      );
    });
    const clickTab = async (label) => {
      const btn = [...el.querySelectorAll('button')].find((b) =>
        b.textContent.trim().startsWith(label)
      );
      expect(btn).toBeTruthy();
      await act(async () => {
        btn.click();
      });
    };
    await clickTab('Medicine');
    expect(el.textContent).toContain('Least cover first');
    expect(el.textContent).toContain('Medicine X');
    await clickTab('Transfer impact');
    expect(el.textContent).toContain('TRF-004');
    // Default proposal is TRF-001 — pick TRF-004 to check its impact.
    const select = el.querySelector('select');
    expect(select).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value'
      ).set;
      setter.call(select, 'TRF-004');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(el.textContent).toContain('20.8');
    expect(el.textContent).toContain('Before');
    expect(el.textContent).toContain('After transfer');
    act(() => root.unmount());
  });
});
