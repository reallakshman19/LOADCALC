import { semanticHash } from '../../core/shared-piping-model/canonical-json.js';
import { freezeDeep, stringValue } from '../dataset-utils.js';
import {
  EMPIRICAL_COMPONENT_COG_CLASSIFICATION,
  auditEmpiricalComponentLoadAuthority,
} from './empirical-component-load-authority.js';
import { projectDataEntry, projectDataValue, validateProjectDataProfile } from '../project-data/project-data-contract.js';
import {
  createConfiguredDefaultUsageLedger,
} from '../project-data/non-fea-field-registry.js';
import {
  allocateSupportPointLoad,
  allocateSupportUniformLoad,
  evaluateSupportLoadAccounting,
} from './support-load-static-accounting.js';
import { THREE_MOMENT_LIFTOFF_V1, solveContinuousSpan } from '../../core/empirical-continuous-span/index.js';

export const SUPPORT_LOAD_DISTRIBUTION_SCHEMA = 'support-load-distribution/v3';
export const SUPPORT_LOAD_DISTRIBUTION_COG_SCHEMA = 'support-load-distribution/v4';
export const EMPIRICAL_LOAD_METHOD = 'CHAINAGE_TRIBUTARY_SPAN_V2';
export const EMPIRICAL_LOAD_COG_METHOD = 'CHAINAGE_TRIBUTARY_SPAN_V3_COG';
// Option B (owner-approved as empirical, 2026-11-26): three-moment hand calc
// with one-way (lift-off) supports, per route, along the route's horizontal
// (plan) length. Same inputs as V2; only the span statics differ.
export const EMPIRICAL_LOAD_THREE_MOMENT_METHOD = 'CONTINUOUS_SPAN_THREE_MOMENT_V1';
export const EMPIRICAL_SUPPORT_LOAD_METHODS = Object.freeze([
  EMPIRICAL_LOAD_METHOD,
  EMPIRICAL_LOAD_COG_METHOD,
  EMPIRICAL_LOAD_THREE_MOMENT_METHOD,
]);
const THREE_MOMENT_SPAN_MODEL = 'THREE_MOMENT_LIFTOFF_PLAN_LENGTH';

const FLUID_COMPOSITION_RULE = 'BULK_DENSITY=AUTHORIZED_RAW_DENSITY*GOVERNED_FILL_FRACTION';
const COMPONENT_MASS_COMPOSITION_RULE = 'ONE_DRY_MASS_POLICY_PER_PHYSICAL_COMPONENT';
const COMPONENT_CONTENT_COMPOSITION_RULE = 'COMPONENT_CASE_MASS=DRY_POINT_MASS+OPTIONAL_AUTHORIZED_CONTAINED_FLUID';
const FATAL_EXCLUSION_CODES = new Set([
  'INVALID_PIPE_SECTION',
  'INVALID_PIPE_INSIDE_DIAMETER',
  'MISSING_ROUTE_CHAINAGE',
  'MISSING_QUALIFIED_CASE_MASS',
  'INVALID_COMPONENT_CONTENT_MASS',
  'UNAPPROVED_COMPONENT_CONTENT_MASS',
  'UNAUTHORIZED_COMPONENT_CONTENT_MASS',
  'EMPIRICAL_COMPONENT_LOAD_AUTHORITY_RECORD_MISSING',
  'EMPIRICAL_COMPONENT_LOAD_AUTHORITY_BLOCKED',
  'EMPIRICAL_COMPONENT_COG_CHAINAGE_INVALID',
  'EMPIRICAL_COMPONENT_COG_OFF_ROUTE',
  'EMPIRICAL_COMPONENT_COG_ROUTE_AMBIGUOUS',
  'EMPIRICAL_COMPONENT_COG_INVALID',
  'EMPIRICAL_COMPONENT_COG_UNIT_UNSUPPORTED',
  'EMPIRICAL_COMPONENT_EXPLICIT_MOMENT_INVALID',
  'EMPIRICAL_COMPONENT_EXPLICIT_MOMENT_UNSUPPORTED',
  'EMPIRICAL_COMPONENT_ROUTE_MISSING',
  'EMPIRICAL_COMPONENT_ROUTE_AMBIGUOUS',
  'EMPIRICAL_COMPONENT_LOAD_IDENTITY_MISSING',
]);

const supportLoadPerformanceMetrics = {
  executionIndexBuilds: 0,
  entityIndexEntries: 0,
  edgeIndexEntries: 0,
  routeChainageIndexBuilds: 0,
  routeChainageIndexEntries: 0,
  supportProjectionBuilds: 0,
  baseMassArtifactBuilds: 0,
  baseMassComputations: 0,
  caseMassCompositions: 0,
  fluidMassComputations: 0,
  caseEvaluations: 0,
  routeCaseEvaluations: 0,
  contributorIndexWrites: 0,
};

export function getSupportLoadPerformanceMetrics() {
  return { ...supportLoadPerformanceMetrics };
}

export function resetSupportLoadPerformanceMetrics() {
  Object.keys(supportLoadPerformanceMetrics).forEach((key) => {
    supportLoadPerformanceMetrics[key] = 0;
  });
}

/**
 * Calculates vertical gravity reactions by route. Known loads are never
 * discarded merely because the route has fewer than two qualified vertical
 * supports: overhangs retain their force plus signed cantilever/member-transfer
 * moment, and zero-support loads remain explicit unallocated force/first moment.
 * Missing defaultable inputs remain visible exceptions. Invalid geometry,
 * unresolved application-point authority, and failed accounting remain fail-closed.
 */
export function calculateSupportLoadDistribution(input) {
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_SCHEMA,
    method: EMPIRICAL_LOAD_METHOD,
    componentLoadAuthorityAudit: null,
  });
}

/**
 * Separately versioned CoG-aware calculation seam. Only exact, qualified,
 * on-route component CoG chainage is consumed. Off-route/ambiguous CoG and
 * positive explicit moments remain fail-closed and are never converted into
 * vertical reactions.
 */
export function calculateSupportLoadDistributionWithComponentCog(input) {
  assertInput(input);
  const componentLoadAuthorityAudit = auditEmpiricalComponentLoadAuthority({
    dataset: input.dataset,
    profile: input.profile,
    routePartitionModel: input.routePartitionModel,
  });
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_COG_SCHEMA,
    method: EMPIRICAL_LOAD_COG_METHOD,
    componentLoadAuthorityAudit,
  });
}

/**
 * Low-level non-authorizing seam for callers that already hold exact
 * per-entity/per-case mass authority. It changes only mass acquisition and the
 * Project Data requirement set; gravity, route/support projection, allocation,
 * first-moment accounting and equilibrium use the same implementation below.
 */
export function calculateSupportLoadDistributionFromQualifiedCaseMasses(
  input,
  qualifiedCaseMasses,
) {
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_SCHEMA,
    method: EMPIRICAL_LOAD_METHOD,
    componentLoadAuthorityAudit: null,
    profileWorkflow: 'loadCalcProjectBasis',
    qualifiedCaseMassByKey: normalizeQualifiedCaseMasses(qualifiedCaseMasses),
  });
}

/**
 * Three-moment (Option B) counterpart of calculateSupportLoadDistribution.
 * Mass, application points and Project Data are exactly V2's.
 */
export function calculateSupportLoadDistributionThreeMoment(input) {
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_SCHEMA,
    method: EMPIRICAL_LOAD_THREE_MOMENT_METHOD,
    componentLoadAuthorityAudit: null,
    spanModel: THREE_MOMENT_SPAN_MODEL,
  });
}

/** Three-moment counterpart of the non-authorizing qualified-case-mass seam. */
export function calculateSupportLoadDistributionThreeMomentFromQualifiedCaseMasses(
  input,
  qualifiedCaseMasses,
) {
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_SCHEMA,
    method: EMPIRICAL_LOAD_THREE_MOMENT_METHOD,
    componentLoadAuthorityAudit: null,
    profileWorkflow: 'loadCalcProjectBasis',
    qualifiedCaseMassByKey: normalizeQualifiedCaseMasses(qualifiedCaseMasses),
    spanModel: THREE_MOMENT_SPAN_MODEL,
  });
}

/** One dispatch point for every caller that holds a selected method ID. */
export function calculateSupportLoadDistributionForMethod(method, input) {
  if (method === EMPIRICAL_LOAD_METHOD) return calculateSupportLoadDistribution(input);
  if (method === EMPIRICAL_LOAD_COG_METHOD) return calculateSupportLoadDistributionWithComponentCog(input);
  if (method === EMPIRICAL_LOAD_THREE_MOMENT_METHOD) return calculateSupportLoadDistributionThreeMoment(input);
  throw new RangeError(`Unsupported support-load method: ${method}.`);
}

export function calculateSupportLoadDistributionFromQualifiedCaseMassesForMethod(
  method,
  input,
  qualifiedCaseMasses,
) {
  if (method === EMPIRICAL_LOAD_METHOD) {
    return calculateSupportLoadDistributionFromQualifiedCaseMasses(input, qualifiedCaseMasses);
  }
  if (method === EMPIRICAL_LOAD_COG_METHOD) {
    return calculateSupportLoadDistributionWithComponentCogFromQualifiedCaseMasses(input, qualifiedCaseMasses);
  }
  if (method === EMPIRICAL_LOAD_THREE_MOMENT_METHOD) {
    return calculateSupportLoadDistributionThreeMomentFromQualifiedCaseMasses(input, qualifiedCaseMasses);
  }
  throw new RangeError(`Unsupported support-load method: ${method}.`);
}

/** CoG-aware counterpart of the non-authorizing qualified-case-mass seam. */
export function calculateSupportLoadDistributionWithComponentCogFromQualifiedCaseMasses(
  input,
  qualifiedCaseMasses,
) {
  assertInput(input);
  const componentLoadAuthorityAudit = auditEmpiricalComponentLoadAuthority({
    dataset: input.dataset,
    profile: input.profile,
    routePartitionModel: input.routePartitionModel,
  });
  return calculateDistribution(input, {
    schema: SUPPORT_LOAD_DISTRIBUTION_COG_SCHEMA,
    method: EMPIRICAL_LOAD_COG_METHOD,
    componentLoadAuthorityAudit,
    profileWorkflow: 'loadCalcProjectBasis',
    qualifiedCaseMassByKey: normalizeQualifiedCaseMasses(qualifiedCaseMasses),
  });
}

function calculateDistribution(input, configuration) {
  assertInput(input);
  const activeHashes = masterHashes(input.masterData, input.dataset);
  const profileAudit = validateProjectDataProfile(
    input.profile,
    configuration.profileWorkflow || 'loads',
    activeHashes,
  );
  const topologyAudit = validateProjectDataProfile(input.profile, 'topology', activeHashes);
  const globalBlockers = [...profileAudit.errors, ...topologyAudit.errors];
  const caseIds = projectDataValue(input.profile, 'loadCalculation.activeLoadCases') || [];
  const componentAuthorityById = new Map(
    (configuration.componentLoadAuthorityAudit?.records || [])
      .map((record) => [record.entityId, record]),
  );
  const execution = {
    ...configuration,
    componentAuthorityById,
    ...buildExecutionIndex(input, globalBlockers, caseIds.length > 0, configuration),
  };
  const cases = caseIds.map((caseId) => calculateCase(
    String(caseId),
    input,
    globalBlockers,
    execution,
  ));
  const sourceHash = input.dataset.sourceSha256 || null;
  const configuredDefaultUsageLedger = buildConfiguredDefaultUsageLedger(input.profile, cases);
  const base = {
    schema: configuration.schema,
    method: configuration.method,
    ...(configuration.spanModel ? { spanModel: configuration.spanModel } : {}),
    datasetId: input.dataset.datasetId,
    datasetVersion: input.dataset.version || null,
    hashes: {
      dataset: sourceHash,
      masters: activeHashes,
      projectDataProfile: semanticHash(input.profile),
      supportSiteModel: semanticHash(input.supportSiteModel),
      routePartitionModel: semanticHash(input.routePartitionModel),
    },
    sourceAxisBasis: 'Z_UP',
    verticalForceConvention: 'positive reaction opposes source-axis gravity',
    status: aggregateDistributionStatus(cases),
    loadCases: cases,
    configuredDefaultUsageLedger,
    freshness: {
      status: 'CURRENT',
      datasetId: input.dataset.datasetId,
      datasetVersion: input.dataset.version || null,
    },
  };
  if (!configuration.componentLoadAuthorityAudit) return freezeDeep(base);
  return freezeDeep({
    ...base,
    baseMethod: EMPIRICAL_LOAD_METHOD,
    componentLoadAuthority: {
      schema: configuration.componentLoadAuthorityAudit.schema,
      status: configuration.componentLoadAuthorityAudit.status,
      semanticHash: configuration.componentLoadAuthorityAudit.semanticHash,
      summary: configuration.componentLoadAuthorityAudit.summary,
    },
  });
}

function buildExecutionIndex(input, globalBlockers, hasActiveCases, configuration) {
  supportLoadPerformanceMetrics.executionIndexBuilds += 1;
  const entityById = new Map(input.dataset.entities.map((entity) => [entity.entityId, entity]));
  supportLoadPerformanceMetrics.entityIndexEntries += input.dataset.entities.length;
  const edgeById = new Map(input.routePartitionModel.edges.map((edge) => [edge.entityId, edge]));
  supportLoadPerformanceMetrics.edgeIndexEntries += input.routePartitionModel.edges.length;
  const routeById = new Map();
  const baseMassByEntityId = new Map();
  const usesQualifiedCaseMasses = configuration.qualifiedCaseMassByKey instanceof Map;
  if (globalBlockers.length === 0 && hasActiveCases && !usesQualifiedCaseMasses) {
    supportLoadPerformanceMetrics.baseMassArtifactBuilds += 1;
  }

  input.routePartitionModel.routes.forEach((route) => {
    const chainageByEntityId = new Map(
      route.entityChainages.map((row) => [row.entityId, row]),
    );
    supportLoadPerformanceMetrics.routeChainageIndexBuilds += 1;
    supportLoadPerformanceMetrics.routeChainageIndexEntries += route.entityChainages.length;
    let supports = null;
    if (globalBlockers.length === 0 && route.status === 'READY') {
      supports = routeSupports(route, input.supportSiteModel, edgeById, input.profile);
      supportLoadPerformanceMetrics.supportProjectionBuilds += 1;
      if (hasActiveCases && !usesQualifiedCaseMasses) {
        route.physicalEdgeIds.forEach((entityId) => {
          const entity = entityById.get(entityId);
          const edge = edgeById.get(entityId);
          const chainage = chainageByEntityId.get(entityId);
          if (!entity || !edge || !chainage || !Number.isFinite(chainage.pointMm)) return;
          if (baseMassByEntityId.has(entityId)) return;
          baseMassByEntityId.set(entityId, resolveBaseMass(entity, edge, input.profile));
          supportLoadPerformanceMetrics.baseMassComputations += 1;
        });
      }
    }
    routeById.set(route.routeId, { chainageByEntityId, supports, branchTransfers: [], toPlanMm: null });
  });
  if (Array.isArray(input.continuityBranchOffs)) {
    attachContinuityBranchTransfers(input.routePartitionModel.routes, routeById, input.continuityBranchOffs);
  } else {
    attachBranchTransfers(input.routePartitionModel.routes, routeById, entityById, edgeById);
  }
  if (configuration.spanModel) {
    input.routePartitionModel.routes.forEach((route) => {
      const entry = routeById.get(route.routeId);
      if (!Array.isArray(entry.supports)) return;
      entry.toPlanMm = routePlanLengthMap(route, edgeById);
      entry.supports = entry.supports.map((support) => ({ ...support, planMm: entry.toPlanMm(support.chainageMm) }));
    });
  }

  return { entityById, edgeById, routeById, baseMassByEntityId };
}

/**
 * Maps route chainage (length along the pipe) to plan length: the running
 * horizontal distance along the route. Vertical bending spans are horizontal,
 * so a vertical riser has zero span length: its weight acts as a point load
 * where it meets the horizontal run, and a support on it acts at that point.
 * Each straight edge (or elbow) scales by the horizontal share of its chord, so
 * horizontal pipe and horizontal elbows keep their chainage length.
 */
function routePlanLengthMap(route, edgeById) {
  const segments = route.entityChainages.flatMap((row) => {
    const edge = edgeById.get(row.entityId);
    if (!edge || edge.pointComponent || edge.topologyCarrier || !(edge.lengthMm > 0)) return [];
    if (!Number.isFinite(row.startMm) || !Number.isFinite(row.endMm) || !(row.endMm > row.startMm)) return [];
    const start = edge.startMm;
    const end = edge.endMm;
    const chord = start && end ? Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) : 0;
    const ratio = chord > 0 ? Math.hypot(end.x - start.x, end.y - start.y) / chord : 1;
    return [{ startMm: row.startMm, endMm: row.endMm, ratio }];
  }).sort((left, right) => left.startMm - right.startMm);
  let planMm = 0;
  let lastMm = segments.length ? segments[0].startMm : 0;
  const rows = segments.map((segment) => {
    planMm += Math.max(0, segment.startMm - lastMm);
    const row = { ...segment, planStartMm: planMm };
    planMm += (segment.endMm - segment.startMm) * segment.ratio;
    lastMm = Math.max(lastMm, segment.endMm);
    return row;
  });
  return (chainageMm) => {
    let previous = null;
    for (const row of rows) {
      if (chainageMm < row.startMm) break;
      if (chainageMm <= row.endMm) return row.planStartMm + (chainageMm - row.startMm) * row.ratio;
      previous = row;
    }
    if (!previous) return rows.length ? rows[0].planStartMm - (rows[0].startMm - chainageMm) : chainageMm;
    // In a gap or past the last edge: count it as horizontal length.
    return previous.planStartMm + (previous.endMm - previous.startMm) * previous.ratio + (chainageMm - previous.endMm);
  };
}

/**
 * A branch route with no bearing support of its own (e.g. a small instrument
 * or drain branch on an olet) hangs from the pipe its head references. The
 * source names that fitting explicitly (BRANCH HREF). Such a route gets one
 * virtual support at its head; its reaction is then applied to the host route
 * as a point load at the HREF fitting. Only hosts with real supports qualify.
 */
function attachBranchTransfers(routes, routeById, entityById, edgeById) {
  for (const route of routes) {
    const entry = routeById.get(route.routeId);
    if (!Array.isArray(entry?.supports) || entry.supports.length > 0) continue;
    const branch = entityById.get(route.branchId);
    const attributes = branch?.properties?.attributes || {};
    const hrefEntityId = stringValue(attributes.HREF);
    const headPoint = pointValue(attributes.HPOS);
    if (!hrefEntityId || !headPoint) continue;
    const host = routes.find((candidate) => candidate !== route
      && candidate.status === 'READY'
      && routeById.get(candidate.routeId)?.supports?.length > 0
      && routeById.get(candidate.routeId).chainageByEntityId.has(hrefEntityId));
    if (!host) continue;
    const hostChainageMm = routeById.get(host.routeId).chainageByEntityId.get(hrefEntityId).pointMm;
    const headChainageMm = routeEndChainage(route, entry, edgeById, headPoint);
    if (!Number.isFinite(hostChainageMm) || !Number.isFinite(headChainageMm)) continue;
    const virtualSiteId = `branch-connection:${route.routeId}`;
    entry.supports = [{ siteId: virtualSiteId, chainageMm: headChainageMm, virtual: true }];
    entry.branchTransfers = [{
      virtualSiteId,
      hostRouteId: host.routeId,
      hostChainageMm,
      hrefEntityId,
      headChainageMm,
      transferEntityId: `BRANCH_TRANSFER:${route.branchId}`,
    }];
  }
}

/**
 * Continuity (joins on): every branch-off the continuity check confirmed is
 * held by its header at the tee or olet, with or without supports of its own.
 * The branch end gets a two-way virtual support (a tee takes up and down
 * load); its reaction is applied to the header at the fitting. A real support
 * already at that end holds it instead.
 */
function attachContinuityBranchTransfers(routes, routeById, branchOffs) {
  const routeIds = new Set(routes.map((route) => route.routeId));
  for (const branchOff of branchOffs) {
    const entry = routeById.get(branchOff.branchRouteId);
    const hostEntry = routeById.get(branchOff.hostRouteId);
    if (!Array.isArray(entry?.supports) || !Array.isArray(hostEntry?.supports)
        || !routeIds.has(branchOff.hostRouteId) || branchOff.hostRouteId === branchOff.branchRouteId
        || !Number.isFinite(branchOff.branchEndChainageMm) || !Number.isFinite(branchOff.hostChainageMm)) {
      continue;
    }
    if (entry.supports.some((support) => !support.virtual
        && Math.abs(support.chainageMm - branchOff.branchEndChainageMm) <= 1)) continue;
    const virtualSiteId = `branch-connection:${branchOff.branchRouteId}@${branchOff.pointId}`;
    entry.supports = [...entry.supports, {
      siteId: virtualSiteId,
      chainageMm: branchOff.branchEndChainageMm,
      virtual: true,
      twoWay: true,
    }].sort((left, right) => left.chainageMm - right.chainageMm);
    entry.branchTransfers.push({
      virtualSiteId,
      hostRouteId: branchOff.hostRouteId,
      hostChainageMm: branchOff.hostChainageMm,
      hrefEntityId: branchOff.fittingEntityId,
      headChainageMm: branchOff.branchEndChainageMm,
      transferEntityId: `BRANCH_TRANSFER:${virtualSiteId}`,
      continuityPointId: branchOff.pointId,
    });
  }
}

/**
 * Routes in working order: every branch before the pipe it hangs from, so a
 * header is solved once with all its branch loads (and a branch on a branch
 * passes its load on). Returns null when branches hang from each other in a
 * loop.
 */
function transferOrder(routes, execution) {
  const branchesOf = new Map(routes.map((route) => [route.routeId, []]));
  routes.forEach((route) => {
    (execution.routeById.get(route.routeId)?.branchTransfers || []).forEach((transfer) => {
      branchesOf.get(transfer.hostRouteId)?.push(route);
    });
  });
  const order = [];
  const done = new Set();
  const visiting = new Set();
  let loop = false;
  const visit = (route) => {
    if (done.has(route.routeId) || loop) return;
    if (visiting.has(route.routeId)) { loop = true; return; }
    visiting.add(route.routeId);
    branchesOf.get(route.routeId).forEach(visit);
    visiting.delete(route.routeId);
    done.add(route.routeId);
    order.push(route);
  };
  routes.forEach(visit);
  return loop ? null : order;
}

// Chainage of the route end nearest the branch head position.
function routeEndChainage(route, entry, edgeById, point) {
  let best = null;
  for (const entityId of route.edgeIds) {
    const edge = edgeById.get(entityId);
    const row = entry.chainageByEntityId.get(entityId);
    if (!edge || !row || edge.pointComponent || edge.topologyCarrier) continue;
    const ends = [[edge.startMm, row.sourceStartChainageMm], [edge.endMm, row.sourceEndChainageMm]];
    for (const [end, chainageMm] of ends) {
      const distance = Math.hypot(end.x - point.x, end.y - point.y, end.z - point.z);
      if (Number.isFinite(chainageMm) && (!best || distance < best.distance)) best = { distance, chainageMm };
    }
  }
  return best ? best.chainageMm : null;
}

function pointValue(value) {
  const point = typeof value === 'string' ? safeJson(value) : value;
  return point && [point.x, point.y, point.z].every(Number.isFinite) ? point : null;
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function calculateCase(caseId, input, globalBlockers, execution) {
  supportLoadPerformanceMetrics.caseEvaluations += 1;
  const state = createCaseState(caseId, globalBlockers);
  if (globalBlockers.length === 0) {
    // Every branch before the pipe it hangs from, so each host route is solved
    // once with all its branch loads included (a continuous span is not
    // superposable after lift-off has been decided); the lever rule gives the
    // same shares in this order.
    const routes = transferOrder(input.routePartitionModel.routes, execution);
    if (!routes) {
      state.blockers.push({ code: 'BRANCH_TRANSFER_LOOP', message: 'Branches hang from each other in a loop; the Run cannot order them.' });
    } else {
      const pendingByHost = new Map();
      routes.forEach((route) => {
        calculateRoute(route, input, state, execution, pendingByHost.get(route.routeId) || []);
        (execution.routeById.get(route.routeId)?.branchTransfers || []).forEach((transfer) => {
          const pending = releaseBranchTransfer(route, transfer, input, state);
          if (pending) pendingByHost.set(pending.host.routeId, [...(pendingByHost.get(pending.host.routeId) || []), pending]);
        });
      });
    }
  }
  const equilibrium = globalBlockers.length
    ? blockedEquilibrium()
    : equilibriumCheck(state, input.profile);
  if (globalBlockers.length === 0 && !equilibrium.passed) {
    state.blockers.push(...equilibrium.blockers);
  }
  const status = caseStatus(state, globalBlockers);
  return freezeDeep({
    loadCaseId: caseId,
    status,
    verticalForceUnit: 'N',
    supportResults: supportResults(input.supportSiteModel, state, status),
    contributionLedger: state.ledger,
    exceptionLedger: dedupeRows(state.exceptions),
    excludedInputs: state.excludedInputs,
    blockers: dedupeRows(state.blockers),
    equilibrium,
    completenessAudit: completenessAudit(state, status),
  });
}

function calculateRoute(route, input, state, execution, branchLoads = []) {
  supportLoadPerformanceMetrics.routeCaseEvaluations += 1;
  if (route.status !== 'READY') {
    state.blockers.push(...route.blockers.map((row) => ({ ...row, routeId: route.routeId })));
    return;
  }
  const routeExecution = execution.routeById.get(route.routeId);
  if (!routeExecution) throw new Error(`Missing support-load execution index for route ${route.routeId}.`);
  const supports = routeExecution.supports;
  if (!Array.isArray(supports)) throw new Error(`Missing qualified support projection for READY route ${route.routeId}.`);

  // Pass 1: every qualified load on the route (exclusions recorded as before).
  const items = [];
  route.physicalEdgeIds.forEach((entityId) => {
    const entity = execution.entityById.get(entityId);
    const edge = execution.edgeById.get(entityId);
    const chainage = routeExecution.chainageByEntityId.get(entityId);
    if (!entity || !edge || !chainage || !Number.isFinite(chainage.pointMm)) {
      state.excludedInputs.push({ code: 'MISSING_ROUTE_CHAINAGE', routeId: route.routeId, entityId });
      return;
    }
    const mass = execution.qualifiedCaseMassByKey instanceof Map
      ? resolveQualifiedCaseMass(execution.qualifiedCaseMassByKey, entityId, state.caseId)
      : resolveLegacyCaseMass(execution, entity, edge, state.caseId, input.profile);
    const application = resolveApplicationPoint(entity, chainage, execution);
    if (!mass.qualified) {
      state.excludedInputs.push({ ...mass.exclusion, routeId: route.routeId, entityId });
    }
    if (!application.qualified) {
      state.excludedInputs.push(...application.exclusions.map((exclusion) => ({
        ...exclusion,
        routeId: route.routeId,
        entityId,
      })));
    }
    if (!mass.qualified || !application.qualified) return;

    const forceN = mass.massKg
      * projectDataValue(input.profile, 'loadCalculation.gravityMPerS2')
      * projectDataValue(input.profile, 'loadCalculation.loadFactor');
    items.push({
      entity,
      chainage,
      application,
      mass,
      forceN,
      distributed: edge.entityType === 'PIPE' && edge.lengthMm > 0,
    });
  });
  items.push(...branchLoads.map((pending) => pending.item));

  if (execution.spanModel && calculateRouteContinuousSpan(route, state, routeExecution, items)) return;
  items.forEach((item) => {
    const accounting = item.distributed
      ? allocateSupportUniformLoad({ startMm: item.chainage.startMm, endMm: item.chainage.endMm, forceN: item.forceN, supports })
      : allocateSupportPointLoad({ chainageMm: item.application.chainageMm, forceN: item.forceN, supports });
    recordContribution(state, route, item.entity, item.chainage, item.application, item.mass, item.forceN, accounting);
  });
}

/**
 * Option B for one route: solve the three-moment equation once for all loads,
 * along plan length, with lift-off; then record each load's exact share. The
 * solve is linear for the final set of bearing supports, so the per-load
 * shares sum to the route total. Returns false (caller uses the V2 lever rule)
 * when the route has fewer than two bearing stations, where three-moment
 * continuity adds nothing and V2 keeps its overhang-moment bookkeeping.
 */
function calculateRouteContinuousSpan(route, state, routeExecution, items) {
  const supports = routeExecution.supports;
  const toPlanMm = routeExecution.toPlanMm;
  const loads = items.map((item) => (item.distributed
    ? { startMm: toPlanMm(item.chainage.startMm), endMm: toPlanMm(item.chainage.endMm), forceN: item.forceN }
    : { chainageMm: toPlanMm(item.application.chainageMm), forceN: item.forceN }));
  const solved = solveContinuousSpan({
    supports: supports.map((support) => ({ siteId: support.siteId, chainageMm: support.planMm, twoWay: support.twoWay === true })),
    loads,
    method: THREE_MOMENT_LIFTOFF_V1,
  });
  if (solved.status !== 'RESOLVED') {
    if (supports.length >= 2) {
      state.exceptions.push({
        code: 'CONTINUOUS_SPAN_UNRESOLVED_TRIBUTARY_FALLBACK',
        routeId: route.routeId,
        continuousSpanStatus: solved.status,
        releasedSiteIds: solved.releasedSiteIds,
      });
    }
    return false;
  }

  const chainageBySite = new Map(supports.map((support) => [support.siteId, support.chainageMm]));
  const routeState = routeAccountingState(state, route.routeId);
  routeState.momentReference = 'ROUTE_PLAN_LENGTH_ORIGIN';
  solved.releasedSiteIds.forEach((siteId) => state.exceptions.push({
    code: 'SUPPORT_LIFTOFF_RELEASED',
    routeId: route.routeId,
    supportSiteId: siteId,
    supportChainageMm: chainageBySite.get(siteId),
  }));
  items.forEach((item, index) => {
    const shares = solved.contributions[index].reactionsBySiteId;
    const allocations = supports
      .filter((support) => shares[support.siteId] !== 0)
      .map((support) => ({
        siteId: support.siteId,
        verticalForceN: shares[support.siteId],
        chainageMm: support.chainageMm,
        planMm: solved.stationChainageBySiteId[support.siteId],
      }));
    const accounting = {
      disposition: 'CONTINUOUS_SPAN_RESOLVED',
      allocations,
      boundaryTransfers: [],
      unallocated: [],
    };
    const momentBasis = {
      applicationPlanMm: loads[index].chainageMm ?? (loads[index].startMm + loads[index].endMm) / 2,
    };
    recordContribution(state, route, item.entity, item.chainage, item.application, item.mass, item.forceN, accounting, momentBasis);
  });
  return true;
}

/**
 * Moves a branch route's virtual-support reaction off the virtual site and
 * returns it as a point load for the host route (null when it is zero).
 */
function releaseBranchTransfer(route, transfer, input, state) {
  const forceN = state.reactions.get(transfer.virtualSiteId) ?? 0;
  const momentDemandNmm = state.boundaryMomentBySite.get(transfer.virtualSiteId) ?? 0;
  state.reactions.delete(transfer.virtualSiteId);
  state.contributorsBySite.delete(transfer.virtualSiteId);
  state.boundaryMomentBySite.delete(transfer.virtualSiteId);
  state.transferForceN += forceN;
  state.exceptions.push({
    code: 'BRANCH_LOAD_TRANSFERRED_TO_HOST',
    routeId: route.routeId,
    hostRouteId: transfer.hostRouteId,
    hostEntityId: transfer.hrefEntityId,
    hostChainageMm: transfer.hostChainageMm,
    verticalForceN: forceN,
    branchMomentDemandNmm: momentDemandNmm,
    ...(transfer.continuityPointId ? { continuityPointId: transfer.continuityPointId } : {}),
  });
  if (forceN === 0) return null;
  const host = input.routePartitionModel.routes.find((row) => row.routeId === transfer.hostRouteId);
  const entity = {
    entityId: transfer.transferEntityId,
    sourceEntityId: null,
    jsonPointer: null,
    componentReference: transfer.hrefEntityId,
  };
  const chainage = { pointMm: transfer.hostChainageMm };
  const application = { qualified: true, chainageMm: transfer.hostChainageMm, authority: null };
  // Mass is already counted on the branch route; the transfer carries force only.
  const mass = {
    qualified: true,
    massKg: 0,
    formula: { branchTransferFromRouteId: route.routeId, hostEntityId: transfer.hrefEntityId },
  };
  return { host, item: { entity, chainage, application, mass, forceN, distributed: false } };
}

function resolveLegacyCaseMass(execution, entity, edge, caseId, profile) {
  if (!execution.baseMassByEntityId.has(entity.entityId)) {
    throw new Error(`Missing case-independent mass artifact for entity ${entity.entityId}.`);
  }
  const baseMass = execution.baseMassByEntityId.get(entity.entityId);
  return resolveCaseMass(baseMass, entity, caseId, profile);
}

function resolveQualifiedCaseMass(qualifiedCaseMassByKey, entityId, caseId) {
  supportLoadPerformanceMetrics.caseMassCompositions += 1;
  const row = qualifiedCaseMassByKey.get(qualifiedCaseMassKey(entityId, caseId));
  if (!row) {
    return {
      qualified: false,
      exclusion: { code: 'MISSING_QUALIFIED_CASE_MASS', entityId, loadCaseId: caseId },
    };
  }
  return {
    qualified: true,
    massKg: row.massKg,
    formula: {
      massAuthority: structuredClone(row.source),
      massKg: row.massKg,
      projectDataSources: [],
    },
  };
}

function normalizeQualifiedCaseMasses(value) {
  if (!Array.isArray(value)) {
    throw new TypeError('qualifiedCaseMasses must be an array.');
  }
  const result = new Map();
  value.forEach((row, index) => {
    const entityId = requiredQualifiedMassText(row?.entityId, `qualifiedCaseMasses[${index}].entityId`);
    const loadCaseId = requiredQualifiedMassText(
      row?.loadCaseId,
      `qualifiedCaseMasses[${index}].loadCaseId`,
    );
    if (!['EMPTY', 'HYD', 'OPE'].includes(loadCaseId)) {
      throw new RangeError(`Unsupported qualified case mass load case: ${loadCaseId}.`);
    }
    const massKg = Number(row?.massKg);
    if (!Number.isFinite(massKg) || massKg < 0) {
      throw new RangeError(`qualifiedCaseMasses[${index}].massKg must be finite and non-negative.`);
    }
    const source = row?.source;
    if (!source || typeof source !== 'object' || Array.isArray(source)
        || source.kind !== 'QUALIFIED_CASE_MASS_RECEIPT'
        || source.authority !== 'CURRENT_COMMON_INPUT_EMPIRICAL_MASS_PROJECTION'
        || !qualifiedSemanticHash(source.semanticHash)
        || !qualifiedSemanticHash(source.caseSemanticHash)
        || !['DISTRIBUTED', 'POINT'].includes(source.mode)) {
      throw new TypeError(`qualifiedCaseMasses[${index}].source is not a qualified mass receipt.`);
    }
    const key = qualifiedCaseMassKey(entityId, loadCaseId);
    if (result.has(key)) {
      throw new RangeError(`Duplicate qualified case mass: ${entityId}:${loadCaseId}.`);
    }
    result.set(key, freezeDeep({
      entityId,
      loadCaseId,
      massKg,
      source: freezeDeep(structuredClone(source)),
    }));
  });
  return result;
}

function qualifiedCaseMassKey(entityId, caseId) {
  return `${entityId}\u0000${caseId}`;
}

function requiredQualifiedMassText(value, label) {
  if (typeof value !== 'string' || value.trim() !== value || value.length === 0) {
    throw new TypeError(`${label} must be a non-empty trimmed string.`);
  }
  return value;
}

function qualifiedSemanticHash(value) {
  return typeof value === 'string' && /^fnv1a64:[0-9a-f]{16}$/u.test(value);
}

function resolveApplicationPoint(entity, chainage, execution) {
  if (!execution.componentLoadAuthorityAudit || entity.entityType === 'PIPE') {
    return { qualified: true, chainageMm: chainage.pointMm, authority: null };
  }
  const record = execution.componentAuthorityById.get(entity.entityId);
  if (!record) {
    return { qualified: false, exclusions: [{ code: 'EMPIRICAL_COMPONENT_LOAD_AUTHORITY_RECORD_MISSING' }] };
  }
  if (!record.integrationEligible) {
    return {
      qualified: false,
      exclusions: record.blockers.length
        ? record.blockers
        : [{ code: 'EMPIRICAL_COMPONENT_LOAD_AUTHORITY_BLOCKED' }],
    };
  }
  if (!Number.isFinite(record.candidateChainageMm)) {
    return { qualified: false, exclusions: [{ code: 'EMPIRICAL_COMPONENT_COG_CHAINAGE_INVALID' }] };
  }
  return {
    qualified: true,
    chainageMm: record.candidateChainageMm,
    authority: {
      auditSemanticHash: execution.componentLoadAuthorityAudit.semanticHash,
      classification: record.cogClassification,
      currentMethodPointChainageMm: record.currentMethodPointChainageMm,
      candidateChainageMm: record.candidateChainageMm,
      disposition: record.integrationDisposition,
      sourcePath: record.cogEvidence?.sourcePath ?? null,
      sourceUnit: record.cogEvidence?.sourceUnit ?? null,
    },
  };
}

function resolveBaseMass(entity, edge, profile) {
  if (entity.entityType !== 'PIPE') return componentMass(entity, profile);
  const sections = projectDataValue(profile, 'loadCalculation.pipeSectionProperties') || {};
  const section = sections[entity.lineKey];
  if (!section) return excluded('MISSING_PIPE_SECTION', 'loadCalculation.pipeSectionProperties');
  const materialDensities = projectDataValue(profile, 'loadCalculation.materialDensitiesKgPerM3') || {};
  const materialDensity = materialDensities[section.materialCode];
  if (!positive(materialDensity)) return excluded('MISSING_MATERIAL_DENSITY', 'loadCalculation.materialDensitiesKgPerM3');
  if (!positive(section.outsideDiameterMm) || !positive(section.wallThicknessMm)) {
    return excluded('INVALID_PIPE_SECTION', 'loadCalculation.pipeSectionProperties');
  }
  const insideDiameterMm = section.outsideDiameterMm - (2 * section.wallThicknessMm);
  if (!positive(insideDiameterMm)) return excluded('INVALID_PIPE_INSIDE_DIAMETER', 'loadCalculation.pipeSectionProperties');
  const lengthM = edge.lengthMm / 1000;
  const metalKg = annulusAreaM2(section.outsideDiameterMm, insideDiameterMm) * lengthM * materialDensity;
  const insulation = insulationMass(section, lengthM, profile);
  if (!insulation.qualified) return insulation;
  const claddingMassPerLengthKgPerM = section.claddingMassPerLengthKgPerM ?? 0;
  const tracingMassPerLengthKgPerM = section.tracingMassPerLengthKgPerM ?? 0;
  const claddingKg = claddingMassPerLengthKgPerM * lengthM;
  const tracingKg = tracingMassPerLengthKgPerM * lengthM;
  return {
    qualified: true,
    baseMassKg: metalKg + insulation.massKg + claddingKg + tracingKg,
    section,
    insideDiameterMm,
    lengthM,
    formula: {
      metalKg,
      insulationKg: insulation.massKg,
      claddingKg,
      tracingKg,
      claddingMassPerLengthKgPerM,
      tracingMassPerLengthKgPerM,
      lengthM,
      outsideDiameterMm: section.outsideDiameterMm,
      insideDiameterMm,
      projectDataSources: [
        sourceRef(profile, 'loadCalculation.pipeSectionProperties'),
        sourceRef(profile, 'loadCalculation.materialDensitiesKgPerM3'),
        insulation.source,
      ].filter(Boolean),
    },
  };
}

function resolveCaseMass(baseMass, entity, caseId, profile) {
  supportLoadPerformanceMetrics.caseMassCompositions += 1;
  if (!baseMass.qualified) return baseMass;
  if (entity.entityType !== 'PIPE') return componentCaseMass(baseMass, caseId, profile);
  supportLoadPerformanceMetrics.fluidMassComputations += 1;
  const fluid = fluidMass(caseId, baseMass.section, entity, baseMass.insideDiameterMm, baseMass.lengthM, profile);
  if (!fluid.qualified) return fluid;
  return {
    qualified: true,
    massKg: baseMass.baseMassKg + fluid.massKg,
    formula: {
      metalKg: baseMass.formula.metalKg,
      insulationKg: baseMass.formula.insulationKg,
      claddingKg: baseMass.formula.claddingKg,
      tracingKg: baseMass.formula.tracingKg,
      claddingMassPerLengthKgPerM: baseMass.formula.claddingMassPerLengthKgPerM,
      tracingMassPerLengthKgPerM: baseMass.formula.tracingMassPerLengthKgPerM,
      fluidKg: fluid.massKg,
      lengthM: baseMass.formula.lengthM,
      outsideDiameterMm: baseMass.formula.outsideDiameterMm,
      insideDiameterMm: baseMass.formula.insideDiameterMm,
      projectDataSources: [...baseMass.formula.projectDataSources, fluid.source].filter(Boolean),
    },
  };
}

function componentCaseMass(baseMass, caseId, profile) {
  if (caseId === 'EMPTY') return baseMass;
  const path = caseId === 'OPE'
    ? 'loadCalculation.componentOperatingFluidWeightsKg'
    : 'loadCalculation.componentHydroFluidWeightsKg';
  const entry = projectDataEntry(profile, path);
  const contentMap = entry?.value || {};
  if (!Object.hasOwn(contentMap, baseMass.componentSelector)) return baseMass;
  if (entry?.approved !== true || !stringValue(entry?.evidence?.source)) {
    return excluded('UNAPPROVED_COMPONENT_CONTENT_MASS', path);
  }
  const contentMassKg = Number(contentMap[baseMass.componentSelector]);
  if (!Number.isFinite(contentMassKg) || contentMassKg < 0) {
    return excluded('INVALID_COMPONENT_CONTENT_MASS', path);
  }
  const authorization = resolveAuthorizedComponentContent(
    baseMass,
    caseId,
    profile,
    entry,
    contentMassKg,
  );
  if (!authorization) return excluded('UNAUTHORIZED_COMPONENT_CONTENT_MASS', path);
  const contentSource = sourceRef(profile, path);
  return {
    qualified: true,
    massKg: baseMass.massKg + contentMassKg,
    formula: {
      ...baseMass.formula,
      rule: COMPONENT_CONTENT_COMPOSITION_RULE,
      loadCaseId: caseId,
      dryComponentMassKg: baseMass.massKg,
      containedFluidMassKg: contentMassKg,
      containedFluidSemanticHash: authorization.contentReceipt.containedFluidSemanticHash,
      contentCompositionSemanticHash: authorization.contentReceipt.compositionSemanticHash,
      projectDataSources: [...baseMass.formula.projectDataSources, contentSource].filter(Boolean),
    },
  };
}

function resolveAuthorizedComponentContent(baseMass, caseId, profile, entry, contentMassKg) {
  const evidence = entry?.evidence;
  if (evidence?.source !== 'AUTHORIZED_EMPIRICAL_EFFECTIVE_VALUE_LEDGER') return null;
  if (evidence?.massCompositionRule !== COMPONENT_CONTENT_COMPOSITION_RULE) return null;
  if (!stringValue(evidence?.sourceSemanticHash)
      || !stringValue(evidence?.authorizedInputSemanticHash)
      || !stringValue(evidence?.effectiveExecutionProjectionSemanticHash)
      || !stringValue(evidence?.baselineSemanticHash)
      || !stringValue(evidence?.handoffSemanticHash)) return null;

  const contentReceipt = evidence?.componentContentBySelector?.[baseMass.componentSelector];
  if (!contentReceipt || typeof contentReceipt !== 'object' || Array.isArray(contentReceipt)) return null;
  if (contentReceipt.rule !== COMPONENT_CONTENT_COMPOSITION_RULE
      || contentReceipt.loadCaseId !== caseId
      || contentReceipt.containedFluidMassKg !== contentMassKg
      || !stringValue(contentReceipt.targetId)
      || !stringValue(contentReceipt.entityId)
      || !stringValue(contentReceipt.containedFluidSemanticHash)
      || !stringValue(contentReceipt.compositionSemanticHash)) return null;

  const dryEntry = projectDataEntry(profile, 'loadCalculation.componentWeightsKg');
  const dryEvidence = dryEntry?.evidence;
  if (dryEntry?.approved !== true
      || dryEvidence?.source !== 'AUTHORIZED_EMPIRICAL_EFFECTIVE_VALUE_LEDGER'
      || dryEvidence?.massCompositionRule !== COMPONENT_MASS_COMPOSITION_RULE) return null;
  for (const key of [
    'sourceSemanticHash',
    'authorizedInputSemanticHash',
    'effectiveExecutionProjectionSemanticHash',
    'baselineSemanticHash',
    'handoffSemanticHash',
  ]) {
    if (dryEvidence?.[key] !== evidence[key]) return null;
  }
  const dryReceipt = dryEvidence?.componentMassCompositionBySelector?.[baseMass.componentSelector];
  if (!dryReceipt || typeof dryReceipt !== 'object' || Array.isArray(dryReceipt)) return null;
  if (dryReceipt.rule !== COMPONENT_MASS_COMPOSITION_RULE
      || dryReceipt.targetId !== contentReceipt.targetId
      || dryReceipt.entityId !== contentReceipt.entityId
      || Number(dryReceipt.componentWeightKg) !== baseMass.massKg
      || !stringValue(dryReceipt.componentWeightSemanticHash)
      || !stringValue(dryReceipt.compositionSemanticHash)) return null;

  return { contentReceipt, dryReceipt };
}

function insulationMass(section, lengthM, profile) {
  const thickness = section.insulationThicknessMm;
  if (thickness === 0) {
    return { qualified: true, massKg: 0, source: sourceRef(profile, 'loadCalculation.pipeSectionProperties') };
  }
  if (!positive(thickness)) return excluded('MISSING_INSULATION_THICKNESS', 'loadCalculation.pipeSectionProperties');
  const densities = projectDataValue(profile, 'loadCalculation.insulationDensitiesKgPerM3') || {};
  const densityResolution = resolveProjectDataDensity(densities, section.insulationCode);
  if (!densityResolution) return excluded('MISSING_INSULATION_DENSITY', 'loadCalculation.insulationDensitiesKgPerM3');
  return {
    qualified: true,
    massKg: annulusAreaM2(section.outsideDiameterMm + (2 * thickness), section.outsideDiameterMm)
      * lengthM * densityResolution.densityKgPerM3,
    source: resolvedDensitySourceRef(profile, 'loadCalculation.insulationDensitiesKgPerM3', densityResolution),
  };
}

function fluidMass(caseId, section, entity, insideDiameterMm, lengthM, profile) {
  if (caseId === 'EMPTY') return { qualified: true, massKg: 0, source: null };
  const path = caseId === 'OPE'
    ? 'loadCalculation.operatingFluidDensitiesKgPerM3'
    : 'loadCalculation.hydroFluidDensitiesKgPerM3';
  const entry = projectDataEntry(profile, path);
  const densities = entry?.value || {};
  const densityResolution = resolveProjectDataDensity(densities, entity.lineKey, entry?.evidence);
  if (!densityResolution) return excluded('MISSING_FLUID_DENSITY', path);
  return {
    qualified: true,
    massKg: Math.PI * insideDiameterMm ** 2 / 4e6 * lengthM * densityResolution.densityKgPerM3,
    source: resolvedDensitySourceRef(profile, path, densityResolution),
  };
}

function componentMass(entity, profile) {
  const weights = projectDataValue(profile, 'loadCalculation.componentWeightsKg') || {};
  const attributes = entity.properties?.attributes || {};
  const key = stringValue(attributes.CATALOG_KEY) || stringValue(entity.sourceEntityId);
  const qualifiedWeight = typeof weights[key] === 'object' ? weights[key]?.massKg : weights[key];
  if (!key || !positive(qualifiedWeight)) return excluded('MISSING_COMPONENT_MASS', 'loadCalculation.componentWeightsKg');
  const value = typeof weights[key] === 'object' ? weights[key].massKg : weights[key];
  return {
    qualified: true,
    componentSelector: key,
    massKg: Number(value),
    formula: {
      catalogKey: key,
      massKg: Number(value),
      dryComponentMassKg: Number(value),
      projectDataSources: [sourceRef(profile, 'loadCalculation.componentWeightsKg')],
    },
  };
}

function routeSupports(route, supportModel, edgeById, profile) {
  const tolerance = projectDataValue(profile, 'topology.portMatchToleranceMm');
  const capabilities = projectDataValue(profile, 'topology.supportTypeCapabilities') || {};
  return supportModel.sites.flatMap((site) => {
    const vertical = site.assemblies.some((assembly) => (
      assembly.members.some((member) => capabilities[member.sourceType]?.vertical === true)
    ));
    if (!vertical) return [];
    const chainageMm = projectPointToRoute(site.positionMm, route, edgeById, tolerance);
    if (!Number.isFinite(chainageMm)) return [];
    return [{ siteId: site.siteId, chainageMm }];
  }).sort((left, right) => left.chainageMm - right.chainageMm);
}

function projectPointToRoute(point, route, edgeById, tolerance) {
  for (const row of route.entityChainages) {
    const edge = edgeById.get(row.entityId);
    if (!edge || edge.pointComponent || edge.topologyCarrier || edge.lengthMm <= 0) continue;
    const projection = projectToSegment(point, edge.startMm, edge.endMm);
    if (projection.distanceMm > tolerance) continue;
    return row.sourceStartChainageMm
      + projection.ratio * (row.sourceEndChainageMm - row.sourceStartChainageMm);
  }
  return null;
}

// momentBasis (three-moment only): first moments are taken along plan length,
// the coordinate the spans were solved in, so per-route moment closure holds.
function recordContribution(state, route, entity, routeChainage, application, mass, forceN, accounting, momentBasis = null) {
  const contributionId = `${state.caseId}:${entity.entityId}`;
  const allocations = accounting.allocations || [];
  const boundaryTransfers = accounting.boundaryTransfers || [];
  const unallocated = accounting.unallocated || [];
  const contributorSites = new Set();
  allocations.forEach((allocation) => {
    state.reactions.set(allocation.siteId, (state.reactions.get(allocation.siteId) ?? 0) + allocation.verticalForceN);
    if (!contributorSites.has(allocation.siteId)) {
      contributorSites.add(allocation.siteId);
      const contributors = state.contributorsBySite.get(allocation.siteId) || [];
      contributors.push(contributionId);
      state.contributorsBySite.set(allocation.siteId, contributors);
      supportLoadPerformanceMetrics.contributorIndexWrites += 1;
    }
  });

  boundaryTransfers.forEach((transfer) => {
    state.boundaryMomentBySite.set(
      transfer.supportSiteId,
      (state.boundaryMomentBySite.get(transfer.supportSiteId) ?? 0) + transfer.momentDemandNmm,
    );
    state.exceptions.push({
      code: 'OVERHANG_CANTILEVER_TRANSFER',
      routeId: route.routeId,
      entityId: entity.entityId,
      supportSiteId: transfer.supportSiteId,
      verticalForceN: transfer.verticalForceN,
      eccentricityMm: transfer.eccentricityMm,
      momentDemandNmm: transfer.momentDemandNmm,
    });
  });
  unallocated.forEach((row) => state.exceptions.push({
    code: 'UNALLOCATED_FORCE_NO_QUALIFIED_VERTICAL_SUPPORT',
    routeId: route.routeId,
    entityId: entity.entityId,
    verticalForceN: row.verticalForceN,
    applicationChainageMm: row.applicationChainageMm,
    firstMomentNmm: row.firstMomentNmm,
  }));

  const allocatedForceN = sum(allocations.map((row) => row.verticalForceN));
  const reactionMomentNmm = momentBasis
    ? sum(allocations.map((row) => row.verticalForceN * row.planMm))
    : sum(allocations.map((row) => row.verticalForceN * row.chainageMm));
  const boundaryTransferMomentNmm = sum(boundaryTransfers.map((row) => row.momentDemandNmm));
  const unallocatedForceN = sum(unallocated.map((row) => row.verticalForceN));
  const unallocatedMomentNmm = sum(unallocated.map((row) => row.firstMomentNmm));
  const evaluatedMomentNmm = forceN * (momentBasis ? momentBasis.applicationPlanMm : application.chainageMm);

  state.evaluatedMassKg += mass.massKg;
  state.evaluatedForceN += forceN;
  state.evaluatedMomentNmm += evaluatedMomentNmm;
  state.reactionMomentNmm += reactionMomentNmm;
  state.boundaryTransferMomentNmm += boundaryTransferMomentNmm;
  state.unallocatedForceN += unallocatedForceN;
  state.unallocatedMomentNmm += unallocatedMomentNmm;
  if (forceN !== 0) {
    state.allocatedMassKg += mass.massKg * allocatedForceN / forceN;
    state.unallocatedMassKg += mass.massKg * unallocatedForceN / forceN;
  }

  const routeState = routeAccountingState(state, route.routeId);
  routeState.evaluatedForceN += forceN;
  routeState.evaluatedMomentNmm += evaluatedMomentNmm;
  routeState.reactionForceN += allocatedForceN;
  routeState.reactionMomentNmm += reactionMomentNmm;
  routeState.boundaryTransferMomentNmm += boundaryTransferMomentNmm;
  routeState.unallocatedForceN += unallocatedForceN;
  routeState.unallocatedMomentNmm += unallocatedMomentNmm;

  const formula = application.authority
    ? { ...mass.formula, applicationPointAuthority: application.authority }
    : mass.formula;
  const contribution = {
    contributionId,
    routeId: route.routeId,
    entityId: entity.entityId,
    source: {
      sourceEntityId: entity.sourceEntityId,
      jsonPointer: entity.jsonPointer,
      componentReference: entity.componentReference,
      masterRow: entity.properties?.editProvenance?.catalogRow || null,
    },
    massKg: mass.massKg,
    verticalForceN: forceN,
    chainageMm: application.chainageMm,
    ...(momentBasis ? { planMm: momentBasis.applicationPlanMm } : {}),
    formula,
    accountingDisposition: accounting.disposition,
    allocations,
    boundaryTransfers,
    unallocated,
  };
  if (application.authority) contribution.currentMethodPointChainageMm = routeChainage.pointMm;
  state.ledger.push(contribution);
}

function routeAccountingState(state, routeId) {
  let row = state.routeAccounting.get(routeId);
  if (row) return row;
  row = {
    evaluatedForceN: 0,
    evaluatedMomentNmm: 0,
    reactionForceN: 0,
    reactionMomentNmm: 0,
    boundaryTransferMomentNmm: 0,
    unallocatedForceN: 0,
    unallocatedMomentNmm: 0,
  };
  state.routeAccounting.set(routeId, row);
  return row;
}

function supportResults(model, state, caseStatusValue) {
  const publishable = caseStatusValue === 'CALCULATED' || caseStatusValue === 'CALCULATED_WITH_EXCEPTIONS';
  return model.sites.map((site) => {
    const contributorIds = [...(state.contributorsBySite.get(site.siteId) || [])];
    const reaction = state.reactions.get(site.siteId) ?? 0;
    const cantileverMomentDemandNmm = state.boundaryMomentBySite.get(site.siteId) ?? 0;
    return {
      supportSiteId: site.siteId,
      tags: site.tags,
      sourceAxisBasis: 'Z_UP',
      status: caseStatusValue,
      verticalForceN: publishable ? reaction : null,
      qualifiedReactionCandidateN: publishable || contributorIds.length > 0 ? reaction : null,
      cantileverMomentDemandNmm: publishable ? cantileverMomentDemandNmm : null,
      contributorIds,
    };
  });
}

function equilibriumCheck(state, profile) {
  const tolerance = projectDataValue(profile, 'loadCalculation.equilibriumTolerances') || {};
  const forceLimit = tolerance.forceN;
  const momentLimit = tolerance.momentNmm;
  if (!positiveOrZero(forceLimit) || !positiveOrZero(momentLimit)) {
    return missingToleranceEquilibrium(state);
  }

  const globalClosure = evaluateSupportLoadAccounting({
    evaluatedForceN: state.evaluatedForceN,
    evaluatedMomentNmm: state.evaluatedMomentNmm,
    reactionForceN: sum([...state.reactions.values()]) + state.transferForceN,
    reactionMomentNmm: state.reactionMomentNmm,
    boundaryTransferMomentNmm: state.boundaryTransferMomentNmm,
    unallocatedForceN: state.unallocatedForceN,
    unallocatedMomentNmm: state.unallocatedMomentNmm,
    forceToleranceN: forceLimit,
    momentToleranceNmm: momentLimit,
  });
  const routeChecks = [...state.routeAccounting.entries()]
    .sort(([left], [right]) => ascii(left, right))
    .map(([routeId, row]) => ({
      routeId,
      momentReference: row.momentReference || 'ROUTE_CHAINAGE_ORIGIN',
      ...evaluateSupportLoadAccounting({
        ...row,
        forceToleranceN: forceLimit,
        momentToleranceNmm: momentLimit,
      }),
    }));
  const failedRoutes = routeChecks.filter((row) => !row.passed);
  const passed = globalClosure.passed && failedRoutes.length === 0;
  const blockers = [];
  if (!globalClosure.passed) {
    blockers.push({
      code: 'EQUILIBRIUM_CHECK_FAILED',
      forceResidualN: globalClosure.forceResidualN,
      momentResidualNmm: globalClosure.momentResidualNmm,
    });
  }
  failedRoutes.forEach((row) => blockers.push({
    code: 'ROUTE_EQUILIBRIUM_CHECK_FAILED',
    routeId: row.routeId,
    forceResidualN: row.forceResidualN,
    momentResidualNmm: row.momentResidualNmm,
    momentReference: row.momentReference,
  }));
  return {
    status: passed ? 'PASSED' : 'FAILED',
    passed,
    momentReference: 'PER_ROUTE_CHAINAGE_ORIGIN_WITH_AGGREGATE_DIAGNOSTIC',
    routeChecks,
    appliedForceN: globalClosure.evaluatedForceN - state.transferForceN,
    evaluatedForceN: globalClosure.evaluatedForceN - state.transferForceN,
    reactionN: globalClosure.reactionForceN - state.transferForceN,
    branchTransferForceN: state.transferForceN,
    unallocatedForceN: globalClosure.unallocatedForceN,
    forceResidualN: globalClosure.forceResidualN,
    appliedMomentNmm: globalClosure.evaluatedMomentNmm,
    evaluatedMomentNmm: globalClosure.evaluatedMomentNmm,
    reactionMomentNmm: globalClosure.reactionMomentNmm,
    boundaryTransferMomentNmm: globalClosure.boundaryTransferMomentNmm,
    unallocatedMomentNmm: globalClosure.unallocatedMomentNmm,
    accountedMomentNmm: globalClosure.accountedMomentNmm,
    momentResidualNmm: globalClosure.momentResidualNmm,
    blockers,
  };
}

function missingToleranceEquilibrium(state) {
  return {
    status: 'FAILED',
    passed: false,
    momentReference: 'PER_ROUTE_CHAINAGE_ORIGIN_WITH_AGGREGATE_DIAGNOSTIC',
    routeChecks: [],
    appliedForceN: state.evaluatedForceN,
    evaluatedForceN: state.evaluatedForceN,
    reactionN: sum([...state.reactions.values()]),
    unallocatedForceN: state.unallocatedForceN,
    forceResidualN: null,
    appliedMomentNmm: state.evaluatedMomentNmm,
    evaluatedMomentNmm: state.evaluatedMomentNmm,
    reactionMomentNmm: state.reactionMomentNmm,
    boundaryTransferMomentNmm: state.boundaryTransferMomentNmm,
    unallocatedMomentNmm: state.unallocatedMomentNmm,
    accountedMomentNmm: null,
    momentResidualNmm: null,
    blockers: [{
      code: 'MISSING_EQUILIBRIUM_TOLERANCE',
      projectDataPath: 'loadCalculation.equilibriumTolerances',
    }],
  };
}

function blockedEquilibrium() {
  return {
    status: 'NOT_RUN_PROJECT_DATA_BLOCKED',
    passed: false,
    momentReference: 'PER_ROUTE_CHAINAGE_ORIGIN_WITH_AGGREGATE_DIAGNOSTIC',
    routeChecks: [],
    appliedForceN: null,
    evaluatedForceN: null,
    reactionN: null,
    unallocatedForceN: null,
    forceResidualN: null,
    appliedMomentNmm: null,
    evaluatedMomentNmm: null,
    reactionMomentNmm: null,
    boundaryTransferMomentNmm: null,
    unallocatedMomentNmm: null,
    accountedMomentNmm: null,
    momentResidualNmm: null,
    blockers: [],
  };
}

function completenessAudit(state, status) {
  const allocatedForceN = sum([...state.reactions.values()]);
  const evaluatedNetForceN = state.evaluatedForceN - state.transferForceN;
  const coverageRatio = evaluatedNetForceN > 0
    ? allocatedForceN / evaluatedNetForceN
    : (state.excludedInputs.length > 0 ? 0 : 1);
  return {
    status: status === 'FAILED'
      ? 'FAILED'
      : status === 'BLOCKED'
        ? 'BLOCKED'
        : status === 'CALCULATED_WITH_EXCEPTIONS'
          ? 'COMPLETE_WITH_EXCEPTIONS'
          : 'COMPLETE',
    coverageBasis: 'EVALUATED_KNOWN_FORCE_ONLY',
    evaluatedMassKg: state.evaluatedMassKg,
    allocatedMassKg: state.allocatedMassKg,
    unallocatedMassKg: state.unallocatedMassKg,
    blockedInvalidMassKg: state.excludedInputs.length > 0 ? null : 0,
    evaluatedForceN: evaluatedNetForceN,
    allocatedForceN,
    unallocatedForceN: state.unallocatedForceN,
    branchTransferForceN: state.transferForceN,
    invalidForceN: state.excludedInputs.length > 0 ? null : 0,
    coverageRatio,
    boundaryTransferMomentNmm: state.boundaryTransferMomentNmm,
    unallocatedFirstMomentNmm: state.unallocatedMomentNmm,
    routeAccountingCount: state.routeAccounting.size,
    evaluatedContributionCount: state.ledger.length,
    allocatedContributionCount: state.ledger.filter((row) => row.allocations.length > 0).length,
    unallocatedContributionCount: state.ledger.filter((row) => row.unallocated.length > 0).length,
    excludedContributionCount: state.excludedInputs.length,
    exceptionCount: state.exceptions.length,
    qualifiedAppliedForceN: state.ledger.length ? evaluatedNetForceN : null,
    qualifiedReactionCandidateN: state.ledger.length ? allocatedForceN : null,
    qualifiedContributionCount: state.ledger.length,
  };
}

// A case is BLOCKED, not FAILED, when calculation was never attempted because
// the Project Data/topology profile itself was incomplete (globalBlockers is
// only ever non-empty in that pre-execution scenario; calculateCase skips all
// route processing whenever it is). FAILED is reserved for a route or
// equilibrium check that was actually attempted and did not close.
function caseStatus(state, globalBlockers) {
  if (globalBlockers.length > 0) return 'BLOCKED';
  if (state.blockers.length > 0 || state.excludedInputs.some(isFatalExclusion)) return 'FAILED';
  if (state.excludedInputs.length > 0 || state.exceptions.length > 0) return 'CALCULATED_WITH_EXCEPTIONS';
  return 'CALCULATED';
}

function isFatalExclusion(row) {
  const code = stringValue(row?.code);
  return FATAL_EXCLUSION_CODES.has(code)
    || code.startsWith('EMPIRICAL_COMPONENT_COG_')
    || code.startsWith('EMPIRICAL_COMPONENT_EXPLICIT_MOMENT_');
}

function aggregateDistributionStatus(cases) {
  if (cases.length === 0 || cases.some((row) => row.status === 'FAILED')) return 'FAILED';
  if (cases.some((row) => row.status === 'BLOCKED')) return 'BLOCKED';
  if (cases.some((row) => row.status === 'CALCULATED_WITH_EXCEPTIONS')) return 'CALCULATED_WITH_EXCEPTIONS';
  return 'CALCULATED';
}

function sourceRef(profile, path) {
  const entry = projectDataEntry(profile, path);
  return entry ? { projectDataPath: path, evidence: entry.evidence } : null;
}

export function resolveProjectDataDensity(densities, exactSelector, evidence = null) {
  const exactValue = densities[exactSelector];
  const exactDensity = densityValue(exactValue);
  if (positive(exactDensity)) {
    return {
      densityKgPerM3: Number(exactDensity),
      selector: exactSelector,
      authority: 'EXACT_SCOPED_VALUE',
      fallbackUsed: false,
    };
  }
  const authorizedZero = resolveAuthorizedZeroFluidDensity(exactValue, exactSelector, evidence);
  if (authorizedZero) return authorizedZero;
  const fallbackDensity = densityValue(densities.DEFAULT);
  if (!positive(fallbackDensity)) return null;
  return {
    densityKgPerM3: Number(fallbackDensity),
    selector: 'DEFAULT',
    authority: 'PROJECT_CONFIGURED_DEFAULT',
    fallbackUsed: true,
  };
}

function resolveAuthorizedZeroFluidDensity(value, exactSelector, evidence) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (evidence?.source !== 'AUTHORIZED_EMPIRICAL_EFFECTIVE_VALUE_LEDGER') return null;
  if (evidence?.massCompositionRule !== FLUID_COMPOSITION_RULE) return null;
  if (!stringValue(evidence?.sourceSemanticHash)
      || !stringValue(evidence?.authorizedInputSemanticHash)
      || !stringValue(evidence?.effectiveExecutionProjectionSemanticHash)) return null;
  const receipt = evidence?.fluidCompositionBySelector?.[exactSelector];
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return null;
  if (value.selected !== 0
      || !positive(value.rawDensityKgPerM3)
      || value.fillFraction !== 0
      || !stringValue(value.rawDensitySemanticHash)
      || !stringValue(value.fillPolicySemanticHash)
      || !stringValue(value.compositionSemanticHash)) return null;
  if (receipt.rule !== FLUID_COMPOSITION_RULE
      || receipt.rawDensityKgPerM3 !== value.rawDensityKgPerM3
      || receipt.rawDensitySemanticHash !== value.rawDensitySemanticHash
      || receipt.fillFraction !== 0
      || receipt.fillPolicySemanticHash !== value.fillPolicySemanticHash
      || receipt.bulkDensityKgPerM3 !== 0
      || receipt.compositionSemanticHash !== value.compositionSemanticHash) return null;
  return {
    densityKgPerM3: 0,
    selector: exactSelector,
    authority: 'AUTHORIZED_ZERO_FLUID_COMPOSITION',
    fallbackUsed: false,
    zeroFluid: true,
    rawDensityKgPerM3: Number(value.rawDensityKgPerM3),
    fillFraction: 0,
    rawDensitySemanticHash: value.rawDensitySemanticHash,
    fillPolicySemanticHash: value.fillPolicySemanticHash,
    compositionSemanticHash: value.compositionSemanticHash,
  };
}

function densityValue(value) {
  return typeof value === 'number' ? value : value?.selected;
}

function resolvedDensitySourceRef(profile, path, resolution) {
  const source = sourceRef(profile, path);
  return source ? {
    ...source,
    selector: resolution.selector,
    resolutionAuthority: resolution.authority,
    fallbackUsed: resolution.fallbackUsed,
    densityKgPerM3: resolution.densityKgPerM3,
    ...(resolution.zeroFluid === true ? {
      zeroFluid: true,
      rawDensityKgPerM3: resolution.rawDensityKgPerM3,
      fillFraction: 0,
      rawDensitySemanticHash: resolution.rawDensitySemanticHash,
      fillPolicySemanticHash: resolution.fillPolicySemanticHash,
      compositionSemanticHash: resolution.compositionSemanticHash,
    } : {}),
  } : null;
}

function buildConfiguredDefaultUsageLedger(profile, cases) {
  const policy = projectDataValue(profile, 'qualificationPolicy.configuredDefaults');
  const defaultByFieldId = new Map((policy?.defaults || []).map((row) => [row.fieldId, row]));
  const usageRows = cases.flatMap((loadCase) => (
    (loadCase.contributionLedger || []).flatMap((contribution) => (
      (contribution.formula?.projectDataSources || [])
        .filter((source) => source.fallbackUsed === true)
        .map((source) => {
          const fieldId = configuredDefaultFieldId(source.projectDataPath);
          const configured = defaultByFieldId.get(fieldId);
          return {
            defaultId: configured?.defaultId || '',
            fieldId,
            methodId: 'WEIGHT_AND_GRAVITY',
            targetId: `${loadCase.loadCaseId}:${contribution.entityId}:${fieldId}`,
            reason: `No positive exact scoped value for ${source.projectDataPath}; approved DEFAULT selector used by ${EMPIRICAL_LOAD_METHOD}.`,
          };
        })
    ))
  ));
  return createConfiguredDefaultUsageLedger(profile, usageRows);
}

function configuredDefaultFieldId(projectDataPath) {
  const fieldIds = {
    'loadCalculation.hydroFluidDensitiesKgPerM3': 'HYDRO_FLUID_DENSITY',
    'loadCalculation.insulationDensitiesKgPerM3': 'INSULATION_DENSITY',
  };
  const fieldId = fieldIds[projectDataPath];
  if (!fieldId) throw new RangeError(`Unsupported configured-default path: ${projectDataPath}.`);
  return fieldId;
}

function createCaseState(caseId, blockers) {
  return {
    caseId,
    blockers: [...blockers],
    excludedInputs: [],
    exceptions: [],
    ledger: [],
    reactions: new Map(),
    contributorsBySite: new Map(),
    boundaryMomentBySite: new Map(),
    routeAccounting: new Map(),
    evaluatedMassKg: 0,
    allocatedMassKg: 0,
    unallocatedMassKg: 0,
    evaluatedForceN: 0,
    evaluatedMomentNmm: 0,
    reactionMomentNmm: 0,
    boundaryTransferMomentNmm: 0,
    unallocatedForceN: 0,
    unallocatedMomentNmm: 0,
    // Force moved from an unsupported branch's virtual head support onto its
    // host route: once as a virtual reaction (removed from reactions) and once
    // as a host load (added to evaluated force). Reported totals net it out.
    transferForceN: 0,
  };
}

function excluded(code, projectDataPath) {
  return { qualified: false, exclusion: { code, projectDataPath } };
}

function annulusAreaM2(outerMm, innerMm) {
  return Math.PI * (outerMm ** 2 - innerMm ** 2) / 4e6;
}

function projectToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dz = end.z - start.z;
  const length2 = dx ** 2 + dy ** 2 + dz ** 2;
  const ratio = length2 === 0
    ? 0
    : Math.max(0, Math.min(1, (
      (point.x - start.x) * dx
        + (point.y - start.y) * dy
        + (point.z - start.z) * dz
    ) / length2));
  const projected = {
    x: start.x + ratio * dx,
    y: start.y + ratio * dy,
    z: start.z + ratio * dz,
  };
  return {
    ratio,
    distanceMm: Math.hypot(point.x - projected.x, point.y - projected.y, point.z - projected.z),
  };
}

function masterHashes(masterData, dataset) {
  return {
    dataset: dataset.sourceSha256 || '',
    lineList: masterData?.lineList?.sourceHash || '',
    pipingClass: masterData?.pipingClass?.sourceHash || '',
    componentWeight: masterData?.weight?.sourceHash || '',
  };
}

function dedupeRows(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function positive(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

function positiveOrZero(value) {
  return Number.isFinite(Number(value)) && Number(value) >= 0;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function ascii(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function assertInput(input) {
  if (!input?.dataset || !input.profile || !input.supportSiteModel || !input.routePartitionModel) {
    throw new TypeError('Support load distribution requires dataset, profile, support-site model, and route-partition model.');
  }
}
