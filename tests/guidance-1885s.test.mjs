// Guidance in place of error codes (next-5-coding-steps, step 3), on the 1885S
// flow. The test walks the codes the flow raises: the Input Check status rows
// after the Run, with the Run out of date, with a fitting weight removed, with
// the accepted values, Project Data or masters cleared; "Generate proposals"
// in those states; and the Check Topology findings. Every code has a message,
// and the Input Check page shows no code outside its "Details for checking" folds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';
import { guidanceForRows } from '../src/workspace/workflow/guidance-messages.js';
import { codesShownOutsideFolds } from './helpers/guidance-check.mjs';

const run = await runHeadless1885S();
const { evaluateCurrentNonFeaInputCheckStatus } = await import('../src/workspace/non-fea-common-input-check-adapter.js');
const { renderEmpiricalPreflightView } = await import('../src/workspace/empirical-preflight-view.js');
const { masterDataController } = await import('../src/workspace/master-data-controller.js');
const { projectDataStore } = await import('../src/workspace/project-data/project-data-store.js');
const { nonFeaEnrichmentStore } = await import('../src/workspace/enrichment/non-fea-enrichment-store.js');
const { buildLoadCalcMasterEnrichmentProposals } = await import('../src/workspace/load-calc-master-candidates.js');
const { WorkspaceState } = await import('../src/workspace/workspace-state.js');
const { LINE_END_CONDITIONS_PATH } = await import('../src/workspace/routes/line-end-conditions.js');
const { evaluateCurrentTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const { continuityFixWords } = await import('../src/workspace/routes/continuity-review-words.js');

const context = { datasetId: run.dataset.datasetId };
const GATE_STATE_CODES = new Set(['BLOCKED', 'PARTIALLY_READY', 'STALE', 'NOT_EVALUATED', 'NOT_SEALED']);
const raised = new Map(); // code -> states that raised it

function walk(state) {
  const { status } = evaluateCurrentNonFeaInputCheckStatus();
  const rows = status.blockers.filter((row) => !(GATE_STATE_CODES.has(row.code) && !['COMMON_INPUT', 'H_SEAL_EXPORT'].includes(row.scope)));
  const proposals = buildLoadCalcMasterEnrichmentProposals({
    dataset: WorkspaceState.getSnapshot().dataset,
    masters: masterDataController.getMasterData(),
    projectProfile: projectDataStore.getProfile(),
  });
  const lines = [...guidanceForRows(rows), ...guidanceForRows(proposals.blockers)];
  lines.forEach((line) => {
    if (!raised.has(line.code)) raised.set(line.code, new Set());
    raised.get(line.code).add(state);
    assert.ok(line.known, `${state}: ${line.code} has a message`);
  });
  const container = { innerHTML: '', dataset: {} };
  renderEmpiricalPreflightView(container, context);
  assert.deepEqual(codesShownOutsideFolds(container.innerHTML), [], `${state}: no code shown outside the folds`);
  return { lines, proposals, html: container.innerHTML };
}

test('1885S: every code the flow raises has a message; no code shows outside the folds', () => {
  walk('after Run');

  const topology = evaluateCurrentTopologyCheck();
  const findings = [...(topology.blockingFindings || []), ...(topology.skippedFindings || [])];
  assert.ok(findings.length > 0, 'the sample has skipped continuity points');
  // Check Topology has its own plain words: a label, a sentence and how to fix it.
  findings.forEach((finding) => {
    assert.ok(finding.sourceLabel && finding.message, `${finding.kind} has a label and a sentence`);
    assert.doesNotMatch(`${finding.sourceLabel} ${finding.message}`, /\b[A-Z]+_[A-Z_]+\b/u);
    assert.notEqual(continuityFixWords(finding.continuityType), continuityFixWords('CHECK'), `${finding.kind} has its own fix words`);
    raised.set(finding.kind, new Set(['topology']));
  });

  projectDataStore.update(LINE_END_CONDITIONS_PATH, { 'TEST|KEY': 'FREE' }, { source: 'test', locator: 'out of date' }, true);
  const stale = walk('Run out of date');
  assert.ok(stale.lines.some((line) => line.seal), 'the stale seal gets the one seal message');

  const record = nonFeaEnrichmentStore.getSnapshot().acceptedRecords.find((row) => row.recordId.startsWith('sample-assumption:'));
  nonFeaEnrichmentStore.removeAccepted(record.recordId);
  const weight = walk('fitting weight removed');
  const mass = weight.lines.find((line) => line.code === 'MASS_COVERAGE_INCOMPLETE');
  assert.ok(mass, 'the missing weight is raised');
  assert.match(weight.html, /data-guidance-codes="[^"]*MASS_COVERAGE_INCOMPLETE[^"]*"/u);
  assert.match(weight.html, /1 component has no weight/u, 'the page counts the one component');
  assert.match(weight.html, /data-load-calc-tab="enrichment">Review fitting weights →/u);

  nonFeaEnrichmentStore.clear();
  walk('accepted values cleared');

  projectDataStore.clear();
  const noDefaults = walk('Project Data cleared');
  const pipeCount = noDefaults.proposals.summary.pipeCount;
  const density = noDefaults.lines.find((line) => line.code === 'LOAD_CALC_MASTER_DENSITY_MISSING');
  assert.equal(density?.sentence, `${pipeCount} pipes have no material density: Calculation Defaults has no density for the material, and no default.`);

  masterDataController.clear();
  const noMasters = walk('masters cleared');
  const line = noMasters.lines.find((entry) => entry.code === 'LOAD_CALC_MASTER_LINE_UNRESOLVED');
  assert.equal(line?.sentence, `${pipeCount} pipes have no Line List entry.`, 'the plan\'s example, on the sample');
  assert.equal(line.action.label, 'Import Line List');

  // The codes this flow raises today (a new one must be added to the table).
  const expected = [
    'CONTINUITY_DEAD_END', 'LOAD_CALC_MASTER_DENSITY_MISSING', 'LOAD_CALC_MASTER_LINE_UNRESOLVED',
    'LOAD_CALC_MASTER_OPERATING_FLUID_DENSITY_MISSING', 'MASS_COVERAGE_INCOMPLETE', 'MASTER_NOT_READY', 'MISSING_VALUE', 'SEAL',
  ];
  assert.deepEqual([...raised.keys()].sort(), expected, [...raised].map(([code, states]) => `${code}: ${[...states].join(', ')}`).join('\n'));
});
