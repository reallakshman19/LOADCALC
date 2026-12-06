import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyProjectDataProfile, replaceProjectDataValue } from '../src/workspace/project-data/project-data-contract.js';
import {
  lineExpansionCoefficients,
  parseThermalExpansionCsv,
  THERMAL_EXPANSION_TABLE_PATH,
} from '../src/workspace/support-sites/thermal-expansion-table.js';
import { templateCsv, thermalExpansionCardMarkup } from '../src/workspace/project-data/thermal-expansion-table-view.js';

const csv = 'Material,21,100,200,300,400\nCSS,1.15e-5,1.17e-5,1.22e-5,1.27e-5,1.32e-5\nSS316L,1.6e-5,1.62e-5,,1.72e-5,1.75e-5\n';

test('a filled CSV gives the Project Data table; blank cells stay null', () => {
  const { table, errors, warnings } = parseThermalExpansionCsv(`\uFEFF${csv}`); // Excel writes a byte-order mark
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(table.schema, 'thermal-expansion-table/v1');
  assert.equal(table.unit, 'mm/mm/°C');
  assert.deepEqual(table.temperaturesC, [21, 100, 200, 300, 400]);
  assert.equal(table.materials.SS316L[2], null);
  assert.equal(table.materials.CSS[4], 1.32e-5);
});

test('a value in another unit is refused with a hint, never rescaled', () => {
  const micro = parseThermalExpansionCsv('Material,21,100\nCSS,11.5,11.7\n');
  assert.equal(micro.table, null);
  assert.match(micro.errors[0], /×10⁻⁶/u);
  const perMetre = parseThermalExpansionCsv('Material,21,100\nCSS,0.0115,0.0117\n');
  assert.match(perMetre.errors[0], /mm\/m\/°C/u);
  assert.match(parseThermalExpansionCsv('Material,100,21\nCSS,1e-5,1e-5\n').errors[0], /rise/u);
  assert.match(parseThermalExpansionCsv('Material,21\nCSS,\n').errors[0], /blank/u);
  assert.match(parseThermalExpansionCsv('Material,21\nCSS,1e-5\nCSS,1e-5\n').errors[0], /twice/u);
});

test('a value outside the usual steel range is a warning to check, not refused', () => {
  const { table, warnings } = parseThermalExpansionCsv('Material,21,100\nSA825,1.4e-5,2.3e-5\n');
  assert.ok(table);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /SA825 at 100 °C/u);
});

test('approved, the table gives alpha per line by material and operating temperature', () => {
  const { table } = parseThermalExpansionCsv(csv);
  const profile = replaceProjectDataValue(createEmptyProjectDataProfile(), THERMAL_EXPANSION_TABLE_PATH, table, { source: 'test' }, true);
  const result = lineExpansionCoefficients({ profile, materialByLine: { L1: 'CSS', L2: 'SS316L' }, temperatureByLine: { L1: 309, L2: 250 } });
  assert.equal(result.status, 'READY');
  assert.ok(Math.abs(result.byLine.L1 - (1.27e-5 + 0.05e-5 * 9 / 100)) < 1e-12);
  assert.equal(result.byLine.L2, undefined, 'a blank cell either side gives no value');
});

test('the card shows the preview, refusals and the template', () => {
  const upload = { fileName: 'alpha.csv', ...parseThermalExpansionCsv(csv) };
  assert.match(thermalExpansionCardMarkup(null, upload), /data-thermal-expansion-approve/u);
  const refused = { fileName: 'bad.csv', ...parseThermalExpansionCsv('Material,21\nCSS,12\n') };
  const markup = thermalExpansionCardMarkup({ value: null, approved: false }, refused);
  assert.match(markup, /refused/u);
  assert.doesNotMatch(markup, /data-thermal-expansion-approve/u);
  assert.equal(templateCsv({ temperaturesC: [21, 100], materials: { CSS: [null, null] } }), 'Material,21,100\nCSS,,\n');
});

test('the proposal from Simplified (B31.3 Table C-1 values) reads cleanly; hand checks at 149 and 309 °C', async () => {
  const { readFileSync } = await import('node:fs');
  const { expansionCoefficientAt } = await import('../src/workspace/support-sites/thermal-expansion-table.js');
  const { table, errors, warnings } = parseThermalExpansionCsv(readFileSync('project-data/thermal-expansion-table-proposal-from-simplified.csv', 'utf8'));
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  // Carbon steel, 70 -> 300 °F: 1.82 in/100 ft over 128.9 °C -> 1.187e-5; 70 °F -> 309 °C: 4.484 in/100 ft -> 1.298e-5.
  assert.ok(Math.abs(expansionCoefficientAt(table, 'CSS', 149).value - 1.187e-5) < 0.002e-5);
  assert.ok(Math.abs(expansionCoefficientAt(table, 'CSS', 309).value - 1.2975e-5) < 0.002e-5);
  // SA825 from the producer datasheet (Special Metals SMC-030 Table 3, mean from 27 °C), rebased to 21 °C:
  // 300 °C: (15.3e-6 x 273 + 14.1e-6 x 6) / 279 = 1.5274e-5; 400 °C: (15.6e-6 x 373 + 14.1e-6 x 6) / 379 = 1.5576e-5.
  assert.ok(Math.abs(expansionCoefficientAt(table, 'SA825', 300).value - 1.5274e-5) < 0.0005e-5);
  assert.ok(Math.abs(expansionCoefficientAt(table, 'SA825', 400).value - 1.5576e-5) < 0.0005e-5);
  assert.equal(expansionCoefficientAt(table, 'SA825', 0).status, 'NOT_FILLED', 'no datasheet point below 27 °C: left blank');
  assert.equal(expansionCoefficientAt(table, 'CSS', 400).status, 'NOT_FILLED', 'the source stops at 700 °F (371 °C)');
});
