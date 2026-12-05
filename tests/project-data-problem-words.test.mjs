// Calculation Defaults names the entry that needs attention, instead of "1 issue".
import test from 'node:test';
import assert from 'node:assert/strict';
import { projectDataProblemText, projectDataProblemTexts } from '../src/workspace/project-data/project-data-problem-words.js';
import { buildStepStates } from '../src/workspace/workflow/step-states.js';

const stale = (path, sourceKey) => ({ path, code: 'STALE_SOURCE_HASH', message: `Evidence hash does not match active ${sourceKey} source.` });

test('Each audit row names its entry and, for a changed source, which source', () => {
  assert.equal(projectDataProblemText(stale('loadCalculation.operatingFluidDensitiesKgPerM3', 'lineList')),
    'The entry "Operating fluid densities" cites the Line List, which has changed since it was saved: check the value against the Line List loaded now and save it again.');
  assert.match(projectDataProblemText(stale('sourcesAndUnits.datasetSource', 'dataset')), /^The entry "SJSON source" cites the model, which has changed/u);
  assert.equal(projectDataProblemText({ path: 'topology.portMatchToleranceMm', code: 'MISSING_VALUE' }), 'The entry "Port-match tolerance" is empty.');
  assert.equal(projectDataProblemText({ path: 'topology.portMatchToleranceMm', code: 'NOT_APPROVED' }), 'The entry "Port-match tolerance" is not approved yet.');
  assert.equal(projectDataProblemText({ path: 'x.unknown', code: 'ODD', message: 'Something odd.' }), 'The entry "x.unknown": Something odd.');
});

test('One sentence per entry and problem, in path order; schema and workflow rows are left to the details', () => {
  const texts = projectDataProblemTexts([
    stale('loadCalculation.operatingFluidDensitiesKgPerM3', 'lineList'),
    { path: 'topology.portMatchToleranceMm', code: 'MISSING_VALUE' },
    stale('loadCalculation.operatingFluidDensitiesKgPerM3', 'lineList'),
    { path: 'schema', code: 'INVALID_SCHEMA' },
  ]);
  assert.equal(texts.length, 2);
  assert.match(texts[0], /Operating fluid densities/u);
  assert.match(texts[1], /Port-match tolerance/u);
});

test('The step bar names the entries when it has them, and keeps the short sentence when not', () => {
  const readiness = {
    datasetReady: true, topologyCheckReady: true, validationEvaluated: true, projectDataBlockerCodes: ['STALE_SOURCE_HASH'],
  };
  const named = buildStepStates({ readiness: { ...readiness, projectDataProblemTexts: ['The entry "Operating fluid densities" cites the Line List, which has changed since it was saved: check the value against the Line List loaded now and save it again.'] } });
  const defaults = named.steps.find((step) => step.id === 'defaults');
  assert.equal(defaults.status, '1 issue');
  assert.match(defaults.sentence, /^1 Calculation Defaults issue to fix \(Project Data\): The entry "Operating fluid densities" cites the Line List/u);
  const plain = buildStepStates({ readiness }).steps.find((step) => step.id === 'defaults');
  assert.equal(plain.sentence, '1 Calculation Defaults issue to fix (Project Data).');
});
