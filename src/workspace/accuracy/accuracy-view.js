// Load Calc "Accuracy" step, after Results (next-3-phases plan, phase 2 step 4):
// upload a stiffness-based reference, review the node → support and load case
// mapping, then see each support within / outside the target.
// The reference file stays in this browser tab only: it is not saved, sent or
// committed (it may be a client document). The owner's mappings and the
// small-load floor are kept by accuracy-settings-store.js (not Project Data,
// so saving them does not put the Run out of date).
import { parseReferenceCsv } from './reference-import.js';
import {
  CASE_NOT_COMPARED,
  IGNORE_REFERENCE_POINT,
  loadCaseMappingRows,
  referenceMappingRows,
  siteTag,
} from './reference-mapping.js';
import { compareWithReference } from './accuracy-comparison.js';

// The uploaded reference (memory only) and the last save message.
let reference = null;
let lastNote = { text: '', until: 0 };
const NOTE_MS = 6000;

const STATUS_WORDS = Object.freeze({
  SAVED: 'set by you',
  TAG: 'same tag',
  AMBIGUOUS: 'tag on several supports: pick one',
  PROPOSED: 'proposed by position: approve or pick',
  UNMAPPED: 'not found: pick a support',
  IGNORED: 'not a support (set by you)',
  SAVED_SITE_MISSING: 'saved support not in this model',
});

export const TEMPLATE_CSV = [
  '# vertical: Y',
  '# sign: down-negative',
  'tag,node,case,FX (N),FY (N),FZ (N),X (mm),Y (mm),Z (mm)',
  'PS-12244,10,OPE,0,-4297,0,423170.971,1184.15,1141125',
  '',
].join('\n');

/** Forget the uploaded reference (tests, or a new model). */
export function clearAccuracyReference() {
  reference = null;
}

/** Whether a reference result is loaded (the step bar's Accuracy state). */
export function hasAccuracyReference() {
  return reference !== null;
}

/** Use a parsed reference (tests and the upload). */
export function setAccuracyReference(parsed) {
  reference = parsed;
}

/**
 * @param {HTMLElement} container
 * @param {() => object} provide returns the current input (called on every
 *   render, so a save shows the new Project Data):
 *   { distribution, sites, settings: { tolerancePct, smallLoadFloorN,
 *     floorApproved, toleranceMm, supportMapping, caseMapping }, runCurrent,
 *     onSaveSupportMapping(picks, context), onSaveCaseMapping(picks, context),
 *     onSaveFloor(text) }
 *   context: { reference, mappingRows, caseRows }.
 */
export function renderAccuracyPane(container, provide) {
  if (!container) return;
  const input = provide() || {};
  container.innerHTML = accuracyMarkup({ ...input, reference, note: Date.now() < lastNote.until ? lastNote.text : '' });
  const doc = container.ownerDocument;
  const rerender = () => { if (container.isConnected !== false) renderAccuracyPane(container, provide); };
  const context = () => ({
    reference,
    mappingRows: referenceMappingRows({ reference, sites: input.sites || [], savedMapping: input.settings?.supportMapping, toleranceMm: input.settings?.toleranceMm }),
    caseRows: loadCaseMappingRows(reference?.cases || [], input.settings?.caseMapping),
  });
  const saveWith = (handler, picks) => {
    try {
      const result = handler ? handler(picks, context()) : { changes: [] };
      lastNote = { text: result?.changes?.length ? `Saved: ${result.changes.join('; ')}.` : 'No changes.', until: Date.now() + NOTE_MS };
    } catch (error) {
      lastNote = { text: `Not saved: ${error.message}`, until: Date.now() + NOTE_MS };
    }
    if (container.isConnected === false) {
      // Something else re-rendered the tab: show the note there.
      const live = doc.querySelector('[data-accuracy-note]');
      if (live) live.textContent = lastNote.text;
    } else rerender();
  };

  container.querySelector('[data-accuracy-file]')?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    reference = parseReferenceCsv(await file.text(), { fileName: file.name });
    lastNote = { text: '', until: 0 };
    rerender();
  });
  container.querySelector('[data-accuracy-template]')?.addEventListener('click', () => downloadText(doc, 'accuracy-reference-template.csv', TEMPLATE_CSV));
  container.querySelector('[data-accuracy-clear]')?.addEventListener('click', () => {
    reference = null;
    lastNote = { text: 'Reference removed from this tab.', until: Date.now() + NOTE_MS };
    rerender();
  });
  container.querySelector('[data-accuracy-save-cases]')?.addEventListener('click', () => {
    const picks = Object.fromEntries([...container.querySelectorAll('[data-accuracy-case]')].map((select) => [select.dataset.accuracyCase, select.value]));
    saveWith(input.onSaveCaseMapping, picks);
  });
  container.querySelector('[data-accuracy-save-supports]')?.addEventListener('click', () => {
    const picks = Object.fromEntries([...container.querySelectorAll('[data-accuracy-support]')].map((select) => [select.dataset.accuracySupport, select.value]));
    saveWith(input.onSaveSupportMapping, picks);
  });
  container.querySelector('[data-accuracy-save-floor]')?.addEventListener('click', () => {
    saveWith(input.onSaveFloor, container.querySelector('[data-accuracy-floor]')?.value ?? '');
  });
  container.querySelector('[data-accuracy-approve-proposals]')?.addEventListener('click', () => {
    const picks = Object.fromEntries([...container.querySelectorAll('[data-accuracy-support][data-proposed-site]')].map((select) => [select.dataset.accuracySupport, select.dataset.proposedSite]));
    saveWith(input.onSaveSupportMapping, picks);
  });
}

/** Pure markup (tests call this). */
export function accuracyMarkup({ distribution = null, sites = [], settings = {}, runCurrent = false, reference: parsed = null, note = '' } = {}) {
  const tolerancePct = Number.isFinite(settings.tolerancePct) && settings.tolerancePct > 0 ? settings.tolerancePct : 10;
  const floorN = Number.isFinite(settings.smallLoadFloorN) ? settings.smallLoadFloorN : 500;
  const head = `<div class="engineering-card__header">
      <div><p class="eyebrow">Accuracy check</p><h3>Vertical loads against a stiffness reference</h3></div>
      <span class="status-badge" data-accuracy-state="${parsed ? (parsed.fatal ? 'REFUSED' : 'LOADED') : 'NO_REFERENCE'}">${parsed ? (parsed.fatal ? 'reference refused' : 'reference loaded') : 'no reference'}</span>
    </div>
    <p>Upload the support loads from a stiffness-based program (for example CAESAR II), map its nodes to the supports (saved in this browser), and see which supports are within ${escapeHtml(tolerancePct)} %. LOADCALC does not compute the reference. The file stays in this browser tab only: it is not saved or sent anywhere.</p>
    <p class="accuracy__rule">Rule: allowed difference = ${escapeHtml(tolerancePct)} % × the larger of the reference load and the small-load floor, ${escapeHtml(Math.round(floorN))} N${settings.floorApproved ? ' (set by you)' : ' (placeholder from the plan, not approved: set it below)'}. Below the floor this is ${escapeHtml(Math.round(floorN * tolerancePct / 100))} N, since a percentage of a near-zero load means nothing.</p>
    <p><button type="button" class="button" data-accuracy-template>Download template</button>
      <label class="button">Upload reference CSV <input type="file" accept=".csv,text/csv,.txt" data-accuracy-file hidden></label>
      ${parsed ? '<button type="button" class="button" data-accuracy-clear>Remove reference</button>' : ''}</p>
    <p><label>Small-load floor <input type="number" min="0" step="any" value="${escapeHtml(Math.round(floorN))}" data-accuracy-floor aria-label="Small-load floor in N"> N</label>
      <button type="button" class="button" data-accuracy-save-floor>${settings.floorApproved ? 'Save floor' : 'Approve floor'}</button></p>
    <p data-accuracy-note role="status">${escapeHtml(note)}</p>`;
  if (!parsed) return `<section class="engineering-card accuracy" data-accuracy-pane>${head}</section>`;
  const readBlock = referenceSummaryMarkup(parsed);
  if (parsed.fatal) return `<section class="engineering-card accuracy" data-accuracy-pane>${head}${readBlock}</section>`;
  if (!distribution) {
    return `<section class="engineering-card accuracy" data-accuracy-pane>${head}${readBlock}<p data-accuracy-no-run>Run the calculation first: there are no LOADCALC loads to compare.</p></section>`;
  }
  const mappingRows = referenceMappingRows({ reference: parsed, sites, savedMapping: settings.supportMapping, toleranceMm: settings.toleranceMm });
  const caseRows = loadCaseMappingRows(parsed.cases, settings.caseMapping);
  const comparison = compareWithReference({ distribution, sites, reference: parsed, mappingRows, caseRows, tolerancePct, smallLoadFloorN: floorN });
  return `<section class="engineering-card accuracy" data-accuracy-pane>${head}${readBlock}
    ${runCurrent ? '' : '<p class="accuracy__stale" data-accuracy-run-stale>The Run is out of date: these LOADCALC loads are from the last Run.</p>'}
    ${headlineMarkup(comparison)}
    ${caseMappingMarkup(parsed, caseRows)}
    ${supportMappingMarkup(mappingRows, sites)}
    ${comparison.cases.filter((row) => row.status === 'COMPARED').map((row) => caseTableMarkup(row, comparison)).join('')}
    ${leftOverMarkup(comparison)}
  </section>`;
}

function referenceSummaryMarkup(parsed) {
  const errors = parsed.errors || [];
  const units = Object.entries(parsed.units || {}).map(([key, value]) => `${key} ${value}`).join(', ');
  return `<div data-accuracy-reference>
    <p><strong>${escapeHtml(parsed.fileName)}</strong>${parsed.fatal ? ' refused. Fix it and upload again.' : `: ${parsed.rows.length} rows read, ${parsed.points.length} reference points, cases ${escapeHtml(parsed.cases.join(', ') || 'none')}; vertical ${escapeHtml(parsed.verticalAxis)}, ${escapeHtml(parsed.sign)}${units ? `; ${escapeHtml(units)}` : ''}.`}</p>
    ${(parsed.notes || []).map((line) => `<p class="accuracy__muted">${escapeHtml(line)}</p>`).join('')}
    ${(parsed.warnings || []).length ? `<ul class="accuracy__warnings" data-accuracy-warnings>${parsed.warnings.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
    ${errors.length ? `<details class="accuracy__errors" data-accuracy-unread open><summary>${errors.length} ${parsed.fatal ? 'problem' : 'row'}${errors.length === 1 ? '' : 's'} not read</summary><ul>${errors.map((row) => `<li>${row.line ? `line ${row.line}: ` : ''}${escapeHtml(row.reason)}${row.text ? ` <code>${escapeHtml(row.text)}</code>` : ''}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

function headlineMarkup(comparison) {
  const lines = comparison.cases.map((row) => `<li data-accuracy-headline="${escapeHtml(row.loadCaseId)}">${escapeHtml(row.headline)}${row.summary && Number.isFinite(row.summary.weightDiffPct) ? ` <small>(weight: LOADCALC ${kN(row.summary.loadcalcAppliedN)} kN, reference ${kN(row.summary.referenceSumN)} kN, ${signedPct(row.summary.weightDiffPct)})</small>` : ''}</li>`).join('');
  return `<div class="accuracy__headline" data-accuracy-label="${comparison.label}">
    <p>Method ${escapeHtml(comparison.method || 'unknown')}: vertical loads <strong>${comparison.label}</strong>${comparison.label === 'ACCURATE' ? '' : ' (shown for information; not counted against the target)'}.</p>
    <ul>${lines}</ul></div>`;
}

function caseMappingMarkup(parsed, caseRows) {
  const options = (row) => {
    const auto = parsed.cases.find((name) => name.toUpperCase() === row.loadCaseId);
    const chosen = row.basis === 'OFF' ? CASE_NOT_COMPARED : (row.basis === 'SAVED' ? row.referenceCase : '');
    return [
      ['', auto ? `Same name (${auto})` : '— not set —'],
      ...parsed.cases.filter((name) => name !== auto).map((name) => [name, name]),
      [CASE_NOT_COMPARED, 'Not compared'],
    ].map(([value, label]) => `<option value="${escapeHtml(value)}"${value === chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
  };
  return `<details class="accuracy__mapping" data-accuracy-cases open><summary>Load cases</summary>
    <p>Which reference case is each LOADCALC case? EMPTY is the pipe weight alone, OPE adds the operating contents, HYD the test water.</p>
    <p>${caseRows.map((row) => `<label>${escapeHtml(row.loadCaseId)} <select data-accuracy-case="${escapeHtml(row.loadCaseId)}">${options(row)}</select></label>`).join(' ')}
    <button type="button" class="button" data-accuracy-save-cases>Save load cases</button></p></details>`;
}

function supportMappingMarkup(rows, sites) {
  const sorted = [...sites].sort((a, b) => siteTag(a).localeCompare(siteTag(b), 'en', { numeric: true }));
  const proposals = rows.filter((row) => row.status === 'PROPOSED');
  const needsReview = rows.filter((row) => !['TAG', 'SAVED'].includes(row.status)).length;
  const picker = (row) => {
    const chosen = row.status === 'SAVED' || row.status === 'TAG' ? row.siteId : (row.status === 'IGNORED' ? IGNORE_REFERENCE_POINT : '');
    const options = [
      ['', row.status === 'TAG' ? '— same tag —' : '— not set —'],
      ...sorted.map((site) => [site.siteId, `${siteTag(site)}${row.status === 'PROPOSED' && site.siteId === row.siteId ? ` (proposed, ${row.distanceMm.toFixed(1)} mm)` : ''}`]),
      [IGNORE_REFERENCE_POINT, 'Not a support in this model'],
    ];
    return `<select data-accuracy-support="${escapeHtml(row.ref)}"${row.status === 'PROPOSED' ? ` data-proposed-site="${escapeHtml(row.siteId)}"` : ''} aria-label="Support for ${escapeHtml(row.ref)}">${options.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === chosen && value !== '' ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;
  };
  return `<details class="accuracy__mapping" data-accuracy-supports${needsReview ? ' open' : ''}><summary>Reference nodes → supports: ${rows.length - needsReview} of ${rows.length} mapped${needsReview ? `, ${needsReview} to review` : ''}</summary>
    <p>A tag that matches one support is used as it is. A node with no tag match is proposed by position (within the support grouping tolerance) and is not compared until you approve it. Saved in this browser as your decision.</p>
    <div class="table-scroll"><table class="engineering-table" data-accuracy-support-table>
      <thead><tr><th>Reference</th><th>Node</th><th>Status</th><th>Support</th></tr></thead>
      <tbody>${rows.map((row) => `<tr data-accuracy-ref="${escapeHtml(row.ref)}" data-accuracy-map-status="${row.status}"><td>${escapeHtml(row.tag || '')}</td><td>${escapeHtml(row.node || '')}</td><td>${escapeHtml(STATUS_WORDS[row.status] || row.status)}${row.status === 'SAVED_SITE_MISSING' ? ` (${escapeHtml(row.savedChoice)})` : ''}</td><td>${picker(row)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p><button type="button" class="button button--primary" data-accuracy-save-supports>Save supports</button>
      ${proposals.length ? `<button type="button" class="button" data-accuracy-approve-proposals>Approve the ${proposals.length} proposal${proposals.length === 1 ? '' : 's'} by position</button>` : ''}</p></details>`;
}

const STATUS_TEXT = Object.freeze({ WITHIN: 'within', OUTSIDE: 'outside', NO_LOADCALC_VALUE: 'no LOADCALC value', NO_REFERENCE_VALUE: 'not in this reference case' });

function caseTableMarkup(caseResult, comparison) {
  const { summary } = caseResult;
  const worst = new Set(summary.worst);
  return `<section class="accuracy__case" data-accuracy-case-result="${escapeHtml(caseResult.loadCaseId)}">
    <h4>${escapeHtml(caseResult.loadCaseId)} vs reference ${escapeHtml(caseResult.referenceCase)}: ${summary.within} of ${summary.compared} within ${escapeHtml(comparison.tolerancePct)} %${summary.counted ? '' : ' (SCREENING, not counted)'}</h4>
    <div class="table-scroll"><table class="engineering-table">
      <thead><tr><th>Support</th><th>Reference</th><th>LOADCALC (N)</th><th>Reference (N)</th><th>Difference (N)</th><th>Difference (%)</th><th>Allowed (N)</th><th>Result</th></tr></thead>
      <tbody>${caseResult.rows.map((row) => `<tr data-accuracy-row="${escapeHtml(row.siteId)}" data-accuracy-status="${row.status}"${worst.has(row.siteId) ? ' data-accuracy-worst' : ''}>
        <td>${escapeHtml(row.tag)}</td><td>${escapeHtml(row.refs.join(' + '))}</td>
        <td>${n(row.loadcalcN)}</td><td>${n(row.referenceN)}</td><td>${n(row.diffN)}</td>
        <td>${row.basis === 'SMALL_LOAD' ? 'small load' : (Number.isFinite(row.diffPct) ? signedPct(row.diffPct) : '—')}</td>
        <td>${n(row.allowedN)}</td><td>${STATUS_TEXT[row.status] || row.status}${worst.has(row.siteId) && row.status === 'OUTSIDE' ? ' (worst)' : ''}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="accuracy__muted">Mapped supports add up to LOADCALC ${kN(summary.loadcalcMappedSumN)} kN, reference ${kN(summary.referenceMappedSumN)} kN.</p>
  </section>`;
}

function leftOverMarkup(comparison) {
  const notCompared = comparison.referencePointsNotCompared;
  const noReference = comparison.sitesWithoutReference;
  return `<div class="accuracy__left-over">
    ${notCompared.length ? `<details data-accuracy-not-compared><summary>${notCompared.length} reference point${notCompared.length === 1 ? '' : 's'} not compared</summary><ul>${notCompared.map((row) => `<li>${escapeHtml(row.ref)}: ${escapeHtml(STATUS_WORDS[row.status] || row.status)}</li>`).join('')}</ul></details>` : ''}
    ${noReference.length ? `<details data-accuracy-no-reference><summary>${noReference.length} LOADCALC support${noReference.length === 1 ? '' : 's'} with no reference node</summary><p>${noReference.map((row) => escapeHtml(row.tag)).join(', ')}</p></details>` : ''}
    ${comparison.notComparable.map((line) => `<p class="accuracy__muted">${escapeHtml(line)}</p>`).join('')}
  </div>`;
}

const n = (value) => (Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '—');
const kN = (value) => (Number.isFinite(value) ? (value / 1000).toFixed(1) : '—');
const signedPct = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)} %`;

function downloadText(doc, fileName, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}
