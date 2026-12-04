// Open a project (next-5 step 2): check a loadcalc-project.v1 file, then
// restore each store through its own public functions.
//
// Every check runs before anything changes. If anything does not match (the
// model hash, a master, a saved review, the Project Data), the problems are
// listed and nothing is opened. Run results are not in the file: press Run
// after Open; the sealed input must come out the same as before the Save.
import { semanticHash } from '../../core/shared-piping-model/index.js';
import { createNonFeaEnrichmentSidecar, NON_FEA_ENRICHMENT_SCHEMAS } from '../../core/non-fea-enrichment/index.js';
import { EVENT_TOPICS } from '../event-topics.js';
import { WorkspaceState } from '../workspace-state.js';
import { normalizeWorkspaceDataset } from '../dataset-adapter.js';
import { parseJsonBytes } from '../tree-panel-dataset-load.js';
import { autoMapMasterColumns } from '../master-data-events-handler.js';
import { masterDataController } from '../master-data-controller.js';
import { normalizeMaterialMap, normalizePipingClass, normalizeWeight } from '../master-data-normalizers.js';
import { checkRestorableProfile, projectDataStore } from '../project-data/project-data-store.js';
import { nonFeaEnrichmentStore } from '../enrichment/non-fea-enrichment-store.js';
import { nonFeaCommonInputStore } from '../non-fea-common-input-store.js';
import {
  checkSavedDatasetReview,
  topologyEditFindingReviewStore,
} from '../topology-edit/topology-edit-finding-review-store.js';
import { accuracySettingsStore } from '../accuracy/accuracy-settings-store.js';
import { bundledMasterFor, bundledMasterRawRows } from './bundled-masters.js';
import { decodeModelBytes, describeProjectFile, readProjectFile, sha256Hex } from './project-file-format.js';

const BUNDLED_KEYS = Object.freeze(['pipingClass', 'weight', 'materialMap']);
const NORMALIZERS = Object.freeze({ pipingClass: normalizePipingClass, weight: normalizeWeight, materialMap: normalizeMaterialMap });

/**
 * @param {string} text the project file's text
 * @param {object} options
 * @param {{ publish: Function }} options.eventBus the app EventBus
 * @param {Function} [options.fetchFn] fetch, for the bundled piping class master
 * @param {string} [options.baseUrl] site root the bundled files are served under
 * @param {(text: string) => void} [options.onProgress]
 * @returns {Promise<{ opened: boolean, problems: string[], rows?: object[], notes?: string[] }>}
 */
export async function openProjectFile(text, {
  eventBus,
  fetchFn = globalThis.fetch,
  baseUrl = String(import.meta.env?.BASE_URL || '/'),
  onProgress = () => {},
} = {}) {
  if (!eventBus || typeof eventBus.publish !== 'function') throw new TypeError('Open project needs the app EventBus.');
  onProgress('Checking the project file…');
  const read = readProjectFile(text);
  if (!read.file) return { opened: false, problems: read.problems };
  const s = read.file.sections;
  const checked = await checkSections(s, { fetchFn, baseUrl });
  if (checked.problems.length) return { opened: false, problems: checked.problems };

  // Nothing has changed so far. From here each store is restored in turn.
  onProgress('Loading the model…');
  eventBus.publish(EVENT_TOPICS.DATASET_LOAD_REQUESTED, {
    rawPackage: checked.rawPackage,
    sourceName: s.model.sourceName,
    sourceBytes: checked.modelBytes,
    sourceSha256: s.model.sha256,
  });
  const dataset = WorkspaceState.getSnapshot().dataset;
  if (dataset?.datasetId !== s.model.datasetId || !dataset?.sharedModel) {
    return { opened: false, problems: ['The model did not load; see the message in the Dataset Tree. Nothing else was opened.'] };
  }

  onProgress('Restoring masters and saved decisions…');
  await masterDataController.restorePromise;
  restoreMasters(s.masters, checked.masterRows);
  applySavedDecisions(s, dataset);
  const restored = storeHashes(dataset);

  // The app reacts to a new model and to master changes a moment later
  // (automatic proposals and source bindings). Let that finish, then check
  // that every store still holds what the file says, and put back any that moved.
  await settle();
  const moved = movedSections(restored, dataset);
  const notes = [];
  if (moved.length) {
    restoreMasters(s.masters, checked.masterRows);
    applySavedDecisions(s, dataset);
    await settle();
    const stillMoved = movedSections(restored, dataset);
    notes.push(`Put back after the app changed them on load: ${moved.join(', ')}.`);
    if (stillMoved.length) notes.push(`Still different from the file: ${stillMoved.join(', ')}. Check them before the Run.`);
  }
  notes.push('Run results are not saved in a project file. Seal the input and press Run.');
  return { opened: true, problems: [], rows: describeProjectFile(read.file), notes };
}

async function checkSections(s, { fetchFn, baseUrl }) {
  const problems = [];
  // Model: the exact bytes, the recorded hash, the same dataset id.
  let modelBytes = null;
  let rawPackage = null;
  try {
    modelBytes = decodeModelBytes(s.model);
    const sha256 = await sha256Hex(modelBytes);
    if (sha256 !== s.model.sha256 || modelBytes.length !== s.model.byteLength) {
      problems.push(`Model file: its content does not match the hash recorded in the project file (file ${String(s.model.sha256).slice(0, 12)}…, content ${sha256.slice(0, 12)}…). The file was changed after it was saved.`);
    } else {
      rawPackage = parseJsonBytes(modelBytes);
      const dataset = normalizeWorkspaceDataset(rawPackage, s.model.sourceName, { sourceBytes: modelBytes, sourceSha256: sha256 });
      if (dataset.datasetId !== s.model.datasetId) {
        problems.push(`Model file: this version of the app reads it as ${dataset.datasetId}, not ${s.model.datasetId} as saved. The saved decisions would not match it.`);
      }
    }
  } catch (error) {
    problems.push(`Model file: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Bundled masters: the app's own copy must give the same accepted rows.
  const masterRows = {};
  for (const key of BUNDLED_KEYS) {
    const saved = s.masters?.[key];
    const bundled = bundledMasterFor(key);
    if (saved?.kind !== 'BUNDLED') {
      problems.push(`Masters: the ${bundled.words} master in the file is not the bundled one; this version opens only bundled ${bundled.words} masters.`);
      continue;
    }
    if (saved.sourceHash !== bundled.sourceHash) {
      problems.push(`Masters: the file used ${saved.fileName} with hash ${String(saved.sourceHash).slice(0, 12)}…; this app bundles ${bundled.fileName} with hash ${bundled.sourceHash.slice(0, 12)}…. The master version differs.`);
      continue;
    }
    try {
      const current = masterDataController.getMasterData()[key];
      const inApp = current?.sourceHash === bundled.sourceHash && current.rawRows?.length;
      const rawRows = inApp ? current.rawRows : await bundledMasterRawRows(key, { fetchFn, baseUrl });
      // The app's column auto-map adds derived columns (e.g. convertedBore) to
      // the source rows before they are normalised; rows read afresh get the same.
      if (!inApp) autoMapMasterColumns(rawRows, key);
      const normalizedRows = NORMALIZERS[key](rawRows, saved.fieldMap || {});
      if (semanticHash(JSON.parse(JSON.stringify(normalizedRows))) !== saved.normalizedRowsHash) {
        problems.push(`Masters: the ${bundled.words} master's accepted rows in this app differ from the ones the file used (${normalizedRows.length} rows here, ${saved.rowCount} saved).`);
      } else {
        masterRows[key] = { rawRows, normalizedRows };
      }
    } catch (error) {
      problems.push(`Masters: the ${bundled.words} master could not be checked: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const lineList = s.masters?.lineList;
  if (lineList !== null && (lineList?.kind !== 'ACCEPTED_ROWS' || !Array.isArray(lineList.normalizedRows))) {
    problems.push('Masters: the Line List in the file is not readable.');
  }

  // Project Data, accepted values, review, Input Check settings.
  checkRestorableProfile(s.projectData?.profile, s.projectData?.origin)
    .forEach((message) => problems.push(`Project Data: ${message}`));
  if (s.acceptedValues !== null) {
    try {
      if (s.acceptedValues?.schema !== NON_FEA_ENRICHMENT_SCHEMAS.SIDECAR) throw new TypeError('not an accepted-values list');
      if (createNonFeaEnrichmentSidecar(s.acceptedValues).semanticHash !== s.acceptedValues.semanticHash) throw new TypeError('its integrity check failed');
    } catch (error) {
      problems.push(`Accepted values: ${error instanceof Error ? error.message : String(error)}.`);
    }
  }
  checkSavedDatasetReview(s.continuityReview).forEach((message) => problems.push(`Check Topology skips: ${message}`));
  if (s.continuityReview?.datasetId && s.continuityReview.datasetId !== s.model.datasetId) {
    problems.push('Check Topology skips: they belong to another model.');
  }
  const settings = s.inputCheckSettings;
  if (!settings || !Array.isArray(settings.requestedMethods) || !Array.isArray(settings.requestedLoadCases)) {
    problems.push('Input Check settings: not readable.');
  }
  if (!s.accuracySettings || typeof s.accuracySettings !== 'object') problems.push('Accuracy settings: not readable.');
  return { problems, modelBytes, rawPackage, masterRows };
}

function restoreMasters(masters, masterRows) {
  const current = masterDataController.getMasterData();
  for (const key of BUNDLED_KEYS) {
    const saved = masters[key];
    const { rawRows, normalizedRows } = masterRows[key];
    const slot = current[key];
    const same = slot?.sourceHash === saved.sourceHash
      && slot.rawRows === rawRows
      && semanticHash(slot.fieldMap || {}) === semanticHash(saved.fieldMap || {})
      && semanticHash(JSON.parse(JSON.stringify(slot.normalizedRows || []))) === saved.normalizedRowsHash;
    if (same) continue;
    masterDataController.commitMasterImport(key, {
      rawRows,
      fieldMap: saved.fieldMap || {},
      normalizedRows,
      diagnostics: saved.diagnostics || [],
      fileName: saved.fileName,
      sourceMetadata: { sourceHash: saved.sourceHash, byteLength: saved.byteLength },
    });
  }
  const lineList = masters.lineList;
  // Accepted values only: the source rows of a client Line List are never in the file.
  masterDataController.commitMasterImport('lineList', {
    rawRows: [],
    fieldMap: lineList?.fieldMap || {},
    normalizedRows: lineList?.normalizedRows || [],
    diagnostics: lineList?.diagnostics || [],
    fileName: lineList?.fileName || '',
    sheetName: lineList?.sheetName || '',
    sourceMetadata: { sourceHash: lineList?.sourceHash || '', byteLength: lineList?.byteLength ?? null },
  });
}

function applySavedDecisions(s, dataset) {
  projectDataStore.restoreProfile(s.projectData.profile, s.projectData.origin);
  nonFeaEnrichmentStore.clear();
  nonFeaEnrichmentStore.loadSource(dataset.sharedModel.semanticHash);
  if (s.acceptedValues) nonFeaEnrichmentStore.importAcceptedSidecar(s.acceptedValues);
  nonFeaCommonInputStore.clear();
  nonFeaCommonInputStore.configure(s.inputCheckSettings);
  topologyEditFindingReviewStore.importDatasetReview(s.continuityReview);
  accuracySettingsStore.replace(s.accuracySettings);
}

/** What each restored store holds, as hashes. */
function storeHashes(dataset) {
  const json = (value) => semanticHash(JSON.parse(JSON.stringify(value ?? null)));
  const enrichment = nonFeaEnrichmentStore.getSnapshot();
  return {
    'Project Data': json({ profile: projectDataStore.getProfile(), origin: projectDataStore.getOrigin() }),
    'accepted values': json({ records: enrichment.acceptedRecords, bound: enrichment.boundSourceSemanticHash, proposals: enrichment.proposals.length }),
    'Input Check settings': json(nonFeaCommonInputStore.getSnapshot().configuration),
    'Check Topology skips': json(topologyEditFindingReviewStore.exportDatasetReview(dataset.datasetId)),
    masters: json(Object.fromEntries(Object.entries(masterDataController.getMasterData())
      .filter(([key]) => key !== 'config' && key !== 'version')
      .map(([key, master]) => [key, { fieldMap: master.fieldMap, normalizedRows: master.normalizedRows, sourceHash: master.sourceHash }]))),
  };
}

/** Sections whose store no longer holds what was restored. */
function movedSections(restored, dataset) {
  const now = storeHashes(dataset);
  return Object.keys(restored).filter((name) => restored[name] !== now[name]);
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0)).then(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
