// One source for the Load Calc step states (next-5-coding-steps, step 3).
// The builder on: an empty app, the 1885S sample before Run (continuity
// problems open), after Run, and with the Run out of date. Exactly one step
// is "next" while any step is not done, and each count equals the list the
// step's page shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStepStates, LOAD_CALC_STEPS, stepHeadingMarkup } from '../src/workspace/workflow/step-states.js';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';

const nextOf = (states) => states.steps.filter((step) => step.state === 'next');
const byId = (states, id) => states.steps.find((step) => step.id === id);

test('Empty app: Import is next, every other step waits for it', () => {
  const states = buildStepStates({ readiness: {} });
  assert.deepEqual(states.steps.map((step) => step.id), LOAD_CALC_STEPS.map((step) => step.id));
  assert.equal(states.nextStepId, 'import');
  assert.equal(nextOf(states).length, 1);
  states.steps.slice(1).forEach((step) => {
    assert.equal(step.state, 'waiting', step.id);
    assert.equal(step.count, 0);
    assert.equal(step.status, 'After Import');
  });
  assert.match(byId(states, 'import').sentence, /Import a model/u);
  assert.match(byId(states, 'run').sentence, /^Waits for Import: Import a model/u, 'a waiting step says what it waits for');
});

test('Every state has exactly one next while a step is not done, and none when all are done', () => {
  const allDone = buildStepStates({
    readiness: {
      datasetReady: true, topologyCheckReady: true, masterDataReady: true, enrichmentUnresolvedCount: null,
      validationEvaluated: true, validationReady: true, projectDataBlockerCodes: [],
    },
    runState: 'CURRENT',
    accuracyReferenceLoaded: true,
  });
  assert.equal(nextOf(allDone).length, 0);
  assert.ok(allDone.steps.every((step) => step.state === 'done'));
  assert.match(stepHeadingMarkup(byId(allDone, 'results')), /^<p class="load-calc-step-heading" data-step-heading="results" data-step-state="done" data-step-count="0"><strong>Step 8 · Results:<\/strong>/u);
});

test('Accepted values reviewed on another model (a 3D Edit commit): Enrichment is next and says to re-check them', () => {
  const states = buildStepStates({
    readiness: {
      datasetReady: true, topologyCheckReady: true, masterDataReady: true, enrichmentUnresolvedCount: null,
      enrichmentRebindCount: 117, validationEvaluated: true, validationReady: true, projectDataBlockerCodes: [],
    },
    runState: 'STALE',
  });
  assert.equal(states.nextStepId, 'enrichment');
  assert.equal(byId(states, 'enrichment').status, 'Re-check values');
  assert.equal(byId(states, 'enrichment').count, 117);
  assert.match(byId(states, 'enrichment').sentence, /^The model changed after 117 values were accepted. .*Re-check accepted values/u);
  assert.equal(byId(states, 'run').status, 'Out of date');
});

// The 1885S flow, through the app's own controllers and stores.
const run = await runHeadless1885S();
const { createWorkflowReadiness } = await import('../src/workspace/load-calc-consumer-controller.js');
const { evaluateCurrentTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const { topologyEditFindingReviewStore } = await import('../src/workspace/topology-edit/topology-edit-finding-review-store.js');
const { engineeringModelStore } = await import('../src/workspace/engineering-model-store.js');
const { runResultState } = await import('../src/workspace/engineering-loads/support-load-summary.js');
const { renderEmpiricalPreflightView } = await import('../src/workspace/empirical-preflight-view.js');
const { projectDataStore } = await import('../src/workspace/project-data/project-data-store.js');
const { LINE_END_CONDITIONS_PATH } = await import('../src/workspace/routes/line-end-conditions.js');

const context = { datasetId: run.dataset.datasetId };
function statesNow() {
  const topologyCheck = evaluateCurrentTopologyCheck();
  const readiness = createWorkflowReadiness(context, topologyCheck);
  return { topologyCheck, readiness, states: buildStepStates({ readiness, runState: runResultState(engineeringModelStore.getDistribution()) }) };
}

test('1885S after Run: steps 1-8 done, Accuracy (optional) is next', () => {
  const { states } = statesNow();
  assert.equal(nextOf(states).length, 1);
  assert.equal(states.nextStepId, 'accuracy');
  assert.match(byId(states, 'accuracy').status, /Optional/u);
  states.steps.slice(0, 8).forEach((step) => assert.equal(step.state, 'done', `${step.id}: ${step.sentence}`));
  assert.equal(byId(states, 'topology').status, '2 skipped', 'the 2 continuity skips show on the bar');
});

test('1885S before Run (continuity open): Check Topology is next and its count is the page\'s list', () => {
  const before = evaluateCurrentTopologyCheck();
  const skipped = before.skippedFindings || [];
  assert.equal(skipped.length, 2);
  skipped.forEach((finding) => topologyEditFindingReviewStore.restoreFinding(before, finding.id, new Date().toISOString()));
  const { states, topologyCheck } = statesNow();
  assert.equal(nextOf(states).length, 1);
  const topology = byId(states, 'topology');
  assert.equal(topology.state, 'next');
  assert.equal(topology.count, topologyCheck.blockingFindings.length, 'same count as the Check Topology list');
  assert.equal(topology.status, '2 to fix or skip');
  assert.match(topology.sentence, /^2 pipe continuity problems to fix or skip/u);
  // Later steps that are not done wait for it.
  states.steps.filter((step) => step.state !== 'done' && step.id !== 'topology').forEach((step) => assert.ok(['waiting', 'blocked'].includes(step.state)));
  // Skip them again, as the sample does.
  topologyCheck.blockingFindings.forEach((finding) => topologyEditFindingReviewStore.skipFinding(topologyCheck, finding.id, 'ACCEPTED_FOR_CURRENT_CALCULATION', new Date().toISOString()));
  assert.equal(statesNow().states.nextStepId, 'accuracy');
});

function inputCheckPage() {
  const container = { innerHTML: '', dataset: {} };
  const state = renderEmpiricalPreflightView(container, context);
  return { issues: state.issues.length, html: container.innerHTML };
}

test('1885S with the Run out of date: Run is next; Input Check is done and its page agrees (the stale seal is not an input problem)', () => {
  projectDataStore.update(LINE_END_CONDITIONS_PATH, { 'TEST|KEY': 'FREE' }, { source: 'test', locator: 'out of date' }, true);
  const page = inputCheckPage();
  const { states } = statesNow();
  assert.equal(nextOf(states).length, 1);
  assert.equal(states.nextStepId, 'run');
  assert.equal(byId(states, 'run').status, 'Out of date');
  assert.equal(byId(states, 'results').status, 'Out of date');
  assert.equal(byId(states, 'preflight').state, 'done');
  assert.equal(page.issues, 0, 'the Input Check page lists no input problem');
  assert.match(page.html, /data-input-issue-count="0"/u);
  assert.match(page.html, /data-seal-needs-renewal/u, 'the page says Run seals the input again');
});

test('1885S with a fitting weight removed: Enrichment is next with 1 unresolved; Input Check counts what its page lists', async () => {
  const { nonFeaEnrichmentStore } = await import('../src/workspace/enrichment/non-fea-enrichment-store.js');
  const record = nonFeaEnrichmentStore.getSnapshot().acceptedRecords.find((row) => row.recordId.startsWith('sample-assumption:'));
  nonFeaEnrichmentStore.removeAccepted(record.recordId);
  const page = inputCheckPage();
  const { states } = statesNow();
  assert.ok(page.issues > 0, 'the page lists the missing weight');
  const preflight = byId(states, 'preflight');
  assert.equal(nextOf(states).length, 1);
  assert.equal(states.nextStepId, 'enrichment');
  assert.equal(byId(states, 'enrichment').count, 1, 'the one component that lost its weight');
  assert.equal(preflight.state, 'blocked');
  assert.equal(preflight.count, page.issues, 'bar count = the page’s "issues need attention" count');
  assert.match(page.html, new RegExp(`data-input-issue-count="${preflight.count}"`, 'u'));
});

test('A READY report with live Input Check issues (e.g. after a Line List change): Input Check is not done and counts the issues', () => {
  const states = buildStepStates({
    readiness: {
      datasetReady: true, topologyCheckReady: true, masterDataReady: true, enrichmentUnresolvedCount: null,
      validationEvaluated: true, validationReady: true, validationBlockerCount: 2, projectDataBlockerCodes: [],
    },
    runState: 'STALE',
  });
  const preflight = states.steps.find((step) => step.id === 'preflight');
  assert.equal(states.nextStepId, 'preflight');
  assert.equal(preflight.state, 'next');
  assert.equal(preflight.count, 2);
  assert.equal(preflight.sentence, '2 issues listed in Input Check.');
});
