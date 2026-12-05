// Line List rows proposed from the model source (next-5 step 5). Pure parts:
// the derivation on the 1885S branch names against the sample Line List, no
// invented value, branches that disagree, uploaded rows winning, the panel
// markup and the labels on Results and the schedule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MISSING_FROM_SOURCE,
  MODEL_SOURCE_ORIGIN,
  compareWithLineList,
  deriveLineListFromSource,
  lineListRawRow,
  mergeModelRows,
  modelSourceLineKeys,
} from '../src/workspace/line-list/derive-from-source.js';
import { modelLineListPanelMarkup } from '../src/workspace/line-list/model-line-list-panel.js';
import { sampleAssumptionItems, sampleAssumptionSources } from '../src/workspace/sample-project/sample-assumption-notice.js';

// The 13 branch names of the 1885S model source (public/fixtures/Sjson.json).
const BRANCHES_1885S = [
  '/ASIM-1885-6"-S8811951-91261M7-HC-01/B2', '/ASIM-1885-6"-S8811951-91261M7-HC-01/B7',
  '/ASIM-1885-6"-S8810112-91261M7-HC-01/B6', '/ASIM-1885-6"-S8810111-91261M7-HC-01/B1',
  '/ASIM-1885-6"-S8810111-91261M7-HC-01/B2', '/ASIM-1885-8"-S8810103-91261M7-HC-01/B1',
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `/ASIM-1885-10"-S8810101-91261M7-HC-01/B${n}`),
];

// The sample Line List (public/master-data/sample-1885s-line-list.csv).
function sampleLineList() {
  const [header, ...lines] = fs.readFileSync(new URL('../public/master-data/sample-1885s-line-list.csv', import.meta.url), 'utf8').trim().split(/\r?\n/u);
  const columns = header.split(',');
  return lines.map((line) => Object.fromEntries(line.split(',').map((value, index) => [columns[index], value])));
}

test('1885S: the derived lines are the sample Line List\'s 5 lines, with the same service, piping class and size', () => {
  const { proposals, unparsed } = deriveLineListFromSource({ branchNames: BRANCHES_1885S });
  const sample = sampleLineList();
  assert.equal(unparsed.length, 0);
  assert.deepEqual(proposals.map((p) => p.lineKey), sample.map((row) => `${row.Service}${row['Line number']}`).sort());
  sample.forEach((row) => {
    const proposal = proposals.find((p) => p.lineKey === `${row.Service}${row['Line number']}`);
    ['Line number', 'Service', 'Piping class', 'NPS'].forEach((column) => assert.equal(proposal.values[column], row[column], `${proposal.lineKey} ${column}`));
  });
  assert.equal(proposals.find((p) => p.lineKey === 'S8810101').branches.length, 7);
});

test('No value is invented: each value is in the branch name it cites; what the source lacks stays blank and is listed', () => {
  const { proposals } = deriveLineListFromSource({ branchNames: BRANCHES_1885S });
  proposals.forEach((proposal) => {
    Object.entries(proposal.values).forEach(([column, value]) => {
      const branch = proposal.sources[column].replace(/^branch name /u, '');
      assert.ok(proposal.branches.includes(branch), `${proposal.lineKey} ${column} cites one of its branches`);
      assert.ok(branch.includes(value), `${proposal.lineKey} ${column} = ${value} is in ${branch}`);
    });
    assert.deepEqual(proposal.missing, MISSING_FROM_SOURCE.map((row) => row.column));
    const raw = lineListRawRow(proposal);
    MISSING_FROM_SOURCE.forEach(({ column }) => assert.equal(raw[column], '', `${column} blank`));
  });
});

test('Branches of one line that disagree leave the value blank and list it; names with no line number are listed', () => {
  const { proposals, unparsed } = deriveLineListFromSource({
    branchNames: ['/X-6"-S100-CLASSA-HC-01/B1', '/X-8"-S100-CLASSB-HC-01/B2', '/PIPE-WITHOUT-ID/B1'],
  });
  assert.deepEqual(unparsed, ['/PIPE-WITHOUT-ID/B1']);
  const [line] = proposals;
  assert.equal(line.values['Piping class'], '');
  assert.equal(line.values.NPS, '');
  assert.deepEqual(line.disagreements.map((row) => row.column), ['Piping class', 'NPS']);
  assert.deepEqual(line.missing.slice(0, 2), ['Piping class', 'NPS']);
  assert.equal(line.values['Line number'], '100');
});

const uploaded = (lineKey, pipingClass, convertedBore) => ({ lineKey, pipingClass, convertedBore });
const modelRow = (lineKey) => ({ lineKey, pipingClass: '91261M7', origin: MODEL_SOURCE_ORIGIN });

test('An uploaded Line List row wins: the line is covered, a difference is listed, and the merge keeps the uploaded row', () => {
  const { proposals } = deriveLineListFromSource({ branchNames: BRANCHES_1885S });
  const lineRows = [uploaded('S8810101', 'OTHERCLASS', '10'), uploaded('S8810103', '91261M7', '8'), modelRow('S8810111')];
  const review = compareWithLineList(proposals, lineRows);
  assert.deepEqual(review.covered.map((row) => row.proposal.lineKey), ['S8810101', 'S8810103']);
  assert.deepEqual(review.covered[0].differences, [{ column: 'Piping class', uploaded: 'OTHERCLASS', model: '91261M7' }]);
  assert.deepEqual(review.covered[1].differences, []);
  assert.deepEqual(review.approved.map((p) => p.lineKey), ['S8810111']);
  assert.deepEqual(review.toReview.map((p) => p.lineKey), ['S8810112', 'S8811951']);

  const merged = mergeModelRows(lineRows, [modelRow('S8810101'), modelRow('S8810112')]);
  assert.deepEqual(merged.map((row) => `${row.lineKey}:${row.origin || 'UPLOADED'}`),
    ['S8810101:UPLOADED', 'S8810103:UPLOADED', 'S8810111:MODEL_SOURCE', 'S8810112:MODEL_SOURCE']);
  assert.equal(merged[0].pipingClass, 'OTHERCLASS', 'the uploaded value is kept');
  assert.deepEqual(modelSourceLineKeys(merged), ['S8810111', 'S8810112']);
});

test('The panel marks rows "from the model", offers Approve only for lines with no row, and lists differences', () => {
  const { proposals, unparsed } = deriveLineListFromSource({ branchNames: BRANCHES_1885S });
  const review = { datasetLoaded: true, proposals, unparsed, ...compareWithLineList(proposals, [uploaded('S8810101', 'OTHERCLASS', '10'), modelRow('S8810111')]) };
  const html = modelLineListPanelMarkup(review);
  assert.match(html, /Line List rows from the model/u);
  assert.match(html, /data-model-line-list-to-review="3"/u);
  assert.equal((html.match(/data-action="approve-model-line-list" data-line-key="S/gu) || []).length, 3);
  assert.match(html, /Approve all 3/u);
  assert.match(html, /data-model-line="S8810101" data-model-line-state="covered"/u);
  assert.match(html, /data-model-line="S8810111" data-model-line-state="approved"/u);
  assert.match(html, /Line S8810101: Piping class is OTHERCLASS in the uploaded Line List and 91261M7 in the model\. The uploaded value is used\./u);
  assert.match(html, /does not carry Material \(pipe material density\)/u);
  assert.equal(modelLineListPanelMarkup({ datasetLoaded: false }), '', 'nothing before a model is loaded');
});

test('Results and the schedule name the lines whose row came from the model; nothing changes without such rows', () => {
  const lineRows = [uploaded('S8810101', '91261M7', '10'), modelRow('S8810112'), modelRow('S8810111')];
  const items = sampleAssumptionItems({ lineRows });
  assert.equal(items.length, 1);
  assert.match(items[0], /^Line List rows for 2 line\(s\) are from the model source, not a Line List: .*\(S8810111, S8810112\)/u);
  assert.deepEqual(sampleAssumptionSources({ lineRows }).modelSourceLines, ['S8810111', 'S8810112']);
  assert.deepEqual(sampleAssumptionItems({ lineRows: [uploaded('S8810101', '91261M7', '10')] }), []);
  assert.deepEqual(sampleAssumptionSources({}).modelSourceLines, []);
});
