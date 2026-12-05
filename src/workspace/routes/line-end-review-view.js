// Check Topology, "Pipe continuity": the line-end review (next-3-phases plan,
// phase 1 step 2). One row per open line end the model cannot classify (model
// boundary, nozzle, open end, unknown), with Show in 3D and a picker. Saving
// writes Project Data topology.lineEndConditions as the owner's decision.
import {
  LINE_END_CONDITION_VALUES,
  LINE_END_CONDITION_WORDS,
  lineEndReviewRows,
} from './line-end-conditions.js';

export const LINE_END_KIND_WORDS = Object.freeze({
  BOUNDARY: 'model boundary',
  NOZZLE: 'nozzle',
  DEAD_END: 'open end',
  UNKNOWN: 'unknown end',
});

/** Markup for the line-end review, or '' when there is nothing to ask. */
export function lineEndReviewMarkup(lineEnds, conditions = {}, note = '') {
  const rows = lineEndReviewRows(lineEnds, conditions);
  if (!rows.length) return '';
  // Counted as in the 3D "Pipe continuity" panel: line ends in this model only.
  const found = rows.filter((row) => row.status === 'FOUND').length;
  const set = rows.filter((row) => row.choice && row.status === 'FOUND').length;
  const picker = (row) => lineEndPickerMarkup(row);
  const items = rows.map((row) => `<li data-line-end-key="${escapeHtml(row.key)}" data-line-end-status="${row.status}">
      <span class="load-calc-continuity__label" data-tone="${row.status === 'FOUND' ? (row.choice ? 'ok' : 'info') : 'problem'}">${escapeHtml(row.status === 'FOUND' ? LINE_END_KIND_WORDS[row.kind] || row.kind : 'not found')}</span>
      <span class="load-calc-continuity__text"><p>${escapeHtml(row.text || '')}</p><small>${escapeHtml([row.lineKey && `line ${row.lineKey}`, row.side, row.key].filter(Boolean).join(' · '))}</small></span>
      <span class="load-calc-continuity__actions">
        ${row.entityId ? `<button type="button" class="button" data-non-fea-investigation-entity-id="${escapeHtml(row.entityId)}">Show in 3D</button>` : ''}
        ${picker(row)}
      </span>
    </li>`).join('');
  return `<details class="load-calc-line-ends" data-line-end-review${set ? '' : ' open'}>
    <summary>Line ends: ${found} the model cannot classify, ${set} set by you${rows.length > found ? `; ${rows.length - found} saved not found` : ''}</summary>
    <p>What holds each end? Line stop push and pipe movement use it: <strong>Fixed</strong> holds the pipe (anchor or a nozzle on its equipment), <strong>Free</strong> lets it grow, <strong>Continues</strong> means the line goes on outside the model (stiffness unknown). Not set keeps the end unknown. Saved to Project Data as your decision; seal and run again to use it.</p>
    <ul class="load-calc-continuity__problems">${items}</ul>
    <p><button type="button" class="button button--primary" data-load-calc-line-end-save>Save line ends</button> <span data-line-end-note role="status">${escapeHtml(note || '')}</span></p>
  </details>`;
}

/**
 * The Fixed / Free / Continues picker for one line-end row. Check Topology and
 * the 3D "Pipe continuity" panel use this same markup; only the data
 * attribute that names the key differs, so each page reads its own picks.
 */
export function lineEndPickerMarkup(row, { attribute = 'data-line-end-pick' } = {}) {
  return `<select ${attribute}="${escapeHtml(row.key)}" aria-label="Line end condition">${['', ...LINE_END_CONDITION_VALUES]
    .map((value) => `<option value="${value}"${value === (row.choice || '') ? ' selected' : ''}>${escapeHtml(value ? LINE_END_CONDITION_WORDS[value] : '— not set (unknown) —')}</option>`).join('')}</select>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}
