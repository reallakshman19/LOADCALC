// Loads for one support, in plain words (3D Edit panel, 3D labels, right panel).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatKn, plainStatus, runResultState, supportDisplayTag, supportLoadLabels, supportLoadSummary, supportSiteForEntity,
} from '../src/workspace/engineering-loads/support-load-summary.js';

const supportSiteModel = {
  sites: [
    { siteId: 'support-site:1|0|0', tags: ['=1/51001', 'PS-1'], primaryEntityId: 'e1', memberEntityIds: ['e1', 'e1b'] },
    { siteId: 'support-site:2|0|0', tags: ['PS-2'], primaryEntityId: 'e2', memberEntityIds: ['e2'] },
    { siteId: 'support-site:3|0|0', tags: [], primaryEntityId: 'e3', memberEntityIds: ['e3'] },
  ],
};
const caseOf = (loadCaseId, status, rows) => ({
  loadCaseId, status,
  supportResults: rows.map(([supportSiteId, rowStatus, verticalForceN]) => ({ supportSiteId, status: rowStatus, verticalForceN })),
});
const distribution = (freshness = 'CURRENT') => ({
  freshness: { status: freshness },
  loadCases: [
    caseOf('EMPTY', 'CALCULATED', [['support-site:1|0|0', 'CALCULATED', 3733.5], ['support-site:2|0|0', 'CALCULATED', 1000]]),
    caseOf('OPE', 'CALCULATED_WITH_EXCEPTIONS', [['support-site:1|0|0', 'CALCULATED', 3755.6], ['support-site:2|0|0', 'BLOCKED', null]]),
    caseOf('HYD', 'BLOCKED', [['support-site:1|0|0', 'CALCULATED', 4063.5]]),
  ],
});
const horizontal = {
  status: 'CALCULATED', loadCaseId: 'OPE',
  rows: [{ siteId: 'support-site:1|0|0', code: 'R+LS', designFrictionN: 1126.7, mu: 0.3, directions: ['AXIAL'] }],
  lineStops: { rows: [{ siteId: 'support-site:1|0|0', code: 'R+LS', status: 'CALCULATED', designAxialN: 4494, netAxialN: 120 }] },
  lineStopThermal: { rows: [{ siteId: 'support-site:1|0|0', status: 'CALCULATED', lowerN: 4494, upperN: 4494, findings: [] }] },
  guides: { rows: [{ siteId: 'support-site:1|0|0', code: 'R+G', status: 'CALCULATED', lowerN: 0, upperN: 0, flag: null }] },
};

test('plain words for status codes', () => {
  assert.equal(plainStatus('CALCULATED'), 'OK');
  assert.equal(plainStatus('CALCULATED_WITH_EXCEPTIONS'), 'OK, with notes');
  assert.equal(plainStatus('BLOCKED'), 'Not calculated');
  assert.equal(plainStatus('SOME_NEW_CODE'), 'Some new code');
  assert.equal(plainStatus(null), '—');
});

test('tag, kN and run state helpers', () => {
  assert.equal(supportDisplayTag(['=1/51001', 'PS-1']), 'PS-1');
  assert.equal(supportDisplayTag([], 'support-site:3|0|0'), 'support-site:3|0|0');
  assert.equal(formatKn(3755.6), '3.8 kN');
  assert.equal(formatKn(null), '—');
  assert.equal(runResultState(null), 'NOT_RUN');
  assert.equal(runResultState(distribution('STALE')), 'STALE');
  assert.equal(supportSiteForEntity(supportSiteModel, 'e1b').siteId, 'support-site:1|0|0');
  assert.equal(supportSiteForEntity(supportSiteModel, 'nope'), null);
});

test('summary for one support: every case, friction ACCURATE, guide and thermal SCREENING', () => {
  const summary = supportLoadSummary({ distribution: distribution(), horizontal, supportSiteModel, siteId: 'support-site:1|0|0' });
  assert.equal(summary.tag, 'PS-1');
  assert.equal(summary.current, true);
  assert.deepEqual(summary.cases.map((row) => [row.loadCaseId, row.verticalN, row.statusText]), [
    ['EMPTY', 3733.5, 'OK'],
    ['OPE', 3755.6, 'OK'],
    // A case that is not publishable shows no number even if the row has one.
    ['HYD', null, 'OK'],
  ]);
  assert.equal(summary.friction.label, 'ACCURATE');
  assert.equal(summary.friction.acts, 'along pipe');
  assert.equal(summary.lineStop.label, 'ACCURATE');
  assert.equal(summary.lineStop.designAxialN, 4494);
  assert.equal(summary.lineStop.thermal.label, 'SCREENING');
  assert.equal(summary.guide.label, 'SCREENING');
  assert.equal(summary.guide.flagText, 'capacity not set');
});

test('summary: a blocked row has no number; a stale Run is marked not current', () => {
  const summary = supportLoadSummary({ distribution: distribution('STALE'), horizontal: null, supportSiteModel, siteId: 'support-site:2|0|0' });
  assert.equal(summary.state, 'STALE');
  assert.equal(summary.current, false);
  assert.equal(summary.cases.find((row) => row.loadCaseId === 'OPE').verticalN, null);
  assert.equal(summary.cases.find((row) => row.loadCaseId === 'OPE').statusText, 'Not calculated');
  assert.equal(summary.friction, null);
  assert.equal(summary.lineStop, null);
});

test('summary: no Run and unknown site', () => {
  assert.equal(supportLoadSummary({ supportSiteModel, siteId: 'support-site:1|0|0' }).state, 'NOT_RUN');
  assert.equal(supportLoadSummary({ distribution: distribution(), supportSiteModel, siteId: 'x' }).state, 'NO_SITE');
});

test('labels: one per site with a publishable value, for the chosen case', () => {
  const labels = supportLoadLabels({ distribution: distribution(), supportSiteModel, loadCaseId: 'EMPTY' });
  assert.deepEqual(labels.map((row) => [row.tag, row.text, row.current]), [['PS-1', '3.7 kN', true], ['PS-2', '1.0 kN', true]]);
  assert.deepEqual(labels[0].memberEntityIds, ['e1', 'e1b']);
  assert.deepEqual(supportLoadLabels({ distribution: distribution(), supportSiteModel, loadCaseId: 'OPE' }).map((row) => row.tag), ['PS-1']);
  assert.deepEqual(supportLoadLabels({ distribution: distribution(), supportSiteModel, loadCaseId: 'HYD' }), []);
  assert.equal(supportLoadLabels({ distribution: distribution('STALE'), supportSiteModel, loadCaseId: 'EMPTY' })[0].current, false);
});
