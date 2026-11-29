// Check Topology shows pipe continuity: problems are BLOCK findings that the
// user fixes or skips (reason required); a Skip stays with its own point.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const items = new Map();
globalThis.localStorage = {
  getItem: (key) => (items.has(key) ? items.get(key) : null),
  setItem: (key, value) => { items.set(key, String(value)); },
  removeItem: (key) => { items.delete(key); },
  clear: () => { items.clear(); },
};

const { buildRoutePartitionModel } = await import('../src/workspace/routes/route-partition-model.js');
const { buildContinuityModel } = await import('../src/workspace/routes/continuity-model.js');
const { evaluateCanonicalTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const { topologyEditFindingReviewStore } = await import('../src/workspace/topology-edit/topology-edit-finding-review-store.js');
const { renderLoadCalcTopologyPane } = await import('../src/workspace/load-calc-current-system-view.js');

const PROFILE = JSON.parse(readFileSync(new URL('../project-data/1885s-project-data-profile.json', import.meta.url), 'utf8'));
const P = (x, y = 0, z = 0) => ({ x, y, z });
const part = (id, branchId, start, end, entityType = 'PIPE') => ({
  entityId: id, entityType, branchId, lineKey: 'L1', category: 'pipe', properties: { geometry: { start, end }, attributes: {} },
});
const branch = (id, attributes) => ({
  entityId: id, entityType: 'BRANCH', branchId: id, lineKey: 'L1', category: 'component',
  properties: { geometry: { boreMm: 100 }, attributes },
});
const rest = (siteId, positionMm) => ({ siteId, positionMm, branchIds: [], assemblies: [{ members: [{ sourceType: 'REST' }] }] });

// Branch A ends at an open flange (a dead end); branch Z is elsewhere.
function dataset({ flangeEndX = 1100, zShift = 0 } = {}) {
  return {
    datasetId: 'continuity-ui-test',
    entities: [
      branch('A', { HPOS: P(0), TPOS: P(flangeEndX), HREF: '/OUT/1', TREF: null }),
      part('A-1', 'A', P(0), P(1000)),
      part('A-F', 'A', P(1000), P(flangeEndX), 'FLAN'),
      branch('Z', { HPOS: P(0, 9000 + zShift), TPOS: P(1000, 9000 + zShift), HREF: '/OUT/8', TREF: '/OUT/9' }),
      part('Z-1', 'Z', P(0, 9000 + zShift), P(1000, 9000 + zShift)),
    ],
  };
}
const sites = [rest('S1', P(500)), rest('S9', P(500, 9000)), rest('S9b', P(500, 9500))];

function check(input = {}, extraIssues = false) {
  const data = dataset(input);
  const routePartitionModel = buildRoutePartitionModel(data, PROFILE);
  const model = buildContinuityModel({ dataset: data, routePartitionModel, supportSiteModel: { sites }, profile: PROFILE });
  const canonicalTopology = extraIssues
    ? { nodes: [{ id: 'n-orphan', position: P(50, 50) }], edges: [], canonicalTopologyHash: 'canon-2' }
    : { nodes: [], edges: [], canonicalTopologyHash: 'canon-1' };
  return evaluateCanonicalTopologyCheck({
    dataset: data,
    topologyGraph: { semanticHash: 'graph-1' },
    canonicalTopology,
    basisKey: null,
    exactToleranceMm: 6,
    projectDataProfile: PROFILE,
    continuity: { state: 'READY', model, error: null },
  });
}

const continuityFindings = (snapshot) => snapshot.findings.filter((row) => row.reviewCategory === 'CONTINUITY');
const now = () => new Date().toISOString();

test('A continuity problem is a BLOCK finding with its point fingerprint; the snapshot keeps every point', () => {
  const snapshot = check();
  const [deadEnd] = continuityFindings(snapshot);
  assert.equal(snapshot.state, 'BLOCKED');
  assert.equal(deadEnd.kind, 'CONTINUITY_DEAD_END');
  assert.equal(deadEnd.disposition, 'BLOCK');
  assert.equal(deadEnd.sourceLabel, 'Dead end');
  assert.ok(deadEnd.fingerprint && deadEnd.positionMm);
  assert.deepEqual(deadEnd.sourceScope.entityIds, ['A-F']);
  assert.equal(snapshot.continuity.state, 'READY');
  assert.equal(snapshot.continuity.problemCount, 1);
  assert.equal(snapshot.continuity.counts.MODEL_BOUNDARY, 3);
  assert.equal(snapshot.continuity.points.length, 4);
});

test('Skip (reason required) clears the block; it stays while that point is unchanged', () => {
  items.clear();
  const first = check();
  const [deadEnd] = continuityFindings(first);
  assert.throws(() => topologyEditFindingReviewStore.skipFinding(first, deadEnd.id, '', now()), /reason is required/u);
  topologyEditFindingReviewStore.skipFinding(first, deadEnd.id, 'OPEN_END_IS_CORRECT', now());
  const after = check();
  assert.equal(continuityFindings(after)[0].reviewDisposition, 'SKIPPED');
  assert.equal(after.blockingIssueCount, 0);
  assert.equal(after.skippedIssueCount, 1);
  // Something else changed (another branch moved, a new canonical finding): still skipped.
  const elsewhere = check({ zShift: 300 }, true);
  assert.equal(continuityFindings(elsewhere)[0].reviewDisposition, 'SKIPPED');
  // That point changed (the flange end moved): open again.
  const moved = check({ flangeEndX: 1150 });
  assert.equal(continuityFindings(moved)[0].reviewDisposition, 'OPEN');
  assert.equal(moved.state, 'BLOCKED');
});

test('Restore reopens a skipped continuity problem', () => {
  items.clear();
  const first = check();
  const [deadEnd] = continuityFindings(first);
  topologyEditFindingReviewStore.skipFinding(first, deadEnd.id, 'OPEN_END_IS_CORRECT', now());
  topologyEditFindingReviewStore.restoreFinding(check(), deadEnd.id, now());
  assert.equal(continuityFindings(check())[0].reviewDisposition, 'OPEN');
});

test('A continuity check that cannot run is a system blocker that cannot be skipped', () => {
  const data = dataset();
  const snapshot = evaluateCanonicalTopologyCheck({
    dataset: data, topologyGraph: { semanticHash: 'graph-1' },
    canonicalTopology: { nodes: [], edges: [], canonicalTopologyHash: 'canon-1' },
    basisKey: null, exactToleranceMm: 6, projectDataProfile: PROFILE,
    continuity: { state: 'FAILED', model: null, error: 'count failed' },
  });
  const failed = snapshot.findings.find((row) => row.kind === 'CONTINUITY_CHECK_FAILED');
  assert.ok(failed);
  assert.equal(snapshot.state, 'BLOCKED');
  assert.throws(() => topologyEditFindingReviewStore.skipFinding(snapshot, failed.id, 'ACCEPTED_FOR_CURRENT_CALCULATION', now()));
});

test('Check Topology page: a gap gets "Fix in 3D", or "Auto-fix in 3D (draft)" at 6 mm or less', () => {
  const ready = { status: 'READY', summary: { physicalLocationCount: 2, routeCount: 2 }, blockers: [] };
  const pane = (gapMm) => {
    const data = {
      datasetId: `continuity-gap-${gapMm}`,
      entities: [
        branch('A', { HPOS: P(0), TPOS: P(1000), HREF: '/OUT/1', TREF: 'B' }),
        branch('B', { HPOS: P(1000 + gapMm), TPOS: P(3000), HREF: 'A', TREF: '/OUT/2' }),
        part('A-1', 'A', P(0), P(1000)),
        part('B-1', 'B', P(1000 + gapMm), P(3000)),
      ],
    };
    const routePartitionModel = buildRoutePartitionModel(data, PROFILE);
    const model = buildContinuityModel({ dataset: data, routePartitionModel, supportSiteModel: { sites: [rest('S1', P(500)), rest('S2', P(2000))] }, profile: PROFILE });
    const snapshot = evaluateCanonicalTopologyCheck({
      dataset: data, topologyGraph: { semanticHash: 'graph-1' },
      canonicalTopology: { nodes: [], edges: [], canonicalTopologyHash: `canon-gap-${gapMm}` },
      basisKey: null, exactToleranceMm: 6, projectDataProfile: PROFILE,
      continuity: { state: 'READY', model, error: null },
    });
    assert.equal(snapshot.continuity.points.find((row) => row.type === 'BROKEN_JOINT').ends.length, 2);
    const container = { innerHTML: '' };
    renderLoadCalcTopologyPane(container, ready, ready, snapshot, '', null);
    return container.innerHTML;
  };
  assert.match(pane(40), /data-load-calc-continuity-fix="continuity:BROKEN_JOINT:[^"]+">Fix in 3D</u);
  assert.match(pane(4), />Auto-fix in 3D \(draft\)</u);
});

test('Check Topology page: a "Pipe continuity" section with Show in 3D, Skip and Restore', () => {
  items.clear();
  const ready = { status: 'READY', summary: { physicalLocationCount: 3, routeCount: 2 }, blockers: [] };
  const open = check();
  const pane = { innerHTML: '' };
  renderLoadCalcTopologyPane(pane, ready, ready, open, '', null);
  const html = pane.innerHTML;
  assert.match(html, /<h3>Pipe continuity \(what the Run uses\)<\/h3>/u);
  assert.match(html, /data-continuity-count="open" data-tone="problem"><strong>1<\/strong> to fix or skip/u);
  assert.match(html, /data-continuity-count="MODEL_BOUNDARY" data-tone="info"><strong>3<\/strong> boundaries/u);
  assert.match(html, /data-continuity-type="DEAD_END" data-review="OPEN"/u);
  assert.match(html, /data-non-fea-investigation-entity-id="A-F">Show in 3D/u);
  assert.match(html, /<option value="OPEN_END_IS_CORRECT">Open end is correct \(vent, drain, instrument\)<\/option>/u);
  assert.match(html, /1 pipe continuity problem to fix or skip before Run\./u);
  assert.doesNotMatch(html, /Geometry &amp; gap findings/u, 'continuity is not listed again with the canonical findings');
  const [deadEnd] = continuityFindings(open);
  topologyEditFindingReviewStore.skipFinding(open, deadEnd.id, 'OPEN_END_IS_CORRECT', now());
  const skippedPane = { innerHTML: '' };
  renderLoadCalcTopologyPane(skippedPane, ready, ready, check(), '', null);
  assert.match(skippedPane.innerHTML, /data-review="SKIPPED"/u);
  assert.match(skippedPane.innerHTML, /Skipped: Open end is correct \(vent, drain, instrument\)\. The Run treats it as a free end\./u);
  assert.match(skippedPane.innerHTML, /data-load-calc-topology-restore="continuity:DEAD_END:/u);
  assert.match(skippedPane.innerHTML, /data-continuity-count="skipped" data-tone="skipped"><strong>1<\/strong> skipped/u);
});

test('Results line: the continuity this Run used, in plain words', async () => {
  const { continuityUsedLine } = await import('../src/workspace/routes/continuity-review-words.js');
  const record = { jointCount: 6, branchOffCount: 5, sourceRouteCount: 12, runRouteCount: 6 };
  const topologyCheck = {
    continuity: { counts: { MODEL_BOUNDARY: 3 } },
    findings: [
      { reviewCategory: 'CONTINUITY', reviewDisposition: 'SKIPPED' },
      { reviewCategory: 'CONTINUITY', reviewDisposition: 'SKIPPED' },
      { reviewCategory: 'TOPOLOGY', reviewDisposition: 'SKIPPED' },
    ],
  };
  assert.equal(continuityUsedLine(record, topologyCheck),
    'Continuity used by this Run: 6 joints joined, 5 branch-offs carried to the header (12 pipe pieces solved as 6); 3 model boundaries and 2 skipped points are free pipe ends.');
  assert.match(continuityUsedLine(null, topologyCheck), /did not join pipe across branches/u);
});
