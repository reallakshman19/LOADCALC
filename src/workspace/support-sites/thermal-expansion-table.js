import { projectDataEntry } from '../project-data/project-data-contract.js';

// Thermal expansion coefficient by material and temperature, for the thermal
// checks (Project Data thermoMechanicalBasis.thermalExpansionTable).
//
// Table: unit mm/mm/°C, basis MEAN_FROM_INSTALLATION (the mean coefficient
// between installation and T, so growth = coefficient x (T - installation) x L),
// one row per Line List material code, one value per temperature column.
// The coefficient at a line's operating temperature is interpolated linearly
// between the two columns either side. Nothing is guessed: a table that is not
// approved, a material with no row, a temperature outside the columns or a
// blank cell either side gives no value, and the caller keeps
// materialElasticProperties.

export const THERMAL_EXPANSION_TABLE_PATH = 'thermoMechanicalBasis.thermalExpansionTable';
export const THERMAL_EXPANSION_TABLE_SCHEMA = 'thermal-expansion-table/v1';

/** Coefficient for one material at one temperature, with why when there is none. */
export function expansionCoefficientAt(table, material, temperatureC) {
  if (!table || table.schema !== THERMAL_EXPANSION_TABLE_SCHEMA) return { value: null, status: 'NO_TABLE' };
  const temperatures = table.temperaturesC || [];
  const row = table.materials?.[material];
  if (!Array.isArray(row)) return { value: null, status: 'NO_MATERIAL_ROW', material };
  if (!Number.isFinite(temperatureC)) return { value: null, status: 'NO_TEMPERATURE' };
  for (let i = 0; i < temperatures.length; i += 1) {
    const t0 = temperatures[i];
    if (temperatureC === t0) {
      return Number.isFinite(row[i]) ? { value: row[i], status: 'TABLE', bracketC: [t0, t0] } : { value: null, status: 'NOT_FILLED', bracketC: [t0, t0] };
    }
    const t1 = temperatures[i + 1];
    if (Number.isFinite(t1) && temperatureC > t0 && temperatureC < t1) {
      if (!Number.isFinite(row[i]) || !Number.isFinite(row[i + 1])) return { value: null, status: 'NOT_FILLED', bracketC: [t0, t1] };
      const value = row[i] + ((row[i + 1] - row[i]) * (temperatureC - t0)) / (t1 - t0);
      return { value, status: 'TABLE', bracketC: [t0, t1] };
    }
  }
  return { value: null, status: 'OUT_OF_RANGE', rangeC: [temperatures[0], temperatures[temperatures.length - 1]] };
}

/**
 * Coefficient per model line from the approved table, each line's material
 * (Line List) and operating temperature.
 * @param {object} input
 * @param {object} input.profile Project Data profile
 * @param {Record<string, string>} input.materialByLine { lineKey: Line List material code }
 * @param {Record<string, number>} input.temperatureByLine { lineKey: operating temperature °C }
 */
export function lineExpansionCoefficients({ profile, materialByLine = {}, temperatureByLine = {} } = {}) {
  const entry = profile ? projectDataEntry(profile, THERMAL_EXPANSION_TABLE_PATH) : null;
  if (!entry) return { status: 'NOT_SET', byLine: {}, lines: [] };
  if (entry.approved !== true) return { status: 'NOT_APPROVED', byLine: {}, lines: [] };
  const table = entry.value;
  const byLine = {};
  const lines = Object.keys(temperatureByLine).sort().map((lineKey) => {
    const material = materialByLine[lineKey] || null;
    const temperatureC = temperatureByLine[lineKey];
    const result = material ? expansionCoefficientAt(table, material, temperatureC) : { value: null, status: 'NO_LINE_MATERIAL' };
    if (Number.isFinite(result.value)) byLine[lineKey] = result.value;
    return { lineKey, material, temperatureC, ...result };
  });
  return { status: 'READY', unit: table?.unit || null, basis: table?.basis || null, byLine, lines };
}

/** Typical range for carbon and stainless steels, mm/mm/°C (outside it: a warning to check). */
export const EXPANSION_TYPICAL_RANGE = Object.freeze([0.8e-5, 2.0e-5]);

/**
 * Reads a filled expansion table CSV (layout of
 * project-data/thermal-expansion-table-template.csv: Material, then one column
 * per temperature in °C rising left to right; values in mm/mm/°C, mean from
 * installation). Blank cells stay null. Nothing is guessed: a value in another
 * unit is refused with a hint, never rescaled.
 * @returns {{ table: object|null, errors: string[], warnings: string[] }}
 */
export function parseThermalExpansionCsv(text, { installationTemperatureC = 21 } = {}) {
  const errors = [];
  const warnings = [];
  const lines = String(text ?? '').replace(/^\uFEFF/u, '').split(/\r?\n/u).filter((line) => line.trim());
  if (lines.length < 2) return { table: null, errors: ['The file needs a header row (Material, temperatures) and at least one material row.'], warnings };
  const header = lines[0].split(',').map((cell) => cell.trim());
  if (!/^material$/iu.test(header[0])) errors.push(`The first header cell must be "Material" (found "${header[0]}").`);
  const temperaturesC = header.slice(1).map((cell) => (cell === '' ? NaN : Number(cell)));
  if (!temperaturesC.length || temperaturesC.some((t) => !Number.isFinite(t))) errors.push(`Header temperatures must be numbers in °C: ${header.slice(1).join(', ')}.`);
  for (let i = 1; i < temperaturesC.length; i += 1) {
    if (!(temperaturesC[i] > temperaturesC[i - 1])) { errors.push('Temperature columns must rise left to right.'); break; }
  }
  const materials = {};
  lines.slice(1).forEach((line, index) => {
    const rowNo = index + 2;
    const cells = line.split(',').map((cell) => cell.trim());
    const material = cells[0];
    if (!material) { errors.push(`Row ${rowNo} has no material code.`); return; }
    if (Object.hasOwn(materials, material)) { errors.push(`Row ${rowNo}: material ${material} is listed twice.`); return; }
    if (cells.length - 1 > temperaturesC.length) errors.push(`Row ${rowNo} (${material}) has more values than temperature columns.`);
    materials[material] = temperaturesC.map((t, i) => {
      const cell = cells[i + 1] ?? '';
      if (cell === '') return null;
      const value = Number(cell);
      if (!Number.isFinite(value) || value <= 0) {
        errors.push(`Row ${rowNo} (${material}), ${t} °C: "${cell}" is not a positive number.`);
        return null;
      }
      if (value > 1e-4) {
        const hint = value >= 1 && value <= 30 ? ' It looks like ×10⁻⁶ /°C: enter it as e.g. 1.17e-5.'
          : value >= 1e-3 && value <= 3e-2 ? ' It looks like mm/m/°C: divide by 1000.' : '';
        errors.push(`Row ${rowNo} (${material}), ${t} °C: ${cell} is not in mm/mm/°C (expected about 1e-5).${hint}`);
        return null;
      }
      if (value < EXPANSION_TYPICAL_RANGE[0] || value > EXPANSION_TYPICAL_RANGE[1]) {
        warnings.push(`${material} at ${t} °C: ${value} is outside ${EXPANSION_TYPICAL_RANGE[0]}–${EXPANSION_TYPICAL_RANGE[1]} (usual for carbon and stainless steels); check it.`);
      }
      return value;
    });
  });
  const filled = Object.values(materials).flat().filter((value) => Number.isFinite(value)).length;
  if (!errors.length && !filled) errors.push('Every value is blank: fill the table first.');
  if (errors.length) return { table: null, errors, warnings };
  return {
    table: {
      schema: THERMAL_EXPANSION_TABLE_SCHEMA,
      unit: 'mm/mm/°C',
      basis: 'MEAN_FROM_INSTALLATION',
      basisNote: `Mean coefficient between the installation temperature (${installationTemperatureC} °C) and T, so growth = coefficient x (T - ${installationTemperatureC}) x length`,
      temperaturesC,
      materials,
    },
    errors,
    warnings,
  };
}
