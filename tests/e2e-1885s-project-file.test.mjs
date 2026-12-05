// Save and reopen a project (next-5-coding-steps, step 2), on the 1885S sample.
// Save -> clear every store -> Open -> Run gives the same sealed input hash
// and the same schedule CSV; a changed model or a newer file is refused with
// a plain message and changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';
import { semanticHash } from '../src/core/shared-piping-model/index.js';
import { EVENT_TOPICS } from '../src/workspace/event-topics.js';
import { WorkspaceState } from '../src/workspace/workspace-state.js';
import { engineeringModelStore } from '../src/workspace/engineering-model-store.js';
import { masterDataController } from '../src/workspace/master-data-controller.js';
import { projectDataStore } from '../src/workspace/project-data/project-data-store.js';
import { nonFeaEnrichmentStore } from '../src/workspace/enrichment/non-fea-enrichment-store.js';
import { nonFeaCommonInputStore } from '../src/workspace/non-fea-common-input-store.js';
import { accuracySettingsStore } from '../src/workspace/accuracy/accuracy-settings-store.js';
import { topologyEditFindingReviewStore } from '../src/workspace/topology-edit/topology-edit-finding-review-store.js';
import { evaluateCurrentTopologyCheck } from '../src/workspace/topology-edit/topology-edit-check-runtime.js';
import { currentFrictionLoads } from '../src/workspace/load-calc-consumer-controller.js';
import { buildSupportRestraintTable } from '../src/workspace/support-sites/support-restraint-table.js';
import { sampleAssumptionItems, sampleAssumptionSources } from '../src/workspace/sample-project/sample-assumption-notice.js';
import { buildSupportLoadSchedule } from '../src/workspace/report/support-load-schedule.js';
import { scheduleCsv } from '../src/workspace/report/support-load-schedule-export.js';
import { LINE_END_CONDITIONS_PATH, lineEndReviewRows } from '../src/workspace/routes/line-end-conditions.js';
import { saveLineEndPicks } from '../src/workspace/routes/line-end-save.js';
import { forgetDatasetSource } from '../src/workspace/project-file/dataset-source.js';
import { collectProjectFile } from '../src/workspace/project-file/project-file-save.js';
import { openProjectFile } from '../src/workspace/project-file/project-file-open.js';
import { PROJECT_FILE_SECTIONS, projectFileText } from '../src/workspace/project-file/project-file-format.js';

const run = await runHeadless1885S();
const { engineeringModelController, eventBus } = run;

// Decisions beyond the sample, so the file has something in every section:
// one line end set (Project Data) and an accuracy tolerance (not the default).
const lineEnds = evaluateCurrentTopologyCheck().continuity.lineEnds;
const firstEnd = lineEndReviewRows(lineEnds, {})[0];
saveLineEndPicks(projectDataStore, lineEnds, { [firstEnd.key]: 'FIXED' }, { today: '2026-12-04' });
accuracySettingsStore.update({ tolerancePct: 12 }, 'Test: tolerance 12 %');

function runAndSchedule() {
  const runtime = engineeringModelController.calculateCurrentCommonInput();
  assert.ok(runtime, 'the Run goes through');
  const distribution = engineeringModelStore.getDistribution();
  const profile = projectDataStore.getProfile();
  const acceptedRecords = nonFeaEnrichmentStore.getSnapshot().acceptedRecords;
  const schedule = buildSupportLoadSchedule({
    distribution,
    horizontal: currentFrictionLoads(distribution),
    restraintTable: buildSupportRestraintTable({
      supportSiteModel: engineeringModelStore.getSupportSiteModel(),
      routePartitionModel: engineeringModelStore.getRoutePartitionModel(),
      profile,
    }),
    runtime,
    topologyCheck: evaluateCurrentTopologyCheck(),
    sampleAssumptions: sampleAssumptionItems({ acceptedRecords, profile }),
    assumptionSources: sampleAssumptionSources({ acceptedRecords }),
    createdAt: '2026-12-04T00:00:00.000Z',
  });
  return {
    sealHash: runtime.commonInputSealSemanticHash,
    sealedContentHash: sealedContentHash(nonFeaCommonInputStore.getCommonInput()),
    csv: scheduleCsv(schedule),
    datasetId: WorkspaceState.getSnapshot().dataset.datasetId,
  };
}

// The seal records the time it was made (seal.confirmedAt). After Open the
// input is sealed again, so the seal hash and the schedule's "Sealed input
// hash", "Run id" and "Project Data hash" lines carry the new time. The round trip compares the
// sealed content without that time, and the CSV with only those two lines set aside.
function sealedContentHash(commonInput) {
  const { semanticHash: _whole, seal, ...content } = JSON.parse(JSON.stringify(commonInput));
  const { confirmedAt: _time, semanticHash: _sealHash, ...sealContent } = seal;
  return semanticHash({ ...content, seal: sealContent });
}
// "Project Data hash" on the schedule is the hash of the profile the Run
// projects, which carries the seal hash, so it moves with the seal time too;
// the Project Data itself is checked equal below.
const TIME_BOUND_LINES = /^# (Run id|Sealed input hash|Project Data hash): .*$/gmu;
const withoutTimeBoundLines = (csv) => csv.replace(TIME_BOUND_LINES, '# $1: (time-bound)');

const before = runAndSchedule();
const semanticHashOfSavedProfile = projectDataStore.getSemanticHash();
// Control: a second Run with nothing changed.
await new Promise((resolve) => setTimeout(resolve, 5));
const control = runAndSchedule();
const saved = await collectProjectFile({ savedAt: '2026-12-04T10:00:00.000Z' });
const storeState = () => ({
  datasetId: WorkspaceState.getSnapshot().dataset?.datasetId ?? null,
  projectData: projectDataStore.getSemanticHash(),
  accepted: nonFeaEnrichmentStore.getSnapshot().acceptedRecords.length,
});

test('1885S: Save collects every section; the Line List is accepted values only', () => {
  assert.deepEqual(saved.problems, []);
  assert.deepEqual(Object.keys(saved.file.sections), [...PROJECT_FILE_SECTIONS]);
  const { model, masters, projectData, acceptedValues, continuityReview, accuracySettings } = saved.file.sections;
  assert.equal(model.sourceName, 'Sjson.json');
  assert.equal(model.sha256, run.dataset.sourceSha256);
  assert.equal(model.encoding, 'utf-8');
  assert.equal(masters.lineList.kind, 'ACCEPTED_ROWS');
  assert.equal(masters.lineList.normalizedRows.length, run.lineRows.length);
  assert.ok(!('rawRows' in masters.lineList), 'no Line List source rows in the file');
  ['pipingClass', 'weight', 'materialMap'].forEach((key) => assert.equal(masters[key].kind, 'BUNDLED'));
  assert.deepEqual(projectData.profile.topology.lineEndConditions.value, { [firstEnd.key]: 'FIXED' });
  assert.equal(acceptedValues.records.length, nonFeaEnrichmentStore.getSnapshot().acceptedRecords.length);
  assert.ok(continuityReview.receipts.length > 0, 'the sample Run skipped continuity points, with reasons');
  assert.equal(accuracySettings.tolerancePct, 12);
  assert.equal(saved.rows.length, PROJECT_FILE_SECTIONS.length, 'one readable row per section');
  assert.match(saved.fileName, /^Sjson-2026-12-04\.loadcalc\.json$/u);
  assert.equal(saved.text.includes('\r'), false, 'LF line ends');
  console.log(`project file ${(saved.text.length / 1e6).toFixed(2)} MB; sections:\n${saved.rows.map((row) => `  ${row.section}: ${row.holds}`).join('\n')}`);
});

test('1885S: a changed model or a newer file is refused with a plain message and changes nothing', async () => {
  const unchanged = storeState();
  // Model content edited, hashes left as saved: the section check catches it.
  const edited = structuredClone(saved.file);
  edited.sections.model.content = edited.sections.model.content.replace('"', ' "');
  let result = await openProjectFile(projectFileText(edited), { eventBus, baseUrl: '/' });
  assert.equal(result.opened, false);
  assert.match(result.problems.join(' '), /Model file: changed after it was saved/u);
  // Model content edited and its section hash redone: the model's own SHA-256 catches it.
  edited.sectionHashes.model = semanticHash(edited.sections.model);
  result = await openProjectFile(projectFileText(edited), { eventBus, baseUrl: '/' });
  assert.equal(result.opened, false);
  assert.match(result.problems.join(' '), /Model file: its content does not match the hash recorded in the project file/u);
  // A file from a newer version.
  result = await openProjectFile(projectFileText({ ...saved.file, version: 2, schema: 'loadcalc-project.v2' }), { eventBus, baseUrl: '/' });
  assert.equal(result.opened, false);
  assert.match(result.problems.join(' '), /from a newer version of LOADCALC/u);
  // A bundled master the app does not have.
  const otherMaster = structuredClone(saved.file);
  otherMaster.sections.masters.weight.sourceHash = 'f'.repeat(64);
  otherMaster.sectionHashes.masters = semanticHash(otherMaster.sections.masters);
  result = await openProjectFile(projectFileText(otherMaster), { eventBus, baseUrl: '/' });
  assert.match(result.problems.join(' '), /The master version differs/u);
  assert.deepEqual(storeState(), unchanged, 'a refused file changes nothing');
});

test('1885S: Save -> clear every store -> Open -> Run gives the same sealed input and the same schedule CSV (apart from the seal time)', async () => {
  // Clear every store, as a fresh browser would be.
  eventBus.publish(EVENT_TOPICS.DATASET_CLEAR_REQUESTED, {});
  masterDataController.clear();
  projectDataStore.clear();
  nonFeaEnrichmentStore.clear();
  nonFeaCommonInputStore.clear();
  accuracySettingsStore.replace(null);
  globalThis.localStorage.clear();
  forgetDatasetSource();
  assert.equal(WorkspaceState.getSnapshot().dataset, null);
  assert.equal(masterDataController.getMasterData().lineList.normalizedRows.length, 0);
  assert.equal(topologyEditFindingReviewStore.exportDatasetReview(before.datasetId).receipts.length, 0);

  const opened = await openProjectFile(saved.text, { eventBus, baseUrl: '/' });
  assert.deepEqual(opened.problems, []);
  assert.equal(opened.opened, true);
  assert.equal(accuracySettingsStore.get().tolerancePct, 12);
  assert.deepEqual(projectDataStore.getProfile().topology.lineEndConditions.value, { [firstEnd.key]: 'FIXED' });

  const after = runAndSchedule();
  assert.equal(after.datasetId, before.datasetId);
  // Control: a second Run with nothing changed keeps the same seal.
  assert.equal(control.sealHash, before.sealHash);
  assert.equal(control.sealedContentHash, before.sealedContentHash);
  assert.equal(withoutTimeBoundLines(control.csv), withoutTimeBoundLines(before.csv));
  // After Open: the same, and nothing more.
  assert.notEqual(after.sealHash, before.sealHash, 'sealed again after Open, at a new time');
  assert.equal(after.sealedContentHash, before.sealedContentHash, 'same sealed input, apart from the seal time');
  assert.equal(withoutTimeBoundLines(after.csv), withoutTimeBoundLines(before.csv), 'same schedule CSV, byte for byte, apart from the three seal-time lines');
  assert.equal(projectDataStore.getSemanticHash(), semanticHashOfSavedProfile, 'same Project Data');
  assert.equal(after.csv.length, before.csv.length, 'same length: the time-bound lines differ only in their hex digits');

  // Saving again gives the same file.
  const again = await collectProjectFile({ savedAt: '2026-12-04T10:00:00.000Z' });
  assert.deepEqual(again.problems, []);
  PROJECT_FILE_SECTIONS.forEach((name) => assert.equal(again.file.sectionHashes[name], saved.file.sectionHashes[name], `section ${name} saves the same`));
});
