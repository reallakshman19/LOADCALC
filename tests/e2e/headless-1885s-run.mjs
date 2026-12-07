// End-to-end 1885S Load Calc Run in Node, no browser.
//
// Drives the app's own controllers and stores in the same order as the
// browser benchmark (benchmarks/browser/1885s-run-steps.js). Steps 1-5 are
// the Workspace "Sample 1885S" button's own function
// (src/workspace/sample-project/load-sample-project.js):
//   1. load public/fixtures/Sjson.json (dataset, topology, supports, load path)
//   2. bundled masters (piping class, weights, material map) auto-normalise
//   3. upload a Line List into Master Data
//   4. proposals from approved masters -> accept; clear-winner fitting weights -> accept
//   5. the 5 SAMPLE ASSUMPTION fitting weights -> accept
//   6. Run (Option B, the AUTO method), then the friction / line stop / guide view
//      and the Results pane markup, exactly as the Load Calc controller builds them.
//
// The stores are app singletons, so call runHeadless1885S once per process
// (the test runner gives every test file its own process).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export const SAMPLE_LINE_LIST = 'public/master-data/sample-1885s-line-list.csv';
// The client Line List is local only (public/fixtures/AML-*.xlsx, in
// .git/info/exclude) and never committed; it is found by that pattern so its
// document number stays out of the repo. LOADCALC_E2E_SAMPLE_ONLY=1 runs as if
// it were absent.
export const REAL_LINE_LIST = findClientLineList();
export const hasRealLineList = () => !process.env.LOADCALC_E2E_SAMPLE_ONLY && REAL_LINE_LIST !== null;

function findClientLineList() {
  const folder = ROOT + 'public/fixtures';
  if (!existsSync(folder)) return null;
  const name = readdirSync(folder).filter((file) => /^AML-.*\.xlsx$/iu.test(file)).sort()[0];
  return name ? `public/fixtures/${name}` : null;
}

// SAMPLE ASSUMPTION (owner-approved 2026-11-26): placeholder catalogue weights
// for the 5 fittings with no master row. Same list as the browser benchmark;
// the tests check the sample project's JSON file still holds exactly these.
export const SAMPLE_FITTING_WEIGHTS = Object.freeze([
  ['=1006649732/51284', 408, 'Flanged Control Valve DN150 900# RF'],
  ['=1006649732/51463', 15, 'Weldneck Flange DN50 900#'],
  ['=1006649732/51476', 4, 'Weldneck Flange DN20 900# (no DN20 blind row)'],
  ['=1006649732/51483', 4, 'Weldneck Flange DN20 900# (no DN20 blind row)'],
  ['=1006649732/51485', 3, 'Weldneck Flange DN15 900#'],
]);

/**
 * Run options for another model kept as a folder of LOADCALC input files
 * (benchmarks/models/<id>/: sjson.json, line-list.csv, fitting-weights.json,
 * project-data.json), e.g. a converted Simplified_Analysis benchmark.
 * @param {string} folder path from the repo root
 */
export function modelFolderRunOptions(folder) {
  const read = (name) => JSON.parse(readFileSync(`${ROOT}${folder}/${name}`, 'utf8'));
  const sjson = read('sjson.json');
  return {
    transformModel: () => sjson,
    lineListPath: `${folder}/line-list.csv`,
    fittingWeights: read('fitting-weights.json'),
    projectData: read('project-data.json'),
  };
}

let used = false;

/**
 * @param {object} [options]
 * @param {string} [options.lineListPath]
 * @param {(raw: object[]) => object[]} [options.transformModel] changes the raw
 *   Sjson.json before it loads (tests that compare a changed model)
 * @param {{ source: string, weights: { entityId: string, weightKg: number, basis: string }[] }} [options.fittingWeights]
 *   fitting weights accepted as records after the sample's own (another model,
 *   e.g. a benchmark with its own fitting masses)
 * @param {{ path: string, value: unknown, evidence: object }[]} [options.projectData]
 *   approved Project Data values set before the Run (another model's own project)
 */
export async function runHeadless1885S({ lineListPath = SAMPLE_LINE_LIST, transformModel = null, fittingWeights = null, projectData = [] } = {}) {
  if (used) throw new Error('runHeadless1885S runs once per process (app stores are singletons).');
  used = true;
  servePublicFolderToFetch(transformModel);
  // Topology review records live in browser storage; in Node, an in-memory one.
  if (!globalThis.localStorage) globalThis.localStorage = memoryStorage();
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => { warnings.push(args.map(String).join(' ')); };
  try {
    return await run(lineListPath, warnings, fittingWeights, projectData);
  } finally {
    console.warn = originalWarn;
  }
}

async function run(lineListPath, warnings, fittingWeights, projectData) {
  const { EventBus } = await import('../../src/workspace/event-bus.js');
  const { WorkspaceState } = await import('../../src/workspace/workspace-state.js');
  const { DatasetController } = await import('../../src/workspace/dataset-controller.js');
  const { EngineeringModelController, ENGINEERING_MODEL_EVENTS } = await import('../../src/workspace/engineering-model-controller.js');
  const { engineeringModelStore } = await import('../../src/workspace/engineering-model-store.js');
  const { SharedModelController } = await import('../../src/workspace/shared-model-controller.js');
  const { TopologyController } = await import('../../src/workspace/topology-controller.js');
  const { TopologyStore } = await import('../../src/workspace/topology-store.js');
  const { SupportRestraintController } = await import('../../src/workspace/support-restraint-controller.js');
  const { SupportRestraintStore } = await import('../../src/workspace/support-restraint-store.js');
  const { ModelLoadController } = await import('../../src/workspace/model-load-controller.js');
  const { ModelLoadStore } = await import('../../src/workspace/model-load-store.js');
  const { SupportLoadScreeningController } = await import('../../src/workspace/support-load-screening-controller.js');
  const { SupportLoadScreeningStore } = await import('../../src/workspace/support-load-screening-store.js');
  const { masterDataController } = await import('../../src/workspace/master-data-controller.js');
  const { projectDataStore } = await import('../../src/workspace/project-data/project-data-store.js');
  const { loadSampleProject } = await import('../../src/workspace/sample-project/load-sample-project.js');
  const { sampleAssumptionItems } = await import('../../src/workspace/sample-project/sample-assumption-notice.js');
  const { nonFeaEnrichmentStore } = await import('../../src/workspace/enrichment/non-fea-enrichment-store.js');
  const { currentFrictionLoads } = await import('../../src/workspace/load-calc-consumer-controller.js');
  const { buildSupportRestraintTable } = await import('../../src/workspace/support-sites/support-restraint-table.js');
  const { renderEngineeringLoadPane } = await import('../../src/workspace/load-calc-current-system-view.js');

  // Same controllers, same order as bootstrap.js, without the panels.
  new DatasetController(EventBus, WorkspaceState).init();
  const engineeringModelController = new EngineeringModelController(EventBus, WorkspaceState, masterDataController);
  engineeringModelController.init();
  new SharedModelController(EventBus, WorkspaceState, null).init();
  new TopologyController(EventBus, TopologyStore, null).init();
  new SupportRestraintController(EventBus, SupportRestraintStore, TopologyStore, null).init();
  new ModelLoadController(EventBus, ModelLoadStore, null).init();
  new SupportLoadScreeningController(EventBus, SupportLoadScreeningStore, null).init();

  // 1-5. Model, masters, Line List, proposals and fitting weights: the same
  // function as the Workspace "Sample 1885S" button. The sample Line List is
  // fetched from public/ as the button does; another Line List is passed in.
  const loaded = await loadSampleProject({
    eventBus: EventBus,
    baseUrl: '/',
    lineList: lineListPath === SAMPLE_LINE_LIST ? null : {
      bytes: new Uint8Array(readFileSync(ROOT + lineListPath)),
      fileName: lineListPath.split('/').pop(),
    },
  });
  const { dataset, lineRows } = loaded;
  if (fittingWeights) {
    // The sample's 5 placeholder weights name 1885S fittings; another model has none of them.
    loaded.sampleAssumptionWeights.forEach((row) => nonFeaEnrichmentStore.removeAccepted(`sample-assumption:COMPONENT_WEIGHT:${row.entityId}`));
    for (const row of fittingWeights.weights) {
      const recordId = `model-fitting-weight:COMPONENT_WEIGHT:${row.entityId}`;
      nonFeaEnrichmentStore.stageProposal({
        proposalId: recordId, rationale: `${fittingWeights.source}: ${row.basis}.`,
        record: {
          recordId, selectorKind: 'ENTITY', selectorKey: row.entityId, fieldId: 'COMPONENT_WEIGHT',
          value: row.weightKg, unit: 'kg', authority: 'ACCEPTED_OVERRIDE', sourceId: fittingWeights.source,
          revision: '2026-12-07', evidence: { source: fittingWeights.source, locator: row.entityId },
        },
      });
    }
    nonFeaEnrichmentStore.acceptAllProposals();
  }
  projectData.forEach(({ path, value, evidence }) => projectDataStore.update(path, value, evidence, true));

  // Check Topology (step 2), as the Load Calc controller evaluates it.
  const { evaluateCurrentTopologyCheck } = await import('../../src/workspace/topology-edit/topology-edit-check-runtime.js');
  const { topologyEditFindingReviewStore } = await import('../../src/workspace/topology-edit/topology-edit-finding-review-store.js');
  const beforeSkips = evaluateCurrentTopologyCheck();

  // The Run refuses while pipe continuity problems are open.
  let refusal = null;
  const stopListening = EventBus.subscribe(ENGINEERING_MODEL_EVENTS.FAILED, (event) => { refusal = event; });
  const refusedRuntime = engineeringModelController.calculateCurrentCommonInput();
  stopListening();
  // TEST ASSUMPTION (not an owner decision): the open continuity problems are
  // skipped as a user would, with a reason, so the Run can go on.
  const continuitySkips = beforeSkips.blockingFindings
    .filter((finding) => finding.reviewCategory === 'CONTINUITY')
    .map((finding) => {
      topologyEditFindingReviewStore.skipFinding(beforeSkips, finding.id, 'ACCEPTED_FOR_CURRENT_CALCULATION', new Date().toISOString());
      return finding.kind;
    });
  const continuityGate = {
    refusedBeforeSkips: { ran: Boolean(refusedRuntime), code: refusal?.code ?? null, openCount: refusal?.continuityOpenCount ?? null },
    skipped: continuitySkips,
  };

  const topologyCheckSnapshot = evaluateCurrentTopologyCheck();
  const topologyCheck = {
    state: topologyCheckSnapshot.state,
    blocking: topologyCheckSnapshot.blockingIssueCount,
    openReview: topologyCheckSnapshot.reviewIssueCount,
    openReviewKinds: topologyCheckSnapshot.reviewFindings.map((finding) => finding.kind),
    projectDataClassified: topologyCheckSnapshot.projectDataClassifiedSupports
      .map((row) => `${row.tag} ${row.type}`),
    continuity: topologyCheckSnapshot.continuity?.summaryText ?? null,
    continuityOpen: topologyCheckSnapshot.blockingFindings
      .filter((finding) => finding.reviewCategory === 'CONTINUITY').map((finding) => finding.kind),
    skipped: topologyCheckSnapshot.skippedIssueCount,
  };

  // 6. Run, through the same controller method as the Run button.
  let failure = null;
  EventBus.subscribe(ENGINEERING_MODEL_EVENTS.FAILED, (event) => { failure = event; });
  const runtime = engineeringModelController.calculateCurrentCommonInput();
  if (!runtime) throw new Error(`Run failed: ${failure?.code} ${failure?.message}`);
  const distribution = engineeringModelStore.getDistribution();
  const profile = projectDataStore.getProfile();
  const supportSiteModel = engineeringModelStore.getSupportSiteModel();
  const routePartitionModel = engineeringModelStore.getRoutePartitionModel();
  // Friction, line stops and guides exactly as the Load Calc controller builds
  // them for the Results page (from the same stores).
  const horizontal = currentFrictionLoads(distribution);
  const restraintTable = buildSupportRestraintTable({ supportSiteModel, routePartitionModel, profile });
  // The SAMPLE ASSUMPTION notice the Load Calc controller puts on the Results page.
  const sampleAssumptions = sampleAssumptionItems({
    acceptedRecords: nonFeaEnrichmentStore.getSnapshot().acceptedRecords, profile,
  });

  // Results pane, with the arguments the Load Calc controller passes.
  const renderPane = () => {
    const pane = { innerHTML: '' };
    renderEngineeringLoadPane(
      pane, engineeringModelStore.getDistribution(), supportSiteModel, routePartitionModel,
      engineeringModelStore.getAuthorizedExecution(), null,
      engineeringModelStore.getCurrentCommonInputExecution(), horizontal,
    );
    return pane.innerHTML;
  };
  const paneHtml = renderPane();

  // Opening the Project Data or Calculation Defaults screen after the Run: both
  // write the product defaults on first open. The Run must stay current.
  const { nonFeaCommonInputStore } = await import('../../src/workspace/non-fea-common-input-store.js');
  const screenWrite = projectDataStore.applyProductDefaults();
  const afterScreensOpen = {
    screenWroteDefaults: screenWrite !== null,
    commonInputStale: nonFeaCommonInputStore.getSnapshot().staleness?.stale ?? null,
    paneUnchanged: renderPane() === paneHtml,
  };

  return {
    dataset, profile, lineRows, distribution, runtime, horizontal, restraintTable,
    supportSiteModel, routePartitionModel, paneHtml, warnings, sampleAssumptions, afterScreensOpen, topologyCheck, continuityGate,
    // The Run button's controller and the app EventBus, for tests that run again.
    engineeringModelController, eventBus: EventBus,
    inputs: {
      proposals: loaded.proposals,
      fittingClearWinners: loaded.fittingClearWinners,
      fittingReviewRows: loaded.fittingReviewRows,
      sampleAssumptionWeights: loaded.sampleAssumptionWeights,
      acceptedRecords: loaded.acceptedRecords,
      pendingProposals: loaded.pendingProposals,
      inputCheck: loaded.inputCheck,
      readyMethods: loaded.readyMethods,
    },
  };
}

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { items.set(key, String(value)); },
    removeItem: (key) => { items.delete(key); },
    clear: () => { items.clear(); },
  };
}

// The app fetches bundled masters from the site root ('/master-data/...');
// in Node those paths are read from public/.
function servePublicFolderToFetch(transformModel = null) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (typeof url === 'string' && url.startsWith('/')) {
      const path = ROOT + 'public' + decodeURIComponent(url.split('?')[0]);
      if (!existsSync(path)) return new Response('not found', { status: 404 });
      if (transformModel && path.endsWith('/fixtures/Sjson.json')) {
        const changed = transformModel(JSON.parse(readFileSync(path, 'utf8')));
        return new Response(JSON.stringify(changed), { status: 200 });
      }
      return new Response(readFileSync(path), { status: 200 });
    }
    return realFetch(url, init);
  };
}

export function caseOf(distribution, loadCaseId) {
  return distribution.loadCases.find((loadCase) => loadCase.loadCaseId === loadCaseId);
}

export function tagOf(row) {
  return (row.tags || []).find((tag) => tag.startsWith('PS-')) || (row.tags || [])[0] || row.siteId;
}
