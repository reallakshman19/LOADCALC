// What-if for the owner (port step 3): the 1885S sample run with T2 = 309 °C
// on every line (the client Line List's steam-line value; the sample has no T2),
// first without an expansion table (today: the material default alpha), then
// with the proposal table from Simplified approved. Nothing is saved: the
// temperature and the approval are put on copies in this script only.
// Run: node benchmarks/checks/1885s-expansion-table-what-if.mjs [--md out.md]
import { readFileSync, writeFileSync } from 'node:fs';
import { runHeadless1885S, tagOf } from '../../tests/e2e/headless-1885s-run.mjs';
import { replaceProjectDataValue } from '../../src/workspace/project-data/project-data-contract.js';
import { buildHorizontalLoadResults } from '../../src/workspace/support-sites/horizontal-load-results.js';
import { currentContinuity } from '../../src/workspace/routes/current-continuity.js';
import { nonFeaCommonInputStore } from '../../src/workspace/non-fea-common-input-store.js';
import { masterDataController } from '../../src/workspace/master-data-controller.js';
import { parseThermalExpansionCsv, THERMAL_EXPANSION_TABLE_PATH } from '../../src/workspace/support-sites/thermal-expansion-table.js';

const T2_C = 309;
const mdAt = process.argv.indexOf('--md');
const result = await runHeadless1885S();
const continuity = currentContinuity().model;
const lineRows = (masterDataController.getMasterData()?.lineList?.normalizedRows || []).map((row) => ({ ...row, t2: String(T2_C) }));
const base = {
  distribution: result.distribution,
  supportSiteModel: result.supportSiteModel,
  routePartitionModel: continuity.joinedRoutePartitionModel,
  lineRows,
  commonInputSnapshot: nonFeaCommonInputStore.getSnapshot(),
  lineEnds: continuity.lineEnds,
  warn: () => {},
};
const { table, errors } = parseThermalExpansionCsv(readFileSync('project-data/thermal-expansion-table-proposal-from-simplified.csv', 'utf8'));
if (errors.length) throw new Error(errors.join('\n'));
const before = buildHorizontalLoadResults({ ...base, profile: result.profile });
const after = buildHorizontalLoadResults({ ...base, profile: replaceProjectDataValue(result.profile, THERMAL_EXPANSION_TABLE_PATH, table, { source: 'what-if script, not saved' }, true) });

const kN = (n) => (Number.isFinite(n) ? (n / 1000).toFixed(2) : '—');
const mm = (n) => (Number.isFinite(n) ? n.toFixed(1) : '—');
const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) > 1e-9 ? `${((b / a - 1) * 100).toFixed(1)} %` : '—');
const out = [];
const say = (line = '') => out.push(line);

say(`# Expansion table before/after, 1885S sample (what-if, nothing saved)`);
say();
say(`Sample Line List with T2 = ${T2_C} °C on every line (the client's steam-line value; the sample has none). Before: no table (material default). After: the proposal table from Simplified (B31.3 Table C-1) approved.`);
say();
say(`Expansion status: before ${before.temperatureSource.expansion.status}, after ${after.temperatureSource.expansion.status}.`);
after.temperatureSource.expansion.lines.forEach((l) => say(`- line ${l.lineKey}: ${l.material} at ${l.temperatureC} °C → ${Number.isFinite(l.value) ? l.value.toExponential(4) : l.status} mm/mm/°C`));
say();
const ms = (run) => run.movementFriction?.summary || {};
say('## Movement-based friction');
say();
say('| | Before | After | Change |');
say('|---|---|---|---|');
say(`| Max movement (mm) | ${mm(ms(before).maxMovementMm)} | ${mm(ms(after).maxMovementMm)} | ${pct(ms(before).maxMovementMm, ms(after).maxMovementMm)} |`);
say(`| Movement-based friction (kN) | ${kN(ms(before).totalMovementBasedFrictionN)} | ${kN(ms(after).totalMovementBasedFrictionN)} | ${pct(ms(before).totalMovementBasedFrictionN, ms(after).totalMovementBasedFrictionN)} |`);
say(`| Design axial friction (kN) | ${kN(ms(before).totalDesignAxialFrictionN)} | ${kN(ms(after).totalDesignAxialFrictionN)} | ${pct(ms(before).totalDesignAxialFrictionN, ms(after).totalDesignAxialFrictionN)} |`);
say();
const section = (title, rowsOf) => {
  const b = rowsOf(before) || [], a = rowsOf(after) || [];
  say(`## ${title} (kN, lower – upper)`);
  say();
  if (!b.length) { say('No rows.'); say(); return; }
  say('| Support | Before | After | Upper change |');
  say('|---|---|---|---|');
  b.forEach((row, i) => {
    const r = a[i] || {};
    say(`| ${tagOf(row)} | ${kN(row.lowerN)} – ${kN(row.upperN)} ${row.status && row.status !== 'CALCULATED' ? row.status : ''} | ${kN(r.lowerN)} – ${kN(r.upperN)} ${r.status && r.status !== 'CALCULATED' ? r.status : ''} | ${pct(row.upperN, r.upperN)} |`);
  });
  say();
};
section('Guide lateral', (run) => run.guides?.rows);
section('Line stop thermal push', (run) => run.lineStopThermal?.rows);
say('Vertical loads (OPE) do not use the expansion table and are unchanged; no pinned result changes.');
const text = `${out.join('\n')}\n`;
if (mdAt > 0) writeFileSync(process.argv[mdAt + 1], text);
process.stdout.write(text);
process.exit(0);
