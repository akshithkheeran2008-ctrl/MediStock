import { describe, expect, it } from 'vitest';
import { forecastDemand } from '../src/services/forecast.js';
import { analyseAll } from '../src/services/index.js';

describe('Holt statistical forecast', () => {
  it('fits an upward trend and beats naive on trending data', () => {
    const history = Array.from({ length: 30 }, (_, i) => 10 + i * 0.5);
    const f = forecastDemand(history);
    expect(f.trendPerDay).toBeGreaterThan(0.3);
    expect(f.forecastDaily).toBeGreaterThan(24);
    expect(f.holdoutMae).toBeLessThan(f.naiveMae);
  });
  it('handles flat and degenerate histories', () => {
    expect(forecastDemand(Array(30).fill(5)).forecastDaily).toBeCloseTo(5, 1);
    expect(forecastDemand([]).forecastDaily).toBe(0);
    expect(forecastDemand([3]).forecastDaily).toBe(3);
  });
  it('short histories (3-7 days) yield finite holdout MAE, never NaN', () => {
    for (const n of [3, 5, 7]) {
      const f = forecastDemand(Array.from({ length: n }, (_, i) => 1 + i * 0.1));
      expect(Number.isFinite(f.holdoutMae)).toBe(true);
      expect(Number.isFinite(f.naiveMae)).toBe(true);
    }
  });
  it('exposes measured accuracy on engine rows without changing KPIs', () => {
    const a = analyseAll();
    expect(a.kpis.criticalCount).toBe(15);
    expect(a.kpis.totalPairs).toBe(81);
    const x = a.stockouts.find((r) => r.medicineName === 'Medicine X' && r.facilityId === 'FAC-A');
    expect(x.days).toBe(4);
    expect(x.forecastDaily).toBeGreaterThan(0);
    const mae = a.stockouts.reduce((s, r) => s + r.forecastHoldoutMae, 0) / a.stockouts.length;
    const naive = a.stockouts.reduce((s, r) => s + r.forecastNaiveMae, 0) / a.stockouts.length;
    expect(mae).toBeLessThan(naive);
  });
});
