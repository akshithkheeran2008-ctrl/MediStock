import { describe, it, expect } from 'vitest';
import { analyseAll, sha256, verifyChain } from '../src/services/index.js';
import { mean, daysToStockout, addDays, SIM_DATE, riskBand } from '../src/services/core.js';
import { STOCK } from '../src/data/index.js';

// Headline engine invariants, mirrored from scripts/check.mjs (the
// authoritative 20-check headless verification). The engine is pure:
// same input, same output, every number recomputed from raw data.
describe('MediStock engine invariants', () => {
  const analysis = analyseAll();
  const { stockouts, expiry, proposals, procurement, decisions, auditLog, kpis } = analysis;

  it("sha256('abc') matches the FIPS 180-4 test vector", () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('Facility A Medicine X days-to-stockout == 4 and CRITICAL', () => {
    const xA = stockouts.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(Math.abs(xA.days - 4)).toBeLessThan(1e-9);
    expect(xA.band).toBe('CRITICAL');
  });

  it('Facility B Medicine X batch BX-101 has stock at risk of expiry', () => {
    const xBExpiry = expiry.find(
      (e) => e.facilityId === 'FAC-B' && e.medicineId === 'MED-X' && e.batchId === 'BX-101'
    );
    expect(xBExpiry).toBeDefined();
    expect(xBExpiry.atRiskQty).toBeGreaterThan(0);
  });

  it('TRF-004 moves 21 units of Medicine X from Facility B to Facility A', () => {
    const trf = proposals.find((p) => p.id === 'TRF-004');
    expect(trf).toBeDefined();
    expect(trf.qty).toBe(21);
    expect(trf.fromFacilityId).toBe('FAC-B');
    expect(trf.toFacilityId).toBe('FAC-A');
    expect(trf.medicineId).toBe('MED-X');
  });

  it('all 23 proposals start PENDING', () => {
    expect(proposals.length).toBe(23);
    expect(proposals.every((p) => p.status === 'PENDING')).toBe(true);
  });

  it('audit hash chain has 58 entries, verifies intact, and detects tampering', () => {
    expect(auditLog.length).toBe(58);
    expect(verifyChain(auditLog).intact).toBe(true);
    const tampered = auditLog.map((e) => ({ ...e }));
    tampered[2] = { ...tampered[2], action: 'Tampered action' };
    expect(verifyChain(tampered).intact).toBe(false);
  });

  it('procurement has 50 recommendations, all qty > 0 with correct dates', () => {
    expect(procurement.length).toBe(50);
    for (const p of procurement) {
      expect(p.qty).toBeGreaterThan(0);
      expect(p.arrivalDate).toBe(addDays(SIM_DATE, p.leadTimeDays));
      expect(p.stockoutDate).toBe(addDays(SIM_DATE, Math.floor(p.daysToStockout)));
      expect(p.arrivesAfterStockout).toBe(p.arrivalDate > p.stockoutDate);
    }
  });

  it('stockout table covers all 81 pairs and recomputes from raw data', () => {
    expect(stockouts.length).toBe(81);
    expect(stockouts.length).toBe(STOCK.length);
    for (const r of stockouts) {
      const row = STOCK.find((s) => s.facilityId === r.facilityId && s.medicineId === r.medicineId);
      const avg = mean(row.history);
      expect(Math.abs(daysToStockout(row.stock, avg) - r.days)).toBeLessThan(1e-9);
      expect(riskBand(daysToStockout(row.stock, avg))).toBe(r.band);
    }
  });

  it('expiry covers 26 batches and wastage totals ₹20,183', () => {
    expect(expiry.length).toBe(26);
    expect(Math.round(expiry.reduce((s, e) => s + e.wastageValue, 0))).toBe(20183);
  });

  it('dashboard KPIs match the engine output', () => {
    expect(kpis.criticalCount).toBe(15);
    expect(kpis.predictedStockouts).toBe(31);
    expect(kpis.transfersProposed).toBe(23);
    expect(kpis.procurementNeeded).toBe(50);
  });

  it('engine is deterministic across runs', () => {
    const again = analyseAll();
    expect(again.stockouts.map((r) => r.days)).toEqual(stockouts.map((r) => r.days));
    expect(again.auditLog.map((e) => e.hash)).toEqual(auditLog.map((e) => e.hash));
  });

  it('77 decision cards were generated', () => {
    expect(decisions.length).toBe(77);
  });
});
