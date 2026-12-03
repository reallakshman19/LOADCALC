// Accuracy check (next-3-phases plan, phase 2 step 3): LOADCALC vertical
// support loads against a stiffness-based reference, per support and case.
//
// Rule per support: allowed difference = target % × max(|reference|, floor).
//   - At or above the small-load floor this is the plain % check
//     (basis PERCENT).
//   - Below the floor the check is in N: target % of the floor
//     (basis SMALL_LOAD; 10 % of 500 N = 50 N), because a percentage of a
//     near-zero load means nothing.
//   The two meet at the floor, so the rule has no jump.
// Several reference points mapped to one support are added together.
// The headline counts ACCURATE vertical results only: the three-moment method
// (CONTINUOUS_SPAN_THREE_MOMENT_V1). Other methods (V2 tributary, V3 CoG) are
// shown for information, labelled SCREENING, and not counted.
// Horizontal loads (friction, line stops, guides) are not compared here: the
// reference's restraint model (friction, gaps) has to match first.
// Pure: no store access.
import { MAPPED_STATUSES, siteTag } from './reference-mapping.js';

export const ACCURACY_COMPARISON_SCHEMA = 'accuracy-comparison/v1';
export const ACCURATE_VERTICAL_METHODS = Object.freeze(['CONTINUOUS_SPAN_THREE_MOMENT_V1']);
export const DEFAULT_TOLERANCE_PCT = 10;
export const DEFAULT_SMALL_LOAD_FLOOR_N = 500;
const WORST_COUNT = 5;

const publishable = (status) => status === 'CALCULATED' || status === 'CALCULATED_WITH_EXCEPTIONS';

/**
 * @param {object} input
 * @param {object} input.distribution the Run's vertical distribution (loadCases[].supportResults)
 * @param {object[]} input.sites support sites ({ siteId, tags })
 * @param {object} input.reference parseReferenceCsv result
 * @param {object[]} input.mappingRows referenceMappingRows result
 * @param {object[]} input.caseRows loadCaseMappingRows result
 * @param {number} [input.tolerancePct]
 * @param {number} [input.smallLoadFloorN]
 */
export function compareWithReference({
  distribution,
  sites = [],
  reference,
  mappingRows = [],
  caseRows = [],
  tolerancePct = DEFAULT_TOLERANCE_PCT,
  smallLoadFloorN = DEFAULT_SMALL_LOAD_FLOOR_N,
}) {
  if (!(tolerancePct > 0)) throw new RangeError('The accuracy target must be a positive %.');
  if (!(smallLoadFloorN >= 0)) throw new RangeError('The small-load floor must be zero or more.');
  const method = distribution?.method ?? null;
  const label = ACCURATE_VERTICAL_METHODS.includes(method) ? 'ACCURATE' : 'SCREENING';
  const siteById = new Map(sites.map((site) => [site.siteId, site]));
  const mapped = mappingRows.filter((row) => MAPPED_STATUSES.includes(row.status) && row.siteId);
  const refsBySite = new Map();
  mapped.forEach((row) => {
    if (!refsBySite.has(row.siteId)) refsBySite.set(row.siteId, []);
    refsBySite.get(row.siteId).push(row.ref);
  });

  const cases = caseRows.map((caseRow) => {
    const loadCase = (distribution?.loadCases || []).find((row) => row.loadCaseId === caseRow.loadCaseId) || null;
    if (!caseRow.referenceCase) {
      return { loadCaseId: caseRow.loadCaseId, referenceCase: null, status: 'NOT_COMPARED', reason: caseRow.basis === 'OFF' ? 'Set to not compared.' : 'No reference case chosen.', rows: [], summary: null, headline: `${caseRow.loadCaseId}: not compared` };
    }
    if (!loadCase) {
      return { loadCaseId: caseRow.loadCaseId, referenceCase: caseRow.referenceCase, status: 'NO_LOADCALC_CASE', reason: 'The Run has no such case.', rows: [], summary: null, headline: `${caseRow.loadCaseId}: not in the Run` };
    }
    const referenceRows = (reference?.rows || []).filter((row) => row.case === caseRow.referenceCase);
    const refByPoint = new Map(referenceRows.map((row) => [row.ref, row]));
    const resultBySite = new Map((loadCase.supportResults || []).map((row) => [row.supportSiteId, row]));
    const rows = [...refsBySite.entries()].map(([siteId, refs]) => {
      const site = siteById.get(siteId);
      const present = refs.filter((ref) => refByPoint.has(ref));
      const referenceN = present.length ? present.reduce((sum, ref) => sum + refByPoint.get(ref).verticalDownN, 0) : null;
      const result = resultBySite.get(siteId);
      const loadcalcN = result && publishable(result.status) && publishable(loadCase.status) && Number.isFinite(result.verticalForceN) ? result.verticalForceN : null;
      const row = { siteId, tag: siteTag(site) || siteId, refs, loadcalcN, referenceN, diffN: null, diffPct: null, allowedN: null, basis: null, ratio: null, status: null };
      if (referenceN === null) return { ...row, status: 'NO_REFERENCE_VALUE' };
      if (loadcalcN === null) return { ...row, status: 'NO_LOADCALC_VALUE' };
      const diffN = loadcalcN - referenceN;
      const small = Math.abs(referenceN) < smallLoadFloorN;
      const allowedN = (tolerancePct / 100) * Math.max(Math.abs(referenceN), smallLoadFloorN);
      const ratio = allowedN > 0 ? Math.abs(diffN) / allowedN : (diffN === 0 ? 0 : Infinity);
      return {
        ...row,
        diffN,
        diffPct: small || referenceN === 0 ? null : (diffN / Math.abs(referenceN)) * 100,
        allowedN,
        basis: small ? 'SMALL_LOAD' : 'PERCENT',
        ratio,
        status: ratio <= 1 + 1e-12 ? 'WITHIN' : 'OUTSIDE',
      };
    }).sort((a, b) => a.tag.localeCompare(b.tag, 'en', { numeric: true }));

    const compared = rows.filter((row) => row.status === 'WITHIN' || row.status === 'OUTSIDE');
    const within = compared.filter((row) => row.status === 'WITHIN').length;
    const worst = [...compared].sort((a, b) => b.ratio - a.ratio).slice(0, WORST_COUNT).map((row) => row.siteId);
    const sum = (list, key) => list.reduce((total, row) => total + (row[key] || 0), 0);
    const referenceSumN = referenceRows.reduce((total, row) => total + row.verticalDownN, 0);
    const loadcalcAppliedN = Number.isFinite(loadCase.equilibrium?.appliedForceN) ? loadCase.equilibrium.appliedForceN : null;
    const summary = {
      compared: compared.length,
      within,
      outside: compared.length - within,
      sharePct: compared.length ? (within / compared.length) * 100 : null,
      worst,
      loadcalcMappedSumN: sum(compared, 'loadcalcN'),
      referenceMappedSumN: sum(compared, 'referenceN'),
      loadcalcAppliedN,
      referenceSumN,
      // Same weight in both? Σ reference (all its supports) vs LOADCALC applied weight.
      weightDiffPct: loadcalcAppliedN && referenceSumN ? ((loadcalcAppliedN - referenceSumN) / Math.abs(referenceSumN)) * 100 : null,
      counted: label === 'ACCURATE',
    };
    const headline = `${caseRow.loadCaseId}: ${within} of ${compared.length} supports within ${formatPct(tolerancePct)} %${label === 'ACCURATE' ? '' : ' (SCREENING method, for information, not counted)'}`;
    return { loadCaseId: caseRow.loadCaseId, referenceCase: caseRow.referenceCase, status: 'COMPARED', rows, summary, headline };
  });

  const mappedSiteIds = new Set(refsBySite.keys());
  const resultSiteIds = new Set((distribution?.loadCases || []).flatMap((loadCase) => (loadCase.supportResults || []).map((row) => row.supportSiteId)));
  return {
    schema: ACCURACY_COMPARISON_SCHEMA,
    method,
    label,
    tolerancePct,
    smallLoadFloorN,
    cases,
    // Listed, never dropped.
    unreadRows: reference?.errors || [],
    referencePointsNotCompared: mappingRows.filter((row) => !MAPPED_STATUSES.includes(row.status)),
    sitesWithoutReference: [...resultSiteIds].filter((siteId) => !mappedSiteIds.has(siteId))
      .map((siteId) => ({ siteId, tag: siteTag(siteById.get(siteId)) || siteId }))
      .sort((a, b) => a.tag.localeCompare(b.tag, 'en', { numeric: true })),
    notComparable: ['Horizontal loads (friction, line stops, guides): not compared. The reference must use the same restraint model (friction, gaps) first.'],
  };
}

function formatPct(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
