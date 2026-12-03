// Restraints tab: guide lateral design capacities (next-3-phases plan, phase 1
// step 6). A DEFAULT value plus a value per guide, saved to Project Data
// restraintPolicy.guideLateralCapacityN ({ "DEFAULT": N, "<tag>": N }). The
// "guide too close to the elbow" flag on Results uses it; blank means no flag.

export const GUIDE_CAPACITY_PATH = 'restraintPolicy.guideLateralCapacityN';

// The last save message. Saving re-renders the tab (sometimes more than
// once), so the message is shown on every render for a few seconds.
let lastNote = { text: '', until: 0 };
const NOTE_MS = 4000;

const tagOf = (row) => row.tags?.find((t) => t.startsWith('PS-')) || row.tags?.[0] || row.siteId;

/** One row per guide (a support that holds the pipe across). */
export function guideCapacityRows(restraintTable, capacities = {}) {
  const saved = capacities && typeof capacities === 'object' ? capacities : {};
  return (restraintTable?.rows || [])
    .filter((row) => row.restrains?.lateral === 'BOTH' && row.status !== 'NOT_A_SUPPORT')
    .map((row) => {
      const tag = tagOf(row);
      const own = (row.tags || []).map((t) => saved[t]).find((value) => Number.isFinite(value));
      return { siteId: row.siteId, tag, tags: row.tags || [], code: row.code, line: (row.lineKeys || []).join(', '), valueN: Number.isFinite(own) ? own : null };
    })
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

/**
 * New capacity map from the form: { DEFAULT: text, bySite: { siteId: text } },
 * values in kN as typed ('' clears). Throws a RangeError on a bad number.
 */
export function applyGuideCapacityForm(capacities, rows, form) {
  const next = { ...(capacities || {}) };
  const changes = [];
  const parse = (text, label) => {
    const trimmed = String(text ?? '').trim();
    if (trimmed === '') return null;
    const kN = Number(trimmed);
    if (!Number.isFinite(kN) || kN <= 0) throw new RangeError(`${label}: "${trimmed}" is not a positive number of kN.`);
    return Math.round(kN * 1000 * 1000) / 1000; // N, to 1 mN
  };
  const set = (key, valueN, label) => {
    const before = Number.isFinite(next[key]) ? next[key] : null;
    if (before === valueN) return;
    if (valueN === null) delete next[key]; else next[key] = valueN;
    changes.push(`${label}: ${before === null ? 'not set' : `${before / 1000} kN`} → ${valueN === null ? 'not set' : `${valueN / 1000} kN`}`);
  };
  if (Object.hasOwn(form || {}, 'DEFAULT')) set('DEFAULT', parse(form.DEFAULT, 'Default'), 'Default');
  rows.forEach((row) => {
    if (!Object.hasOwn(form?.bySite || {}, row.siteId)) return;
    const valueN = parse(form.bySite[row.siteId], row.tag);
    // Saved under the guide's tag; other tags of the same site are cleared.
    row.tags.filter((t) => t !== row.tag && Object.hasOwn(next, t)).forEach((t) => { delete next[t]; });
    set(row.tag, valueN, row.tag);
  });
  return { capacities: next, changes };
}

/**
 * @param {HTMLElement} container
 * @param {object} input
 * @param {object|null} input.restraintTable
 * @param {object} input.capacities current restraintPolicy.guideLateralCapacityN
 * @param {(form: object) => { changes: string[] }} input.onSave
 */
export function renderGuideCapacityReview(container, { restraintTable = null, capacities = {}, onSave = null } = {}) {
  if (!container) return;
  const rows = guideCapacityRows(restraintTable, capacities);
  if (!rows.length) { container.innerHTML = ''; return; }
  const kN = (valueN) => (Number.isFinite(valueN) ? String(valueN / 1000) : '');
  const defaultN = Number.isFinite(capacities?.DEFAULT) ? capacities.DEFAULT : null;
  const shownNote = Date.now() < lastNote.until ? lastNote.text : '';
  container.innerHTML = `
    <section class="engineering-card" data-guide-capacity-review>
      <div class="engineering-card__header">
        <div><p class="eyebrow">Guides</p><h3>Guide lateral design capacity</h3></div>
        <span class="status-badge">${defaultN || rows.some((row) => row.valueN) ? 'set' : 'not set'}</span>
      </div>
      <p>The lateral load each guide is designed for, in kN. Results flags a guide whose thermal push (upper bound, SCREENING) is above it: "guide too close to the elbow". A guide with no value of its own uses the default; blank everywhere means no flag. Saved to Project Data as your decision.</p>
      <p><label>Default for every guide <input type="number" min="0" step="any" name="DEFAULT" value="${kN(defaultN)}" data-guide-capacity-default> kN</label></p>
      <div class="table-scroll"><table class="engineering-table" data-guide-capacity-table>
        <thead><tr><th>Guide</th><th>Line</th><th>Type</th><th>Capacity (kN)</th></tr></thead>
        <tbody>${rows.map((row) => `<tr data-guide-capacity-site="${escapeHtml(row.siteId)}"><td>${escapeHtml(row.tag)}</td><td>${escapeHtml(row.line)}</td><td>${escapeHtml(row.code)}</td>
          <td><input type="number" min="0" step="any" data-guide-capacity-input="${escapeHtml(row.siteId)}" value="${kN(row.valueN)}" placeholder="${defaultN ? `default ${kN(defaultN)}` : ''}" aria-label="Capacity of ${escapeHtml(row.tag)} in kN"></td></tr>`).join('')}</tbody>
      </table></div>
      <p><button type="button" class="button button--primary" data-guide-capacity-save>Save guide capacities</button> <span data-guide-capacity-note role="status">${escapeHtml(shownNote)}</span></p>
    </section>`;
  const save = container.querySelector('[data-guide-capacity-save]');
  save?.addEventListener('click', () => {
    const noteEl = container.querySelector('[data-guide-capacity-note]');
    try {
      const form = {
        DEFAULT: container.querySelector('[data-guide-capacity-default]')?.value ?? '',
        bySite: Object.fromEntries([...container.querySelectorAll('[data-guide-capacity-input]')].map((input) => [input.dataset.guideCapacityInput, input.value])),
      };
      const result = onSave ? onSave(form) : { changes: [] };
      lastNote = { text: result?.changes?.length ? `Saved: ${result.changes.join('; ')}. Seal the input and run again.` : 'No changes.', until: Date.now() + NOTE_MS };
    } catch (error) {
      lastNote = { text: `Not saved: ${error.message}`, until: Date.now() + NOTE_MS };
    }
    const live = noteEl?.isConnected ? noteEl : container.ownerDocument.querySelector('[data-guide-capacity-note]');
    if (live) live.textContent = lastNote.text;
  });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}
