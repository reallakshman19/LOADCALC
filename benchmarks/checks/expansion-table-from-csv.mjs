// Converts a filled thermal expansion table CSV (layout of
// project-data/thermal-expansion-table-template.csv) into the Project Data
// value for thermoMechanicalBasis.thermalExpansionTable, with the same checks
// as the app (Calculation Defaults, "Thermal expansion table"). Prints JSON;
// nothing is written.
// Run: node benchmarks/checks/expansion-table-from-csv.mjs <filled.csv>
import { readFileSync } from 'node:fs';
import { parseThermalExpansionCsv } from '../../src/workspace/support-sites/thermal-expansion-table.js';

const path = process.argv[2];
if (!path) {
  console.error('Usage: node benchmarks/checks/expansion-table-from-csv.mjs <filled.csv>');
  process.exit(1);
}
const { table, errors, warnings } = parseThermalExpansionCsv(readFileSync(path, 'utf8'));
warnings.forEach((line) => console.error(`warning: ${line}`));
if (errors.length) {
  errors.forEach((line) => console.error(`error: ${line}`));
  process.exit(1);
}
console.log(JSON.stringify(table, null, 2));
