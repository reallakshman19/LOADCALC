// "From the model" panel on the Master Data Line List tab (next-5 step 5). Pure markup.
// Shows the Line List rows the model source can propose, each marked "from the
// model", with the branch name each value came from and what the source does
// not carry. Lines the uploaded Line List has are shown as covered (the upload
// wins), with any difference listed. Approving is the owner's press only.
import { MISSING_FROM_SOURCE, SOURCE_COLUMNS } from './derive-from-source.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"]/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function proposalRow(proposal, state, note = '') {
  const cells = SOURCE_COLUMNS.map((column) => {
    const value = proposal.values[column];
    return value
      ? `<td title="${escapeHtml(proposal.sources[column] || '')}">${escapeHtml(value)}</td>`
      : '<td style="color:#fca5a5">blank</td>';
  }).join('');
  const action = state === 'review'
    ? `<button type="button" data-action="approve-model-line-list" data-line-key="${escapeHtml(proposal.lineKey)}">Approve</button>`
    : escapeHtml(state === 'approved' ? 'Approved (from the model)' : 'Uploaded Line List used');
  return `<tr data-model-line="${escapeHtml(proposal.lineKey)}" data-model-line-state="${state}">
    <td><strong>${escapeHtml(proposal.lineKey)}</strong></td>${cells}
    <td>${escapeHtml(proposal.missing.join(', '))}</td>
    <td>${action}${note ? `<div style="color:#fbbf24">${escapeHtml(note)}</div>` : ''}</td></tr>`;
}

/**
 * @param {{ datasetLoaded: boolean, proposals: object[], toReview: object[], approved: object[], covered: object[], unparsed: string[] }} review
 */
export function modelLineListPanelMarkup(review) {
  if (!review?.datasetLoaded) return '';
  if (!review.proposals.length) {
    return `<section data-model-line-list style="margin:0 0 16px;padding:10px 12px;border:1px solid #334155;border-radius:6px">
      <strong>From the model</strong>: the model's branch names carry no line number, so nothing can be proposed.</section>`;
  }
  const differences = review.covered.flatMap(({ proposal, differences: rows }) => rows.map((row) => `Line ${proposal.lineKey}: ${row.column} is ${row.uploaded} in the uploaded Line List and ${row.model} in the model. The uploaded value is used.`));
  const disagreements = review.proposals.flatMap((proposal) => proposal.disagreements.map((row) => `Line ${proposal.lineKey}: its branches give different ${row.column} values (${row.values.join(', ')}); left blank.`));
  const rows = [
    ...review.toReview.map((proposal) => proposalRow(proposal, 'review')),
    ...review.approved.map((proposal) => proposalRow(proposal, 'approved')),
    ...review.covered.map(({ proposal, differences: diff }) => proposalRow(proposal, 'covered', diff.length ? plural(diff.length, 'difference') : '')),
  ].join('');
  const summary = review.toReview.length
    ? `${plural(review.toReview.length, 'line')} in the model ${review.toReview.length === 1 ? 'has' : 'have'} no Line List row. The model's branch names give a proposal for each; approve to use it.`
    : 'Every line in the model has a Line List row.';
  return `<section data-model-line-list data-model-line-list-to-review="${review.toReview.length}" style="margin:0 0 16px;padding:10px 12px;border:1px solid #334155;border-radius:6px">
    <h3 style="margin:0 0 6px;font-size:14px">Line List rows from the model</h3>
    <p style="margin:0 0 6px">${escapeHtml(summary)} An uploaded Line List value always wins.</p>
    <p style="margin:0 0 8px;color:#94a3b8">The source carries only ${escapeHtml(SOURCE_COLUMNS.join(', '))}. It does not carry ${escapeHtml(MISSING_FROM_SOURCE.map((row) => `${row.column} (${row.usedFor})`).join(', '))}: these stay blank and are listed. Results and the schedule name every line whose row came from the model.</p>
    ${review.toReview.length > 1 ? `<p style="margin:0 0 8px"><button type="button" data-action="approve-model-line-list" data-line-key="*">Approve all ${review.toReview.length}</button></p>` : ''}
    <table style="border-collapse:collapse;font-size:12px" cellpadding="4">
      <thead><tr><th>Line</th>${SOURCE_COLUMNS.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}<th>Not in the source</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${[...differences, ...disagreements].length ? `<ul data-model-line-list-differences style="margin:8px 0 0 18px;padding:0">${[...differences, ...disagreements].map((text) => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
    ${review.unparsed.length ? `<p style="margin:8px 0 0;color:#fbbf24">${plural(review.unparsed.length, 'branch name')} carry no line number: ${escapeHtml(review.unparsed.join(', '))}.</p>` : ''}
    <p data-model-line-list-note role="status" style="margin:6px 0 0"></p>
  </section>`;
}
