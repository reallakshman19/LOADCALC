// A joint the Run joins must carry load exactly as continuous pipe in one
// branch: the sample as it is (B2 -> B7 joined by continuity) and the sample
// with 6" S8811951 B2 and B7 made one branch give the same reaction at every
// support, in every case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RUN = fileURLToPath(new URL('./e2e/continuity-joint-run.mjs', import.meta.url));

function run(mode) {
  const child = spawnSync(process.execPath, [RUN, mode], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const line = (child.stdout || '').split('\n').find((row) => row.startsWith('@@RESULT@@'));
  if (!line) throw new Error(`${mode} Run failed:\n${(child.stderr || child.stdout || '').slice(-3000)}`);
  return JSON.parse(line.slice('@@RESULT@@'.length));
}

const original = run('original');
const merged = run('merged');

test('The two models differ only at that joint: 12 vs 11 sealed routes, 6 vs 5 joints, 6 pieces solved either way', () => {
  assert.equal(original.sealedRoutes, 12);
  assert.equal(merged.sealedRoutes, 11);
  assert.equal(original.continuity.jointCount, 6);
  assert.equal(merged.continuity.jointCount, 5);
  assert.equal(original.continuity.runRouteCount, 6);
  assert.equal(merged.continuity.runRouteCount, 6);
});

test('Joined at the joint = one branch: the same reaction at every support (EMPTY, OPE, HYD)', () => {
  for (const loadCaseId of ['EMPTY', 'OPE', 'HYD']) {
    const a = original.cases[loadCaseId];
    const b = merged.cases[loadCaseId];
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${loadCaseId} same supports`);
    for (const siteId of Object.keys(a)) {
      assert.ok(Math.abs(a[siteId] - b[siteId]) < 0.01, `${loadCaseId} ${siteId}: joined ${a[siteId]} N vs one branch ${b[siteId]} N`);
    }
  }
});
