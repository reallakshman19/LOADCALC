// 3D Edit "Pipe continuity": labels on the canvas and the right-panel list,
// problems first, Skip with a reason, Restore; the same words as Check Topology.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CONTINUITY_LABEL_FILTERS,
  continuityLabelRows,
} from '../src/workspace/topology-edit/topology-edit-continuity-labels.js';
import { layoutPointLabels, projectToScreen, sourceMmToWorld } from '../src/workspace/topology-edit/topology-edit-point-labels.js';
import {
  CONTINUITY_LABELS_STORAGE_KEY,
  TopologyEditContinuityRuntime,
  continuityPanelMarkup,
  readContinuitySetting,
} from '../src/workspace/viewport-productivity/topology-edit-continuity-runtime.js';

const point = (pointId, type, problem, extra = {}) => ({
  pointId, type, problem, label: extra.label || type, text: `${type} text`,
  positionMm: { x: 0, y: 0, z: 0 }, distanceMm: null, branchIds: ['B1'], lineKeys: ['L1'],
  entityIds: extra.entityIds ?? ['E1'], fix: problem ? 'IN_3D' : null, fingerprint: `fp-${pointId}`,
});
const snapshot = (review = 'OPEN') => ({
  findings: [{ id: 'p-dead', reviewCategory: 'CONTINUITY', reviewDisposition: review, skipReason: review === 'SKIPPED' ? 'OPEN_END_IS_CORRECT' : null }],
  continuity: {
    state: 'READY',
    summaryText: '1 joint, 1 branch-off; 1 to fix or skip.',
    points: [
      point('p-dead', 'DEAD_END', true, { label: 'Dead end' }),
      point('p-joint', 'JOINT', false, { label: 'Joined' }),
      point('p-off', 'BRANCH_OFF', false, { label: 'Branch-off' }),
      point('p-bound', 'MODEL_BOUNDARY', false, { label: 'Boundary', entityIds: [] }),
    ],
  },
});

test('Label rows: red problem, amber once skipped, green joints and branch-offs, grey the rest', () => {
  const open = continuityLabelRows(snapshot());
  assert.deepEqual(open.map((row) => [row.id, row.tone]), [
    ['p-dead', 'problem'], ['p-joint', 'ok'], ['p-off', 'ok'], ['p-bound', 'info'],
  ]);
  assert.equal(open[0].findingId, 'p-dead');
  const skipped = continuityLabelRows(snapshot('SKIPPED'));
  assert.equal(skipped[0].tone, 'skipped');
  assert.equal(skipped[0].text, 'Dead end · skipped');
  assert.deepEqual(continuityLabelRows(snapshot(), { filter: CONTINUITY_LABEL_FILTERS.PROBLEMS }).map((row) => row.id), ['p-dead']);
  assert.deepEqual(continuityLabelRows(null), []);
});

test('Panel: summary, problems first with Skip (reason required), then the other points', () => {
  const html = continuityPanelMarkup({ snapshot: snapshot(), selectedId: 'p-joint' });
  assert.match(html, /data-continuity-summary>1 joint, 1 branch-off; 1 to fix or skip\.</u);
  assert.ok(html.indexOf('data-continuity-row="p-dead"') < html.indexOf('data-continuity-row="p-joint"'), 'problems first');
  assert.match(html, /<option value="OPEN_END_IS_CORRECT">Open end is correct/u);
  assert.match(html, /data-continuity-skip="p-dead">Skip</u);
  assert.match(html, /Fix: add what is missing at this end in the source model/u);
  assert.match(html, /data-continuity-row="p-joint" data-tone="ok" class="is-selected"/u);
  assert.doesNotMatch(html, /data-continuity-show="p-bound"/u, 'no Show without a part to show');
  assert.match(html, /data-continuity-run-joins="true">The Run joins the pipe at each joint and carries each branch-off onto its header/u);
  const skipped = continuityPanelMarkup({ snapshot: snapshot('SKIPPED') });
  assert.match(skipped, /Skipped: Open end is correct \(vent, drain, instrument\)/u);
  assert.match(skipped, /data-continuity-restore="p-dead">Restore</u);
  const problemsOnly = continuityPanelMarkup({ snapshot: snapshot(), filter: CONTINUITY_LABEL_FILTERS.PROBLEMS });
  assert.doesNotMatch(problemsOnly, /data-continuity-row="p-joint"/u);
});

test('Panel: not checked yet, failed check, unreadable snapshot', () => {
  assert.match(continuityPanelMarkup({ snapshot: null }), /Not checked yet: open Check Topology \(step 2\)/u);
  assert.match(continuityPanelMarkup({ snapshot: { continuity: { state: 'FAILED', error: 'count' } } }), /could not run: count/u);
  assert.match(continuityPanelMarkup({ error: 'boom' }), /Continuity could not be read: boom/u);
});

test('The setting: labels on by default, remembered with the filter', () => {
  assert.deepEqual(readContinuitySetting(null), { enabled: true, filter: 'ALL' });
  const storage = new Map([[CONTINUITY_LABELS_STORAGE_KEY, JSON.stringify({ enabled: false, filter: 'PROBLEMS' })]]);
  assert.deepEqual(readContinuitySetting({ getItem: (key) => storage.get(key) }), { enabled: false, filter: 'PROBLEMS' });
  assert.deepEqual(readContinuitySetting({ getItem: () => '{bad' }), { enabled: true, filter: 'ALL' });
});

test('Inside Load Calc the panel uses Load Calc\'s check and Skip path', async () => {
  const calls = [];
  const controller = {
    continuitySource: {
      snapshot: () => snapshot(),
      skip: async (id, reason) => { calls.push(['skip', id, reason]); },
      restore: async (id) => { calls.push(['restore', id]); },
      storage: null,
    },
  };
  const runtime = new TopologyEditContinuityRuntime(controller);
  assert.equal(runtime.source.snapshot().continuity.points.length, 4);
  await runtime.review(() => runtime.source.skip('p-dead', 'OPEN_END_IS_CORRECT'), 'done');
  assert.deepEqual(calls, [['skip', 'p-dead', 'OPEN_END_IS_CORRECT']]);
  assert.equal(runtime.message, 'done');
  await runtime.review(() => { throw new Error('Topology review reason is required.'); }, 'done');
  assert.equal(runtime.message, 'Topology review reason is required.');
});

test('Shared label maths: source mm to world through the support group, then to screen; overlaps hidden', () => {
  const group = new THREE.Group();
  group.position.set(-1000, 0, 0);
  const camera = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 1000);
  camera.position.set(0, 0, 100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const world = sourceMmToWorld({ groups: { supportGroup: group } }, { x: 1000, y: 0, z: 0 });
  assert.deepEqual(world.toArray(), [0, 0, 0]);
  const screen = projectToScreen(world, camera, 200, 100);
  assert.deepEqual([Math.round(screen.x), Math.round(screen.y)], [100, 50]);
  assert.equal(sourceMmToWorld({ groups: {} }, { x: 0, y: 0, z: 0 }), null);
  const shown = layoutPointLabels([
    { id: 'a', x: 40, y: 50, depth: 0.1, text: 'Joined' },
    { id: 'b', x: 42, y: 50, depth: 0.2, text: 'Joined' },
    { id: 'c', x: 103, y: 50, depth: 0.3, text: 'Dead end', selected: true },
    { id: 'd', x: 104, y: 50, depth: 0.05, text: 'Boundary' },
  ], { width: 200, height: 100 });
  assert.deepEqual([...shown].sort(), ['a', 'c'], 'nearer wins an overlap; the selected (open problem) label always shows');
});
