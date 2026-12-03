// Calculation Defaults: "Thermal expansion table" (next-3-phases plan, phase 1
// step 5). Upload the filled CSV, check it in a preview, approve it into
// Project Data thermoMechanicalBasis.thermalExpansionTable. Until a table is
// approved the thermal checks keep materialElasticProperties (one alpha), and
// the movement in mm stays an ESTIMATE.
import { projectDataEntry, projectDataValue } from './project-data-contract.js';
import { projectDataStore } from './project-data-store.js';
import {
  parseThermalExpansionCsv,
  THERMAL_EXPANSION_TABLE_PATH,
} from '../support-sites/thermal-expansion-table.js';

// The parsed upload waiting for approval (kept across re-renders).
let pending = null;
let note = '';

/** Appends the card to the Calculation Defaults pane. */
export function renderThermalExpansionTableCard(container, onChanged) {
  if (!container) return;
  container.querySelector('[data-thermal-expansion-card]')?.remove();
  const profile = projectDataStore.getProfile();
  const entry = projectDataEntry(profile, THERMAL_EXPANSION_TABLE_PATH);
  const card = container.ownerDocument.createElement('section');
  card.className = 'engineering-card';
  card.dataset.thermalExpansionCard = '';
  card.innerHTML = thermalExpansionCardMarkup(entry, pending, note);
  container.append(card);

  card.querySelector('[data-thermal-expansion-file]')?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const installationTemperatureC = projectDataValue(profile, 'thermoMechanicalBasis.installationTemperatureC');
    pending = { fileName: file.name, ...parseThermalExpansionCsv(await file.text(), Number.isFinite(installationTemperatureC) ? { installationTemperatureC } : {}) };
    note = '';
    renderThermalExpansionTableCard(container, onChanged);
  });
  card.querySelector('[data-thermal-expansion-template]')?.addEventListener('click', () => {
    downloadText(card.ownerDocument, 'thermal-expansion-table-template.csv', templateCsv(entry?.value));
  });
  card.querySelector('[data-thermal-expansion-discard]')?.addEventListener('click', () => {
    pending = null;
    note = 'Upload discarded; nothing changed.';
    renderThermalExpansionTableCard(container, onChanged);
  });
  card.querySelector('[data-thermal-expansion-approve]')?.addEventListener('click', () => {
    if (!pending?.table) return;
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      projectDataStore.update(THERMAL_EXPANSION_TABLE_PATH, pending.table, {
        source: `Owner-approved thermal expansion table, uploaded ${stamp}`,
        locator: `${pending.fileName}${pending.warnings.length ? `; approved with ${pending.warnings.length} value(s) outside the usual steel range` : ''}`,
      }, true);
      note = `Approved ${pending.fileName}. Seal the input and run again to use it.`;
      pending = null;
    } catch (error) {
      note = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (typeof onChanged === 'function') onChanged();
    else renderThermalExpansionTableCard(container, onChanged);
  });
}

/** Pure markup (tests call this). */
export function thermalExpansionCardMarkup(entry, upload = null, message = '') {
  const table = entry?.value;
  const filled = table?.materials ? Object.values(table.materials).flat().filter((value) => Number.isFinite(value)).length : 0;
  const current = !entry
    ? 'Not set: the thermal checks use one coefficient (materialElasticProperties).'
    : entry.approved !== true
      ? `Placeholder, not approved (${filled} values filled): the thermal checks use one coefficient (materialElasticProperties) until you approve a filled table.`
      : `Approved: ${Object.keys(table?.materials || {}).length} materials, ${filled} values, ${escapeHtml(entry.evidence?.source || '')}.`;
  return `
    <div class="engineering-card__header">
      <div><p class="eyebrow">Thermal checks</p><h3>Thermal expansion table</h3></div>
      <span class="status-badge" data-thermal-expansion-status="${entry?.approved === true ? 'APPROVED' : 'NOT_APPROVED'}">${entry?.approved === true ? 'approved' : 'not approved'}</span>
    </div>
    <p>${current}</p>
    <p>Mean coefficient from installation, in mm/mm/°C (about 1.2e-5 for carbon steel), one row per Line List material code and one column per temperature. Pipe movement in mm and the line stop and guide bounds use it; it does not change any vertical load.</p>
    <p><button type="button" class="button" data-thermal-expansion-template>Download template</button>
      <label class="button">Upload filled CSV <input type="file" accept=".csv,text/csv" data-thermal-expansion-file hidden></label></p>
    ${upload ? uploadMarkup(upload) : ''}
    <p data-thermal-expansion-note role="status">${escapeHtml(message)}</p>`;
}

function uploadMarkup(upload) {
  if (upload.errors.length) {
    return `<div data-thermal-expansion-preview="REFUSED"><p><strong>${escapeHtml(upload.fileName)} refused</strong>: fix these and upload again. Nothing changed.</p>
      <ul>${upload.errors.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
      <p><button type="button" class="button" data-thermal-expansion-discard>Discard</button></p></div>`;
  }
  const { temperaturesC, materials } = upload.table;
  const cell = (value) => (Number.isFinite(value) ? value.toExponential(3) : '—');
  return `<div data-thermal-expansion-preview="READY">
    <p><strong>${escapeHtml(upload.fileName)}</strong>: ${Object.keys(materials).length} materials, ${temperaturesC.length} temperatures. Check it, then approve.</p>
    ${upload.warnings.length ? `<ul data-thermal-expansion-warnings>${upload.warnings.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
    <div class="table-scroll"><table class="engineering-table">
      <thead><tr><th>Material</th>${temperaturesC.map((t) => `<th>${escapeHtml(t)} °C</th>`).join('')}</tr></thead>
      <tbody>${Object.entries(materials).map(([material, row]) => `<tr><td>${escapeHtml(material)}</td>${row.map((value) => `<td>${cell(value)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p><button type="button" class="button button--primary" data-thermal-expansion-approve>Approve table</button>
      <button type="button" class="button" data-thermal-expansion-discard>Discard</button></p></div>`;
}

/** Template CSV from the current table's materials and temperatures (blank values). */
export function templateCsv(table) {
  const temperatures = table?.temperaturesC?.length ? table.temperaturesC : [-29, 0, 21, 50, 100, 150, 200, 250, 300, 350, 400];
  const materials = table?.materials ? Object.keys(table.materials) : ['CSS'];
  return [['Material', ...temperatures].join(','), ...materials.map((material) => [material, ...temperatures.map(() => '')].join(','))].join('\n') + '\n';
}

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
