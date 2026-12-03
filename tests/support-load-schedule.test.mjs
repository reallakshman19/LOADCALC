// Support load schedule (next-3-phases plan, phase 3 step 1), on the 1885S
// sample Run (the same headless run as the end-to-end suite).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S, SAMPLE_LINE_LIST } from './e2e/headless-1885s-run.mjs';
import { buildSupportLoadSchedule, columnHeading, SCHEDULE_COLUMNS } from '../src/workspace/report/support-load-schedule.js';
import { sampleAssumptionSources } from '../src/workspace/sample-project/sample-assumption-notice.js';

const run = await runHeadless1885S({ lineListPath: SAMPLE_LINE_LIST });
const { nonFeaEnrichmentStore } = await import('../src/workspace/enrichment/non-fea-enrichment-store.js');
const { evaluateCurrentTopologyCheck } = await import('../src/workspace/topology-edit/topology-edit-check-runtime.js');
const topologyCheck = evaluateCurrentTopologyCheck();
const input = {
  distribution: run.distribution,
  horizontal: run.horizontal,
  restraintTable: run.restraintTable,
  runtime: run.runtime,
  topologyCheck,
  sampleAssumptions: run.sampleAssumptions,
  assumptionSources: sampleAssumptionSources({ acceptedRecords: nonFeaEnrichmentStore.getSnapshot().acceptedRecords }),
  createdAt: '2026-12-03T00:00:00.000Z',
};
const schedule = buildSupportLoadSchedule(input);

test('One row per support; columns add up to the Run totals (exact N)', () => {
  assert.equal(schedule.rows.length, run.restraintTable.rows.filter((row) => row.status !== 'NOT_A_SUPPORT').length);
  for (const key of ['emptyN', 'opeN', 'hydN', 'frictionN']) {
    assert.ok(Math.abs(schedule.totals[key] - schedule.runTotals[key]) < 0.01, `${key}: ${schedule.totals[key]} vs ${schedule.runTotals[key]}`);
  }
  assert.deepEqual(schedule.rows.map((row) => row.no), schedule.rows.map((_, i) => i + 1));
  assert.equal(schedule.rows.length + schedule.notSupports.length, run.restraintTable.rows.length, 'not-a-support items are listed, not dropped');
});

test('Labels: SCREENING and ESTIMATE are never in a design load column', () => {
  const design = SCHEDULE_COLUMNS.filter((column) => column.group === 'Design loads');
  assert.ok(design.every((column) => column.label === 'ACCURATE' || column.label === null));
  const bounds = SCHEDULE_COLUMNS.filter((column) => column.label === 'SCREENING' || column.label === 'ESTIMATE');
  assert.ok(bounds.length >= 5);
  bounds.forEach((column) => assert.match(columnHeading(column), /\[(SCREENING|ESTIMATE)\]$/u));
  assert.equal(columnHeading(SCHEDULE_COLUMNS.find((column) => column.key === 'opeN')), 'OPE vertical (N)');
});

test('Current Run with continuity skipped: export allowed; skips and assumptions on the schedule', () => {
  assert.equal(schedule.header.runState, 'CURRENT');
  assert.deepEqual(schedule.exportBlocked, { blocked: false, reasons: [] });
  assert.equal(schedule.continuitySkips.length, 2);
  schedule.continuitySkips.forEach((skip) => assert.equal(skip.reason, 'ACCEPTED_FOR_CURRENT_CALCULATION'));
  assert.equal(schedule.sampleAssumptions.length, run.sampleAssumptions.length);
  assert.ok(schedule.sampleAssumptions.length > 0);
  const flagged = schedule.rows.filter((row) => row.sampleAssumptions);
  assert.ok(flagged.length > 0, 'supports touched by placeholder weights or fallback density are flagged');
  assert.equal(schedule.header.method, 'CONTINUOUS_SPAN_THREE_MOMENT_V1');
  assert.ok(schedule.header.runId && schedule.header.modelHash);
  assert.match(schedule.header.continuity, /; 2 skipped \(listed on the schedule\)\.$/u);
  assert.doesNotMatch(schedule.header.continuity, /to fix or skip/u);
});

test('Out-of-date Run or open continuity blocks export', () => {
  const stale = buildSupportLoadSchedule({ ...input, distribution: { ...run.distribution, freshness: { status: 'STALE' } } });
  assert.equal(stale.exportBlocked.blocked, true);
  assert.match(stale.exportBlocked.reasons[0], /out of date/);
  assert.equal(stale.header.runStateText, 'Out of date');
  const open = buildSupportLoadSchedule({ ...input, topologyCheck: { ...topologyCheck, blockingFindings: [{ reviewCategory: 'CONTINUITY', kind: 'CONTINUITY_DEAD_END' }] } });
  assert.equal(open.exportBlocked.blocked, true);
  assert.match(open.exportBlocked.reasons[0], /continuity/);
  const none = buildSupportLoadSchedule({});
  assert.equal(none.exportBlocked.blocked, true);
  assert.equal(none.rows.length, 0);
});

test('Values equal the Results inputs for a line stop support (PS-12248)', () => {
  const row = schedule.rows.find((entry) => entry.tag === 'PS-12248');
  assert.ok(row);
  assert.equal(row.type, 'R+G+LS');
  const stop = run.horizontal.lineStops.rows.find((entry) => entry.siteId === row.siteId);
  assert.equal(row.lineStopDesignN, stop.designAxialN);
  const ope = run.distribution.loadCases.find((loadCase) => loadCase.loadCaseId === 'OPE').supportResults.find((entry) => entry.supportSiteId === row.siteId);
  assert.equal(row.opeN, ope.verticalForceN);
});

test('CSV: kN unrounded, round trip equals the schedule; # lines carry skips and assumptions', async () => {
  const { scheduleCsv, readScheduleCsv, exportHeading } = await import('../src/workspace/report/support-load-schedule-export.js');
  const csv = scheduleCsv(schedule);
  const { header, rows } = readScheduleCsv(csv);
  assert.deepEqual(header, SCHEDULE_COLUMNS.map(exportHeading));
  assert.equal(header[9], 'OPE vertical (kN)');
  assert.match(header.at(-3), /\(kN\) \[SCREENING\]$/u);
  assert.equal(rows.length, schedule.rows.length);
  const opeAt = SCHEDULE_COLUMNS.findIndex((column) => column.key === 'opeN');
  const eAt = SCHEDULE_COLUMNS.findIndex((column) => column.key === 'eMm');
  rows.forEach((cells, i) => {
    const row = schedule.rows[i];
    assert.equal(cells[1], row.tag);
    if (row.opeN !== null) assert.equal(Number(cells[opeAt]), row.opeN / 1000);
    assert.equal(Number(cells[eAt]), row.eMm, 'mm stays mm');
  });
  const sumKn = rows.reduce((total, cells) => total + (Number(cells[opeAt]) || 0), 0);
  assert.ok(Math.abs(sumKn * 1000 - schedule.runTotals.opeN) < 0.01);
  assert.match(csv, /^# Skipped continuity point: .+reason: ACCEPTED_FOR_CURRENT_CALCULATION/mu);
  assert.match(csv, /^# SAMPLE ASSUMPTION: 5 fitting weights are placeholders/mu);
  assert.match(csv, /^# Units: Loads in kN/mu);
});

test('XLSX: three sheets, the schedule sheet equals the CSV values', async () => {
  const XLSX = await import('xlsx');
  const { scheduleWorkbook } = await import('../src/workspace/report/support-load-schedule-export.js');
  const book = XLSX.read(scheduleWorkbook(schedule, XLSX), { type: 'array' });
  assert.deepEqual(book.SheetNames, ['Schedule', 'Assumptions and skips', 'Run and notes']);
  const table = XLSX.utils.sheet_to_json(book.Sheets.Schedule, { header: 1, defval: '' });
  assert.equal(table.length, schedule.rows.length + 1);
  const opeAt = SCHEDULE_COLUMNS.findIndex((column) => column.key === 'opeN');
  assert.equal(table[1][opeAt], schedule.rows[0].opeN / 1000);
  const skips = XLSX.utils.sheet_to_json(book.Sheets['Assumptions and skips'], { header: 1 }).flat().join(' ');
  assert.match(skips, /ACCEPTED_FOR_CURRENT_CALCULATION/u);
  assert.match(skips, /fitting weights are placeholders/u);
});

test('Printable page: kN to 0.1, labels in words, totals; every export refuses a blocked schedule', async () => {
  const XLSX = await import('xlsx');
  const { schedulePrintHtml, scheduleCsv, scheduleWorkbook } = await import('../src/workspace/report/support-load-schedule-export.js');
  const html = schedulePrintHtml(schedule);
  assert.match(html, /<span class="label">SCREENING<\/span>/u);
  assert.match(html, /<span class="label">ESTIMATE<\/span>/u);
  assert.match(html, /SAMPLE ASSUMPTION inputs/u);
  assert.ok(html.includes(`<td class="num">${(schedule.totals.opeN / 1000).toFixed(1)}</td>`), 'OPE total in kN');
  const stale = buildSupportLoadSchedule({ ...input, distribution: { ...run.distribution, freshness: { status: 'STALE' } } });
  for (const exporter of [() => scheduleCsv(stale), () => scheduleWorkbook(stale, XLSX), () => schedulePrintHtml(stale)]) {
    assert.throws(exporter, (error) => error.code === 'SCHEDULE_EXPORT_BLOCKED' && /out of date/u.test(error.message));
  }
});
