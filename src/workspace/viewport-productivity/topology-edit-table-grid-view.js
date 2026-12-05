import {
  topologyEditTableVisibleRows,
} from '../topology-edit/table/topology-edit-table-view-state.js';
import { topologyEditTableDirectCellHtml } from './topology-edit-table-cell-edit.js';
import {
  describeTopologyEditTableIntent,
  renderTopologyEditTableEngineeringEditor,
} from './topology-edit-table-engineering-editor.js';
import {
  renderTopologyEditTableAllProperties,
  topologyEditTableTypeSummary,
  topologyEditTableVisibleColumns,
} from './topology-edit-table-properties-view.js';
import { topologyEditTableRowWindow } from './topology-edit-table-row-window.js';
import { applyTopologyEditTableSplitterLayout } from './topology-edit-table-splitter-runtime.js';
import { EDITABLE_TYPES } from './topology-edit-table-engineering-editor.js';
import { topologyEditReadOnlyRowText } from '../topology-edit/topology-edit-command-words.js';

export function renderTopologyEditTableGrid(runtime) {
  const element = runtime.element;
  if (!element) return;
  captureTableScroll(runtime, element);
  if (!runtime.projection) {
    element.innerHTML = `<div class="topology-edit-table__empty">${escapeHtml(runtime.error || runtime.message || 'Table projection unavailable.')}</div>`;
    return;
  }
  const rows = topologyEditTableVisibleRows(runtime.projection, runtime.viewState);
  if (runtime.projection.rows.length === 0) {
    element.innerHTML = emptyModelHtml(runtime);
    publishEvidence(runtime, 0, 0, null);
    return;
  }
  const window = topologyEditTableRowWindow(rows.length, runtime.tableWindowStart);
  const renderedRows = rows.slice(window.start, window.end);
  const columns = topologyEditTableVisibleColumns(runtime.projection, runtime.columnProfile);
  const primary = runtime.projection.rows.find((row) => row.rowId === runtime.viewState.primaryRowId) ?? null;
  const selected = new Set(runtime.viewState.selectedRowIds);
  const staged = stagedByCanonicalId(runtime.batch?.intents ?? []);
  const exportDisabled = runtime.pending || Boolean(
    runtime.batch || runtime.batchPlan || runtime.preview || runtime.validation || runtime.staleResult,
  );
  const typeSummary = topologyEditTableTypeSummary(runtime.projection.rows);
  const columnCount = columns.length + 1;
  element.innerHTML = `
    <section class="topology-edit-table topology-edit-table--populated" data-table-phase="${escapeHtml(runtime.phase())}" data-table-profile-active="${escapeHtml(runtime.columnProfile)}">
      <header class="topology-edit-table__header">
        <div><strong>Engineering table</strong><span>${rows.length} / ${runtime.projection.rows.length} rows · ${escapeHtml(typeSummary)}</span></div>
        <nav class="topology-edit-table__profiles" aria-label="Engineering Table column profile">${profileButtons(runtime.columnProfile)}</nav>
        <label>Filter <input type="search" data-table-filter value="${escapeHtml(runtime.viewState.query)}" placeholder="Tag, type, ID, property, source…"></label>
      </header>
      <div class="topology-edit-table__upper" data-table-upper-region>
        <div class="topology-edit-table__scroll" data-table-scroll-region>
          <table role="grid" aria-label="Certified canonical engineering table">
            <thead><tr><th scope="col" data-table-column-key="select" data-table-frozen="select">Select</th>${columns.map((column) => sortHeader(column, runtime.viewState)).join('')}</tr></thead>
            <tbody>${spacerRow('top', window.topSpacerPx, columnCount)}${renderedRows.map((row) => rowHtml(
              runtime,
              row,
              columns,
              selected.has(row.rowId),
              staged.get(row.identity.canonicalId),
            )).join('')}${spacerRow('bottom', window.bottomSpacerPx, columnCount)}</tbody>
          </table>
        </div>
        ${window.renderedRows < rows.length ? `<p class="topology-edit-table__notice topology-edit-table__window-notice" data-table-window-notice>Rendering rows ${window.start + 1}–${window.end} of ${rows.length} while scrolling.</p>` : ''}
      </div>
      <div class="topology-edit-table__splitter" data-table-splitter role="separator" aria-orientation="horizontal" aria-label="Resize Engineering Table row list and detail pane" tabindex="0"><span aria-hidden="true"></span></div>
      <div class="topology-edit-table__lower" data-table-lower-region>
        ${primary ? editorHtml(primary, staged.get(primary.identity.canonicalId), runtime) : '<p class="topology-edit-table__notice">Select an exact canonical row to inspect or edit it.</p>'}
        ${primary ? renderTopologyEditTableAllProperties(primary, runtime) : ''}
        ${stagedPanel(runtime)}
        ${validationPanel(runtime)}
        <footer class="topology-edit-table__workflow">
          <button type="button" data-table-action="preview" ${!runtime.batchPlan || runtime.staleResult || runtime.pending ? 'disabled' : ''}>Preview</button>
          <button type="button" data-table-action="validate" ${!runtime.preview || runtime.pending ? 'disabled' : ''}>Validate</button>
          <button type="button" data-table-action="apply" ${runtime.validation?.status !== 'READY_TO_APPLY' || runtime.pending ? 'disabled' : ''}>Apply</button>
          <button type="button" data-table-action="discard" ${!runtime.batch && !runtime.preview ? 'disabled' : ''}>Discard staged</button>
          <span aria-hidden="true">│</span>
          <button type="button" data-table-action="export-csv" ${exportDisabled ? 'disabled' : ''}>Export CSV</button>
          <button type="button" data-table-action="export-xlsx" ${exportDisabled ? 'disabled' : ''}>Export XLSX</button>
        </footer>
        <output class="topology-edit-table__status" aria-live="polite">${escapeHtml(runtime.error || runtime.message)}</output>
      </div>
    </section>`;
  restoreTableScroll(runtime, element);
  applyTopologyEditTableSplitterLayout(runtime);
  publishEvidence(runtime, rows.length, renderedRows.length, window);
}

function rowHtml(runtime, row, columns, isSelected, stagedIntents) {
  const staged = stagedIntents?.length ? ' data-staged="true"' : '';
  return `<tr data-table-row-id="${escapeHtml(row.rowId)}" data-canonical-id="${escapeHtml(row.identity.canonicalId)}" data-element-type="${escapeHtml(row.elementType)}" data-selected="${String(isSelected)}"${staged}>
    <td data-table-column-key="select" data-table-frozen="select"><button type="button" data-table-select="${escapeHtml(row.rowId)}" aria-pressed="${String(isSelected)}" aria-label="${isSelected ? 'Deselect' : 'Select'} ${escapeHtml(row.identity.canonicalId)}">${isSelected ? 'Selected' : 'Select'}</button></td>
    ${columns.map((column) => cellHtml(runtime, row, column)).join('')}
  </tr>`;
}

function cellHtml(runtime, row, column) {
  const direct = topologyEditTableDirectCellHtml(runtime, row, column);
  if (direct) return direct;
  const text = displayValue(value(row, column.key));
  const frozen = column.frozen ? ` data-table-frozen="${escapeHtml(column.key)}"` : '';
  return `<td data-table-property="${escapeHtml(column.key)}" data-table-column-key="${escapeHtml(column.key)}"${frozen} title="${escapeHtml(text)}">${escapeHtml(text)}</td>`;
}

function spacerRow(role, height, columnCount) {
  if (!(height > 0)) return '';
  return `<tr class="topology-edit-table__window-spacer" data-table-window-spacer="${role}" aria-hidden="true"><td colspan="${columnCount}" style="height:${height}px;padding:0;border:0"></td></tr>`;
}

/** Renders the first governed row when the canonical topology is empty. */
function emptyModelHtml(runtime) {
  const values = runtime.emptyRouteValues;
  const options = runtime.emptyRoutePipeOptions();
  const phase = runtime.emptyRoutePhase();
  const previewReady = phase === 'PREVIEW_READY';
  const applyReady = phase === 'READY_TO_APPLY';
  const active = !['IDLE', 'CANCELLED', 'APPLIED'].includes(phase);
  const optionHtml = options.map((record) => `<option value="${escapeHtml(record.recordId)}" ${
    values.catalogueRecordId === record.recordId ? 'selected' : ''
  }>${escapeHtml(`${record.recordId} · DN ${record.nominalSizeMm} · ${record.schedule}`)}</option>`).join('');
  return `<section class="topology-edit-table topology-edit-table--empty-model" data-table-phase="${escapeHtml(phase)}">
    <header class="topology-edit-table__header"><div><strong>Create first pipe</strong><span>Empty canonical model · exact typed coordinates</span></div></header>
    <p class="topology-edit-table__notice">Enter the first PIPE row. Preview and validation do not change the canonical model; Apply creates two nodes and one governed pipe atomically.</p>
    <div class="topology-edit-table__first-pipe">
      <fieldset><legend>Start point (mm)</legend>${pointInputs('start', values)}</fieldset>
      <fieldset><legend>End point (mm)</legend>${pointInputs('end', values)}</fieldset>
      <label class="topology-edit-table__wide">Pipe catalogue record<select data-empty-route-field="catalogueRecordId" ${options.length ? '' : 'disabled'}>${optionHtml || '<option>Catalogue is loading…</option>'}</select></label>
    </div>
    <footer class="topology-edit-table__workflow">
      <button type="button" data-table-action="empty-route-preview" ${runtime.pending || !options.length ? 'disabled' : ''}>Preview first pipe</button>
      <button type="button" data-table-action="empty-route-validate" ${runtime.pending || !previewReady ? 'disabled' : ''}>Validate</button>
      <button type="button" data-table-action="empty-route-apply" ${runtime.pending || !applyReady ? 'disabled' : ''}>Apply</button>
      <button type="button" data-table-action="empty-route-cancel" ${runtime.pending || !active ? 'disabled' : ''}>Cancel</button>
    </footer>
    <output class="topology-edit-table__status" aria-live="polite">${escapeHtml(runtime.error || runtime.message)}</output>
  </section>`;
}

function pointInputs(role, values) {
  return ['X', 'Y', 'Z'].map((axis) => {
    const key = `${role}${axis}`;
    return `<label>${axis}<input type="number" step="any" required data-empty-route-field="${key}" value="${escapeHtml(values[key])}"></label>`;
  }).join('');
}

function editorHtml(row, stagedIntents, runtime) {
  const engineering = renderTopologyEditTableEngineeringEditor(
    row,
    stagedIntents,
    runtime.projection,
    runtime.controller.professionalRuntime?.catalogue ?? null,
    runtime.controller.session?.currentTopology?.() ?? null,
  );
  if (engineering) return engineering;
  const identity = `<div class="topology-edit-table__identity"><strong>${escapeHtml(row.fields.tag ?? row.identity.canonicalId)}</strong><code>${escapeHtml(row.identity.canonicalId)}</code><span>${escapeHtml(row.elementType)}</span></div>`;
  return `<section class="topology-edit-table__editor">${identity}<p data-read-only-row>${escapeHtml(topologyEditReadOnlyRowText(row.elementType, EDITABLE_TYPES))}</p></section>`;
}

function stagedPanel(runtime) {
  const intents = runtime.batch?.intents ?? [];
  if (!intents.length && !runtime.staleResult) return '';
  const rows = intents.map((intent) => `<li><code>${escapeHtml(intent.target.canonicalId)}</code> ${escapeHtml(describeTopologyEditTableIntent(intent))}</li>`).join('');
  const stale = runtime.staleResult
    ? `<div class="topology-edit-table__conflict"><strong>Stale/conflicting batch</strong><ul>${runtime.staleResult.reasons.map((reason) => `<li>${escapeHtml(reason.code)}: ${escapeHtml(reason.message)}</li>`).join('')}</ul></div>`
    : '';
  return `<section class="topology-edit-table__staged"><strong>${intents.length} staged change(s)</strong><ul>${rows}</ul>${stale}</section>`;
}

function validationPanel(runtime) {
  const validation = runtime.validation;
  if (!validation) return '';
  const blockers = validation.blockingDiagnostics ?? [];
  if (!blockers.length) return '<section class="topology-edit-table__staged"><strong>Validation passed</strong><span>No new HIGH findings in the certified candidate.</span></section>';
  return `<section class="topology-edit-table__conflict" data-table-validation-blockers><strong>${blockers.length} blocking validation issue(s)</strong><ul>${blockers.map((row) => `<li>${escapeHtml(diagnosticCode(row))}: ${escapeHtml(row.message ?? row.details?.message ?? 'Candidate introduces a blocking HIGH finding.')}</li>`).join('')}</ul></section>`;
}

function stagedByCanonicalId(intents) {
  const map = new Map();
  for (const intent of intents) {
    const id = intent?.target?.canonicalId;
    if (!id) continue;
    const entries = map.get(id) ?? [];
    entries.push(intent);
    map.set(id, entries);
  }
  return map;
}
function diagnosticCode(row) { return row.issueKind ?? row.kind ?? row.code ?? row.diagnosticKind ?? 'HIGH'; }
function sortHeader(column, state) {
  const active = state.sortKey === column.key;
  const marker = active ? (state.sortDirection === 'ASC' ? ' ▲' : ' ▼') : '';
  const frozen = column.frozen ? ` data-table-frozen="${escapeHtml(column.key)}"` : '';
  return `<th scope="col" data-table-column-key="${escapeHtml(column.key)}"${frozen}><button type="button" data-table-sort="${escapeHtml(column.key)}">${escapeHtml(column.label)}${marker}</button></th>`;
}
function profileButtons(activeInput) {
  const active = String(activeInput ?? 'GEOMETRY').trim().toUpperCase();
  return [
    ['GEOMETRY', 'Geometry'],
    ['SPECIFICATION', 'Specification'],
    ['SUPPORT', 'Supports'],
    ['CONNECTIVITY', 'Connectivity'],
    ['AUTHORITY', 'Authority'],
    ['ALL', 'All'],
  ].map(([key, label]) => `<button type="button" data-table-profile="${key}" aria-pressed="${String(key === active)}">${label}</button>`).join('');
}
function value(row, key) { return key === 'elementType' ? row.elementType : row.fields?.[key] ?? null; }
function displayValue(valueInput) {
  if (valueInput === null || valueInput === undefined || valueInput === '') return '—';
  if (typeof valueInput === 'number') return Number.isInteger(valueInput) ? String(valueInput) : String(Number(valueInput.toFixed(4)));
  if (typeof valueInput === 'object') return JSON.stringify(valueInput);
  return String(valueInput);
}
function shortHash(valueInput) {
  const value = String(valueInput ?? '');
  return value.length > 16 ? `${value.slice(0, 13)}…` : value;
}
function captureTableScroll(runtime, element) {
  const scroll = element.querySelector('[data-table-scroll-region]');
  if (!scroll) return;
  runtime.tableScrollTop = scroll.scrollTop;
  runtime.tableScrollLeft = scroll.scrollLeft;
}
function restoreTableScroll(runtime, element) {
  const scroll = element.querySelector('[data-table-scroll-region]');
  if (!scroll) return;
  scroll.scrollTop = Number(runtime.tableScrollTop) || 0;
  scroll.scrollLeft = Number(runtime.tableScrollLeft) || 0;
}
function publishEvidence(runtime, visibleCount, renderedCount, window) {
  const host = runtime.controller.hostElement;
  if (!host) return;
  const blockers = runtime.validation?.blockingDiagnostics ?? [];
  host.dataset.topologyEditTableProjectionHash = runtime.projection.projectionHash;
  host.dataset.topologyEditTableCanonicalHash = runtime.projection.authority.canonicalTopologyHash;
  host.dataset.topologyEditTableVisibleCount = String(visibleCount);
  host.dataset.topologyEditTableRenderedCount = String(renderedCount);
  host.dataset.topologyEditTableWindowStart = String(window?.start ?? 0);
  host.dataset.topologyEditTableWindowEnd = String(window?.end ?? renderedCount);
  host.dataset.topologyEditTableSelectedRowIds = runtime.viewState.selectedRowIds.join(',');
  host.dataset.topologyEditTableProfile = runtime.columnProfile ?? 'GEOMETRY';
  host.dataset.topologyEditTableBatchHash = runtime.batch?.batchHash ?? '';
  host.dataset.topologyEditTablePlanHash = runtime.batchPlan?.planHash ?? '';
  host.dataset.topologyEditTablePreviewHash = runtime.preview?.previewHash ?? '';
  host.dataset.topologyEditTableValidationHash = runtime.validation?.tableValidationHash ?? '';
  host.dataset.topologyEditTableValidationStatus = runtime.validation?.status ?? '';
  host.dataset.topologyEditTableValidationBlockers = blockers.map(diagnosticCode).join(',');
  host.dataset.topologyEditTableTransactionHash = runtime.transaction?.tableTransactionHash ?? '';
  host.dataset.topologyEditTableStaleDisposition = runtime.staleResult?.disposition ?? '';
  host.dataset.topologyEditTableLastExportHash = runtime.lastExport?.exportHash ?? '';
  host.dataset.topologyEditTableLastExportFormat = runtime.lastExport?.format ?? '';
}
function escapeHtml(valueInput) {
  return String(valueInput ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
