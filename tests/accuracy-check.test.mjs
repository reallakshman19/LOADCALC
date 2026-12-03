// Accuracy check (next-3-phases plan, phase 2): parser → mapping → comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReferenceCsv } from '../src/workspace/accuracy/reference-import.js';
import {
  applyLoadCaseMappingPicks,
  applyReferenceMappingPicks,
  CASE_NOT_COMPARED,
  IGNORE_REFERENCE_POINT,
  loadCaseMappingRows,
  referenceMappingRows,
} from '../src/workspace/accuracy/reference-mapping.js';
import { compareWithReference } from '../src/workspace/accuracy/accuracy-comparison.js';
import { b2Distribution, b2ReferenceCsv, b2Sites, B2_TAGS } from '../benchmarks/checks/route-b2-reference.mjs';

function runB2({ perturb = null, savedMapping = {}, caseMapping = { EMPTY: 'W' } } = {}) {
  const reference = parseReferenceCsv(b2ReferenceCsv({ perturb }), { fileName: 'b2.csv' });
  const sites = b2Sites();
  const mappingRows = referenceMappingRows({ reference, sites, savedMapping, toleranceMm: 1 });
  const caseRows = loadCaseMappingRows(reference.cases, caseMapping);
  const comparison = compareWithReference({ distribution: b2Distribution(), sites, reference, mappingRows, caseRows, tolerancePct: 10, smallLoadFloorN: 500 });
  return { reference, mappingRows, caseRows, comparison };
}

// Supports 4-6 come by position only; approving the proposals saves them.
const approvedPositions = () => {
  const { mappingRows } = runB2();
  const picks = Object.fromEntries(mappingRows.filter((row) => row.status === 'PROPOSED').map((row) => [row.ref, row.siteId]));
  return applyReferenceMappingPicks({}, mappingRows, picks, b2Sites()).mapping;
};

test('B2 synthetic reference: parser reads 6 rows, Y up, down-negative, no errors', () => {
  const { reference } = runB2();
  assert.equal(reference.fatal, false);
  assert.deepEqual(reference.errors, []);
  assert.equal(reference.rows.length, 6);
  assert.equal(reference.verticalAxis, 'Y');
  assert.deepEqual(reference.cases, ['W']);
  assert.ok(reference.rows.every((row) => row.verticalDownN >= 0), 'weight is a downward load on the support');
});

test('B2 mapping: 3 by tag, 3 proposed by position (not compared until approved)', () => {
  const { mappingRows, comparison } = runB2();
  assert.deepEqual(mappingRows.map((row) => row.status), ['TAG', 'TAG', 'TAG', 'PROPOSED', 'PROPOSED', 'PROPOSED']);
  assert.deepEqual(mappingRows.slice(3).map((row) => row.siteTag), B2_TAGS.slice(3));
  const empty = comparison.cases.find((row) => row.loadCaseId === 'EMPTY');
  assert.equal(empty.summary.compared, 3);
  assert.equal(comparison.referencePointsNotCompared.length, 3, 'proposals are listed, not dropped');
  assert.equal(comparison.sitesWithoutReference.length, 3);
});

test('B2 end to end: every support within 1 % (or the small-load rule at lift-off)', () => {
  const { comparison } = runB2({ savedMapping: approvedPositions() });
  const empty = comparison.cases.find((row) => row.loadCaseId === 'EMPTY');
  assert.equal(comparison.label, 'ACCURATE');
  assert.equal(empty.summary.compared, 6);
  assert.equal(empty.summary.within, 6);
  assert.equal(empty.headline, 'EMPTY: 6 of 6 supports within 10 %');
  empty.rows.forEach((row) => {
    if (row.basis === 'PERCENT') assert.ok(Math.abs(row.diffPct) < 1, `${row.tag} ${row.diffPct}%`);
    else assert.ok(Math.abs(row.diffN) < 5, `${row.tag} lift-off ${row.diffN} N`);
  });
  // The support at 11,259 mm lifts off in both: compared in N.
  assert.equal(empty.rows[4].basis, 'SMALL_LOAD');
  assert.equal(empty.rows[4].allowedN, 50);
  // Same weight in both.
  assert.ok(Math.abs(empty.summary.weightDiffPct) < 0.1, `weight ${empty.summary.weightDiffPct}%`);
  // Cases with no reference case are listed as not compared.
  assert.deepEqual(comparison.cases.map((row) => row.status), ['COMPARED', 'NOT_COMPARED', 'NOT_COMPARED']);
});

test('A deliberately wrong reference (one support 20 % off) is flagged', () => {
  const { comparison } = runB2({ perturb: { index: 2, factor: 1.2 }, savedMapping: approvedPositions() });
  const empty = comparison.cases.find((row) => row.loadCaseId === 'EMPTY');
  assert.equal(empty.summary.within, 5);
  assert.equal(empty.summary.outside, 1);
  const bad = empty.rows.find((row) => row.status === 'OUTSIDE');
  assert.equal(bad.tag, B2_TAGS[2]);
  assert.ok(bad.diffPct < -15 && bad.diffPct > -18, `${bad.diffPct}`);
  assert.equal(empty.summary.worst[0], bad.siteId);
});

test('A SCREENING method is shown but not counted', () => {
  const reference = parseReferenceCsv(b2ReferenceCsv(), { fileName: 'b2.csv' });
  const sites = b2Sites();
  const distribution = { ...b2Distribution(), method: 'CHAINAGE_TRIBUTARY_SPAN_V2' };
  const comparison = compareWithReference({ distribution, sites, reference, mappingRows: referenceMappingRows({ reference, sites }), caseRows: loadCaseMappingRows(reference.cases, { EMPTY: 'W' }) });
  assert.equal(comparison.label, 'SCREENING');
  assert.equal(comparison.cases[0].summary.counted, false);
  assert.match(comparison.cases[0].headline, /not counted/);
});

test('Parser refuses what it cannot read and lists it', () => {
  const noAxis = parseReferenceCsv('tag,case,FY (N)\nPS-1,W,-100\n');
  assert.equal(noAxis.fatal, true);
  assert.match(noAxis.errors[0].reason, /vertical/);
  const noUnit = parseReferenceCsv('# vertical: Z\ntag,case,FZ\nPS-1,W,-100\n');
  assert.equal(noUnit.fatal, true);
  assert.match(noUnit.errors[0].reason, /no unit/);
  const badUnit = parseReferenceCsv('# vertical: Z\ntag,case,FZ (lbf)\nPS-1,W,-100\n');
  assert.match(badUnit.errors[0].reason, /not N or kN/);
  const rows = parseReferenceCsv([
    '# vertical: Z',
    'tag,case,FZ (kN)',
    'PS-1,W,-1.5',
    'PS-2,W,abc',
    ',W,-1',
    'PS-3,,-1',
    'PS-1,W,-2',
    'PS-4,W,',
  ].join('\n'));
  assert.equal(rows.fatal, false);
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].verticalDownN, 1500);
  assert.deepEqual(rows.errors.map((row) => row.line), [4, 5, 6, 7, 8]);
});

test('Parser: kN, quoted cells, BOM, down-positive, Z-up positions, uplift warning', () => {
  const parsed = parseReferenceCsv('\uFEFF# vertical: Z\n# sign: down-positive\n"tag",case,FZ [kN],X (m),Y (m),Z (m)\n"PS-1",OPE,2,1,2,3\nPS-2,OPE,-3,0,0,0\n');
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows[0].verticalDownN, 2000);
  assert.deepEqual(parsed.points[0].positionMm, { x: 1000, y: 2000, z: 3000 });
  assert.equal(parsed.warnings.length, 1, 'adds up to an uplift');
});

test('Mapping: saved, ignored, ambiguous, missing site; picks record changes', () => {
  const reference = parseReferenceCsv('# vertical: Z\ntag,node,case,FZ (N)\nPS-1,,W,-1\nPS-2,,W,-1\nPS-3,,W,-1\n,77,W,-1\nPS-9,,W,-1\n');
  const sites = [
    { siteId: 'a', tags: ['PS-1'] },
    { siteId: 'b', tags: ['PS-2'] },
    { siteId: 'c', tags: ['PS-2'] },
    { siteId: 'd', tags: ['PS-4'] },
  ];
  const rows = referenceMappingRows({ reference, sites, savedMapping: { 'PS-3': 'gone', 'node:77': IGNORE_REFERENCE_POINT } });
  assert.deepEqual(rows.map((row) => row.status), ['TAG', 'AMBIGUOUS', 'SAVED_SITE_MISSING', 'IGNORED', 'UNMAPPED']);
  const { mapping, changes } = applyReferenceMappingPicks({ 'PS-3': 'gone', 'node:77': IGNORE_REFERENCE_POINT }, rows, { 'PS-1': 'a', 'PS-2': 'c', 'PS-3': '', 'PS-9': 'd' }, sites);
  assert.deepEqual(mapping, { 'PS-2': 'c', 'node:77': IGNORE_REFERENCE_POINT, 'PS-9': 'd' });
  assert.equal(changes.length, 3, 'the tag match pick is not a change');
  assert.throws(() => applyReferenceMappingPicks({}, rows, { 'PS-1': 'zzz' }, sites), RangeError);
});

test('Load case mapping: same name, saved, off; picks', () => {
  const rows = loadCaseMappingRows(['ope', 'W', 'HYD'], { EMPTY: 'W', HYD: CASE_NOT_COMPARED });
  assert.deepEqual(rows.map((row) => [row.referenceCase, row.basis]), [['W', 'SAVED'], ['ope', 'SAME_NAME'], [null, 'OFF']]);
  const { mapping, changes } = applyLoadCaseMappingPicks({ EMPTY: 'W', HYD: CASE_NOT_COMPARED }, rows, { EMPTY: 'W', OPE: CASE_NOT_COMPARED, HYD: 'HYD' }, ['ope', 'W', 'HYD']);
  assert.deepEqual(mapping, { EMPTY: 'W', OPE: CASE_NOT_COMPARED });
  assert.deepEqual(changes, ['OPE: ope → not compared', 'HYD: not compared → HYD']);
});

test('Accuracy settings store: defaults, saved decisions with a log, bad storage ignored', async () => {
  const { AccuracySettingsStore, ACCURACY_SETTINGS_KEY } = await import('../src/workspace/accuracy/accuracy-settings-store.js');
  const items = new Map();
  const storage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const store = new AccuracySettingsStore(storage);
  assert.equal(store.get().tolerancePct, 10);
  assert.equal(store.get().smallLoadFloorN, 500);
  assert.equal(store.get().floorApproved, false);
  store.update({ caseMapping: { EMPTY: 'W' } }, 'load case → reference case', ['EMPTY: not compared → W']);
  const reloaded = new AccuracySettingsStore(storage).get();
  assert.deepEqual(reloaded.caseMapping, { EMPTY: 'W' });
  assert.equal(reloaded.log.length, 1);
  items.set(ACCURACY_SETTINGS_KEY, '{not json');
  assert.deepEqual(new AccuracySettingsStore(storage).get().caseMapping, {});
  assert.equal(new AccuracySettingsStore(null).get().tolerancePct, 10);
});
