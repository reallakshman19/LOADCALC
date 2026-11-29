// Before/after for the continuity Run joins (Part B): the 1885S sample Run as
// today (branch-scoped routes) and with the pipe joined at confirmed joints and
// each branch-off carried onto its header. Each Run has its own process (the
// app stores are singletons).
//
//   node benchmarks/continuity-before-after.mjs            table on screen
//   node benchmarks/continuity-before-after.mjs --json F   also write the rows to F
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const CASES = ['EMPTY', 'OPE', 'HYD'];

if (process.argv[2] === '--child') {
  const { setContinuityRunJoins } = await import('../src/workspace/routes/continuity-run-joins.js');
  setContinuityRunJoins(process.argv[3] === 'on');
  const { runHeadless1885S, tagOf } = await import('../tests/e2e/headless-1885s-run.mjs');
  const result = await runHeadless1885S();
  const sites = new Map(result.supportSiteModel.sites.map((site) => [site.siteId, site]));
  const out = {
    joins: process.argv[3] === 'on',
    continuity: result.runtime.supportExecution.continuity ?? null,
    cases: Object.fromEntries(result.distribution.loadCases.map((loadCase) => [loadCase.loadCaseId, {
      status: loadCase.status,
      appliedN: loadCase.completenessAudit?.evaluatedForceN ?? null,
      allocatedN: loadCase.completenessAudit?.allocatedForceN ?? null,
      unallocatedN: loadCase.completenessAudit?.unallocatedForceN ?? null,
      transferN: loadCase.completenessAudit?.branchTransferForceN ?? null,
      equilibrium: loadCase.equilibrium?.passed ?? null,
      exceptions: loadCase.exceptionLedger.reduce((counts, row) => ({ ...counts, [row.code]: (counts[row.code] || 0) + 1 }), {}),
      sites: loadCase.supportResults.map((row) => ({
        siteId: row.supportSiteId,
        tag: tagOf(sites.get(row.supportSiteId) || { siteId: row.supportSiteId }),
        verticalN: row.verticalForceN,
      })),
    }])),
  };
  process.stdout.write(`\n@@RESULT@@${JSON.stringify(out)}\n`);
  process.exit(0);
}

function run(mode) {
  const child = spawnSync(process.execPath, [SELF, '--child', mode], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const line = (child.stdout || '').split('\n').find((row) => row.startsWith('@@RESULT@@'));
  if (!line) throw new Error(`Run with joins ${mode} failed:\n${child.stderr || child.stdout}`);
  return JSON.parse(line.slice('@@RESULT@@'.length));
}

const before = run('off');
const after = run('on');
const kn = (n) => (Number.isFinite(n) ? (n / 1000).toFixed(2) : '–');
const rows = [];
for (const site of before.cases.OPE.sites) {
  const row = { tag: site.tag, siteId: site.siteId };
  for (const id of CASES) {
    const b = before.cases[id]?.sites.find((s) => s.siteId === site.siteId)?.verticalN ?? null;
    const a = after.cases[id]?.sites.find((s) => s.siteId === site.siteId)?.verticalN ?? null;
    row[id] = { beforeN: b, afterN: a, changePct: Number.isFinite(a) && Number.isFinite(b) && Math.abs(b) > 1e-9 ? (a - b) / b * 100 : null };
  }
  rows.push(row);
}
rows.sort((x, y) => Math.abs(y.OPE.afterN - y.OPE.beforeN) - Math.abs(x.OPE.afterN - x.OPE.beforeN));

console.log('Continuity Run joins: 1885S before (today) and after (joined + branch-offs on header)');
console.log(`Routes the Run solves: ${after.continuity?.sourceRouteCount ?? '?'} -> ${after.continuity?.runRouteCount ?? '?'}; joints ${after.continuity?.jointCount ?? '?'}; branch-offs ${after.continuity?.branchOffCount ?? '?'}`);
for (const id of CASES) {
  const b = before.cases[id]; const a = after.cases[id];
  console.log(`${id}: applied ${kn(b.appliedN)} -> ${kn(a.appliedN)} kN; on supports ${kn(b.allocatedN)} -> ${kn(a.allocatedN)} kN; not placed ${kn(b.unallocatedN)} -> ${kn(a.unallocatedN)} kN; equilibrium ${b.equilibrium} -> ${a.equilibrium}; status ${b.status} -> ${a.status}`);
  console.log(`   exceptions before ${JSON.stringify(b.exceptions)}`);
  console.log(`   exceptions after  ${JSON.stringify(a.exceptions)}`);
}
console.log('\nSupport   ' + CASES.map((id) => `${id.padEnd(22)}`).join(''));
for (const row of rows) {
  const cells = CASES.map((id) => {
    const c = row[id];
    const pct = Number.isFinite(c.changePct) ? `${c.changePct >= 0 ? '+' : ''}${c.changePct.toFixed(0)}%` : '';
    return `${kn(c.beforeN)}->${kn(c.afterN)} ${pct}`.padEnd(22);
  }).join('');
  console.log(`${String(row.tag).padEnd(10)}${cells}`);
}
const jsonAt = process.argv.indexOf('--json');
if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify({ before, after, rows }, null, 2));
