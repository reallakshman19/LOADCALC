# LOADCALC handover

Written 2026-11-26 for the next agent or engineer, kept up to date since. **Start with [docs/handover-report-2026-12-04.md](docs/handover-report-2026-12-04.md)** (where everything stands, in one place), then [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md), the full specification (rules, pipeline, methods, tests, numbers, gotchas). Next work: [docs/next-5-coding-steps.md](docs/next-5-coding-steps.md) (the earlier [next-3-phases-plan.md](docs/next-3-phases-plan.md) is done). Kickoff prompt for a new agent: [docs/new-agent-prompt.md](docs/new-agent-prompt.md). Also [ROADMAP.md](ROADMAP.md) (history and results tables) and [docs/guide-line-stop-load-plan.md](docs/guide-line-stop-load-plan.md).

## 0m. Checkpoint 2026-12-05: 3D Edit "Basis: incomplete" fixed (ROADMAP E1; branch `topology-edit-basis-status`, not pushed)

- **Cause:** The 3D Edit view passed `scopeHash: null` (since the first commit), so every model showed "Basis: incomplete" and saved reviews and bookmarks were always INCOMPLETE_BASIS, never CURRENT or STALE. The editor always works on the whole model, so the scope is now "the whole model of this source" (`topologyEditWholeModelScopeHash(sourceHash)` in `viewport-presentation/topology-edit-presentation-contract.js`).
- **Fix:** 1885S now shows "Basis: current". The hover text names what the view is tied to in plain words, or what is not known yet (before a model loads the basis is still honestly incomplete). Saved reviews can again be told current from stale. AGENT-SPEC 6.10.
- **Checked:** `tests/topology-edit-presentation-basis-scope.test.mjs` (on 1885S's canonical topology: no scope gives INCOMPLETE, the whole-model scope gives CURRENT; a review is STALE after an edit); full suite 360/360 on this branch. Browser, 1885S, 3D Edit: the chip reads "Basis: current" with the plain hover text; no console errors.
- **Pinned numbers:** unchanged (display only).
- **Still open:** a second, non-client model; the CAESAR II result for 1885S; 44 of 169 nodes cannot move because their pipes carry supports.

## 0l. Checkpoint 2026-12-05: 3D Edit operation panel in plain words (branch `topology-edit-operation-words`, draft PR #12, stacked on PR #11)

- **Fix:** with a node selected, the 3D Edit "Professional operation" box showed "NEEDS_INPUT" and "TopologyEditProfessionalOperationSession: edgeId is required.". It now shows "Needs input" and "Select one pipe (click the pipe itself, not a node).". Codes stay in data attributes; the planner's message is the hover title. AGENT-SPEC 6.10.
- **Checked:** `tests/topology-edit-operation-capability-words.test.mjs` (fails without the fix); full suite 359/359 on this branch; lint 0 errors (33 warnings). Browser, 1885S, 3D Edit, a node selected: the box reads "Needs input · Select one pipe (click the pipe itself, not a node)." and no raw text is on the page.
- **Pinned numbers:** unchanged.
- **Still open:** "Basis: incomplete" (E1); a second, non-client model; the CAESAR II result for 1885S.

## 0k. Checkpoint 2026-12-05: next-5 merged; Calculation Defaults names its entries (branch `calc-defaults-stale-entry`, draft PR #11)

- **Merged:** on the owner's "merge, proceed", PRs #5–#10 went into `main` in order as merge commits (each stacked PR re-pointed at `main` first). Branches are kept.
- **Calculation Defaults:** the step bar and the page heading named nothing ("1 issue"). Now: "1 Calculation Defaults issue to fix (Project Data): The entry "Operating fluid densities" cites the Line List, which has changed since it was saved: check the value against the Line List loaded now and save it again." The Input Check sentence for STALE_SOURCE_HASH no longer says "set for another model". AGENT-SPEC 6.11.
- **Checked:** full suite 358/358; lint 0 errors (33 warnings). In the browser (1885S, Line List cleared, model rows approved): heading, bar tooltip and Input Check guidance show the new words.
- **Pinned numbers:** unchanged.
- **Still open:** the "Professional operations" panel's raw "NEEDS_INPUT … edgeId is required."; "Basis: incomplete" (E1); a second, non-client model; the CAESAR II result for 1885S.

## 0j. Checkpoint 2026-12-05: next-5 step 5, Line List rows from the model source (branch `step5-line-list-proposal`, draft PR #10)

- **What it does:** Master Data → Line List shows "Line List rows from the model". The source's branch names give each line's number, service, piping class and size, with the branch name as the source. Material, phase, density, insulation thickness and T2 stay blank and are listed. Approve per line or all; uploaded rows always win; differences are listed. Results and the schedule name each line whose row came from the model. AGENT-SPEC 6.11.
- **On 1885S:** the 5 derived lines equal the sample Line List's 5 lines (same class and size). With the sample Line List nothing is proposed or changed. With no Line List, approving gives all 43 pipes their line, Master Data is done, the Run goes out of date, and Input Check lists the 1 Project Data entry that cites the old Line List hash.
- **Fix on the way:** the bar called Input Check READY from the last saved report while its page listed new issues; the live count now wins (own commit and test).
- **Checked:** full suite 357/357; lint 0 errors (33 warnings); build OK. In the browser: panel shows 5 covered lines with the sample Line List; with it cleared, "Approve all 5" makes the Line List tab READY and Master Data Done; Input Check bar, heading and page agree (2 issues).
- **Not done:** no second, non-client model run. The Calculation Defaults page does not say which entry is stale (it shows "1 issue" only). Accepted values derived from an earlier Line List stay accepted after the Line List changes (existing behaviour). Save and Open keep the model rows (same hash, checked by a one-off script, not a suite test).
- **Pinned numbers:** unchanged.

## 0i. Checkpoint 2026-12-04: next-5 step 4, 3D Edit → Load Calc round trip (branch `step4-3d-roundtrip`, draft PR #9)

- **Round-trip test** (`tests/e2e-1885s-3d-edit-roundtrip.test.mjs`): Move +Z 100 mm on a pipe node, Commit → only 2 entities change, Run out of date, export blocked, Enrichment asks to re-check → re-check, Run → current, export open, equilibrium passes, loads change only on that pipe's route (+1.078 N EMPTY, hand-checked).
- **Fixes, one commit and test each:**
  - Supports no longer move on a commit unless their own node moved (before: 34 of 36 sites moved, up to 375 mm).
  - After a commit, Enrichment is next with "Re-check values" instead of the Run failing with a code.
  - Plain words for a refused move and for rows that cannot be edited.
- **Checked:** full suite 355/355; lint 0 errors (33 warnings); build OK. In the browser: Move +Z gives "Saved · 1 edit"; on supported pipe the button is disabled with the reason; after Commit draft the bar shows Enrichment "Re-check values" (203 values) and the button sets it Done. The Run going "Out of date" in the browser was not seen (no Run in that session); the test covers it.
- **Not done:** "Basis: incomplete" (E1) not investigated. The "Professional operations" panel shows raw "NEEDS_INPUT … edgeId is required." with a node selected. 44 of the 169 nodes on 1885S cannot move because their pipes carry supports.
- **Pinned numbers:** unchanged.

## 0h. Checkpoint 2026-12-04: next-5 step 3, one source for step states, and guidance in place of codes (branch `step3-step-states`, draft PR #8)

- **Step states:** `workflow/step-states.js` (pure) sets each of the 9 steps' state, count, bar text and sentence from `createWorkflowReadiness` (now exported).
  - The step bar, the page headings and the Run page's pill read only this. The old counters are removed: `normalize*Status`, `workflowStepState` and the "N / 4 passing" pill.
  - Exactly one step is "next".
- **Fixes found on the way:**
  - The enrichment unresolved count read a path that does not exist, so it was always empty.
  - The Input Check page counted the stale seal as 1–3 issues while the bar did not.
  - The page was titled "STEP 5", but Input Check is step 6.
- **Guidance:** `workflow/guidance-messages.js` maps each blocker code to a sentence and one button; the codes are under "Details for checking". It is used on the Input Check page, for a failed "Generate proposals", and in the header chips. AGENT-SPEC 6.9.
- **Checked:**
  - 3 new test files (step states, the guidance table and empty app, the 1885S code walk). The full suite passes 353/353.
  - Lint 0 errors (33 warnings). Build OK.
  - In the browser on the sample: bar, headings and pill agree ("Step 7 · Run: Waits for Check Topology: 2 pipe continuity problems…"). Input Check, Run, Results, Master Data and Check Topology show no code outside the folds.
- **Not done:** the Enrichment ledgers and the Calculation Defaults ids still show (ids, not blocker codes).
- **Pinned numbers:** unchanged.

## 0g. Checkpoint 2026-12-04: next-5 step 2, save and reopen a project (branch `step2-project-file`, draft PR #7)

- **"Save project" / "Open project"** in the Dataset Tree. One file, `loadcalc-project.v1`, about 1.2 MB for 1885S. Format, refusals and restore order: AGENT-SPEC 6.8.
- **Store additions** (each checked, none writes raw storage from outside): `ProjectDataStore.restoreProfile` and `checkRestorableProfile`; the review store's `exportDatasetReview`, `importDatasetReview` and `checkSavedDatasetReview` (one model's receipts; other models' stay); `AccuracySettingsStore.replace`; `parseJsonBytes` exported from `tree-panel-dataset-load.js`; the e2e harness also returns its Run controller and EventBus.
- **Finding for the owner:** the sealed input hash cannot match after Open, because the seal records its time and Open seals again. The sealed content and every schedule row do match. The schedule's "Project Data hash" line is the projected profile's hash, which includes the seal hash, so it also changes at every new seal.
- **Checked:** `tests/e2e-1885s-project-file.test.mjs` (3 tests). Full suite 350/350. Lint 0 errors (35 warnings), build OK. In the browser on the sample: Save listed the 7 sections; Open of that file said "Opened" with nothing put back.
- **Pinned numbers:** unchanged.

## 0f. Checkpoint 2026-12-04: next-5 step 1, line ends set from 3D, and the spec text (branch `step1-line-end-picker-3d`, draft PR #6)

- **Line-end picker in the 3D "Pipe continuity" panel.** Select an open line end in the panel (or its label in 3D) and the same Fixed / Free / Continues picker as Check Topology appears. Every line-end row shows its saved value; a saved key that no longer matches shows "not found", with a picker to clear it.
  - One save for both pickers: `src/workspace/routes/line-end-save.js` (`saveLineEndPicks`). Check Topology and the panel give the same Project Data entry (value and evidence). The default evidence source is now "Owner decisions in the line-end review (Check Topology or 3D)".
  - Inside Load Calc the panel's source is `LoadCalcConsumerController.continuitySourceFor3D()`; the shared picker markup is `lineEndPickerMarkup` in `routes/line-end-review-view.js`.
  - The panel now keeps the selected row in view after a select or a save (the list is drawn again each time).
  - Check Topology's line-end summary now counts only line ends in this model, as the panel does; a stale saved key adds "; N saved not found".
- **Count corrected:** 1885S has **5** line ends to set (3 model boundaries, 2 open ends), not 4. The "4" was the number of line stops that run to one of them (client Line List). Fixed in AGENT-SPEC, the kickoff prompt, the handover report and section 8 below.
- **Spec text:** AGENT-SPEC sections 5, 6 (6.2 line ends, 6.4, new 6.6 Accuracy and 6.7 schedule), 8, 9, 10, 11 and 13; ROADMAP notes on line ends, the expansion upload card, the Accuracy step and the schedule export.
- **Checked:** `tests/e2e-1885s-line-end-picker-3d.test.mjs` on 1885S (same 5 line ends in both pickers; a 3D save puts the Run out of date and equals a Check Topology save; "not found" in both). Full suite 349/349 (run twice); after the last small count fix, the line-end and continuity test files were rerun and pass. Lint 0 errors (41 known warnings), build OK. In the browser: set a boundary to Fixed from 3D, then Check Topology showed Fixed and "1 set by you".
- **Pinned numbers:** unchanged (nothing entered).

## 0e. Checkpoint 2026-12-04: phases 1–3 merged; handover report and next 5 steps

- PRs #2 (Phase 1), #3 (Phase 2) and #4 (Phase 3) are merged to `main`. No PR is open.
  - #3 was rebase-merged.
  - #4 had `main` merged into it to resolve a HANDOVER conflict, then was squash-merged.
- On `main`: 348/348 tests, lint 0 errors, build OK, CI passed.
- New: [docs/handover-report-2026-12-04.md](docs/handover-report-2026-12-04.md), a full state report, and [docs/next-5-coding-steps.md](docs/next-5-coding-steps.md), the plan:
  1. Phase 1 leftovers;
  2. save and reopen a project;
  3. one source for step states;
  4. 3D Edit ↔ Load Calc round-trip test;
  5. propose the Line List from the model source.
- Still waiting on the owner: the CAESAR II file, the small-load floor, the friction case (OPE until answered), extra schedule columns (none until answered), line ends, the expansion table, guide capacities and PTFE plates.

## 0d. Checkpoint 2026-12-03: Phase 3, support load schedule and exports (merged to main as PR #4)

- Phase 2 (the accuracy check) is merged to main as PR #3; its checkpoint is "0c" below.
- **`src/workspace/report/support-load-schedule.js`:** `buildSupportLoadSchedule` builds one row per support from the Run results.
  - Columns: the draft `SCHEDULE_COLUMNS`.
  - It also carries: the header (hashes, Current / Out of date), the continuity skips with their reasons, the SAMPLE ASSUMPTIONS (per support too, through the contribution ledger and the fallback-density lines), the not-a-support items, the totals and an export block.
  - SCREENING and ESTIMATE are never in a design column.
- `sampleAssumptionSources` was added to `sample-project/sample-assumption-notice.js`.
- **Column review:** `docs/support-load-schedule-columns.md` asks the owner to review the column list before the exports are built (plan step 5). To print the schedule: `node benchmarks/checks/1885s-support-load-schedule.mjs --sample`.
- **Tests:** `tests/support-load-schedule.test.mjs`. Totals equal the Run's (EMPTY 87,618, OPE 100,366, HYD 104,041, friction 23,114 N on the sample). An out-of-date Run or open continuity blocks export, and the labels are checked.
- **Owner, 2026-12-03:** the column order is OK and loads are in kN. Questions 3 (friction case) and 4 (extra columns) are reworded in the columns doc; the defaults hold until they are answered.
- **Exports:** `report/support-load-schedule-export.js`.
  - CSV: `#` lines, then one header row, kN unrounded.
  - XLSX: 3 sheets.
  - Printable page: 0.1 kN.
  - Each export refuses a blocked schedule. The Results page has a "Support load schedule" card with the three buttons, disabled with the reasons when blocked.
  - Checked in the browser on the sample: 31 rows, CSV and XLSX downloaded, the print page looked at.

## 0c. Checkpoint 2026-12-03: Phase 2 accuracy check (merged to main as PR #3)

- **Accuracy step** (Load Calc step 9, after Results; `src/workspace/accuracy/`):
  - `reference-import.js`: `parseReferenceCsv` reads a generic CSV (tag or node, case, FX/FY/FZ in N or kN, optional X/Y/Z in mm or m). A `# vertical: Y|Z` line is required. `# sign: down-negative` (CAESAR II) is the default. Rows it cannot read are listed with their line numbers. A Y-up file's positions are turned to Z-up (x = X, y = −Z, z = Y).
  - `reference-mapping.js`: maps reference points to supports. A unique tag is used as it is. Otherwise the nearest support within max(1 mm, grouping tolerance) is proposed, and a proposal is only compared once the owner approves it. Load cases map by the same name or by a saved choice.
  - `accuracy-comparison.js`: allowed difference = target % × max(|reference|, floor), so below the floor the check is in N. Several points mapped to one support are added together. The headline counts only the three-moment method (ACCURATE); others are SCREENING and not counted. A weight check compares Σ reference with LOADCALC's applied weight. Unmapped points and supports with no reference are listed. Horizontal loads are not compared.
  - `accuracy-settings-store.js` (localStorage): the target 10 %, the small-load floor (500 N placeholder until the owner sets it on the page), the mappings and a dated log. **Not Project Data:** Project Data is sealed into the Run, so a save there would put the Run out of date, and these settings change no load. The plan's `benchmark.referenceSupportMapping` path was dropped for this reason.
  - The reference file stays in the browser tab (memory only).
- **Checks:**
  - `benchmarks/checks/route-b2-reference.mjs`: the B2 beam written as a CAESAR-style CSV. End to end, all 6 supports are within 1 % (+0.2, −0.8, +0.1, 0.0, lift-off, 0.0 %). With one support 20 % off, it is flagged.
  - `benchmarks/checks/1885s-reference-from-run.mjs`: a CSV from the Run itself, for trying the tab (`--perturb`, `--untag`).
  - Browser check on the 1885S sample: 35 of 36 within 10 % per case, the perturbed PS-12244 flagged, saving keeps the Run current, no console errors.
- **Not done:**
  - Step 6, the owner's CAESAR II file. A CAESAR II restraint-summary layout is added from that file.
  - The owner sets the small-load floor.

## 0b. Checkpoint 2026-12-03: Phase 1 owner inputs (merged to main as PR #2)

- **Line ends:** Project Data `topology.lineEndConditions` (`src/workspace/routes/line-end-conditions.js`). The key is branch|side|x,y,z to 1 mm. A picker in Check Topology, "Pipe continuity", offers Fixed / Free / Continues and saves the choice as the owner's decision. Saved keys that no longer match a line end show as "not found". The choice is used in:
  - `support-line-stop-thermal.js`: FIXED past an unguided elbow becomes the upper bound. FIXED straight ahead gives the finding GROWTH_BLOCKED_TO_FIXED_LINE_END. FREE gives no push. CONTINUES stays unknown.
  - `support-movement-friction.js`: a FIXED end is a fixed point. A stop plus a FIXED end gives a two-fixed-point finding.
- **Expansion table:** a Calculation Defaults card (`project-data/thermal-expansion-table-view.js`) to upload a CSV, preview it and approve it. The parser is `parseThermalExpansionCsv` in `thermal-expansion-table.js`. A wrong unit is refused with a hint and never rescaled. Values outside 0.8–2.0e-5 give a warning.
- **Guide capacities:** a Restraints tab card (`support-sites/guide-capacity-review-view.js`) that saves `restraintPolicy.guideLateralCapacityN` in N; values are entered in kN.
- **Checked:**
  - With empty inputs the sample e2e numbers are unchanged. 346/346 tests pass and lint shows 0 errors.
  - Checked in the browser: picker save, expansion upload (a bad unit refused, approve) and guide save.
- **Not done:**
  - The real Line List e2e and the what-if script (`benchmarks/checks/1885s-line-end-what-if.mjs`) need the client Line List. It is not on this computer, so run both on the computer that has it and record the what-if in a doc for the owner.
  - The same picker in the 3D "Pipe continuity" panel.
  - The ROADMAP / AGENT-SPEC text.

## 0a. Checkpoint 2026-11-30

- **Movement-based friction built:** `support-sites/support-movement-friction.js`, on the Results page and in the 3D Support loads panel. It works per straight run:
  - Fixed point = the run's line stop, or its friction neutral point when it has none.
  - Movement u = α·ΔT·(x − x_fixed), labelled ESTIMATE.
  - Friction μN against u, labelled ACCURATE: 0 at the fixed point, and the balancing part at a neutral support.
  - Every run balances, and a run's only stop takes exactly the line stop net value.
  - 1885S client Line List: 13,930 of 15,777 N along the pipe; largest movement 25.9 mm (PS-12263).
  - No pinned number changed. Details: ROADMAP "Movement-based friction".
- **3D support markers fixed:** see the 2026-11-29 note below.
- **Owner, 2026-11-30:**
  - g-factor loads skipped; do not build them.
  - Expansion table and line ends: later.
  - Accuracy check against CAESAR II: agreed, file to come.
- **Next:** [docs/next-3-phases-plan.md](docs/next-3-phases-plan.md):
  1. owner inputs in the app (line ends, expansion table, guide capacities);
  2. accuracy check against a stiffness reference;
  3. support load schedule export.
- **Branch / PR:** this work is on branch `movement-friction`, opened as a draft PR. Merge it only on the owner's yes.

## 0. Checkpoint 2026-11-28 (read this first when resuming)

**State:** guide / line stop plan steps 0–5 are built and on the Results page; an end-to-end suite guards the whole path; tests 329/329, lint 0 errors.

| Piece | Label | Where | 1885S now |
| --- | --- | --- | --- |
| Vertical loads, Option B three-moment + lift-off (AUTO), pipe joined at confirmed joints, branch-offs on their header (2026-11-29) | ACCURATE | `support-load-distribution-v3.js`, `routes/continuity-model.js` | EMPTY / OPE / HYD 101.4 / 102.5 / 117.8 kN, equilibrium PASSED, coverage 100 % |
| Restraint table + in-app review (Restraints tab) | data | `support-restraint-table.js`, `support-restraint-review-view.js` | 36 sites: 19 R, 6 R+LS, 1 R+G, 5 R+G+LS, 5 NONE |
| Design friction μ·N_OPE | ACCURATE | `support-friction-loads.js` | 23,682 N over 26 sliding supports |
| Movement-based friction: fixed / neutral points (2026-11-30) | ACCURATE (movement mm: ESTIMATE) | `support-movement-friction.js` | 13,930 of 15,777 N along the pipe; max movement 25.9 mm; 2 neutral supports |
| Legs, axial runs (offsets ≤ 30° joined) | data | `routes/route-legs.js` | only S8811951/B2 joins (two eccentric reducers) |
| Line stop axial, friction part | ACCURATE | `support-line-stop-loads.js` | largest PS-12248 4,674 N |
| Line stop thermal push (joined pipe, continuity line ends, 2026-11-29) | SCREENING | `support-line-stop-thermal.js` | lower bounds for all 11; upper bounds open; 4 stops run to an unknown line end; 1 "if line end fixed" finding (PS-12034 ≈ 114 kN) |
| Guide lateral bounds | SCREENING | `support-guide-lateral-loads.js` | PS-12268 2,144–8,578 N; PS-12169 580–2,322 N; PS-12242 496–1,984 N; PS-12248 94–375 N |
| Line temperatures from the Line List (T2) | input | `line-list-temperatures.js` | 5 steam lines 309 °C (design 325 °C) |
| Insulation from the Line List | input | `load-calc-master-candidates.js` | 120 / 100 / 80 mm (10″ / 8″ / 6″), +13.80 kN |
| Expansion table by material × temperature | input | `thermal-expansion-table.js` | **empty placeholder**, α = 1.17×10⁻⁵ used |

**End-to-end suite (2026-11-28), no browser:** `npm run test:e2e` (also part of `npm test`). `tests/e2e/headless-1885s-run.mjs` drives the app's own controllers and stores in the browser benchmark's order: Sjson.json → bundled masters → Line List upload → proposals and clear-winner fitting weights → the 5 SAMPLE ASSUMPTION weights → Input Check READY → Run (Option B) → friction / line stops / guides via the Load Calc controller → Results pane markup. About 6 s per run. Two files:
- `tests/e2e-1885s-sample-line-list.test.mjs` — the sample Line List in the repo; always runs.
- `tests/e2e-1885s-real-line-list.test.mjs` — the client Line List; skipped when the file is not on the computer (or with `LOADCALC_E2E_SAMPLE_ONLY=1`).

Hand checks in `tests/e2e/checks-1885s.mjs` recompute each result from its inputs: every weight item = m·g; Σ reactions = applied; friction = μ·N_OPE per support (a lifted-off rest gives 0; none since the continuity joins); each line stop side = Σ its supports' axial friction, design = larger side; guide bounds = 3EIΔ/L³ and 12EIΔ/L³ with Δ = α·ΔT·L·(sideways part); the pane shows the same values, current, with their ACCURATE / SCREENING labels. Expected numbers (totals and 5 golden supports in all three cases) are in `tests/e2e/expected-1885s.mjs`; change them only with a reason in ROADMAP. A deliberate bug (I_max in the guide lower bound) was caught by it.

**One-click sample project (2026-11-28):** the **Sample 1885S** button at the top of the Dataset Tree toolbar loads the model, the bundled masters and the sample Line List, accepts the 172 master proposals and the 26 clear-winner fitting weights, adds the 5 SAMPLE ASSUMPTION placeholder weights (`public/master-data/sample-1885s-placeholder-weights.json`) and opens Load Calc at the Run step (READY). One more click, Run, gives 87.6 / 100.4 / 104.0 kN. Code: `src/workspace/sample-project/load-sample-project.js`; the end-to-end suite calls the same function, so it tests what the button does. The Results page starts with a "SAMPLE ASSUMPTION inputs in this Run" box (`sample-assumption-notice.js`): the placeholder weights, lines on the 1000 kg/m³ density fallback, and the 0 mm insulation default. Click-through of all 8 steps after the Run found two things (details in ROADMAP Phase 1): opening Calculation Defaults the first time wrote product defaults and made the Run HISTORICAL (now fixed for every model: the seal writes the defaults first), and Check Topology asked about `=1006649732/51465` although Project Data sets it to NONE (now fixed: the check uses the Project Data support type and lists it under "Support types set in Project Data").

**Loads in 3D and UI clean-up (2026-11-29):** a "Support loads" section is first in the 3D Edit right panel. It shows the selected support's EMPTY / OPE / HYD in kN, plus friction, line stop and guide values, with their ACCURATE / SCREENING labels and the SAMPLE ASSUMPTION note. "Show loads on 3D" adds one kN label per support site for a chosen case: the selected label is highlighted, overlapping labels are hidden, and labels turn grey when the Run is out of date. The same block is at the top of the workspace right panel. Shared code: `engineering-loads/support-load-summary.js` (pure) and `current-support-loads.js` (live stores). Results now shows tags, plain status words and kN (exact N in `data-force-n`), each support has a "3D" button, and the raw JSON is folded under "Details for checking". The header shows one status line in place of the three pills. The old right-panel tools are in one closed fold, "Old analysis tools (not used by Run)". **Bug fixed on the way:** selecting any support re-sent the shared model, which rebuilt topology and made a current Run stale. This is why "Routine run ready" appeared next to "Results stale" (`shared-model-controller.js`). **3D support markers fixed (2026-11-30):** some support parts carry a reference copied from another support (MDSSREF / MDSGUIDEREF / PREV-NAME, e.g. PS-12295.4 → /PS-12321.2), and the 3D grouping followed it, so 30 parts of about 20 supports were drawn in 6 markers up to 27 m away (PS-12295's line stop sat on PS-12321; the PS-12248 marker selected PS-12240). Now a reference is followed only between parts at the same point (`topology-edit-sjson-restraint-projection.js`). 3D now shows 35 markers, 6 guides and 11 line stops, as the restraint table has (was 34, 5, 8), and every marker sits on its Run site. The Run never used this grouping (it groups by tag and position), so no load changed.

**Pipe continuity (2026-11-29, owner-approved):** the Run used to cut the pipe at every branch boundary (1885S: 12 pieces, 24 open ends, every tee a free end) while Check Topology said "Done". Now `routes/continuity-model.js` gives every pipe end the Run sees one type, checking geometry against the model's branch references (HREF / TREF at HPOS / TPOS). Joints, branch-offs, boundaries and closed ends are labels; broken pipes, gaps, branches not at their tee, dead ends, pieces with no support and unclear points are problems that block the Run until fixed or skipped (reason required, Skip tied to that point). Check Topology has a "Pipe continuity" section; 3D Edit has labels and a "Pipe continuity" panel with Show, Fix / Auto-fix (≤ 6 mm: certified MOVE_NODE draft, Commit by the user) and Skip; the Run itself refuses open problems (`routes/continuity-run-gate.js`). The Run then solves the joined routes and carries each branch-off onto its header (`routes/continuity-run-joins.js`, on). 1885S: 6 joints, 5 branch-offs, 3 boundaries, 2 closed, **2 dead ends the user must fix or skip** (the Sample button does not skip them; the e2e test does, as a test assumption). Before -> after per support: `docs/continuity-before-after-1885s.md`; details in ROADMAP "Pipe continuity". Friction, line stops, guides and the thermal push follow the joined pipe too, and the thermal push uses the check's line ends (a blind / cap / instrument / valve end is free; a nozzle, model boundary, tee or open end stays unknown and is named): `docs/continuity-horizontal-before-after-1885s.md`.

**Results table (2026-11-28, rebuilt 2026-11-29 with the joins):** every support's EMPTY / OPE / HYD, friction, line stop and guide values are in ROADMAP ("1885S results table"). Rebuild it with `node benchmarks/checks/1885s-results-table.mjs` (client Line List if present, `--sample` for the repo one); it fails if a column does not add up to the Run.

**Benchmark now runs with the real client Line List** (local only, `public/fixtures/AML-*.xlsx`, excluded in `.git/info/exclude`, never commit). Upload it in Master Data in place of the sample CSV in `benchmarks/browser/1885s-run-steps.js` step 3; the rest of the steps are unchanged. The browser pane is slow: run each step as its own call and check the page before the next one.

**Waiting on the owner:**
- the filled expansion table (template `project-data/thermal-expansion-table-template.csv`, converter `benchmarks/checks/expansion-table-from-csv.mjs`);
- what the 1885S line ends are (nozzle, tee or free end) — decides the line stop findings;
- guide lateral capacities (for the too-close-to-elbow flag), only if wanted;
- a CAESAR II run for the accuracy figure, if available.

**Not built:** multi-leg flexibility for open upper bounds (would need an owner decision; no whole-system stiffness solve, per the owner); across-pipe (lateral) movement friction. Wind / seismic g-factor loads: **skipped by the owner 2026-11-30**. Movement-based friction: built 2026-11-30 (section 0a).

**Pushing:** push only when the owner says yes. If plain `git push` asks for a password, use the signed-in GitHub CLI as the credential helper for that push (`git -c credential.helper= -c "credential.helper=!gh auth git-credential" push origin main`, with the full path to `gh` if it is not on PATH). The repo's local git identity is reallakshman19 (owner decision 2026-11-27).

## 1. What this is

- **App:** a Vite + vanilla JS app. It holds Load Calc (empirical, non-FEA pipe support loads) and 3D Edit, extracted from [Advanced_Analysis](https://github.com/reallakshman19/Advanced_Analysis).
- **Repo:** public, https://github.com/reallakshman19/LOADCALC, branch `main`. There is no LICENSE, and that is the owner's decision.
- **Benchmark:** 1885S, `benchmarks/Sjson.json`, also served as `public/fixtures/Sjson.json`.
  - 279 entities, 43 pipes, 139 support attachments, 36 support sites (37 before PS-12248 was merged).
  - 5 lines: 8810101, 8810103, 8810111, 8810112, 8811951.

## 2. Owner decisions (do not re-ask)

| Date | Decision |
| --- | --- |
| 2026-11-25 | Repo stays public, no LICENSE. |
| 2026-11-25 | Operating fluid density fallback 1000 kg/m³ (S8811951 keeps 67 kg/m³ from the Line List). |
| 2026-11-26 | 5 fitting weights are placeholders, labelled SAMPLE ASSUMPTION (`public/master-data/sample-1885s-placeholder-weights.json`). |
| 2026-11-26 | Zero-length branches attach to their host pipe. |
| 2026-11-26 | Insulation thickness 0 mm, as a SAMPLE ASSUMPTION (`1885S_INSULATION_THICKNESS_SAMPLE_ZERO` in `project-data/1885s-project-data-profile.json`). |
| 2026-11-26 | **Accuracy target 90 %:** each support's vertical load within about 10 % of a stiffness-based reference. |
| 2026-11-26 | **No beam solver / FE.** A whole-system stiffness solve is LFEA scope. Improve the *empirical* calculation instead. |
| 2026-11-26 | **Support types:** PS-12297 = REST; 5 bare ATTA / PENE floor-opening points = NONE (not supports); PS-12248 is one R+G+LS support (grouping tolerance 1 mm). In `project-data/1885s-project-data-profile.json`. |
| 2026-11-27 | **Real Line List is the source** for 1885S, keyed Service + Line number: operating temperature (T2) for the thermal checks, fluid density, and **insulation thickness** (now proposed from the Line List; the 0 mm and 1,000 kg/m³ sample fallbacks apply only where it gives no value). Shallow offsets of 30° or less count as straight for line stops (`topology.legOffsetMaxAngleDeg`). |
| 2026-11-29 | **Pipe continuity:** a continuity check (preflight) of what the Run uses, labels in 3D, Topo fix or Skip; **only problems block the Run** (gaps, dead ends, branches not at their tee, unsupported pieces); joints, branch-offs, boundaries and closed ends are labels. **The Run joins the pipe at confirmed joints and carries branch-offs onto their header** (new 1885S numbers approved, `docs/continuity-before-after-1885s.md`). **Line stops, guides and thermal push follow the joined pipe and use the check's line ends** (approved, `docs/continuity-horizontal-before-after-1885s.md`). |
| 2026-11-26 | **Option B approved as empirical** (three-moment hand calc with lift-off). Wired into the Run as `CONTINUOUS_SPAN_THREE_MOMENT_V1`, the AUTO default; V2 stays selectable. Weight and friction results are labelled ACCURATE; guide / line stop thermal results are SCREENING bounds only. |

**Never commit** client documents. The client Line List `.xlsx` is used locally from `public/fixtures/` (excluded in `.git/info/exclude`, never committed); only the derived sample CSV is committed. Never commit secrets either. Keep the owner's personal details out of commits and external requests.

## 3. How to run

```
npm install
npm run dev        # http://localhost:5173  (use this for readable stack traces)
npm test           # node:test files + scripts/check-manifest.json checks (317 pass on 2026-11-26)
npm run lint       # must report 0 errors (warnings are known: no-unused-vars)
npm run build && npm run preview   # http://localhost:4173
```
`.claude/launch.json` defines `loadcalc-dev` (5173) and `loadcalc-preview` (4173) for the Claude browser pane.

**Re-run the benchmark in the browser:** paste the steps in [benchmarks/browser/1885s-run-steps.js](benchmarks/browser/1885s-run-steps.js), one step at a time; step 1 reloads the page. Expected results are written at the end of step 6.

**Headless checks:**
```
node benchmarks/checks/route-b2-continuous-beam-check.mjs 4   # independent FE beam, support index 4 released
node benchmarks/checks/route-b2-empirical-methods.mjs         # V2 vs A vs B against that beam
```

## 4. Where things stand

The Phase 1 goal was the 1885S Run reaching Results. **That is done.**
- EMPTY / OPE / HYD applied loads are 87.6 / 100.4 / 104.0 kN.
- Force and moment equilibrium pass, coverage is 100 % and nothing is unallocated.
- Exceptions: 83 × OVERHANG_CANTILEVER_TRANSFER and 2 × BRANCH_LOAD_TRANSFERRED_TO_HOST.
- A hand check of one site matches within 0.2 %.

**Accuracy against the 90 % target, route S8811951/B2, EMPTY case, compared with an independent continuous beam:**

| Support ch (mm) | 1,493 | 4,003 | 5,837 | 9,123 | 11,259 | 14,900 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Beam reference (N) | 3,726 | 2,457 | 8,748 | 3,407 | 0 (lifts off) | 7,323 |
| V2 tributary (what the Run uses now) | +1.8 % | +41.8 % | −19.8 % | +12.7 % | 1,859 N | −22.5 % |
| **A** lever + overhang moment | +8.3 % | +31.9 % | −19.8 % | +12.7 % | 145 N | +0.9 % |
| **B** three-moment + lift-off | +0.2 % | −0.8 % | +0.1 % | 0.0 % | 0 | 0.0 % |
| **B in the Run** (since step 0) | +0.2 % | −0.7 % | +0.1 % | +0.3 % | 0 | −0.1 % |

The large V2 errors come from two heavy items: the 697 kg instrument at about 6.7 m and the 408 kg end valve at about 16.3 m. Their effect reaches across several spans, so a correction that only looks at neighbouring spans cannot fix it.

**Step 0 is done (2026-11-26):** the Run uses B. The browser benchmark still passes equilibrium with 100 % coverage in EMPTY / OPE / HYD. Per-support numbers for all 1885S routes, V2 vs B, are in ROADMAP.md ("Option B in the Run").

## 5. Load Calc pipeline map (what Run executes)

The steps below are the 8-step UI process: Dataset, Topology review, Master Data, Enrichment & Overrides, Project Data, Input Check, Run, Results.

1. **Dataset:** `src/workspace/dataset-adapter.js` → `src/core/shared-piping-model/adapters/workspace-dataset-to-shared.js`. The length unit is read from the POSI text when the package declares none.
2. **Topology:** `src/core/piping-topology/`.
3. **Supports:** `src/core/support-restraints/`.
   - `attachment-resolver.js`, `attachment-resolution-helpers.js` (source order plus exact containment)
   - `attachment-geometry.js` (projects onto the centreline of straight components)
4. **Routes:** `src/workspace/routes/route-partition-model.js`. Routes are branch-scoped with chainage; `attachPointOnlyRoutes` attaches zero-length branches to their host.
5. **Masters → proposals → accept:** `src/workspace/load-calc-master-candidates.js` and the enrichment views. Project Data is in `project-data/1885s-project-data-profile.json`; configured defaults are under `qualificationPolicy.configuredDefaults.defaults`.
6. **Input Check / Seal:** `src/core/non-fea-common-checker/`, `src/workspace/non-fea-input-check-view.js`.
7. **Run:** `src/workspace/engineering-model-controller.js` (`calculateCurrentCommonInput`) → `src/workspace/engineering-loads/current-common-input-empirical-mass-projection.js` (mass and CoG fallback) → **`src/workspace/engineering-loads/support-load-distribution-v3.js`** (method CONTINUOUS_SPAN_THREE_MOMENT_V1 by default; V2 and V3_COG selectable).
   - Every caller dispatches through `calculateSupportLoadDistributionForMethod` / `...FromQualifiedCaseMassesForMethod`; the method list is `EMPIRICAL_SUPPORT_LOAD_METHODS`.
   - `calculateRoute()` pass 1 collects each entity's load. V2 / V3_COG then allocate each one with `allocateSupportUniformLoad` / `allocateSupportPointLoad` (`support-load-static-accounting.js`). B calls `calculateRouteContinuousSpan()`: one `solveContinuousSpan` per route and case along plan length (`routePlanLengthMap`), then each load's share goes to the ledger.
   - `recordContribution()` writes the per-entity audit ledger. With B, first moments are taken along plan length (route check `momentReference: ROUTE_PLAN_LENGTH_ORIGIN`).
   - Branch transfer: `attachBranchTransfers` / `releaseBranchTransfer`. With B, branch routes are solved first and their load joins the host route's solve; V2 keeps `applyBranchTransfer` after the host.
   - `equilibriumCheck` / `completenessAudit` net out `transferForceN`.
8. **Method registry:** `src/workspace/engineering-loads/empirical-method-registry.js`. Adding a vertical method also needs: `IMPLEMENTATION_BINDINGS` (`src/core/non-fea-method-consumption`), `IMPLEMENTATION_FOUNDATION_CAPABILITIES` (`src/core/non-fea-engineering-foundation/handoff.js`), `EMPIRICAL_ANALYSIS_METHODS` (contracts), `NON_FEA_GRAVITY_METHOD_REQUEST_IDS` (Project Data) and the choice rules in `empirical-gravity-method-selection.js`.
9. **Browser API (for checks):**
   - `AnalysisWorkspace.getEngineeringSupportLoadDistribution()`
   - `AnalysisWorkspace.getRoutePartitionModel()`
   - `AnalysisWorkspace.getSnapshot()`

**Not used by Run, and do not wire in** (LFEA scope, per the owner): `src/core/vertical-beam-solver` (it is also blocked on 1885S).

## 6. Code framework ready to take over

| File | What it gives you | Status |
| --- | --- | --- |
| `src/core/empirical-continuous-span/index.js` | `solveContinuousSpan({ supports, loads, method, liftOff })`. Methods `LEVER_OVERHANG_MOMENT_V1` (A) and `THREE_MOMENT_LIFTOFF_V1` (B). Exact uniform-load integration, an active set for lift-off and re-contact, coincident supports merged into one station (reaction split equally; `stationChainageBySiteId`), and **per-load contributions** that sum to the total. | Tested (`tests/empirical-continuous-span.test.mjs`). **B wired into the Run** (`tests/support-load-three-moment.test.mjs`). |
| `src/core/empirical-restraint-loads/index.js` | Pipe I and A, free growth α·ΔT·L, guided-cantilever bounds (3 and 12·EIΔ/L³), fully restrained E·A·α·ΔT, design friction μN, friction neutral point, line stop held friction. | Tested (`tests/empirical-restraint-loads.test.mjs`). Not wired. |
| `benchmarks/checks/route-b2-data.mjs` | B2 loads, supports, V2 results and the beam reference. | Data. |
| `benchmarks/checks/route-b2-empirical-methods.mjs` | Comparison table: V2 vs A vs B. | Runs. |
| `benchmarks/browser/1885s-run-steps.js` | Browser steps for the full benchmark Run, plus an **untested** route-export helper (step 7). | Steps 1–6 were used on 2026-11-26. |

## 7. Next work, in order

### Step 0: wire B into the Run (DONE 2026-11-26)
Built as planned below, with these choices:
- Risers: spans are measured along plan length (running horizontal distance) instead of splitting the route. A vertical leg has zero span length, so its weight lands at the joint and a support on it acts there. No threshold is needed; sloped lines scale by cos(slope).
- A route with fewer than two bearing supports keeps the V2 bookkeeping. A route that cannot be resolved falls back to V2 with `CONTINUOUS_SPAN_UNRESOLVED_TRIBUTARY_FALLBACK`.
- AUTO now picks B wherever it used to pick V2. Option A was not wired (it misses 90 %).

The original plan, for reference:
In `support-load-distribution-v3.js`, `calculateRoute()`:
1. **Pass 1:** collect each qualified entity's load. A pipe becomes `{ startMm, endMm, forceN }` from its chainage row; everything else becomes `{ chainageMm: application.chainageMm, forceN }`. Keep `entity`, `mass` and `application` with each load.
2. **Solve** once per route and case: `solveContinuousSpan({ supports: routeExecution.supports, loads, method })`.
3. **Pass 2:** for each load, turn `result.contributions[i].reactionsBySiteId` into an `accounting` object of the same shape `recordContribution` expects:
   - `allocations[{ siteId, chainageMm, verticalForceN }]`
   - `boundaryTransfers: []`: with B, overhang moments are resolved by the spans
   - `unallocated`: only when a route has no support
   - `disposition`, e.g. `'CONTINUOUS_SPAN_RESOLVED'`
4. Lift-off: record an exception per released site (e.g. `SUPPORT_LIFTOFF_RELEASED`). A route left with one active support (`SINGLE_SUPPORT_MOMENT_UNRESOLVED`) falls back to today's V2 boundary-transfer path.
5. Branch transfer: unchanged. A virtual support is just another support, and the host gets the point load.
6. Register the method in `empirical-method-registry.js`, e.g. `CONTINUOUS_SPAN_THREE_MOMENT_V1`, `VERTICAL_SCREENING_RESULT`. Select it via `configuration` next to V2/V3_COG, keeping V2 selectable for comparison.
7. **Known limitation to handle:** chainage is unfolded along the route.
   - Horizontal elbows are fine for vertical bending, which is the same assumption as the beam check.
   - Vertical risers are not bending spans. A riser's weight goes axially to the support below it. Detect legs whose axis is mostly vertical (edge start/end Δz) and split the route into horizontal groups there. Treat a riser as a point load at its base, or the support on it takes its weight.
   - Different pipe sizes on one route are treated as uniform EI. Per-span EI is a possible extension (three-moment with L/I terms).
8. **Tests:**
   - Update `tests/support-load-branch-transfer.test.mjs` expectations if needed (a 2-support host is unchanged).
   - Add an end-to-end golden test on B2 numbers.
   - Re-run the browser benchmark: equilibrium must still pass and coverage stay at 100 %.

### Steps 1–7: guide and line stop loads
These follow [docs/guide-line-stop-load-plan.md](docs/guide-line-stop-load-plan.md):
1. restraint table: **done 2026-11-26** (`src/workspace/support-sites/support-restraint-table.js`, `node benchmarks/checks/1885s-restraint-table.mjs`); **in-app review screen done 2026-11-28** (Load Calc → Restraints tab; type picker for blank-type supports saves `topology.supportTypeOverridesByTag`)
2. legs and free growth: **legs done 2026-11-27** (`src/workspace/routes/route-legs.js`); free growth waits for real temperatures (reuse `createNonFeaThermalFreeMovementBasis` in `src/core/non-fea-engineering-foundation/thermal-free-movement.js`)
3. friction (ACCURATE): **design friction μ × N_OPE done 2026-11-27** (`src/workspace/support-sites/support-friction-loads.js`, shown in the Results OPE table via `currentFrictionLoads()` in `load-calc-consumer-controller.js`); movement-based friction needs free growth and neutral points
4. line stop axial: **friction part done 2026-11-27** (`src/workspace/support-sites/support-line-stop-loads.js`, Results page under the OPE table; design = larger side). **Thermal push done 2026-11-28** (`support-line-stop-thermal.js`, SCREENING; shared ground `thermal-bending-context.js`): lower bounds for every 1885S stop; upper bounds open where a side runs to a line end or past an unguided elbow into more legs; "if the line end is fixed" findings
Expansion coefficient: **placeholder table by material and temperature** (`thermoMechanicalBasis.thermalExpansionTable`, template `project-data/thermal-expansion-table-template.csv`, converter `benchmarks/checks/expansion-table-from-csv.mjs`); empty and unapproved until the owner sends values, so `materialElasticProperties` (1.17×10⁻⁵) applies.
Line temperatures: **from the Line List master since 2026-11-27** (`src/workspace/support-sites/line-list-temperatures.js`; T2 operating, per Service + Line number; Project Data per-line values win). 1885S steam lines: 309 °C operating, 325 °C design.
5. guide lateral (SCREENING bounds): **done 2026-11-27** (`src/workspace/support-sites/support-guide-lateral-loads.js`, Results page). 0 on 1885S until line temperatures are given; the too-close flag needs guide capacities (`restraintPolicy.guideLateralCapacityN`)
6. optional wind/seismic
7. tests and cross-check against `src/core/empirical-piping-mechanics/thermal-restraint-compatibility.js` on simple L and Z cases

The repo also registers `EMPIRICAL_RESTRAINT_NETWORK_V1/V2` (guide/line stop thermal screening), but has only topology eligibility for them in `src/core/non-fea-analysis-plan/topology-eligibility.js`, no runtime.

### Other Phase 1 items still open
- ~~"Load sample project" button~~ Done 2026-11-28 ("Sample 1885S", see section 0).
- ~~Gate Run on Input Check, with a plain-language message.~~ Done 2026-11-28 ("Blocked: N issues — open Input Check"; see ROADMAP Phase 1 step 4).
- ~~End-to-end golden-number test (ROADMAP L11)~~ Done 2026-11-28 (`npm run test:e2e`).
- ~~Map PS-12297 (SREF FT17-7.6-PMP) to a support family.~~ Owner set it to REST, 2026-11-26.
- Confirm the 697 kg instrument `=1006649732/51250` with the owner.

## 8. Open questions for the owner
1. ~~Approve Option B as empirical?~~ Approved 2026-11-26.
2. ~~Operating temperatures per line.~~ From the Line List T2 since 2026-11-27 (309 °C steam lines).
3. ~~Real insulation thickness per line.~~ From the Line List since 2026-11-27 (0 mm only where it gives none).
4. Which supports have PTFE slide plates (μ 0.1, versus 0.3 default)? (Blank support types: resolved 2026-11-26.)
5. ~~Wind/seismic g-factors, if wanted.~~ Skipped by the owner 2026-11-30.
6. A CAESAR II (or other) result for 1885S, to measure the 90 % target for real. Owner agreed 2026-11-30; file to come.
7. The filled expansion table, and what holds each of the 5 open line ends (3 model boundaries, 2 open ends; 4 line stops run to one of them on the client Line List): "later" (owner, 2026-11-30). Both are entered in the app (phase 1).

## 9. Gotchas
- **Agent tooling:**
  - Agent browser JS tools time out at about 45 s. Split the flow; the Run itself takes about 38 s.
  - On Windows, bash heredocs mangle `\b` and apostrophes. Write scripts to a file and run them.
  - Windows PowerShell 5 `Set-Content -Encoding utf8` writes a byte-order mark; use the editor or Node to write source files.
  - The browser JS steps run in the dev server, so a page can `await import('/src/...')` an app module (used to recompute V2 next to B in one Run).
- **Benchmark data:**
  - `Sjson.json` must stay LF. CRLF changes its hash and makes Project Data look stale.
  - Project Data writes `kg/m³` but fields use `kg/m3`; `canonicalUnit()` in the configured-default overlay reconciles them.
- **Code behaviour:**
  - The `w10.3` attachment contract expects `AMBIGUOUS` when there is no order evidence. Keep that when touching `attachment-resolution-helpers.js`.
  - Pipes were already spread along their length in V2. The earlier "lumped at midpoint" finding was wrong.
- **Owner preference:** the owner works over Remote Control. End each turn with a plain question and its choices written as text, using plain language and few internal codes.
