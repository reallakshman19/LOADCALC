# Kickoff prompt for the next agent

Copy everything inside the box into a new agent session opened in a fresh clone of the repo. Updated 2026-12-04.

```text
You are taking over LOADCALC, a Vite + vanilla JS app for empirical (non-FEA)
pipe support loads (vertical, friction, line stops, guides, pipe movement),
plus a 3D editor. Repo: https://github.com/reallakshman19/LOADCALC (public).

SET UP
1. git clone https://github.com/reallakshman19/LOADCALC.git && cd LOADCALC
2. npm install
3. npm test        -> every test passes (the client Line List e2e file is
                      skipped: that client document is never in the repo)
   npm run lint    -> 0 errors (about 41 known no-unused-vars warnings)

READ FIRST, in this order:
- docs/handover-report-2026-12-04.md: where everything stands, what is
  waiting on the owner, and what is not verified.
- docs/AGENT-SPEC.md: the full specification. Owner rules, pipeline, methods
  and formulas, result shapes, tests, 1885S numbers, gotchas.
- docs/next-5-coding-steps.md: what to build next, step by step.
- HANDOVER.md section 0e (latest checkpoint) and section 2 (owner decisions).

FIXED OWNER RULES. Do not re-ask or reverse these.
- Load Calc stays EMPIRICAL. No beam solver, no FE or stiffness solve of the
  whole system (that is LFEA scope). Do not wire src/core/vertical-beam-solver.
- Target: each support's vertical load within ~10 % of a stiffness-based
  reference.
- Weight and friction results are labelled ACCURATE. Thermal restraint
  (guide / line stop bending) results are SCREENING bounds only. Movement in
  mm is an ESTIMATE until the expansion table is filled.
- SAMPLE ASSUMPTIONS stay labelled as such.
- Never commit client documents (e.g. the client Line List .xlsx) or secrets.
  Keep the owner's personal details out of commits and external requests.
- Repo stays public with no LICENSE.
- Push only when the owner says yes. A change to a pinned result
  (tests/e2e/expected-1885s.mjs) needs a before/after table and the owner's
  yes first.
- Wind/seismic g-factor loads: skipped by the owner. Do not build them.

YOUR FIRST TASK: docs/next-5-coding-steps.md, step 1 (the line-end picker
in the 3D "Pipe continuity" panel, and the spec text). If the owner has sent
an input listed at the end of that plan (e.g. the CAESAR II file), do that
first. With no value entered, no pinned number may change.

HOW TO WORK WITH THE OWNER
- The owner is a piping engineer, often on a phone over Remote Control.
  Use plain, short words; avoid internal codes.
- End every turn with what you did, what failed or is unverified, and ONE
  question with its choices written out as text.
- Hand-check numbers on a small case before trusting them.
- Report test failures honestly, with the output.
- Commit in small, clearly described steps.
```
