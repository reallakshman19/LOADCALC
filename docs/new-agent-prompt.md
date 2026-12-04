# Kickoff prompt for the next agent

Copy everything inside the box into a new agent session opened in a fresh clone of the repo. Updated 2026-12-04, after phases 1–3 were merged (PRs #2, #3, #4).

```text
You are taking over LOADCALC, a Vite + vanilla JS app for empirical (non-FEA)
pipe support loads, plus a 3D editor. Repo:
https://github.com/reallakshman19/LOADCALC (public).
It computes vertical loads, friction, line stops, guides and pipe movement.

WHERE IT STANDS (2026-12-04)
- The 1885S benchmark runs end to end in the browser:
  - "Sample 1885S" loads the project in one click;
  - Run, then Results;
  - an Accuracy check against a stiffness reference (Load Calc step 9);
  - a support load schedule, exported as CSV, XLSX or a printable page
    (loads in kN).
- main: 348/348 tests pass, lint 0 errors, build OK, CI passes on every PR.
- Waiting on the owner:
  - the CAESAR II result for 1885S;
  - the small-load floor (500 N placeholder);
  - the friction load case (OPE until answered);
  - extra schedule columns (none until answered);
  - what holds each of the 5 open line ends (3 model boundaries, 2 open
    ends; 4 line stops run to one of them);
  - the expansion table;
  - guide capacities;
  - which supports have PTFE plates.

SET UP
1. git clone https://github.com/reallakshman19/LOADCALC.git && cd LOADCALC
2. npm install
3. npm test        -> every test passes. The client Line List e2e file is
                      skipped: that client document is never in the repo.
   npm run lint    -> 0 errors (about 41 known no-unused-vars warnings)
   npm run build   -> OK
4. npm run dev     -> http://localhost:5173, then press "Sample 1885S" and Run.

READ FIRST, in this order:
1. docs/handover-report-2026-12-04.md:
   - where everything stands;
   - what each phase built and its proof;
   - what is waiting on the owner;
   - what is not verified.
2. docs/AGENT-SPEC.md: the full specification.
   - Owner rules, pipeline, methods and formulas, result shapes.
   - Tests, 1885S numbers, gotchas.
3. docs/next-5-coding-steps.md: what to build next, step by step.
4. HANDOVER.md:
   - section 0e, the latest checkpoint;
   - section 2, the owner decisions.

FIXED OWNER RULES. Do not re-ask or reverse these.
- Load Calc stays EMPIRICAL.
  - No beam solver, and no FE or stiffness solve of the whole system: that is
    LFEA scope.
  - Do not wire src/core/vertical-beam-solver into the Run.
  - Option B, the three-moment hand calc with lift-off, is approved as
    empirical.
- Target: each support's vertical load within about 10 % of a
  stiffness-based reference.
- Labels:
  - Weight and friction results are ACCURATE.
  - Thermal restraint results (guide and line stop bending) are SCREENING
    bounds only.
  - Movement in mm is an ESTIMATE until the expansion table is filled.
  - SCREENING and ESTIMATE values never go in a design-load column.
- SAMPLE ASSUMPTIONS stay labelled as such, on Results and on the schedule.
- Never commit client documents or secrets.
  - The client Line List .xlsx stays local in public/fixtures/, excluded in
    .git/info/exclude.
  - Reference CSVs for tests go in the gitignored _source/ folder.
  - Keep the owner's personal details out of commits and external requests.
- The repo stays public with no LICENSE.
- Push, open a PR and merge only when the owner says yes. One branch and one
  draft PR per step. Auto-fix, when the owner turns it on, lets you fix CI,
  conflicts and comments on that PR. It never lets you merge.
- Changing a pinned result (tests/e2e/expected-1885s.mjs) needs a
  before/after table and the owner's yes first.
- Wind and seismic g-factor loads were skipped by the owner. Do not build
  them.

YOUR FIRST TASK
- If the owner has sent an input listed at the end of
  docs/next-5-coding-steps.md (for example the CAESAR II file), do that
  first.
- Otherwise start step 1 of that plan:
  - the line-end picker in the 3D "Pipe continuity" panel;
  - the spec text for phases 1–3.
- With no value entered, no pinned number may change.

GOTCHAS THAT COST TIME
- Project Data is hashed into the Run seal, so any Project Data write puts the
  Run out of date. Settings that change no load get their own store, as
  src/workspace/accuracy/accuracy-settings-store.js does.
- Windows shell:
  - GNU sed "\u" in a replacement uppercases the next character.
  - Heredocs can eat backslashes.
  - PowerShell 5 Set-Content writes a byte-order mark.
  - Write source files with the editor or with Node.
- benchmarks/Sjson.json must stay LF; CRLF changes its hash.
- The full test suite is slow on some machines, so run it in the background.
- Push with the GitHub CLI as the credential helper:
  git -c credential.helper= -c "credential.helper=!gh auth git-credential" push

HOW TO WORK WITH THE OWNER
- The owner is a piping engineer, often on a phone over Remote Control.
  Use plain, short words and avoid internal codes.
- End every turn with:
  - what you did;
  - what failed or is unverified;
  - ONE question, with its choices written out as text.
- Hand-check numbers on a small case before trusting them.
- Report test failures honestly, with the output.
- Commit in small, clearly described steps, and keep HANDOVER.md's
  checkpoint up to date at each one.
```
