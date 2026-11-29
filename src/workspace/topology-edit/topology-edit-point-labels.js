// Shared parts of the DOM labels drawn over the 3D Edit canvas (support loads,
// pipe continuity): source-mm points to world, world to screen, and which
// labels fit without overlapping. Presentation only.
import * as THREE from 'three';

export const LABEL_HEIGHT_PX = 18;
export const LABEL_OFFSET_Y_PX = 14;
const CHAR_WIDTH_PX = 7;
const LABEL_PADDING_PX = 10;

/**
 * Which labels to show: selected ones always, then nearer ones first; a label
 * that would overlap one already placed is hidden, as is one off screen.
 * @param {object[]} candidates { id, x, y, depth, text, selected }
 * @returns {Set<string>} ids to show
 */
export function layoutPointLabels(candidates, { width = Infinity, height = Infinity } = {}) {
  const ordered = [...(candidates || [])]
    .filter((row) => Number.isFinite(row.x) && Number.isFinite(row.y))
    .sort((a, b) => (Number(Boolean(b.selected)) - Number(Boolean(a.selected)))
      || (a.depth - b.depth) || String(a.id).localeCompare(String(b.id)));
  const placed = [];
  const shown = new Set();
  for (const row of ordered) {
    const box = labelBox(row);
    const inside = box.right > 0 && box.left < width && box.bottom > 0 && box.top < height;
    if (!inside && !row.selected) continue;
    if (!row.selected && placed.some((other) => overlaps(box, other))) continue;
    placed.push(box);
    shown.add(row.id);
  }
  return shown;
}

/** World point of a source-mm position: the support group carries the source frame. */
export function sourceMmToWorld(backend, positionMm) {
  const group = backend?.groups?.supportGroup;
  if (!group || !positionMm || ![positionMm.x, positionMm.y, positionMm.z].every(Number.isFinite)) return null;
  group.updateMatrixWorld?.(true);
  return group.localToWorld(new THREE.Vector3(positionMm.x, positionMm.y, positionMm.z));
}

/** Screen point (px) of a world point, or null when it is behind the camera. */
export function projectToScreen(world, camera, width, height) {
  if (!world || !camera || !(width > 0) || !(height > 0)) return null;
  const point = world.clone().project(camera);
  if (!(point.z >= -1 && point.z <= 1)) return null;
  return { x: (point.x + 1) * 0.5 * width, y: (1 - point.y) * 0.5 * height, depth: point.z };
}

/** CSS transform that puts a label's bottom centre just above its point. */
export function labelTransform(x, y) {
  return `translate(${Math.round(x)}px, ${Math.round(y - LABEL_OFFSET_Y_PX)}px) translate(-50%, -100%)`;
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
