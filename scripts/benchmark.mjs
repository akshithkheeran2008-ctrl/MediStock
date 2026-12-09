/**
 * Deterministic engine benchmark. This is a diagnostic, not a pass/fail gate:
 * timings vary by machine, while the Vitest scaling test guards against
 * accidental algorithmic regressions with a generous ceiling.
 */
import { analyseAll } from '../src/services/index.js';
import { STOCK } from '../src/data/index.js';

function benchmark(label, run, iterations) {
  run();
  const started = performance.now();
  let result;
  for (let i = 0; i < iterations; i++) result = run();
  const averageMs = (performance.now() - started) / iterations;
  console.log(`${label}: ${averageMs.toFixed(3)} ms/run (${iterations} runs)`);
  return result;
}

const baseline = benchmark('analyseAll (81 records)', () => analyseAll(), 100);
console.log(
  `  ${baseline.stockouts.length} stockouts, ${baseline.proposals.length} proposals, ` +
    `${baseline.validationIssues.length} validation issues`
);

const replicated = Array.from({ length: 100 }, () => STOCK).flat();
const scaled = benchmark('analyseAll (8,100 replicated records)', () => analyseAll(replicated), 5);
console.log(`  ${scaled.stockouts.length} stockouts, ${scaled.proposals.length} proposals`);
