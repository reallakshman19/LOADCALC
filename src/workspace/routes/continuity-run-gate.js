// The Run's own continuity gate: the Run does not start while a pipe
// continuity problem is open (not fixed, not skipped). It runs the same check
// as Check Topology, on the same routes the Run uses, and fails closed when
// the check or the Skip records cannot be read.
import { currentContinuity } from './current-continuity.js';
import { topologyEditFindingReviewStore } from '../topology-edit/topology-edit-finding-review-store.js';

export const CONTINUITY_GATE_CODES = Object.freeze({
  NOT_CLEAR: 'CONTINUITY_NOT_CLEAR',
  NOT_AVAILABLE: 'CONTINUITY_NOT_AVAILABLE',
  FAILED: 'CONTINUITY_CHECK_FAILED',
});

const OPEN_CHECK_TOPOLOGY = 'Check Topology (step 2) is open: fix or skip each one, then press Run again.';

/**
 * @param {{ state: string, model: object|null, error: string|null }} continuity from currentContinuity()
 * @param {Set<string>} skippedFingerprints points the user skipped
 * @returns {{ blocked: boolean, code: string|null, openCount: number, skippedCount: number, open: object[], sentence: string|null }}
 */
export function continuityRunGate(continuity, skippedFingerprints = new Set()) {
  if (!continuity || continuity.state === 'NOT_AVAILABLE') {
    return blocked(CONTINUITY_GATE_CODES.NOT_AVAILABLE, [],
      'Run stopped: the pipe continuity check has not run on this model yet. Open Check Topology (step 2).');
  }
  if (continuity.state !== 'READY' || !continuity.model) {
    return blocked(CONTINUITY_GATE_CODES.FAILED, [],
      `Run stopped: the pipe continuity check could not run (${continuity.error || 'no detail'}). Open Check Topology (step 2).`);
  }
  const problems = continuity.model.findings || [];
  const open = problems.filter((point) => !skippedFingerprints.has(point.fingerprint));
  const skippedCount = problems.length - open.length;
  if (open.length) {
    const n = open.length;
    return {
      ...blocked(CONTINUITY_GATE_CODES.NOT_CLEAR, open,
        `Run stopped: ${n} pipe continuity problem${n === 1 ? ' is' : 's are'} open. ${OPEN_CHECK_TOPOLOGY}`),
      skippedCount,
    };
  }
  return Object.freeze({ blocked: false, code: null, openCount: 0, skippedCount, open: [], sentence: null });
}

/** The gate for the current workspace (the Run path calls this first). */
export function currentContinuityRunGate() {
  const continuity = currentContinuity();
  if (!continuity.model) return continuityRunGate(continuity);
  let skipped;
  try {
    skipped = topologyEditFindingReviewStore.skippedFingerprints(continuity.datasetId);
  } catch (error) {
    return blocked(CONTINUITY_GATE_CODES.FAILED, [],
      `Run stopped: the Skip records could not be read (${error instanceof Error ? error.message : String(error)}).`);
  }
  return continuityRunGate(continuity, skipped);
}

/**
 * For the Run path: null when the Run may go on, else the FAILED event
 * payload. Never throws: a gate that fails refuses the Run.
 */
export function continuityRunRefusal(gate = currentContinuityRunGate) {
  let result;
  try {
    result = gate();
  } catch (error) {
    result = blocked(CONTINUITY_GATE_CODES.FAILED, [],
      `Run stopped: the pipe continuity check failed (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (result?.blocked === false) return null;
  return Object.freeze({
    message: result?.sentence || 'Run stopped: the pipe continuity check did not answer.',
    code: result?.code || CONTINUITY_GATE_CODES.FAILED,
    authority: 'CURRENT_COMMON_INPUT_SYSTEM_RUN',
    continuityOpenCount: result?.openCount ?? null,
  });
}

function blocked(code, open, sentence) {
  return Object.freeze({ blocked: true, code, openCount: open.length, skippedCount: 0, open, sentence });
}
