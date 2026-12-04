// Synthetic stiffness reference for route S8811951/B2 (1885S, EMPTY), for the
// accuracy check (next-3-phases plan, phase 2 step 5). The reference is the
// independent continuous beam (route-b2-data.mjs, lift-off released), written
// as a generic reference CSV the way CAESAR II reports it (Y up, a support
// carrying weight shows a negative FY). The LOADCALC side is the three-moment
// method on the same loads and supports.
// Run: node benchmarks/checks/route-b2-reference.mjs [--perturb=2:1.2]
//   prints the CSV; --perturb=<support index>:<factor> scales one support.
import { fileURLToPath } from 'node:url';
import { items, sup, beamLiftoffReleased } from './route-b2-data.mjs';
import { solveContinuousSpan, THREE_MOMENT_LIFTOFF_V1 } from '../../src/core/empirical-continuous-span/index.js';

const g = 9.80665;
export const B2_TAGS = sup.map((_, i) => `B2-S${i + 1}`);

/** Support sites on a straight line along X at the support chainages. */
export function b2Sites() {
  return sup.map((chainageMm, i) => ({ siteId: `site:B2:${i}`, tags: [B2_TAGS[i]], positionMm: { x: chainageMm, y: 0, z: 0 } }));
}

/** The reference CSV. Supports 1-3 by tag, 4-6 by node and position only. */
export function b2ReferenceCsv({ perturb = null } = {}) {
  const lines = ['# vertical: Y', '# sign: down-negative', 'tag,node,case,FX (N),FY (N),FZ (N),X (mm),Y (mm),Z (mm)'];
  beamLiftoffReleased.forEach((reactionN, i) => {
    const factor = perturb && perturb.index === i ? perturb.factor : 1;
    const fy = -reactionN * factor;
    const tag = i < 3 ? B2_TAGS[i] : '';
    // Y-up file: model (x, y, z) = (X, -Z, Y), so X = x, Y = z, Z = -y.
    lines.push(`${tag},${10 * (i + 1)},W,0,${fy === 0 ? 0 : fy},0,${sup[i]},0,0`);
  });
  return `${lines.join('\n')}\n`;
}

/** LOADCALC side: a distribution with the three-moment result, EMPTY case. */
export function b2Distribution() {
  const supports = sup.map((chainageMm, i) => ({ siteId: `site:B2:${i}`, chainageMm }));
  const loads = items.map(([kg, a, b, distributed]) => (distributed && b > a
    ? { startMm: a, endMm: b, forceN: kg * g }
    : { chainageMm: (a + b) / 2, forceN: kg * g }));
  const solved = solveContinuousSpan({ supports, loads, method: THREE_MOMENT_LIFTOFF_V1 });
  const appliedForceN = items.reduce((sum, [kg]) => sum + kg * g, 0);
  return {
    method: 'CONTINUOUS_SPAN_THREE_MOMENT_V1',
    loadCases: [{
      loadCaseId: 'EMPTY',
      status: 'CALCULATED',
      supportResults: supports.map((row) => ({ supportSiteId: row.siteId, status: 'CALCULATED', verticalForceN: solved.reactionsBySiteId[row.siteId] })),
      equilibrium: { appliedForceN },
    }],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv.find((value) => value.startsWith('--perturb='));
  const perturb = arg ? (([index, factor]) => ({ index: Number(index), factor: Number(factor) }))(arg.slice(10).split(':')) : null;
  process.stdout.write(b2ReferenceCsv({ perturb }));
}
