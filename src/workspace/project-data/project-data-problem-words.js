// Which Calculation Defaults entry needs attention, in words. Pure.
// The Project Data audit gives { path, code, message } rows; the step bar and
// the Calculation Defaults heading name each entry from them instead of
// saying only "1 issue".
import { projectDataFieldDefinition } from './project-data-fields.js';

const SOURCE_NAMES = Object.freeze({
  dataset: 'the model',
  lineList: 'the Line List',
  pipingClass: 'the piping class master',
  componentWeight: 'the component weight master',
});

const labelOf = (path) => `The entry "${projectDataFieldDefinition(path)?.label || String(path || '?')}"`;

/** One sentence for one audit row. */
export function projectDataProblemText({ path, code, message } = {}) {
  const label = labelOf(path);
  if (code === 'STALE_SOURCE_HASH') {
    const sourceKey = String(message || '').match(/active (\w+) source/u)?.[1];
    const source = SOURCE_NAMES[sourceKey] || 'its source';
    return `${label} cites ${source}, which has changed since it was saved: check the value against ${source} loaded now and save it again.`;
  }
  if (code === 'MISSING_VALUE') return `${label} is empty.`;
  if (code === 'NOT_APPROVED') return `${label} is not approved yet.`;
  if (code === 'MISSING_EVIDENCE') return `${label} has no source recorded.`;
  return `${label}: ${String(message || code || 'needs attention').replace(/\.$/u, '')}.`;
}

/** Sentences for the audit rows, one per entry and problem, in path order. */
export function projectDataProblemTexts(errors = []) {
  const seen = new Set();
  return [...errors]
    .filter((row) => row?.path && row.path !== 'schema' && row.path !== 'workflow')
    .sort((a, b) => String(a.path).localeCompare(String(b.path)))
    .filter((row) => {
      const key = `${row.path}|${row.code}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(projectDataProblemText);
}
