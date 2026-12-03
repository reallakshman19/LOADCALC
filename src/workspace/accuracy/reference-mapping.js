// Accuracy check (next-3-phases plan, phase 2 step 2): which support each
// reference node is, and which reference case each LOADCALC load case is.
//
// Support mapping, per reference point (tag, or node with no tag):
//   SAVED     the owner's saved choice (accuracy-settings-store.js)
//   IGNORED   saved as "not a support in this model"
//   TAG       the reference tag is a tag of exactly one support
//   AMBIGUOUS the tag is on more than one support: the owner picks
//   PROPOSED  no tag match; the nearest support is within the tolerance.
//             Shown for review; not compared until the owner approves it.
//   UNMAPPED  nothing found
//   SAVED_SITE_MISSING  the saved support is not in this model any more
// Only SAVED and TAG rows are compared. Nothing is dropped silently.
// Pure: no store access.

export const IGNORE_REFERENCE_POINT = 'IGNORE';
export const LOADCALC_CASES = Object.freeze(['EMPTY', 'OPE', 'HYD']);
export const CASE_NOT_COMPARED = 'NONE';
export const MAPPED_STATUSES = Object.freeze(['SAVED', 'TAG']);

const norm = (text) => String(text ?? '').trim().toUpperCase();
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export const siteTag = (site) => (site?.tags || []).find((tag) => tag.startsWith('PS-')) || site?.tags?.[0] || site?.siteId || '';

/**
 * One row per reference point.
 * @param {object} input
 * @param {object} input.reference parseReferenceCsv result
 * @param {object[]} input.sites support sites ({ siteId, tags, positionMm })
 * @param {object} [input.savedMapping] { ref: siteId | 'IGNORE' }
 * @param {number} [input.toleranceMm] position match tolerance
 */
export function referenceMappingRows({ reference, sites = [], savedMapping = {}, toleranceMm = 1 }) {
  const saved = savedMapping && typeof savedMapping === 'object' ? savedMapping : {};
  const byId = new Map(sites.map((site) => [site.siteId, site]));
  const byTag = new Map();
  sites.forEach((site) => (site.tags || []).forEach((tag) => {
    const key = norm(tag);
    if (!byTag.has(key)) byTag.set(key, []);
    if (!byTag.get(key).includes(site)) byTag.get(key).push(site);
  }));
  return (reference?.points || []).map((point) => {
    const base = { ref: point.ref, tag: point.tag, node: point.node, positionMm: point.positionMm, siteId: null, siteTag: null, distanceMm: null, candidates: [] };
    const choice = saved[point.ref];
    if (choice === IGNORE_REFERENCE_POINT) return { ...base, status: 'IGNORED', savedChoice: choice };
    if (choice) {
      const site = byId.get(choice);
      return site
        ? { ...base, status: 'SAVED', siteId: site.siteId, siteTag: siteTag(site), savedChoice: choice }
        : { ...base, status: 'SAVED_SITE_MISSING', savedChoice: choice };
    }
    const tagged = point.tag ? byTag.get(norm(point.tag)) || [] : [];
    if (tagged.length === 1) return { ...base, status: 'TAG', siteId: tagged[0].siteId, siteTag: siteTag(tagged[0]), savedChoice: null };
    if (tagged.length > 1) return { ...base, status: 'AMBIGUOUS', candidates: tagged.map((site) => site.siteId), savedChoice: null };
    if (point.positionMm) {
      const nearest = sites
        .filter((site) => site.positionMm)
        .map((site) => ({ site, d: distance(point.positionMm, site.positionMm) }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearest && nearest.d <= toleranceMm) {
        return { ...base, status: 'PROPOSED', siteId: nearest.site.siteId, siteTag: siteTag(nearest.site), distanceMm: nearest.d, savedChoice: null };
      }
      return { ...base, status: 'UNMAPPED', distanceMm: nearest ? nearest.d : null, savedChoice: null };
    }
    return { ...base, status: 'UNMAPPED', savedChoice: null };
  });
}

/**
 * New saved mapping after the owner's picks: { ref: siteId | 'IGNORE' | '' }.
 * '' removes the saved choice. A pick equal to an automatic tag match is not
 * saved (the tag already says it). Approving a proposal saves it.
 */
export function applyReferenceMappingPicks(savedMapping, rows, picks, sites = []) {
  const next = { ...(savedMapping || {}) };
  const changes = [];
  const known = new Set(sites.map((site) => site.siteId));
  const tagOfId = new Map(sites.map((site) => [site.siteId, siteTag(site)]));
  const words = (value) => (value === IGNORE_REFERENCE_POINT ? 'not a support' : value ? tagOfId.get(value) || value : 'not set');
  rows.filter((row) => Object.hasOwn(picks || {}, row.ref)).forEach((row) => {
    const value = String(picks[row.ref] ?? '').trim();
    if (value && value !== IGNORE_REFERENCE_POINT && !known.has(value)) throw new RangeError(`${row.ref}: support ${value} is not in this model.`);
    const before = row.savedChoice || '';
    const target = value === row.siteId && row.status === 'TAG' ? '' : value;
    if (target === before) return;
    if (target) next[row.ref] = target; else delete next[row.ref];
    changes.push(`${row.ref}: ${words(before || (row.status === 'TAG' ? row.siteId : ''))} → ${words(target || (row.status === 'TAG' ? row.siteId : ''))}`);
  });
  return { mapping: next, changes };
}

/**
 * Reference case for each LOADCALC case. Saved choice first, else a reference
 * case of the same name (EMPTY, OPE, HYD; case ignored), else none.
 */
export function loadCaseMappingRows(referenceCases = [], savedCaseMapping = {}) {
  const saved = savedCaseMapping && typeof savedCaseMapping === 'object' ? savedCaseMapping : {};
  return LOADCALC_CASES.map((loadCaseId) => {
    const choice = saved[loadCaseId];
    if (choice === CASE_NOT_COMPARED) return { loadCaseId, referenceCase: null, basis: 'OFF', savedChoice: choice };
    if (choice && referenceCases.includes(choice)) return { loadCaseId, referenceCase: choice, basis: 'SAVED' };
    if (choice) return { loadCaseId, referenceCase: null, basis: 'SAVED_CASE_MISSING', savedChoice: choice };
    const same = referenceCases.find((name) => norm(name) === loadCaseId);
    return same ? { loadCaseId, referenceCase: same, basis: 'SAME_NAME' } : { loadCaseId, referenceCase: null, basis: 'NONE' };
  });
}

/**
 * New saved case mapping after picks: { EMPTY: name | 'NONE' | '', ... }.
 * '' goes back to automatic (same name), 'NONE' means not compared.
 */
export function applyLoadCaseMappingPicks(savedCaseMapping, rows, picks, referenceCases = []) {
  const next = { ...(savedCaseMapping || {}) };
  const changes = [];
  const words = (value) => (value === CASE_NOT_COMPARED || !value ? 'not compared' : value);
  rows.filter((row) => Object.hasOwn(picks || {}, row.loadCaseId)).forEach((row) => {
    let value = String(picks[row.loadCaseId] ?? '').trim();
    if (value && value !== CASE_NOT_COMPARED && !referenceCases.includes(value)) throw new RangeError(`${row.loadCaseId}: reference case ${value} is not in the file.`);
    const auto = referenceCases.find((name) => norm(name) === row.loadCaseId) || '';
    if (value === auto) value = ''; // the same name already maps it
    const before = next[row.loadCaseId] || '';
    if (value === before) return;
    const shownBefore = before || auto;
    if (value) next[row.loadCaseId] = value; else delete next[row.loadCaseId];
    const shownAfter = value || auto;
    if (words(shownBefore) !== words(shownAfter)) changes.push(`${row.loadCaseId}: ${words(shownBefore)} → ${words(shownAfter)}`);
  });
  return { mapping: next, changes };
}
