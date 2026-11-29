// Before/after for line stops, guides and thermal push following the joined
// pipe (continuity, horizontal part): the 1885S Run as today (branch routes)
// and with the joined routes and the continuity check's line ends. Uses the
// client Line List when it is on this computer (temperatures), else the
// sample one; --sample forces the sample. Each Run has its own process.
//
//   node benchmarks/continuity-horizontal-before-after.mjs [--sample] [--markdown FILE]
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

if (process.argv[2] === '--child') {
  const { setContinuityHorizontalJoins } = await import('../src/workspace/routes/continuity-run-joins.js');
  setContinuityHorizontalJoins(process.argv[3] === 'on');
  const { runHeadless1885S, tagOf, SAMPLE_LINE_LIST, REAL_LINE_LIST, hasRealLineList } = await import('../tests/e2e/headless-1885s-run.mjs');
  const real = process.argv[4] !== 'sample' && hasRealLineList();
  const result = await runHeadless1885S({ lineListPath: real ? REAL_LINE_LIST : SAMPLE_LINE_LIST });
  const h = result.horizontal;
  const out = {
    lineList: real ? 'client' : 'sample',
    frictionTotalN: h.summary.totalDesignFrictionN,
    lineStops: h.lineStops.rows.map((row) => ({
      tag: tagOf(row), designN: row.designAxialN,
      sides: row.sides.map((side) => ({ towards: side.towards, supports: side.supports.length })),
    })),
    thermal: (h.lineStopThermal?.rows || []).map((row) => ({
      tag: tagOf(row), status: row.status, lowerN: row.lowerN, upperN: row.upperN,
      findings: row.findings.length,
      ends: row.sides.map((side) => side.lineEnd?.kind || null).filter(Boolean),
    })),
    thermalSummary: h.lineStopThermal?.summary ?? null,
    guides: (h.guides?.rows || []).map((row) => ({ tag: tagOf(row), lowerN: row.lowerN, upperN: row.upperN })),
  };
  process.stdout.write(`\n@@RESULT@@${JSON.stringify(out)}\n`);
  process.exit(0);
}

function run(mode) {
  const args = [SELF, '--child', mode, process.argv.includes('--sample') ? 'sample' : 'auto'];
  const child = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const line = (child.stdout || '').split('\n').find((row) => row.startsWith('@@RESULT@@'));
  if (!line) throw new Error(`Run (${mode}) failed:\n${(child.stderr || child.stdout || '').slice(-3000)}`);
  return JSON.parse(line.slice('@@RESULT@@'.length));
}

const before = run('off');
const after = run('on');
const n = (value) => (Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : 'open');
const lines = [];
lines.push(`# 1885S line stops, guides and thermal push: today vs. following the joined pipe (${before.lineList} Line List)`);
lines.push('');
lines.push(`Made by \`node benchmarks/continuity-horizontal-before-after.mjs\`. Friction total (all sliding supports) ${n(before.frictionTotalN)} -> ${n(after.frictionTotalN)} N.`);
lines.push('');
lines.push('Line stop axial friction (ACCURATE): larger side, N; supports counted on each side.');
lines.push('');
lines.push('| Line stop | Design, today | Design, joined | Change | Sides today | Sides joined |');
lines.push('|---|---:|---:|---:|---|---|');
before.lineStops.forEach((row, index) => {
  const a = after.lineStops[index];
  const change = row.designN > 0 ? `${a.designN >= row.designN ? '+' : ''}${Math.round((a.designN - row.designN) / row.designN * 100)}%` : (a.designN > 0 ? 'new' : '');
  const sides = (r) => r.sides.map((side) => `${side.towards[0]}:${side.supports}`).join(' ');
  lines.push(`| ${row.tag} | ${n(row.designN)} | ${n(a.designN)} | ${change} | ${sides(row)} | ${sides(a)} |`);
});
lines.push('');
lines.push('Line stop with thermal push (SCREENING): lower – upper, N; line end kinds from the continuity check.');
lines.push('');
lines.push('| Line stop | Today | Joined | Status today -> joined | Findings | Line ends (joined) |');
lines.push('|---|---|---|---|---|---|');
before.thermal.forEach((row, index) => {
  const a = after.thermal[index];
  lines.push(`| ${row.tag} | ${n(row.lowerN)} – ${n(row.upperN)} | ${n(a.lowerN)} – ${n(a.upperN)} | ${row.status} -> ${a.status} | ${row.findings} -> ${a.findings} | ${a.ends.join(', ') || '–'} |`);
});
if (before.thermalSummary) {
  const s = (x) => `bounded ${x.boundedCount}, line end unknown ${x.lineEndUnknownCount}, findings ${x.findingCount}`;
  lines.push('');
  lines.push(`Summary: today ${s(before.thermalSummary)}; joined ${s(after.thermalSummary)}.`);
}
lines.push('');
lines.push('Guide lateral (SCREENING), N: ' + before.guides.map((row, index) => `${row.tag} ${n(row.lowerN)}–${n(row.upperN)} -> ${n(after.guides[index].lowerN)}–${n(after.guides[index].upperN)}`).join('; ') + '.');
const text = lines.join('\n') + '\n';
console.log(text);
const at = process.argv.indexOf('--markdown');
if (at > 0) writeFileSync(process.argv[at + 1], text);
