import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyProjectDataProfile,
  replaceProjectDataValue,
} from '../src/workspace/project-data/project-data-contract.js';
import { buildRouteLegs } from '../src/workspace/routes/route-legs.js';
import { buildSupportLineStopLoads } from '../src/workspace/support-sites/support-line-stop-loads.js';
import { buildSupportMovementFriction } from '../src/workspace/support-sites/support-movement-friction.js';

// Movement-based friction along a straight run. Hand checks, dT 100 C,
// alpha 1.17e-5 /C, strain = 1.17e-3:
//   one stop at 4,000 mm on a 10 m run: a support at 1,000 mm moves
//   1.17e-3 x (1,000 - 4,000) = -3.51 mm (towards the start); one at 9,000 mm
//   moves +5.85 mm. Friction opposes the movement: +300 N and -500 N along
//   the run; the stop takes -(300 - 500) = +200 N = |300 - 500|, the line
//   stop table's net value.
//   no stop, supports 300 / 500 / 400 N at 1, 5, 9 m: total 1,200, half 600.
//   Before the 5 m support 300, after it 400: it is the neutral support and
//   takes 400 - 300 = 100 N, so the run balances (300 + 100 - 400 = 0).

const pol = { source: 'FIXTURE_POLICY', authority: 'PROJECT_POLICY' };
function profile(operatingC = 121) {
  let value = createEmptyProjectDataProfile();
  value = replaceProjectDataValue(value, 'topology.portMatchToleranceMm', 1, pol, true);
  value = replaceProjectDataValue(value, 'thermoMechanicalBasis.installationTemperatureC', 21, pol, true);
  value = replaceProjectDataValue(value, 'thermoMechanicalBasis.operatingTemperaturesC', { DEFAULT: operatingC }, pol, true);
  value = replaceProjectDataValue(value, 'thermoMechanicalBasis.materialElasticProperties', { DEFAULT: { elasticModulusMpa: 203000, thermalExpansionPerC: 1.17e-5 } }, pol, true);
  return value;
}
const p = (x, y, z = 0) => ({ x, y, z });
// One straight 10 m pipe along +X.
function straight() {
  return {
    routes: [{ routeId: 'r1', branchId: 'b1', lineKey: 'L1', status: 'READY', entityChainages: [{ entityId: 'P1', startMm: 0, endMm: 10000, sourceStartChainageMm: 0, sourceEndChainageMm: 10000 }] }],
    edges: [{ entityId: 'P1', entityType: 'PIPE', startMm: p(0, 0), endMm: p(10000, 0), lengthMm: 10000, pointComponent: false, topologyCarrier: false }],
  };
}
const site = (siteId, code, chainageMm) => ({
  siteId, tags: [siteId], code, status: 'READY',
  restrains: { vertical: 'UP_ONLY_LIFT_OFF_ALLOWED', axial: code.includes('LS') ? 'BOTH' : 'FREE', lateral: code.includes('G') ? 'BOTH' : 'FREE' },
  pipe: { routeId: 'r1', entityId: 'P1', chainageMm, lateral: p(0, 1) },
});
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

function build(rows, frictionRows, { operatingC = 121, lineEnds = null } = {}) {
  const prof = profile(operatingC);
  const routeLegs = buildRouteLegs({ routePartitionModel: straight(), profile: prof });
  const restraintTable = { rows };
  const frictionLoads = { status: 'CALCULATED', loadCaseId: 'OPE', rows: frictionRows.map(([siteId, axialMaxN]) => ({ siteId, tags: [siteId], code: rows.find((row) => row.siteId === siteId).code, axialMaxN })) };
  return {
    movement: buildSupportMovementFriction({ restraintTable, routeLegs, frictionLoads, profile: prof, lineEnds }),
    lineStops: buildSupportLineStopLoads({ restraintTable, frictionLoads, routeLegs }),
  };
}
const rowOf = (result, siteId) => result.rows.find((row) => row.siteId === siteId);

test('one line stop: the run grows away from it; friction opposes; the stop takes the net', () => {
  const { movement, lineStops } = build(
    [site('A', 'R', 1000), site('S', 'R+LS', 4000), site('B', 'R', 9000)],
    [['A', 300], ['S', 0], ['B', 500]],
  );
  assert.equal(movement.status, 'CALCULATED');
  assert.equal(movement.label, 'ACCURATE');
  assert.equal(movement.movementLabel, 'ESTIMATE');
  const a = rowOf(movement, 'A');
  const b = rowOf(movement, 'B');
  close(a.movementMm, -3.51);
  close(b.movementMm, 5.85);
  assert.equal(a.basis, 'FROM_STOP');
  assert.equal(a.fixedSiteId, 'S');
  close(a.frictionAlongAxisN, 300);
  close(b.frictionAlongAxisN, -500);
  assert.equal(a.movementBasedFrictionN, 300);
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'STOP');
  close(run.stopForces[0].alongAxisN, 200);
  close(run.equilibriumResidualN, 0);
  // Same as the line stop table's net value (friction part).
  close(run.stopForces[0].netN, lineStops.rows[0].netAxialN);
  const stop = rowOf(movement, 'S');
  assert.equal(stop.status, 'AXIAL_STOP');
  close(stop.stopForceAlongAxisN, 200);
});

test('no stop: the neutral support carries only the balancing friction', () => {
  const { movement } = build(
    [site('A', 'R', 1000), site('N', 'R', 5000), site('B', 'R', 9000)],
    [['A', 300], ['N', 500], ['B', 400]],
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'NEUTRAL_POINT');
  assert.equal(run.fixedPoint.siteId, 'N');
  const n = rowOf(movement, 'N');
  assert.equal(n.basis, 'NEUTRAL_SUPPORT');
  assert.equal(n.movementMm, 0);
  close(n.frictionAlongAxisN, 100);
  close(n.movementBasedFrictionN, 100);
  close(rowOf(movement, 'A').movementMm, 1.17e-3 * (1000 - 5000));
  close(rowOf(movement, 'A').frictionAlongAxisN, 300);
  close(rowOf(movement, 'B').frictionAlongAxisN, -400);
  close(run.equilibriumResidualN, 0);
  close(movement.summary.totalMovementBasedFrictionN, 800);
  close(movement.summary.totalDesignAxialFrictionN, 1200);
});

test('no stop, exactly balanced: the neutral point lies between two supports and both slide', () => {
  const { movement } = build(
    [site('A', 'R', 2000), site('B', 'R', 6000)],
    [['A', 400], ['B', 400]],
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'NEUTRAL_POINT');
  assert.equal(run.fixedPoint.siteId, null);
  assert.equal(run.fixedPoint.chainageMm, 4000);
  close(rowOf(movement, 'A').frictionAlongAxisN, 400);
  close(rowOf(movement, 'B').frictionAlongAxisN, -400);
  close(run.equilibriumResidualN, 0);
});

test('two stops: no sliding between them; outside, each part grows from its nearest stop', () => {
  const { movement } = build(
    [site('A', 'R', 1000), site('S1', 'R+LS', 2000), site('M', 'R', 5000), site('S2', 'R+LS', 8000), site('B', 'R', 9500)],
    [['A', 100], ['S1', 0], ['M', 700], ['S2', 0], ['B', 200]],
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'STOPS');
  const m = rowOf(movement, 'M');
  assert.equal(m.basis, 'BETWEEN_STOPS');
  assert.equal(m.movementBasedFrictionN, 0);
  assert.equal(rowOf(movement, 'A').fixedSiteId, 'S1');
  assert.equal(rowOf(movement, 'B').fixedSiteId, 'S2');
  close(rowOf(movement, 'B').movementMm, 1.17e-3 * 1500);
  const force = Object.fromEntries(run.stopForces.map((row) => [row.siteId, row.alongAxisN]));
  close(force.S1, -100);
  close(force.S2, 200);
  close(run.equilibriumResidualN, 0);
});

test('a cold line moves the other way; no temperature difference means no movement and no friction', () => {
  const cold = build([site('A', 'R', 1000), site('S', 'R+LS', 4000)], [['A', 300], ['S', 0]], { operatingC: -29 }).movement;
  close(rowOf(cold, 'A').movementMm, 1.17e-5 * -50 * -3000);
  close(rowOf(cold, 'A').frictionAlongAxisN, -300);
  const none = build([site('A', 'R', 1000), site('S', 'R+LS', 4000)], [['A', 300], ['S', 0]], { operatingC: 21 }).movement;
  assert.equal(rowOf(none, 'A').movementMm, 0);
  assert.equal(rowOf(none, 'A').movementBasedFrictionN, 0);
  assert.equal(rowOf(none, 'A').designAxialFrictionN, 300);
});

test('run ends at the route end are named from the continuity line ends', () => {
  const { movement } = build(
    [site('A', 'R', 1000), site('B', 'R', 9000)],
    [['A', 300], ['B', 300]],
    { lineEnds: { r1: { START: { kind: 'NOZZLE', text: 'nozzle N1' }, END: { kind: 'FREE', text: 'blind flange' } } } },
  );
  const [start, end] = movement.runs[0].ends;
  assert.equal(start.kind, 'NOZZLE');
  assert.equal(start.mayBeHeld, true);
  assert.equal(end.kind, 'FREE');
  assert.equal(end.mayBeHeld, false);
});

test('an unknown support on the run blocks that run and is named', () => {
  const rows = [site('A', 'R', 1000), { ...site('X', '?', 3000), status: 'BLOCKED_UNKNOWN_FUNCTION', restrains: null }, site('S', 'R+LS', 6000)];
  const { movement } = build(rows, [['A', 300], ['X', null], ['S', 0]]);
  assert.equal(movement.runs[0].status, 'BLOCKED_UNKNOWN_SUPPORT_ON_RUN');
  assert.equal(rowOf(movement, 'A').movementBasedFrictionN, null);
  assert.equal(movement.status, 'CALCULATED_WITH_GAPS');
});

test('a run end set FIXED by the owner: no stop → the run grows from that end', () => {
  // Fixed at 0: supports at 1 and 9 m move +1.17 and +10.53 mm; friction -300 and -500;
  // the fixed end takes +800 N; the run balances.
  const { movement } = build(
    [site('A', 'R', 1000), site('B', 'R', 9000)],
    [['A', 300], ['B', 500]],
    { lineEnds: { r1: { START: { kind: 'NOZZLE', text: 'nozzle N1', condition: 'FIXED', conditionText: 'Fixed' }, END: null } } },
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'FIXED_LINE_END');
  assert.equal(run.ends[0].condition, 'FIXED');
  assert.equal(run.ends[0].assumedFree, false);
  const a = rowOf(movement, 'A');
  assert.equal(a.basis, 'FROM_FIXED_LINE_END');
  assert.equal(a.fixedLineEnd, 'START');
  close(a.movementMm, 1.17);
  close(rowOf(movement, 'B').movementMm, 10.53);
  close(run.lineEndForces[0].alongAxisN, 800);
  close(run.equilibriumResidualN, 0);
  assert.equal(run.findings.length, 0);
});

test('a stop plus a run end set FIXED: no sliding between them, design finding', () => {
  const { movement } = build(
    [site('A', 'R', 1000), site('S', 'R+LS', 4000), site('B', 'R', 9000)],
    [['A', 300], ['S', 0], ['B', 500]],
    { lineEnds: { r1: { START: null, END: { kind: 'BOUNDARY', text: 'model boundary', condition: 'FIXED' } } } },
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'STOPS');
  assert.equal(rowOf(movement, 'B').basis, 'BETWEEN_STOPS');
  assert.equal(rowOf(movement, 'B').slides, false);
  assert.equal(rowOf(movement, 'A').basis, 'FROM_STOP');
  assert.equal(run.findings[0].code, 'GROWTH_BLOCKED_TO_FIXED_LINE_END');
  close(run.equilibriumResidualN, 0);
});

test('a run end set FREE or CONTINUES keeps the neutral point', () => {
  const { movement } = build(
    [site('A', 'R', 1000), site('B', 'R', 9000)],
    [['A', 300], ['B', 300]],
    { lineEnds: { r1: { START: { kind: 'NOZZLE', text: 'n', condition: 'FREE' }, END: { kind: 'BOUNDARY', text: 'b', condition: 'CONTINUES' } } } },
  );
  const [run] = movement.runs;
  assert.equal(run.fixedPoint.kind, 'NEUTRAL_POINT');
  assert.equal(run.ends[0].mayBeHeld, false);
  assert.equal(run.ends[1].mayBeHeld, true);
});
