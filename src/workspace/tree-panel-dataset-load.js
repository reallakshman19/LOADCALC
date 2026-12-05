/** Dataset file import and 3D Edit demo fixture loading for the Workspace tree. */
import { APPLICATION_EVENTS, EVENT_TOPICS } from './event-topics.js';

export const TOPOLOGY_EDIT_DEMO_FIXTURE_PATH = 'fixtures/topology-edit-20-element-demo.staged.json';
export const TOPOLOGY_EDIT_XYZ_BRANCH_SCENARIO_ID = 'XYZ-10-COMPONENT-BRANCH';
const TOPOLOGY_EDIT_DEMO_SOURCE_NAME = 'topology-edit-20-element-demo.staged.json';
const TOPOLOGY_EDIT_XYZ_BRANCH_SOURCE_NAME = 'topology-edit-xyz-10-element-branch.staged.json';

export async function loadTopologyEditDemo(panel, options = {}) {
  const fixtureUrl = options.fixtureUrl ?? topologyEditDemoUrl(panel);
  const fetchFn = options.fetchFn ?? browserFetch(panel);
  panel.demoButton.disabled = true;
  panel.clearError();
  panel.statusElement.textContent = 'Loading 20-element 3D Edit demo…';
  try {
    const response = await fetchFn(fixtureUrl, { cache: 'no-store' });
    if (!response?.ok) throw new Error(`Demo fixture request failed (${response?.status ?? 'no response'}).`);
    const sourceBytes = new Uint8Array(await response.arrayBuffer());
    const rawPackage = parseJsonBytes(sourceBytes);
    assertTopologyEditDemoPackage(rawPackage);
    await publishDatasetLoad(panel, TOPOLOGY_EDIT_DEMO_SOURCE_NAME, sourceBytes, rawPackage);
  } catch (error) {
    publishLoadFailure(panel, TOPOLOGY_EDIT_DEMO_SOURCE_NAME, error);
  } finally {
    panel.demoButton.disabled = false;
  }
}

export async function loadTopologyEditXyzBranchDemo(panel, options = {}) {
  const fixtureUrl = options.fixtureUrl ?? topologyEditDemoUrl(panel);
  const fetchFn = options.fetchFn ?? browserFetch(panel);
  const scenarioId = options.scenarioId ?? TOPOLOGY_EDIT_XYZ_BRANCH_SCENARIO_ID;
  panel.xyzBranchDemoButton.disabled = true;
  panel.clearError();
  panel.statusElement.textContent = 'Loading 10-element XYZ branch demo…';
  try {
    const response = await fetchFn(fixtureUrl, { cache: 'no-store' });
    if (!response?.ok) {
      throw new Error(`Demo fixture request failed (${response?.status ?? 'no response'}).`);
    }
    const fixtureBytes = new Uint8Array(await response.arrayBuffer());
    const fixturePackage = parseJsonBytes(fixtureBytes);
    const rawPackage = materializeTopologyEditDemoScenario(fixturePackage, scenarioId);
    const sourceBytes = encodeJsonPackage(rawPackage);
    await publishDatasetLoad(
      panel,
      TOPOLOGY_EDIT_XYZ_BRANCH_SOURCE_NAME,
      sourceBytes,
      rawPackage,
    );
  } catch (error) {
    publishLoadFailure(panel, TOPOLOGY_EDIT_XYZ_BRANCH_SOURCE_NAME, error);
  } finally {
    panel.xyzBranchDemoButton.disabled = false;
  }
}

export function materializeTopologyEditDemoScenario(
  value,
  scenarioId = TOPOLOGY_EDIT_XYZ_BRANCH_SCENARIO_ID,
) {
  assertTopologyEditDemoPackage(value);
  const scenarios = value.demo?.embeddedScenarios ?? [];
  const matches = scenarios.filter((row) => row?.id === scenarioId);
  if (matches.length !== 1) {
    throw new TypeError(
      `3D Edit demo fixture scenario ${scenarioId} resolved ${matches.length} records.`,
    );
  }
  const scenario = matches[0];
  assertTopologyEditEmbeddedScenario(scenario, new Set(value.objects.map((row) => row.id)));
  const materialized = cloneJson(value);
  const scenarioCopy = materialized.demo.embeddedScenarios
    .find((row) => row.id === scenarioId);
  materialized.packageHash = `${value.packageHash}:${scenario.id}:v1`;
  materialized.project = {
    ...materialized.project,
    name: `${value.project?.name ?? 'Topology Edit demo'} — ${scenario.name}`,
  };
  materialized.source = {
    ...materialized.source,
    kind: 'repository-fixture-scenario',
    derivedFrom: TOPOLOGY_EDIT_DEMO_FIXTURE_PATH,
    scenarioId: scenario.id,
  };
  materialized.objects.push(...scenarioCopy.objects);
  materialized.demo = {
    ...materialized.demo,
    objectCount: materialized.objects.length,
    pipingObjectCount: Number(value.demo?.pipingObjectCount ?? 0)
      + scenario.pipingObjectCount,
    supportObjectCount: Number(value.demo?.supportObjectCount ?? 0)
      + scenario.supportObjectCount,
    activeScenario: {
      id: scenario.id,
      name: scenario.name,
      hostObjectId: scenario.hostObjectId,
      rootComponentId: scenario.rootComponentId,
      branchElementCount: scenario.branchElementCount,
      axisCoverage: [...scenario.axisCoverage],
      componentCoverage: [...scenario.componentCoverage],
    },
  };
  return materialized;
}

function encodeJsonPackage(value) {
  return new TextEncoder().encode(`${JSON.stringify(value)}\n`);
}

export async function publishDatasetLoad(panel, sourceName, sourceBytes, parsedPackage = null) {
  const rawPackage = parsedPackage ?? parseJsonBytes(sourceBytes);
  const sourceSha256 = await sha256(sourceBytes);
  panel.eventBus.publish(EVENT_TOPICS.DATASET_LOAD_REQUESTED, {
    rawPackage,
    sourceName,
    sourceBytes,
    sourceSha256,
  });
}

export function parseJsonBytes(sourceBytes) {
  const text = decodeJsonBytes(sourceBytes)
    .replace(/^\uFEFF/u, '')
    // Deliberate control character: some exported SJSON/JSON files are
    // NUL-padded to a block boundary, and that padding must come off
    // before parsing.
    // eslint-disable-next-line no-control-regex
    .replace(/\u0000+$/u, '')
    .trim();
  if (!text) throw new TypeError('Dataset SJSON/JSON file is empty.');
  try {
    return JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new SyntaxError(`Dataset SJSON/JSON is invalid: ${detail}`);
  }
}

function decodeJsonBytes(sourceBytes) {
  let encoding = 'utf-8';
  let offset = 0;
  if (sourceBytes[0] === 0xff && sourceBytes[1] === 0xfe) {
    encoding = 'utf-16le';
    offset = 2;
  } else if (sourceBytes[0] === 0xfe && sourceBytes[1] === 0xff) {
    encoding = 'utf-16be';
    offset = 2;
  } else if (
    sourceBytes[0] === 0xef
    && sourceBytes[1] === 0xbb
    && sourceBytes[2] === 0xbf
  ) {
    offset = 3;
  }
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(sourceBytes.subarray(offset));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TypeError(`Dataset SJSON/JSON text encoding is invalid: ${detail}`);
  }
}

export function publishLoadFailure(panel, sourceName, error) {
  panel.eventBus.publish(EVENT_TOPICS.DATASET_LOAD_FAILED, {
    message: error instanceof Error ? error.message : String(error),
    sourceName,
  });
}

function assertTopologyEditDemoPackage(value) {
  if (value?.schema !== 'inputxml-managed-stage/v1') {
    throw new TypeError('3D Edit demo fixture has an unsupported staged JSON schema.');
  }
  if (!Array.isArray(value.objects) || value.objects.length !== 20) {
    throw new TypeError('3D Edit demo fixture must contain exactly 20 base objects.');
  }
  const ids = value.objects.map((row) => String(row?.id || ''));
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw new TypeError('3D Edit demo fixture object IDs must be present and unique.');
  }
  const scenarios = value.demo?.embeddedScenarios;
  if (scenarios === undefined) return;
  if (!Array.isArray(scenarios)) {
    throw new TypeError('3D Edit demo embedded scenarios must be an array.');
  }
  const scenarioIds = scenarios.map((row) => String(row?.id || ''));
  if (scenarioIds.some((id) => !id) || new Set(scenarioIds).size !== scenarioIds.length) {
    throw new TypeError('3D Edit demo scenario IDs must be present and unique.');
  }
  const baseIds = new Set(ids);
  scenarios.forEach((scenario) => assertTopologyEditEmbeddedScenario(scenario, baseIds));
}

function assertTopologyEditEmbeddedScenario(scenario, baseIds) {
  if (!scenario || typeof scenario !== 'object') {
    throw new TypeError('3D Edit demo embedded scenario must be an object.');
  }
  if (scenario.branchElementCount !== 10
    || scenario.pipingObjectCount !== 10
    || scenario.supportObjectCount !== 2
    || scenario.objectCount !== 12) {
    throw new TypeError(
      '3D Edit XYZ branch scenario must contain 10 piping elements and 2 supports.',
    );
  }
  if (!Array.isArray(scenario.objects) || scenario.objects.length !== 12) {
    throw new TypeError('3D Edit XYZ branch scenario object inventory is incomplete.');
  }
  if (!baseIds.has(scenario.hostObjectId) || !baseIds.has(scenario.rootComponentId)) {
    throw new TypeError('3D Edit XYZ branch scenario host and root must exist in the base demo.');
  }
  const scenarioIds = scenario.objects.map((row) => String(row?.id || ''));
  if (scenarioIds.some((id) => !id)
    || new Set(scenarioIds).size !== scenarioIds.length
    || scenarioIds.some((id) => baseIds.has(id))) {
    throw new TypeError('3D Edit XYZ branch scenario object IDs must be unique.');
  }
  const supportTypes = new Set(['REST', 'GUIDE', 'LINE_STOP', 'ANCHOR', 'SPRING']);
  const piping = scenario.objects.filter((row) => !supportTypes.has(row.type));
  const supports = scenario.objects.filter((row) => supportTypes.has(row.type));
  if (piping.length !== 10 || supports.length !== 2) {
    throw new TypeError('3D Edit XYZ branch scenario type counts do not match its authority.');
  }
  const supportTypeSet = new Set(supports.map((row) => row.type));
  if (!supportTypeSet.has('REST') || !supportTypeSet.has('GUIDE')) {
    throw new TypeError('3D Edit XYZ branch scenario requires one REST and one GUIDE.');
  }
  const attachedIds = supports.map((row) => row.attributes?.ATTACHED_COMPONENT_ID);
  if (attachedIds.some((id) => !scenarioIds.includes(id))
    || new Set(attachedIds).size !== attachedIds.length) {
    throw new TypeError(
      '3D Edit XYZ branch supports must attach to two different scenario components.',
    );
  }
  const axes = new Set();
  piping.forEach((row) => {
    const start = row.nativeParams?.startPoint;
    const end = row.nativeParams?.endPoint;
    if (!Array.isArray(start) || !Array.isArray(end)) return;
    ['X', 'Y', 'Z'].forEach((axis, index) => {
      if (Math.abs(Number(end[index]) - Number(start[index])) > 1e-9) axes.add(axis);
    });
  });
  if (!['X', 'Y', 'Z'].every((axis) => axes.has(axis))) {
    throw new TypeError('3D Edit XYZ branch scenario must traverse X, Y, and Z.');
  }
  const coverage = new Set(scenario.componentCoverage ?? []);
  if (!['TEE', 'PIPE', 'ELBO', 'REDUCER', 'VALVE', 'FLANGE', 'OLET']
    .every((type) => coverage.has(type))) {
    throw new TypeError('3D Edit XYZ branch scenario component coverage is incomplete.');
  }
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function ensureTopologyEditDemoButton(panel) {
  const existing = panel.rootElement.querySelector('[data-action="load-topology-edit-demo"]');
  if (existing) return existing;
  const actions = panel.requireElement('.dataset-toolbar__actions');
  const button = panel.rootElement.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'dataset-toolbar__demo-button';
  button.dataset.action = 'load-topology-edit-demo';
  button.title = 'Load the 20-element staged JSON fixture for 3D Edit testing';
  button.setAttribute('aria-label', 'Load 20-element 3D Edit demo');
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M4 7h8m-8 5h5m-5 5h8M15 5l4 2.3v4.6l-4 2.3-4-2.3V7.3L15 5Zm0 9.2V19m-4-7.1-3 1.8" />
  </svg><span>3D Demo</span><span class="dataset-toolbar__demo-count">20</span>`;
  actions.append(button);
  return button;
}

export function ensureTopologyEditXyzBranchDemoButton(panel) {
  const existing = panel.rootElement.querySelector(
    '[data-action="load-topology-edit-xyz-branch-demo"]',
  );
  if (existing) return existing;
  const actions = panel.requireElement('.dataset-toolbar__actions');
  const button = panel.rootElement.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'dataset-toolbar__demo-button';
  button.dataset.action = 'load-topology-edit-xyz-branch-demo';
  button.title = 'Load the embedded 10-element XYZ component branch with two supports';
  button.setAttribute('aria-label', 'Load 10-element XYZ branch demo');
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M4 18V6m0 6h7m0 0V5m0 7h7m-7 0v7m7-10 2 3-2 3" />
  </svg><span>XYZ Branch</span><span class="dataset-toolbar__demo-count">10+2</span>`;
  actions.append(button);
  return button;
}

/**
 * "Sample 1885S": loads the 1885S model, masters, sample Line List and
 * fitting weights in one click, then opens Load Calc at the Run step.
 */
export async function loadSampleProjectFromToolbar(panel, options = {}) {
  panel.sampleProjectButton.disabled = true;
  panel.clearError();
  try {
    const { loadSampleProject, sampleProjectSummary } = await import('./sample-project/load-sample-project.js');
    const result = await loadSampleProject({
      eventBus: panel.eventBus,
      fetchFn: options.fetchFn ?? browserFetch(panel),
      onProgress: (text) => { panel.statusElement.textContent = text; },
    });
    panel.eventBus.publish(APPLICATION_EVENTS.CHANGE_REQUESTED, { viewId: 'LOAD_CALC', source: 'navigation' });
    panel.eventBus.publish(EVENT_TOPICS.LOAD_CALC_SUBTAB_REQUESTED, {
      tab: result.inputCheck === 'READY' ? 'verify' : 'preflight',
    });
    panel.statusElement.textContent = sampleProjectSummary(result);
  } catch (error) {
    publishLoadFailure(panel, 'Sample 1885S', error);
  } finally {
    panel.sampleProjectButton.disabled = false;
  }
}

export function ensureSampleProjectButton(panel) {
  const existing = panel.rootElement.querySelector('[data-action="load-sample-project"]');
  if (existing) return existing;
  const actions = panel.requireElement('.dataset-toolbar__actions');
  const button = panel.rootElement.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'dataset-toolbar__demo-button';
  button.dataset.action = 'load-sample-project';
  button.title = 'Load the 1885S sample project: model, masters, sample Line List and fitting weights (5 are SAMPLE ASSUMPTION placeholders). Then press Run.';
  button.setAttribute('aria-label', 'Load the 1885S sample project');
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M4 7h16M4 12h10M4 17h7m8-3v6m-3-3h6" />
  </svg><span>Sample 1885S</span>`;
  actions.prepend(button);
  return button;
}

function topologyEditDemoUrl(panel) {
  const baseUrl = String(import.meta.env?.BASE_URL || '/');
  const root = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(`${root}${TOPOLOGY_EDIT_DEMO_FIXTURE_PATH}`, panel.rootElement.ownerDocument.baseURI).href;
}

function browserFetch(panel) {
  const browserWindow = panel.rootElement.ownerDocument.defaultView;
  const fetchFn = browserWindow?.fetch ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') throw new Error('Fetch is unavailable; the 3D Edit demo cannot be loaded.');
  return fetchFn.bind(browserWindow ?? globalThis);
}

async function sha256(sourceBytes) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 is unavailable; the dataset cannot be imported without source-hash evidence.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', sourceBytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
