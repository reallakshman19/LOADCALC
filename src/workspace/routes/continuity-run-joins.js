// Whether the Run joins pipe at confirmed joints and carries each branch-off
// onto its header at the tee or olet (continuity, Part B).
//
// OFF until the owner approves the new 1885S numbers from the before/after
// table (benchmarks/continuity-before-after.mjs); then switched ON here. The
// setter exists so that table can run the sample both ways.
let enabled = false;

export function continuityRunJoinsEnabled() {
  return enabled;
}

export function setContinuityRunJoins(value) {
  enabled = value === true;
  return enabled;
}
