// Support load schedule exports (next-3-phases plan, phase 3 step 2): CSV,
// XLSX and a printable page. The owner's choices (2026-12-03): the draft
// column order as it is, loads in kN.
// - CSV: "# " lines with the header, skips and assumptions, then one header
//   row and the data. kN and mm unrounded (N / 1000 exactly).
// - XLSX: sheets "Schedule", "Assumptions and skips", "Run and notes".
// - Printable page: kN to 0.1, mm to 0.1, labels in words, for print to PDF.
// Every export refuses a blocked schedule (out-of-date Run, open continuity).
// Pure: no store or DOM access; XLSX is passed in.
import { SCHEDULE_COLUMNS } from './support-load-schedule.js';

/** Load columns are kept in N by the builder and exported in kN. */
const EXPORT_UNIT = Object.freeze({ N: { unit: 'kN', divisor: 1000 } });

export class ScheduleExportBlockedError extends Error {
  constructor(reasons) {
    super(`The schedule cannot be exported: ${reasons.join(' ')}`);
    this.name = 'ScheduleExportBlockedError';
    this.code = 'SCHEDULE_EXPORT_BLOCKED';
    this.reasons = reasons;
  }
}

export const exportUnit = (column) => (column.unit && EXPORT_UNIT[column.unit] ? EXPORT_UNIT[column.unit].unit : column.unit);

/** Heading for an export: "OPE vertical (kN)", "Guide lateral, upper (kN) [SCREENING]". */
export function exportHeading(column) {
  const unit = exportUnit(column);
  const label = column.label && column.label !== 'ACCURATE' ? ` [${column.label}]` : '';
  return `${column.title}${unit ? ` (${unit})` : ''}${label}`;
}

/** A cell value in export units (numbers unrounded), or '' when empty. */
export function exportValue(column, value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    const divisor = column.unit && EXPORT_UNIT[column.unit] ? EXPORT_UNIT[column.unit].divisor : 1;
    return value / divisor; // N / 1000 exactly, as the Results page converts
  }
  return value;
}

function assertExportable(schedule) {
  if (!schedule) throw new ScheduleExportBlockedError(['There is no schedule.']);
  if (schedule.exportBlocked?.blocked) throw new ScheduleExportBlockedError(schedule.exportBlocked.reasons);
}

/** Header lines shared by every export: [label, value]. */
export function scheduleHeaderLines(schedule) {
  const h = schedule.header;
  return [
    ['Support load schedule', `Run ${h.runStateText}`],
    ['Created', h.createdAt],
    ['Method', h.method || ''],
    ['Run id', h.runId || ''],
    ['Sealed input hash', h.sealedInputHash || ''],
    ['Model hash', h.modelHash || ''],
    ['Project Data hash', h.projectDataHash || ''],
    ['Pipe continuity', h.continuity || ''],
    ['Friction and thermal values for load case', h.thermalCase || ''],
    ['Units', 'Loads in kN, positions and movement in mm'],
  ];
}

const skipLines = (schedule) => (schedule.continuitySkips.length
  ? schedule.continuitySkips.map((skip) => `${skip.text} Skipped, reason: ${skip.reason || 'none given'}.`)
  : ['None.']);
const assumptionLines = (schedule) => (schedule.sampleAssumptions.length ? schedule.sampleAssumptions : ['None: every input is project data.']);

// ---------------------------------------------------------------- CSV

const csvCell = (value) => {
  const text = typeof value === 'number' ? String(value) : String(value ?? '');
  return /[",\n\r]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
};

/** CSV text; throws ScheduleExportBlockedError when the schedule is blocked. */
export function scheduleCsv(schedule) {
  assertExportable(schedule);
  const comment = (text) => `# ${String(text).replace(/[\r\n]+/gu, ' ')}`;
  const lines = [
    ...scheduleHeaderLines(schedule).map(([label, value]) => comment(`${label}: ${value}`)),
    ...skipLines(schedule).map((line) => comment(`Skipped continuity point: ${line}`)),
    ...assumptionLines(schedule).map((line) => comment(`SAMPLE ASSUMPTION: ${line}`)),
    ...schedule.notes.map((line) => comment(`Note: ${line}`)),
    ...(schedule.notSupports.length ? [comment(`Not supports (left out): ${schedule.notSupports.map((row) => row.tag).join(', ')}`)] : []),
    SCHEDULE_COLUMNS.map((column) => csvCell(exportHeading(column))).join(','),
    ...schedule.rows.map((row) => SCHEDULE_COLUMNS.map((column) => csvCell(exportValue(column, row[column.key]))).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** Reads a schedule CSV back (tests, and a check that it round-trips). */
export function readScheduleCsv(text) {
  const lines = String(text).split(/\r?\n/u).filter((line) => line && !line.startsWith('#'));
  const rows = lines.map(splitCsv);
  const [header, ...data] = rows;
  return { header, rows: data };
}

function splitCsv(line) {
  const cells = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const character = line[i];
    if (quoted) {
      if (character === '"' && line[i + 1] === '"') { current += '"'; i += 1; } else if (character === '"') quoted = false;
      else current += character;
    } else if (character === '"') quoted = true;
    else if (character === ',') { cells.push(current); current = ''; } else current += character;
  }
  cells.push(current);
  return cells;
}

// ---------------------------------------------------------------- XLSX

/** XLSX workbook bytes (Uint8Array / ArrayBuffer from XLSX.write). */
export function scheduleWorkbook(schedule, XLSX) {
  assertExportable(schedule);
  const book = XLSX.utils.book_new();
  const table = [
    SCHEDULE_COLUMNS.map(exportHeading),
    ...schedule.rows.map((row) => SCHEDULE_COLUMNS.map((column) => exportValue(column, row[column.key]))),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(table);
  sheet['!cols'] = SCHEDULE_COLUMNS.map((column) => ({ wch: column.key === 'findings' || column.key === 'sampleAssumptions' ? 60 : Math.max(10, Math.min(28, exportHeading(column).length)) }));
  XLSX.utils.book_append_sheet(book, sheet, 'Schedule');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Skipped continuity points'],
    ...skipLines(schedule).map((line) => [line]),
    [],
    ['SAMPLE ASSUMPTION inputs (not project data)'],
    ...assumptionLines(schedule).map((line) => [line]),
    [],
    ['Not supports (left out of the schedule)'],
    ...(schedule.notSupports.length ? schedule.notSupports.map((row) => [row.tag]) : [['None.']]),
  ]), 'Assumptions and skips');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ...scheduleHeaderLines(schedule),
    [],
    ['Notes'],
    ...schedule.notes.map((line) => [line]),
    [],
    ['Labels'],
    ['ACCURATE', 'Design load from the method named above.'],
    ['SCREENING', 'Bound from a hand formula; not a design load.'],
    ['ESTIMATE', 'Approximate value (one expansion coefficient unless an expansion table is approved).'],
  ]), 'Run and notes');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' });
}

// ---------------------------------------------------------- printable page

/** A complete HTML page for printing (kN to 0.1, mm to 0.1). */
export function schedulePrintHtml(schedule) {
  assertExportable(schedule);
  const groups = [];
  SCHEDULE_COLUMNS.forEach((column) => {
    const last = groups[groups.length - 1];
    if (last && last.group === column.group) last.span += 1; else groups.push({ group: column.group, span: 1 });
  });
  const shown = (column, value) => {
    const exported = exportValue(column, value);
    if (exported === '') return '';
    return typeof exported === 'number' && column.unit ? exported.toFixed(1) : escapeHtml(exported);
  };
  const totals = schedule.totals;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Support load schedule</title>
<style>
  @page { size: A3 landscape; margin: 10mm; }
  body { font: 11px/1.35 Arial, sans-serif; color: #111; margin: 16px; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  h2 { font-size: 13px; margin: 14px 0 4px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #999; padding: 2px 4px; vertical-align: top; }
  th { background: #eee; font-weight: 600; }
  td.num { text-align: right; white-space: nowrap; }
  .label { font-size: 9px; font-weight: 700; color: #92400e; display: block; }
  .meta td { border: none; padding: 0 8px 0 0; }
  .warn { border: 1px solid #b45309; background: #fef3c7; padding: 6px 8px; }
  tfoot td { font-weight: 700; }
</style></head><body>
<h1>Support load schedule</h1>
<table class="meta">${scheduleHeaderLines(schedule).map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`).join('')}</table>
<div class="warn"><strong>SAMPLE ASSUMPTION inputs</strong> (not project data; replace them before using the loads for design):<ul>${assumptionLines(schedule).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>
<h2>Skipped pipe continuity points</h2><ul>${skipLines(schedule).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
<table>
  <thead>
    <tr>${groups.map((row) => `<th colspan="${row.span}">${escapeHtml(row.group)}</th>`).join('')}</tr>
    <tr>${SCHEDULE_COLUMNS.map((column) => `<th>${escapeHtml(column.title)}${exportUnit(column) ? ` (${escapeHtml(exportUnit(column))})` : ''}${column.label && column.label !== 'ACCURATE' ? `<span class="label">${escapeHtml(column.label)}</span>` : ''}</th>`).join('')}</tr>
  </thead>
  <tbody>${schedule.rows.map((row) => `<tr>${SCHEDULE_COLUMNS.map((column) => `<td${column.unit ? ' class="num"' : ''}>${shown(column, row[column.key])}</td>`).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr>${SCHEDULE_COLUMNS.map((column) => {
    const total = { emptyN: totals.emptyN, opeN: totals.opeN, hydN: totals.hydN, frictionN: totals.frictionN }[column.key];
    if (column.key === 'tag') return '<td>Total</td>';
    return `<td${column.unit ? ' class="num"' : ''}>${Number.isFinite(total) ? (total / 1000).toFixed(1) : ''}</td>`;
  }).join('')}</tr></tfoot>
</table>
<h2>Notes</h2><ul>${schedule.notes.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
  <li>ACCURATE: design load from the method named above. SCREENING: bound from a hand formula, not a design load. ESTIMATE: approximate value.</li>
  ${schedule.notSupports.length ? `<li>Not supports (left out): ${escapeHtml(schedule.notSupports.map((row) => row.tag).join(', '))}.</li>` : ''}</ul>
</body></html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/gu, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
}
