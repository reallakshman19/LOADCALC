// BM-01, LOADCALC's second test model (benchmarks/models/bm-01, a converted
// synthetic Simplified_Analysis benchmark): the Run with hand-checked weights,
// and the Accuracy step against its frame (stiffness) reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare1885sWithFrameReference } from '../benchmarks/checks/1885s-frame-reference-compare.mjs';

const G = 9.80665;
// Hand check: Sch 40 steel at 7,850 kg/m3 (8": 42.54 kg/m over 5.5 m, 6": 28.27 over
// 14.6 m, 4": 16.08 over 7.0 m) + 204 kg of fittings; water adds 507.1 kg.
const EMPTY_KG = 963.3;
const OPE_KG = 1470.5;

const { result, comparison, mappingRows } = await compare1885sWithFrameReference({
  modelFolder: 'benchmarks/models/bm-01',
  referenceCsv: 'benchmarks/references/bm-01-frame-reference.csv',
});
const byCase = Object.fromEntries(result.distribution.loadCases.map((c) => [c.loadCaseId, c]));
const loads = (caseId) => Object.fromEntries(byCase[caseId].supportResults.map((s) => [s.tags[0], s.verticalForceN]));
const total = (caseId) => byCase[caseId].supportResults.reduce((sum, s) => sum + s.verticalForceN, 0);

test('BM-01 runs: one branch-off, the 3 anchored line ends skipped, equilibrium in every case', () => {
  assert.equal(result.topologyCheck.continuity, '1 branch-off; 3 to fix or skip.');
  assert.deepEqual(result.continuityGate.skipped, ['CONTINUITY_DEAD_END', 'CONTINUITY_DEAD_END', 'CONTINUITY_DEAD_END']);
  for (const c of result.distribution.loadCases) assert.equal(c.equilibrium.passed, true, c.loadCaseId);
});

test('BM-01 weight matches the hand check (EMPTY 963.3 kg, OPE 1,470.5 kg)', () => {
  assert.ok(Math.abs(total('EMPTY') - EMPTY_KG * G) < 1, `${total('EMPTY')} N`);
  assert.ok(Math.abs(total('OPE') - OPE_KG * G) < 1, `${total('OPE')} N`);
});

test('BM-01 guides bear no weight; anchors and the rest carry it (EMPTY, N)', () => {
  const empty = loads('EMPTY');
  for (const guide of ['BM01-G110', 'BM01-G210', 'BM01-G310']) assert.equal(empty[guide], 0, guide);
  const expected = { 'BM01-A100': 340.5, 'BM01-R160': 6677.6, 'BM01-A220': 1722.1, 'BM01-A360': 706.3 };
  for (const [tag, n] of Object.entries(expected)) assert.ok(Math.abs(empty[tag] - n) < 1, `${tag} ${empty[tag]}`);
});

test('BM-01 against the frame reference: every support mapped by tag, 3 of 7 within 10 % per case', () => {
  assert.equal(mappingRows.filter((row) => row.status === 'TAG').length, 7);
  for (const c of comparison.cases) {
    assert.ok(Math.abs(c.summary.weightDiffPct) < 0.01, `${c.headline} weight`);
    assert.equal(c.rows.filter((row) => row.status === 'WITHIN').length, 3, c.headline);
  }
});
