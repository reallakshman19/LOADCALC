// Plain words shared by Check Topology and the 3D Edit "Pipe continuity"
// panel: the Skip reasons a user picks from, and how each problem is fixed.

export const CONTINUITY_SKIP_REASONS = Object.freeze([
  ['OPEN_END_IS_CORRECT', 'Open end is correct (vent, drain, instrument)'],
  ['CONNECTS_TO_EQUIPMENT', 'Connects to equipment or a nozzle not in this model'],
  ['KEEP_AS_SEPARATE_PIECES', 'Keep as separate pieces (no join)'],
  ['KNOWN_SOURCE_DATA_LIMITATION', 'Known model limitation, checked by an engineer'],
  ['ACCEPTED_FOR_CURRENT_CALCULATION', 'Accept for this calculation'],
]);

const SKIP_WORDS = new Map(CONTINUITY_SKIP_REASONS);

export function continuitySkipWords(reason) {
  return SKIP_WORDS.get(reason) || String(reason ?? '');
}

const CLOSE_THE_GAP = 'Fix: close the gap in 3D Edit (TopoFix for 6 mm or less, or Connect endpoints), then Commit. Or Skip to keep the pieces apart: the Run treats both sides as free ends.';

const FIX_WORDS = Object.freeze({
  BROKEN_PIPE: CLOSE_THE_GAP,
  BROKEN_JOINT: CLOSE_THE_GAP,
  GAP: CLOSE_THE_GAP,
  BRANCH_NOT_AT_TEE: 'Fix: put the branch start on its tee in 3D Edit, or correct the model. Or Skip: the Run treats the branch as a separate pipe.',
  DEAD_END: 'Fix: add what is missing at this end in the source model. Or Skip if the open end is correct: the Run treats it as a free end.',
  NO_SUPPORT: 'Fix: add a support or connect this piece. Or Skip: the Run does not carry its weight.',
  CHECK: 'Look at it in 3D. Fix it in the source model, or Skip to keep the pieces apart.',
});

export function continuityFixWords(type) {
  return FIX_WORDS[type] || FIX_WORDS.CHECK;
}

/** What the Run does with pipe continuity (Check Topology and the 3D panel). */
export function continuityRunWords(runJoins) {
  return runJoins
    ? 'The Run joins the pipe at each joint and carries each branch-off onto its header at the tee or olet. Model boundaries and skipped points are free pipe ends.'
    : 'Today the Run does not join pipe across branches: it treats joints and branch-offs as free pipe ends.';
}

/**
 * One line for the Results page: the continuity this Run used.
 * @param {object|null} record the Run's continuity record (support execution)
 * @param {object|null} topologyCheck current check (boundaries, skipped points)
 */
export function continuityUsedLine(record, topologyCheck) {
  if (!record) return 'Continuity: this Run did not join pipe across branches (every branch end was a free pipe end).';
  const boundaries = topologyCheck?.continuity?.counts?.MODEL_BOUNDARY ?? 0;
  const skipped = (topologyCheck?.findings || []).filter((finding) => (
    finding.reviewCategory === 'CONTINUITY' && finding.reviewDisposition === 'SKIPPED'
  )).length;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return `Continuity used by this Run: ${plural(record.jointCount, 'joint', 'joints')} joined, `
    + `${plural(record.branchOffCount, 'branch-off', 'branch-offs')} carried to the header `
    + `(${record.sourceRouteCount} pipe pieces solved as ${record.runRouteCount}); `
    + `${plural(boundaries, 'model boundary', 'model boundaries')} and ${plural(skipped, 'skipped point', 'skipped points')} are free pipe ends.`;
}

export function continuitySkipOptions() {
  return `<option value="">Pick a reason first (required)…</option>${CONTINUITY_SKIP_REASONS
    .map(([value, words]) => `<option value="${value}">${escapeWords(words)}</option>`).join('')}`;
}

function escapeWords(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  })[character]);
}
