import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLineEndConditions,
  applyLineEndPicks,
  lineEndKey,
  lineEndReviewRows,
  validateLineEndConditions,
} from '../src/workspace/routes/line-end-conditions.js';

const end = (key, kind, extra = {}) => ({ key, kind, text: `${kind} end`, label: kind, branchId: key.split('|')[0], side: key.split('|')[1], lineKey: 'L1', positionMm: { x: 0, y: 0, z: 0 }, entityId: 'E1', ...extra });
const lineEnds = {
  r1: { START: end('/L1/B1|HEAD|0,0,0', 'NOZZLE'), END: end('/L1/B1|TAIL|5000,0,0', 'FREE') },
  r2: { START: end('/L1/B2|HEAD|0,9000,0', 'BOUNDARY'), END: end('/L1/B2|TAIL|0,9500,0', 'BRANCH_OFF') },
};

test('the key is branch | side | position rounded to 1 mm, with no -0', () => {
  assert.equal(lineEndKey({ branchId: '/L1/B1', side: 'HEAD', positionMm: { x: 1234.4, y: -0.3, z: 99.6 } }), '/L1/B1|HEAD|1234,0,100');
  assert.equal(lineEndKey({ branchId: '/L1/B1', side: 'HEAD', positionMm: null }), null);
});

test('only boundary, nozzle, open and unknown ends are asked about; a saved key not found is listed', () => {
  const rows = lineEndReviewRows(lineEnds, { '/L1/B1|HEAD|0,0,0': 'FIXED', 'gone|HEAD|1,1,1': 'FREE' });
  assert.deepEqual(rows.map((row) => [row.key, row.status, row.choice]), [
    ['/L1/B1|HEAD|0,0,0', 'FOUND', 'FIXED'],
    ['/L1/B2|HEAD|0,9000,0', 'FOUND', ''],
    ['gone|HEAD|1,1,1', 'NOT_FOUND', 'FREE'],
  ]);
});

test('conditions are added to the matching line ends only; empty input changes nothing', () => {
  assert.equal(applyLineEndConditions(lineEnds, {}), lineEnds);
  assert.equal(applyLineEndConditions(lineEnds, null), lineEnds);
  const out = applyLineEndConditions(lineEnds, { '/L1/B1|HEAD|0,0,0': 'FIXED', '/L1/B1|TAIL|5000,0,0': 'FIXED' });
  assert.equal(out.r1.START.condition, 'FIXED');
  assert.equal(out.r1.END.condition, undefined, 'a known free end (blind) is not overridden');
  assert.equal(out.r2.START.condition, undefined);
});

test('a bad value is refused', () => {
  assert.throws(() => validateLineEndConditions({ 'a|HEAD|0,0,0': 'ANCHORED' }), RangeError);
  assert.throws(() => validateLineEndConditions(['FIXED']), RangeError);
  assert.throws(() => validateLineEndConditions({ nokey: 'FIXED' }), RangeError);
});

test('picks: set, change and clear, with the changes in words', () => {
  const saved = { '/L1/B1|HEAD|0,0,0': 'FIXED' };
  const rows = lineEndReviewRows(lineEnds, saved);
  const result = applyLineEndPicks(saved, rows, { '/L1/B1|HEAD|0,0,0': '', '/L1/B2|HEAD|0,9000,0': 'continues' });
  assert.deepEqual(result.conditions, { '/L1/B2|HEAD|0,9000,0': 'CONTINUES' });
  assert.equal(result.changes.length, 2);
  assert.throws(() => applyLineEndPicks(saved, rows, { '/L1/B1|HEAD|0,0,0': 'NAILED' }), RangeError);
});

test('one save for both pickers: no change writes nothing; a bad value is refused in words', async () => {
  const { saveLineEndPicks, savedLineEndConditions, LINE_END_DECISION_SOURCE } = await import('../src/workspace/routes/line-end-save.js');
  const { ProjectDataStore } = await import('../src/workspace/project-data/project-data-store.js');
  const store = new ProjectDataStore();
  const revision = store.getRuntimeRevision();
  assert.deepEqual(saveLineEndPicks(store, lineEnds, { '/L1/B2|HEAD|0,9000,0': '' }), { saved: false, changes: [], note: 'No changes.' });
  assert.equal(store.getRuntimeRevision(), revision, 'nothing written, so the Run stays current');
  const bad = saveLineEndPicks(store, lineEnds, { '/L1/B2|HEAD|0,9000,0': 'NAILED' });
  assert.equal(bad.saved, false);
  assert.match(bad.note, /^Not saved: Unknown line-end condition NAILED\.$/u);
  const good = saveLineEndPicks(store, lineEnds, { '/L1/B2|HEAD|0,9000,0': 'FIXED' }, { today: '2026-12-04' });
  assert.equal(good.saved, true);
  assert.deepEqual(savedLineEndConditions(store), { '/L1/B2|HEAD|0,9000,0': 'FIXED' });
  const entry = store.getProfile().topology.lineEndConditions;
  assert.equal(entry.evidence.source, LINE_END_DECISION_SOURCE);
  assert.equal(entry.evidence.locator, '2026-12-04: L1/B2 HEAD: not set → FIXED');
  assert.equal(entry.approved, true);
});
