// Check Topology, "Pipe continuity": the line-end review (next-3-phases plan,
// phase 1 step 2). One row per open line end the model cannot classify (model
// boundary, nozzle, open end, unknown), with Show in 3D and a picker. Saving
// writes Project Data topology.lineEndConditions as the owner's decision.
import {
  LINE_END_CONDITION_VALUES,
  LINE_END_CONDITION_WORDS,
  lineEndReviewRows,
} from './line-end-conditions.js';

const KIND_WORDS = Object.freeze({
  BOUNDARY: 'model boundary',
  NOZZLE: 'nozzle',
  DEAD_END: 'open end',
  UNKNOWN: 'unknown end',
});

/** Markup for the line-end review, or '' when there is nothing to ask. */
export function lineEndReviewMarkup(lineEnds, conditions = {}, note = '') {
  const rows = lineEndReviewRows(lineEnds, conditions);
  if (!rows.length) return '';
  const set = rows.filter((row) => row.choice && row.status === 'FOUND').length;
  const picker = (row) => `<select data-line-end-pick="${escapeHtml(row.key)}" aria-label="Line end condition">${['', ...LINE_END_CONDITION_VALUES]
    .map((value) => `<option value="${value}"${value === (row.choice || '') ? ' selected' : ''}>${escapeHtml(value ? LINE_END_CONDITION_WORDS[value] : '— not set (unknown) —')}</option>`).join('')}</select>`;
  const items = rows.map((row) => `<li data-line-end-key="${escapeHtml(row.key)}" data-line-end-status="${row.status}">
      <span class="load-calc-continuity__label" data-tone="${row.status === 'FOUND' ? (row.choice ? 'ok' : 'info') : 'problem'}">${escapeHtml(row.status === 'FOUND' ? KIND_WORDS[row.kind] || row.kind : 'not found')}</span>
      <span class="load-calc-continuity__text"><p>${escapeHtml(row.text || '')}</p><small>${escapeHtml([row.lineKey && `line ${row.lineKey}`, row.side, row.key].filter(Boolean).join(' · '))}</small></span>
      <span class="load-calc-continuity__actions">
        ${row.entityId ? `<button type="button" class="button" data-non-fea-investigation-entity-id="${escapeHtml(row.entityId)}">Show in 3D</button>` : ''}
        ${picker(row)}
      </span>
    </li>`).join('');
  return `<details class="load-calc-line-ends" data-line-end-review${set ? '' : ' open'}>
    <summary>Line ends: ${rows.length} the model cannot classify, ${set} set by you</summary>
    <p>What holds each end? Line stop push and pipe movement use it: <strong>Fixed</strong> holds the pipe (anchor or a nozzle on its equipment), <strong>Free</strong> lets it grow, <strong>Continues</strong> means the line goes on outside the model (stiffness unknown). Not set keeps the end unknown. Saved to Project Data as your decision; seal and run again to use it.</p>
    <ul class="load-calc-continuity__problems">${items}</ul>
    <p><button type="button" class="button button--primary" data-load-calc-line-end-save>Save line ends</button> <span data-line-end-note role="status">${escapeHtml(note || '')}</span></p>
  </details>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}
