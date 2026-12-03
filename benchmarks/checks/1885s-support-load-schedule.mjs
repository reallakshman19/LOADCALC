// Prints the 1885S support load schedule (next-3-phases plan, phase 3) as
// Markdown, from the same Node run as the end-to-end suite, for the owner's
// review of the column list before the exports are built.
// Run: node benchmarks/checks/1885s-support-load-schedule.mjs [--sample] [--rows=N]
import {
  REAL_LINE_LIST, SAMPLE_LINE_LIST, hasRealLineList, runHeadless1885S,
} from '../../tests/e2e/headless-1885s-run.mjs';
import { buildSupportLoadSchedule, columnHeading } from '../../src/workspace/report/support-load-schedule.js';
import { sampleAssumptionSources } from '../../src/workspace/sample-project/sample-assumption-notice.js';

const useSample = process.argv.includes('--sample') || !hasRealLineList();
const limit = Number(process.argv.find((value) => value.startsWith('--rows='))?.slice(7) || Infinity);
const run = await runHeadless1885S({ lineListPath: useSample ? SAMPLE_LINE_LIST : REAL_LINE_LIST });
const { nonFeaEnrichmentStore } = await import('../../src/workspace/enrichment/non-fea-enrichment-store.js');
const { evaluateCurrentTopologyCheck } = await import('../../src/workspace/topology-edit/topology-edit-check-runtime.js');
const schedule = buildSupportLoadSchedule({
  distribution: run.distribution,
  horizontal: run.horizontal,
  restraintTable: run.restraintTable,
  runtime: run.runtime,
  topologyCheck: evaluateCurrentTopologyCheck(),
  sampleAssumptions: run.sampleAssumptions,
  assumptionSources: sampleAssumptionSources({ acceptedRecords: nonFeaEnrichmentStore.getSnapshot().acceptedRecords }),
});

const cell = (column, value) => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return column.unit === 'mm' ? value.toFixed(1) : Math.round(value).toLocaleString('en-US');
  return String(value).replace(/\|/gu, '\\|');
};
const h = schedule.header;
console.log(`Line List: ${useSample ? 'sample (repo)' : 'client (local only)'}. Run ${h.runStateText}, method ${h.method}. Display rounding: N to 1, mm to 0.1 (the export keeps exact values).\n`);
console.log(`Export: ${schedule.exportBlocked.blocked ? `BLOCKED (${schedule.exportBlocked.reasons.join(' ')})` : 'allowed'}\n`);
console.log(`| ${schedule.columns.map(columnHeading).join(' | ')} |`);
console.log(`| ${schedule.columns.map((column) => (column.unit ? '---:' : '---')).join(' | ')} |`);
schedule.rows.slice(0, limit).forEach((row) => console.log(`| ${schedule.columns.map((column) => cell(column, row[column.key])).join(' | ')} |`));
console.log(`\nTotals (N): EMPTY ${Math.round(schedule.totals.emptyN)}, OPE ${Math.round(schedule.totals.opeN)}, HYD ${Math.round(schedule.totals.hydN)}, friction ${Math.round(schedule.totals.frictionN)}.`);
console.log(`\nSkipped continuity points:\n${schedule.continuitySkips.map((skip) => `- ${skip.text} (reason: ${skip.reason})`).join('\n') || '- none'}`);
console.log(`\nNot supports (type NONE, left out): ${schedule.notSupports.map((row) => row.tag).join(', ') || 'none'}`);
console.log(`\nSAMPLE ASSUMPTION inputs:\n${schedule.sampleAssumptions.map((line) => `- ${line}`).join('\n') || '- none'}`);
