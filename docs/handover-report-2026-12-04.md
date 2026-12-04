# LOADCALC handover report, 2026-12-04

A full picture of the project at the end of phases 1–3, for the next agent or engineer.
- [HANDOVER.md](../HANDOVER.md) keeps the dated checkpoints.
- [AGENT-SPEC.md](AGENT-SPEC.md) is the full specification: rules, pipeline, formulas, result shapes.
- This report says where things stand and what comes next. The next work is in [next-5-coding-steps.md](next-5-coding-steps.md).

## 1. Summary

LOADCALC is a Vite + vanilla JS app for **empirical (non-FEA) pipe support loads**. It covers vertical loads, friction, line stops, guides and pipe movement, and has a 3D editor.

**The 1885S benchmark runs from end to end in the browser:**
- one click loads the sample project;
- Run;
- Results;
- an Accuracy check against a stiffness reference;
- a support load schedule exported as CSV, XLSX or a printable page.

**State on `main` after PR #4:**

| Item | State |
| --- | --- |
| Tests | 348/348 pass (2026-12-04) |
| Lint | 0 errors (41 known no-unused-vars warnings) |
| Build | OK |
| CI | GitHub Actions on every push and PR: npm ci, audit, lint, test, build |
| Open PRs | none |
| Owner inputs pending | CAESAR II file, small-load floor, friction case, extra columns, line ends, expansion table, guide capacities, PTFE plates |

## 2. What was built, by phase

| When | Work | PR | Labels |
| --- | --- | --- | --- |
| 2026-11-25 to 11-28 | Golden path: Line List, masters, Input Check gate, Run, Results; one-click "Sample 1885S"; headless end-to-end suite | (before PRs) | |
| 2026-11-26 | Option B, three-moment continuous span with lift-off, as the Run's vertical method | | ACCURATE |
| 2026-11-27 to 11-28 | Restraint table and review; design friction μ·N; line stop friction; thermal push; guide bounds; Line List temperatures and insulation | | ACCURATE / SCREENING |
| 2026-11-29 | Pipe continuity: check, labels in 3D, fix or skip, the Run joins the pipe; loads in 3D; Results clean-up | | |
| 2026-11-30 | Movement-based friction (fixed and neutral points) | #1 | ACCURATE, movement ESTIMATE |
| 2026-12-03 | **Phase 1:** owner inputs in the app (line ends, expansion table, guide capacities) | #2 | |
| 2026-12-03 | **Phase 2:** accuracy check against a stiffness reference (Load Calc step 9) | #3 | headline counts ACCURATE only |
| 2026-12-03 | **Phase 3:** support load schedule with CSV, XLSX and printable exports | #4 | |

### 2.1 Phase 1: owner inputs (PR #2)

- **Line ends:**
  - Project Data `topology.lineEndConditions`, keyed branch|side|x,y,z to 1 mm (`src/workspace/routes/line-end-conditions.js`).
  - A picker in Check Topology → "Pipe continuity" offers Fixed / Free / Continues and saves the choice as the owner's decision. A saved key that no longer matches shows "not found".
  - Used by the thermal push (`support-line-stop-thermal.js`): FIXED gives an upper bound or a "growth blocked" finding; FREE gives no push; CONTINUES stays unknown.
  - Used by movement friction (`support-movement-friction.js`): a FIXED end is a fixed point, and a stop plus a FIXED end gives a two-fixed-point finding.
- **Expansion table:**
  - A Calculation Defaults card (`project-data/thermal-expansion-table-view.js`): upload a CSV, preview it, approve it.
  - A wrong unit is refused with a hint and never rescaled. Values outside 0.8–2.0×10⁻⁵ give a warning.
- **Guide capacities:** a Restraints tab card. It saves `restraintPolicy.guideLateralCapacityN` in N, with values entered in kN.
- **Proof:** with empty inputs, every pinned number is unchanged.

### 2.2 Phase 2: accuracy check (PR #3)

Code is in `src/workspace/accuracy/`.
- `reference-import.js`: a generic CSV.
  - Columns: tag or node, case, FX/FY/FZ in N or kN, optional X/Y/Z in mm or m.
  - A `# vertical: Y|Z` line is required. `# sign: down-negative` (CAESAR II) is the default.
  - Rows it cannot read are listed with their line numbers, never skipped silently.
- `reference-mapping.js`:
  - a unique tag maps as it is;
  - otherwise the nearest support within tolerance is proposed, and compared only after the owner approves it;
  - load cases map by name or by a saved choice.
- `accuracy-comparison.js`:
  - allowed difference = target % × max(|reference|, floor);
  - the headline counts only the three-moment method;
  - it gives the worst 5 and a total-weight check, and lists unmapped points.
- `accuracy-settings-store.js`: a **localStorage** store, not Project Data. Project Data is sealed into the Run, so a save there would put the Run out of date.
- **Proof:**
  - A synthetic B2 reference: all 6 supports within 1 %.
  - A support set 20 % off is flagged.
  - In the browser on the sample: 35 of 36 within 10 %, with the perturbed one flagged.

### 2.3 Phase 3: support load schedule (PR #4)

- `src/workspace/report/support-load-schedule.js`: `buildSupportLoadSchedule` builds one row per support from the same Run results as the Results page.
  - 23 columns in the owner-approved order (`docs/support-load-schedule-columns.md`).
  - A header carries the method, Run id, the hashes and Current / Out of date.
  - The schedule also carries the continuity skips with reasons, every SAMPLE ASSUMPTION (per support too), the not-a-support items, totals and notes.
  - SCREENING and ESTIMATE values are never in a design-load column.
- `src/workspace/report/support-load-schedule-export.js`:
  - CSV: `#` header lines, then one header row; kN unrounded (N / 1000 exactly).
  - XLSX: sheets "Schedule", "Assumptions and skips", "Run and notes".
  - Printable page: A3 landscape, 0.1 kN.
  - Every export refuses a blocked schedule (out-of-date Run, or open continuity).
- **Results page:** a "Support load schedule" card with the three buttons. They are disabled, with the reasons, when export is blocked.
- **Proof:**
  - The columns add up to the Run totals.
  - The CSV round trip matches.
  - The XLSX values equal the CSV values.
  - Checked in the browser: CSV and XLSX downloaded, and the print page looked at.

## 3. Current numbers (1885S)

| Value | Sample Line List (in repo, CI) | Client Line List (local only) |
| --- | --- | --- |
| Applied EMPTY / OPE / HYD | 87.6 / 100.4 / 104.0 kN | 101.4 / 102.5 / 117.8 kN |
| Design friction | 23,114 N over 26 sliding supports | 23,682 N |
| Line stop design, largest | PS-12248 4,464 N | PS-12248 4,674 N |
| Guides (SCREENING) | 0 (no ΔT in the sample) | PS-12268 2,144–8,578 N, and three more |
| Movement friction | 0 (no ΔT) | 13,930 of 15,777 N along the pipe; max movement 25.9 mm |
| Schedule | 31 supports, 5 not-a-support items listed, 2 continuity skips listed | same layout |
| Accuracy, route S8811951/B2 vs an independent beam | all 6 supports within 1 % | — |

The pinned numbers are in `tests/e2e/expected-1885s.mjs`. Change them only with the owner's yes.

## 4. Owner decisions (do not re-ask)

| Date | Decision |
| --- | --- |
| 2026-11-25 | Repo public, no LICENSE. |
| 2026-11-26 | Accuracy target: each support's vertical load within about 10 % of a stiffness-based reference. |
| 2026-11-26 | **Empirical only.** No beam, FE or whole-system stiffness solve (LFEA scope). Option B (three-moment hand calc with lift-off) approved as empirical. |
| 2026-11-26 | 5 fitting weights are SAMPLE ASSUMPTION placeholders; insulation 0 mm is a sample fallback; fluid density fallback 1000 kg/m³. |
| 2026-11-27 | The real Line List is the source (temperature, density, insulation). Offsets ≤ 30° count as straight. |
| 2026-11-29 | Pipe continuity: only problems block the Run; the Run joins the pipe at confirmed joints. New numbers approved. |
| 2026-11-30 | g-factor (wind / seismic) loads skipped. Expansion table and line ends "later". CAESAR II check agreed, file to come. |
| 2026-12-03 | Schedule column order OK; loads exported in kN. |

**Never commit** client documents (the client Line List `.xlsx` sits in `public/fixtures/`, excluded in `.git/info/exclude`) or secrets. Keep the owner's personal details out of commits and external requests. Reference CSVs for tests go in the gitignored `_source/` folder.

## 5. Waiting on the owner

| Input | What it unlocks | Default until then |
| --- | --- | --- |
| CAESAR II result for 1885S | The real accuracy figure (Phase 2 step 6) and its report layout in the importer | generic CSV only |
| Small-load floor | Final pass/fail rule below the floor | 500 N placeholder |
| Friction load case | Schedule friction from OPE or HYD | OPE |
| Extra schedule columns | e.g. NPS, elevation, design temperature, Line List document number | none |
| What holds each of the 5 open line ends (3 model boundaries, 2 open ends; 4 line stops run to one of them) | Upper bounds of the thermal push; the PS-12034 finding (about 114 kN if fixed) | unknown, named on Results |
| Filled expansion table | Movement and thermal bounds per material and temperature | α = 1.17×10⁻⁵ for all |
| Guide lateral capacities | The "guide too close to the elbow" flag | not checked |
| PTFE slide plates | μ 0.1 where fitted | μ 0.3 everywhere |
| A non-client second model | Shows the method is not tuned to 1885S | — |

## 6. How to work on it

```
npm install
npm run dev        # http://localhost:5173
npm test           # node:test files + scripts/check-manifest.json
npm run lint       # 0 errors expected
npm run build
node benchmarks/checks/1885s-support-load-schedule.mjs --sample   # the schedule as Markdown
node benchmarks/checks/route-b2-reference.mjs                     # accuracy check end to end on B2
```

- The e2e suite (`tests/e2e/headless-1885s-run.mjs`) runs the app's own controllers without a browser, in about 6 s. The client Line List file is skipped when it is absent, and CI never has it.
- Push with the signed-in GitHub CLI as the credential helper: `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push`.
- Merging: PRs #1–#3 were rebase-merged. PR #4 had main merged into it and was squash-merged. Merge only on the owner's yes.
- The owner works over Remote Control, often on a phone. End each turn with what was done, what failed or is unverified, and one question with its choices written out.

## 7. Known risks and gotchas

- **Project Data is hashed into the Run seal.** Any Project Data write marks the Run out of date. Put settings that change no load in their own store, as the accuracy settings are.
- **Windows shell:**
  - GNU sed `\u` in a replacement uppercases the next character.
  - Heredocs can eat backslashes and apostrophes.
  - PowerShell 5 `Set-Content` writes a byte-order mark.
  - Write source files with the editor or Node.
- `Sjson.json` must stay LF; CRLF changes its hash.
- The browser pane's JS calls time out at about 45 s, and the Run takes about 38 s. Split browser checks into steps.
- The machine can be slow. Run the full test suite in the background.
- Two files are over 1,400 lines (`load-calc-consumer-controller.js`, `support-load-distribution-v3.js`). Splitting them is planned (ROADMAP Phase 4), not yet done.
- `src/core/vertical-beam-solver` exists but must not be wired into the Run (LFEA scope).

## 8. Not verified

- The real Line List e2e and the line-end what-if script since Phase 1. The client file is not on this computer; run both where it is.
- The accuracy figure against a real CAESAR II result (no file yet).
- That a 3D Edit commit updates Load Calc and marks the Run out of date. This is step 4 of the next plan.
- Persistence across browsers or computers. There is no project file yet; that is step 2 of the next plan.
- Performance on models larger than 1885S (279 entities).
