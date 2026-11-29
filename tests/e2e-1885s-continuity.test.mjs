// Continuity preflight on the real sample (Sjson.json) and on copies of it
// with breaks put in on purpose: each break must show up as the right problem.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';
import { assertChainageContinuous } from './e2e/continuity-checks.mjs';
import { buildRoutePartitionModel } from '../src/workspace/routes/route-partition-model.js';
import { buildContinuityModel } from '../src/workspace/routes/continuity-model.js';

const result = await runHeadless1885S();
const { dataset, routePartitionModel, supportSiteModel, profile } = result;
const model = buildContinuityModel({ dataset, routePartitionModel, supportSiteModel, profile });

const LINE_6_B2 = '/ASIM-1885-6"-S8811951-91261M7-HC-01/B2';
const LINE_6_B7 = '/ASIM-1885-6"-S8811951-91261M7-HC-01/B7';
const TEE_BRANCH_B6 = '/ASIM-1885-6"-S8810112-91261M7-HC-01/B6';

const types = (row) => Object.fromEntries(Object.entries(row.counts).filter(([, n]) => n > 0));
const problems = (row) => row.points.filter((point) => point.problem);

function mutated(change, sites = supportSiteModel.sites) {
  const copy = structuredClone(dataset);
  change(copy);
  const routes = buildRoutePartitionModel(copy, profile);
  return buildContinuityModel({ dataset: copy, routePartitionModel: routes, supportSiteModel: { ...supportSiteModel, sites }, profile });
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const same = (a, b) => a && b && distance(a, b) <= 0.01;
const partsOf = (copy, branchId) => copy.entities.filter((entity) => entity.branchId === branchId
  && entity.entityType !== 'BRANCH' && entity.category !== 'support' && entity.properties?.geometry?.start);

// Moves a branch start or end `mm` into its own pipe: the parts there and the
// HPOS/TPOS move with it, so the other side of the connection is left behind.
function moveBranchEnd(copy, branchId, side, mm) {
  const branch = copy.entities.find((entity) => entity.entityId === branchId);
  const key = side === 'HEAD' ? 'HPOS' : 'TPOS';
  const at = branch.properties.attributes[key];
  const touching = partsOf(copy, branchId).filter((entity) => {
    const g = entity.properties.geometry;
    return same(g.start, at) || same(g.end, at);
  });
  const longest = touching
    .map((entity) => ({ entity, other: same(entity.properties.geometry.start, at) ? entity.properties.geometry.end : entity.properties.geometry.start }))
    .sort((a, b) => distance(at, b.other) - distance(at, a.other))[0];
  const length = distance(at, longest.other);
  assert.ok(length > mm, `the part at the ${side} of ${branchId} is longer than ${mm} mm (${length})`);
  const moved = {
    x: at.x + (longest.other.x - at.x) * (mm / length),
    y: at.y + (longest.other.y - at.y) * (mm / length),
    z: at.z + (longest.other.z - at.z) * (mm / length),
  };
  for (const entity of touching) {
    const g = entity.properties.geometry;
    if (same(g.start, at)) g.start = { ...moved };
    if (same(g.end, at)) g.end = { ...moved };
    g.center = { x: (g.start.x + g.end.x) / 2, y: (g.start.y + g.end.y) / 2, z: (g.start.z + g.end.z) / 2 };
  }
  branch.properties.attributes[key] = { ...moved };
}

test('1885S: every pipe end the Run sees has one type; 2 dead ends to fix or skip', () => {
  assert.equal(routePartitionModel.routes.length, 12, 'the Run cuts the sample into 12 pieces today');
  assert.equal(model.endCount, 24);
  assert.deepEqual(types(model), { JOINT: 6, BRANCH_OFF: 5, MODEL_BOUNDARY: 3, CLOSED_END: 2, DEAD_END: 2 });
  const dead = problems(model);
  assert.deepEqual(dead.map((row) => row.type), ['DEAD_END', 'DEAD_END']);
  assert.deepEqual(dead.map((row) => row.ends[0].branchId.split('/').pop()).sort(), ['B3', 'B6']);
  assert.deepEqual(dead.map((row) => row.ends[0].side), ['TAIL', 'TAIL']);
  assert.ok(dead.every((row) => row.fix === 'IN_3D' && row.entityIds.length === 1));
  assert.ok(model.points.filter((row) => row.type === 'JOINT').every((row) => row.evidence === 'SOURCE_AND_GEOMETRY'));
  const again = buildContinuityModel({ dataset, routePartitionModel, supportSiteModel, profile });
  assert.equal(again.semanticHash, model.semanticHash, 'deterministic');
});

test('1885S: joined, the Run would see 6 pieces; chainage is continuous through every joint', () => {
  const routes = model.joinedRoutePartitionModel.routes;
  assert.equal(routes.length, 6);
  const main = routes.find((route) => route.memberRouteIds?.length === 6);
  assert.ok(main, 'the 10" -> 6" line through 5 joints is one piece');
  const memberLength = main.memberRouteIds
    .map((routeId) => routePartitionModel.routes.find((route) => route.routeId === routeId).totalLengthMm)
    .reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(main.totalLengthMm - memberLength) < 1e-6);
  assert.equal(main.joints.length, 5);
  routes.forEach((route) => assertChainageContinuous(route, model));
  const physical = (rows) => rows.flatMap((route) => route.physicalEdgeIds).sort();
  assert.deepEqual(physical(routes), physical(routePartitionModel.routes), 'no part lost or doubled');
});

test('1885S: the 5 branch-offs are placed on the joined header at their tee or olet', () => {
  const ids = new Set(model.joinedRouteIds);
  assert.equal(model.branchOffs.length, 5);
  assert.deepEqual(model.branchOffs.map((row) => row.fittingType).sort(), ['OLET', 'OLET', 'TEE', 'TEE', 'TEE']);
  for (const row of model.branchOffs) {
    assert.ok(ids.has(row.hostRouteId) && ids.has(row.branchRouteId), row.pointId);
    assert.ok(Number.isFinite(row.hostChainageMm) && Number.isFinite(row.branchEndChainageMm), row.pointId);
  }
});

test('Break: a joint pulled 40 mm apart is "Gap 40 mm" (one problem for both ends)', () => {
  const broken = mutated((copy) => moveBranchEnd(copy, LINE_6_B2, 'TAIL', 40));
  const added = problems(broken).filter((row) => row.type !== 'DEAD_END');
  assert.equal(added.length, 1);
  assert.equal(added[0].type, 'BROKEN_JOINT');
  assert.equal(added[0].endCount, 2);
  assert.ok(Math.abs(added[0].distanceMm - 40) < 0.5);
  assert.equal(added[0].fix, 'IN_3D');
  assert.equal(broken.counts.JOINT, 5);
});

test('Break: a pipe shortened inside a branch is "Broken – gap 40 mm"', () => {
  const broken = mutated((copy) => {
    const branch = copy.entities.find((entity) => entity.entityId === LINE_6_B2);
    const { HPOS, TPOS } = branch.properties.attributes;
    const pipe = partsOf(copy, LINE_6_B2).find((entity) => {
      const g = entity.properties.geometry;
      return entity.entityType === 'PIPE' && distance(g.start, g.end) > 500
        && ![g.start, g.end].some((p) => same(p, HPOS) || same(p, TPOS));
    });
    const g = pipe.properties.geometry;
    const length = distance(g.start, g.end);
    g.end = { x: g.end.x + (g.start.x - g.end.x) * (40 / length), y: g.end.y + (g.start.y - g.end.y) * (40 / length), z: g.end.z + (g.start.z - g.end.z) * (40 / length) };
  });
  const added = problems(broken).filter((row) => row.type !== 'DEAD_END');
  assert.deepEqual(added.map((row) => row.type), ['BROKEN_PIPE']);
  assert.ok(Math.abs(added[0].distanceMm - 40) < 0.5);
  assert.equal(added[0].endCount, 2);
});

test('Break: a line end with its reference removed is a dead end', () => {
  const broken = mutated((copy) => {
    copy.entities.find((entity) => entity.entityId === LINE_6_B7).properties.attributes.TREF = null;
  });
  assert.equal(broken.counts.DEAD_END, 3);
  assert.equal(broken.counts.MODEL_BOUNDARY, 2);
});

test('Break: a branch start moved 600 mm away from its tee is "Branch not at tee"', () => {
  const broken = mutated((copy) => moveBranchEnd(copy, TEE_BRANCH_B6, 'HEAD', 600));
  const added = problems(broken).filter((row) => row.type !== 'DEAD_END');
  assert.deepEqual(added.map((row) => row.type), ['BRANCH_NOT_AT_TEE']);
  assert.ok(added[0].distanceMm > 600);
  assert.equal(broken.counts.BRANCH_OFF, 4);
});

test('Break: the main line with its supports removed is "No support" (its branch-offs hang from it)', () => {
  const main = model.joinedRoutePartitionModel.routes.find((route) => route.memberRouteIds?.length === 6);
  const sites = supportSiteModel.sites.filter((site) => !(site.branchIds || []).some((id) => main.branchIds.includes(id)));
  assert.ok(sites.length < supportSiteModel.sites.length);
  const broken = mutated(() => {}, sites);
  const added = problems(broken).filter((row) => row.type !== 'DEAD_END');
  assert.deepEqual(added.map((row) => row.type), ['NO_SUPPORT']);
  assert.deepEqual([...added[0].routeIds].sort(), [...main.memberRouteIds].sort());
});
