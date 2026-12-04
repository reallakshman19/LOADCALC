// Accuracy check (next-3-phases plan, phase 2 step 1): read a stiffness-based
// reference (an outside program's support loads) from a generic CSV. Loading a
// reference is allowed; computing one in LOADCALC is not (that is LFEA scope).
//
// Generic CSV layout (one row per reference node and load case):
//   # vertical: Y            which force column is vertical (Y or Z); required
//   # sign: down-negative    optional; a support carrying weight shows a
//                            negative vertical force (CAESAR II restraint
//                            summary). down-positive is the other choice.
//   tag,node,case,FX (N),FY (N),FZ (N),X (mm),Y (mm),Z (mm)
// - tag or node (at least one column); a tag matches the support's PS tag.
// - case: the reference load case name (mapped to EMPTY / OPE / HYD later).
// - forces in N or kN, the unit in the header: "FY (kN)" or "FY [N]". Only the
//   vertical column is required.
// - X, Y, Z (mm or m) are optional; they let a node with no tag be matched to
//   a support by position. With "# vertical: Y" they are turned to the model's
//   Z-up axes: x = X, y = -Z, z = Y.
// Rows that cannot be read are listed in errors with their line number, never
// skipped silently. Pure: no store access.

export const REFERENCE_FORMAT_GENERIC_CSV = 'GENERIC_CSV';
export const REFERENCE_SIGNS = Object.freeze(['down-negative', 'down-positive']);

const FORCE_UNITS = Object.freeze({ n: 1, kn: 1000 });
const LENGTH_UNITS = Object.freeze({ mm: 1, m: 1000 });

/**
 * @param {string} text CSV text
 * @param {{ fileName?: string }} [options]
 * @returns {{ format, fileName, verticalAxis, sign, units, cases: string[],
 *   points: object[], rows: object[], errors: object[], warnings: string[],
 *   notes: string[], fatal: boolean }}
 */
export function parseReferenceCsv(text, { fileName = 'reference.csv' } = {}) {
  const result = {
    format: REFERENCE_FORMAT_GENERIC_CSV,
    fileName,
    verticalAxis: null,
    sign: 'down-negative',
    units: {},
    cases: [],
    points: [],
    rows: [],
    errors: [],
    warnings: [],
    notes: [],
    fatal: false,
  };
  const fatal = (reason, line = null) => {
    result.errors.push({ line, text: '', reason });
    result.fatal = true;
    return result;
  };
  const lines = String(text ?? '').replace(/^\uFEFF/u, '').split(/\r?\n/u);
  let signGiven = false;
  let header = null;
  let headerLine = 0;
  const dataLines = [];
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith('#')) {
      const directive = /^#\s*([a-z ]+?)\s*[:=]\s*(.+?)\s*$/iu.exec(line);
      if (!directive) return;
      const key = directive[1].toLowerCase().replace(/\s+/gu, ' ');
      const value = directive[2].trim();
      if (key === 'vertical' || key === 'vertical axis') {
        const axis = value.toUpperCase();
        if (axis === 'Y' || axis === 'Z') result.verticalAxis = axis;
        else result.errors.push({ line: index + 1, text: raw, reason: `Vertical axis "${value}" is not Y or Z.` });
      } else if (key === 'sign') {
        const sign = value.toLowerCase();
        if (REFERENCE_SIGNS.includes(sign)) { result.sign = sign; signGiven = true; } else result.errors.push({ line: index + 1, text: raw, reason: `Sign "${value}" is not down-negative or down-positive.` });
      }
      return;
    }
    if (!header) { header = splitCsvLine(raw); headerLine = index + 1; return; }
    dataLines.push({ line: index + 1, raw });
  });
  if (!header) return fatal('No header row. The first row that is not a # line must name the columns: tag or node, case, FY (N) ...');
  if (!result.verticalAxis) return fatal('Say which axis is vertical: add a line "# vertical: Y" (CAESAR II default) or "# vertical: Z" above the header.');

  const columns = header.map((name) => parseColumn(name));
  const find = (key) => columns.findIndex((column) => column.key === key);
  const tagAt = find('tag');
  const nodeAt = find('node');
  const caseAt = find('case');
  if (tagAt < 0 && nodeAt < 0) return fatal('The header needs a tag column or a node column.', headerLine);
  if (caseAt < 0) return fatal('The header needs a case column (the reference load case name).', headerLine);
  const forceAt = { x: find('fx'), y: find('fy'), z: find('fz') };
  const vertical = result.verticalAxis.toLowerCase();
  if (forceAt[vertical] < 0) return fatal(`The header has no F${result.verticalAxis} column, the vertical force.`, headerLine);
  for (const axis of ['x', 'y', 'z']) {
    const at = forceAt[axis];
    if (at < 0) continue;
    const { unit } = columns[at];
    if (!unit) return fatal(`Column "${header[at]}" has no unit: write F${axis.toUpperCase()} (N) or F${axis.toUpperCase()} (kN).`, headerLine);
    if (!FORCE_UNITS[unit]) return fatal(`Column "${header[at]}": unit "${unit}" is not N or kN.`, headerLine);
    result.units[`F${axis.toUpperCase()}`] = unit === 'kn' ? 'kN' : 'N';
  }
  const coordAt = { x: find('x'), y: find('y'), z: find('z') };
  const hasCoords = coordAt.x >= 0 && coordAt.y >= 0 && coordAt.z >= 0;
  if ((coordAt.x >= 0 || coordAt.y >= 0 || coordAt.z >= 0) && !hasCoords) result.warnings.push('Only some of X, Y, Z are given, so positions are not used.');
  let lengthFactor = 1;
  if (hasCoords) {
    const units = ['x', 'y', 'z'].map((axis) => columns[coordAt[axis]].unit);
    if (units.some((unit) => !unit)) return fatal('X, Y, Z need a unit: write X (mm) or X (m).', headerLine);
    if (units.some((unit) => !LENGTH_UNITS[unit]) || new Set(units).size > 1) return fatal('X, Y, Z must all be in mm or all in m.', headerLine);
    lengthFactor = LENGTH_UNITS[units[0]];
    result.units.length = units[0];
    if (result.verticalAxis === 'Y') result.notes.push('Positions turned from Y-up to the model\'s Z-up axes: x = X, y = -Z, z = Y.');
  }
  if (!signGiven) result.notes.push('No "# sign:" line, so down-negative is used: a support carrying weight shows a negative vertical force (CAESAR II restraint summary).');

  const seen = new Set();
  const points = new Map();
  const cases = [];
  dataLines.forEach(({ line, raw }) => {
    const cells = splitCsvLine(raw);
    const cell = (at) => (at >= 0 ? String(cells[at] ?? '').trim() : '');
    const tag = cell(tagAt);
    const node = cell(nodeAt);
    const caseName = cell(caseAt);
    const refuse = (reason) => result.errors.push({ line, text: raw, reason });
    if (!tag && !node) return refuse('No tag and no node.');
    if (!caseName) return refuse('No load case.');
    const forces = {};
    for (const axis of ['x', 'y', 'z']) {
      const at = forceAt[axis];
      if (at < 0) continue;
      const textValue = cell(at);
      if (textValue === '') { forces[axis] = null; continue; }
      const value = Number(textValue);
      if (!Number.isFinite(value)) return refuse(`F${axis.toUpperCase()} "${textValue}" is not a number.`);
      forces[axis] = value * FORCE_UNITS[columns[at].unit];
    }
    if (!Number.isFinite(forces[vertical])) return refuse(`No vertical force (F${result.verticalAxis}).`);
    const ref = tag || `node:${node}`;
    const key = `${ref}\u0000${caseName}`;
    if (seen.has(key)) return refuse(`${ref}, case ${caseName} is given twice.`);
    let positionMm = null;
    if (hasCoords) {
      const values = ['x', 'y', 'z'].map((axis) => Number(cell(coordAt[axis])));
      if (values.every(Number.isFinite)) {
        const [X, Y, Z] = values.map((value) => value * lengthFactor);
        positionMm = result.verticalAxis === 'Y' ? { x: X, y: Z === 0 ? 0 : -Z, z: Y } : { x: X, y: Y, z: Z };
      } else if (values.some((value, i) => cell(coordAt[['x', 'y', 'z'][i]]) !== '')) {
        return refuse('X, Y, Z are not all numbers.');
      }
    }
    seen.add(key);
    if (!cases.includes(caseName)) cases.push(caseName);
    if (!points.has(ref)) points.set(ref, { ref, tag: tag || null, node: node || null, positionMm });
    else if (!points.get(ref).positionMm && positionMm) points.get(ref).positionMm = positionMm;
    const verticalN = forces[vertical];
    result.rows.push({
      line,
      ref,
      tag: tag || null,
      node: node || null,
      case: caseName,
      // Downward load the pipe puts on the support, positive (LOADCALC's sign).
      verticalDownN: result.sign === 'down-negative' ? (verticalN === 0 ? 0 : -verticalN) : verticalN,
      forcesN: { fx: forces.x ?? null, fy: forces.y ?? null, fz: forces.z ?? null },
    });
  });
  result.cases = cases;
  result.points = [...points.values()];
  if (!result.rows.length && !result.fatal) result.errors.push({ line: null, text: '', reason: 'No rows could be read.' });
  // Sign check: weight cases put the supports in compression overall.
  cases.forEach((caseName) => {
    const sum = result.rows.filter((row) => row.case === caseName).reduce((total, row) => total + row.verticalDownN, 0);
    if (sum < 0) result.warnings.push(`Case ${caseName}: the vertical loads add up to an uplift (${Math.round(sum)} N). Check the "# sign:" line.`);
  });
  return result;
}

/** Column name → { key, unit }: "FY (kN)" → { key: 'fy', unit: 'kn' }. */
function parseColumn(name) {
  const text = String(name ?? '').replace(/^\uFEFF/u, '').trim();
  const match = /^(.*?)\s*[([]\s*([^)\]]*)\s*[)\]]\s*$/u.exec(text);
  const base = (match ? match[1] : text).trim().toLowerCase().replace(/\s+/gu, ' ');
  const unit = match ? match[2].trim().toLowerCase() : null;
  const key = {
    tag: 'tag', 'support tag': 'tag',
    node: 'node', 'node number': 'node',
    case: 'case', 'load case': 'case',
    fx: 'fx', fy: 'fy', fz: 'fz',
    x: 'x', y: 'y', z: 'z',
  }[base] || base;
  return { key, unit: unit || null };
}

/** Split one CSV line; double quotes may wrap a cell ("" is a quote inside). */
export function splitCsvLine(line) {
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
