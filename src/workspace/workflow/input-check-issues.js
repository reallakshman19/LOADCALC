// Which Input Check rows are problems with the inputs (next-5 step 3). Pure.
//
// The status projection also lists the seal's own state: "the common input
// seal is stale" after any input change, and the seal/export gate before the
// first seal. Those are not input problems: Run seals the input again. The
// step bar, the Input Check heading and its "issues need attention" count all
// use this one rule, so they agree.

const SEAL_SCOPES = new Set(['COMMON_INPUT', 'H_SEAL_EXPORT']);

export const isSealRow = (row) => SEAL_SCOPES.has(row?.scope);

/** The rows that are input problems (to fix before Run). */
export function inputCheckIssueRows(blockers) {
  return (Array.isArray(blockers) ? blockers : []).filter((row) => !isSealRow(row));
}

/** True when the only thing listed about the seal is that it must be made again. */
export function sealNeedsRenewal(blockers) {
  return (Array.isArray(blockers) ? blockers : []).some(isSealRow);
}
