// "Show loads" in 3D Edit: one kN label per support site, drawn as DOM text
// over the WebGL canvas at the support's pick point. Presentation only: it
// reads labels made from the current Run and owns no engineering state.
import * as THREE from 'three';

const LABEL_HEIGHT_PX = 18;
const CHAR_WIDTH_PX = 7;
const LABEL_PADDING_PX = 10;
const LABEL_OFFSET_Y_PX = 14;

/**
 * Support id (3D Edit, e.g. "support:<entityId>") → label. Every support of
 * a site maps to the site's label (only some of them have a pick point in
 * 3D); the layer then draws one label per site.
 * @param {object[]} labels from supportLoadLabels (memberEntityIds per site)
 * @param {object[]} supports canonical topology supports ({ id, entityId })
 */
export function labelsBySupportId(labels, supports) {
  const byEntity = new Map();
  for (const label of labels || []) {
    for (const entityId of label.memberEntityIds || []) byEntity.set(String(entityId), label);
  }
  const result = new Map();
  for (const support of supports || []) {
    const label = byEntity.get(String(support?.entityId ?? ''));
    if (label) result.set(String(support.id), label);
  }
  return result;
}

/**
 * Which labels to show: the selected one always, then nearer ones first; a
 * label that would overlap one already placed is hidden.
 * @param {object[]} candidates { siteId, x, y, depth, text, selected }
 * @returns {Set<string>} site ids to show
 */
export function layoutSupportLoadLabels(candidates, { width = Infinity, height = Infinity } = {}) {
  const ordered = [...(candidates || [])]
    .filter((row) => Number.isFinite(row.x) && Number.isFinite(row.y))
    .sort((a, b) => (Number(Boolean(b.selected)) - Number(Boolean(a.selected))) || (a.depth - b.depth) || String(a.siteId).localeCompare(String(b.siteId)));
  const placed = [];
  const shown = new Set();
  for (const row of ordered) {
    const box = labelBox(row);
    const inside = box.right > 0 && box.left < width && box.bottom > 0 && box.top < height;
    if (!inside && !row.selected) continue;
    if (!row.selected && placed.some((other) => overlaps(box, other))) continue;
    placed.push(box);
    shown.add(row.siteId);
  }
  return shown;
}

function labelBox(row) {
  const labelWidth = String(row.text || '').length * CHAR_WIDTH_PX + LABEL_PADDING_PX;
  const left = row.x - labelWidth / 2;
  const top = row.y - LABEL_OFFSET_Y_PX - LABEL_HEIGHT_PX;
  return { left, top, right: left + labelWidth, bottom: top + LABEL_HEIGHT_PX };
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** DOM layer over the 3D canvas. */
export class TopologyEditSupportLoadLabelLayer {
  constructor() {
    this.root = null;
    this.notice = null;
    this.nodes = new Map();
    this.world = new THREE.Vector3();
  }

  mount(canvasMount) {
    if (!canvasMount?.ownerDocument) throw new TypeError('Support load labels need a canvas element.');
    this.destroy();
    if (!canvasMount.style.position) canvasMount.style.position = 'relative';
    const documentRef = canvasMount.ownerDocument;
    this.root = documentRef.createElement('div');
    this.root.className = 'topology-edit-support-load-labels';
    this.root.dataset.role = 'topology-edit-support-load-labels';
    this.root.setAttribute('aria-hidden', 'true');
    this.notice = documentRef.createElement('div');
    this.notice.className = 'topology-edit-support-load-labels__notice';
    this.notice.hidden = true;
    this.root.append(this.notice);
    canvasMount.append(this.root);
    return this;
  }

  /**
   * @param {object} input
   * @param {object} input.backend 3D Edit viewport backend (activeCamera, groups)
   * @param {Map<string, object>} input.labelBySupportId from labelsBySupportId
   * @param {string|null} input.selectedSiteId
   * @param {string} input.notice text for the corner notice ('' for none)
   */
  update({ backend, labelBySupportId, selectedSiteId = null, notice = '' }) {
    if (!this.root) return;
    this.notice.hidden = !notice;
    this.notice.textContent = notice;
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const camera = backend?.activeCamera;
    const candidates = [];
    const anchors = siteAnchors(backend, labelBySupportId);
    this.root.dataset.labelSites = String(anchors.sites.size);
    this.root.dataset.sitesAtPickPoint = String(anchors.fromPickCount);
    this.root.dataset.sitesMatchingPickPoint = String(anchors.matchedCount);
    if (camera && width > 0 && height > 0) {
      camera.updateMatrixWorld?.(true);
      for (const { label, point } of anchors.sites.values()) {
        this.world.copy(point).project(camera);
        if (!(this.world.z >= -1 && this.world.z <= 1)) continue;
        candidates.push({
          siteId: label.siteId,
          x: (this.world.x + 1) * 0.5 * width,
          y: (1 - this.world.y) * 0.5 * height,
          depth: this.world.z,
          text: label.text,
          title: `${label.tag}: ${label.text} (${label.loadCaseId})`,
          current: label.current,
          selected: label.siteId === selectedSiteId,
        });
      }
    }
    this.root.dataset.sitesInView = String(candidates.length);
    const shown = layoutSupportLoadLabels(candidates, { width, height });
    const keep = new Set();
    for (const row of candidates) {
      if (!shown.has(row.siteId)) continue;
      keep.add(row.siteId);
      let node = this.nodes.get(row.siteId);
      if (!node) {
        node = this.root.ownerDocument.createElement('div');
        node.className = 'topology-edit-support-load-label';
        node.dataset.supportLoadLabel = row.siteId;
        this.nodes.set(row.siteId, node);
        this.root.append(node);
      }
      node.textContent = row.text;
      node.title = row.title;
      node.classList.toggle('is-selected', row.selected);
      node.classList.toggle('is-stale', !row.current);
      // Bottom centre of the label sits just above the support point.
      node.style.transform = `translate(${Math.round(row.x)}px, ${Math.round(row.y - LABEL_OFFSET_Y_PX)}px) translate(-50%, -100%)`;
    }
    for (const [siteId, node] of this.nodes) {
      if (keep.has(siteId)) continue;
      node.remove();
      this.nodes.delete(siteId);
    }
    this.root.dataset.labelCount = String(keep.size);
  }

  clear() {
    if (!this.root) return;
    for (const node of this.nodes.values()) node.remove();
    this.nodes.clear();
    this.notice.hidden = true;
    this.root.dataset.labelCount = '0';
  }

  destroy() {
    this.root?.remove();
    this.root = null;
    this.notice = null;
    this.nodes.clear();
  }
}

/**
 * One world point per labelled site: the site position the Run uses
 * (support-site model, source mm, the same frame as the support group), or a
 * support pick point of the site when the site has no position.
 * matchedCount counts sites whose pick point sits on the site position
 * (within 1 mm): evidence that the two frames agree.
 */
export function siteAnchors(backend, labelBySupportId) {
  const sites = new Map();
  const group = backend?.groups?.supportGroup;
  const pickPoints = supportPickPoints(backend);
  const pickBySite = new Map();
  for (const [supportId, point] of pickPoints) {
    const label = labelBySupportId?.get(supportId);
    if (label && !pickBySite.has(label.siteId)) pickBySite.set(label.siteId, point);
  }
  let fromPickCount = 0;
  let matchedCount = 0;
  for (const label of labelBySupportId?.values() || []) {
    if (sites.has(label.siteId)) continue;
    const p = label.positionMm;
    const pick = pickBySite.get(label.siteId) || null;
    if (group && p && [p.x, p.y, p.z].every(Number.isFinite)) {
      const point = group.localToWorld(new THREE.Vector3(p.x, p.y, p.z));
      if (pick && pick.distanceTo(point) <= 1) matchedCount += 1;
      sites.set(label.siteId, { label, point });
    } else if (pick) {
      sites.set(label.siteId, { label, point: pick });
      fromPickCount += 1;
    }
  }
  return { sites, fromPickCount, matchedCount };
}

/**
 * World position of each support's pick point, one per support id. The
 * render optimizer may merge the pick spheres into instanced meshes; then each
 * instance's support is in userData.pickTable.
 * @returns {Map<string, THREE.Vector3>}
 */
export function supportPickPoints(backend) {
  const group = backend?.groups?.supportGroup;
  const points = new Map();
  const matrix = new THREE.Matrix4();
  group?.updateMatrixWorld?.(true);
  group?.traverse?.((object) => {
    const direct = object.userData?.pickTarget;
    if (direct?.objectKind === 'support') {
      const id = String(direct.supportId ?? direct.objectId ?? '');
      if (id && !points.has(id)) points.set(id, object.getWorldPosition(new THREE.Vector3()));
    }
    const table = object.userData?.pickTable;
    if (!object.isInstancedMesh || !Array.isArray(table)) return;
    table.forEach((target, index) => {
      if (target?.objectKind !== 'support' || index >= object.count) return;
      const id = String(target.supportId ?? target.objectId ?? '');
      if (!id || points.has(id)) return;
      object.getMatrixAt(index, matrix);
      matrix.premultiply(object.matrixWorld);
      points.set(id, new THREE.Vector3().setFromMatrixPosition(matrix));
    });
  });
  return points;
}
