// Builds a reference CSV for the Accuracy tab from the 1885S Run itself (the
// same Node run as the end-to-end suite), to try the tab without an outside
// program's file. Y up, down-negative, the way CAESAR II reports it.
// Run: node benchmarks/checks/1885s-reference-from-run.mjs [--sample] [--perturb=PS-12244:1.2] [--untag=3]
//   --perturb=<tag>:<factor>  scales one support's loads (to see it flagged)
//   --untag=<n>               writes the first n supports by node and position only
// It is not an accuracy check: LOADCALC compared with itself is 0 % by design.
import {
  REAL_LINE_LIST, SAMPLE_LINE_LIST, caseOf, hasRealLineList, runHeadless1885S, tagOf,
} from '../../tests/e2e/headless-1885s-run.mjs';

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const useSample = process.argv.includes('--sample') || !hasRealLineList();
const [perturbTag, perturbFactor] = (arg('perturb') || ':1').split(':');
const untag = Number(arg('untag') || 0);

const { distribution, supportSiteModel } = await runHeadless1885S({ lineListPath: useSample ? SAMPLE_LINE_LIST : REAL_LINE_LIST });
const sites = [...supportSiteModel.sites].sort((a, b) => tagOf(a).localeCompare(tagOf(b), 'en', { numeric: true }));
// A tag on more than one support (same PS tag on two branches) is written by
// node and position only, as an outside program numbers nodes uniquely.
const tagCount = new Map();
sites.forEach((site) => tagCount.set(tagOf(site), (tagCount.get(tagOf(site)) || 0) + 1));
const lines = ['# vertical: Y', '# sign: down-negative', 'tag,node,case,FX (N),FY (N),FZ (N),X (mm),Y (mm),Z (mm)'];
sites.forEach((site, index) => {
  const tag = tagOf(site);
  const factor = tag === perturbTag ? Number(perturbFactor) : 1;
  const p = site.positionMm;
  ['EMPTY', 'OPE', 'HYD'].forEach((loadCaseId) => {
    const row = caseOf(distribution, loadCaseId).supportResults.find((result) => result.supportSiteId === site.siteId);
    if (!row || !Number.isFinite(row.verticalForceN)) return;
    const fy = -(row.verticalForceN * factor);
    // Model Z-up (x, y, z) → Y-up file: X = x, Y = z, Z = -y.
    lines.push(`${index < untag || tagCount.get(tag) > 1 ? '' : tag},${(index + 1) * 10},${loadCaseId === 'EMPTY' ? 'W' : loadCaseId},0,${fy.toFixed(1)},0,${p.x.toFixed(3)},${p.z.toFixed(3)},${(-p.y).toFixed(3)}`);
  });
});
process.stdout.write(`${lines.join('\n')}\n`);
