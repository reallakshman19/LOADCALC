import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGuideCapacityForm, guideCapacityRows } from '../src/workspace/support-sites/guide-capacity-review-view.js';

const restraintTable = { rows: [
  { siteId: 's1', tags: ['PS-1', '=100/1'], code: 'R+G', status: 'READY', restrains: { lateral: 'BOTH' }, lineKeys: ['L1'] },
  { siteId: 's2', tags: ['PS-2'], code: 'R', status: 'READY', restrains: { lateral: 'FREE' }, lineKeys: ['L1'] },
  { siteId: 's3', tags: ['PS-3'], code: 'R+G+LS', status: 'READY', restrains: { lateral: 'BOTH' }, lineKeys: ['L2'] },
] };

test('only guides are listed, with their own saved value', () => {
  const rows = guideCapacityRows(restraintTable, { DEFAULT: 5000, '=100/1': 8000 });
  assert.deepEqual(rows.map((row) => [row.tag, row.valueN]), [['PS-1', 8000], ['PS-3', null]]);
});

test('the form saves kN as N under the guide tag; blank clears; a bad number is refused', () => {
  const rows = guideCapacityRows(restraintTable, {});
  const result = applyGuideCapacityForm({}, rows, { DEFAULT: '5', bySite: { s1: '12.5', s3: '' } });
  assert.deepEqual(result.capacities, { DEFAULT: 5000, 'PS-1': 12500 });
  assert.equal(result.changes.length, 2);
  const cleared = applyGuideCapacityForm(result.capacities, guideCapacityRows(restraintTable, result.capacities), { DEFAULT: '', bySite: { s1: '12.5' } });
  assert.deepEqual(cleared.capacities, { 'PS-1': 12500 });
  assert.throws(() => applyGuideCapacityForm({}, rows, { DEFAULT: '-1', bySite: {} }), RangeError);
  assert.throws(() => applyGuideCapacityForm({}, rows, { DEFAULT: 'abc', bySite: {} }), RangeError);
});
