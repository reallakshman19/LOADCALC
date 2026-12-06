// Port step 4: the frame (stiffness) reference for the 1885S sample, computed by
// Simplified_Analysis from LOADCALC's export (benchmarks/checks/1885s-frame-model-export.mjs).
// Fast checks on the file only; the full comparison is
// benchmarks/checks/1885s-frame-reference-compare.mjs (docs/frame-reference-1885s.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseReferenceCsv } from '../src/workspace/accuracy/reference-import.js';

const reference = parseReferenceCsv(readFileSync('benchmarks/references/1885s-sample-frame-reference.csv', 'utf8'), { fileName: '1885s-sample-frame-reference.csv' });

test('1885S frame reference: reads with no errors, Z up, three cases, 31 supports each', () => {
  assert.equal(reference.fatal, false);
  assert.deepEqual(reference.errors, []);
  assert.equal(reference.verticalAxis, 'Z');
  assert.deepEqual([...reference.cases].sort(), ['EMPTY', 'HYD', 'OPE']);
  assert.equal(reference.rows.length, 93);
});

test('1885S frame reference: reactions add up to the Run weight of each case (same masses)', () => {
  // Run weights (contribution ledger): 8,934.6 / 10,234.4 / 10,609.2 kg.
  const expectedN = { EMPTY: 8934.6 * 9.80665, OPE: 10234.4 * 9.80665, HYD: 10609.2 * 9.80665 };
  for (const [caseId, weightN] of Object.entries(expectedN)) {
    const total = reference.rows.filter((row) => row.case === caseId).reduce((sum, row) => sum + row.verticalDownN, 0);
    assert.ok(Math.abs(total - weightN) < 5, `${caseId}: ${total} vs ${weightN}`);
  }
  assert.ok(reference.rows.every((row) => row.verticalDownN >= 0), 'rests lift off rather than pull down');
});
