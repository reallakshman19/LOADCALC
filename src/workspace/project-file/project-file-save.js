// Save a project (next-5 step 2): collect every store's saved decisions into
// one loadcalc-project.v1 file. Reads the stores through their public
// functions only; writes nothing.
import { semanticHash } from '../../core/shared-piping-model/index.js';
import { createNonFeaEnrichmentSidecar } from '../../core/non-fea-enrichment/index.js';
import { WorkspaceState } from '../workspace-state.js';
import { masterDataController } from '../master-data-controller.js';
import { projectDataStore } from '../project-data/project-data-store.js';
import { nonFeaEnrichmentStore } from '../enrichment/non-fea-enrichment-store.js';
import { nonFeaCommonInputStore } from '../non-fea-common-input-store.js';
import { topologyEditFindingReviewStore } from '../topology-edit/topology-edit-finding-review-store.js';
import { accuracySettingsStore } from '../accuracy/accuracy-settings-store.js';
import { datasetSourceFor } from './dataset-source.js';
import { bundledMasterFor } from './bundled-masters.js';
import {
  buildProjectFile,
  describeProjectFile,
  encodeModelBytes,
  projectFileName,
  projectFileText,
  sha256Hex,
} from './project-file-format.js';

/**
 * Collects the open project. Returns { problems } when it cannot be saved,
 * else { file, text, fileName, rows, warnings }.
 * @param {{ savedAt?: string }} [options]
 */
export async function collectProjectFile({ savedAt = new Date().toISOString() } = {}) {
  const problems = [];
  const warnings = [];
  const dataset = WorkspaceState.getSnapshot().dataset;
  if (!dataset?.datasetId || !dataset.sharedModel) return { problems: ['Load a model first: there is nothing to save.'] };
  if (dataset.editAudit || Number(dataset.version || 0) > 0) {
    problems.push('The model has 3D edits. A project file holds the model file as it was loaded, so it cannot hold these edits yet. Save the edited model from 3D Edit first, or reload the model.');
  }
  const source = datasetSourceFor(dataset);
  if (!source) {
    problems.push('The model file is not in memory (the page was reloaded after it loaded). Load the model again, then save.');
  } else {
    const sha256 = await sha256Hex(source.bytes);
    if (!dataset.sourceSha256 || sha256 !== dataset.sourceSha256) {
      problems.push('The model in memory does not match the loaded model\'s hash. Load the model again, then save.');
    }
  }

  const masters = {};
  const masterData = masterDataController.getMasterData();
  for (const key of ['pipingClass', 'weight', 'materialMap']) {
    const master = masterData[key];
    const bundled = bundledMasterFor(key);
    if (!master?.normalizedRows?.length) {
      problems.push(`The ${bundled.words} master is not ready yet (still loading, or not mapped). Wait a moment, check Master Data, then save.`);
      continue;
    }
    if (master.sourceHash !== bundled.sourceHash) {
      problems.push(`The ${bundled.words} master is not the app's bundled one. A project file holds only the bundled ${bundled.words} master in this version.`);
      continue;
    }
    masters[key] = {
      kind: 'BUNDLED',
      fileName: bundled.fileName,
      sourceHash: bundled.sourceHash,
      byteLength: bundled.byteLength,
      fieldMap: master.fieldMap || {},
      diagnostics: master.diagnostics || [],
      rowCount: master.normalizedRows.length,
      normalizedRowsHash: semanticHash(JSON.parse(JSON.stringify(master.normalizedRows))),
    };
  }
  const lineList = masterData.lineList;
  masters.lineList = (lineList?.normalizedRows?.length || lineList?.fileName) ? {
    kind: 'ACCEPTED_ROWS',
    fileName: lineList.fileName || '',
    sheetName: lineList.sheetName || '',
    sourceHash: lineList.sourceHash || '',
    byteLength: lineList.byteLength ?? null,
    fieldMap: lineList.fieldMap || {},
    normalizedRows: lineList.normalizedRows || [],
    diagnostics: lineList.diagnostics || [],
  } : null;
  if (problems.length) return { problems };

  const enrichment = nonFeaEnrichmentStore.getSnapshot();
  if (enrichment.proposals.length) {
    warnings.push(`${enrichment.proposals.length} proposals are still waiting for review. They are not saved; generate them again after Open.`);
  }
  if (enrichment.stale) warnings.push('The accepted values are bound to a different model and stay out of date after Open.');
  const acceptedValues = enrichment.acceptedRecords.length
    ? createNonFeaEnrichmentSidecar({ sourceSemanticHash: enrichment.boundSourceSemanticHash, records: enrichment.acceptedRecords })
    : null;

  const encoded = encodeModelBytes(source.bytes);
  const file = buildProjectFile({
    model: {
      sourceName: source.sourceName,
      datasetId: dataset.datasetId,
      sha256: dataset.sourceSha256,
      byteLength: source.bytes.length,
      encoding: encoded.encoding,
      content: encoded.content,
    },
    masters,
    projectData: { profile: projectDataStore.getProfile(), origin: projectDataStore.getOrigin() },
    acceptedValues,
    continuityReview: topologyEditFindingReviewStore.exportDatasetReview(dataset.datasetId),
    inputCheckSettings: nonFeaCommonInputStore.getSnapshot().configuration,
    accuracySettings: accuracySettingsStore.get(),
  }, { savedAt });
  return {
    file,
    text: projectFileText(file),
    fileName: projectFileName(source.sourceName, savedAt),
    rows: describeProjectFile(file),
    warnings,
    problems: [],
  };
}
