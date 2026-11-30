// End to end, no browser: Sjson.json + bundled masters + the sample Line List
// in the repo -> Run (Option B) -> friction, line stops, guides -> Results pane.
// Same steps as benchmarks/browser/1885s-run-steps.js. Hand checks in
// tests/e2e/checks-1885s.mjs; expected numbers in tests/e2e/expected-1885s.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S, SAMPLE_LINE_LIST } from './e2e/headless-1885s-run.mjs';
import { SAMPLE_ASSUMPTION_NOTICE, SAMPLE_EXPECTED } from './e2e/expected-1885s.mjs';
import {
  checkFriction, checkGuides, checkInputs, checkLineStops, checkMovementFriction, checkRestraintTable, checkResultsPane, checkVertical, near,
} from './e2e/checks-1885s.mjs';
import { supportLoadSummary } from '../src/workspace/engineering-loads/support-load-summary.js';

const result = await runHeadless1885S({ lineListPath: SAMPLE_LINE_LIST });

test('1885S sample: inputs reach a READY seal and the AUTO method is Option B', () => {
  checkInputs(result, SAMPLE_EXPECTED.proposals);
});

test('1885S sample: vertical totals, m·g per item and Σ reactions = applied (ACCURATE)', () => {
  checkVertical(result, SAMPLE_EXPECTED.appliedN, SAMPLE_EXPECTED.supportVerticalN);
});

test('1885S sample: restraint table, 36 sites', () => {
  checkRestraintTable(result);
});

test('1885S sample: design friction μ·N_OPE (ACCURATE)', () => {
  checkFriction(result, SAMPLE_EXPECTED.frictionTotalN);
});

test('1885S sample: line stop axial friction (ACCURATE)', () => {
  checkLineStops(result, SAMPLE_EXPECTED.lineStopDesignN);
});

test('1885S sample: no line temperatures, so guides and thermal push are 0 (SCREENING)', () => {
  const { guides, lineStopThermal, temperatureSource } = result.horizontal;
  assert.equal(temperatureSource.source, 'PROJECT_DATA');
  assert.equal(guides.thermal.noMovement, true);
  checkGuides(result);
  guides.rows.forEach((row) => { assert.equal(row.lowerN, 0); assert.equal(row.upperN, 0); });
  // No growth: the line stop load is its friction alone, lower = upper.
  const byStop = new Map(result.horizontal.lineStops.rows.map((row) => [row.siteId, row.designAxialN]));
  for (const row of lineStopThermal.rows) {
    near(row.lowerN, byStop.get(row.siteId), 1e-6, `${row.tags[0]} lower = friction`);
    near(row.upperN, byStop.get(row.siteId), 1e-6, `${row.tags[0]} upper = friction`);
  }
});

test('1885S sample: no line temperatures, so the pipe does not move and movement-based friction is 0', () => {
  checkMovementFriction(result, SAMPLE_EXPECTED.movementFriction);
  result.horizontal.movementFriction.rows.filter((row) => row.status === 'CALCULATED')
    .forEach((row) => assert.equal(row.movementBasedFrictionN, 0, `${row.tags[0]} no movement`));
});

test('1885S sample: Results pane shows the current values and labels', () => {
  const ope = checkResultsPane(result);
  assert.ok(ope.includes('expansion table not filled / not approved yet'));
});

test('1885S sample: Check Topology takes the support type Project Data gives 51465', () => {
  // =1006649732/51465 has no type in the source; Project Data sets it to NONE,
  // so it is not left as an open review. The pipe continuity check finds the
  // sample's 2 flanged ends with nothing attached; the test skips them as a
  // user would (a test assumption), so nothing is left open.
  assert.deepEqual(result.topologyCheck, {
    state: 'REVIEW_REQUIRED', blocking: 0, openReview: 0, openReviewKinds: [],
    projectDataClassified: ['=1006649732/51465 NONE'],
    continuity: '6 joints, 5 branch-offs, 3 model boundaries, 2 closed ends; 2 to fix or skip.',
    continuityOpen: [],
    skipped: 2,
  });
});

test('1885S sample: the Run refuses while pipe continuity problems are open, and runs once they are skipped', () => {
  assert.deepEqual(result.continuityGate, {
    refusedBeforeSkips: { ran: false, code: 'CONTINUITY_NOT_CLEAR', openCount: 2 },
    skipped: ['CONTINUITY_DEAD_END', 'CONTINUITY_DEAD_END'],
  });
  assert.equal(result.distribution.freshness.status, 'CURRENT');
});

test('1885S sample: opening Calculation Defaults after the Run keeps the Run current', () => {
  // The seal wrote the product defaults first, so the screen finds nothing to fill.
  assert.deepEqual(result.afterScreensOpen, { screenWroteDefaults: false, commonInputStale: false, paneUnchanged: true });
});

test('1885S sample: loads for one support (3D panel) match the Run and the hand checks', () => {
  const site = result.supportSiteModel.sites.find((row) => row.tags.includes('PS-12244'));
  const summary = supportLoadSummary({
    distribution: result.distribution, horizontal: result.horizontal,
    supportSiteModel: result.supportSiteModel, siteId: site.siteId,
  });
  assert.equal(summary.tag, 'PS-12244');
  assert.equal(summary.current, true);
  summary.cases.forEach((row, index) => near(row.verticalN, SAMPLE_EXPECTED.supportVerticalN['PS-12244'][index], 0.05, row.loadCaseId));
  const stop = result.supportSiteModel.sites.find((row) => row.tags.includes('PS-12248'));
  const stopSummary = supportLoadSummary({
    distribution: result.distribution, horizontal: result.horizontal,
    supportSiteModel: result.supportSiteModel, siteId: stop.siteId,
  });
  near(stopSummary.lineStop.designAxialN, SAMPLE_EXPECTED.lineStopDesignN['PS-12248'], 0.5, 'PS-12248 line stop');
  assert.equal(stopSummary.lineStop.label, 'ACCURATE');
  assert.equal(stopSummary.lineStop.thermal.label, 'SCREENING');
});

test('1885S sample: Results page names every SAMPLE ASSUMPTION input', () => {
  assert.deepEqual(result.sampleAssumptions, SAMPLE_ASSUMPTION_NOTICE);
});
