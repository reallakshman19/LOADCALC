// What-if for the owner (next-3-phases plan, phase 1 step 7): the 1885S run
// with the client Line List (309 °C), with every open line end set FIXED,
// then every one set FREE, against today's "unknown". Nothing is saved: the
// conditions are put on a copy of the profile in this script only.
// Needs the client Line List on this computer (never committed).
// Run: node benchmarks/checks/1885s-line-end-what-if.mjs
import { hasRealLineList, REAL_LINE_LIST, runHeadless1885S, tagOf } from '../../tests/e2e/headless-1885s-run.mjs';
import { replaceProjectDataValue } from '../../src/workspace/project-data/project-data-contract.js';
import { buildHorizontalLoadResults } from '../../src/workspace/support-sites/horizontal-load-results.js';
import { currentContinuity } from '../../src/workspace/routes/current-continuity.js';
import { nonFeaCommonInputStore } from '../../src/workspace/non-fea-common-input-store.js';
import { masterDataController } from '../../src/workspace/master-data-controller.js';
import { LINE_END_CONDITIONS_PATH, lineEndReviewRows } from '../../src/workspace/routes/line-end-conditions.js';

if (!hasRealLineList()) {
  console.error('The client Line List is not on this computer: nothing to run.');
  process.exit(1);
}
const result = await runHeadless1885S({ lineListPath: REAL_LINE_LIST });
const continuity = currentContinuity().model;
const ends = lineEndReviewRows(continuity.lineEnds, {});
const base = {
  distribution: result.distribution,
  supportSiteModel: result.supportSiteModel,
  routePartitionModel: continuity.joinedRoutePartitionModel,
  lineRows: masterDataController.getMasterData()?.lineList?.normalizedRows || [],
  commonInputSnapshot: nonFeaCommonInputStore.getSnapshot(),
  lineEnds: continuity.lineEnds,
  warn: () => {},
};
const withAll = (condition) => (condition
  ? replaceProjectDataValue(result.profile, LINE_END_CONDITIONS_PATH, Object.fromEntries(ends.map((row) => [row.key, condition])), { source: 'what-if script, not saved' }, true)
  : result.profile);
const kN = (n) => (Number.isFinite(n) ? (n / 1000).toFixed(1) : '—');
const runs = Object.fromEntries(['UNKNOWN', 'FIXED', 'FREE'].map((condition) => [condition,
  buildHorizontalLoadResults({ ...base, profile: withAll(condition === 'UNKNOWN' ? null : condition) })]));

console.log(`Open line ends (${ends.length}):`);
ends.forEach((row) => console.log(`  ${row.kind.padEnd(8)} line ${row.lineKey} ${row.side}: ${row.text}`));
console.log('\nLine stops, thermal push (kN, SCREENING): lower – upper, status');
console.log(['Stop', 'Unknown (today)', 'All FIXED', 'All FREE'].join(' | '));
runs.UNKNOWN.lineStopThermal.rows.forEach((row, i) => {
  const cell = (r) => `${kN(r.lowerN)} – ${kN(r.upperN)} ${r.status === 'CALCULATED' ? '' : r.status}${r.findings.length ? ` [${r.findings.map((f) => `${f.code} ${kN(f.forceIfLineEndFixedN ?? f.fullyRestrainedForceN)}`).join(', ')}]` : ''}`.trim();
  console.log([tagOf(row), cell(row), cell(runs.FIXED.lineStopThermal.rows[i]), cell(runs.FREE.lineStopThermal.rows[i])].join(' | '));
});
console.log('\nMovement-based friction (ACCURATE; mm ESTIMATE):');
Object.entries(runs).forEach(([name, run]) => {
  const s = run.movementFriction.summary;
  const findings = run.movementFriction.runs.flatMap((r) => r.findings || []).length;
  console.log(`  ${name.padEnd(8)} movement-based ${kN(s.totalMovementBasedFrictionN)} kN of ${kN(s.totalDesignAxialFrictionN)} kN, max movement ${s.maxMovementMm.toFixed(1)} mm, neutral-point runs ${s.neutralPointRunCount}, two-fixed-point findings ${findings}`);
});
process.exit(0);
