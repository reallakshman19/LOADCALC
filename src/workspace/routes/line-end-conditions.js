// Line-end conditions (next-3-phases plan, phase 1): the owner says what each
// open line end is held by, where the model cannot tell (a model boundary, a
// nozzle, an open end with nothing attached).
//
// Saved in Project Data topology.lineEndConditions:
//   { "<line end key>": "FIXED" | "FREE" | "CONTINUES" }
//   FIXED     anchored, or a nozzle held by its equipment
//   FREE      nothing holds it along or across the pipe
//   CONTINUES the line goes on outside the model; stiffness not known
// Unset means today's behaviour (the end condition stays unknown).
//
// The key is stable across reloads: branch + side (HEAD/TAIL) + end position
// rounded to 1 mm. A saved key that no longer matches a line end is shown as
// "not found", never dropped silently.
// Pure: no store access.
import { freezeDeep } from '../dataset-utils.js';

export const LINE_END_CONDITIONS_PATH = 'topology.lineEndConditions';
export const LINE_END_CONDITION_VALUES = Object.freeze(['FIXED', 'FREE', 'CONTINUES']);
/** Line-end kinds the owner is asked about (the rest are known from the model). */
export const LINE_END_REVIEW_KINDS = Object.freeze(['BOUNDARY', 'NOZZLE', 'DEAD_END', 'UNKNOWN']);

export const LINE_END_CONDITION_WORDS = Object.freeze({
  FIXED: 'Fixed (anchor or held nozzle)',
  FREE: 'Free',
  CONTINUES: 'Continues (stiffness unknown)',
});

const round = (value) => {
  const n = Math.round(Number(value) || 0);
  return n === 0 ? 0 : n; // no -0
};

/** Stable key for a pipe end: branch | side | x,y,z rounded to 1 mm. */
export function lineEndKey(end) {
  if (!end?.branchId || !end?.side || !end?.positionMm) return null;
  const p = end.positionMm;
  return `${end.branchId}|${end.side}|${round(p.x)},${round(p.y)},${round(p.z)}`;
}

/** Throws a RangeError when the saved value is not a valid conditions map. */
export function validateLineEndConditions(value) {
  if (value === null || value === undefined) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new RangeError('Line-end conditions must be an object of key → FIXED, FREE or CONTINUES.');
  Object.entries(value).forEach(([key, condition]) => {
    if (!key.includes('|')) throw new RangeError(`Line-end key ${key} is not branch|side|x,y,z.`);
    if (!LINE_END_CONDITION_VALUES.includes(condition)) throw new RangeError(`Line end ${key}: ${condition} is not FIXED, FREE or CONTINUES.`);
  });
  return value;
}

/**
 * The continuity line ends (route id → { START, END }) with the owner's
 * condition added where one is saved: { ...lineEnd, condition }.
 * Returns the input unchanged when no condition is saved.
 */
export function applyLineEndConditions(lineEnds, conditions) {
  const saved = validateLineEndConditions(conditions);
  if (!lineEnds || !Object.keys(saved).length) return lineEnds;
  const out = {};
  Object.entries(lineEnds).forEach(([routeId, ends]) => {
    out[routeId] = {};
    ['START', 'END'].forEach((towards) => {
      const end = ends?.[towards] ?? null;
      const condition = end?.key ? saved[end.key] : undefined;
      out[routeId][towards] = condition && LINE_END_REVIEW_KINDS.includes(end.kind)
        ? { ...end, condition, conditionText: LINE_END_CONDITION_WORDS[condition] }
        : end;
    });
  });
  return freezeDeep(out);
}

/**
 * One row per open line end the owner is asked about, plus saved keys that no
 * longer match any line end (status NOT_FOUND).
 */
export function lineEndReviewRows(lineEnds, conditions = {}) {
  const saved = conditions && typeof conditions === 'object' ? conditions : {};
  const byKey = new Map();
  Object.entries(lineEnds || {}).forEach(([routeId, ends]) => {
    ['START', 'END'].forEach((towards) => {
      const end = ends?.[towards];
      if (!end?.key || !LINE_END_REVIEW_KINDS.includes(end.kind)) return;
      const row = byKey.get(end.key);
      if (row) { row.routeIds.push(routeId); return; }
      byKey.set(end.key, {
        key: end.key,
        status: 'FOUND',
        kind: end.kind,
        label: end.label,
        text: end.text,
        branchId: end.branchId,
        side: end.side,
        lineKey: end.lineKey,
        positionMm: end.positionMm,
        entityId: end.entityId,
        // The continuity point at this end (the 3D panel shows the picker there).
        pointId: end.pointId ?? null,
        routeIds: [routeId],
        choice: saved[end.key] || '',
      });
    });
  });
  const rows = [...byKey.values()].sort((a, b) => String(a.lineKey).localeCompare(String(b.lineKey)) || a.key.localeCompare(b.key));
  Object.entries(saved).forEach(([key, condition]) => {
    if (!byKey.has(key)) rows.push({ key, status: 'NOT_FOUND', kind: null, text: 'Saved line end not found in this model (moved or deleted).', choice: condition, routeIds: [] });
  });
  return rows;
}

/**
 * New conditions map after the owner's picks. picks: { key: value | '' };
 * '' removes the saved value. Keys not in rows are kept as they are.
 */
export function applyLineEndPicks(conditions, rows, picks) {
  const next = { ...(conditions || {}) };
  const changes = [];
  rows.filter((row) => Object.hasOwn(picks, row.key)).forEach((row) => {
    const value = String(picks[row.key] || '').toUpperCase();
    if (value && !LINE_END_CONDITION_VALUES.includes(value)) throw new RangeError(`Unknown line-end condition ${value}.`);
    if (value === (row.choice || '')) return;
    if (value) next[row.key] = value; else delete next[row.key];
    changes.push(`${shortKey(row)}: ${row.choice || 'not set'} → ${value || 'not set'}`);
  });
  return { conditions: next, changes };
}

function shortKey(row) {
  const branch = String(row.branchId || row.key.split('|')[0]).split('/').slice(-2).join('/');
  return `${branch} ${row.side || row.key.split('|')[1] || ''}`.trim();
}
