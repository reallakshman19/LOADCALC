// Guidance in place of error codes (next-5 step 3). Pure.
//
// One table from each blocker code to a plain sentence and one action button.
// Example: "43 pipes have no Line List entry" -> [Open Master Data]. The codes
// themselves stay under "Details for checking", as Results already does.
//
// The table starts with the codes the empty app and the 1885S flow raise
// (tests/guidance-messages.test.mjs walks them). A code that is not in the
// table still gets a plain sentence (FALLBACK), never the bare code.

import { isSealRow } from './input-check-issues.js';

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const pipes = (n) => plural(n, 'pipe');

/** The buttons a guidance line can carry. */
export const GUIDANCE_ACTIONS = Object.freeze({
  IMPORT: Object.freeze({ kind: 'import', label: 'Import a model' }),
  DEFAULTS: Object.freeze({ kind: 'tab', tab: 'project-data', label: 'Open Calculation Defaults' }),
  MASTERS: Object.freeze({ kind: 'tab', tab: 'masters', label: 'Open Master Data' }),
  LINE_LIST: Object.freeze({ kind: 'tab', tab: 'masters', label: 'Import Line List' }),
  ENRICHMENT: Object.freeze({ kind: 'tab', tab: 'enrichment', label: 'Open Enrichment & Overrides' }),
  FITTING_WEIGHTS: Object.freeze({ kind: 'tab', tab: 'enrichment', label: 'Review fitting weights' }),
  TOPOLOGY: Object.freeze({ kind: 'tab', tab: 'topology', label: 'Open Check Topology' }),
  RUN: Object.freeze({ kind: 'tab', tab: 'verify', label: 'Go to Run' }),
  QUALIFICATION: Object.freeze({ kind: 'quick-fix', action: 'create-qualification-profile', label: 'Create profile' }),
});

const MASTER_NAMES = Object.freeze({
  lineList: 'Line List', pipingClass: 'Piping Class', weight: 'Weights', materialMap: 'Material Map',
});

/** "lineList is required but not current." -> "Line List". */
function masterNamesOf(rows) {
  const names = rows
    .map((row) => /^(\w+) is required/u.exec(String(row?.message || ''))?.[1])
    .filter(Boolean)
    .map((key) => MASTER_NAMES[key] || key);
  return [...new Set(names)];
}

const listText = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * code -> { sentence(n, rows, extra), action }. n is the count of rows with
 * that code (for the per-pipe proposal codes, the number of pipes), unless
 * extra.count says otherwise (for coverage codes, the unresolved components).
 */
export const GUIDANCE = Object.freeze({
  // Input Check (the common checker's status rows).
  ACTIVE_SOURCE_HASH_MISSING: {
    sentence: () => 'No model is loaded, so Calculation Defaults cannot be checked yet.',
    action: GUIDANCE_ACTIONS.IMPORT,
  },
  MASTER_NOT_READY: {
    sentence: (n, rows) => {
      const names = masterNamesOf(rows);
      return names.length
        ? `The ${listText(names)} master${names.length === 1 ? ' is' : 's are'} not loaded (or not mapped).`
        : `${plural(n, 'required master')} not loaded (or not mapped).`;
    },
    action: GUIDANCE_ACTIONS.MASTERS,
  },
  MISSING_VALUE: {
    sentence: (n) => `Calculation Defaults has ${plural(n, 'value')} still to fill.`,
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  STALE_SOURCE_HASH: {
    sentence: () => 'A Calculation Defaults value cites a source (the model or a master) that has changed since it was saved. Check it and save it again.',
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  GRAVITY_BASIS_REQUIRED: {
    sentence: () => 'Calculation Defaults needs the gravity basis.',
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  ACTIVE_LOAD_CASES_REQUIRED: {
    sentence: () => 'Calculation Defaults needs at least one active load case.',
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  CONFIGURED_DEFAULT_LEDGER_STALE: {
    sentence: () => 'Calculation Defaults changed after their defaults were applied. Open it and save again.',
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  MASS_COVERAGE_INCOMPLETE: {
    sentence: (n) => `${plural(n, 'component')} ${n === 1 ? 'has' : 'have'} no weight: valves or fittings with no master row. Give them a fitting weight.`,
    action: GUIDANCE_ACTIONS.FITTING_WEIGHTS,
  },
  SECTION_COVERAGE_INCOMPLETE: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no outer diameter or wall thickness: the Piping Class master has no row for their class and bore.`,
    action: GUIDANCE_ACTIONS.ENRICHMENT,
  },
  FLEXURAL_COVERAGE_INCOMPLETE: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no bending stiffness (no section or material). Accept their section values in Enrichment.`,
    action: GUIDANCE_ACTIONS.ENRICHMENT,
  },
  QUALIFICATION_PROFILE_REQUIRED: {
    sentence: () => 'No locked qualification profile is chosen for the weight and sustained-load checks.',
    action: GUIDANCE_ACTIONS.QUALIFICATION,
  },

  // "Generate proposals from approved masters" (one row per pipe).
  LOAD_CALC_MASTER_LINE_UNRESOLVED: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no Line List entry.`,
    action: GUIDANCE_ACTIONS.LINE_LIST,
  },
  LOAD_CALC_MASTER_BORE_UNRESOLVED: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no bore in the model.`,
    action: GUIDANCE_ACTIONS.TOPOLOGY,
  },
  LOAD_CALC_MASTER_CLASS_UNRESOLVED: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'is on a line' : 'are on lines'} with no piping class in the Line List.`,
    action: GUIDANCE_ACTIONS.LINE_LIST,
  },
  LOAD_CALC_MASTER_CLASS_ROW_UNMATCHED: {
    sentence: (n) => `${pipes(n)}: the Piping Class master has no row for their class and bore.`,
    action: GUIDANCE_ACTIONS.MASTERS,
  },
  LOAD_CALC_MASTER_WALL_THICKNESS_MISSING: {
    sentence: (n) => `${pipes(n)}: the matching Piping Class row has no wall thickness.`,
    action: GUIDANCE_ACTIONS.MASTERS,
  },
  LOAD_CALC_MASTER_OUTER_DIAMETER_MISSING: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} a bore that is not a standard size, so the outer diameter is not known.`,
    action: GUIDANCE_ACTIONS.ENRICHMENT,
  },
  LOAD_CALC_MASTER_DENSITY_MISSING: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no material density: Calculation Defaults has no density for the material, and no default.`,
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  LOAD_CALC_MASTER_OPERATING_FLUID_DENSITY_MISSING: {
    sentence: (n) => `${pipes(n)} ${n === 1 ? 'has' : 'have'} no fluid density: the Line List gives none, and Calculation Defaults has no default.`,
    action: GUIDANCE_ACTIONS.DEFAULTS,
  },
  // Check Topology findings have their own plain words
  // (routes/continuity-review-words.js) and are not listed here.
});

/** Any seal row: the input changed after the last seal. Not an input problem. */
export const SEAL_GUIDANCE = Object.freeze({
  sentence: () => 'The sealed input is out of date (an input changed after the last Run). Run seals it again.',
  action: GUIDANCE_ACTIONS.RUN,
});

/** A code not in the table: still a sentence, never the bare code. */
export const FALLBACK_GUIDANCE = Object.freeze({
  sentence: (n) => `${plural(n, 'input check')} did not pass. See "Details for checking" for what the checker found.`,
  action: null,
});

/**
 * Plain guidance for every code among the rows, in first-seen order.
 * @param {Array<{code?: string, scope?: string, message?: string}>} rows
 * @param {{ countByCode?: Record<string, number> }} [extra] counts that
 *   are not one per row (coverage codes count components)
 * @returns {Array<{code: string, count: number, sentence: string, action: object|null, known: boolean, seal: boolean, rows: object[]}>}
 */
export function guidanceForRows(rows, { countByCode = {} } = {}) {
  const groups = new Map();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const seal = isSealRow(row);
    const code = seal ? 'SEAL' : String(row?.code || 'UNSPECIFIED');
    const group = groups.get(code) || { code, seal, rows: [] };
    group.rows.push(row);
    groups.set(code, group);
  });
  return [...groups.values()].map((group) => {
    const entry = group.seal ? SEAL_GUIDANCE : (GUIDANCE[group.code] || FALLBACK_GUIDANCE);
    const count = Number.isFinite(countByCode[group.code]) ? countByCode[group.code] : group.rows.length;
    return Object.freeze({
      code: group.code,
      count,
      sentence: entry.sentence(count, group.rows),
      action: entry.action,
      known: group.seal || Boolean(GUIDANCE[group.code]),
      seal: group.seal,
      rows: Object.freeze(group.rows),
    });
  });
}

/** One code's guidance (count rows with that code). */
export function guidanceForCode(code, rows = [], count = undefined) {
  const own = rows.length ? rows : [{ code }];
  return guidanceForRows(own, { countByCode: count === undefined ? {} : { [code]: count } })[0];
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The action button for a guidance line ('' when it has none). */
export function guidanceActionMarkup(action, className = 'button') {
  if (!action) return '';
  const label = `${escapeHtml(action.label)} →`;
  if (action.kind === 'import') return `<button type="button" class="${className}" data-load-calc-import>${label}</button>`;
  if (action.kind === 'quick-fix') return `<button type="button" class="${className}" data-quick-fix-action="${escapeHtml(action.action)}">${label}</button>`;
  return `<button type="button" class="${className}" data-load-calc-tab="${escapeHtml(action.tab)}">${label}</button>`;
}

/** The codes, kept for checking, in a fold. */
export function detailsForCheckingMarkup(lines) {
  const items = (lines || []).filter(Boolean);
  if (!items.length) return '';
  return `<details class="guidance-details"><summary>Details for checking</summary><ul>${items.map((line) => `<li>${line}</li>`).join('')}</ul></details>`;
}

/** Plain text for a gate or checker state word. */
export function plainState(state) {
  return ({
    READY: 'Ready', BLOCKED: 'Blocked', PARTIALLY_READY: 'Partly ready', STALE: 'Out of date',
    NOT_EVALUATED: 'Not checked', NOT_SEALED: 'Not sealed', NOT_LOADED: 'Not loaded', WARNING: 'Warning',
  })[state] || String(state ?? '').replace(/_/gu, ' ').toLowerCase().replace(/^./u, (c) => c.toUpperCase());
}
