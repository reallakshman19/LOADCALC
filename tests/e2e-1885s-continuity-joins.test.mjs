// The Run with continuity joins ON (Part B, the default since the owner's
// approval on 2026-11-29): pipe joined at confirmed joints, branch-offs
// carried to their header. The golden per-support values are in
// e2e/expected-1885s.mjs; this checks what must hold whatever the values:
// same weight, all of it on supports, equilibrium, and the routes the Run solved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setContinuityHorizontalJoins, setContinuityRunJoins } from '../src/workspace/routes/continuity-run-joins.js';
import { runHeadless1885S, caseOf } from './e2e/headless-1885s-run.mjs';
import { SAMPLE_EXPECTED } from './e2e/expected-1885s.mjs';

setContinuityRunJoins(true);
setContinuityHorizontalJoins(true);
const result = await runHeadless1885S();

test('Joins on: the Run solves 6 joined pieces (6 joints, 5 branch-offs) from the 12 sealed routes', () => {
  const record = result.runtime.supportExecution.continuity;
  assert.equal(record.sourceRouteCount, 12);
  assert.equal(record.runRouteCount, 6);
  assert.equal(record.jointCount, 6);
  assert.equal(record.branchOffCount, 5);
  assert.match(record.semanticHash, /^fnv1a64:/u);
});

test('Joins on: same weight, all of it on supports, equilibrium holds, in every case', () => {
  for (const loadCaseId of ['EMPTY', 'OPE', 'HYD']) {
    const loadCase = caseOf(result.distribution, loadCaseId);
    const audit = loadCase.completenessAudit;
    assert.ok(Math.abs(audit.evaluatedForceN - SAMPLE_EXPECTED.appliedN[loadCaseId]) < 0.5, `${loadCaseId} applied`);
    assert.ok(Math.abs(audit.allocatedForceN - audit.evaluatedForceN) < 1e-6, `${loadCaseId} all on supports`);
    assert.equal(audit.unallocatedForceN, 0, `${loadCaseId} nothing left unplaced`);
    assert.equal(loadCase.equilibrium.passed, true, `${loadCaseId} equilibrium`);
    const sum = loadCase.supportResults.reduce((total, row) => total + (row.verticalForceN || 0), 0);
    assert.ok(Math.abs(sum - audit.evaluatedForceN) < 1e-3, `${loadCaseId} Σ reactions = applied`);
    assert.ok(loadCase.supportResults.every((row) => !String(row.supportSiteId).startsWith('branch-connection:')),
      `${loadCaseId} no virtual branch support left in the results`);
  }
});

test('Joins on: fewer free pipe ends, so fewer overhang transfers than today (37 in OPE)', () => {
  const overhangs = caseOf(result.distribution, 'OPE').exceptionLedger
    .filter((row) => row.code === 'OVERHANG_CANTILEVER_TRANSFER').length;
  assert.ok(overhangs < 37, `overhang transfers ${overhangs}`);
});

test('Joins on: each of the 5 branch-offs passes its end reaction to its header at the tee or olet', () => {
  for (const loadCaseId of ['EMPTY', 'OPE', 'HYD']) {
    const transfers = caseOf(result.distribution, loadCaseId).exceptionLedger
      .filter((row) => row.code === 'BRANCH_LOAD_TRANSFERRED_TO_HOST');
    assert.equal(transfers.length, 5, `${loadCaseId} transfers`);
    assert.ok(transfers.every((row) => String(row.continuityPointId).startsWith('continuity:BRANCH_OFF:')), loadCaseId);
    assert.ok(transfers.every((row) => row.routeId !== row.hostRouteId), loadCaseId);
    assert.equal(caseOf(result.distribution, loadCaseId).completenessAudit.branchTransferForceN,
      transfers.reduce((sum, row) => sum + row.verticalForceN, 0), `${loadCaseId} transfer total`);
  }
});

test('Horizontal on: line stops follow the joined pipe; friction is unchanged; PS-12166 takes PS-12156 across the straight joint', () => {
  const { horizontal, supportSiteModel } = result;
  assert.ok(Math.abs(horizontal.summary.totalDesignFrictionN - SAMPLE_EXPECTED.frictionTotalN) < 0.5, 'friction per support does not depend on routes');
  const stop = horizontal.lineStops.rows.find((row) => row.tags.includes('PS-12166'));
  const neighbour = supportSiteModel.sites.find((site) => site.tags.includes('PS-12156'));
  const friction = horizontal.rows.find((row) => row.siteId === neighbour.siteId);
  assert.ok(stop.sides.some((side) => side.supports.some((support) => support.siteId === neighbour.siteId)), 'PS-12156 is on a side of PS-12166');
  assert.ok(Math.abs(stop.designAxialN - friction.designFrictionN) < 1e-6, 'design = μ·N of PS-12156');
  assert.ok(stop.designAxialN > 0);
});
