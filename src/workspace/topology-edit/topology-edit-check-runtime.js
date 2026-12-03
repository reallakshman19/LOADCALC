/**
 * Shared, currentness-bound topology checker used by 3D Edit and Load Calc.
 * Inputs are the committed workspace dataset and topology authority; outputs
 * are immutable findings, dispositions, source scope, and certified-fix counts.
 * Failures publish an explicit blocked snapshot and never imply readiness.
 */
import {
  deepFreeze,
  semanticHash,
  stringValue,
} from '../../core/shared-piping-model/index.js';
import { SupportRestraintStore } from '../support-restraint-store.js';
import { TopologyStore } from '../topology-store.js';
import { WorkspaceState } from '../workspace-state.js';
import {
  TOPOLOGY_EDIT_NEAR_MATCH_GAP_MM,
  buildHighConfidenceGapAutofixPlan,
} from './topology-edit-high-confidence-autofix.js';
import {
  topologyEditFindingReviewStore,
} from './topology-edit-finding-review-store.js';
import {
  buildCanonicalTopologyFromWorkspaceDataset,
} from './topology-edit-source-adapter-dispatch.js';
import {
  TOPOLOGY_EDIT_CHECK_SNAPSHOT_SCHEMA,
} from './topology-edit-check-runtime-contract.js';
import {
  topologyEditCheckSnapshotStore,
} from './topology-edit-check-snapshot-store.js';
import { checkCanonicalTopology } from './topology-edit-checker.js';
import { projectDataStore } from '../project-data/project-data-store.js';
import { projectDataEntry } from '../project-data/project-data-contract.js';
import {
  SUPPORT_TYPE_OVERRIDE_PATH,
  createProjectDataSupportTypeLookup,
} from '../support-sites/support-site-model.js';
import { currentContinuity } from '../routes/current-continuity.js';
import { continuitySummaryText } from '../routes/continuity-model.js';

export { TOPOLOGY_EDIT_CHECK_SNAPSHOT_SCHEMA };

const RESTRAINT_FAMILY_FIELDS = Object.freeze([
  'SUPPORT_KIND',
  'SUPPORT_MAPPER_KIND',
  'SUPPORT_TYPE',
  'MDSSUPPTYPE',
  'CMPSUPTYPE',
]);

let cachedBasisKey = '';
let cachedSnapshot = null;

/** Evaluates the currently committed workspace topology or returns a blocker. */
export function evaluateCurrentTopologyCheck() {
  const exactToleranceMm = topologyEditFindingReviewStore.getGapAutofixToleranceMm();
  const workspace = WorkspaceState.getSnapshot();
  const dataset = workspace?.status === 'ready' ? workspace.dataset : null;
  const topologyGraph = TopologyStore.getGraph();
  if (!dataset) {
    return publishSnapshot(unavailableSnapshot(
      'TOPOLOGY_DATASET_UNAVAILABLE',
      'Import a dataset before checking topology.',
      exactToleranceMm,
    ));
  }
  if (!topologyGraph) {
    return publishSnapshot(unavailableSnapshot(
      'TOPOLOGY_GRAPH_UNAVAILABLE',
      'The committed topology graph is not available.',
      exactToleranceMm,
    ));
  }

  const attachmentModel = SupportRestraintStore.getAttachmentModel();
  const restraintModel = SupportRestraintStore.getRestraintModel();
  // Pipe continuity as the Run sees it (its own routes and support sites).
  const continuity = currentContinuity(dataset);
  const basisKey = semanticHash({
    continuityState: continuity.state,
    continuityModelHash: continuity.model?.semanticHash ?? continuity.error ?? null,
    datasetId: dataset.datasetId,
    datasetVersion: dataset.version ?? null,
    sourceSha256: dataset.sourceSha256 ?? null,
    topologyGraphSemanticHash: topologyGraph.semanticHash ?? null,
    attachmentModelSemanticHash: attachmentModel?.semanticHash ?? null,
    restraintModelSemanticHash: restraintModel?.semanticHash ?? null,
    // A Project Data support type closes a restraint-family review (below), so
    // a change to it must not reuse a cached result.
    supportTypeOverridesSemanticHash: semanticHash(
      projectDataEntry(projectDataStore.getProfile(), SUPPORT_TYPE_OVERRIDE_PATH) ?? null,
    ),
    exactToleranceMm,
  });
  if (cachedSnapshot && cachedBasisKey === basisKey) return publishSnapshot(cachedSnapshot);

  try {
    const canonicalTopology = buildCanonicalTopologyFromWorkspaceDataset(
      dataset,
      topologyGraph,
      attachmentModel,
      restraintModel,
    );
    return evaluateCanonicalTopologyCheck({
      dataset,
      topologyGraph,
      canonicalTopology,
      basisKey,
      exactToleranceMm,
      continuity,
    });
  } catch (error) {
    return publishSnapshot(failedSnapshot(
      dataset,
      topologyGraph,
      error,
      exactToleranceMm,
    ));
  }
}

/**
 * Records the checker result for an already-built canonical topology. 3D Edit
 * uses this seam so its panel and Load Calc share identical canonical findings.
 */
export function evaluateCanonicalTopologyCheck(input) {
  assertEvaluationInput(input);
  const exactToleranceMm = input.exactToleranceMm
    ?? topologyEditFindingReviewStore.getGapAutofixToleranceMm();
  const rawIssues = checkCanonicalTopology(input.canonicalTopology, {});
  // A support with no source type that Project Data has classified
  // (topology.supportTypeOverridesByTag) is already decided: the support-site
  // model and restraint table use that type. Its restraint-family review is
  // closed and listed under projectDataClassifiedSupports instead.
  const classified = projectDataClassifiedSupports(
    rawIssues,
    input.dataset,
    input.canonicalTopology,
    input.projectDataProfile ?? projectDataStore.getProfile(),
  );
  const classifiedIssueIds = new Set(classified.map((row) => row.issueId));
  const issues = rawIssues.filter((issue) => !classifiedIssueIds.has(issue.id));
  // Continuity problems block the Run until fixed or skipped; they come first.
  const continuity = input.continuity ?? currentContinuity(input.dataset);
  const findings = [
    ...continuityFindingRecords(continuity),
    ...issues.map((issue) => issueRecord(
      issue,
      input.dataset,
      input.canonicalTopology,
    )),
  ];
  const blockingFindings = findings.filter((finding) => finding.disposition === 'BLOCK');
  const reviewFindings = findings.filter((finding) => finding.disposition === 'REVIEW');
  const autoFixPlan = buildHighConfidenceGapAutofixPlan(
    issues,
    exactToleranceMm,
    TOPOLOGY_EDIT_NEAR_MATCH_GAP_MM,
  );
  const basis = {
    datasetId: stringValue(input.dataset.datasetId),
    datasetVersion: input.dataset.version ?? null,
    sourceSha256: stringValue(input.dataset.sourceSha256) || null,
    topologyGraphSemanticHash: stringValue(input.topologyGraph.semanticHash) || null,
    canonicalSourceHash: stringValue(input.canonicalTopology.sourceHash) || null,
    canonicalTopologyHash: stringValue(input.canonicalTopology.canonicalTopologyHash) || null,
  };
  const material = {
    schema: TOPOLOGY_EDIT_CHECK_SNAPSHOT_SCHEMA,
    state: blockingFindings.length > 0
      ? 'BLOCKED'
      : reviewFindings.length > 0
        ? 'REVIEW_REQUIRED'
        : 'READY',
    basis,
    issueCount: findings.length,
    blockingIssueCount: blockingFindings.length,
    reviewIssueCount: reviewFindings.length,
    issues,
    findings,
    blockingFindings,
    reviewFindings,
    countsByKind: countBy(findings, 'kind'),
    countsBySeverity: countBy(findings, 'severity'),
    projectDataClassifiedSupports: classified,
    continuity: continuitySnapshot(continuity),
    autoFix: {
      exactToleranceMm: autoFixPlan.exactToleranceMm,
      nearToleranceMm: autoFixPlan.nearToleranceMm,
      certifiedExactGapCount: autoFixPlan.exactGapIssueIds.length,
      reviewOnlyNearGapCount: autoFixPlan.nearGapIssueIds.length,
      exactGapIssueIds: [...autoFixPlan.exactGapIssueIds],
      nearGapIssueIds: [...autoFixPlan.nearGapIssueIds],
    },
  };
  const snapshot = deepFreeze({
    ...material,
    snapshotHash: semanticHash(material),
  });
  cachedBasisKey = input.basisKey || semanticHash({ basis, exactToleranceMm });
  cachedSnapshot = snapshot;
  return publishSnapshot(snapshot);
}

export function invalidateTopologyCheckSnapshot() {
  cachedBasisKey = '';
  cachedSnapshot = null;
}

/**
 * Continuity problems as BLOCK findings. Each keeps its point's fingerprint,
 * so a Skip stays with that point (see the review store). A check that could
 * not run is a system blocker: it cannot be skipped.
 */
function continuityFindingRecords(continuity) {
  if (continuity?.state === 'FAILED') {
    return [systemFinding('CONTINUITY_CHECK_FAILED', `The pipe continuity check could not run: ${continuity.error}`)];
  }
  return (continuity?.model?.findings || []).map((point) => ({
    id: point.pointId,
    kind: `CONTINUITY_${point.type}`,
    severity: 'HIGH',
    disposition: 'BLOCK',
    message: point.text,
    reviewCategory: 'CONTINUITY',
    userAction: point.fix === 'AUTO_JOIN' ? 'CONTINUITY_AUTO_FIX' : 'CONTINUITY_FIX_IN_3D',
    sourceLabel: point.label,
    nodeIds: [],
    edgeIds: [],
    suggestedAutofix: null,
    distanceMm: point.distanceMm,
    sourceScope: {
      entityIds: [...point.entityIds],
      branchIds: [...point.branchIds],
      lineKeys: [...point.lineKeys],
    },
    continuityType: point.type,
    continuityFix: point.fix,
    positionMm: point.positionMm,
    fingerprint: point.fingerprint,
  }));
}

// Every classified point (labels in 3D, counts on Check Topology).
function continuitySnapshot(continuity) {
  const model = continuity?.model;
  if (!model) {
    return { state: continuity?.state || 'NOT_AVAILABLE', error: continuity?.error || null, points: [] };
  }
  return {
    state: 'READY',
    error: null,
    schema: model.schema,
    semanticHash: model.semanticHash,
    endCount: model.endCount,
    counts: { ...model.counts },
    problemCount: model.problemCount,
    summaryText: continuitySummaryText(model),
    // Route ends as the Run sees them (line-end review on Check Topology).
    lineEnds: model.lineEnds,
    points: model.points.map((point) => ({
      pointId: point.pointId,
      type: point.type,
      problem: point.problem,
      label: point.label,
      text: point.text,
      positionMm: point.positionMm,
      distanceMm: point.distanceMm,
      branchIds: [...point.branchIds],
      lineKeys: [...point.lineKeys],
      entityIds: [...point.entityIds],
      fix: point.fix,
      fingerprint: point.fingerprint,
      // The pipe ends (for Topo fix: their nodes in 3D Edit).
      ends: point.ends.map((end) => ({
        branchId: end.branchId,
        side: end.side,
        positionMm: end.positionMm,
        entityId: end.endComponent?.entityId ?? null,
      })),
    })),
  };
}

function projectDataClassifiedSupports(issues, dataset, canonicalTopology, profile) {
  const familyIssues = issues.filter((issue) => issue.kind === 'UNKNOWN_RESTRAINT_FAMILY');
  if (!familyIssues.length) return [];
  const typeFor = createProjectDataSupportTypeLookup(profile);
  const supports = new Map((canonicalTopology.supports || []).map((support) => [support.id, support]));
  const entities = new Map((dataset.entities || []).map((entity) => [entity.entityId, entity]));
  return familyIssues.flatMap((issue) => {
    const support = supports.get(issue.supportId);
    const decided = typeFor(entities.get(support?.entityId));
    return decided ? [{
      issueId: issue.id,
      supportId: issue.supportId,
      entityId: support.entityId,
      tag: decided.tag,
      type: decided.type,
      projectDataPath: SUPPORT_TYPE_OVERRIDE_PATH,
    }] : [];
  });
}

function issueRecord(issue, dataset, canonicalTopology) {
  const sourceScope = issueSourceScope(issue, dataset, canonicalTopology);
  const presentation = issuePresentation(issue, dataset, canonicalTopology);
  return {
    id: issue.id,
    kind: issue.kind,
    severity: issue.severity,
    disposition: issue.severity === 'HIGH' ? 'BLOCK' : 'REVIEW',
    message: presentation.message,
    reviewCategory: presentation.reviewCategory,
    userAction: presentation.userAction,
    sourceLabel: presentation.sourceLabel,
    nodeIds: [...(issue.nodeIds || [])],
    edgeIds: [...(issue.edgeIds || (issue.edgeId ? [issue.edgeId] : []))],
    suggestedAutofix: issue.suggestedAutofix,
    distanceMm: issue.distanceMm,
    sourceScope,
  };
}

function issuePresentation(issue, dataset, canonicalTopology) {
  if (issue.kind !== 'UNKNOWN_RESTRAINT_FAMILY') {
    return {
      message: issue.message,
      reviewCategory: issue.kind === 'SNAP_GAP' ? 'GEOMETRY' : 'TOPOLOGY',
      userAction: issue.kind === 'SNAP_GAP' ? 'REVIEW_CERTIFIED_GAP_FIX' : 'ENGINEERING_REVIEW',
      sourceLabel: null,
    };
  }

  const support = (canonicalTopology.supports || [])
    .find((candidate) => candidate.id === issue.supportId);
  const entity = (dataset.entities || [])
    .find((candidate) => candidate.entityId === support?.entityId);
  const attributes = entity?.properties?.attributes || {};
  const sourceLabel = firstText([
    attributes.SUPPORT_TAG,
    attributes.CMPSTRESSN,
    attributes.NAME,
    entity?.name,
    support?.entityId,
  ]) || 'source support';
  const evidence = RESTRAINT_FAMILY_FIELDS
    .flatMap((field) => meaningfulText(attributes[field]) ? [`${field}=${stringValue(attributes[field])}`] : []);
  const evidenceSummary = evidence.length
    ? ` Source family evidence: ${evidence.join(', ')}.`
    : ` Checked ${RESTRAINT_FAMILY_FIELDS.join(', ')}; none contains an approved family.`;
  return {
    message: `Support ${sourceLabel} needs a source-backed restraint family.${evidenceSummary} `
      + 'Classify it from source or approved master data. This is a support-semantic review, not a geometric gap.',
    reviewCategory: 'SUPPORT_SEMANTICS',
    userAction: 'CLASSIFY_RESTRAINT_FAMILY',
    sourceLabel,
  };
}

function issueSourceScope(issue, dataset, canonicalTopology) {
  const requestedNodes = new Set(issue.nodeIds || []);
  const requestedEdges = new Set(issue.edgeIds || (issue.edgeId ? [issue.edgeId] : []));
  const entities = new Map((dataset.entities || []).map((entity) => [entity.entityId, entity]));
  const affectedEdges = (canonicalTopology.edges || []).filter((edge) => (
    requestedEdges.has(edge.id)
    || requestedNodes.has(edge.fromNodeId)
    || requestedNodes.has(edge.toNodeId)
  ));
  const affectedSupport = issue.supportId
    ? (canonicalTopology.supports || []).find((support) => support.id === issue.supportId)
    : null;
  const affectedEntities = [
    ...affectedEdges
    .map((edge) => entities.get(edge.componentKey))
    .filter(Boolean),
    entities.get(affectedSupport?.entityId),
  ].filter(Boolean);
  return {
    entityIds: uniqueSorted(affectedEntities.map((entity) => entity.entityId)),
    branchIds: uniqueSorted(affectedEntities.map((entity) => entity.branchId)),
    lineKeys: uniqueSorted(affectedEntities.map((entity) => entity.lineKey)),
  };
}

function unavailableSnapshot(code, message, exactToleranceMm) {
  const finding = systemFinding(code, message);
  const material = {
    schema: TOPOLOGY_EDIT_CHECK_SNAPSHOT_SCHEMA,
    state: 'NOT_AVAILABLE',
    basis: null,
    issueCount: 1,
    blockingIssueCount: 1,
    reviewIssueCount: 0,
    issues: [],
    findings: [finding],
    blockingFindings: [finding],
    reviewFindings: [],
    countsByKind: { [code]: 1 },
    countsBySeverity: { HIGH: 1 },
    autoFix: emptyAutoFix(exactToleranceMm),
  };
  return deepFreeze({ ...material, snapshotHash: semanticHash(material) });
}

function failedSnapshot(dataset, topologyGraph, error, exactToleranceMm) {
  const message = error instanceof Error ? error.message : String(error);
  const finding = systemFinding('TOPOLOGY_CHECK_FAILED', message);
  const material = {
    schema: TOPOLOGY_EDIT_CHECK_SNAPSHOT_SCHEMA,
    state: 'BLOCKED',
    basis: {
      datasetId: stringValue(dataset.datasetId),
      datasetVersion: dataset.version ?? null,
      sourceSha256: stringValue(dataset.sourceSha256) || null,
      topologyGraphSemanticHash: stringValue(topologyGraph.semanticHash) || null,
      canonicalSourceHash: null,
      canonicalTopologyHash: null,
    },
    issueCount: 1,
    blockingIssueCount: 1,
    reviewIssueCount: 0,
    issues: [],
    findings: [finding],
    blockingFindings: [finding],
    reviewFindings: [],
    countsByKind: { TOPOLOGY_CHECK_FAILED: 1 },
    countsBySeverity: { HIGH: 1 },
    autoFix: emptyAutoFix(exactToleranceMm),
  };
  return deepFreeze({ ...material, snapshotHash: semanticHash(material) });
}

function systemFinding(kind, message) {
  return deepFreeze({
    id: `system:${kind}`,
    kind,
    severity: 'HIGH',
    disposition: 'BLOCK',
    message,
    reviewCategory: 'SYSTEM',
    userAction: 'RESOLVE_SYSTEM_BLOCKER',
    sourceLabel: null,
    nodeIds: [],
    edgeIds: [],
    suggestedAutofix: null,
    distanceMm: null,
    sourceScope: { entityIds: [], branchIds: [], lineKeys: [] },
  });
}

function emptyAutoFix(exactToleranceMm) {
  return {
    exactToleranceMm,
    nearToleranceMm: TOPOLOGY_EDIT_NEAR_MATCH_GAP_MM,
    certifiedExactGapCount: 0,
    reviewOnlyNearGapCount: 0,
    exactGapIssueIds: [],
    nearGapIssueIds: [],
  };
}

function publishSnapshot(rawSnapshot) {
  const projected = topologyEditFindingReviewStore.projectSnapshot(rawSnapshot);
  topologyEditCheckSnapshotStore.setSnapshot(projected);
  return projected;
}

function countBy(rows, key) {
  return Object.fromEntries([...rows.reduce((counts, row) => {
    const value = stringValue(row[key]) || 'UNKNOWN';
    counts.set(value, (counts.get(value) || 0) + 1);
    return counts;
  }, new Map())].sort(([left], [right]) => left.localeCompare(right)));
}

function uniqueSorted(values) {
  return [...new Set(values.map(stringValue).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function meaningfulText(value) {
  const text = stringValue(value);
  return text && !['0', 'NONE', 'UNSET', 'FALSE', 'N/A', 'NA'].includes(text.toUpperCase());
}

function firstText(values) {
  return values.map(stringValue).find(Boolean) || '';
}

function assertEvaluationInput(input) {
  if (!input?.dataset?.datasetId) throw new TypeError('Topology check requires a dataset.');
  if (!input?.topologyGraph?.semanticHash) throw new TypeError('Topology check requires a current topology graph.');
  if (!input?.canonicalTopology?.canonicalTopologyHash) {
    throw new TypeError('Topology check requires finalized canonical topology.');
  }
}
