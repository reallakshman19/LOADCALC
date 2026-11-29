// "Show continuity on 3D": one label per pipe continuity point (joint,
// branch-off, boundary, closed end, and each problem), drawn as DOM text over
// the 3D canvas at the point. Problems are red until fixed or skipped
// (amber). Presentation only: it reads the current topology check snapshot.
import {
  labelTransform,
  layoutPointLabels,
  projectToScreen,
  sourceMmToWorld,
} from './topology-edit-point-labels.js';

export const CONTINUITY_LABEL_FILTERS = Object.freeze({ ALL: 'ALL', PROBLEMS: 'PROBLEMS' });

/**
 * Label rows from a projected topology check snapshot.
 * @returns {object[]} { id, positionMm, text, title, tone, problem, skipped, findingId }
 */
export function continuityLabelRows(snapshot, { filter = CONTINUITY_LABEL_FILTERS.ALL } = {}) {
  const points = snapshot?.continuity?.points || [];
  const findings = new Map((snapshot?.findings || []).map((finding) => [finding.id, finding]));
  return points
    .filter((point) => filter !== CONTINUITY_LABEL_FILTERS.PROBLEMS || point.problem)
    .map((point) => {
      const finding = point.problem ? findings.get(point.pointId) : null;
      const skipped = finding?.reviewDisposition === 'SKIPPED';
      return {
        id: point.pointId,
        positionMm: point.positionMm,
        text: skipped ? `${point.label} · skipped` : point.label,
        title: point.text,
        tone: toneOf(point, skipped),
        problem: point.problem,
        skipped,
        findingId: finding ? finding.id : null,
        type: point.type,
      };
    });
}

function toneOf(point, skipped) {
  if (point.problem) return skipped ? 'skipped' : 'problem';
  return point.type === 'JOINT' || point.type === 'BRANCH_OFF' ? 'ok' : 'info';
}

/** DOM layer over the 3D canvas; labels are clickable (onSelect(pointId)). */
export class TopologyEditContinuityLabelLayer {
  constructor() {
    this.root = null;
    this.nodes = new Map();
    this.onSelect = null;
    this.onClick = (event) => {
      const id = event.target?.closest?.('[data-continuity-label]')?.dataset?.continuityLabel;
      if (id) this.onSelect?.(id);
    };
  }

  mount(canvasMount, { onSelect = null } = {}) {
    if (!canvasMount?.ownerDocument) throw new TypeError('Continuity labels need a canvas element.');
    this.destroy();
    if (!canvasMount.style.position) canvasMount.style.position = 'relative';
    this.onSelect = onSelect;
    this.root = canvasMount.ownerDocument.createElement('div');
    this.root.className = 'topology-edit-continuity-labels';
    this.root.dataset.role = 'topology-edit-continuity-labels';
    this.root.addEventListener('click', this.onClick);
    canvasMount.append(this.root);
    return this;
  }

  /**
   * @param {object} input
   * @param {object} input.backend 3D Edit viewport backend (activeCamera, groups)
   * @param {object[]} input.rows from continuityLabelRows
   * @param {string|null} input.selectedId
   */
  update({ backend, rows = [], selectedId = null }) {
    if (!this.root) return;
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const camera = backend?.activeCamera;
    camera?.updateMatrixWorld?.(true);
    const candidates = [];
    for (const row of rows) {
      const screen = projectToScreen(sourceMmToWorld(backend, row.positionMm), camera, width, height);
      if (!screen) continue;
      // Open problems are never hidden behind other labels.
      candidates.push({ ...row, ...screen, selected: row.id === selectedId || (row.problem && !row.skipped) });
    }
    this.root.dataset.labelRows = String(rows.length);
    this.root.dataset.labelsInView = String(candidates.length);
    const shown = layoutPointLabels(candidates, { width, height });
    const keep = new Set();
    for (const row of candidates) {
      if (!shown.has(row.id)) continue;
      keep.add(row.id);
      let node = this.nodes.get(row.id);
      if (!node) {
        node = this.root.ownerDocument.createElement('button');
        node.type = 'button';
        node.className = 'topology-edit-continuity-label';
        node.dataset.continuityLabel = row.id;
        this.nodes.set(row.id, node);
        this.root.append(node);
      }
      node.textContent = row.text;
      node.title = row.title;
      node.dataset.tone = row.tone;
      node.classList.toggle('is-selected', row.id === selectedId);
      node.style.transform = labelTransform(row.x, row.y);
    }
    for (const [id, node] of this.nodes) {
      if (keep.has(id)) continue;
      node.remove();
      this.nodes.delete(id);
    }
    this.root.dataset.labelCount = String(keep.size);
  }

  clear() {
    if (!this.root) return;
    for (const node of this.nodes.values()) node.remove();
    this.nodes.clear();
    this.root.dataset.labelCount = '0';
  }

  destroy() {
    this.root?.removeEventListener('click', this.onClick);
    this.root?.remove();
    this.root = null;
    this.nodes.clear();
    this.onSelect = null;
  }
}
