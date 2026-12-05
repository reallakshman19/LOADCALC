// 3D Edit -> Load Calc round trip (next-5-coding-steps, step 4), on 1885S.
//
// The 3D Edit view (topology-edit-3d-sjson-fidelity-controller.js) needs
// THREE and a DOM, so this test drives the same layers it uses, in its order:
//   the canonical topology it builds from the workspace dataset
//   (buildCanonicalTopologyFromWorkspaceDataset + exact support origins),
//   a TopologyEditCertifiedSession, the "Move +Z 100 mm" intent from the
//   command UI on one selected node, and Commit through the same
//   TopologyEditLifecycleController and production workspace adapter.
// Then Load Calc: the model and topology are rebuilt, the Run is out of date,
// the schedule export is blocked, and the step bar says what to do (re-check
// the accepted values: they were reviewed on the model before the edit).
// Run again: only the moved pipe and flange changed in the model; the loads
// change only on the route that pipe hangs on; every case is in equilibrium,
// and the added weight is the added pipe length times its own kg/m.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';

const run = await runHeadless1885S();
const { engineeringModelController } = run;
const { WorkspaceState } = await import('../src/workspace/workspace-state.js');
const { TopologyStore } = await import('../src/workspace/topology-store.js');
const { SupportRestraintStore } = await import('../src/workspace/support-restraint-store.js');
const { buildCanonicalTopologyFromWorkspaceDataset } = await import('../src/workspace/topology-edit/topology-edit-source-adapter-dispatch.js');
const { enrichCanonicalSupportsWithExactOrigins } = await import('../src/workspace/topology-edit/topology-edit-sjson-visual-authority.js');
const { isGovernedSjsonEditDraftSourceHash } = await import('../src/workspace/topology-edit/topology-edit-sjson-runtime-authority-v2.js');
const { TopologyEditCertifiedSession } = await import('../src/workspace/topology-edit/topology-edit-certified-session.js');
const { createTopologyEditSelection, updateTopologyEditSelection, createTopologyEditCommandIntent } = await import('../src/workspace/topology-edit/topology-edit-command-ui.js');
const { TopologyEditLifecycleController } = await import('../src/workspace/topology-edit/topology-edit-lifecycle-controller.js');
const { topologyEditSupportGeometryDependencies, topologyEditAffectedEdgeIds, SUPPORT_GEOMETRY_POLICY_REQUIRED } = await import('../src/workspace/topology-edit/professional/topology-edit-support-geometry-dependency.js');
const { engineeringModelStore } = await import('../src/workspace/engineering-model-store.js');
const { ENGINEERING_MODEL_EVENTS } = await import('../src/workspace/engineering-model-controller.js');
const { createWorkflowReadiness, currentFrictionLoads } = await import('../src/workspace/load-calc-consumer-controller.js');
const { buildStepStates } = await import('../src/workspace/workflow/step-states.js');
const { renderNonFeaEnrichmentView, recheckAcceptedValues } = await import('../src/workspace/enrichment/non-fea-enrichment-view.js');
const { runResultState } = await import('../src/workspace/engineering-loads/support-load-summary.js');
const { projectDataStore } = await import('../src/workspace/project-data/project-data-store.js');
const { nonFeaEnrichmentStore } = await import('../src/workspace/enrichment/non-fea-enrichment-store.js');
const { evaluateCurrentTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const { buildSupportRestraintTable } = await import('../src/workspace/support-sites/support-restraint-table.js');
const { sampleAssumptionItems, sampleAssumptionSources } = await import('../src/workspace/sample-project/sample-assumption-notice.js');
const { buildSupportLoadSchedule } = await import('../src/workspace/report/support-load-schedule.js');

const G = 9.80665;

/** The canonical topology exactly as the 3D Edit view builds it. */
function canonicalAs3DEditBuildsIt() {
  const dataset = WorkspaceState.getSnapshot().dataset;
  const attachment = SupportRestraintStore.getAttachmentModel();
  const canonical = buildCanonicalTopologyFromWorkspaceDataset(dataset, TopologyStore.getGraph(), attachment, SupportRestraintStore.getRestraintModel());
  return isGovernedSjsonEditDraftSourceHash(canonical.sourceHash)
    ? enrichCanonicalSupportsWithExactOrigins(canonical, dataset, attachment)
    : canonical;
}

const supportGuard = (topology, nodeId) => topologyEditSupportGeometryDependencies(topology, {
  movedNodeIds: [nodeId], affectedEdgeIds: topologyEditAffectedEdgeIds(topology, [nodeId]),
});

const memory = new Map();
const draftStorage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };

function schedule(runtime) {
  const distribution = engineeringModelStore.getDistribution();
  const profile = projectDataStore.getProfile();
  const acceptedRecords = nonFeaEnrichmentStore.getSnapshot().acceptedRecords;
  return buildSupportLoadSchedule({
    distribution,
    horizontal: currentFrictionLoads(distribution),
    restraintTable: buildSupportRestraintTable({
      supportSiteModel: engineeringModelStore.getSupportSiteModel(),
      routePartitionModel: engineeringModelStore.getRoutePartitionModel(),
      profile,
    }),
    runtime,
    topologyCheck: evaluateCurrentTopologyCheck(),
    sampleAssumptions: sampleAssumptionItems({ acceptedRecords, profile }),
    assumptionSources: sampleAssumptionSources({ acceptedRecords }),
    createdAt: '2026-12-04T00:00:00.000Z',
  });
}

const caseById = (distribution, id) => distribution.loadCases.find((loadCase) => loadCase.loadCaseId === id);
const positionOf = (entity) => JSON.stringify(entity.properties?.geometry);

const base = canonicalAs3DEditBuildsIt();
const pipeEnds = new Set(base.edges.filter((edge) => edge.entityType === 'PIPE').flatMap((edge) => [edge.fromNodeId, edge.toNodeId]));
const before = {
  dataset: WorkspaceState.getSnapshot().dataset,
  graph: TopologyStore.getGraph(),
  distribution: engineeringModelStore.getDistribution(),
  sites: engineeringModelStore.getSupportSiteModel(),
};

test('1885S: 3D Edit refuses to move a node whose pipes carry supports (and says why)', () => {
  assert.equal(base.nodes.length, 169);
  assert.equal(base.edges.length, 127);
  const movable = base.nodes.filter((node) => supportGuard(base, node.id).length === 0);
  console.log(`movable nodes: ${movable.length} of ${base.nodes.length}; pipe ends: ${movable.filter((node) => pipeEnds.has(node.id)).length} of ${pipeEnds.size}`);
  const guarded = base.nodes.find((node) => pipeEnds.has(node.id) && supportGuard(base, node.id).length > 0);
  const session = new TopologyEditCertifiedSession(base);
  const intent = createTopologyEditCommandIntent('move-positive-z', updateTopologyEditSelection(createTopologyEditSelection(), guarded.id), base);
  assert.throws(() => session.execute(intent.commandType, intent.payload), (error) => error.code === SUPPORT_GEOMETRY_POLICY_REQUIRED);
  assert.equal(session.journal.activeCommandIds.length, 0, 'the draft stays at 0 edits');
});

test('1885S: Move +Z 100 mm, Commit -> Load Calc out of date and says what to do; Run again -> only the moved pipe\'s route changes, equilibrium holds', () => {
  assert.equal(runResultState(before.distribution), 'CURRENT');
  const session = new TopologyEditCertifiedSession(base);
  const node = base.nodes.find((row) => pipeEnds.has(row.id) && supportGuard(base, row.id).length === 0);
  const touched = base.edges.filter((edge) => edge.fromNodeId === node.id || edge.toNodeId === node.id);
  const pipe = touched.find((edge) => edge.entityType === 'PIPE');
  console.log(`moved node at z=${node.position.z}; its pieces: ${touched.map((edge) => `${edge.entityType} ${edge.componentKey}`).join(' | ')}`);

  // Select the node, Move +Z 100 mm: the draft holds 1 edit.
  const selection = updateTopologyEditSelection(createTopologyEditSelection(), node.id);
  const intent = createTopologyEditCommandIntent('move-positive-z', selection, session.currentTopology());
  assert.equal(intent.commandType, 'MOVE_NODE');
  assert.deepEqual(intent.payload.position, { ...node.position, z: node.position.z + 100 });
  assert.equal(session.execute(intent.commandType, intent.payload).disposition, 'ACCEPTED');
  assert.equal(session.journal.activeCommandIds.length, 1);

  // Commit.
  const commit = new TopologyEditLifecycleController({ getSession: () => session, storage: draftStorage }).commitDraft();
  assert.equal(commit.disposition, 'COMMITTED');

  // The model: only the two pieces at the node changed; every support kept its place.
  const dataset = WorkspaceState.getSnapshot().dataset;
  assert.notEqual(dataset, before.dataset, 'the workspace dataset is replaced');
  assert.notEqual(TopologyStore.getGraph(), before.graph, 'the topology graph is rebuilt');
  const now = new Map(dataset.entities.map((entity) => [entity.entityId, entity]));
  const changedEntities = before.dataset.entities.filter((entity) => positionOf(entity) !== positionOf(now.get(entity.entityId))).map((entity) => entity.entityId).sort();
  assert.deepEqual(changedEntities, touched.map((edge) => edge.componentKey).sort(), 'only the moved pipe and flange change');
  const sites = engineeringModelStore.getSupportSiteModel();
  assert.deepEqual(sites.sites.map((site) => site.siteId ?? site.id), before.sites.sites.map((site) => site.siteId ?? site.id), 'the same support sites');
  const movedNow = canonicalAs3DEditBuildsIt().nodes.find((row) => row.position.x === node.position.x && row.position.y === node.position.y && Math.abs(row.position.z - (node.position.z + 100)) < 1e-9);
  assert.ok(movedNow, 'the rebuilt topology has the node 100 mm higher');

  // Load Calc: out of date, export blocked, and the step bar says to re-check
  // the accepted values first (the Run refuses them until then).
  assert.equal(runResultState(engineeringModelStore.getDistribution()), 'STALE');
  assert.equal(schedule(null).exportBlocked.blocked, true, 'the schedule export is blocked');
  const bar = () => buildStepStates({
    readiness: createWorkflowReadiness({ datasetId: dataset.datasetId }, evaluateCurrentTopologyCheck()),
    runState: runResultState(engineeringModelStore.getDistribution()),
  });
  let states = bar();
  const enrichment = states.steps.find((step) => step.id === 'enrichment');
  assert.equal(states.nextStepId, 'enrichment', 'Enrichment is next, not Run');
  assert.equal(enrichment.status, 'Re-check values');
  assert.equal(enrichment.count, nonFeaEnrichmentStore.getSnapshot().acceptedRecords.length);
  assert.equal(states.steps.find((step) => step.id === 'run').status, 'Out of date');
  let refusal = null;
  let stop = run.eventBus.subscribe(ENGINEERING_MODEL_EVENTS.FAILED, (event) => { refusal = event; });
  assert.equal(engineeringModelController.calculateCurrentCommonInput(), null, 'Run before the re-check is refused');
  stop();
  assert.match(refusal?.message || '', /Accepted enrichment records are stale/u);

  // The user opens Enrichment and presses "Re-check accepted values".
  const pane = { innerHTML: '', dataset: {}, addEventListener() {}, querySelector: () => null, ownerDocument: null };
  renderNonFeaEnrichmentView(pane, () => {});
  assert.match(pane.innerHTML, /data-enrichment-rebind[^>]*>Re-check accepted values</u);
  recheckAcceptedValues(dataset.sharedModel);
  states = bar();
  assert.equal(states.nextStepId, 'run', 'after the re-check, Run is next');

  // Run again.
  refusal = null;
  stop = run.eventBus.subscribe(ENGINEERING_MODEL_EVENTS.FAILED, (event) => { refusal = event; });
  const runtime = engineeringModelController.calculateCurrentCommonInput();
  stop();
  assert.ok(runtime, `the Run goes through (refused: ${refusal?.code} ${refusal?.message})`);
  const after = engineeringModelStore.getDistribution();
  assert.equal(runResultState(after), 'CURRENT');
  assert.equal(schedule(runtime).exportBlocked.blocked, false, 'the export is open again');

  // Hand check: the pipe keeps its kg/m; the added weight is 50 mm of it
  // (75 mm long, now sqrt(75^2 + 100^2) = 125 mm).
  const pipeMass = (distribution) => caseById(distribution, 'EMPTY').contributionLedger.find((row) => row.entityId === pipe.componentKey).massKg;
  const kgPerM = pipeMass(before.distribution) / 0.075;
  assert.ok(Math.abs(pipeMass(after) / 0.125 - kgPerM) < 1e-9, 'same kg/m');
  for (const loadCase of after.loadCases) {
    const old = caseById(before.distribution, loadCase.loadCaseId);
    assert.equal(loadCase.equilibrium.status, 'PASSED', `${loadCase.loadCaseId} equilibrium`);
    const rise = loadCase.equilibrium.appliedForceN - old.equilibrium.appliedForceN;
    const reactionRise = loadCase.supportResults.reduce((sum, row) => sum + row.verticalForceN, 0) - old.supportResults.reduce((sum, row) => sum + row.verticalForceN, 0);
    assert.ok(Math.abs(reactionRise - rise) < 1e-6, `${loadCase.loadCaseId}: the reactions take the added weight`);
    console.log(`${loadCase.loadCaseId}: applied +${rise.toFixed(3)} N`);
  }
  const emptyRise = caseById(after, 'EMPTY').equilibrium.appliedForceN - caseById(before.distribution, 'EMPTY').equilibrium.appliedForceN;
  assert.ok(Math.abs(emptyRise - 0.050 * kgPerM * G) < 1e-6, `EMPTY +${emptyRise.toFixed(4)} N = 0.050 m x ${kgPerM.toFixed(3)} kg/m x g`);

  // Only the route the moved pipe hangs on changes. The pipe's own route has
  // no support; the Run carries it onto its header at the tee.
  for (const loadCase of after.loadCases) {
    const old = new Map(caseById(before.distribution, loadCase.loadCaseId).supportResults.map((row) => [row.supportSiteId, row.verticalForceN]));
    const routeOf = new Map(loadCase.contributionLedger.map((row) => [row.contributionId, row.routeId]));
    const routesOf = (row) => [...new Set(row.contributorIds.map((id) => routeOf.get(id)))];
    const changed = loadCase.supportResults.filter((row) => Math.abs(old.get(row.supportSiteId) - row.verticalForceN) > 1e-6);
    assert.ok(changed.length > 0, `${loadCase.loadCaseId}: some support takes the added weight`);
    const routes = new Set(changed.flatMap(routesOf));
    assert.equal(routes.size, 1, `${loadCase.loadCaseId}: one route changes (${[...routes].join(', ')})`);
    const [route] = routes;
    assert.ok(route.includes(pipe.componentKey.split(' ')[2].split('/').slice(0, 2).join('/')), `${loadCase.loadCaseId}: on the moved pipe's line (${route})`);
    loadCase.supportResults.filter((row) => !routesOf(row).includes(route))
      .forEach((row) => assert.equal(row.verticalForceN, old.get(row.supportSiteId), `${loadCase.loadCaseId} ${row.supportSiteId}: other routes unchanged`));
    if (loadCase.loadCaseId === 'EMPTY') console.log(`changed route: ${route}; ${changed.length} supports changed`);
  }
});
