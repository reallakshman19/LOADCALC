// Builds an expansion table CSV for the Calculation Defaults card from
// Simplified_Analysis's table (src/calc-extended/db/expansion_coefficients.json:
// total expansion in in/100 ft from 70 °F, carbon steel and austenitic
// stainless, -325 to 700 °F; values match ASME B31.3 Table C-1).
// LOADCALC wants the MEAN coefficient from installation (21 °C) to T, in
// mm/mm/°C, on the template's columns:
//   strain(T) = e(T) / 1200          (in per 100 ft -> in/in)
//   alpha(T)  = (strain(T) - strain(21 °C)) / (T - 21)
// with e interpolated linearly in °F. At T = 21 °C the mean is the slope there
// (the 50-100 °F interval). A column outside the source range stays blank.
// The CSV is a PROPOSAL: it changes nothing until the owner uploads it in
// Calculation Defaults and approves it.
// Run: node benchmarks/checks/expansion-table-from-simplified.mjs [path-to-expansion_coefficients.json] [--out file.csv]
import { readFileSync, writeFileSync } from 'node:fs';

const source = process.argv.slice(2).find((arg) => !arg.startsWith('--') && arg.endsWith('.json'))
  || 'D:/Simplified_Analysis/src/calc-extended/db/expansion_coefficients.json';
const outAt = process.argv.indexOf('--out');
const out = outAt > 0 ? process.argv[outAt + 1] : null;

/** Line List material code -> Simplified material name. SA825 has no source data: left blank. */
export const MATERIAL_SOURCE = Object.freeze({ CSS: 'Carbon Steel', SS316L: 'Austenitic Stainless Steel 18 Cr 8 Ni', SA825: null });
export const TEMPERATURES_C = Object.freeze([-29, 0, 21, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400]);
const INSTALL_C = 21;
const toF = (c) => (c * 9) / 5 + 32;

function strainAtF(points, f) {
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i], b = points[i + 1];
    if (f >= a.temp_F && f <= b.temp_F) return (a.expansion_in_per_100ft + ((b.expansion_in_per_100ft - a.expansion_in_per_100ft) * (f - a.temp_F)) / (b.temp_F - a.temp_F)) / 1200;
  }
  return null;
}

export function meanCoefficients(points) {
  const sorted = [...points].sort((a, b) => a.temp_F - b.temp_F);
  const base = strainAtF(sorted, toF(INSTALL_C));
  return TEMPERATURES_C.map((c) => {
    if (c === INSTALL_C) {
      const lo = sorted.find((p) => p.temp_F === 50), hi = sorted.find((p) => p.temp_F === 100);
      return lo && hi ? ((hi.expansion_in_per_100ft - lo.expansion_in_per_100ft) / 1200) / ((hi.temp_F - lo.temp_F) * (5 / 9)) : null;
    }
    const strain = strainAtF(sorted, toF(c));
    return strain === null || base === null ? null : (strain - base) / (c - INSTALL_C);
  });
}

const table = JSON.parse(readFileSync(source, 'utf8'));
const lines = [`Material,${TEMPERATURES_C.join(',')}`];
for (const [code, name] of Object.entries(MATERIAL_SOURCE)) {
  const points = name ? table.find((row) => row.material === name)?.data : null;
  if (name && !points) throw new Error(`${name} is not in ${source}`);
  const values = points ? meanCoefficients(points) : TEMPERATURES_C.map(() => null);
  lines.push([code, ...values.map((v) => (v === null ? '' : v.toExponential(4)))].join(','));
}
const csv = `${lines.join('\n')}\n`;
if (out) writeFileSync(out, csv); else process.stdout.write(csv);
