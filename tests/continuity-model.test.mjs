// Continuity preflight: every open pipe end the Run sees gets exactly one
// type; geometry and the model's own head/tail references must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRoutePartitionModel } from '../src/workspace/routes/route-partition-model.js';
import {
  buildContinuityModel,
  continuitySummaryText,
  CONTINUITY_AUTO_FIX_GAP_MM,
} from '../src/workspace/routes/continuity-model.js';
import { TOPOLOGY_EDIT_MAXIMUM_AUTOFIX_GAP_MM } from '../src/workspace/topology-edit/topology-edit-gap-autofix-policy.js';
import { assertChainageContinuous } from './e2e/continuity-checks.mjs';

// The 1885S profile: 1 mm port tolerance, REST carries vertical load.
const PROFILE = JSON.parse(readFileSync(new URL('../project-data/1885s-project-data-profile.json', import.meta.url), 'utf8'));

const P = (x, y = 0, z = 0) => ({ x, y, z });
const part = (id, branchId, start, end, entityType = 'PIPE') => ({
  entityId: id, entityType, branchId, lineKey: 'L1', category: 'pipe',
  properties: { geometry: { start, end }, attributes: {} },
});
const branch = (id, { head, tail, href = null, tref = null, bore = 100 }) => ({
  entityId: id, entityType: 'BRANCH', branchId: id, lineKey: 'L1', category: 'component',
  properties: { geometry: { boreMm: bore }, attributes: { HPOS: head, TPOS: tail, HREF: href, TREF: tref } },
});
const rest = (siteId, positionMm) => ({
  siteId, positionMm, branchIds: [], assemblies: [{ members: [{ sourceType: 'REST' }] }],
});

function check(entities, sites = []) {
  const dataset = { datasetId: 'continuity-test', entities };
  const routePartitionModel = buildRoutePartitionModel(dataset, PROFILE);
  return buildContinuityModel({ dataset, routePartitionModel, supportSiteModel: { sites }, profile: PROFILE });
}
const types = (model) => Object.fromEntries(Object.entries(model.counts).filter(([, n]) => n > 0));
const only = (model, type) => model.points.filter((row) => row.type === type);

// Two branches A -> B meeting at x = 1000, both ends of the line outside the model.
function twoBranchLine({ gapMm = 0, aTref = 'B', bHref = 'A' } = {}) {
  return [
    branch('A', { head: P(0), tail: P(1000), href: '/OUT/1', tref: aTref }),
    branch('B', { head: P(1000 + gapMm), tail: P(3000), href: bHref, tref: '/OUT/2' }),
    part('A-1', 'A', P(0), P(1000)),
    part('B-1', 'B', P(1000 + gapMm), P(3000)),
  ];
}
const twoBranchSites = [rest('S1', P(500)), rest('S2', P(2000))];

test('A joint the model confirms is joined; the line ends outside are boundaries; nothing blocks', () => {
  const model = check(twoBranchLine(), twoBranchSites);
  assert.deepEqual(types(model), { JOINT: 1, MODEL_BOUNDARY: 2 });
  assert.equal(model.problemCount, 0);
  assert.equal(model.endCount, 4);
  assert.equal(only(model, 'JOINT')[0].evidence, 'SOURCE_AND_GEOMETRY');
  assert.equal(only(model, 'JOINT')[0].label, 'Joined');
  assert.match(continuitySummaryText(model), /^1 joint, 2 model boundaries; 0 to fix or skip\.$/u);
  const joined = model.joinedRoutePartitionModel.routes;
  assert.equal(joined.length, 1);
  assert.deepEqual(joined[0].memberRouteIds, ['route:A:1', 'route:B:1']);
  assert.equal(joined[0].totalLengthMm, 3000);
  assert.deepEqual(joined[0].branchIds, ['A', 'B']);
  assertChainageContinuous(joined[0], model);
});

test('A 40 mm gap where the model says the branches join: one "Gap 40 mm" problem, fixed in 3D', () => {
  const model = check(twoBranchLine({ gapMm: 40 }), twoBranchSites);
  const [gap] = only(model, 'BROKEN_JOINT');
  assert.equal(model.problemCount, 1);
  assert.equal(gap.endCount, 2, 'the two ends pointing at each other are one break');
  assert.equal(gap.distanceMm, 40);
  assert.equal(gap.label, 'Gap 40 mm');
  assert.equal(gap.fix, 'IN_3D');
  assert.match(gap.text, /model says .* joins branch B, but there is a 40 mm gap/u);
  assert.equal(model.joinedRoutePartitionModel.routes.length, 2, 'a broken joint is not joined');
});

test(`A gap of ${CONTINUITY_AUTO_FIX_GAP_MM} mm or less with agreeing references can use the certified TopoFix merge`, () => {
  assert.equal(CONTINUITY_AUTO_FIX_GAP_MM, TOPOLOGY_EDIT_MAXIMUM_AUTOFIX_GAP_MM, 'same cap as TopoFix');
  const model = check(twoBranchLine({ gapMm: 4 }), twoBranchSites);
  assert.equal(only(model, 'BROKEN_JOINT')[0].fix, 'AUTO_JOIN');
});

test('Ends that meet while a reference names something else: a "Check" problem, not a joint', () => {
  const entities = [...twoBranchLine({ aTref: 'C' }), branch('C', { head: P(0, 5000), tail: P(1000, 5000) }),
    part('C-1', 'C', P(0, 5000), P(1000, 5000))];
  const model = check(entities, [...twoBranchSites, rest('S3', P(500, 5000))]);
  const conflict = model.points.find((row) => row.reason === 'REFERENCE_CONFLICT');
  assert.ok(conflict, 'conflict found');
  assert.equal(conflict.type, 'CHECK');
  assert.equal(conflict.problem, true);
  assert.equal(only(model, 'JOINT').length, 0);
});

test('A pipe broken inside one branch: the end is not at the branch start or end', () => {
  const entities = [
    branch('A', { head: P(0), tail: P(2000), href: '/OUT/1', tref: '/OUT/2' }),
    part('A-1', 'A', P(0), P(1000)),
    part('A-2', 'A', P(1040), P(2000)),
  ];
  const model = check(entities, [rest('S1', P(500)), rest('S2', P(1500))]);
  assert.deepEqual(types(model), { BROKEN_PIPE: 1, MODEL_BOUNDARY: 2 });
  const [broken] = only(model, 'BROKEN_PIPE');
  assert.equal(broken.distanceMm, 40);
  assert.equal(broken.endCount, 2);
  assert.equal(broken.label, 'Broken – gap 40 mm');
  assert.match(broken.text, /broken in branch A \(line L1\): a 40 mm gap between two pieces/u);
});

test('An open flange with nothing attached is a dead end; a blind flange or an instrument closes it', () => {
  const base = [
    branch('A', { head: P(0), tail: P(1100), href: '/OUT/1' }),
    part('A-1', 'A', P(0), P(1000)),
    part('A-F', 'A', P(1000), P(1100), 'FLAN'),
  ];
  const sites = [rest('S1', P(500))];
  const dead = check(base, sites);
  assert.deepEqual(types(dead), { DEAD_END: 1, MODEL_BOUNDARY: 1 });
  assert.equal(only(dead, 'DEAD_END')[0].text, 'The end of branch A (line L1) is a flange with nothing attached and no reference in the model.');
  const blind = check([...base, part('A-B', 'A', P(1100), P(1100), 'FBLI')], sites);
  assert.deepEqual(types(blind), { CLOSED_END: 1, MODEL_BOUNDARY: 1 });
  assert.match(only(blind, 'CLOSED_END')[0].text, /is closed by a blind flange/u);
  const instrument = check([...base, part('A-I', 'A', P(1100), P(1100), 'INST')], sites);
  assert.match(only(instrument, 'CLOSED_END')[0].text, /is an instrument\.$/u);
});

test('A tail that names a one-part branch sitting at that end is closed by it', () => {
  const entities = [
    branch('A', { head: P(0), tail: P(1000), href: '/OUT/1', tref: 'A5' }),
    part('A-1', 'A', P(0), P(1000)),
    branch('A5', { head: P(1000), tail: P(1000) }),
    part('A5-I', 'A5', P(1000), P(1000), 'INST'),
  ];
  const model = check(entities, [rest('S1', P(500))]);
  assert.deepEqual(types(model), { CLOSED_END: 1, MODEL_BOUNDARY: 1 });
  assert.match(only(model, 'CLOSED_END')[0].text, /is the instrument of branch A5/u);
});

test('Two open ends 100 mm apart with no references: one gap', () => {
  const entities = [
    branch('A', { head: P(0), tail: P(1000), href: '/OUT/1' }),
    branch('B', { head: P(1100), tail: P(2000), tref: '/OUT/2' }),
    part('A-1', 'A', P(0), P(1000)),
    part('B-1', 'B', P(1100), P(2000)),
  ];
  const model = check(entities, [rest('S1', P(500)), rest('S2', P(1500))]);
  assert.deepEqual(types(model), { GAP: 1, MODEL_BOUNDARY: 2 });
  assert.equal(only(model, 'GAP')[0].distanceMm, 100);
  assert.equal(only(model, 'GAP')[0].endCount, 2);
});

// Header H with a tee at x = 1150; branch K starts at the tee outlet.
function teeBranch({ kHeadY = 150 } = {}) {
  return [
    branch('H', { head: P(0), tail: P(3000), href: '/OUT/1', tref: '/OUT/2' }),
    part('H-1', 'H', P(0), P(1000)),
    part('TEE-1', 'H', P(1000), P(1300), 'TEE'),
    part('H-2', 'H', P(1300), P(3000)),
    branch('K', { head: P(1150, kHeadY), tail: P(1150, 1500), href: 'TEE-1', tref: '/OUT/3', bore: 50 }),
    part('K-1', 'K', P(1150, kHeadY), P(1150, 1500)),
  ];
}
const teeSites = [rest('S1', P(500)), rest('S2', P(2500)), rest('S3', P(1150, 1200))];

test('A branch at its tee is a branch-off, placed on the header at the tee', () => {
  const model = check(teeBranch(), teeSites);
  assert.deepEqual(types(model), { BRANCH_OFF: 1, MODEL_BOUNDARY: 3 });
  const [offRecord] = model.branchOffs;
  assert.equal(offRecord.fittingEntityId, 'TEE-1');
  assert.equal(offRecord.fittingType, 'TEE');
  assert.equal(offRecord.hostRouteId, 'route:H:1');
  assert.equal(offRecord.hostChainageMm, 1150, 'tee centre on the header');
  assert.equal(offRecord.branchRouteId, 'route:K:1');
  assert.ok([0, 1350].includes(offRecord.branchEndChainageMm), 'branch end chainage is an end of the branch route');
  assert.equal(only(model, 'BRANCH_OFF')[0].label, 'Branch-off');
});

test('A branch 800 mm from the tee it names: "Branch not at tee"', () => {
  const model = check(teeBranch({ kHeadY: 800 }), teeSites);
  const [miss] = only(model, 'BRANCH_NOT_AT_TEE');
  assert.equal(miss.problem, true);
  assert.equal(miss.distanceMm, 800);
  assert.match(miss.text, /but it is 800 mm away \(more than 200 mm\)/u);
});

test('A piece with no support and nothing carrying it: "No support"; a branch-off without supports is carried', () => {
  const lonely = check([
    branch('A', { head: P(0), tail: P(1000), href: '/OUT/1', tref: '/OUT/2' }),
    branch('B', { head: P(0, 5000), tail: P(2000, 5000), href: '/OUT/3', tref: '/OUT/4' }),
    part('A-1', 'A', P(0), P(1000)),
    part('B-1', 'B', P(0, 5000), P(2000, 5000)),
  ], [rest('S1', P(500))]);
  assert.equal(only(lonely, 'NO_SUPPORT').length, 1);
  assert.equal(only(lonely, 'NO_SUPPORT')[0].problem, true);
  assert.match(only(lonely, 'NO_SUPPORT')[0].text, /^Branch B \(2\.0 m of pipe\) has no support/u);
  assert.deepEqual(only(lonely, 'NO_SUPPORT')[0].entityIds, ['B-1'], 'Show in 3D has a part to show');
  const carried = check(teeBranch(), [rest('S1', P(500)), rest('S2', P(2500))]);
  assert.equal(only(carried, 'NO_SUPPORT').length, 0, 'K hangs from the header at the tee');
});

test('Three ends at one point with no tee: "Check"', () => {
  const entities = [
    branch('A', { head: P(0), tail: P(1000), href: '/OUT/1' }),
    branch('B', { head: P(1000), tail: P(2000), tref: '/OUT/2' }),
    branch('C', { head: P(1000), tail: P(1000, 1000), tref: '/OUT/3' }),
    part('A-1', 'A', P(0), P(1000)),
    part('B-1', 'B', P(1000), P(2000)),
    part('C-1', 'C', P(1000), P(1000, 1000)),
  ];
  const model = check(entities, [rest('S1', P(500)), rest('S2', P(1500)), rest('S3', P(1000, 500))]);
  const many = model.points.find((row) => row.reason === 'MULTIPLE_ENDS_MEET');
  assert.equal(many.endCount, 3);
  assert.equal(many.problem, true);
});

test('Joined members that run backwards are reversed so chainage stays continuous', () => {
  const entities = [
    branch('A', { head: P(6000), tail: P(5000), href: '/OUT/1', tref: 'B' }),
    branch('B', { head: P(5000), tail: P(0), href: 'A', tref: '/OUT/2' }),
    part('A-1', 'A', P(6000), P(5000)),
    part('B-1', 'B', P(5000), P(2500)),
    part('B-2', 'B', P(2500), P(0)),
  ];
  const model = check(entities, [rest('S1', P(5500)), rest('S2', P(2000))]);
  const [route] = model.joinedRoutePartitionModel.routes;
  assert.deepEqual(route.memberReversed, [true, true]);
  assert.equal(route.totalLengthMm, 6000);
  assert.deepEqual(route.joints.map((row) => row.chainageMm), [1000]);
  assertChainageContinuous(route, model);
});

test('A closed loop of branches is kept as separate pieces and flagged', () => {
  const entities = [
    branch('A', { head: P(0), tail: P(1000), href: 'C', tref: 'B' }),
    branch('B', { head: P(1000), tail: P(1000, 1000), href: 'A', tref: 'C' }),
    branch('C', { head: P(1000, 1000), tail: P(0), href: 'B', tref: 'A' }),
    part('A-1', 'A', P(0), P(1000)),
    part('B-1', 'B', P(1000), P(1000, 1000)),
    part('C-1', 'C', P(1000, 1000), P(0)),
  ];
  const model = check(entities, [rest('S1', P(500)), rest('S2', P(1000, 500)), rest('S3', P(500, 500))]);
  assert.equal(model.counts.JOINT, 3);
  assert.ok(model.points.some((row) => row.reason === 'LOOP' && row.problem));
  assert.equal(model.joints.length, 0, 'loop joints are not used');
  assert.equal(model.joinedRoutePartitionModel.routes.length, 3);
});

test('A Skip stays with its own point: unrelated edits keep the fingerprint, moving that point changes it', () => {
  const base = (shift = 0, deadEndX = 1100) => [
    branch('A', { head: P(0), tail: P(deadEndX), href: '/OUT/1' }),
    part('A-1', 'A', P(0), P(1000)),
    part('A-F', 'A', P(1000), P(deadEndX), 'FLAN'),
    branch('Z', { head: P(0, 9000 + shift), tail: P(1000, 9000 + shift), href: '/OUT/8', tref: '/OUT/9' }),
    part('Z-1', 'Z', P(0, 9000 + shift), P(1000, 9000 + shift)),
  ];
  const sites = [rest('S1', P(500)), rest('S9', P(500, 9000)), rest('S9b', P(500, 9500))];
  const first = only(check(base(0), sites), 'DEAD_END')[0];
  const unrelated = only(check(base(500), sites), 'DEAD_END')[0];
  const moved = only(check(base(0, 1150), sites), 'DEAD_END')[0];
  assert.equal(unrelated.fingerprint, first.fingerprint);
  assert.equal(unrelated.pointId, first.pointId);
  assert.notEqual(moved.fingerprint, first.fingerprint);
});

test('Same input, same model (deterministic)', () => {
  const a = check(teeBranch(), teeSites);
  const b = check(teeBranch(), teeSites);
  assert.equal(a.semanticHash, b.semanticHash);
});

test('Line ends for the thermal checks: boundary, branch-off, free (blind) and nozzle; joints are never ends', async () => {
  const { buildRouteLegs } = await import('../src/workspace/routes/route-legs.js');
  const joined = check(twoBranchLine(), twoBranchSites);
  const [route] = joined.joinedRoutePartitionModel.routes;
  assert.deepEqual(Object.values(joined.lineEnds[route.routeId]).map((end) => end.kind).sort(), ['BOUNDARY', 'BOUNDARY']);
  const tee = check(teeBranch(), teeSites);
  assert.deepEqual(Object.values(tee.lineEnds['route:K:1']).map((end) => end.kind).sort(), ['BOUNDARY', 'BRANCH_OFF']);
  const ends = (type) => check([
    branch('A', { head: P(0), tail: P(1100), href: '/OUT/1' }),
    part('A-1', 'A', P(0), P(1000)),
    part('A-F', 'A', P(1000), P(1100), 'FLAN'),
    part('A-X', 'A', P(1100), P(1100), type),
  ], [rest('S1', P(500))]);
  const blind = ends('FBLI');
  assert.equal(Object.values(blind.lineEnds['route:A:1']).find((end) => end.type === 'CLOSED_END').kind, 'FREE');
  const nozzle = ends('NOZZ');
  const nozzleEnd = Object.values(nozzle.lineEnds['route:A:1']).find((end) => end.type === 'CLOSED_END');
  assert.equal(nozzleEnd.kind, 'NOZZLE', 'a nozzle is not a free end for thermal growth');
  assert.equal(nozzleEnd.label, 'Nozzle');
  // A joined route through two lines: each leg keeps its own line.
  const twoLines = twoBranchLine().map((entity) => (entity.branchId === 'B' ? { ...entity, lineKey: 'L2' } : entity));
  const model = check(twoLines, twoBranchSites);
  const legs = buildRouteLegs({ routePartitionModel: model.joinedRoutePartitionModel, profile: PROFILE });
  assert.equal(legs.legs.length, 1, 'straight through the joint: one leg');
  assert.equal(legs.legs[0].lineKey, 'L1');
  assert.deepEqual(legs.legs[0].lineKeys, ['L1', 'L2']);
  assert.deepEqual(legs.axialRuns[0].lineKeys, ['L1', 'L2']);
});
