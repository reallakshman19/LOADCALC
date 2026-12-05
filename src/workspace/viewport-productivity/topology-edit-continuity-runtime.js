// 3D Edit right panel "Pipe continuity": every point the continuity check
// found (problems first) with Show, Skip (reason required) and Restore, and a
// label on the 3D canvas at each point. It reads the current topology check;
// inside Load Calc it uses Load Calc's own check and Skip path, so Check
// Topology and this panel always agree. The setting is remembered here.
// Selecting an open line end (model boundary, nozzle, open end, unknown) shows
// the same Fixed / Free / Continues picker as Check Topology, saved through the
// same path (routes/line-end-save.js) as the owner's decision in Project Data.
import { topologyEditCheckSnapshotStore } from '../topology-edit/topology-edit-check-snapshot-store.js';
import { topologyEditFindingReviewStore } from '../topology-edit/topology-edit-finding-review-store.js';
import {
  CONTINUITY_LABEL_FILTERS,
  TopologyEditContinuityLabelLayer,
  continuityLabelRows,
} from '../topology-edit/topology-edit-continuity-labels.js';
import {
  continuityFixWords,
  continuityRunWords,
  continuitySkipOptions,
  continuitySkipWords,
} from '../routes/continuity-review-words.js';
import { continuityRunJoinsEnabled } from '../routes/continuity-run-joins.js';
import { CONTINUITY_GAP_TYPES } from '../topology-edit/topology-edit-continuity-fix.js';
import { LINE_END_CONDITION_WORDS, lineEndReviewRows } from '../routes/line-end-conditions.js';
import { LINE_END_KIND_WORDS, lineEndPickerMarkup } from '../routes/line-end-review-view.js';
import { saveLineEndPicks, savedLineEndConditions } from '../routes/line-end-save.js';
import { projectDataStore } from '../project-data/project-data-store.js';

export const CONTINUITY_LABELS_STORAGE_KEY = 'loadcalc.3dEdit.continuityLabels';
const PANEL_KIND = 'continuity';
const LINE_END_PICK_ATTRIBUTE = 'data-continuity-line-end-pick';

export class TopologyEditContinuityRuntime {
  /**
   * @param {object} controller 3D Edit controller (hostElement, canvasMount, viewportBackend, workspaceDataset)
   * @param {object} [source] { snapshot(), skip(findingId, reason), restore(findingId),
   *   lineEndConditions(), saveLineEnds(picks), storage }, for tests
   */
  constructor(controller, source = {}) {
    this.controller = controller;
    this.sourceOverride = source;
    const saved = readContinuitySetting(this.source.storage);
    this.enabled = saved.enabled;
    this.filter = saved.filter;
    this.details = null;
    this.element = null;
    this.layer = null;
    this.offRender = null;
    this.rows = [];
    this.snapshot = null;
    this.selectedId = null;
    this.message = '';
    this.autoOpened = false;
    this.onClick = (event) => { void this.handleClick(event); };
    this.onChange = (event) => this.handleChange(event);
  }

  /** Load Calc sets controller.continuitySource; otherwise the shared check snapshot. */
  get source() {
    const controller = this.controller;
    const fallback = {
      snapshot: () => topologyEditCheckSnapshotStore.getSnapshot(controller?.workspaceDataset?.datasetId ?? null),
      skip: async (findingId, reason) => {
        topologyEditFindingReviewStore.skipFinding(fallback.snapshot(), findingId, reason, new Date().toISOString());
        await reevaluateTopologyCheck();
      },
      restore: async (findingId) => {
        topologyEditFindingReviewStore.restoreFinding(fallback.snapshot(), findingId, new Date().toISOString());
        await reevaluateTopologyCheck();
      },
      lineEndConditions: () => savedLineEndConditions(projectDataStore),
      saveLineEnds: (picks) => saveLineEndPicks(projectDataStore, fallback.snapshot()?.continuity?.lineEnds, picks),
      storage: globalThis.localStorage ?? null,
    };
    return { ...fallback, ...(controller?.continuitySource || {}), ...this.sourceOverride };
  }

  mount(host = this.controller.hostElement) {
    if (!host?.ownerDocument) return this;
    this.destroy();
    const sidecar = host.querySelector('[data-role="topology-edit-sidecar"]');
    if (!sidecar) throw new Error('TopologyEditContinuityRuntime: clean-shell sidecar is unavailable.');
    const panel = createPanel(host.ownerDocument);
    const supportLoads = sidecar.querySelector('details[data-panel-kind="support-loads"]');
    if (supportLoads) supportLoads.after(panel.details);
    else sidecar.prepend(panel.details);
    this.details = panel.details;
    this.element = panel.section;
    this.element.addEventListener('click', this.onClick);
    this.element.addEventListener('change', this.onChange);
    this.render();
    return this;
  }

  /** Called once the WebGL view exists (after activate). */
  attachViewport() {
    const backend = this.controller.viewportBackend;
    const canvasMount = this.controller.canvasMount;
    if (!backend || !canvasMount) return;
    this.offRender?.();
    this.layer?.destroy();
    this.layer = new TopologyEditContinuityLabelLayer().mount(canvasMount, {
      onSelect: (pointId) => this.select(pointId, { scroll: true }),
    });
    this.offRender = backend.addAfterRenderListener?.(() => this.position()) ?? null;
    this.render();
  }

  /** The topology check changed (Skip, Restore, a commit, a new Run model). */
  continuityChanged() {
    this.render();
  }

  canonicalChanged() {
    this.requestPosition();
  }

  render() {
    if (!this.element) return;
    let error = null;
    let lineEndConditions = {};
    try {
      this.snapshot = this.source.snapshot() || null;
      lineEndConditions = this.source.lineEndConditions?.() || {};
    } catch (caught) {
      this.snapshot = null;
      error = caught instanceof Error ? caught.message : String(caught);
    }
    this.rows = continuityLabelRows(this.snapshot, { filter: this.filter });
    this.element.innerHTML = continuityPanelMarkup({
      snapshot: this.snapshot,
      filter: this.filter,
      enabled: this.enabled,
      selectedId: this.selectedId,
      message: this.message,
      error,
      lineEndConditions,
    });
    const openCount = openProblemCount(this.snapshot);
    const badge = this.details?.querySelector('[data-continuity-badge]');
    if (badge) {
      badge.textContent = openCount ? `${openCount} to fix or skip` : '';
      badge.hidden = !openCount;
    }
    if (openCount && !this.autoOpened && this.details) {
      this.details.open = true;
      this.autoOpened = true;
    }
    const host = this.controller.hostElement;
    if (host?.dataset) {
      host.dataset.topologyEditContinuityOpen = String(openCount);
      host.dataset.topologyEditContinuityPoints = String(this.snapshot?.continuity?.points?.length ?? 0);
      host.dataset.topologyEditContinuityLabels = this.enabled ? 'ON' : 'OFF';
    }
    this.requestPosition();
  }

  select(pointId, { scroll = false } = {}) {
    this.selectedId = pointId || null;
    this.render();
    if (scroll && this.details) {
      this.details.open = true;
      const row = [...(this.element?.querySelectorAll('[data-continuity-row]') || [])]
        .find((node) => node.dataset.continuityRow === pointId);
      row?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  async handleClick(event) {
    const target = event.target;
    const selectId = target?.closest?.('[data-continuity-select]')?.dataset?.continuitySelect;
    if (selectId) {
      // The list is drawn again; keep the selected row (and a line end's picker) in view.
      this.select(selectId, { scroll: true });
      return;
    }
    const showId = target?.closest?.('[data-continuity-show]')?.dataset?.continuityShow;
    if (showId) {
      const point = (this.snapshot?.continuity?.points || []).find((row) => row.pointId === showId);
      const entityId = point?.entityIds?.[0];
      const focus = entityId ? this.controller.focusWorkspaceEntity?.(entityId) : null;
      this.message = focus?.status === 'FOCUSED' || !entityId ? '' : 'This point is not in the 3D view right now.';
      this.select(showId);
      return;
    }
    const fixId = target?.closest?.('[data-continuity-topofix]')?.dataset?.continuityTopofix;
    if (fixId) {
      const point = (this.snapshot?.continuity?.points || []).find((row) => row.pointId === fixId);
      const result = point ? this.controller.prepareContinuityFix?.(point) : null;
      this.message = result?.message || 'This problem is no longer current.';
      this.select(fixId);
      return;
    }
    const skipId = target?.closest?.('[data-continuity-skip]')?.dataset?.continuitySkip;
    if (skipId) {
      const row = target.closest('[data-continuity-row]');
      const reason = row?.querySelector('[data-continuity-skip-reason]')?.value;
      if (!reason) {
        this.message = 'Pick a reason first, then Skip.';
        this.render();
        return;
      }
      await this.review(() => this.source.skip(skipId, reason), 'Skipped. The Run treats this point as a free end.');
      return;
    }
    const restoreId = target?.closest?.('[data-continuity-restore]')?.dataset?.continuityRestore;
    if (restoreId) {
      await this.review(() => this.source.restore(restoreId), 'Restored: fix or skip it before Run.');
      return;
    }
    if (target?.closest?.('[data-continuity-line-end-save]')) await this.saveLineEnds();
  }

  /** Save the line-end picks shown in the panel (the same save as Check Topology). */
  async saveLineEnds() {
    const picks = Object.fromEntries([...(this.element?.querySelectorAll(`[${LINE_END_PICK_ATTRIBUTE}]`) || [])]
      .map((select) => [select.getAttribute(LINE_END_PICK_ATTRIBUTE), select.value]));
    if (typeof this.source.saveLineEnds !== 'function') {
      this.message = 'Line ends cannot be saved here.';
    } else {
      try {
        const result = await this.source.saveLineEnds(picks);
        this.message = result?.note || '';
      } catch (error) {
        this.message = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    // Drawn again with the saved value; the selected line end stays in view.
    if (this.selectedId) this.select(this.selectedId, { scroll: true });
    else this.render();
  }

  async review(action, done) {
    try {
      await action();
      this.message = done;
    } catch (error) {
      this.message = error instanceof Error ? error.message : String(error);
    }
    this.render();
  }

  handleChange(event) {
    const target = event.target;
    if (target?.matches?.('[data-continuity-labels-toggle]')) this.enabled = Boolean(target.checked);
    else if (target?.matches?.('[data-continuity-labels-filter]')) {
      this.filter = target.value === CONTINUITY_LABEL_FILTERS.PROBLEMS ? CONTINUITY_LABEL_FILTERS.PROBLEMS : CONTINUITY_LABEL_FILTERS.ALL;
    } else return;
    writeContinuitySetting(this.source.storage, { enabled: this.enabled, filter: this.filter });
    this.render();
  }

  requestPosition() {
    const backend = this.controller.viewportBackend;
    if (backend?.invalidate) backend.invalidate('continuity-labels');
    else this.position();
  }

  position() {
    if (!this.layer) return;
    if (!this.enabled) {
      this.layer.clear();
      return;
    }
    this.layer.update({ backend: this.controller.viewportBackend, rows: this.rows, selectedId: this.selectedId });
  }

  destroy() {
    this.offRender?.();
    this.offRender = null;
    this.layer?.destroy();
    this.layer = null;
    this.element?.removeEventListener('click', this.onClick);
    this.element?.removeEventListener('change', this.onChange);
    this.details?.remove();
    this.details = null;
    this.element = null;
    this.rows = [];
  }
}

function openProblemCount(snapshot) {
  return (snapshot?.findings || []).filter((finding) => finding.reviewCategory === 'CONTINUITY'
    && finding.reviewDisposition !== 'SKIPPED').length;
}

/** Panel HTML; pure so it can be tested without a browser. */
export function continuityPanelMarkup({
  snapshot = null, filter = CONTINUITY_LABEL_FILTERS.ALL, enabled = true, selectedId = null, message = '', error = null,
  lineEndConditions = {},
} = {}) {
  const controls = `<div class="continuity-controls">
    <label><input type="checkbox" data-continuity-labels-toggle ${enabled ? 'checked' : ''}> Show continuity on 3D</label>
    <label>Show <select data-continuity-labels-filter>
      <option value="${CONTINUITY_LABEL_FILTERS.ALL}" ${filter === CONTINUITY_LABEL_FILTERS.ALL ? 'selected' : ''}>All points</option>
      <option value="${CONTINUITY_LABEL_FILTERS.PROBLEMS}" ${filter === CONTINUITY_LABEL_FILTERS.PROBLEMS ? 'selected' : ''}>Problems only</option>
    </select></label>
  </div>`;
  const note = message ? `<p class="continuity-message" role="status">${esc(message)}</p>` : '';
  if (error) return `${controls}<p class="panel-empty" data-continuity-empty="error">Continuity could not be read: ${esc(error)}</p>${note}`;
  const continuity = snapshot?.continuity;
  if (!continuity || continuity.state !== 'READY') {
    return `${controls}<p class="panel-empty" data-continuity-empty="not-checked">${continuity?.state === 'FAILED'
      ? `The continuity check could not run: ${esc(continuity.error)}`
      : 'Not checked yet: open Check Topology (step 2).'}</p>${note}`;
  }
  const findings = new Map((snapshot.findings || []).map((finding) => [finding.id, finding]));
  const points = continuity.points || [];
  const lineEndRows = lineEndReviewRows(continuity.lineEnds, lineEndConditions);
  const lineEndsByPoint = new Map();
  lineEndRows.filter((row) => row.status === 'FOUND' && row.pointId).forEach((row) => {
    lineEndsByPoint.set(row.pointId, [...(lineEndsByPoint.get(row.pointId) || []), row]);
  });
  const problems = points.filter((point) => point.problem);
  const others = filter === CONTINUITY_LABEL_FILTERS.PROBLEMS ? [] : points.filter((point) => !point.problem);
  const rows = [...problems, ...others]
    .map((point) => rowMarkup(point, findings.get(point.pointId), selectedId, lineEndsByPoint.get(point.pointId) || [])).join('');
  return `${controls}
    <p class="continuity-summary" data-continuity-summary>${esc(continuity.summaryText)}</p>
    <p class="continuity-${continuityRunJoinsEnabled() ? 'run' : 'note'}" data-continuity-run-joins="${continuityRunJoinsEnabled()}">${esc(continuityRunWords(continuityRunJoinsEnabled()))}</p>
    ${lineEndSummaryMarkup(lineEndRows)}
    ${rows ? `<ul class="continuity-list">${rows}</ul>` : '<p class="panel-empty">No pipe ends to show.</p>'}
    ${lineEndsNotFoundMarkup(lineEndRows)}
    ${note}`;
}

// "Line ends: N the model cannot classify, M set by you", as on Check Topology.
function lineEndSummaryMarkup(rows) {
  const found = rows.filter((row) => row.status === 'FOUND');
  if (!found.length) return '';
  const set = found.filter((row) => row.choice).length;
  return `<p class="continuity-line-ends" data-continuity-line-ends>Line ends: ${found.length} the model cannot classify, ${set} set by you. Select one to say what holds it.</p>`;
}

// Saved keys that no longer match a line end: listed, never dropped silently.
function lineEndsNotFoundMarkup(rows) {
  const missing = rows.filter((row) => row.status === 'NOT_FOUND');
  if (!missing.length) return '';
  const items = missing.map((row) => `<li data-continuity-line-end-missing="${esc(row.key)}" data-tone="problem">
      <span class="continuity-row__label" data-tone="problem">not found</span>
      <p>${esc(row.text)}</p>
      <small>${esc(row.key)}</small>
      <div class="continuity-row__actions">${lineEndPickerMarkup(row, { attribute: LINE_END_PICK_ATTRIBUTE })}</div>
    </li>`).join('');
  return `<div class="continuity-line-ends-missing" data-continuity-line-ends-missing>
    <p>Saved line ends not found in this model (moved or deleted). Set one to "not set" and save to remove it.</p>
    <ul class="continuity-list">${items}</ul>
    <p><button type="button" data-continuity-line-end-save>Save line ends</button></p>
  </div>`;
}

// On a line-end row: what is saved; when the row is selected, the picker.
function lineEndRowMarkup(lineEnds, selected) {
  if (!lineEnds.length) return '';
  const many = lineEnds.length > 1;
  const states = lineEnds.map((row) => `<small class="continuity-row__line-end" data-continuity-line-end-state="${esc(row.key)}" data-tone="${row.choice ? 'ok' : 'info'}">${esc(`Line end${many ? ` (${row.side})` : ''}: ${row.choice ? LINE_END_CONDITION_WORDS[row.choice] : `not set, ${LINE_END_KIND_WORDS[row.kind] || 'unknown'}`}`)}</small>`).join('');
  if (!selected) return states;
  const pickers = lineEnds.map((row) => `<label>What holds this end${many ? ` (${esc(row.side)})` : ''}? ${lineEndPickerMarkup(row, { attribute: LINE_END_PICK_ATTRIBUTE })}</label>`).join('');
  return `${states}<div class="continuity-row__line-end-pick" data-continuity-line-end-picker>
      ${pickers}
      <button type="button" data-continuity-line-end-save>Save line end</button>
      <small>Fixed: anchor or a nozzle held by its equipment. Free: nothing holds it. Continues: the line goes on outside the model. Saved to Project Data as your decision; seal and run again to use it.</small>
    </div>`;
}

function rowMarkup(point, finding, selectedId, lineEnds = []) {
  const skipped = finding?.reviewDisposition === 'SKIPPED';
  const tone = point.problem ? (skipped ? 'skipped' : 'problem') : (['JOINT', 'BRANCH_OFF'].includes(point.type) ? 'ok' : 'info');
  const show = point.entityIds?.length ? `<button type="button" data-continuity-show="${esc(point.pointId)}">Show</button>` : '';
  const topoFix = point.problem && !skipped && CONTINUITY_GAP_TYPES.has(point.type) && point.ends?.length === 2
    ? `<button type="button" data-continuity-topofix="${esc(point.pointId)}" title="Select both pipe ends${point.fix === 'AUTO_JOIN' ? ' and join them as a draft' : ''}">${point.fix === 'AUTO_JOIN' ? 'Auto-fix (draft)' : 'Fix in 3D'}</button>`
    : '';
  let actions = show + topoFix;
  if (point.problem && finding) {
    actions += skipped
      ? `<small>Skipped: ${esc(continuitySkipWords(finding.skipReason))}</small>
         <button type="button" data-continuity-restore="${esc(finding.id)}">Restore</button>`
      : `<select data-continuity-skip-reason aria-label="Reason for skipping">${continuitySkipOptions()}</select>
         <button type="button" data-continuity-skip="${esc(finding.id)}">Skip</button>`;
  }
  const fix = point.problem && !skipped ? `<small class="continuity-row__fix">${esc(continuityFixWords(point.type))}</small>` : '';
  return `<li data-continuity-row="${esc(point.pointId)}" data-tone="${tone}" class="${point.pointId === selectedId ? 'is-selected' : ''}">
    <button type="button" class="continuity-row__label" data-continuity-select="${esc(point.pointId)}" data-tone="${tone}">${esc(point.label)}${skipped ? ' · skipped' : ''}</button>
    <p>${esc(point.text)}</p>
    ${fix}
    ${lineEndRowMarkup(lineEnds, point.pointId === selectedId)}
    <div class="continuity-row__actions">${actions}</div>
  </li>`;
}

async function reevaluateTopologyCheck() {
  const { evaluateCurrentTopologyCheck } = await import('../topology-edit/topology-edit-check-runtime.js');
  evaluateCurrentTopologyCheck();
}

export function readContinuitySetting(storage) {
  try {
    const value = JSON.parse(storage?.getItem?.(CONTINUITY_LABELS_STORAGE_KEY) || 'null');
    return {
      enabled: value?.enabled !== false,
      filter: value?.filter === CONTINUITY_LABEL_FILTERS.PROBLEMS ? CONTINUITY_LABEL_FILTERS.PROBLEMS : CONTINUITY_LABEL_FILTERS.ALL,
    };
  } catch {
    return { enabled: true, filter: CONTINUITY_LABEL_FILTERS.ALL };
  }
}

function writeContinuitySetting(storage, setting) {
  try {
    storage?.setItem?.(CONTINUITY_LABELS_STORAGE_KEY, JSON.stringify(setting));
  } catch {
    // Storage full or blocked: the setting simply is not remembered.
  }
}

function createPanel(documentRef) {
  const details = documentRef.createElement('details');
  details.className = 'topology-edit-clean-shell__panel';
  details.dataset.panelKind = PANEL_KIND;
  const summary = documentRef.createElement('summary');
  summary.textContent = 'Pipe continuity ';
  const badge = documentRef.createElement('span');
  badge.className = 'continuity-badge';
  badge.dataset.continuityBadge = '';
  badge.hidden = true;
  summary.append(badge);
  const body = documentRef.createElement('div');
  body.className = 'topology-edit-clean-shell__panel-body';
  const section = documentRef.createElement('section');
  section.dataset.role = 'topology-edit-continuity';
  section.setAttribute('aria-label', 'Pipe continuity: joints, branch-offs, ends and problems');
  body.append(section);
  details.append(summary, body);
  return { details, section };
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}
