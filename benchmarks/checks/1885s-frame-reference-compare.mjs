// Port step 4: the 1885S sample Run against the frame (stiffness) reference
// Simplified_Analysis computed (benchmarks/references/1885s-sample-frame-reference.csv),
// through the Accuracy step's own parser, mapping and comparison (10 %, 500 N
// small-load floor). LOADCALC computes no reference: it only reads the file.
// How the reference was made:
//   1. node benchmarks/checks/1885s-frame-model-export.mjs <model.json>   (LOADCALC)
//   2. node scripts/frame-reference-from-model.mjs <model.json> <ref.csv>   (Simplified_Analysis)
// Run: node benchmarks/checks/1885s-frame-reference-compare.mjs [--md out.md]
//      [--model benchmarks/models/bm-01 --reference benchmarks/references/bm-01-frame-reference.csv]
import { readFileSync, writeFileSync } from 'node:fs';
import { modelFolderRunOptions, runHeadless1885S } from '../../tests/e2e/headless-1885s-run.mjs';
import { parseReferenceCsv } from '../../src/workspace/accuracy/reference-import.js';
import { applyReferenceMappingPicks, loadCaseMappingRows, referenceMappingRows } from '../../src/workspace/accuracy/reference-mapping.js';
import { compareWithReference } from '../../src/workspace/accuracy/accuracy-comparison.js';

export const FRAME_REFERENCE_CSV = 'benchmarks/references/1885s-sample-frame-reference.csv';

/**
 * @param {object} [options]
 * @param {string} [options.modelFolder] another model folder instead of the 1885S sample
 * @param {string} [options.referenceCsv] its frame reference file
 */
export async function compare1885sWithFrameReference({ modelFolder = null, referenceCsv = FRAME_REFERENCE_CSV } = {}) {
  const result = await runHeadless1885S(modelFolder ? modelFolderRunOptions(modelFolder) : {});
  const reference = parseReferenceCsv(readFileSync(referenceCsv, 'utf8'), { fileName: referenceCsv.split('/').pop() });
  const sites = result.supportSiteModel.sites;
  // Rows with no tag (a tag on several supports) match by node position within
  // 1 mm; those proposals are approved here, as the owner would in the step.
  const proposed = referenceMappingRows({ reference, sites, savedMapping: {}, toleranceMm: 1 });
  const picks = Object.fromEntries(proposed.filter((row) => row.status === 'PROPOSED').map((row) => [row.ref, row.siteId]));
  const savedMapping = applyReferenceMappingPicks({}, proposed, picks, sites).mapping;
  const mappingRows = referenceMappingRows({ reference, sites, savedMapping, toleranceMm: 1 });
  const caseRows = loadCaseMappingRows(reference.cases, { EMPTY: 'EMPTY', OPE: 'OPE', HYD: 'HYD' });
  const comparison = compareWithReference({ distribution: result.distribution, sites, reference, mappingRows, caseRows, tolerancePct: 10, smallLoadFloorN: 500 });
  return { reference, mappingRows, comparison, restraintTable: result.restraintTable, result };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/gu, '/').replace(/^\//u, '')}` || process.argv[1]?.endsWith('1885s-frame-reference-compare.mjs')) {
  const flag = (name) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : null; };
  const modelFolder = flag('--model');
  const subject = modelFolder ? `${modelFolder} model` : '1885S sample';
  const { reference, mappingRows, comparison, restraintTable } = await compare1885sWithFrameReference(modelFolder ? { modelFolder, referenceCsv: flag('--reference') } : {});
  const mdAt = process.argv.indexOf('--md');
  const kN = (n) => (Number.isFinite(n) ? (n / 1000).toFixed(2) : '—');
  const codeBySite = new Map(restraintTable.rows.map((row) => [row.siteId, row.code]));
  const out = [];
  const say = (line = '') => out.push(line);
  say(`# ${modelFolder ? modelFolder.split('/').pop().toUpperCase() : '1885S sample'} against a frame (stiffness) reference`);
  say();
  say(`Reference: Simplified_Analysis 3D Calc frame method on the ${subject} geometry, with the Run's own masses per case; rests lift off; line ends free, as in the Run. Compared with the Accuracy step: 10 %, or 50 N below 500 N.`);
  say();
  say(`Reference file: ${reference.rows.length} rows, ${reference.errors.length} errors. Mapping: ${Object.entries(mappingRows.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {})).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
  say();
  say(`LOADCALC method class: ${comparison.label} (counted toward the accuracy target; this is the method class, not a pass).`);
  say();
  for (const c of comparison.cases) {
    say(`## ${c.headline}`);
    say();
    if (!c.summary) { say(c.reason || ''); say(); continue; }
    say(`Weight: LOADCALC vs reference ${c.summary.weightDiffPct?.toFixed(2)} %.`);
    say();
    say('| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |');
    say('|---|---|---|---|---|---|---|');
    c.rows.forEach((row) => say(`| ${row.tag} | ${codeBySite.get(row.siteId) || ''} | ${kN(row.loadcalcN)} | ${kN(row.referenceN)} | ${row.basis === 'PERCENT' ? `${row.diffPct.toFixed(1)} %` : `${kN(row.diffN)} kN`} | ${row.basis || ''} | ${row.status} |`));
    say();
  }
  const text = `${out.join('\n')}\n`;
  if (mdAt > 0) writeFileSync(process.argv[mdAt + 1], text);
  process.stdout.write(text);
  process.exit(0);
}
