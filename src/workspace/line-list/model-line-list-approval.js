// Approve Line List rows proposed from the model source (next-5 step 5).
//
// Only on the owner's press: the chosen proposals become Line List rows marked
// origin MODEL_SOURCE, put through the same normalizer as an uploaded file, and
// added to the Line List master next to the uploaded rows (which always win).
// The master gets a new hash, Project Data binds it, so a current Run goes out
// of date. Uploading or re-mapping a Line List replaces the master: approved
// model rows are then dropped and offered again for lines still missing.
import { masterDataController } from '../master-data-controller.js';
import { autoMapMasterColumns } from '../master-data-events-handler.js';
import { normalizeLineList } from '../master-data-normalizers.js';
import { autoBindMasterSources } from '../master-data-ui.js';
import { sha256Utf8 } from '../enrichment/authorized-staged-json-write-contract.js';
import { WorkspaceState } from '../workspace-state.js';
import {
  MODEL_SOURCE_ORIGIN,
  lineListRawRow,
  mergeModelRows,
  modelLineListReview,
  modelSourceLineKeys,
} from './derive-from-source.js';

/** The proposals for the model loaded now, against the Line List loaded now. */
export function currentModelLineListReview() {
  return modelLineListReview({
    dataset: WorkspaceState.getSnapshot()?.dataset || null,
    lineRows: masterDataController.getMasterData()?.lineList?.normalizedRows || [],
  });
}

/**
 * Approve the proposals for these line keys (only lines with no Line List row).
 * @param {string[]} lineKeys ('*' for every line still to review)
 * @returns {Promise<{ approved: string[] }>}
 */
export async function approveModelLineListRows(lineKeys) {
  const review = currentModelLineListReview();
  const wanted = new Set(lineKeys.map(String));
  const chosen = review.toReview.filter((proposal) => wanted.has('*') || wanted.has(proposal.lineKey));
  if (!chosen.length) return { approved: [] };

  const rawRows = chosen.map(lineListRawRow);
  const fieldMap = autoMapMasterColumns(rawRows, 'lineList') || {};
  const normalized = normalizeLineList(rawRows, fieldMap);
  const modelRows = normalized.map((row, index) => ({
    ...row,
    origin: MODEL_SOURCE_ORIGIN,
    modelSource: { sources: { ...chosen[index].sources }, missing: [...chosen[index].missing], branches: [...chosen[index].branches] },
  }));
  modelRows.forEach((row, index) => {
    if (String(row.lineKey) !== chosen[index].lineKey) {
      throw new Error(`The Line List normalizer gave line ${row.lineKey} for the model line ${chosen[index].lineKey}.`);
    }
  });

  const current = masterDataController.getMasterData()?.lineList || {};
  const rows = mergeModelRows(current.normalizedRows || [], modelRows);
  const uploadedName = (current.normalizedRows || []).some((row) => row.origin !== MODEL_SOURCE_ORIGIN) ? current.fileName : '';
  const modelCount = modelSourceLineKeys(rows).length;
  const fileName = uploadedName
    ? `${uploadedName.replace(/ \+ from the model source \(\d+ lines?\)$/u, '')} + from the model source (${modelCount} line${modelCount === 1 ? '' : 's'})`
    : `From the model source (${modelCount} line${modelCount === 1 ? '' : 's'})`;
  const sourceHash = await sha256Utf8(JSON.stringify(rows.map(({ _sourceProvenance, ...row }) => row)));
  masterDataController.commitMasterImport('lineList', {
    rawRows: current.rawRows || [],
    fieldMap: Object.keys(current.fieldMap || {}).length ? current.fieldMap : fieldMap,
    normalizedRows: rows,
    diagnostics: current.diagnostics || [],
    fileName,
    sheetName: current.sheetName || '',
    sourceMetadata: { sourceHash, byteLength: null },
  });
  await autoBindMasterSources();
  return { approved: chosen.map((proposal) => proposal.lineKey) };
}
