// 3D Edit right panel: "Support loads" for the selected support, from the
// current Run (read-only). Weight and friction are ACCURATE; guide and line stop
// thermal values are SCREENING bounds only.
import { EVENT_TOPICS } from '../event-topics.js';
import {
  currentSampleAssumptionCount,
  currentSupportLoadSummaryForEntity,
  subscribeCurrentSupportLoads,
} from '../engineering-loads/current-support-loads.js';
import { formatKn } from '../engineering-loads/support-load-summary.js';

const PANEL_KIND = 'support-loads';

export class TopologyEditSupportLoadsRuntime {
  /**
   * @param {object} controller 3D Edit controller (hostElement, editorStore, session, eventBus)
   * @param {object} [source] load source, replaceable in tests
   */
  constructor(controller, source = {}) {
    this.controller = controller;
    this.source = {
      summaryForEntity: currentSupportLoadSummaryForEntity,
      sampleAssumptionCount: currentSampleAssumptionCount,
      subscribe: subscribeCurrentSupportLoads,
      ...source,
    };
    this.details = null;
    this.element = null;
    this.entityId = null;
    this.unsubscribe = null;
    this.onClick = (event) => this.handleClick(event);
  }

  mount(host = this.controller.hostElement) {
    if (!host?.ownerDocument) return this;
    this.destroy();
    const sidecar = host.querySelector('[data-role="topology-edit-sidecar"]');
    if (!sidecar) throw new Error('TopologyEditSupportLoadsRuntime: clean-shell sidecar is unavailable.');
    const panel = createPanel(host.ownerDocument);
    // First in the right panel: the loads are what most users open 3D for.
    sidecar.prepend(panel.details);
    this.details = panel.details;
    this.element = panel.section;
    this.element.addEventListener('click', this.onClick);
    this.unsubscribe = this.source.subscribe(this.controller.eventBus, () => this.render());
    this.selectionChanged({ selection: this.controller.editorStore?.getState?.().selection });
    return this;
  }

  selectionChanged(payload) {
    const selection = payload?.selection ?? this.controller.editorStore?.getState?.().selection;
    const topology = this.controller.session?.currentTopology?.();
    const entityId = selectedSupportEntityId(topology, selection, payload);
    const changed = entityId !== this.entityId;
    this.entityId = entityId;
    if (changed && entityId && this.details) this.details.open = true;
    this.render();
  }

  handleClick(event) {
    const action = event.target?.closest?.('[data-support-loads-action]')?.dataset?.supportLoadsAction;
    if (action === 'open-results') {
      this.controller.eventBus?.publish?.(EVENT_TOPICS.LOAD_CALC_SUBTAB_REQUESTED, { tab: 'loads' });
    }
  }

  render() {
    if (!this.element) return;
    let summary = null;
    let error = null;
    if (this.entityId) {
      try {
        summary = this.source.summaryForEntity(this.entityId);
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
      }
    }
    this.element.innerHTML = supportLoadsMarkup({
      entityId: this.entityId,
      summary,
      error,
      sampleAssumptions: summary?.state === 'CURRENT' || summary?.state === 'STALE' ? safeCount(this.source.sampleAssumptionCount) : 0,
    });
    const host = this.controller.hostElement;
    if (host?.dataset) {
      host.dataset.topologyEditSupportLoadsSite = summary?.siteId ?? '';
      host.dataset.topologyEditSupportLoadsState = summary?.state ?? (this.entityId ? 'NOT_A_SUPPORT_SITE' : 'NO_SELECTION');
    }
  }

  destroy() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.element?.removeEventListener('click', this.onClick);
    this.details?.remove();
    this.details = null;
    this.element = null;
    this.entityId = null;
  }
}

/** Workspace entity id of the one selected support, or null. */
export function selectedSupportEntityId(topology, selection, payload = null) {
  const primaryId = String(selection?.primaryId ?? '').trim();
  if (!primaryId) return null;
  const matches = (topology?.supports ?? []).filter((support) => support?.id === primaryId);
  if (matches.length === 1 && matches[0].entityId) return String(matches[0].entityId);
  if (primaryId.startsWith('support:')) {
    return String(payload?.primaryWorkspaceEntityId || primaryId.slice('support:'.length)) || null;
  }
  return null;
}

/** Panel HTML; pure so it can be tested without a browser. */
export function supportLoadsMarkup({ entityId = null, summary = null, error = null, sampleAssumptions = 0, openResultsButton = true } = {}) {
  if (!entityId) return '<p class="panel-empty" data-support-loads-empty="no-selection">Select a support to see its loads.</p>';
  if (error) return `<p class="panel-empty" data-support-loads-empty="error">Loads could not be read: ${esc(error)}</p>`;
  if (!summary || summary.state === 'NO_SITE') {
    return '<p class="panel-empty" data-support-loads-empty="not-a-support">This item is not a support. Select a support to see its loads.</p>';
  }
  const head = `<div class="support-loads__head"><strong data-support-loads-tag>${esc(summary.tag)}</strong>${stateBadge(summary.state)}</div>`;
  if (summary.state === 'NOT_RUN') {
    return `<section data-role="topology-edit-support-loads" data-support-loads-state="NOT_RUN">${head}
      <p class="panel-empty">Run Load Calc first (step 7): no loads yet.</p></section>`;
  }
  const stale = summary.state === 'STALE';
  const rows = summary.cases.map((row) => `<tr data-support-loads-case="${esc(row.loadCaseId)}"><th>${esc(row.loadCaseId)}</th><td title="${Number.isFinite(row.verticalN) ? `${row.verticalN.toFixed(1)} N` : ''}" data-force-n="${Number.isFinite(row.verticalN) ? row.verticalN : ''}">${esc(formatKn(row.verticalN))}</td><td>${esc(row.statusText)}</td></tr>`).join('');
  const parts = [];
  if (summary.friction && summary.friction.designN > 0) {
    parts.push(`<li data-support-loads-part="friction">Friction (${esc(summary.friction.loadCaseId)}): <strong>${esc(formatKn(summary.friction.designN))}</strong>, ${esc(summary.friction.acts)}${Number.isFinite(summary.friction.mu) ? ` (μ ${esc(summary.friction.mu)})` : ''} <em>ACCURATE</em></li>`);
  } else if (summary.friction) {
    parts.push(`<li data-support-loads-part="friction">Friction: none (${esc(summary.friction.acts)}) <em>ACCURATE</em></li>`);
  }
  const movement = summary.friction?.movement;
  if (movement) {
    const moves = movement.movementMm === null ? '' : movement.movementMm === 0 ? ', pipe does not slide here' : `, pipe moves ${Math.abs(movement.movementMm).toFixed(1)} mm along the run <em>ESTIMATE</em>`;
    parts.push(`<li data-support-loads-part="movement-friction">Movement-based friction: <strong>${esc(formatKn(movement.movementBasedN))}</strong>${moves}</li>`);
  }
  if (summary.lineStop) {
    const axial = Number.isFinite(summary.lineStop.designAxialN) ? formatKn(summary.lineStop.designAxialN) : summary.lineStop.statusText;
    parts.push(`<li data-support-loads-part="line-stop">Line stop axial, friction part: <strong>${esc(axial)}</strong> <em>ACCURATE</em></li>`);
    const thermal = summary.lineStop.thermal;
    if (thermal) {
      const range = Number.isFinite(thermal.lowerN)
        ? `${formatKn(thermal.lowerN)} – ${Number.isFinite(thermal.upperN) ? formatKn(thermal.upperN) : 'open'}`
        : thermal.statusText;
      parts.push(`<li data-support-loads-part="line-stop-thermal">With thermal push: ${esc(range)}${thermal.findingCount ? ` (${thermal.findingCount} finding${thermal.findingCount > 1 ? 's' : ''})` : ''} <em>SCREENING</em></li>`);
    }
  }
  if (summary.guide) {
    const range = Number.isFinite(summary.guide.lowerN)
      ? `${formatKn(summary.guide.lowerN)} – ${Number.isFinite(summary.guide.upperN) ? formatKn(summary.guide.upperN) : 'open'}`
      : summary.guide.statusText;
    parts.push(`<li data-support-loads-part="guide">Guide lateral: ${esc(range)}, ${esc(summary.guide.flagText)} <em>SCREENING</em></li>`);
  }
  const sample = sampleAssumptions > 0
    ? `<p class="support-loads__sample" data-support-loads-sample-assumption>SAMPLE ASSUMPTION inputs in this Run (${sampleAssumptions}): not project data.</p>`
    : '';
  return `<section data-role="topology-edit-support-loads" data-support-loads-state="${esc(summary.state)}" data-support-loads-site="${esc(summary.siteId)}">
    ${head}
    ${stale ? '<p class="support-loads__stale">Inputs changed after this Run: values are out of date. Run again.</p>' : ''}
    <table class="support-loads__table${stale ? ' is-stale' : ''}"><thead><tr><th>Case</th><th>Vertical</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="support-loads__basis">Vertical: weight, empirical <em>ACCURATE</em></p>
    ${parts.length ? `<ul class="support-loads__parts">${parts.join('')}</ul>` : ''}
    ${sample}
    ${openResultsButton ? '<button type="button" data-support-loads-action="open-results">Open in Results</button>' : ''}
  </section>`;
}

function stateBadge(state) {
  if (state === 'CURRENT') return '<span class="support-loads__badge is-current" data-support-loads-badge>Results current ✓</span>';
  if (state === 'STALE') return '<span class="support-loads__badge is-stale" data-support-loads-badge>Out of date — Run again</span>';
  return '<span class="support-loads__badge" data-support-loads-badge>Not run yet</span>';
}

function safeCount(read) {
  try {
    const value = read();
    return Number.isInteger(value) ? value : 0;
  } catch {
    return 0;
  }
}

function createPanel(documentRef) {
  const details = documentRef.createElement('details');
  details.className = 'topology-edit-clean-shell__panel';
  details.dataset.panelKind = PANEL_KIND;
  const summary = documentRef.createElement('summary');
  summary.textContent = 'Support loads';
  const body = documentRef.createElement('div');
  body.className = 'topology-edit-clean-shell__panel-body';
  const section = documentRef.createElement('section');
  section.setAttribute('aria-label', 'Loads for the selected support');
  body.append(section);
  details.append(summary, body);
  return { details, section };
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}
