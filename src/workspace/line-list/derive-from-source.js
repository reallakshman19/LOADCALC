// Line List rows proposed from the model source (next-5 step 5). Pure.
//
// The 1885S model source (Sjson) carries no line attributes of its own: each
// branch name holds them, e.g. /ASIM-1885-10"-S8810101-91261M7-HC-01/B1 gives
//   size 10", service S, line number 8810101 (line key S8810101), piping class
//   91261M7.
// Those are proposed, with the branch name they came from. Nothing else is
// filled: the Run also reads material, phase/density, insulation thickness and
// the operating temperature, and the source carries none of them, so each
// proposal lists them as missing. Branches of one line that disagree on a
// value leave it blank and list the disagreement; nothing picks one.
//
// Approved proposals become Line List rows marked origin MODEL_SOURCE. An
// uploaded Line List row always wins over a model row for the same line.
import { parseSjsonBranchIdentity } from '../source-line-identity.js';

export const MODEL_SOURCE_ORIGIN = 'MODEL_SOURCE';

/** Line List columns the source carries (the sample Line List's own headers). */
export const SOURCE_COLUMNS = Object.freeze(['Line number', 'Service', 'Piping class', 'NPS']);

/** Columns the Run reads that the source does not carry: left blank, listed. */
export const MISSING_FROM_SOURCE = Object.freeze([
  Object.freeze({ column: 'Material', usedFor: 'pipe material density' }),
  Object.freeze({ column: 'Phase', usedFor: 'operating fluid density' }),
  Object.freeze({ column: 'Density', usedFor: 'operating fluid density' }),
  Object.freeze({ column: 'Insulation thickness', usedFor: 'insulation weight' }),
  Object.freeze({ column: 'T2', usedFor: 'operating temperature (thermal checks)' }),
]);

const valuesOf = (identity) => ({
  'Line number': identity.lineNumber,
  Service: identity.service,
  'Piping class': identity.pipingClass,
  NPS: String(identity.nominalSize || '').replace(/"$/u, ''),
});

/**
 * @param {{ branchNames: string[] }} input the model's branch names
 * @returns {{ proposals: object[], unparsed: string[] }}
 *   proposals: one per line key, sorted, each
 *     { lineKey, values: {column: text}, sources: {column: 'branch name …'},
 *       branches: string[], disagreements: [{ column, values }], missing }
 *   unparsed: branch names that carry no line identity
 */
export function deriveLineListFromSource({ branchNames = [] } = {}) {
  const byLine = new Map();
  const unparsed = [];
  [...new Set(branchNames.map((name) => String(name || '').trim()).filter(Boolean))].sort().forEach((name) => {
    const identity = parseSjsonBranchIdentity(name);
    if (!identity.lineKey) { unparsed.push(name); return; }
    const entry = byLine.get(identity.lineKey) || { lineKey: identity.lineKey, branches: [], seen: {} };
    entry.branches.push(name);
    Object.entries(valuesOf(identity)).forEach(([column, value]) => {
      if (!value) return;
      (entry.seen[column] ||= new Map());
      if (!entry.seen[column].has(value)) entry.seen[column].set(value, name);
    });
    byLine.set(identity.lineKey, entry);
  });

  const proposals = [...byLine.values()].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map((entry) => {
    const values = {};
    const sources = {};
    const disagreements = [];
    SOURCE_COLUMNS.forEach((column) => {
      const seen = entry.seen[column];
      if (!seen || seen.size === 0) { values[column] = ''; return; }
      if (seen.size > 1) { values[column] = ''; disagreements.push({ column, values: [...seen.keys()] }); return; }
      const [[value, branch]] = [...seen.entries()];
      values[column] = value;
      sources[column] = `branch name ${branch}`;
    });
    const missing = [
      ...SOURCE_COLUMNS.filter((column) => values[column] === ''),
      ...MISSING_FROM_SOURCE.map((row) => row.column),
    ];
    return Object.freeze({
      lineKey: entry.lineKey,
      values: Object.freeze(values),
      sources: Object.freeze(sources),
      branches: Object.freeze(entry.branches),
      disagreements: Object.freeze(disagreements),
      missing: Object.freeze(missing),
    });
  });
  return Object.freeze({ proposals: Object.freeze(proposals), unparsed: Object.freeze(unparsed) });
}

/** The model's branch names, from the workspace dataset's shared model. */
export function branchNamesOfDataset(dataset) {
  return [...new Set((dataset?.sharedModel?.components || [])
    .map((component) => component?.identity?.branchId)
    .filter(Boolean))];
}

/** A Line List raw row for a proposal: the source columns, every other column blank. */
export function lineListRawRow(proposal) {
  const row = {};
  SOURCE_COLUMNS.forEach((column) => { row[column] = proposal.values[column] || ''; });
  MISSING_FROM_SOURCE.forEach(({ column }) => { row[column] = ''; });
  return row;
}

const isModelRow = (row) => row?.origin === MODEL_SOURCE_ORIGIN;
const uploadedOnly = (rows) => (rows || []).filter((row) => !isModelRow(row));

/**
 * The proposals set against the Line List loaded now.
 * @returns {{ toReview: object[], approved: object[], covered: object[] }}
 *   toReview: lines with no Line List row (uploaded or approved)
 *   approved: lines whose row is an approved model row
 *   covered:  lines the uploaded Line List has (it wins), each with the
 *             differences { column, uploaded, model } on the source columns
 */
export function compareWithLineList(proposals, lineRows) {
  const uploaded = new Map(uploadedOnly(lineRows).map((row) => [String(row.lineKey), row]));
  const approvedKeys = new Set((lineRows || []).filter(isModelRow).map((row) => String(row.lineKey)));
  const toReview = [];
  const approved = [];
  const covered = [];
  proposals.forEach((proposal) => {
    const row = uploaded.get(proposal.lineKey);
    if (row) {
      const differences = [
        { column: 'Piping class', uploaded: String(row.pipingClass ?? '').trim() },
        { column: 'NPS', uploaded: String(row.convertedBore ?? '').trim() },
      ].filter(({ column, uploaded: value }) => proposal.values[column] && value && proposal.values[column] !== value)
        .map((difference) => ({ ...difference, model: proposal.values[difference.column] }));
      covered.push({ proposal, differences });
    } else if (approvedKeys.has(proposal.lineKey)) approved.push(proposal);
    else toReview.push(proposal);
  });
  return { toReview, approved, covered };
}

/**
 * Line List rows with approved model rows added: every uploaded row is kept,
 * and a model row only for a line the upload does not have.
 */
export function mergeModelRows(lineRows, modelRows) {
  const uploaded = uploadedOnly(lineRows);
  const keys = new Set(uploaded.map((row) => String(row.lineKey)));
  const model = new Map();
  [...(lineRows || []).filter(isModelRow), ...(modelRows || [])].forEach((row) => {
    if (!keys.has(String(row.lineKey))) model.set(String(row.lineKey), row);
  });
  return [...uploaded, ...[...model.values()].sort((a, b) => String(a.lineKey).localeCompare(String(b.lineKey)))];
}

/** The proposals for a dataset, set against its Line List rows. */
export function modelLineListReview({ dataset = null, lineRows = [] } = {}) {
  const derived = deriveLineListFromSource({ branchNames: branchNamesOfDataset(dataset) });
  return { ...derived, ...compareWithLineList(derived.proposals, lineRows), datasetLoaded: Boolean(dataset) };
}

/** Line keys whose Line List row came from the model source. */
export function modelSourceLineKeys(lineRows) {
  return [...new Set((lineRows || []).filter(isModelRow).map((row) => String(row.lineKey)))].sort();
}
