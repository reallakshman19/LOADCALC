// 3D Edit right panel: loads of the selected support, from the current Run.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectedSupportEntityId,
  supportLoadsMarkup,
} from '../src/workspace/viewport-productivity/topology-edit-support-loads-runtime.js';

const topology = { supports: [{ id: 'support:E1', entityId: 'E1' }, { id: 'support:E2', entityId: 'E2' }] };
const summary = (state = 'CURRENT', extra = {}) => ({
  siteId: 'support-site:1|0|0', tag: 'PS-12244', state, current: state === 'CURRENT',
  cases: [
    { loadCaseId: 'EMPTY', verticalN: 3733.5, statusText: 'OK' },
    { loadCaseId: 'OPE', verticalN: 3755.6, statusText: 'OK' },
    { loadCaseId: 'HYD', verticalN: null, statusText: 'Not calculated' },
  ],
  friction: null, lineStop: null, guide: null,
  ...extra,
});

test('selected support: the topology support entity, or nothing for pipes', () => {
  assert.equal(selectedSupportEntityId(topology, { primaryId: 'support:E2' }), 'E2');
  assert.equal(selectedSupportEntityId(topology, { primaryId: 'edge:P1' }), null);
  assert.equal(selectedSupportEntityId(topology, { primaryId: '' }), null);
  // Support id not in this topology: fall back to the workspace entity the pick gave.
  assert.equal(selectedSupportEntityId(topology, { primaryId: 'support:E9' }, { primaryWorkspaceEntityId: 'W9' }), 'W9');
});

test('no selection, not a support, no Run', () => {
  assert.match(supportLoadsMarkup({}), /Select a support to see its loads/u);
  assert.match(supportLoadsMarkup({ entityId: 'P1', summary: null }), /not a support/u);
  assert.match(supportLoadsMarkup({ entityId: 'E1', summary: { ...summary('NOT_RUN'), cases: [] } }), /Run Load Calc first \(step 7\)/u);
});

test('current Run: kN per case, exact N kept, ACCURATE label, no stale note', () => {
  const html = supportLoadsMarkup({ entityId: 'E1', summary: summary() });
  assert.match(html, /PS-12244/u);
  assert.match(html, /Results current ✓/u);
  assert.match(html, /data-force-n="3755.6">3\.8 kN/u);
  assert.match(html, /data-support-loads-case="HYD"><th>HYD<\/th><td title="" data-force-n="">—/u);
  assert.match(html, /ACCURATE/u);
  assert.doesNotMatch(html, /out of date/u);
  assert.doesNotMatch(html, /SAMPLE ASSUMPTION/u);
});

test('stale Run: marked out of date; sample assumptions stay labelled', () => {
  const html = supportLoadsMarkup({ entityId: 'E1', summary: summary('STALE'), sampleAssumptions: 3 });
  assert.match(html, /Out of date — Run again/u);
  assert.match(html, /support-loads__table is-stale/u);
  assert.match(html, /SAMPLE ASSUMPTION inputs in this Run \(3\)/u);
});

test('friction ACCURATE, line stop thermal and guide SCREENING', () => {
  const html = supportLoadsMarkup({
    entityId: 'E1',
    summary: summary('CURRENT', {
      friction: { loadCaseId: 'OPE', designN: 1126.7, mu: 0.3, acts: 'along pipe' },
      lineStop: { designAxialN: 4494, statusText: 'OK', thermal: { lowerN: 4494, upperN: null, statusText: 'OK', findingCount: 1 } },
      guide: { lowerN: 0, upperN: 0, statusText: 'OK', flagText: 'capacity not set' },
    }),
  });
  assert.match(html, /Friction \(OPE\): <strong>1\.1 kN<\/strong>, along pipe \(μ 0\.3\) <em>ACCURATE<\/em>/u);
  assert.match(html, /Line stop axial, friction part: <strong>4\.5 kN<\/strong> <em>ACCURATE<\/em>/u);
  assert.match(html, /With thermal push: 4\.5 kN – open \(1 finding\) <em>SCREENING<\/em>/u);
  assert.match(html, /Guide lateral: 0\.0 kN – 0\.0 kN, capacity not set <em>SCREENING<\/em>/u);
});

test('workspace right panel: same block, without the Open in Results button', () => {
  assert.match(supportLoadsMarkup({ entityId: 'E1', summary: summary() }), /data-support-loads-action="open-results"/u);
  assert.doesNotMatch(supportLoadsMarkup({ entityId: 'E1', summary: summary(), openResultsButton: false }), /open-results/u);
});

test('text from the model is escaped', () => {
  const html = supportLoadsMarkup({ entityId: 'E1', summary: { ...summary(), tag: '<b>x</b>' } });
  assert.doesNotMatch(html, /<b>x<\/b>/u);
});
