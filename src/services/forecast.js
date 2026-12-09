/**
 * Statistical demand forecasting: Holt's linear-trend exponential smoothing
 * fit per stock row on its 30-day consumption history (simulated data).
 * Honest scope: a classical statistical model, not deep learning. Accuracy
 * is measured, not claimed: last-7-days holdout MAE vs a naive-mean baseline.
 */
const ALPHA = 0.5;
const BETA = 0.1;
const HOLDOUT = 7;

/** @param {number[]} y @returns {{level:number, trend:number}} */
function fitHolt(y) {
  let level = y[0] ?? 0;
  let trend = (y[1] ?? level) - level;
  for (let i = 1; i < y.length; i++) {
    const prev = level;
    level = ALPHA * (y[i] ?? level) + (1 - ALPHA) * (level + trend);
    trend = BETA * (level - prev) + (1 - BETA) * trend;
  }
  return { level, trend };
}

/**
 * @param {number[]} history daily consumption, oldest first
 * @returns {{forecastDaily:number, trendPerDay:number, holdoutMae:number, naiveMae:number}}
 *   forecastDaily = mean forecast demand/day over the next 7 days.
 */
export function forecastDemand(history) {
  const y = (Array.isArray(history) ? history : []).filter(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
  );
  if (y.length < 3) {
    const m = y.length ? y.reduce((a, b) => a + b, 0) / y.length : 0;
    return { forecastDaily: m, trendPerDay: 0, holdoutMae: 0, naiveMae: 0 };
  }
  const { level, trend } = fitHolt(y);
  let sum = 0;
  for (let h = 1; h <= HOLDOUT; h++) sum += Math.max(0, level + h * trend);
  // Holdout validation: fit on all but the last 7 days, score the last 7.
  // Short histories shrink the holdout so the train split is never empty
  // (a 3-7 day history previously produced NaN MAE).
  const holdout = Math.min(HOLDOUT, y.length - 2);
  const train = y.slice(0, -holdout);
  const test = y.slice(-holdout);
  const hold = fitHolt(train);
  const naive = train.reduce((a, b) => a + b, 0) / train.length;
  let mae = 0;
  let naiveMae = 0;
  test.forEach((actual, i) => {
    mae += Math.abs(actual - Math.max(0, hold.level + (i + 1) * hold.trend));
    naiveMae += Math.abs(actual - naive);
  });
  return {
    forecastDaily: sum / HOLDOUT,
    trendPerDay: trend,
    holdoutMae: mae / holdout,
    naiveMae: naiveMae / holdout
  };
}
