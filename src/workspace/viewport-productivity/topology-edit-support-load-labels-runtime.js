// 3D Edit "Show loads": a checkbox and a load-case picker at the top of the
// Support loads panel, and kN labels on the 3D canvas for that case.
// Presentation only; the setting is remembered in this browser.
import {
  currentLoadCaseIds,
  currentSupportLoadLabels,
  subscribeCurrentSupportLoads,
} from '../engineering-loads/current-support-loads.js';
import { DEFAULT_LABEL_LOAD_CASE } from '../engineering-loads/support-load-summary.js';
import {
  labelsBySupportId,
  TopologyEditSupportLoadLabelLayer,
} from '../topology-edit/topology-edit-support-load-labels.js';

export const SUPPORT_LOAD_LABELS_STORAGE_KEY = 'loadcalc.3dEdit.supportLoadLabels';
const FALLBACK_CASES = Object.freeze(['EMPTY', 'OPE', 'HYD']);

export class TopologyEditSupportLoadLabelsRuntime {
  constructor(controller, source = {}) {
    this.controller = controller;
    this.source = {
      labels: currentSupportLoadLabels,
      loadCaseIds: currentLoadCaseIds,
      subscribe: subscribeCurrentSupportLoads,
      storage: globalThis.localStorage ?? null,
      ...source,
    };
    const saved = readSetting(this.source.storage);
    this.enabled = saved.enabled;
    this.loadCaseId = saved.loadCaseId;
    this.controls = null;
    this.layer = null;
    this.labelBySupportId = new Map();
    this.labelCount = 0;
    this.current = true;
    this.unsubscribe = null;
    this.offRender = null;
    this.onChange = (event) => this.handleChange(event);
  }

  mount(host = this.controller.hostElement) {
    if (!host?.ownerDocument) return this;
    this.destroy();
    const body = host.querySelector('[data-panel-kind="support-loads"] .topology-edit-clean-shell__panel-body');
    if (!body) throw new Error('TopologyEditSupportLoadLabelsRuntime: Support loads panel is unavailable.');
    this.controls = host.ownerDocument.createElement('div');
    this.controls.className = 'support-load-labels-controls';
    this.controls.dataset.role = 'support-load-labels-controls';
    body.prepend(this.controls);
    this.controls.addEventListener('change', this.onChange);
    this.unsubscribe = this.source.subscribe(this.controller.eventBus, () => this.refresh());
    this.renderControls();
    return this;
  }

  /** Called once the WebGL view exists (after activate). */
  attachViewport() {
    const backend = this.controller.viewportBackend;
    const canvasMount = this.controller.canvasMount;
    if (!backend || !canvasMount) return;
    this.offRender?.();
    this.layer?.destroy();
    this.layer = new TopologyEditSupportLoadLabelLayer().mount(canvasMount);
    this.offRender = backend.addAfterRenderListener?.(() => this.position()) ?? null;
    this.refresh();
  }

  handleChange(event) {
    const target = event.target;
    if (target?.matches?.('[data-support-load-labels-toggle]')) this.enabled = Boolean(target.checked);
    else if (target?.matches?.('[data-support-load-labels-case]')) this.loadCaseId = String(target.value || DEFAULT_LABEL_LOAD_CASE);
    else return;
    writeSetting(this.source.storage, { enabled: this.enabled, loadCaseId: this.loadCaseId });
    this.refresh();
  }

  selectionChanged() {
    if (this.enabled) this.requestPosition();
  }

  canonicalChanged() {
    this.refresh();
  }

  refresh() {
    let labels = [];
    if (this.enabled) {
      try {
        labels = this.source.labels(this.loadCaseId);
      } catch {
        labels = [];
      }
    }
    const supports = this.controller.session?.currentTopology?.()?.supports ?? [];
    this.labelBySupportId = labelsBySupportId(labels, supports);
    this.labelCount = labels.length;
    this.current = labels.every((label) => label.current);
    const host = this.controller.hostElement;
    if (host?.dataset) {
      host.dataset.topologyEditLoadLabelsRunSites = String(labels.length);
      host.dataset.topologyEditLoadLabelsMatched = String(this.labelBySupportId.size);
      host.dataset.topologyEditLoadLabelsSupports = String(supports.length);
    }
    this.renderControls();
    if (!this.enabled) this.layer?.clear();
    this.requestPosition();
  }

  requestPosition() {
    const backend = this.controller.viewportBackend;
    if (backend?.invalidate) backend.invalidate('support-load-labels');
    else this.position();
  }

  position() {
    if (!this.layer) return;
    if (!this.enabled) {
      this.layer.clear();
      return;
    }
    const primaryId = String(this.controller.editorStore?.getState?.().selection?.primaryId ?? '');
    const notice = !this.labelCount
      ? `No ${this.loadCaseId} loads yet: run Load Calc first.`
      : (this.current ? '' : 'Loads out of date: inputs changed, Run again.');
    this.layer.update({
      backend: this.controller.viewportBackend,
      labelBySupportId: this.labelBySupportId,
      selectedSiteId: this.labelBySupportId.get(primaryId)?.siteId ?? null,
      notice,
    });
  }

  renderControls() {
    if (!this.controls) return;
    let ids = [];
    try {
      ids = this.source.loadCaseIds();
    } catch {
      ids = [];
    }
    const cases = ids.length ? ids : FALLBACK_CASES;
    if (!cases.includes(this.loadCaseId)) this.loadCaseId = cases.includes(DEFAULT_LABEL_LOAD_CASE) ? DEFAULT_LABEL_LOAD_CASE : cases[0];
    this.controls.innerHTML = `<label class="support-load-labels-controls__toggle"><input type="checkbox" data-support-load-labels-toggle ${this.enabled ? 'checked' : ''}> Show loads on 3D</label>
      <label class="support-load-labels-controls__case">Case <select data-support-load-labels-case>${cases.map((id) => `<option value="${esc(id)}" ${id === this.loadCaseId ? 'selected' : ''}>${esc(id)}</option>`).join('')}</select></label>`;
    const host = this.controller.hostElement;
    if (host?.dataset) {
      host.dataset.topologyEditLoadLabels = this.enabled ? 'ON' : 'OFF';
      host.dataset.topologyEditLoadLabelsCase = this.loadCaseId;
    }
  }

  destroy() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.offRender?.();
    this.offRender = null;
    this.layer?.destroy();
    this.layer = null;
    this.controls?.removeEventListener('change', this.onChange);
    this.controls?.remove();
    this.controls = null;
    this.labelBySupportId = new Map();
  }
}

export function readSetting(storage) {
  try {
    const value = JSON.parse(storage?.getItem?.(SUPPORT_LOAD_LABELS_STORAGE_KEY) || 'null');
    return {
      enabled: value?.enabled === true,
      loadCaseId: typeof value?.loadCaseId === 'string' && value.loadCaseId ? value.loadCaseId : DEFAULT_LABEL_LOAD_CASE,
    };
  } catch {
    return { enabled: false, loadCaseId: DEFAULT_LABEL_LOAD_CASE };
  }
}

function writeSetting(storage, setting) {
  try {
    storage?.setItem?.(SUPPORT_LOAD_LABELS_STORAGE_KEY, JSON.stringify(setting));
  } catch {
    // Storage full or blocked: the setting simply is not remembered.
  }
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}
