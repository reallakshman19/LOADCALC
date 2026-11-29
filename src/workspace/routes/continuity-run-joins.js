// Whether the Run joins pipe at confirmed joints and carries each branch-off
// onto its header at the tee or olet (continuity, Part B).
//
// ON: the owner approved the new 1885S numbers on 2026-11-29
// (docs/continuity-before-after-1885s.md). The setter exists so
// benchmarks/continuity-before-after.mjs can still run the sample both ways.
let enabled = true;

export function continuityRunJoinsEnabled() {
  return enabled;
}

export function setContinuityRunJoins(value) {
  enabled = value === true;
  return enabled;
}

// Whether friction, line stops, guides and thermal push follow the joined
// pipe too (a line stop's side runs on across a joint) and use the
// continuity check's line ends (a free end gives no push). ON: the owner
// approved the new numbers on 2026-11-29
// (docs/continuity-horizontal-before-after-1885s.md).
let horizontalEnabled = true;

export function continuityHorizontalJoinsEnabled() {
  return horizontalEnabled;
}

export function setContinuityHorizontalJoins(value) {
  horizontalEnabled = value === true;
  return horizontalEnabled;
}
