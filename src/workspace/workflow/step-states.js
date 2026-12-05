// One source for the Load Calc step states (next-5 step 3). Pure.
//
// From the workflow readiness the Load Calc controller already projects from
// the stores, it returns each of the 9 Load Calc steps with:
//   state     'done' | 'next' | 'blocked' | 'waiting'
//   count     the step's own open items (0 when none or not known yet)
//   status    the short text on the step bar
//   sentence  one plain sentence: what is left, or that the step is done
// The step bar and each step page's heading read only this.
//
// Exactly one step is 'next' while any step is not done: the first one not
// done. A later step that is not done is 'blocked' when it has open items of
// its own, else 'waiting' (it waits for an earlier step).

export const LOAD_CALC_STEPS = Object.freeze([
  Object.freeze({ id: 'import', label: 'Import', tab: null }),
  Object.freeze({ id: 'topology', label: 'Check Topology', tab: 'topology' }),
  Object.freeze({ id: 'defaults', label: 'Calculation Defaults', tab: 'project-data' }),
  Object.freeze({ id: 'masters', label: 'Master Data', tab: 'masters' }),
  Object.freeze({ id: 'enrichment', label: 'Enrichment & Overrides', tab: 'enrichment' }),
  Object.freeze({ id: 'preflight', label: 'Input Check', tab: 'preflight' }),
  Object.freeze({ id: 'run', label: 'Run', tab: 'verify' }),
  Object.freeze({ id: 'results', label: 'Results', tab: 'loads' }),
  Object.freeze({ id: 'accuracy', label: 'Accuracy', tab: 'accuracy' }),
]);

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

/**
 * @param {object} input
 * @param {object} input.readiness the controller's workflow readiness
 * @param {'NONE'|'CURRENT'|'STALE'} [input.runState] the Run's state
 * @param {boolean} [input.accuracyReferenceLoaded]
 */
export function buildStepStates({ readiness = {}, runState = 'NONE', accuracyReferenceLoaded = false } = {}) {
  const r = readiness;
  const loaded = r.datasetReady === true;
  const own = {};

  own.import = loaded
    ? { done: true, count: 0, sentence: 'A model is loaded.' }
    : { done: false, count: 0, short: 'Import a model', sentence: 'Import a model (SJSON/JSON), or load the 1885S sample from the Dataset Tree.' };

  const blockers = r.topologyBlockerCount ?? 0;
  const continuityOpen = r.topologyContinuityOpenCount ?? 0;
  const skipped = r.topologySkippedCount ?? 0;
  if (r.topologyCheckState === 'PENDING') {
    own.topology = { done: false, count: 0, short: 'Checking…', sentence: 'Checking the topology…' };
  } else if (r.topologyCheckReady === true) {
    own.topology = {
      done: true,
      count: 0,
      doneText: skipped > 0 ? `${skipped} skipped` : 'Done',
      sentence: skipped > 0
        ? `Topology is ready; ${plural(skipped, 'problem')} skipped with a reason.`
        : 'Topology is ready.',
    };
  } else if (blockers > 0 && continuityOpen === blockers) {
    own.topology = {
      done: false,
      count: blockers,
      short: `${blockers} to fix or skip`,
      sentence: `${plural(blockers, 'pipe continuity problem')} to fix or skip in Check Topology.`,
    };
  } else if (blockers > 0) {
    own.topology = {
      done: false,
      count: blockers,
      short: `${blockers} to fix`,
      sentence: `${plural(blockers, 'topology problem')} to fix in Check Topology`
        + (continuityOpen ? ` (${continuityOpen} of them pipe continuity problems, which can be skipped).` : '.'),
    };
  } else {
    own.topology = { done: false, count: 0, short: 'Not ready', sentence: 'The supports and routes are not ready yet. Open Check Topology.' };
  }

  const pdCount = r.validationEvaluated ? (r.projectDataBlockerCodes ?? []).length : (r.projectDataActionCount ?? 0);
  own.defaults = pdCount === 0
    ? { done: true, count: 0, sentence: 'Calculation Defaults are complete.' }
    : {
      done: false,
      count: pdCount,
      short: plural(pdCount, 'issue'),
      // Name the entries when the controller knows them.
      sentence: `${plural(pdCount, 'Calculation Defaults issue')} to fix (Project Data)`
        + ((r.projectDataProblemTexts ?? []).length ? `: ${r.projectDataProblemTexts.join(' ')}` : '.'),
    };

  const masterCount = r.masterDataActionCount ?? 0;
  own.masters = r.masterDataReady === true
    ? { done: true, count: 0, sentence: 'The required masters are loaded.' }
    : { done: false, count: masterCount, short: masterCount ? plural(masterCount, 'missing', 'missing') : 'Load masters', sentence: masterCount ? `${plural(masterCount, 'required master')} not loaded or not mapped.` : 'Load and map the required masters.' };

  const unresolved = r.enrichmentUnresolvedCount ?? null;
  const recheck = r.enrichmentRebindCount ?? 0;
  if (recheck > 0) {
    // The model changed (e.g. a 3D Edit commit) after these values were accepted.
    own.enrichment = {
      done: false,
      count: recheck,
      short: 'Re-check values',
      sentence: `The model changed after ${plural(recheck, 'value was', 'values were')} accepted. Open Enrichment & Overrides and press "Re-check accepted values" before the Run.`,
    };
  } else if (r.masterDataReady !== true) {
    own.enrichment = { done: false, count: 0, short: null, sentence: 'Waits for the masters.' };
  } else if (unresolved === null) {
    own.enrichment = { done: true, count: 0, sentence: 'Every component has its values, or none is known to be missing yet.' };
  } else {
    own.enrichment = { done: false, count: unresolved, short: `${unresolved} unresolved`, sentence: `${plural(unresolved, 'component')} still need a value (weight or section). Review them in Enrichment & Overrides.` };
  }

  const validationCount = r.validationBlockerCount ?? 0;
  // The saved report can say READY while the live check (what the Input Check
  // page lists) has found issues since, e.g. after a Line List change: the
  // live count wins.
  if (r.validationReady === true && validationCount === 0) {
    own.preflight = { done: true, count: 0, sentence: 'Input Check is READY.' };
  } else if (!r.validationEvaluated) {
    own.preflight = { done: false, count: 0, short: 'Not checked', sentence: 'Not checked yet. Open Input Check, or press Run: it checks the inputs first.' };
  } else {
    own.preflight = { done: false, count: validationCount, short: validationCount ? plural(validationCount, 'issue') : 'Not READY', sentence: validationCount ? `${plural(validationCount, 'issue')} listed in Input Check.` : 'Input Check is not READY.' };
  }

  own.run = runState === 'CURRENT'
    ? { done: true, count: 0, sentence: 'The Run is current.' }
    : runState === 'STALE'
      ? { done: false, count: 0, short: 'Out of date', keepShort: true, sentence: 'The Run is out of date: an input changed after it. Run again.' }
      : { done: false, count: 0, short: 'Not run', sentence: 'Not run yet. Press Run.' };

  own.results = runState === 'CURRENT'
    ? { done: true, count: 0, sentence: 'Results are current; the schedule can be exported.' }
    : { done: false, count: 0, short: runState === 'STALE' ? 'Out of date' : null, keepShort: runState === 'STALE', sentence: runState === 'STALE' ? 'Results are out of date: run again before using or exporting them.' : 'Results appear after the Run.' };

  own.accuracy = accuracyReferenceLoaded && runState === 'CURRENT'
    ? { done: true, count: 0, sentence: 'A reference result is loaded for comparison.' }
    : { done: false, count: 0, short: 'Optional', keepShort: true, sentence: 'Optional: load a stiffness-based reference result (for example CAESAR II) to compare each support load.' };

  // Before a model is loaded, every later step waits for Import.
  if (!loaded) {
    LOAD_CALC_STEPS.slice(1).forEach((step) => {
      own[step.id] = { done: false, count: 0, short: null, sentence: 'Waits for a model.' };
    });
  }

  let next = null;
  const steps = LOAD_CALC_STEPS.map((step, index) => {
    const value = own[step.id];
    let state;
    if (value.done) state = 'done';
    else if (!next) { state = 'next'; next = step; }
    else state = value.count > 0 ? 'blocked' : 'waiting';
    const status = state === 'done'
      ? (value.doneText || 'Done')
      : state === 'waiting' && !value.keepShort
        ? `After ${next.label}`
        : (value.short || 'Next');
    // A waiting step says what it waits for.
    let sentence = value.sentence;
    if (state === 'waiting' && step.id !== 'accuracy') {
      sentence = value.keepShort
        ? `${value.sentence} First: ${next.label}.`
        : `Waits for ${next.label}: ${own[next.id].sentence}`;
    }
    return Object.freeze({
      id: step.id,
      number: index + 1,
      label: step.label,
      tab: step.tab,
      state,
      count: value.count,
      status,
      sentence,
    });
  });
  return Object.freeze({ steps: Object.freeze(steps), nextStepId: next?.id ?? null });
}

/** The step for a Load Calc tab, or null when the tab is not a numbered step. */
export function stepForTab(stepStates, tab) {
  return stepStates.steps.find((step) => step.tab === tab) || null;
}

/** One heading line for a step page: "Step 2 · Check Topology: 2 pipe continuity problems to fix or skip." */
export function stepHeadingMarkup(step) {
  if (!step) return '';
  const escape = (value) => String(value ?? '').replace(/[&<>"]/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `<p class="load-calc-step-heading" data-step-heading="${escape(step.id)}" data-step-state="${escape(step.state)}" data-step-count="${step.count}">`
    + `<strong>Step ${step.number} · ${escape(step.label)}:</strong> <span>${escape(step.sentence)}</span></p>`;
}
