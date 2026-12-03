// Pipe continuity as the Run sees it (continuity preflight).
//
// Pure. Reads the Run's own routes (route-partition-model: branch-scoped,
// exact ports), the BRANCH head/tail references (HREF/TREF at HPOS/TPOS) and
// the support sites, and gives every open pipe end exactly one type. The
// geometry and the source references must agree; where they do not, the end is
// a problem that blocks the Run until it is fixed or skipped. Nothing is
// assumed silently: an end the rules cannot place is a problem too.
//
// It also builds the joined routes the Run can use: routes that meet at a
// confirmed joint are put end to end (same route schema, chainage offset and
// reversed where needed). No geometry is changed here.
import { semanticHash } from '../../core/shared-piping-model/index.js';
import { freezeDeep, stringValue } from '../dataset-utils.js';
import { projectDataValue } from '../project-data/project-data-contract.js';
import { createNonFeaProductDefaultProvider } from '../project-data/non-fea-product-default-profile.js';
import { lineEndKey } from './line-end-conditions.js';

export const CONTINUITY_MODEL_SCHEMA = 'continuity-model/v1';

export const CONTINUITY_POINT_TYPES = Object.freeze({
  JOINT: 'JOINT',
  BRANCH_OFF: 'BRANCH_OFF',
  MODEL_BOUNDARY: 'MODEL_BOUNDARY',
  CLOSED_END: 'CLOSED_END',
  BROKEN_PIPE: 'BROKEN_PIPE',
  BROKEN_JOINT: 'BROKEN_JOINT',
  GAP: 'GAP',
  BRANCH_NOT_AT_TEE: 'BRANCH_NOT_AT_TEE',
  DEAD_END: 'DEAD_END',
  NO_SUPPORT: 'NO_SUPPORT',
  CHECK: 'CHECK',
});

const T = CONTINUITY_POINT_TYPES;
const PROBLEM_TYPES = new Set([
  T.BROKEN_PIPE, T.BROKEN_JOINT, T.GAP, T.BRANCH_NOT_AT_TEE, T.DEAD_END, T.NO_SUPPORT, T.CHECK,
]);

/** How far a pipe end may sit from the branch's HPOS/TPOS and still be that branch end. */
export const BRANCH_END_MATCH_MM = 25;
/** An open end with no reference looks this far for another pipe (gap search). */
export const GAP_SEARCH_MIN_MM = 300;
const GAP_SEARCH_BORE_FACTOR = 2;
/** A branch end counts as at its tee/olet within 1.5 x header bore + 50 mm of the fitting centre. */
const BRANCH_OFF_REACH_BORE_FACTOR = 1.5;
const BRANCH_OFF_REACH_EXTRA_MM = 50;
const DEFAULT_BORE_MM = 200;
/** Gaps at or below this, with references that agree, can use the certified TopoFix merge. */
export const CONTINUITY_AUTO_FIX_GAP_MM = 6;

const CLOSURE_TYPES = new Set(['FBLI', 'BLIN', 'BLIND', 'CAP', 'PLUG', 'CLOS', 'CLOSURE']);
const FITTED_TYPES = new Set(['INST', 'VALV', 'NOZZ']);

const COMPONENT_WORDS = Object.freeze({
  PIPE: 'pipe', ELBO: 'elbow', BEND: 'bend', TEE: 'tee', OLET: 'olet', REDU: 'reducer',
  FLAN: 'flange', GASK: 'gasket', VALV: 'valve', INST: 'instrument', FBLI: 'blind flange',
  BLIN: 'blind flange', BLIND: 'blind flange', CAP: 'cap', PLUG: 'plug', CLOS: 'closure',
  CLOSURE: 'closure', NOZZ: 'nozzle', COUP: 'coupling', UNIO: 'union',
});

/**
 * @param {object} input
 * @param {object} input.dataset workspace dataset (entities with BRANCH head/tail attributes)
 * @param {object} input.routePartitionModel from buildRoutePartitionModel (what the Run uses)
 * @param {object} input.supportSiteModel from buildSupportSiteModel
 * @param {object} input.profile Project Data profile (Product defaults are composed in)
 */
export function buildContinuityModel({ dataset, routePartitionModel, supportSiteModel, profile } = {}) {
  if (!Array.isArray(dataset?.entities)) throw new TypeError('Continuity check requires a workspace dataset.');
  if (!Array.isArray(routePartitionModel?.routes) || !Array.isArray(routePartitionModel?.edges)) {
    throw new TypeError('Continuity check requires the route-partition model the Run uses.');
  }
  if (!Array.isArray(supportSiteModel?.sites)) throw new TypeError('Continuity check requires the support-site model.');
  const context = createContext(dataset, routePartitionModel, supportSiteModel, profile);
  const ends = collectEnds(context);
  const points = [];
  const paired = pairCoincidentEnds(ends, context, points);
  const single = ends.filter((end) => !paired.has(end.endId)).map((end) => classifyEnd(end, ends, context));
  points.push(...mergeMutualGaps(single));
  const groups = joinGroups(points, context);
  points.push(...supportPoints(groups, points, context));
  const joined = buildJoinedRoutes(groups, context, points);
  placeOnJoinedRoutes(points, joined, context);
  const finalPoints = points.map(finalizePoint).sort(comparePoints);
  assertEveryEndClassified(ends, finalPoints);

  const findings = finalPoints.filter((point) => point.problem);
  const joints = finalPoints.filter((point) => point.type === T.JOINT && !point.joinBlocked).map((point) => ({
    pointId: point.pointId,
    positionMm: point.positionMm,
    routeIds: point.ends.map((end) => end.routeId),
    joinedRouteId: point.joinedRouteId,
    branchIds: point.branchIds,
  }));
  // Where each branch meets its header, on the routes the Run uses (joined).
  const branchOffs = finalPoints.filter((point) => point.type === T.BRANCH_OFF).map((point) => ({
    pointId: point.pointId,
    branchId: point.ends[0].branchId,
    side: point.ends[0].side,
    branchEndMm: point.ends[0].positionMm,
    sourceBranchRouteId: point.ends[0].routeId,
    sourceHostRouteId: point.hostRouteId,
    branchRouteId: point.joinedRouteId,
    branchEndChainageMm: point.branchEndChainageMm,
    hostRouteId: point.joinedHostRouteId,
    hostChainageMm: point.hostChainageMm,
    fittingEntityId: point.referenceId,
    fittingType: point.fittingType,
  }));
  const counts = countByType(finalPoints);
  const lineEnds = routeLineEnds(joined, finalPoints, context);
  const material = {
    schema: CONTINUITY_MODEL_SCHEMA,
    datasetId: dataset.datasetId ?? null,
    toleranceMm: context.toleranceMm,
    endCount: ends.length,
    counts,
    problemCount: findings.length,
    points: finalPoints,
    joints,
    branchOffs,
    lineEnds,
    joinedRouteIds: joined.routes.map((route) => route.routeId),
  };
  const model = {
    ...material,
    findings,
    joinedRoutePartitionModel: joined,
    semanticHash: semanticHash(material),
  };
  return freezeDeep(model);
}

/** One plain line for the Check Topology summary. */
export function continuitySummaryText(model) {
  const c = model?.counts || {};
  const parts = [
    [c.JOINT, 'joint', 'joints'],
    [c.BRANCH_OFF, 'branch-off', 'branch-offs'],
    [c.MODEL_BOUNDARY, 'model boundary', 'model boundaries'],
    [c.CLOSED_END, 'closed end', 'closed ends'],
  ].filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  const problems = model?.problemCount || 0;
  return `${parts.join(', ') || 'No pipe ends'}; ${problems} to fix or skip.`;
}

export function isContinuityProblemType(type) {
  return PROBLEM_TYPES.has(type);
}

// --- context -----------------------------------------------------------------

function createContext(dataset, routePartitionModel, supportSiteModel, profile) {
  const toleranceMm = Number.isFinite(routePartitionModel.portMatchToleranceMm)
    ? Math.max(0, routePartitionModel.portMatchToleranceMm)
    : 0;
  const effective = createNonFeaProductDefaultProvider({ profile }).effectiveProfile;
  const capabilities = projectDataValue(effective, 'topology.supportTypeCapabilities') || {};
  const entityById = new Map(dataset.entities.map((entity) => [entity.entityId, entity]));
  const branchById = new Map(dataset.entities
    .filter((entity) => entity.entityType === 'BRANCH')
    .map((entity) => [entity.entityId, entity]));
  const edgeById = new Map(routePartitionModel.edges.map((edge) => [edge.edgeId, edge]));
  const routes = routePartitionModel.routes;
  const routeById = new Map(routes.map((route) => [route.routeId, route]));
  const routeByEntityId = new Map();
  routes.forEach((route) => route.edgeIds.forEach((entityId) => {
    if (!routeByEntityId.has(entityId)) routeByEntityId.set(entityId, route);
  }));
  const componentsByBranch = new Map();
  dataset.entities.forEach((entity) => {
    if (entity.entityType === 'BRANCH' || entity.category === 'support') return;
    const key = entity.branchId || '';
    if (!componentsByBranch.has(key)) componentsByBranch.set(key, []);
    componentsByBranch.get(key).push(entity);
  });
  const verticalSites = supportSiteModel.sites.filter((site) => (site.assemblies || []).some((assembly) => (
    (assembly.members || []).some((member) => capabilities[member.sourceType]?.vertical === true)
  )));
  return {
    dataset,
    routePartitionModel,
    toleranceMm,
    entityById,
    branchById,
    edgeById,
    routes,
    routeById,
    routeByEntityId,
    componentsByBranch,
    verticalSites,
  };
}

// --- pipe ends ---------------------------------------------------------------

function collectEnds(context) {
  const ends = [];
  context.routes.forEach((route) => {
    const branch = context.branchById.get(route.branchId);
    const attributes = branch?.properties?.attributes || {};
    const head = pointValue(attributes.HPOS);
    const tail = pointValue(attributes.TPOS);
    (route.nodes || []).filter((node) => node.degree === 1).forEach((node) => {
      const position = node.positionMm;
      const headGap = head ? distance(position, head) : Infinity;
      const tailGap = tail ? distance(position, tail) : Infinity;
      let side = 'MID';
      if (Math.min(headGap, tailGap) <= BRANCH_END_MATCH_MM) side = headGap <= tailGap ? 'HEAD' : 'TAIL';
      const reference = side === 'HEAD' ? stringValue(attributes.HREF)
        : side === 'TAIL' ? stringValue(attributes.TREF) : '';
      const components = endComponents(route, position, context);
      ends.push({
        endId: `${route.routeId}#${node.nodeId}`,
        routeId: route.routeId,
        route,
        branchId: route.branchId,
        lineKey: route.lineKey || '',
        side,
        positionMm: position,
        reference: reference && reference.toLowerCase() !== 'null' ? reference : null,
        boreMm: branchBoreMm(branch),
        components,
        primary: components[0] || null,
      });
    });
  });
  return ends;
}

// Components at a route end: zero-length parts there first (they are the very
// end), then the part whose end it is.
function endComponents(route, position, context) {
  const rows = [];
  route.edgeIds.forEach((entityId) => {
    const edge = context.edgeById.get(entityId);
    if (!edge || edge.topologyCarrier) return;
    const at = near(edge.startMm, position, context.toleranceMm) || near(edge.endMm, position, context.toleranceMm);
    if (!at) return;
    rows.push({ entityId, entityType: stringValue(edge.entityType).toUpperCase(), point: Boolean(edge.pointComponent) });
  });
  return rows.sort((a, b) => (Number(b.point) - Number(a.point)) || a.entityId.localeCompare(b.entityId))
    .map(({ entityId, entityType }) => ({ entityId, entityType }));
}

// --- exact coincidence: joints -----------------------------------------------

function pairCoincidentEnds(ends, context, points) {
  const paired = new Set();
  const clusters = clusterEnds(ends, context.toleranceMm);
  clusters.filter((cluster) => cluster.length >= 2).forEach((cluster) => {
    cluster.forEach((end) => paired.add(end.endId));
    if (new Set(cluster.map((end) => end.routeId)).size !== cluster.length) {
      points.push(point(T.CHECK, cluster, {
        reason: 'SAME_ROUTE_ENDS_MEET',
        text: 'Both ends of one pipe piece meet at the same point.',
      }));
      return;
    }
    if (cluster.length > 2) {
      points.push(point(T.CHECK, cluster, {
        reason: 'MULTIPLE_ENDS_MEET',
        text: `${cluster.length} pipe ends meet at one point with no tee: the Run cannot tell which pipe continues.`,
      }));
      return;
    }
    const [a, b] = cluster;
    const aAgrees = referenceAgrees(a, b, context);
    const bAgrees = referenceAgrees(b, a, context);
    if (aAgrees && bAgrees) {
      const sourced = Boolean(a.reference || b.reference);
      points.push(point(T.JOINT, cluster, {
        evidence: sourced ? 'SOURCE_AND_GEOMETRY' : 'GEOMETRY_ONLY',
        text: `${capitalized(branchWords(a))} continues into ${branchWords(b)}${sourced ? '' : ' (the ends meet; the model has no reference)'}.`,
      }));
      return;
    }
    const wrong = aAgrees ? b : a;
    points.push(point(T.CHECK, cluster, {
      reason: 'REFERENCE_CONFLICT',
      referenceId: wrong.reference,
      text: `The pipe ends meet, but the model says ${branchWords(wrong)} connects to ${wrong.reference}.`,
    }));
  });
  return paired;
}

function referenceAgrees(end, other, context) {
  if (!end.reference) return true;
  if (end.reference === other.branchId) return true;
  const target = context.entityById.get(end.reference);
  if (!target) return false;
  return context.routeByEntityId.get(target.entityId)?.routeId === other.routeId;
}

function clusterEnds(ends, toleranceMm) {
  const ordered = [...ends].sort((a, b) => a.positionMm.x - b.positionMm.x || a.endId.localeCompare(b.endId));
  const parent = new Map(ordered.map((end) => [end.endId, end.endId]));
  const find = (id) => { let root = id; while (parent.get(root) !== root) root = parent.get(root); parent.set(id, root); return root; };
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      if (ordered[j].positionMm.x - ordered[i].positionMm.x > toleranceMm + 1e-9) break;
      if (near(ordered[i].positionMm, ordered[j].positionMm, toleranceMm)) {
        parent.set(find(ordered[j].endId), find(ordered[i].endId));
      }
    }
  }
  const groups = new Map();
  ordered.forEach((end) => {
    const root = find(end.endId);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(end);
  });
  return [...groups.values()];
}

// --- one open end ------------------------------------------------------------

function classifyEnd(end, ends, context) {
  if (end.side === 'MID') return classifyBrokenPipe(end, ends);
  if (end.reference) return classifyReferencedEnd(end, ends, context);
  if (end.components.some((row) => CLOSURE_TYPES.has(row.entityType))) {
    return point(T.CLOSED_END, [end], { text: `${capitalized(branchWords(end))} is closed by ${withArticle(componentWord(firstOf(end, CLOSURE_TYPES)))}.` });
  }
  if (end.components.some((row) => FITTED_TYPES.has(row.entityType))) {
    const fitted = firstOf(end, FITTED_TYPES);
    if (fitted?.entityType === 'NOZZ') {
      return point(T.CLOSED_END, [end], { labelOverride: 'Nozzle', text: `${capitalized(branchWords(end))} is a nozzle: it connects to equipment.` });
    }
    return point(T.CLOSED_END, [end], { text: `${capitalized(branchWords(end))} is ${withArticle(componentWord(fitted))}.` });
  }
  const radiusMm = Math.max(GAP_SEARCH_MIN_MM, GAP_SEARCH_BORE_FACTOR * (end.boreMm || 0));
  const nearest = nearestOtherPipe(end, ends, context, radiusMm);
  if (nearest) {
    return point(T.GAP, [end], {
      distanceMm: nearest.distanceMm,
      partnerEndId: nearest.end?.endId || null,
      text: `${capitalized(branchWords(end))} stops ${mm(nearest.distanceMm)} from ${nearest.words}, with nothing joining them.`,
    });
  }
  return point(T.DEAD_END, [end], {
    text: `${capitalized(branchWords(end))} is ${withArticle(componentWord(end.primary))} with nothing attached and no reference in the model.`,
  });
}

function classifyBrokenPipe(end, ends) {
  const others = ends.filter((other) => other.branchId === end.branchId && other.routeId !== end.routeId);
  const nearest = nearestEnd(end, others);
  if (!nearest) {
    return point(T.CHECK, [end], {
      reason: 'END_NOT_AT_BRANCH_END',
      text: `${capitalized(branchWords(end))} is not at the branch start or end given in the model (HPOS/TPOS).`,
    });
  }
  return point(T.BROKEN_PIPE, [end], {
    distanceMm: nearest.distanceMm,
    partnerEndId: nearest.end.endId,
    text: `The pipe is broken in ${shortBranch(end.branchId)}${end.lineKey ? ` (line ${end.lineKey})` : ''}: a ${mm(nearest.distanceMm)} gap between two pieces.`,
  });
}

function classifyReferencedEnd(end, ends, context) {
  const target = context.entityById.get(end.reference);
  if (!target) {
    return point(T.MODEL_BOUNDARY, [end], {
      referenceId: end.reference,
      text: `${capitalized(branchWords(end))} continues outside this model (${end.reference}). The Run treats it as a free end.`,
    });
  }
  if (target.entityType === 'BRANCH') return classifyBranchReference(end, target, ends, context);
  return classifyFittingReference(end, target, context);
}

function classifyBranchReference(end, target, ends, context) {
  const targetEnds = ends.filter((other) => other.branchId === target.entityId);
  if (!targetEnds.length) {
    // A branch with no pipe of its own (e.g. one instrument): its parts must sit at this end.
    const parts = (context.componentsByBranch.get(target.entityId) || []);
    const gap = Math.min(Infinity, ...parts.flatMap((part) => entityPoints(part).map((p) => distance(p, end.positionMm))));
    if (Number.isFinite(gap) && gap <= Math.max(context.toleranceMm, 1)) {
      const types = [...new Set(parts.map((part) => componentWord({ entityType: part.entityType })))];
      return point(T.CLOSED_END, [end], {
        referenceId: target.entityId,
        text: `${capitalized(branchWords(end))} is the ${types.join(', ')} of ${shortBranch(target.entityId)}.`,
      });
    }
    return point(T.BROKEN_JOINT, [end], {
      referenceId: target.entityId,
      distanceMm: Number.isFinite(gap) ? gap : null,
      text: Number.isFinite(gap)
        ? `The model says ${branchWords(end)} joins ${shortBranch(target.entityId)}, but its parts are ${mm(gap)} away.`
        : `The model says ${branchWords(end)} joins ${shortBranch(target.entityId)}, but that branch has no parts with a position.`,
    });
  }
  const nearest = nearestEnd(end, targetEnds);
  return point(T.BROKEN_JOINT, [end], {
    referenceId: target.entityId,
    distanceMm: nearest.distanceMm,
    partnerEndId: nearest.end.endId,
    text: `The model says ${branchWords(end)} joins ${shortBranch(target.entityId)}, but there is a ${mm(nearest.distanceMm)} gap.`,
  });
}

function classifyFittingReference(end, target, context) {
  const hostRoute = context.routeByEntityId.get(target.entityId);
  const fittingType = stringValue(target.entityType).toUpperCase();
  const words = `${componentWord({ entityType: fittingType })} ${target.entityId}`;
  if (!hostRoute || hostRoute.routeId === end.routeId) {
    return point(T.BRANCH_NOT_AT_TEE, [end], {
      referenceId: target.entityId,
      fittingType,
      text: hostRoute
        ? `The model says ${branchWords(end)} is at ${words}, which is on the same pipe piece.`
        : `The model says ${branchWords(end)} is at ${words}, but that part is not on any pipe the Run uses.`,
    });
  }
  const centre = fittingCentre(target);
  const gap = centre ? distance(centre, end.positionMm) : null;
  const hostBranch = context.branchById.get(hostRoute.branchId);
  const reachMm = BRANCH_OFF_REACH_BORE_FACTOR * (branchBoreMm(hostBranch) || DEFAULT_BORE_MM) + BRANCH_OFF_REACH_EXTRA_MM;
  const hostWords = `${shortBranch(hostRoute.branchId)}${hostRoute.lineKey ? ` (line ${hostRoute.lineKey})` : ''}`;
  if (gap === null || gap > reachMm || hostRoute.status !== 'READY') {
    return point(T.BRANCH_NOT_AT_TEE, [end], {
      referenceId: target.entityId,
      fittingType,
      hostRouteId: hostRoute.routeId,
      distanceMm: gap,
      text: hostRoute.status !== 'READY'
        ? `${capitalized(branchWords(end))} is at ${words} on ${hostWords}, but that pipe is blocked in the Run.`
        : gap === null
          ? `The model says ${branchWords(end)} is at ${words}, but that part has no position.`
          : `The model says ${branchWords(end)} is at ${words} on ${hostWords}, but it is ${mm(gap)} away (more than ${mm(reachMm)}).`,
    });
  }
  return point(T.BRANCH_OFF, [end], {
    referenceId: target.entityId,
    fittingType,
    hostRouteId: hostRoute.routeId,
    distanceMm: gap,
    text: `${capitalized(branchWords(end))} branches off ${hostWords} at ${words}.`,
  });
}

function nearestOtherPipe(end, ends, context, radiusMm) {
  let best = null;
  ends.forEach((other) => {
    if (other.routeId === end.routeId) return;
    const d = distance(other.positionMm, end.positionMm);
    if (d <= radiusMm && (!best || d < best.distanceMm)) best = { distanceMm: d, end: other, words: branchWords(other) };
  });
  context.routes.forEach((route) => {
    if (route.routeId === end.routeId) return;
    route.physicalEdgeIds.forEach((entityId) => {
      const edge = context.edgeById.get(entityId);
      if (!edge || edge.pointComponent || !(edge.lengthMm > 0)) return;
      const projection = projectToSegment(end.positionMm, edge.startMm, edge.endMm);
      if (projection.ratio <= 1e-6 || projection.ratio >= 1 - 1e-6) return;
      if (projection.distanceMm <= radiusMm && (!best || projection.distanceMm < best.distanceMm)) {
        best = { distanceMm: projection.distanceMm, end: null, words: `the ${componentWord({ entityType: edge.entityType })} of ${shortBranch(route.branchId)}` };
      }
    });
  });
  return best;
}

function nearestEnd(end, candidates) {
  let best = null;
  candidates.forEach((other) => {
    const d = distance(other.positionMm, end.positionMm);
    if (!best || d < best.distanceMm) best = { distanceMm: d, end: other };
  });
  return best;
}

// Two open ends pointing at each other are one break, not two.
function mergeMutualGaps(points) {
  const byEnd = new Map(points.map((row) => [row.ends[0].endId, row]));
  const used = new Set();
  const result = [];
  const breakTypes = new Set([T.BROKEN_PIPE, T.BROKEN_JOINT, T.GAP]);
  const rank = { [T.BROKEN_PIPE]: 0, [T.BROKEN_JOINT]: 1, [T.GAP]: 2 };
  points.forEach((row) => {
    const endId = row.ends[0].endId;
    if (used.has(endId)) return;
    const partner = row.partnerEndId ? byEnd.get(row.partnerEndId) : null;
    if (partner && breakTypes.has(row.type) && breakTypes.has(partner.type)
        && partner.partnerEndId === endId && !used.has(partner.ends[0].endId)) {
      used.add(endId);
      used.add(partner.ends[0].endId);
      const lead = rank[row.type] <= rank[partner.type] ? row : partner;
      result.push({
        ...lead,
        ends: [...row.ends, ...partner.ends],
        positionMm: midpoint(row.ends[0].positionMm, partner.ends[0].positionMm),
        partnerEndId: null,
      });
      return;
    }
    used.add(endId);
    result.push(row);
  });
  return result;
}

// --- joined pieces and supports ----------------------------------------------

function joinGroups(points, context) {
  const parent = new Map(context.routes.map((route) => [route.routeId, route.routeId]));
  const find = (id) => { let root = id; while (parent.get(root) !== root) root = parent.get(root); parent.set(id, root); return root; };
  const joints = points.filter((row) => row.type === T.JOINT
    && row.ends.every((end) => context.routeById.get(end.routeId)?.status === 'READY'));
  joints.forEach((row) => parent.set(find(row.ends[1].routeId), find(row.ends[0].routeId)));
  const groups = new Map();
  context.routes.forEach((route) => {
    const root = find(route.routeId);
    if (!groups.has(root)) groups.set(root, { routes: [], joints: [] });
    groups.get(root).routes.push(route);
  });
  joints.forEach((row) => groups.get(find(row.ends[0].routeId)).joints.push(row));
  return [...groups.values()];
}

function supportPoints(groups, points, context) {
  const branchOffRoutes = new Set(points.filter((row) => row.type === T.BRANCH_OFF).map((row) => row.ends[0].routeId));
  return groups.flatMap((group) => {
    const carried = group.routes.some((route) => branchOffRoutes.has(route.routeId));
    if (carried) return [];
    const supported = context.verticalSites.some((site) => group.routes.some((route) => siteOnRoute(site, route, context)));
    if (supported) return [];
    const routes = group.routes;
    const lengthMm = routes.reduce((sum, route) => sum + (Number(route.totalLengthMm) || 0), 0);
    const anchor = pieceAnchor(routes, context);
    if (!anchor) return [];
    const branches = [...new Set(routes.map((route) => route.branchId))];
    return [{
      type: T.NO_SUPPORT,
      ends: [],
      routeIds: routes.map((route) => route.routeId),
      entityIds: routes.flatMap((route) => route.physicalEdgeIds).slice(0, 1),
      branchIds: branches,
      lineKeys: [...new Set(routes.map((route) => route.lineKey).filter(Boolean))],
      positionMm: anchor,
      distanceMm: null,
      text: `${capitalized(branches.map(shortBranch).join(', '))} (${mm(lengthMm)} of pipe) has no support and is not carried by another pipe: the Run cannot carry its weight.`,
    }];
  });
}

function siteOnRoute(site, route, context) {
  return route.entityChainages.some((row) => {
    const edge = context.edgeById.get(row.entityId);
    if (!edge || edge.pointComponent || edge.topologyCarrier || !(edge.lengthMm > 0)) return false;
    return projectToSegment(site.positionMm, edge.startMm, edge.endMm).distanceMm <= context.toleranceMm + 1e-9;
  });
}

function pieceAnchor(routes, context) {
  for (const route of routes) {
    const mid = route.nodes?.[Math.floor((route.nodes.length - 1) / 2)]?.positionMm;
    if (mid) return mid;
    const edge = route.edgeIds.map((id) => context.edgeById.get(id)).find((row) => row?.startMm);
    if (edge) return edge.startMm;
  }
  return null;
}

function buildJoinedRoutes(groups, context, points) {
  const joinedByFirstRoute = new Map();
  const absorbed = new Set();
  groups.filter((group) => group.joints.length > 0).forEach((group) => {
    if (group.joints.length >= group.routes.length) {
      points.push({
        ...point(T.CHECK, group.joints.flatMap((row) => row.ends), {
          reason: 'LOOP',
          text: `${group.routes.map((route) => shortBranch(route.branchId)).join(', ')} form a closed loop: the Run cannot follow it, so it keeps the pieces separate.`,
        }),
        ends: [],
        positionMm: group.joints[0].positionMm,
        branchIds: [...new Set(group.routes.map((route) => route.branchId))],
      });
      group.joints.forEach((row) => { row.joinBlocked = true; });
      return;
    }
    const chained = chainGroup(group, context);
    if (!chained) {
      group.joints.forEach((row) => { row.joinBlocked = true; });
      return;
    }
    group.routes.forEach((route) => absorbed.add(route.routeId));
    joinedByFirstRoute.set(chained.memberRouteIds[0], chained);
  });
  const routes = [];
  context.routes.forEach((route) => {
    if (joinedByFirstRoute.has(route.routeId)) routes.push(joinedByFirstRoute.get(route.routeId));
    else if (!absorbed.has(route.routeId)) routes.push(route);
  });
  // A joined route is listed at its first member's place.
  const model = context.routePartitionModel;
  return {
    ...model,
    routes,
    summary: {
      ...(model.summary || {}),
      routeCount: routes.length,
      sourceRouteCount: model.routes.length,
      joinedRouteCount: joinedByFirstRoute.size,
    },
    continuityJoined: true,
  };
}

// Puts the routes of one joined group end to end. Each joint joins exactly two
// ends, so a group without a loop is a simple chain.
function chainGroup(group, context) {
  const jointsByRoute = new Map(group.routes.map((route) => [route.routeId, []]));
  group.joints.forEach((row) => {
    const [a, b] = row.ends;
    jointsByRoute.get(a.routeId).push({ row, here: a, there: b });
    jointsByRoute.get(b.routeId).push({ row, here: b, there: a });
  });
  const starts = group.routes.filter((route) => jointsByRoute.get(route.routeId).length === 1);
  if (!starts.length) return null;
  const first = [...starts].sort((a, b) => a.routeId.localeCompare(b.routeId))[0];
  const firstJoint = jointsByRoute.get(first.routeId)[0];
  const firstFreeEnd = (first.nodes || []).find((node) => node.degree === 1
    && !near(node.positionMm, firstJoint.here.positionMm, context.toleranceMm));
  if (!firstFreeEnd) return null;

  const members = [];
  let route = first;
  let entering = firstFreeEnd.positionMm;
  let previousJoint = null;
  const seen = new Set();
  while (route && !seen.has(route.routeId)) {
    seen.add(route.routeId);
    const enteringChainage = endChainage(route, entering, context);
    const total = Number(route.totalLengthMm);
    if (!Number.isFinite(enteringChainage) || !Number.isFinite(total)) return null;
    const reversed = Math.abs(enteringChainage) > Math.abs(total - enteringChainage);
    members.push({ route, reversed, joinedVia: previousJoint });
    const next = jointsByRoute.get(route.routeId).find((link) => link.row !== previousJoint);
    if (!next) break;
    previousJoint = next.row;
    entering = next.there.positionMm;
    route = context.routeById.get(next.there.routeId);
  }
  if (members.length !== group.routes.length) return null;

  let offset = 0;
  const entityChainages = [];
  const nodes = [];
  const joints = [];
  members.forEach(({ route: member, reversed, joinedVia }) => {
    const total = Number(member.totalLengthMm);
    if (joinedVia) joints.push({ pointId: joinedVia.pointId || null, chainageMm: offset, positionMm: joinedVia.positionMm });
    member.entityChainages.forEach((row) => entityChainages.push(shiftChainage(row, reversed, total, offset)));
    member.nodes.forEach((node) => {
      const existing = nodes.find((other) => near(other.positionMm, node.positionMm, context.toleranceMm));
      if (existing) existing.degree += node.degree;
      else nodes.push({ ...node });
    });
    offset += total;
  });
  const routes = members.map((row) => row.route);
  return {
    routeId: `${routes[0].routeId}+${routes.length - 1}`,
    branchId: routes[0].branchId,
    branchIds: [...new Set(routes.map((row) => row.branchId))],
    lineKey: routes[0].lineKey,
    lineKeys: [...new Set(routes.map((row) => row.lineKey).filter(Boolean))],
    status: 'READY',
    blockers: [],
    nodes,
    edgeIds: routes.flatMap((row) => row.edgeIds),
    physicalEdgeIds: routes.flatMap((row) => row.physicalEdgeIds),
    entityChainages,
    totalLengthMm: offset,
    ...(routes.some((row) => row.attachedPointComponents?.length)
      ? { attachedPointComponents: routes.flatMap((row) => row.attachedPointComponents || []) }
      : {}),
    memberRouteIds: routes.map((row) => row.routeId),
    memberReversed: members.map((row) => row.reversed),
    joints,
  };
}

// Joints and branch-offs, expressed on the joined routes (raw positions, so a
// zero port tolerance still matches exactly).
function placeOnJoinedRoutes(points, joined, context) {
  const joinedByMember = new Map();
  joined.routes.forEach((route) => (route.memberRouteIds || [route.routeId])
    .forEach((routeId) => joinedByMember.set(routeId, route)));
  points.forEach((row) => {
    if (row.type === T.JOINT) {
      row.joinedRouteId = row.joinBlocked ? null : joinedByMember.get(row.ends[0].routeId)?.routeId || null;
      return;
    }
    if (row.type !== T.BRANCH_OFF) return;
    const branchRoute = joinedByMember.get(row.ends[0].routeId);
    const hostRoute = joinedByMember.get(row.hostRouteId);
    const hostRow = hostRoute?.entityChainages.find((entry) => entry.entityId === row.referenceId);
    row.joinedRouteId = branchRoute?.routeId || null;
    row.joinedHostRouteId = hostRoute?.routeId || null;
    row.branchEndChainageMm = branchRoute ? endChainage(branchRoute, row.ends[0].positionMm, context) : null;
    row.hostChainageMm = Number.isFinite(hostRow?.pointMm) ? hostRow.pointMm : null;
  });
}

/**
 * What is at each end of each joined route (START = chainage 0, END = its
 * length), for the thermal checks: a FREE end (blind, cap, plug, instrument,
 * valve), a NOZZLE, a model BOUNDARY, a BRANCH_OFF (held by its header), a
 * DEAD_END, or UNKNOWN. Joints are inside a joined route, so never its ends.
 */
function routeLineEnds(joined, finalPoints, context) {
  const toleranceMm = Math.max(context.toleranceMm, 0.01);
  const lookup = { ...context, toleranceMm };
  const result = {};
  joined.routes.forEach((route) => {
    const members = new Set(route.memberRouteIds || [route.routeId]);
    const total = Number(route.totalLengthMm);
    const ends = { START: null, END: null };
    finalPoints.forEach((point) => {
      if (point.type === T.JOINT && !point.joinBlocked) return;
      point.ends.forEach((end) => {
        if (!members.has(end.routeId)) return;
        const chainage = endChainage(route, end.positionMm, lookup);
        if (!Number.isFinite(chainage) || !Number.isFinite(total)) return;
        const side = Math.abs(chainage) <= Math.abs(total - chainage) ? 'START' : 'END';
        ends[side] = lineEndOf(point, end);
      });
    });
    result[route.routeId] = ends;
  });
  return result;
}

function lineEndOf(point, end) {
  const entityType = stringValue(end.endComponent?.entityType).toUpperCase() || null;
  let kind = 'UNKNOWN';
  if (point.type === T.MODEL_BOUNDARY) kind = 'BOUNDARY';
  else if (point.type === T.BRANCH_OFF) kind = 'BRANCH_OFF';
  else if (point.type === T.DEAD_END) kind = 'DEAD_END';
  else if (point.type === T.CLOSED_END) kind = entityType === 'NOZZ' ? 'NOZZLE' : 'FREE';
  return {
    pointId: point.pointId, type: point.type, kind, label: point.label, text: point.text, entityType,
    // Where the owner's line-end condition is saved (topology.lineEndConditions).
    key: lineEndKey(end),
    branchId: end.branchId ?? null,
    side: end.side ?? null,
    lineKey: end.lineKey ?? null,
    positionMm: end.positionMm ?? null,
    entityId: end.endComponent?.entityId ?? null,
  };
}

function endChainage(route, position, context) {
  for (const row of route.entityChainages) {
    const edge = context.edgeById.get(row.entityId);
    if (!edge || edge.pointComponent || edge.topologyCarrier || !(edge.lengthMm > 0)) continue;
    if (near(edge.startMm, position, context.toleranceMm)) return row.sourceStartChainageMm;
    if (near(edge.endMm, position, context.toleranceMm)) return row.sourceEndChainageMm;
  }
  return null;
}

function shiftChainage(row, reversed, total, offset) {
  const move = (value) => {
    if (!Number.isFinite(value)) return value ?? null;
    return offset + (reversed ? total - value : value);
  };
  if (!reversed) {
    return {
      ...row,
      startMm: move(row.startMm),
      endMm: move(row.endMm),
      sourceStartChainageMm: move(row.sourceStartChainageMm),
      sourceEndChainageMm: move(row.sourceEndChainageMm),
      pointMm: move(row.pointMm),
    };
  }
  return {
    ...row,
    startMm: move(row.endMm),
    endMm: move(row.startMm),
    sourceStartChainageMm: move(row.sourceStartChainageMm),
    sourceEndChainageMm: move(row.sourceEndChainageMm),
    pointMm: move(row.pointMm),
  };
}

// --- point records -----------------------------------------------------------

function point(type, ends, details = {}) {
  return {
    type,
    ends,
    positionMm: details.positionMm || (ends.length ? ends[0].positionMm : null),
    distanceMm: Number.isFinite(details.distanceMm) ? details.distanceMm : null,
    ...details,
  };
}

function finalizePoint(row) {
  const ends = (row.ends || []).map((end) => ({
    endId: end.endId,
    routeId: end.routeId,
    branchId: end.branchId,
    lineKey: end.lineKey,
    side: end.side,
    positionMm: roundPoint(end.positionMm),
    reference: end.reference,
    endComponent: end.primary,
  }));
  const branchIds = row.branchIds || [...new Set(ends.map((end) => end.branchId))];
  const lineKeys = row.lineKeys || [...new Set(ends.map((end) => end.lineKey).filter(Boolean))];
  const entityIds = row.entityIds || [...new Set(ends.map((end) => end.endComponent?.entityId).filter(Boolean))];
  const fingerprint = semanticHash({
    type: row.type,
    reason: row.reason || null,
    ends: ends.map((end) => [end.branchId, end.side, end.positionMm, end.endComponent?.entityId || null]).sort(compareArrays),
    routes: row.type === T.NO_SUPPORT ? [...row.routeIds].sort() : [],
    referenceId: row.referenceId || null,
  });
  const problem = PROBLEM_TYPES.has(row.type);
  const autoFixable = problem
    && [T.BROKEN_PIPE, T.BROKEN_JOINT, T.GAP].includes(row.type)
    && ends.length === 2
    && Number.isFinite(row.distanceMm)
    && row.distanceMm <= CONTINUITY_AUTO_FIX_GAP_MM;
  return {
    pointId: `continuity:${row.type}:${String(fingerprint).replace(/^[^:]*:/u, '').slice(0, 16)}`,
    type: row.type,
    problem,
    label: labelFor(row),
    text: row.text || '',
    reason: row.reason || null,
    evidence: row.evidence || null,
    positionMm: row.positionMm ? roundPoint(row.positionMm) : null,
    distanceMm: Number.isFinite(row.distanceMm) ? Math.round(row.distanceMm * 10) / 10 : null,
    ends,
    endCount: ends.length,
    branchIds,
    lineKeys,
    entityIds,
    routeIds: row.routeIds || [...new Set(ends.map((end) => end.routeId))],
    referenceId: row.referenceId || null,
    fittingType: row.fittingType || null,
    hostRouteId: row.hostRouteId || null,
    joinedRouteId: row.joinedRouteId || null,
    joinedHostRouteId: row.joinedHostRouteId || null,
    branchEndChainageMm: Number.isFinite(row.branchEndChainageMm) ? row.branchEndChainageMm : null,
    hostChainageMm: Number.isFinite(row.hostChainageMm) ? row.hostChainageMm : null,
    joinBlocked: Boolean(row.joinBlocked),
    fix: problem ? (autoFixable ? 'AUTO_JOIN' : 'IN_3D') : null,
    fingerprint,
  };
}

function labelFor(row) {
  if (row.labelOverride) return row.labelOverride;
  const gap = Number.isFinite(row.distanceMm) ? ` ${mm(row.distanceMm)}` : '';
  switch (row.type) {
    case T.JOINT: return 'Joined';
    case T.BRANCH_OFF: return 'Branch-off';
    case T.MODEL_BOUNDARY: return 'Boundary';
    case T.CLOSED_END: return 'Closed';
    case T.BROKEN_PIPE: return `Broken – gap${gap}`;
    case T.BROKEN_JOINT: return `Gap${gap}`;
    case T.GAP: return `Gap${gap}`;
    case T.BRANCH_NOT_AT_TEE: return 'Branch not at tee';
    case T.DEAD_END: return 'Dead end';
    case T.NO_SUPPORT: return 'No support';
    default: return 'Check';
  }
}

// Every open pipe end the Run sees gets exactly one point (fail closed).
function assertEveryEndClassified(ends, points) {
  const seen = new Map();
  points.forEach((row) => row.ends.forEach((end) => seen.set(end.endId, (seen.get(end.endId) || 0) + 1)));
  const missing = ends.filter((end) => !seen.has(end.endId)).map((end) => end.endId);
  const doubled = [...seen].filter(([, count]) => count > 1).map(([endId]) => endId);
  if (missing.length || doubled.length) {
    const error = new Error(`Continuity check failed its own count: ${missing.length} pipe end(s) not classified, ${doubled.length} classified twice.`);
    error.code = 'CONTINUITY_CHECK_INCOMPLETE';
    error.details = { missing, doubled };
    throw error;
  }
}

function countByType(points) {
  const counts = Object.fromEntries(Object.values(T).map((type) => [type, 0]));
  points.forEach((row) => { counts[row.type] += 1; });
  return counts;
}

function comparePoints(a, b) {
  return Number(b.problem) - Number(a.problem) || a.type.localeCompare(b.type) || a.pointId.localeCompare(b.pointId);
}

function compareArrays(a, b) {
  return JSON.stringify(a).localeCompare(JSON.stringify(b));
}

// --- words -------------------------------------------------------------------

// "the end of branch B3 (line S8810101)"
function branchWords(end) {
  const line = end.lineKey ? ` (line ${end.lineKey})` : '';
  const side = end.side === 'HEAD' ? 'the start of ' : end.side === 'TAIL' ? 'the end of ' : 'a pipe end in ';
  return `${side}${shortBranch(end.branchId)}${line}`;
}

function capitalized(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function withArticle(word) {
  return `${/^[aeiou]/iu.test(word) ? 'an' : 'a'} ${word}`;
}

export function shortBranch(branchId) {
  const text = stringValue(branchId);
  const last = text.split('/').filter(Boolean).pop();
  return last ? `branch ${last}` : 'branch';
}

function componentWord(component) {
  const type = stringValue(component?.entityType).toUpperCase();
  return COMPONENT_WORDS[type] || (type ? type.toLowerCase() : 'part');
}

function firstOf(end, types) {
  return end.components.find((row) => types.has(row.entityType)) || end.primary;
}

function mm(value) {
  if (!Number.isFinite(value)) return '? mm';
  if (value >= 1000) return `${(value / 1000).toFixed(1)} m`;
  return `${Math.round(value)} mm`;
}

// --- geometry ----------------------------------------------------------------

function branchBoreMm(branch) {
  const values = [
    branch?.properties?.geometry?.boreMm,
    parseMm(branch?.properties?.attributes?.HBOR),
    parseMm(branch?.properties?.attributes?.TBOR),
    branch?.boreMm,
  ].map(Number).filter((value) => Number.isFinite(value) && value > 0);
  return values.length ? Math.max(...values) : null;
}

function parseMm(value) {
  const match = /^\s*([0-9]+(?:\.[0-9]+)?)\s*mm\s*$/iu.exec(String(value ?? ''));
  return match ? Number(match[1]) : null;
}

function fittingCentre(entity) {
  const geometry = entity?.properties?.geometry || {};
  if (isPoint(geometry.center)) return geometry.center;
  if (isPoint(geometry.start) && isPoint(geometry.end)) return midpoint(geometry.start, geometry.end);
  return isPoint(geometry.start) ? geometry.start : null;
}

function entityPoints(entity) {
  const geometry = entity?.properties?.geometry || {};
  return [geometry.start, geometry.end, geometry.center].filter(isPoint);
}

function pointValue(value) {
  let candidate = value;
  if (typeof value === 'string') {
    try { candidate = JSON.parse(value); } catch { return null; }
  }
  return isPoint(candidate) ? { x: Number(candidate.x), y: Number(candidate.y), z: Number(candidate.z) } : null;
}

function isPoint(value) {
  return Boolean(value) && [value.x, value.y, value.z].every((row) => Number.isFinite(Number(row)));
}

function near(a, b, toleranceMm) {
  return isPoint(a) && isPoint(b) && distance(a, b) <= toleranceMm + 1e-9;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 };
}

function roundPoint(p) {
  return p ? { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, z: Math.round((p.z || 0) * 1000) / 1000 } : null;
}

function projectToSegment(p, a, b) {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: (b.z || 0) - (a.z || 0) };
  const length2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  if (!length2) return { distanceMm: distance(p, a), ratio: 0 };
  const raw = ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + ((p.z || 0) - (a.z || 0)) * ab.z) / length2;
  const ratio = Math.max(0, Math.min(1, raw));
  const q = { x: a.x + ab.x * ratio, y: a.y + ab.y * ratio, z: (a.z || 0) + ab.z * ratio };
  return { distanceMm: distance(p, q), ratio };
}
