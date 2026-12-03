import { freezeDeep } from '../dataset-utils.js';
import { createThermalBendingContext } from './thermal-bending-context.js';

// Guide and line stop work, step 3, second half (docs/guide-line-stop-load-plan.md,
// steps 3-5): which way each sliding support's pipe moves along its straight
// run when the line heats up, how far, and the friction that movement gives.
// Empirical, per straight run (route-legs.js axial runs); no stiffness solve.
//
// Fixed point of a run:
//   - one axial stop (line stop or anchor): the stop; the run grows away from it.
//   - two or more stops: each part outside the outer stops grows away from its
//     nearest stop; between two stops the growth is blocked (no sliding there;
//     the two-stop design finding of the line stop table covers the force).
//   - no stop: the NEUTRAL POINT, where the friction on the two sides balances
//     (sum mu*N before = sum mu*N after). With supports as points it is the
//     friction-weighted median: the support there carries only the balancing
//     part of its mu*N, so the run is in equilibrium (sum of friction = 0).
// Movement along the run: u = alpha * dT * (x - x_fixed), + along the run's
// axis (route chainage direction). Friction opposes the movement:
//   movement-based friction = mu * N_OPE where the pipe slides (u != 0),
//   0 at the fixed point, the balancing part at a neutral support.
// The design friction (mu * N_OPE, ACCURATE) is not changed: this is the
// value with its direction. Which way each support slides and the force on
// the stops follow from where the fixed point is, not from alpha, so the
// movement-based friction is labelled ACCURATE like design friction; the
// movement in mm uses alpha and dT and is an ESTIMATE until the expansion
// table is filled. Each run end is assumed free to slide along the run (an
// elbow, or a line end); a run end at a nozzle, model boundary, tee or open
// end is named, because a held end would move the fixed point there.
// A run end the owner set as FIXED (topology.lineEndConditions, Check
// Topology) is a fixed point like a stop; with a stop as well, the growth
// between them is blocked (design finding GROWTH_BLOCKED_TO_FIXED_LINE_END).
// Across-pipe (lateral) movement comes from the legs past the elbows bending
// the run (SCREENING work): its friction is not given here.

export const SUPPORT_MOVEMENT_FRICTION_SCHEMA = 'support-movement-friction/v1';

/**
 * @param {object} input
 * @param {object} input.restraintTable from buildSupportRestraintTable
 * @param {object} input.routeLegs from buildRouteLegs (with axialRuns)
 * @param {object} input.frictionLoads from buildSupportFrictionLoads
 * @param {object} input.profile Project Data profile (thermal view)
 * @param {Record<string, number>} [input.expansionByLine] approved table alpha per line
 * @param {object} [input.lineEnds] continuity line ends by route id
 */
export function buildSupportMovementFriction({
  restraintTable, routeLegs, frictionLoads, profile, expansionByLine = null, lineEnds = null,
} = {}) {
  const base = {
    schema: SUPPORT_MOVEMENT_FRICTION_SCHEMA,
    label: 'ACCURATE',
    movementLabel: 'ESTIMATE',
    loadCaseId: frictionLoads?.loadCaseId ?? null,
    basis: 'Along each straight run: the run grows away from its line stop, or from its neutral point (friction balanced on both sides) when it has none; between two stops it does not slide. Friction = mu x N_OPE against the movement, 0 at the fixed point, the balancing part at a neutral support. Movement mm = alpha x dT x distance to the fixed point (ESTIMATE). Run ends assumed free to slide along the run; across-pipe friction not given.',
  };
  if (frictionLoads?.status !== 'CALCULATED') return freezeDeep({ ...base, status: 'NO_FRICTION_RESULT', runs: [], rows: [] });
  if (routeLegs?.status !== 'READY') return freezeDeep({ ...base, status: 'NO_LEGS', runs: [], rows: [] });
  const context = createThermalBendingContext({ restraintTable, routeLegs, profile, expansionByLine });
  const frictionBySite = new Map(frictionLoads.rows.map((row) => [row.siteId, row]));
  const t = context.thermal;

  const runs = routeLegs.axialRuns.map((run) => runMovement(run, context, frictionBySite, lineEnds, routeLegs));
  const rowBySite = new Map();
  runs.forEach((run) => run.supports.forEach((row) => rowBySite.set(row.siteId, row)));
  // One row per friction row: sliding supports off any straight run (on an
  // elbow) are named, never silently dropped.
  const siteById = new Map(restraintTable.rows.map((site) => [site.siteId, site]));
  const stopForceBySite = new Map(runs.flatMap((run) => (run.stopForces || []).map((row) => [row.siteId, { ...row, runId: run.runId }])));
  const rows = frictionLoads.rows.map((friction) => {
    const row = rowBySite.get(friction.siteId);
    if (row) return row;
    const site = siteById.get(friction.siteId);
    const stopForce = stopForceBySite.get(friction.siteId);
    const status = site && context.isStop(site) ? 'AXIAL_STOP'
      : site?.status === 'NOT_A_SUPPORT' ? 'NOT_A_SUPPORT'
        : friction.axialMaxN > 0 ? 'NOT_ON_A_STRAIGHT_RUN' : 'NO_AXIAL_FRICTION';
    return {
      siteId: friction.siteId, tags: friction.tags, code: friction.code, runId: stopForce?.runId ?? null,
      status,
      // A stop holds the run: the force the moving pipe's friction puts on it.
      stopForceAlongAxisN: stopForce ? stopForce.alongAxisN : null,
      designAxialFrictionN: Number.isFinite(friction.axialMaxN) ? friction.axialMaxN : null,
      movementBasedFrictionN: null, frictionAlongAxisN: null, movementMm: null, slides: null,
    };
  });
  const calculated = rows.filter((row) => row.status === 'CALCULATED');
  return freezeDeep({
    ...base,
    status: t.status !== 'READY' ? 'BLOCKED_THERMAL_DATA'
      : rows.some((row) => row.status === 'NOT_ON_A_STRAIGHT_RUN' || row.status.startsWith('BLOCKED')) ? 'CALCULATED_WITH_GAPS' : 'CALCULATED',
    thermal: t.summary,
    runs: runs.map(({ supports, ...run }) => ({ ...run, siteIds: supports.map((row) => row.siteId) })),
    rows,
    summary: {
      runCount: runs.length,
      neutralPointRunCount: runs.filter((run) => run.fixedPoint?.kind === 'NEUTRAL_POINT').length,
      totalDesignAxialFrictionN: calculated.reduce((sum, row) => sum + (row.designAxialFrictionN || 0), 0),
      totalMovementBasedFrictionN: calculated.reduce((sum, row) => sum + (row.movementBasedFrictionN || 0), 0),
      maxMovementMm: Math.max(0, ...calculated.map((row) => Math.abs(row.movementMm || 0))),
      notOnRunCount: rows.filter((row) => row.status === 'NOT_ON_A_STRAIGHT_RUN').length,
    },
  });
}

function runMovement(run, context, frictionBySite, lineEnds, routeLegs) {
  const sites = (context.sitesByRun.get(run.runId) || []).filter((site) => site.status !== 'NOT_A_SUPPORT');
  const stops = sites.filter(context.isStop);
  const t = context.thermal;
  const deltaT = t.status === 'READY' ? t.deltaTFor(run.lineKey) : null;
  const growing = t.status === 'READY' ? context.alphaFor(run.lineKey) : null;
  const strain = Number.isFinite(deltaT) && growing ? growing.alpha * deltaT : null;
  const ends = runEnds(run, routeLegs, lineEnds);
  const common = {
    runId: run.runId, routeId: run.routeId, lineKey: run.lineKey, axis: run.axis, orientation: run.orientation,
    startMm: run.startMm, endMm: run.endMm, lengthMm: run.lengthMm,
    deltaTC: Number.isFinite(deltaT) ? deltaT : null,
    thermalExpansionPerC: growing?.alpha ?? null,
    thermalExpansionSource: growing?.source ?? null,
    ends,
    stopSiteIds: stops.map((site) => site.siteId),
  };
  const sliding = sites.filter((site) => !context.isStop(site)).map((site) => {
    const friction = frictionBySite.get(site.siteId);
    return { site, friction, axialN: friction?.axialMaxN };
  });
  const blocked = sliding.find(({ site, axialN }) => site.status !== 'READY' || !Number.isFinite(axialN));
  if (blocked) {
    const status = blocked.site.status !== 'READY' ? 'BLOCKED_UNKNOWN_SUPPORT_ON_RUN' : 'BLOCKED_MISSING_VERTICAL_ON_RUN';
    return { ...common, status, fixedPoint: null, supports: sliding.map(({ site, axialN }) => supportRow(site, axialN, status, run.runId)) };
  }
  if (!Number.isFinite(deltaT) || !growing) {
    return { ...common, status: 'BLOCKED_THERMAL_DATA', fixedPoint: null, supports: sliding.map(({ site, axialN }) => supportRow(site, axialN, 'BLOCKED_THERMAL_DATA', run.runId)) };
  }

  // A run end the owner set as fixed (Check Topology) holds the run like a stop.
  const fixedEnds = ends.filter((end) => end.condition === 'FIXED')
    .map((end) => ({ key: `LINE_END:${end.towards}`, siteId: null, lineEnd: end.towards, chainageMm: end.towards === 'START' ? run.startMm : run.endMm }));
  const anchors = [...stops.map((site) => ({ key: site.siteId, siteId: site.siteId, lineEnd: null, chainageMm: site.pipe.chainageMm })), ...fixedEnds];
  const fixedPoint = anchors.length ? stopFixedPoint(anchors) : neutralPoint(sliding);
  const fixedSiteBySupport = new Map();
  const supports = sliding.map(({ site, axialN }) => {
    const row = supportRow(site, axialN, 'CALCULATED', run.runId);
    const x = site.pipe.chainageMm;
    if (fixedPoint.kind === 'NO_FRICTION') {
      return { ...row, basis: 'NO_FRICTION_ON_RUN', movementMm: null, slides: false, movementBasedFrictionN: 0, frictionAlongAxisN: 0 };
    }
    const anchor = fixedPointFor(x, fixedPoint);
    if (!anchor) {
      // Between two stops: the growth is blocked, the pipe does not slide.
      return { ...row, basis: 'BETWEEN_STOPS', movementMm: 0, slides: false, movementBasedFrictionN: 0, frictionAlongAxisN: 0 };
    }
    if (anchor.key && fixedPoint.kind !== 'NEUTRAL_POINT') fixedSiteBySupport.set(site.siteId, anchor.key);
    const movementMm = strain * (x - anchor.chainageMm) + 0; // + 0: no -0
    if (fixedPoint.kind === 'NEUTRAL_POINT' && fixedPoint.siteId === site.siteId) {
      // The neutral support takes only the part of its friction that balances the run.
      return {
        ...row, basis: 'NEUTRAL_SUPPORT', movementMm: 0, slides: false,
        movementBasedFrictionN: Math.abs(fixedPoint.balancingFrictionAlongAxisN),
        frictionAlongAxisN: fixedPoint.balancingFrictionAlongAxisN,
      };
    }
    const slides = movementMm !== 0 && axialN > 0;
    return {
      ...row,
      basis: fixedPoint.kind === 'NEUTRAL_POINT' ? 'FROM_NEUTRAL_POINT' : anchor.lineEnd ? 'FROM_FIXED_LINE_END' : 'FROM_STOP',
      fixedSiteId: anchor.siteId ?? null,
      ...(anchor.lineEnd ? { fixedLineEnd: anchor.lineEnd } : {}),
      movementMm,
      slides,
      movementBasedFrictionN: slides ? axialN : 0,
      frictionAlongAxisN: slides ? -Math.sign(movementMm) * axialN : 0,
    };
  });
  // Force on each stop: the friction of the pipe it holds (the supports that
  // grow from it), passed through the pipe: R = -(sum of their friction).
  const stopForces = stops.map((stop) => {
    const held = supports.filter((row) => fixedSiteBySupport.get(row.siteId) === stop.siteId);
    const alongAxisN = -held.reduce((sum, row) => sum + row.frictionAlongAxisN, 0);
    return { siteId: stop.siteId, tags: stop.tags, alongAxisN, netN: Math.abs(alongAxisN), heldSupportCount: held.length };
  });
  // The same for a fixed line end: it holds the pipe that grows from it.
  const lineEndForces = fixedEnds.map((end) => {
    const held = supports.filter((row) => fixedSiteBySupport.get(row.siteId) === end.key);
    const alongAxisN = -held.reduce((sum, row) => sum + row.frictionAlongAxisN, 0);
    return { towards: end.lineEnd, alongAxisN, netN: Math.abs(alongAxisN), heldSupportCount: held.length };
  });
  // Held at two points (a stop and a fixed end, or both ends): the growth
  // between them is blocked. Design finding, as for two stops.
  const findings = fixedEnds.length && anchors.length > 1
    ? [{ code: 'GROWTH_BLOCKED_TO_FIXED_LINE_END', runId: run.runId, lineEnds: fixedEnds.map((end) => end.lineEnd), stopSiteIds: stops.map((site) => site.siteId) }]
    : [];
  const sumAlongAxisN = supports.reduce((sum, row) => sum + row.frictionAlongAxisN, 0);
  return {
    ...common,
    status: 'CALCULATED',
    fixedPoint: publicFixedPoint(fixedPoint),
    stopForces,
    lineEndForces,
    findings,
    // Equilibrium along the run: friction + stop and fixed-end forces = 0.
    equilibriumResidualN: sumAlongAxisN
      + stopForces.reduce((sum, row) => sum + row.alongAxisN, 0)
      + lineEndForces.reduce((sum, row) => sum + row.alongAxisN, 0),
    supports,
  };
}

function supportRow(site, axialN, status, runId) {
  return {
    siteId: site.siteId, tags: site.tags, code: site.code, runId, status,
    chainageMm: site.pipe?.chainageMm ?? null,
    designAxialFrictionN: Number.isFinite(axialN) ? axialN : null,
    movementBasedFrictionN: null, frictionAlongAxisN: null, movementMm: null, slides: null,
  };
}

// Stops (and fixed run ends) sorted by chainage; a support outside them grows
// from the nearest.
function stopFixedPoint(anchors) {
  const sorted = [...anchors].sort((a, b) => a.chainageMm - b.chainageMm);
  const kind = sorted.length > 1 ? 'STOPS' : (sorted[0].lineEnd ? 'FIXED_LINE_END' : 'STOP');
  return { kind, stops: sorted };
}

// The point a support grows from ({ chainageMm, siteId }), or null between two stops.
function fixedPointFor(x, fixedPoint) {
  if (fixedPoint.kind === 'NEUTRAL_POINT') return { chainageMm: fixedPoint.chainageMm, siteId: fixedPoint.siteId };
  const first = fixedPoint.stops[0];
  const last = fixedPoint.stops[fixedPoint.stops.length - 1];
  if (x <= first.chainageMm) return first;
  if (x >= last.chainageMm) return last;
  return null;
}

// Friction-weighted median of the sliding supports on a run with no stop.
function neutralPoint(sliding) {
  const rows = sliding.filter(({ axialN }) => axialN > 0)
    .map(({ site, axialN }) => ({ siteId: site.siteId, x: site.pipe.chainageMm, f: axialN }))
    .sort((a, b) => a.x - b.x);
  const total = rows.reduce((sum, row) => sum + row.f, 0);
  if (!(total > 0)) {
    // No friction on the run: it moves as a whole; no support slides against friction.
    const xs = sliding.map(({ site }) => site.pipe.chainageMm);
    return { kind: 'NO_FRICTION', chainageMm: xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0, siteId: null, balancingFrictionAlongAxisN: 0 };
  }
  const tolerance = total * 1e-9;
  let before = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const after = total - before - rows[i].f;
    // Pipe before the neutral point moves to -axis (friction +), after it to +axis (friction -).
    // Balance: before - after + f_k = 0 with |f_k| <= f_k,max.
    const balancing = after - before;
    if (Math.abs(balancing) <= rows[i].f + tolerance) {
      if (i + 1 < rows.length && Math.abs(balancing - rows[i].f) <= tolerance) {
        // Exactly balanced between this support and the next: the neutral
        // point lies between them and this support slides fully.
        return { kind: 'NEUTRAL_POINT', chainageMm: (rows[i].x + rows[i + 1].x) / 2, siteId: null, balancingFrictionAlongAxisN: 0 };
      }
      return { kind: 'NEUTRAL_POINT', chainageMm: rows[i].x, siteId: rows[i].siteId, balancingFrictionAlongAxisN: balancing };
    }
    before += rows[i].f;
  }
  return { kind: 'NEUTRAL_POINT', chainageMm: rows[rows.length - 1].x, siteId: rows[rows.length - 1].siteId, balancingFrictionAlongAxisN: 0 };
}

function publicFixedPoint(fixedPoint) {
  if (fixedPoint.stops) {
    return { kind: fixedPoint.kind, stops: fixedPoint.stops.map(({ siteId, lineEnd, chainageMm }) => (lineEnd ? { siteId, lineEnd, chainageMm } : { siteId, chainageMm })) };
  }
  return { kind: fixedPoint.kind, chainageMm: fixedPoint.chainageMm, siteId: fixedPoint.siteId };
}

// What each end of the run meets: an elbow (another run continues) or a line
// end (from the continuity check, when the run reaches the route end).
function runEnds(run, routeLegs, lineEnds) {
  const legs = routeLegs.legs.filter((leg) => leg.routeId === run.routeId);
  const firstIndex = Math.min(...legs.map((leg) => leg.index));
  const lastIndex = Math.max(...legs.map((leg) => leg.index));
  const end = (towards) => {
    const atRouteEnd = towards === 'START' ? run.firstLegIndex === firstIndex : run.lastLegIndex === lastIndex;
    if (!atRouteEnd) return { towards, kind: 'ELBOW_OR_BEND', assumedFree: true };
    const lineEnd = lineEnds?.[run.routeId]?.[towards] ?? null;
    const kind = lineEnd?.kind || 'LINE_END_UNKNOWN';
    const condition = lineEnd?.condition ?? null;
    return {
      towards, kind, text: lineEnd?.text ?? null,
      ...(condition ? { condition, conditionText: lineEnd.conditionText } : {}),
      assumedFree: condition !== 'FIXED',
      mayBeHeld: condition ? condition !== 'FREE' : kind !== 'FREE',
    };
  };
  return [end('START'), end('END')];
}
