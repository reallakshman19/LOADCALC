// Guidance in place of error codes (next-5-coding-steps, step 3): the table,
// and the empty app's Input Check page. The 1885S flow is walked in
// tests/guidance-1885s.test.mjs (the app stores are one per process).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_GUIDANCE, GUIDANCE, GUIDANCE_ACTIONS, guidanceForCode, guidanceForRows,
} from '../src/workspace/workflow/guidance-messages.js';
import { codesShownOutsideFolds } from './helpers/guidance-check.mjs';

const CODE_LIKE = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/u;

test('Every code in the table has a plain sentence (no code in it) and a known button', () => {
  const actions = new Set(Object.values(GUIDANCE_ACTIONS));
  Object.entries(GUIDANCE).forEach(([code, entry]) => {
    [1, 43].forEach((n) => {
      const sentence = entry.sentence(n, []);
      assert.ok(sentence.length > 10, code);
      assert.doesNotMatch(sentence, CODE_LIKE, `${code}: ${sentence}`);
      assert.match(sentence, /[.!]$/u, `${code} ends as a sentence`);
    });
    assert.ok(actions.has(entry.action), `${code} has one of the known buttons`);
  });
});

test('The plan\'s example: "43 pipes have no Line List entry" -> [Import Line List]', () => {
  const rows = Array.from({ length: 43 }, (_, i) => ({ code: 'LOAD_CALC_MASTER_LINE_UNRESOLVED', path: `pipe-${i}`, message: 'Line X has no Line List row.' }));
  const [line] = guidanceForRows(rows);
  assert.equal(line.sentence, '43 pipes have no Line List entry.');
  assert.equal(line.action.label, 'Import Line List');
  assert.equal(line.action.tab, 'masters');
  assert.equal(guidanceForCode('LOAD_CALC_MASTER_LINE_UNRESOLVED', [rows[0]]).sentence, '1 pipe has no Line List entry.');
});

test('Masters are named; seal rows share one message; an unknown code still gets a sentence, not the code', () => {
  const masters = guidanceForRows([
    { scope: 'MASTER_DATA', code: 'MASTER_NOT_READY', message: 'lineList is required but not current.' },
    { scope: 'MASTER_DATA', code: 'MASTER_NOT_READY', message: 'pipingClass is required but not current.' },
  ])[0];
  assert.equal(masters.sentence, 'The Line List and Piping Class masters are not loaded (or not mapped).');
  const seal = guidanceForRows([
    { scope: 'COMMON_INPUT', code: 'PROJECT_DATA_CHANGED' },
    { scope: 'COMMON_INPUT', code: 'SOME_FUTURE_SEAL_CODE' },
    { scope: 'H_SEAL_EXPORT', code: 'STALE' },
  ]);
  assert.equal(seal.length, 1);
  assert.equal(seal[0].seal, true);
  assert.equal(seal[0].action.tab, 'verify');
  const unknown = guidanceForRows([{ code: 'NOT_IN_THE_TABLE' }])[0];
  assert.equal(unknown.known, false);
  assert.equal(unknown.sentence, FALLBACK_GUIDANCE.sentence(1));
  assert.doesNotMatch(unknown.sentence, CODE_LIKE);
});

// The empty app: no model loaded. The bundled masters are not served here,
// so they show as not loaded, as on a first load before they arrive.
globalThis.localStorage ??= (() => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), clear: () => map.clear(), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } };
})();
globalThis.fetch = async () => new Response('', { status: 404 });
const quiet = console.warn;
const quietError = console.error;
console.warn = () => {};
console.error = () => {};
const { evaluateCurrentNonFeaInputCheckStatus } = await import('../src/workspace/non-fea-common-input-check-adapter.js');
const { renderEmpiricalPreflightView } = await import('../src/workspace/empirical-preflight-view.js');
await new Promise((resolve) => setTimeout(resolve, 20));
console.warn = quiet;
console.error = quietError;

test('Empty app: every code the Input Check raises has a message, and the page shows no code outside the folds', () => {
  const { status } = evaluateCurrentNonFeaInputCheckStatus();
  const codes = new Set(status.blockers.map((row) => row.code));
  assert.ok(codes.has('ACTIVE_SOURCE_HASH_MISSING') && codes.has('MASTER_NOT_READY'), [...codes].join(', '));
  const lines = guidanceForRows(status.blockers.filter((row) => row.code !== 'BLOCKED'));
  lines.forEach((line) => assert.ok(line.known, `${line.code} has a message`));
  const container = { innerHTML: '', dataset: {} };
  renderEmpiricalPreflightView(container, {});
  assert.deepEqual(codesShownOutsideFolds(container.innerHTML), []);
  assert.match(container.innerHTML, /No model is loaded/u);
  assert.match(container.innerHTML, /data-load-calc-import>Import a model →/u);
});
