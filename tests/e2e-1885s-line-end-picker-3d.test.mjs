// Line ends set from 3D (next-5-coding-steps, step 1), on the 1885S sample.
// The 3D "Pipe continuity" panel and Check Topology offer the same line ends,
// save through the same path and give the same Project Data value; a save from
// 3D puts the Run out of date; a saved key that no longer matches shows
// "not found" in both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';
import { LoadCalcConsumerController } from '../src/workspace/load-calc-consumer-controller.js';
import { TopologyEditContinuityRuntime, continuityPanelMarkup } from '../src/workspace/viewport-productivity/topology-edit-continuity-runtime.js';
import { evaluateCurrentTopologyCheck } from '../src/workspace/topology-edit/topology-edit-check-runtime.js';
import { lineEndReviewMarkup } from '../src/workspace/routes/line-end-review-view.js';
import { LINE_END_CONDITIONS_PATH, lineEndReviewRows } from '../src/workspace/routes/line-end-conditions.js';
import { LINE_END_DECISION_SOURCE } from '../src/workspace/routes/line-end-save.js';
import { projectDataStore } from '../src/workspace/project-data/project-data-store.js';
import { projectDataEntry, projectDataValue } from '../src/workspace/project-data/project-data-contract.js';
import { engineeringModelStore } from '../src/workspace/engineering-model-store.js';
import { runResultState } from '../src/workspace/engineering-loads/support-load-summary.js';

await runHeadless1885S();
const snapshot = evaluateCurrentTopologyCheck();
const lineEnds = snapshot.continuity.lineEnds;
const pointIds = new Set(snapshot.continuity.points.map((point) => point.pointId));
const before = projectDataEntry(projectDataStore.getProfile(), LINE_END_CONDITIONS_PATH);

const unescape = (text) => text.replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&amp;/gu, '&');
const keysIn = (html, attribute) => [...html.matchAll(new RegExp(`${attribute}="([^"]*)"`, 'gu'))].map((match) => unescape(match[1]));
const saved = () => projectDataEntry(projectDataStore.getProfile(), LINE_END_CONDITIONS_PATH);
const resetLineEnds = () => projectDataStore.update(LINE_END_CONDITIONS_PATH, before.value, before.evidence, before.approved);
const CHOICES = ['FIXED', 'FREE', 'CONTINUES'];

const rows = lineEndReviewRows(lineEnds, {});
const picks = Object.fromEntries(rows.map((row, index) => [row.key, CHOICES[index % CHOICES.length]]));

// Load Calc as the 3D tab wires it: the panel's source is the controller's own.
const loadCalc = (pickedOnPage = {}) => Object.assign(Object.create(LoadCalcConsumerController.prototype), {
  topologyCheck: snapshot,
  lineEndNote: '',
  render() {},
  rootElement: {
    querySelectorAll: (selector) => (selector === '[data-line-end-pick]'
      ? Object.entries(pickedOnPage).map(([key, value]) => ({ dataset: { lineEndPick: key }, value }))
      : []),
  },
});
const panelFor = (controller) => {
  const runtime = new TopologyEditContinuityRuntime({ continuitySource: controller.continuitySourceFor3D() }, { storage: null });
  runtime.element = {
    innerHTML: '',
    querySelectorAll: (selector) => (selector === '[data-continuity-line-end-pick]'
      ? keysIn(runtime.element.innerHTML, 'data-continuity-line-end-pick')
        .map((key) => ({ getAttribute: () => key, value: Object.hasOwn(picks, key) ? picks[key] : '' }))
      : []),
  };
  return runtime;
};

test('1885S: every open line end sits on a continuity point, and both pickers offer the same line ends', () => {
  // 3 model boundaries and 2 open ends, as Check Topology lists them.
  assert.deepEqual(rows.map((row) => row.kind).sort(), ['BOUNDARY', 'BOUNDARY', 'BOUNDARY', 'DEAD_END', 'DEAD_END']);
  rows.forEach((row) => assert.ok(pointIds.has(row.pointId), `line end ${row.key} has its continuity point`));
  const checkTopology = keysIn(lineEndReviewMarkup(lineEnds, {}), 'data-line-end-pick').sort();
  const in3d = rows.flatMap((row) => keysIn(continuityPanelMarkup({ snapshot, selectedId: row.pointId }), 'data-continuity-line-end-pick'));
  assert.deepEqual([...new Set(in3d)].sort(), checkTopology);
  assert.deepEqual(checkTopology, rows.map((row) => row.key).sort());
  const unselected = continuityPanelMarkup({ snapshot });
  assert.doesNotMatch(unselected, /data-continuity-line-end-pick=/u, 'the picker shows only on the selected line end');
  assert.match(unselected, /data-continuity-line-ends>Line ends: 5 the model cannot classify, 0 set by you\./u);
});

test('1885S: a save from 3D puts the Run out of date and gives the same Project Data entry as a save from Check Topology', async () => {
  assert.equal(runResultState(engineeringModelStore.getDistribution()), 'CURRENT');
  assert.deepEqual(before.value, {}, 'nothing entered in the sample');

  // 3D panel: select each line end in turn, then Save (the picks of every shown picker).
  const fromPanel = panelFor(loadCalc());
  fromPanel.selectedId = rows[0].pointId;
  fromPanel.render();
  assert.match(fromPanel.element.innerHTML, /data-continuity-line-end-picker/u);
  // Show every picker at once (each line end selected) so one Save carries all the picks.
  fromPanel.element.innerHTML = rows.map((row) => continuityPanelMarkup({ snapshot, selectedId: row.pointId })).join('');
  await fromPanel.saveLineEnds();
  assert.match(fromPanel.message, /^Saved: .*Seal the input and run again\.$/u);
  const from3d = saved();
  assert.deepEqual(from3d.value, picks);
  assert.equal(from3d.evidence.source, LINE_END_DECISION_SOURCE);
  assert.equal(runResultState(engineeringModelStore.getDistribution()), 'STALE', 'a Project Data save puts the Run out of date');

  // Both pickers now show the saved value.
  assert.match(fromPanel.element.innerHTML, /data-continuity-line-ends>Line ends: 5 the model cannot classify, 5 set by you\./u);
  const firstState = new RegExp(`data-continuity-line-end-state="[^"]*" data-tone="ok">Line end: Fixed \\(anchor or held nozzle\\)<`, 'u');
  assert.match(fromPanel.element.innerHTML, firstState);
  const checkTopologyHtml = lineEndReviewMarkup(lineEnds, from3d.value);
  rows.forEach((row) => {
    const item = checkTopologyHtml.split('<li ').find((chunk) => unescape(chunk).includes(`data-line-end-key="${row.key}"`));
    assert.match(item, new RegExp(`<option value="${picks[row.key]}" selected>`, 'u'), `Check Topology shows ${picks[row.key]} for ${row.key}`);
  });

  // Check Topology, from the same starting point.
  resetLineEnds();
  assert.deepEqual(projectDataValue(projectDataStore.getProfile(), LINE_END_CONDITIONS_PATH), {});
  const page = loadCalc(picks);
  const result = page.saveLineEndConditions();
  assert.equal(result.saved, true);
  const fromCheckTopology = saved();
  assert.deepEqual(fromCheckTopology, from3d, 'same value and same evidence from either picker');
  assert.equal(page.lineEndNote, fromPanel.message);
});

test('1885S: a saved key that no longer matches shows "not found" in both, and can be cleared from 3D', async () => {
  const gone = '/GONE/B1|HEAD|1,2,3';
  projectDataStore.update(LINE_END_CONDITIONS_PATH, { ...saved().value, [gone]: 'FREE' }, saved().evidence, true);
  const conditions = saved().value;
  assert.ok(lineEndReviewMarkup(lineEnds, conditions).includes(`data-line-end-key="${gone}" data-line-end-status="NOT_FOUND"`));
  const panel = panelFor(loadCalc());
  panel.render();
  assert.ok(panel.element.innerHTML.includes(`data-continuity-line-end-missing="${gone}"`));
  assert.match(panel.element.innerHTML, /Saved line end not found in this model \(moved or deleted\)\./u);
  // Both count only the line ends in this model.
  assert.match(lineEndReviewMarkup(lineEnds, conditions), /Line ends: 5 the model cannot classify, 5 set by you; 1 saved not found</u);
  assert.match(panel.element.innerHTML, /Line ends: 5 the model cannot classify, 5 set by you\./u);
  // Not set, then Save: the stale key goes; the others stay as they were.
  picks[gone] = '';
  await panel.saveLineEnds();
  delete picks[gone];
  assert.deepEqual(saved().value, picks);
  assert.doesNotMatch(panel.element.innerHTML, /data-continuity-line-end-missing=/u);
});
