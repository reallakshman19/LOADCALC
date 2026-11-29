// The Run does not start while a pipe continuity problem is open: the Run
// path itself refuses (not only the button), and the page says why.
import test from 'node:test';
import assert from 'node:assert/strict';

const items = new Map();
globalThis.localStorage = {
  getItem: (key) => (items.has(key) ? items.get(key) : null),
  setItem: (key, value) => { items.set(key, String(value)); },
  removeItem: (key) => { items.delete(key); },
  clear: () => { items.clear(); },
};

const { continuityRunGate, CONTINUITY_GATE_CODES } = await import('../src/workspace/routes/continuity-run-gate.js');
const { continuityGate, loadCalcStatusLine } = await import('../src/workspace/load-calc-current-system-view.js');
const { EngineeringModelController, ENGINEERING_MODEL_EVENTS } = await import('../src/workspace/engineering-model-controller.js');

const model = (fingerprints) => ({
  state: 'READY', error: null, datasetId: 'D1',
  model: { findings: fingerprints.map((fingerprint) => ({ fingerprint, type: 'DEAD_END' })) },
});

test('Open problems block the Run; skipped ones do not', () => {
  const open = continuityRunGate(model(['a', 'b']), new Set(['a']));
  assert.equal(open.blocked, true);
  assert.equal(open.code, CONTINUITY_GATE_CODES.NOT_CLEAR);
  assert.equal(open.openCount, 1);
  assert.equal(open.skippedCount, 1);
  assert.equal(open.sentence, 'Run stopped: 1 pipe continuity problem is open. Check Topology (step 2) is open: fix or skip each one, then press Run again.');
  const clear = continuityRunGate(model(['a', 'b']), new Set(['a', 'b']));
  assert.equal(clear.blocked, false);
  assert.equal(clear.skippedCount, 2);
  assert.equal(continuityRunGate(model([]), new Set()).blocked, false);
});

test('No check, or a failed check, blocks the Run (fails closed)', () => {
  assert.equal(continuityRunGate(null).code, CONTINUITY_GATE_CODES.NOT_AVAILABLE);
  assert.equal(continuityRunGate({ state: 'NOT_AVAILABLE', model: null }).blocked, true);
  const failed = continuityRunGate({ state: 'FAILED', model: null, error: 'count failed' });
  assert.equal(failed.code, CONTINUITY_GATE_CODES.FAILED);
  assert.match(failed.sentence, /could not run \(count failed\)/u);
});

test('The Run path refuses before the executor runs, and says why', () => {
  const events = [];
  const bus = { publish: (topic, payload) => events.push({ topic, payload }), subscribe: () => () => {} };
  let executed = 0;
  const controller = new EngineeringModelController(bus, { getSnapshot: () => null }, undefined, {
    currentCommonInputExecutor: () => { executed += 1; return null; },
    continuityGate: () => continuityRunGate(model(['a']), new Set()),
  });
  assert.equal(controller.calculateCurrentCommonInput(), null);
  assert.equal(executed, 0);
  assert.equal(events[0].topic, ENGINEERING_MODEL_EVENTS.FAILED);
  assert.equal(events[0].payload.code, 'CONTINUITY_NOT_CLEAR');
  assert.equal(events[0].payload.continuityOpenCount, 1);
});

test('A gate that throws also refuses (fails closed)', () => {
  const events = [];
  const bus = { publish: (topic, payload) => events.push({ topic, payload }), subscribe: () => () => {} };
  const controller = new EngineeringModelController(bus, { getSnapshot: () => null }, undefined, {
    currentCommonInputExecutor: () => { throw new Error('must not run'); },
    continuityGate: () => { throw new Error('storage gone'); },
  });
  assert.equal(controller.calculateCurrentCommonInput(), null);
  assert.equal(events[0].payload.code, 'CONTINUITY_CHECK_FAILED');
  assert.match(events[0].payload.message, /storage gone/u);
});

test('Run button, Run step and status line say "Blocked: N continuity problems — open Check Topology"', () => {
  const state = (open) => ({ workflowReadiness: { datasetReady: true, topologyContinuityOpenCount: open }, distribution: null });
  assert.equal(continuityGate(state(0)).blocked, false);
  const gate = continuityGate(state(2));
  assert.equal(gate.label, 'Blocked: 2 continuity problems — open Check Topology');
  assert.match(gate.sentence, /^Run is blocked: 2 pipe continuity problems are open\./u);
  assert.deepEqual({ ...loadCalcStatusLine(state(1)) }, {
    status: 'fail', code: 'BLOCKED_CONTINUITY', text: 'Run blocked: 1 continuity problem — open Check Topology',
  });
  // Current results stay current.
  const current = { ...state(1), distribution: { freshness: { status: 'CURRENT' }, loadCases: [{ loadCaseId: 'OPE' }] } };
  assert.equal(loadCalcStatusLine(current).code, 'CURRENT');
});
