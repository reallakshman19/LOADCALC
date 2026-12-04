// Saving the owner's line-end picks (next-5-coding-steps, step 1).
// One save path for both pickers: Check Topology → "Pipe continuity" and the
// 3D "Pipe continuity" panel. The same picks give the same Project Data value
// (topology.lineEndConditions) from either place, saved as the owner's
// decision. Project Data is sealed into the Run, so a save puts the Run out
// of date, as any Project Data change does.
import { projectDataEntry, projectDataValue } from '../project-data/project-data-contract.js';
import { applyLineEndPicks, lineEndReviewRows, LINE_END_CONDITIONS_PATH } from './line-end-conditions.js';

export const LINE_END_DECISION_SOURCE = 'Owner decisions in the line-end review (Check Topology or 3D)';

/** The saved conditions map ({} when none). store: { getProfile() }. */
export function savedLineEndConditions(store) {
  return projectDataValue(store.getProfile(), LINE_END_CONDITIONS_PATH) || {};
}

/**
 * Apply the owner's picks and save them to Project Data.
 * @param {{ getProfile(): object, update(path: string, value: object, evidence: object, approved: boolean): object }} store
 * @param {object} lineEnds continuity line ends (route id → { START, END })
 * @param {object} picks { "<line end key>": 'FIXED' | 'FREE' | 'CONTINUES' | '' }; '' clears it
 * @param {{ today?: string }} [options] today as YYYY-MM-DD (for the evidence locator)
 * @returns {{ saved: boolean, changes: string[], note: string }}
 */
export function saveLineEndPicks(store, lineEnds, picks, { today = new Date().toISOString().slice(0, 10) } = {}) {
  try {
    const profile = store.getProfile();
    const saved = projectDataValue(profile, LINE_END_CONDITIONS_PATH) || {};
    const rows = lineEndReviewRows(lineEnds, saved);
    const result = applyLineEndPicks(saved, rows, picks || {});
    if (!result.changes.length) return { saved: false, changes: [], note: 'No changes.' };
    const prior = projectDataEntry(profile, LINE_END_CONDITIONS_PATH)?.evidence || {};
    store.update(LINE_END_CONDITIONS_PATH, result.conditions, {
      source: prior.source && !/not given yet/u.test(prior.source) ? prior.source : LINE_END_DECISION_SOURCE,
      locator: [prior.locator && !/^Empty:/u.test(prior.locator) ? prior.locator : null, `${today}: ${result.changes.join('; ')}`]
        .filter(Boolean).join(' | '),
    }, true);
    return { saved: true, changes: result.changes, note: `Saved: ${result.changes.join('; ')}. Seal the input and run again.` };
  } catch (error) {
    return { saved: false, changes: [], note: `Not saved: ${error instanceof Error ? error.message : String(error)}` };
  }
}
