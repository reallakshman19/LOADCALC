// Support load schedule (next-3-phases plan, phase 3 step 1): one row per
// support site, built from the same Run results as the Results page, for the
// support designer. Exports (CSV, XLSX, printable page) come after the owner
// has reviewed the column list (plan step 5).
//
// Rules (plan step 3):
// - A design load column holds ACCURATE values only. SCREENING bounds and
//   ESTIMATE movements have their own columns, labelled in the title.
// - Skipped continuity points (with the reason) and SAMPLE ASSUMPTIONS are
//   always on the schedule.
// - Export is blocked when the Run is out of date or continuity is not clear.
// Values are N and mm with no rounding; rounding is for display only.
// Pure: no store access.
import { isPublishableCaseStatus, runResultState } from '../engineering-loads/support-load-summary.js';

export const SUPPORT_LOAD_SCHEDULE_SCHEMA = 'support-load-schedule/v1';
const LOAD_CASES = Object.freeze(['EMPTY', 'OPE', 'HYD']);
/** Placeholder share below this is numerical noise, not a contribution. */
const PLACEHOLDER_NOISE_N = 1;

const col = (key, title, unit, label, group) => Object.freeze({ key, title, unit, label, group });

/** Draft column list for the owner's review (plan step 5). */
export const SCHEDULE_COLUMNS = Object.freeze([
  col('no', 'No', null, null, 'Support'),
  col('tag', 'Support tag', null, null, 'Support'),
  col('type', 'Type', null, null, 'Support'),
  col('line', 'Line', null, null, 'Support'),
  col('branch', 'Branch', null, null, 'Support'),
  col('eMm', 'E', 'mm', null, 'Support'),
  col('nMm', 'N', 'mm', null, 'Support'),
  col('uMm', 'U', 'mm', null, 'Support'),
  col('emptyN', 'EMPTY vertical', 'N', 'ACCURATE', 'Design loads'),
  col('opeN', 'OPE vertical', 'N', 'ACCURATE', 'Design loads'),
  col('hydN', 'HYD vertical', 'N', 'ACCURATE', 'Design loads'),
  col('frictionN', 'Friction, design (μ·OPE)', 'N', 'ACCURATE', 'Design loads'),
  col('frictionActs', 'Friction acts', null, null, 'Design loads'),
  col('frictionMovementN', 'Friction from pipe movement', 'N', 'ACCURATE', 'Design loads'),
  col('lineStopDesignN', 'Line stop axial, design', 'N', 'ACCURATE', 'Design loads'),
  col('lineStopNetN', 'Line stop axial, net', 'N', 'ACCURATE', 'Design loads'),
  col('movementMm', 'Pipe movement along the pipe', 'mm', 'ESTIMATE', 'Estimates and bounds'),
  col('lineStopPushLowerN', 'Line stop with thermal push, lower', 'N', 'SCREENING', 'Estimates and bounds'),
  col('lineStopPushUpperN', 'Line stop with thermal push, upper', 'N', 'SCREENING', 'Estimates and bounds'),
  col('guideLowerN', 'Guide lateral, lower', 'N', 'SCREENING', 'Estimates and bounds'),
  col('guideUpperN', 'Guide lateral, upper', 'N', 'SCREENING', 'Estimates and bounds'),
  col('findings', 'Findings', null, null, 'Notes'),
  col('sampleAssumptions', 'SAMPLE ASSUMPTION inputs', null, null, 'Notes'),
]);

/** Column title with unit and label, as a header cell: "OPE vertical (N)". */
export function columnHeading(column) {
  const unit = column.unit ? ` (${column.unit})` : '';
  const label = column.label && column.label !== 'ACCURATE' ? ` [${column.label}]` : '';
  return `${column.title}${unit}${label}`;
}

/**
 * @param {object} input
 * @param {object} input.distribution the Run's vertical distribution
 * @param {object} input.horizontal buildHorizontalLoadResults output
 * @param {object} input.restraintTable buildSupportRestraintTable output
 * @param {object} [input.runtime] the Run's runtime record (hashes, method)
 * @param {object} [input.topologyCheck] the topology check snapshot (skips, open continuity)
 * @param {string[]} [input.sampleAssumptions] sampleAssumptionItems output
 * @param {{ placeholderEntityIds?: string[], fallbackDensityLines?: string[], modelSourceLines?: string[] }} [input.assumptionSources]
 * @param {string} [input.createdAt] ISO date-time
 */
export function buildSupportLoadSchedule({
  distribution = null,
  horizontal = null,
  restraintTable = null,
  runtime = null,
  topologyCheck = null,
  sampleAssumptions = [],
  assumptionSources = {},
  createdAt = new Date().toISOString(),
} = {}) {
  const runState = runResultState(distribution);
  const skips = continuitySkips(topologyCheck);
  const openContinuity = (topologyCheck?.blockingFindings || []).filter((finding) => finding.reviewCategory === 'CONTINUITY');
  const blockReasons = [];
  if (runState === 'NOT_RUN') blockReasons.push('There is no Run.');
  else if (runState !== 'CURRENT') blockReasons.push('The Run is out of date: run again first.');
  if (!topologyCheck) blockReasons.push('The topology check has not been run.');
  else if (openContinuity.length) blockReasons.push(`${openContinuity.length} pipe continuity point${openContinuity.length === 1 ? ' is' : 's are'} not fixed or skipped.`);

  const byCase = new Map((distribution?.loadCases || []).map((loadCase) => [loadCase.loadCaseId, loadCase]));
  const verticalOf = (loadCaseId, siteId) => {
    const loadCase = byCase.get(loadCaseId);
    const row = loadCase?.supportResults?.find((result) => result.supportSiteId === siteId);
    return loadCase && row && isPublishableCaseStatus(loadCase.status) && isPublishableCaseStatus(row.status) && Number.isFinite(row.verticalForceN)
      ? row.verticalForceN : null;
  };
  const liftOff = new Map();
  byCase.forEach((loadCase, loadCaseId) => (loadCase.exceptionLedger || [])
    .filter((row) => row.code === 'SUPPORT_LIFTOFF_RELEASED')
    .forEach((row) => liftOff.set(row.supportSiteId, [...(liftOff.get(row.supportSiteId) || []), loadCaseId])));
  const placeholderN = placeholderShareBySite(byCase.get('OPE'), assumptionSources.placeholderEntityIds || []);
  const fallbackLines = new Set(assumptionSources.fallbackDensityLines || []);
  const modelLines = new Set(assumptionSources.modelSourceLines || []);

  const bySite = (rows) => new Map((rows || []).map((row) => [row.siteId, row]));
  const friction = horizontal?.status === 'CALCULATED' ? bySite(horizontal.rows) : new Map();
  const movement = bySite(horizontal?.movementFriction?.rows);
  const stops = bySite(horizontal?.lineStops?.rows);
  const thermal = bySite(horizontal?.lineStopThermal?.rows);
  const guides = bySite(horizontal?.guides?.rows);

  const sites = [...(restraintTable?.rows || [])]
    .filter((row) => row.status !== 'NOT_A_SUPPORT')
    .sort((a, b) => lineOf(a).localeCompare(lineOf(b))
      || branchOf(a).localeCompare(branchOf(b), 'en', { numeric: true })
      || tagOf(a).localeCompare(tagOf(b), 'en', { numeric: true }));

  const rows = sites.map((site, index) => {
    const f = friction.get(site.siteId);
    const m = movement.get(site.siteId);
    const stop = stops.get(site.siteId);
    const push = thermal.get(site.siteId);
    const guide = guides.get(site.siteId);
    const finite = (value) => (Number.isFinite(value) ? value : null);
    const findings = [];
    if (liftOff.has(site.siteId)) findings.push(`Lifts off in ${liftOff.get(site.siteId).join(', ')} (load 0, released).`);
    if (guide?.flag?.code === 'GUIDE_TOO_CLOSE_TO_ELBOW') findings.push(`Guide too close to the elbow: upper bound above its capacity ${kN(guide.flag.capacityN)} kN${Number.isFinite(guide.flag.minimumDistanceMm) ? `; at least ${Math.round(guide.flag.minimumDistanceMm)} mm from the elbow keeps it within` : ''} (SCREENING).`);
    if (guide && guide.status !== 'CALCULATED') findings.push(`Guide bound not found: ${words(guide.status)}.`);
    (push?.findings || []).forEach((finding) => findings.push(thermalFindingText(finding)));
    if (push && Number.isFinite(push.lowerN) && !Number.isFinite(push.upperN)) findings.push('Line stop thermal push: no upper bound (the far end is not known); see the findings.');
    if (stop && !Number.isFinite(stop.designAxialN)) findings.push(`Line stop: ${words(stop.status)}.`);
    const assumptions = [];
    if ((placeholderN.get(site.siteId) || 0) > PLACEHOLDER_NOISE_N) assumptions.push(`placeholder fitting weights give ${Math.round(placeholderN.get(site.siteId))} N of OPE`);
    const fallbackOn = (site.lineKeys || []).filter((line) => fallbackLines.has(line));
    if (fallbackOn.length) assumptions.push(`fallback fluid density on line ${fallbackOn.join(', ')} (OPE)`);
    const modelOn = (site.lineKeys || []).filter((line) => modelLines.has(line));
    if (modelOn.length) assumptions.push(`Line List row from the model source for line ${modelOn.join(', ')}`);
    const p = site.positionMm || {};
    return {
      siteId: site.siteId,
      no: index + 1,
      tag: tagOf(site),
      type: site.code || '',
      line: lineOf(site),
      branch: branchOf(site),
      eMm: finite(p.x),
      nMm: finite(p.y),
      uMm: finite(p.z),
      emptyN: verticalOf('EMPTY', site.siteId),
      opeN: verticalOf('OPE', site.siteId),
      hydN: verticalOf('HYD', site.siteId),
      frictionN: f && f.directions?.length ? finite(f.designFrictionN) : null,
      frictionActs: f ? (f.directions?.length ? f.directions.map((d) => (d === 'AXIAL' ? 'along' : 'across')).join(' or ') : 'held (no sliding)') : '',
      frictionMovementN: m && m.status === 'CALCULATED' ? finite(m.movementBasedFrictionN) : null,
      lineStopDesignN: stop ? finite(stop.designAxialN) : null,
      lineStopNetN: stop ? finite(stop.netAxialN) : null,
      movementMm: m && m.status === 'CALCULATED' ? finite(m.movementMm) : null,
      lineStopPushLowerN: push ? finite(push.lowerN) : null,
      lineStopPushUpperN: push ? finite(push.upperN) : null,
      guideLowerN: guide ? finite(guide.lowerN) : null,
      guideUpperN: guide ? finite(guide.upperN) : null,
      findings: findings.join(' '),
      sampleAssumptions: assumptions.join('; '),
    };
  });

  const sum = (key) => rows.reduce((total, row) => total + (row[key] || 0), 0);
  const totals = { emptyN: sum('emptyN'), opeN: sum('opeN'), hydN: sum('hydN'), frictionN: sum('frictionN') };
  const runTotals = {
    emptyN: byCase.get('EMPTY')?.equilibrium?.appliedForceN ?? null,
    opeN: byCase.get('OPE')?.equilibrium?.appliedForceN ?? null,
    hydN: byCase.get('HYD')?.equilibrium?.appliedForceN ?? null,
    frictionN: horizontal?.summary?.totalDesignFrictionN ?? null,
  };
  return {
    schema: SUPPORT_LOAD_SCHEDULE_SCHEMA,
    header: {
      createdAt,
      runState,
      runStateText: { CURRENT: 'Current', STALE: 'Out of date', NOT_RUN: 'Not run' }[runState],
      method: distribution?.method ?? runtime?.selectedMethod ?? null,
      runId: runtime?.semanticHash ?? null,
      sealedInputHash: runtime?.commonInputSealSemanticHash ?? null,
      modelHash: distribution?.hashes?.dataset ?? null,
      projectDataHash: distribution?.hashes?.projectDataProfile ?? null,
      continuity: continuityLine(topologyCheck?.continuity?.summaryText ?? null, skips.length, openContinuity.length),
      thermalCase: horizontal?.loadCaseId ?? null,
    },
    exportBlocked: { blocked: blockReasons.length > 0, reasons: blockReasons },
    columns: SCHEDULE_COLUMNS,
    rows,
    totals,
    runTotals,
    continuitySkips: skips,
    // Model items the restraint table says are not supports (listed, not dropped).
    notSupports: (restraintTable?.rows || []).filter((row) => row.status === 'NOT_A_SUPPORT').map((row) => ({ siteId: row.siteId, tag: tagOf(row) })),
    sampleAssumptions: [...sampleAssumptions],
    notes: [
      'Vertical loads: pipe weight with contents per load case, three-moment continuous span with lift-off (ACCURATE when the method is CONTINUOUS_SPAN_THREE_MOMENT_V1).',
      'Friction: μ × the OPE vertical load; it acts along and/or across the pipe as the support type allows.',
      'SCREENING columns are bounds from hand formulas (guided cantilever, line stop thermal push), not design loads.',
      'ESTIMATE: pipe movement in mm uses one expansion coefficient unless an approved expansion table is loaded.',
      'Loads are exported in kN (CSV and XLSX unrounded; the printable page to 0.1 kN); positions and movement in mm.',
    ],
  };
}

/** Skipped continuity points with the owner's reason (always on the schedule). */
export function continuitySkips(topologyCheck) {
  return (topologyCheck?.skippedFindings || [])
    .filter((finding) => finding.reviewCategory === 'CONTINUITY' || String(finding.kind || '').startsWith('CONTINUITY'))
    .map((finding) => ({
      kind: finding.kind,
      text: finding.message || finding.summary || finding.title || words(finding.kind),
      reason: finding.skipReason || '',
      skippedAt: finding.skippedAt || null,
      entityId: finding.entityId || finding.primaryEntityId || null,
    }));
}

// The topology summary ends with "N to fix or skip" while points are open; on
// the schedule the skipped ones are listed, so say that instead.
function continuityLine(summary, skippedCount, openCount) {
  if (!summary) return null;
  const base = summary.replace(/;\s*\d+ to fix or skip\.?\s*$/u, '').replace(/\.$/u, '');
  const tail = [openCount ? `${openCount} open` : null, skippedCount ? `${skippedCount} skipped (listed on the schedule)` : null].filter(Boolean).join(', ');
  return `${base}${tail ? `; ${tail}` : ''}.`;
}

function placeholderShareBySite(loadCase, entityIds) {
  const out = new Map();
  if (!loadCase || !entityIds.length) return out;
  const wanted = new Set(entityIds);
  (loadCase.contributionLedger || []).filter((row) => wanted.has(row.entityId)).forEach((row) => {
    (row.allocations || []).forEach((allocation) => {
      out.set(allocation.siteId, (out.get(allocation.siteId) || 0) + Math.abs(allocation.verticalForceN || 0));
    });
  });
  return out;
}

function thermalFindingText(finding) {
  if (finding.code === 'SHORT_LEG_TO_LINE_END') {
    return `If the line end is fixed: about ${kN(finding.forceIfLineEndFixedN)} kN${finding.cappedAtFullyRestrained ? ' (= fully blocked growth)' : ''} (SCREENING).`;
  }
  if (finding.code === 'GROWTH_BLOCKED_TO_FIXED_LINE_END') return `Growth blocked between this stop and a fixed line end: about ${kN(finding.fullyRestrainedForceN)} kN (SCREENING).`;
  if (Number.isFinite(finding.fullyRestrainedForceN)) return `Growth blocked between stops: about ${kN(finding.fullyRestrainedForceN)} kN (SCREENING).`;
  return `${words(finding.code)}.`;
}

const kN = (newtons) => (Number.isFinite(newtons) ? (newtons / 1000).toFixed(1) : '—');
const words = (code) => String(code ?? '').toLowerCase().replace(/_/gu, ' ');
export const tagOf = (row) => (row.tags || []).find((tag) => tag.startsWith('PS-')) || (row.tags || [])[0] || row.siteId;
const lineOf = (row) => (row.lineKeys || []).join(', ');
const branchOf = (row) => (row.branchIds || []).map((id) => String(id).replace(/^.*\//u, '')).join(', ');
