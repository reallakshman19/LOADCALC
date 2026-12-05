// Line List rows from the model source (next-5 step 5), on 1885S, through the
// app's own stores.
//   With the sample Line List: every model line is covered by it, nothing is
//   proposed, and no label is added (the e2e numbers stay as pinned: nothing
//   changes until a model row is approved).
//   With no Line List: every pipe's line is unresolved; approving the model's
//   rows gives every pipe a line, the Masters step is done, the Run is out of
//   date, Input Check is reached and lists what is left, and Results and the
//   schedule name each line whose row came from the model.
//   Loading the Line List again: the uploaded rows win and the model rows go.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';

const run = await runHeadless1885S();
const { masterDataController } = await import('../src/workspace/master-data-controller.js');
const { parseMasterFile, autoMapMasterColumns } = await import('../src/workspace/master-data-events-handler.js');
const { normalizeLineList } = await import('../src/workspace/master-data-normalizers.js');
const { autoBindMasterSources } = await import('../src/workspace/master-data-ui.js');
const { currentModelLineListReview, approveModelLineListRows } = await import('../src/workspace/line-list/model-line-list-approval.js');
const { MODEL_SOURCE_ORIGIN, MISSING_FROM_SOURCE } = await import('../src/workspace/line-list/derive-from-source.js');
const { buildLoadCalcMasterEnrichmentProposals } = await import('../src/workspace/load-calc-master-candidates.js');
const { WorkspaceState } = await import('../src/workspace/workspace-state.js');
const { projectDataStore } = await import('../src/workspace/project-data/project-data-store.js');
const { projectDataEntry } = await import('../src/workspace/project-data/project-data-contract.js');
const { createWorkflowReadiness, currentFrictionLoads } = await import('../src/workspace/load-calc-consumer-controller.js');
const { evaluateCurrentTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const { buildStepStates } = await import('../src/workspace/workflow/step-states.js');
const { engineeringModelStore } = await import('../src/workspace/engineering-model-store.js');
const { runResultState } = await import('../src/workspace/engineering-loads/support-load-summary.js');
const { renderEmpiricalPreflightView } = await import('../src/workspace/empirical-preflight-view.js');
const { nonFeaEnrichmentStore } = await import('../src/workspace/enrichment/non-fea-enrichment-store.js');
const { sampleAssumptionItems, sampleAssumptionSources } = await import('../src/workspace/sample-project/sample-assumption-notice.js');
const { buildSupportRestraintTable } = await import('../src/workspace/support-sites/support-restraint-table.js');
const { buildSupportLoadSchedule } = await import('../src/workspace/report/support-load-schedule.js');

const context = { datasetId: run.dataset.datasetId };
const lineList = () => masterDataController.getMasterData().lineList;
const states = () => buildStepStates({
  readiness: createWorkflowReadiness(context, evaluateCurrentTopologyCheck()),
  runState: runResultState(engineeringModelStore.getDistribution()),
});
const stepOf = (id) => states().steps.find((step) => step.id === id);
const generate = () => buildLoadCalcMasterEnrichmentProposals({
  dataset: WorkspaceState.getSnapshot().dataset,
  masters: masterDataController.getMasterData(),
  projectProfile: projectDataStore.getProfile(),
});
const pipeCount = WorkspaceState.getSnapshot().dataset.sharedModel.components.filter((c) => c.type === 'PIPE').length;

function schedule() {
  const distribution = engineeringModelStore.getDistribution();
  const profile = projectDataStore.getProfile();
  const acceptedRecords = nonFeaEnrichmentStore.getSnapshot().acceptedRecords;
  const lineRows = lineList().normalizedRows;
  return buildSupportLoadSchedule({
    distribution,
    horizontal: currentFrictionLoads(distribution),
    restraintTable: buildSupportRestraintTable({
      supportSiteModel: engineeringModelStore.getSupportSiteModel(),
      routePartitionModel: engineeringModelStore.getRoutePartitionModel(),
      profile,
    }),
    runtime: engineeringModelStore.getCurrentCommonInputExecution(),
    topologyCheck: evaluateCurrentTopologyCheck(),
    sampleAssumptions: sampleAssumptionItems({ acceptedRecords, profile, lineRows }),
    assumptionSources: sampleAssumptionSources({ acceptedRecords, lineRows }),
    createdAt: '2026-12-04T00:00:00.000Z',
  });
}

async function loadSampleLineList() {
  const fileName = 'sample-1885s-line-list.csv';
  const bytes = fs.readFileSync(new URL(`../public/master-data/${fileName}`, import.meta.url));
  const parsed = await parseMasterFile(new Blob([bytes]), fileName, 'lineList');
  const fieldMap = autoMapMasterColumns(parsed.rawRows, 'lineList') || {};
  masterDataController.commitMasterImport('lineList', {
    rawRows: parsed.rawRows, fieldMap, normalizedRows: normalizeLineList(parsed.rawRows, fieldMap), diagnostics: [],
    fileName, sheetName: parsed.sheetName, sourceMetadata: parsed.sourceMetadata,
  });
  await autoBindMasterSources();
}

const sampleHash = lineList().sourceHash;

test('With the sample Line List: every model line is covered, nothing is proposed, no label is added', () => {
  assert.equal(runResultState(engineeringModelStore.getDistribution()), 'CURRENT');
  const review = currentModelLineListReview();
  assert.equal(review.proposals.length, 5);
  assert.equal(review.toReview.length, 0);
  assert.deepEqual(review.covered.map((row) => `${row.proposal.lineKey}:${row.differences.length}`),
    ['S8810101:0', 'S8810103:0', 'S8810111:0', 'S8810112:0', 'S8811951:0'], 'the model agrees with the sample Line List');
  assert.equal(lineList().normalizedRows.filter((row) => row.origin === MODEL_SOURCE_ORIGIN).length, 0);
  assert.ok(!sampleAssumptionItems({ lineRows: lineList().normalizedRows }).some((item) => /model source/u.test(item)));
  assert.ok(!schedule().rows.some((row) => /model source/u.test(row.sampleAssumptions)));
});

test('With no Line List: approving the model\'s rows gives every pipe a line; Masters done, Run out of date, Input Check reached and listing what is left', async () => {
  masterDataController.commitMasterImport('lineList', { rawRows: [], fieldMap: {}, normalizedRows: [], fileName: '', sourceMetadata: {} });
  const unresolved = generate().blockers.filter((row) => row.code === 'LOAD_CALC_MASTER_LINE_UNRESOLVED');
  assert.equal(unresolved.length, pipeCount, 'no Line List: no pipe has a line');
  assert.equal(stepOf('masters').state === 'done', false, 'Masters is not done without a Line List');
  assert.equal(currentModelLineListReview().toReview.length, 5);

  const { approved } = await approveModelLineListRows(['*']);
  assert.deepEqual(approved, ['S8810101', 'S8810103', 'S8810111', 'S8810112', 'S8811951']);
  const master = lineList();
  assert.equal(master.fileName, 'From the model source (5 lines)');
  assert.match(master.sourceHash, /^[0-9a-f]{64}$/u);
  assert.notEqual(master.sourceHash, sampleHash);
  assert.equal(projectDataEntry(projectDataStore.getProfile(), 'sourcesAndUnits.lineListSource').evidence.sourceHash, master.sourceHash, 'Project Data binds the new Line List');
  master.normalizedRows.forEach((row) => {
    assert.equal(row.origin, MODEL_SOURCE_ORIGIN);
    assert.equal(row.pipingClass, '91261M7');
    ['material', 'phase', 'density', 'insThk', 't2'].forEach((field) => assert.equal(String(row[field] ?? ''), '', `${row.lineKey} ${field} stays blank`));
    assert.deepEqual(row.modelSource.missing, MISSING_FROM_SOURCE.map((item) => item.column));
  });

  const after = generate();
  assert.equal(after.blockers.filter((row) => row.code === 'LOAD_CALC_MASTER_LINE_UNRESOLVED').length, 0, 'every pipe finds its line');
  const fluid = after.proposals.filter((p) => p.record.fieldId === 'OPERATING_FLUID_DENSITY');
  assert.equal(fluid.length, pipeCount);
  assert.ok(fluid.every((p) => p.record.authority === 'PROJECT_CONFIGURED_DEFAULT'), 'no density from the model: the labelled Project Data fallback is proposed');

  assert.equal(stepOf('masters').state, 'done');
  assert.equal(runResultState(engineeringModelStore.getDistribution()), 'STALE', 'a changed Line List puts the Run out of date');
  const container = { innerHTML: '', dataset: {} };
  const page = renderEmpiricalPreflightView(container, context);
  assert.ok(page.issues.length > 0, 'Input Check lists what is left');
  console.log(`Input Check issues: ${page.issues.map((issue) => `${issue.scope}/${issue.code}`).join(', ')}`);
  assert.ok(page.issues.some((issue) => issue.code === 'STALE_SOURCE_HASH'), 'Project Data that cites the old Line List is listed');
  const preflight = stepOf('preflight');
  assert.notEqual(preflight.state, 'done', 'the bar does not call Input Check READY while its page lists issues');
  assert.equal(preflight.count, page.issues.length, 'bar count = the page\'s list');
  assert.match(stepOf('defaults').sentence, /The entry "Operating fluid densities" cites the Line List, which has changed since it was saved/u,
    'Calculation Defaults names the entry to check');

  const items = sampleAssumptionItems({ lineRows: master.normalizedRows });
  assert.match(items.at(-1), /^Line List rows for 5 line\(s\) are from the model source/u);
  const rows = schedule().rows;
  assert.ok(rows.length > 0);
  const named = rows.filter((row) => /Line List row from the model source for line S/u.test(row.sampleAssumptions));
  assert.ok(named.length > 0, 'the schedule names the line on each support');
  assert.ok(rows.filter((row) => row.line).every((row) => /model source/u.test(row.sampleAssumptions)), 'every support with a line is named');
});

test('Loading the Line List again: the uploaded rows win and the model rows go', async () => {
  await loadSampleLineList();
  assert.equal(lineList().sourceHash, sampleHash);
  assert.equal(lineList().normalizedRows.filter((row) => row.origin === MODEL_SOURCE_ORIGIN).length, 0);
  assert.equal(currentModelLineListReview().covered.length, 5);
  assert.equal(projectDataEntry(projectDataStore.getProfile(), 'sourcesAndUnits.lineListSource').evidence.sourceHash, sampleHash);
});
