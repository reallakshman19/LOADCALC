// Hand checks shared by the 1885S end-to-end tests. Each one recomputes a
// result from its inputs with the textbook formula, independently of the code
// that produced it, and compares.
import assert from 'node:assert/strict';
import { COMMON_EXPECTED } from './expected-1885s.mjs';
import { caseOf, SAMPLE_FITTING_WEIGHTS, tagOf } from './headless-1885s-run.mjs';

const near = (actual, expected, tolerance, label) => {
  assert.ok(Number.isFinite(actual), `${label}: not a number (${actual})`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected} (± ${tolerance})`);
};
export { near };

/** Inputs went in the way the browser benchmark puts them in. */
export function checkInputs(result, proposals) {
  assert.equal(result.inputs.inputCheck, 'READY');
  assert.deepEqual([...result.inputs.readyMethods].sort(), ['SUSTAINED_REACTIONS', 'WEIGHT_AND_GRAVITY']);
  assert.equal(result.inputs.proposals, proposals);
  assert.equal(result.inputs.fittingClearWinners, COMMON_EXPECTED.fittingClearWinners);
  assert.equal(result.inputs.fittingReviewRows, COMMON_EXPECTED.fittingReviewRows);
  assert.equal(result.inputs.acceptedRecords,
    proposals + COMMON_EXPECTED.fittingClearWinners + COMMON_EXPECTED.sampleFittingWeights);
  assert.equal(result.inputs.pendingProposals, 0);
  // The sample project reads its placeholders from
  // public/master-data/sample-1885s-placeholder-weights.json: still the 5
  // owner-approved SAMPLE ASSUMPTION weights.
  assert.deepEqual(
    result.inputs.sampleAssumptionWeights.map((row) => [row.entityId, row.weightKg]),
    SAMPLE_FITTING_WEIGHTS.map(([entityId, kg]) => [entityId, kg]),
  );
  assert.equal(result.runtime.selectedMethod, COMMON_EXPECTED.method);
  assert.deepEqual(result.warnings, [], 'no view part failed quietly');
}

/**
 * Vertical: totals, and two hand checks per load case:
 * (1) every contribution is its mass x g;
 * (2) the support reactions add up to the applied weight (vertical equilibrium).
 */
export function checkVertical(result, appliedN, supportVerticalN = {}) {
  const cases = ['EMPTY', 'OPE', 'HYD'];
  for (const [tag, values] of Object.entries(supportVerticalN)) {
    values.forEach((expected, index) => {
      const sites = caseOf(result.distribution, cases[index]).supportResults.filter((row) => row.tags.includes(tag));
      assert.equal(sites.length, 1, `${tag} is one support site`);
      near(sites[0].verticalForceN, expected, 0.5, `${tag} ${cases[index]} vertical`);
    });
  }
  for (const [loadCaseId, expected] of Object.entries(appliedN)) {
    const loadCase = caseOf(result.distribution, loadCaseId);
    assert.ok(loadCase, `${loadCaseId} present`);
    assert.equal(loadCase.equilibrium.status, 'PASSED', `${loadCaseId} equilibrium`);
    near(loadCase.equilibrium.appliedForceN, expected, 0.1, `${loadCaseId} applied`);
    near(loadCase.completenessAudit.coverageRatio, 1, 1e-9, `${loadCaseId} coverage`);
    assert.equal(loadCase.supportResults.length, COMMON_EXPECTED.supportSites);
    const codes = {};
    loadCase.exceptionLedger.forEach((row) => { codes[row.code] = (codes[row.code] || 0) + 1; });
    assert.deepEqual(codes, COMMON_EXPECTED.exceptionCounts, `${loadCaseId} exceptions`);

    let mass = 0;
    for (const row of loadCase.contributionLedger) {
      // A branch's load handed to its host line is force with no mass of its
      // own (the mass is counted once, on the branch).
      if (row.formula?.branchTransferFromRouteId) { assert.equal(row.massKg, 0); continue; }
      near(row.verticalForceN, row.massKg * 9.80665, 1e-6 * Math.max(1, row.verticalForceN), `${row.contributionId} = m·g`);
      mass += row.massKg;
    }
    near(mass * 9.80665, expected, 0.1, `${loadCaseId} Σ m·g`);
    const reactions = loadCase.supportResults.reduce((sum, row) => sum + row.verticalForceN, 0);
    near(reactions, expected, 0.1, `${loadCaseId} Σ reactions`);
  }
}

export function checkRestraintTable(result) {
  assert.equal(result.restraintTable.summary.siteCount, COMMON_EXPECTED.supportSites);
  assert.deepEqual(result.restraintTable.summary.countsByCode, COMMON_EXPECTED.restraintCodes);
  assert.deepEqual(result.restraintTable.summary.blockedSiteIds, []);
}

/** Friction (ACCURATE): design = mu x N_OPE, N_OPE read from the Run itself. */
export function checkFriction(result, totalN) {
  const friction = result.horizontal;
  assert.equal(friction.status, 'CALCULATED');
  assert.equal(friction.loadCaseId, 'OPE');
  const ope = new Map(caseOf(result.distribution, 'OPE').supportResults.map((row) => [row.supportSiteId, row.verticalForceN]));
  let total = 0;
  let sliding = 0;
  let liftedOff = 0;
  for (const row of friction.rows) {
    if (!row.directions.length) continue;
    const normal = Math.max(0, ope.get(row.siteId));
    near(row.normalForceN, normal, 1e-6, `${tagOf(row)} N_OPE`);
    near(row.designFrictionN, row.mu * normal, 1e-6, `${tagOf(row)} μ·N`);
    total += row.designFrictionN;
    if (normal > 0) sliding += 1;
    else liftedOff += 1;
  }
  assert.equal(sliding, COMMON_EXPECTED.slidingSupports);
  // A lifted-off rest (Option B lift-off) carries no load, so no friction. With
  // the pipe joined there is none (before the joins: PS-12249, S8811951/B2).
  assert.equal(liftedOff, COMMON_EXPECTED.liftedOffSupports);
  assert.equal(friction.summary.slidingSiteCount, sliding);
  near(friction.summary.totalDesignFrictionN, total, 1e-6, 'Σ friction');
  near(total, totalN, 0.1, 'total design friction');
}

/** Line stops (ACCURATE): each side = Σ axial friction of its supports; design = larger side. */
export function checkLineStops(result, designN) {
  const { lineStops } = result.horizontal;
  assert.equal(lineStops.rows.length, COMMON_EXPECTED.lineStops);
  for (const row of lineStops.rows) {
    assert.equal(row.status, 'CALCULATED', `${tagOf(row)} status`);
    const sides = row.sides.map((side) => {
      const sum = side.supports.reduce((total, support) => total + support.axialFrictionN, 0);
      near(side.frictionN, sum, 1e-6, `${tagOf(row)} ${side.towards} Σ μ·N`);
      return side.frictionN;
    });
    near(row.designAxialN, Math.max(...sides), 1e-6, `${tagOf(row)} design = larger side`);
    if (sides.length === 2) near(row.netAxialN, Math.abs(sides[0] - sides[1]), 1e-6, `${tagOf(row)} net`);
  }
  for (const [tag, expected] of Object.entries(designN)) {
    const row = lineStops.rows.find((candidate) => candidate.tags.includes(tag));
    assert.ok(row, `${tag} is a line stop`);
    near(row.designAxialN, expected, 0.5, `${tag} design axial`);
  }
}

/**
 * Guides (SCREENING): guided cantilever, per calculated end
 *   Δ = α·ΔT·L_growth·(sideways part), lower = 3·E·I_min·Δ/L³, upper = 12·E·I_max·Δ/L³.
 */
export function checkGuides(result, boundsN = {}) {
  const { guides } = result.horizontal;
  assert.equal(guides.rows.length, COMMON_EXPECTED.guides);
  for (const row of guides.rows) {
    for (const end of row.ends.filter((candidate) => candidate.status === 'CALCULATED')) {
      const label = `${tagOf(row)} ${end.end}`;
      if (!(end.deflectionMm > 0)) {
        // No temperature above installation: no growth, no push.
        assert.equal(end.lowerN, 0, `${label} lower`);
        assert.equal(end.upperN, 0, `${label} upper`);
        continue;
      }
      const delta = end.thermalExpansionPerC * end.deltaTC * end.growthLengthMm * end.acrossFactor;
      near(end.deflectionMm, delta, 1e-9 + 1e-9 * delta, `${label} Δ`);
      const l3 = end.guideToCornerMm ** 3;
      near(end.lowerN, (3 * end.elasticModulusMpa * end.secondMomentMm4.min * delta) / l3, 1e-6, `${label} lower`);
      near(end.upperN, (12 * end.elasticModulusMpa * end.secondMomentMm4.max * delta) / l3, 1e-6, `${label} upper`);
    }
    if (row.lowerN !== null) {
      near(row.lowerN, Math.max(...row.ends.map((end) => end.lowerN ?? 0)), 1e-9, `${tagOf(row)} lower = worst end`);
      near(row.upperN, Math.max(...row.ends.map((end) => end.upperN ?? 0)), 1e-9, `${tagOf(row)} upper = worst end`);
    }
  }
  for (const [tag, [lower, upper]] of Object.entries(boundsN)) {
    const row = guides.rows.find((candidate) => candidate.tags.includes(tag));
    assert.ok(row, `${tag} is a guide`);
    near(row.lowerN, lower, 0.1, `${tag} lower`);
    near(row.upperN, upper, 0.1, `${tag} upper`);
  }
}

/**
 * Movement-based friction along the pipe (friction ACCURATE, movement ESTIMATE):
 *   u = α·ΔT·(x − x_fixed); friction = μ·N_OPE against u where u ≠ 0, 0 at
 *   the fixed point, the balancing part at a neutral support; each run
 *   balances (Σ friction + stop forces = 0); a run's only stop takes
 *   |Σ start-side − Σ end-side|, the line stop table's net value.
 */
export function checkMovementFriction(result, expected) {
  const { movementFriction: movement, lineStops } = result.horizontal;
  assert.equal(movement.status, 'CALCULATED');
  assert.equal(movement.label, 'ACCURATE');
  assert.equal(movement.movementLabel, 'ESTIMATE');
  const netByStop = new Map(lineStops.rows.map((row) => [row.siteId, row.netAxialN]));
  const rowById = new Map(movement.rows.map((row) => [row.siteId, row]));
  for (const run of movement.runs.filter((candidate) => candidate.status === 'CALCULATED')) {
    near(run.equilibriumResidualN, 0, 1e-6, `${run.runId} Σ along the run`);
    const strain = run.thermalExpansionPerC * run.deltaTC;
    for (const siteId of run.siteIds) {
      const row = rowById.get(siteId);
      const label = `${tagOf(row)} movement`;
      assert.ok(row.movementBasedFrictionN <= row.designAxialFrictionN + 1e-9, `${label}: movement-based ≤ design`);
      if (row.basis === 'FROM_STOP') {
        const stop = run.fixedPoint.stops.find((candidate) => candidate.siteId === row.fixedSiteId);
        near(row.movementMm, strain * (row.chainageMm - stop.chainageMm), 1e-9, `${label} u = α·ΔT·(x − x_stop)`);
        near(row.movementBasedFrictionN, row.movementMm === 0 ? 0 : row.designAxialFrictionN, 1e-9, `${label} = μ·N where it slides`);
        near(row.frictionAlongAxisN, -Math.sign(row.movementMm) * row.movementBasedFrictionN, 1e-9, `${label} opposes u`);
      }
    }
    // With no growth nothing slides and the stop takes nothing.
    if (strain === 0) run.stopForces.forEach((stop) => assert.equal(stop.netN, 0, `${tagOf(stop)} no growth`));
    if (strain !== 0 && run.stopForces.length === 1) {
      const [stop] = run.stopForces;
      near(stop.netN, netByStop.get(stop.siteId), 1e-6, `${tagOf(stop)} = line stop net`);
    }
  }
  near(movement.summary.totalDesignAxialFrictionN, expected.designAxialN, 0.1, 'Σ design axial friction');
  near(movement.summary.totalMovementBasedFrictionN, expected.movementBasedN, 0.1, 'Σ movement-based friction');
  near(movement.summary.maxMovementMm, expected.maxMovementMm, 0.01, 'largest movement, mm');
  assert.equal(movement.summary.neutralPointRunCount, expected.neutralPointRuns);
  assert.equal(movement.summary.notOnRunCount, 0);
}

/** The Results pane shows what was calculated, current (not HISTORICAL), with its labels. */
export function checkResultsPane(result) {
  const html = result.paneHtml;
  const ope = html.split('<section class="load-case-evidence"').find((section) => section.includes('<h2>OPE '));
  assert.ok(ope, 'OPE section rendered');
  // Current values: no "history" marking, no out-of-date note, no raw codes.
  assert.doesNotMatch(ope, /HISTORICAL|is-history|data-load-case-stale/u, 'OPE results are current');
  assert.doesNotMatch(ope, /<span>CALCULATED/u, 'case status in plain words');
  const friction = result.horizontal;
  const shown = (newtons) => `data-force-n="${newtons.toFixed(3)}"`;
  assert.match(ope, new RegExp(`Total design friction <span[^>]*${shown(friction.summary.totalDesignFrictionN)}[^>]*>${(friction.summary.totalDesignFrictionN / 1000).toFixed(1)}</span> kN over ${COMMON_EXPECTED.slidingSupports} sliding supports\\.`, 'u'));
  assert.ok(ope.includes('Friction, design μ·N (kN, ACCURATE)'));
  assert.ok(ope.includes('Line stops: axial load, friction part (ACCURATE)'));
  assert.ok(ope.includes('With thermal push, lower – upper (kN, SCREENING)'));
  assert.ok(ope.includes('Guides: lateral load from thermal growth (SCREENING bounds)'));
  assert.ok(ope.includes('Pipe movement along the pipe and movement-based friction (friction ACCURATE, movement ESTIMATE)'));
  const movementRows = friction.movementFriction.rows.filter((row) => row.runId && row.status !== 'AXIAL_STOP');
  assert.equal((ope.match(/data-movement-site-id=/gu) || []).length, movementRows.length);
  assert.equal((ope.match(/data-line-stop-site-id=/gu) || []).length, COMMON_EXPECTED.lineStops);
  assert.equal((ope.match(/data-guide-site-id=/gu) || []).length, COMMON_EXPECTED.guides);
  for (const row of friction.lineStops.rows) {
    assert.ok(ope.includes(`<td>${tagOf(row)}</td>`), `${tagOf(row)} shown`);
    assert.ok(ope.includes(shown(row.designAxialN)), `${tagOf(row)} design axial shown`);
  }
  for (const row of friction.guides.rows) {
    if (row.lowerN !== null) assert.ok(ope.includes(shown(row.lowerN)), `${tagOf(row)} guide lower shown`);
  }
  // Supports are named by tag (site id only in the tooltip), each with exact N kept.
  const opeCase = result.distribution.loadCases.find((loadCase) => loadCase.loadCaseId === 'OPE');
  for (const row of opeCase.supportResults.filter((entry) => Number.isFinite(entry.verticalForceN))) {
    assert.ok(ope.includes(shown(row.verticalForceN)), `${row.supportSiteId} vertical shown`);
  }
  assert.doesNotMatch(ope, />support-site:/u, 'support column shows tags, not site ids');
  assert.match(ope, />PS-12244<\/button>/u);
  // Raw JSON is folded away under one closed "Details for checking".
  assert.match(ope, /<details class="load-case-details"><summary>Details for checking/u);
  // Friction is shown in the operating case only.
  const empty = html.split('<section class="load-case-evidence"').find((section) => section.includes('<h2>EMPTY '));
  assert.doesNotMatch(empty, /Total design friction/u);
  return ope;
}
