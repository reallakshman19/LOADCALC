# LOADCALC: specification for a new agent

Written 2026-11-30; updated 2026-12-04 for phases 1–3 (owner inputs, accuracy check, support load schedule) and the 3D line-end picker. This is the one document a new agent or engineer needs to pick up the work. It describes what the app does today, how the code is laid out, the rules it must keep, the methods and formulas, how to test it, and what comes next.

Read it whole once, then keep it open. Other documents, by need:
- [docs/handover-report-2026-12-04.md](handover-report-2026-12-04.md): where everything stands, in one place.
- [docs/next-5-coding-steps.md](next-5-coding-steps.md): the next five coding steps.
- [HANDOVER.md](../HANDOVER.md): checkpoint log and the owner decision table (section 2).
- [ROADMAP.md](../ROADMAP.md): history of each piece with its 1885S numbers; the results table.
- [docs/guide-line-stop-load-plan.md](guide-line-stop-load-plan.md): the horizontal-load method plan and its build order.
- [docs/support-load-schedule-columns.md](support-load-schedule-columns.md): the schedule columns the owner approved.
- [docs/next-3-phases-plan.md](next-3-phases-plan.md): the previous plan (phases 1–3, done).

---

## 1. What the app is

LOADCALC is a Vite + vanilla JavaScript web app (no framework) with two parts:
- **Load Calc:** empirical (non-FEA) pipe support loads for a piping model.
  - Vertical loads for EMPTY, OPE and HYD.
  - Friction at sliding supports, with its direction from where the pipe moves.
  - Line stop axial loads and guide lateral loads.
- **3D Edit:** a 3D viewer and editor of the same model. It shows the topology, the supports and restraints, the loads, and the pipe continuity points, and offers Topo fix (gap fixes).

The user is a piping engineer. The benchmark model is **1885S** (`public/fixtures/Sjson.json`, also `public/Sjson.json` and `benchmarks/Sjson.json`):
- 279 entities, 43 pipes, 139 support parts, 36 support sites.
- 5 lines: S8810101, S8810103, S8810111, S8810112, S8811951.

- **Repo:** https://github.com/reallakshman19/LOADCALC, branch `main`. It is public, with no LICENSE (owner decision).
- **CI:** `.github/workflows/ci.yml` runs `npm ci`, `npm audit --audit-level=high`, lint, `npm test` and `npm run build` on every push to main and on every PR.

## 2. Owner rules (fixed; do not re-ask or reverse)

1. Load Calc stays **EMPIRICAL**.
   - No beam solver, and no FE or stiffness solve of the whole system: that is LFEA scope.
   - Do not wire `src/core/vertical-beam-solver`.
   - Hand methods per route or run are allowed, for example three-moment, guided cantilever, or friction balance.
2. **Target:** each support's vertical load within about 10 % of a stiffness-based reference.
3. **Labels:**
   - Weight and friction results are labelled **ACCURATE**.
   - Thermal restraint results (guide or line stop bending, the thermal push) are **SCREENING** bounds only.
   - Movement in mm is an **ESTIMATE** until the expansion table is filled.
4. **SAMPLE ASSUMPTIONS stay labelled as such.** These are:
   - the 5 placeholder fitting weights;
   - the 0 mm insulation default;
   - the 1000 kg/m³ fluid density fallback.
   The Results page lists them at the top (`sample-project/sample-assumption-notice.js`).
5. **Never commit client documents or secrets.**
   - The client Line List `public/fixtures/AML-*.xlsx` is local only and excluded in `.git/info/exclude`.
   - Keep the owner's personal details out of commits and external requests.
6. Repo stays public with no LICENSE.
7. **Push only when the owner says yes.** Commit messages end with the co-author line that the session's tooling gives.
8. **Number changes need the owner's approval first.** Changing a result that `tests/e2e/expected-1885s.mjs` pins needs these steps:
   1. Make a before/after table (as in `docs/continuity-before-after-1885s.md`).
   2. Stop and show it to the owner.
   3. Only after their yes, update the expected values, with the reason recorded in ROADMAP.
9. **Skipped by the owner on 2026-11-30:** wind/seismic g-factor loads. Do not build them unless asked again.

The full dated decision table is HANDOVER section 2.

## 3. Working with the owner

- The owner is a piping engineer, often on a phone over Remote Control. Write plain, short words, and leave out internal codes and file paths unless they help.
- End every turn with three things:
  - what you did;
  - what failed or is unverified;
  - ONE question with its choices written out as text.
- Hand-check numbers on a small case before trusting them, and quote the hand check, for example "1.17e-5 × 288 × 7,678 = 25.9 mm".
- Report test failures honestly, with the output. If you said something wrong, correct it plainly.
- Commit in small steps, one per piece of work, each with a clear message.

## 4. Set up, run, test

```
npm install                  # npm cache may point at a missing drive: add --cache <dir> if needed
npm run dev                  # http://localhost:5173 (the owner's own tab; do not clear its storage)
npx vite --port 5180 --strictPort   # second dev server for agent browser checks
npm test                     # node scripts/run-tests.mjs: unit tests + scripts/check-manifest.json checks
npm run test:e2e             # only the 1885S end-to-end files
npm run lint                 # must be 0 errors (about 41 known no-unused-vars warnings)
npm run build
```

**Agent browser check flow** (built-in browser pane on port 5180). The pane is slow when hidden, so run one step per script call and keep each call under 45 s:
1. Clear storage: `localStorage.clear()`, delete IndexedDB `MasterDataDB`, then reload.
2. Click `[data-action="load-sample-project"]` (Sample 1885S). Wait about 25 s.
3. Open step 2, Check Topology. For each `select[data-load-calc-topology-skip-reason]`, choose a reason and click its `[data-load-calc-topology-skip]`. The sample has 2 dead ends; the Sample button does not skip them.
4. Open step 7 and click `[data-load-calc-run]`. Step 8 should then show "Results Current".
5. 3D Edit: `[data-action="switch-viewport-tab"][data-tab="topology-edit"]`. Turn on "Show loads on 3D" with `[data-support-load-labels-toggle]`.
6. Evidence is in data attributes. On the label layer `[data-role="topology-edit-support-load-labels"]`: `labelSites`, `sitesMatchingPickPoint`. On the 3D fidelity element: `topologyEditSupportAnchorCount`.

**Client Line List runs** are local only. Upload it in Master Data in place of the sample CSV. In Node, call `runHeadless1885S({ lineListPath: 'public/fixtures/<name>.xlsx' })` with a path relative to the repo.

**Pushing** (when the plain push asks for a password): use the signed-in GitHub CLI as credential helper:
```
git -c credential.helper= -c "credential.helper=!'<path to gh>' auth git-credential" -c credential.username= push origin <branch>
gh run watch <run id> -R reallakshman19/LOADCALC --exit-status
```

## 5. The user flow (Load Calc, 9 steps)

| Step | Screen | What it does | Gate |
| --- | --- | --- | --- |
| 1 | Import | Loads SJSON (or the Sample 1885S button: model, bundled masters, sample Line List, accepted proposals, clear-winner fitting weights, 5 SAMPLE ASSUMPTION weights) | — |
| 2 | Check Topology | Canonical topology findings plus **Pipe continuity** (what the Run uses). Problems must be fixed or skipped (reason required). The **line-end review** asks what holds each open line end (Fixed / Free / Continues); the 3D "Pipe continuity" panel offers the same picker | Continuity problems block the Run |
| 3 | Calculation Defaults | Project Data defaults (product defaults written on first open; the seal writes them first so a Run never goes stale from this). The **expansion table** card: upload a CSV, preview, approve | — |
| 4 | Master Data | Line List, piping class, component weights; proposals are reviewed, never silently written | — |
| 5 | Enrichment & Overrides | Accept or override proposed values per component | — |
| 6 | Input Check | Seals the common input (`non-fea-common-checker`). Each issue shows as a plain sentence with one button; the codes are under "Details for checking" (6.9) | Run blocked on issues (a stale seal is not one: Run seals again) |
| 7 | Run | `EngineeringModelController.calculateCurrentCommonInput` | Refuses with `CONTINUITY_NOT_CLEAR` / `CONTINUITY_NOT_AVAILABLE` / `CONTINUITY_CHECK_FAILED` or input issues |
| 8 | Results | Vertical per case, friction, line stops, guides, pipe movement; Restraints tab; SAMPLE ASSUMPTION box; the **Support load schedule** card (CSV, XLSX, printable page) | Results go "Out of date" when inputs change; the schedule exports refuse an out-of-date Run or open continuity |
| 9 | Accuracy | Compares each support's vertical load with a stiffness reference the owner uploads (e.g. CAESAR II), within the target % | Needs a current Run; saving its settings never puts the Run out of date |

Load Calc tabs also include Restraints (the restraint table review with a type picker for blank-type supports, and the **guide capacity** card), Load Cases, Methods, Evidence, Seal & Export and Model / 3D.

## 6. Pipeline: what the Run executes, module by module

```
SJSON ─► dataset-adapter ─► shared piping model ─► piping topology graph
      ─► support attachments (core/support-restraints) ─► support-site model
      ─► route partition (branch routes, exact ports)
      ─► continuity model (types every route end; joins; branch-offs; line ends)
      ─► common input seal (Input Check)
      ─► Run: mass projection ─► support-load distribution v3 (Option B on joined routes)
      ─► horizontal results (restraint table, friction, legs/runs, line stops,
         thermal push, guides, movement friction)
      ─► views: Results page, 3D Support loads panel, 3D kN labels, right panel
      ─► after the Run, from the same results (never part of it):
         support load schedule and its exports (6.7); accuracy check (6.6)
```

### 6.1 Dataset, topology, supports
- `src/workspace/dataset-adapter.js` (`normalizeWorkspaceDataset`) and `src/core/shared-piping-model/adapters/workspace-dataset-to-shared.js`. The length unit is read from POSI text when none is declared.
- `src/core/piping-topology/` (`buildPipingPortTopologyGraph`).
- `src/core/support-restraints/`:
  - `buildSupportAttachmentModel`, with resolution stages: explicit port, explicit component, source relation, then geometric.
  - `attachment-geometry.js` projects onto straight components.
  - Contract: `w10.3` expects `AMBIGUOUS` when there is no order evidence.
- **Support sites** (`src/workspace/support-sites/support-site-model.js`, `buildSupportSiteModel(dataset, profile)`):
  - Members are grouped by **tag + position** within `topology.supportSiteGroupingToleranceMm`.
  - `siteId = support-site:<x|y|z>`; `positionMm` is the source POS on the pipe.
  - Blank source types take `topology.supportTypeOverridesByTag`, where NONE means not a support.
  - The Run uses this, and only this, for support positions.

### 6.2 Routes and continuity
- **Route partition** (`routes/route-partition-model.js`, `buildRoutePartitionModel`):
  - Branch-scoped routes with chainage; exact ports (1885S port tolerance 1 mm).
  - `attachPointOnlyRoutes` attaches zero-length branches to their host.
  - Route fields: `routeId`, `branchId`, `lineKey`, `status`, `entityChainages[{entityId, startMm, endMm, sourceStartChainageMm, sourceEndChainageMm}]`. Edges are `{entityId, entityType, startMm, endMm, lengthMm, lineKey, branchId, pointComponent, topologyCarrier, source}`.
- **Continuity model** (`routes/continuity-model.js`, `buildContinuityModel({dataset, routePartitionModel, supportSiteModel, profile})`):
  - Gives every degree-1 route end exactly one type, from the geometry checked against the branch head and tail references (HREF / TREF at HPOS / TPOS; side match 25 mm).
  - **Label types:** JOINT, BRANCH_OFF (its tee or olet within 1.5 × host bore + 50 mm), MODEL_BOUNDARY, CLOSED_END.
  - **Problem types** (block the Run): BROKEN_PIPE, BROKEN_JOINT, GAP (searched within max(300 mm, 2 × bore)), BRANCH_NOT_AT_TEE, DEAD_END, NO_SUPPORT, CHECK.
  - The count must balance (2 × routes) or the check fails closed with CONTINUITY_CHECK_INCOMPLETE.
  - Each point has a `fingerprint` (semantic hash of type, ends and reference); a Skip binds to it.
  - **Outputs:** `points`, `joints`, `branchOffs`, `lineEnds` (per joined route, START and END kind: FREE, NOZZLE, BOUNDARY, BRANCH_OFF, DEAD_END, UNKNOWN), `joinedRoutePartitionModel`, `semanticHash`.
  - **Joined routes** chain member routes end to end (chainage offset, reversed where needed). Fields: `memberRouteIds`, `memberReversed`, `branchIds`, `lineKeys`, `joints`. The id is `<first routeId>+<n-1>`.
- **Live continuity:** `routes/current-continuity.js` (`currentContinuity()`, cached; state READY / NOT_AVAILABLE / FAILED).
- **Run gate:** `routes/continuity-run-gate.js` (`continuityRunGate`, `continuityRunRefusal`), called first in `EngineeringModelController.calculateCurrentCommonInput`. `engineering-model-controller.js` must stay at most 300 lines (a check enforces it).
- **Switches:** `routes/continuity-run-joins.js`; both are on (vertical joins, and horizontal follows joins).
- **Skip records:** `topology-edit/topology-edit-finding-review-store.js` (match by fingerprint; `skippedFingerprints(datasetId)`).
- **Skip reasons:** `routes/continuity-review-words.js`: OPEN_END_IS_CORRECT, CONNECTS_TO_EQUIPMENT, KEEP_AS_SEPARATE_PIECES, KNOWN_SOURCE_DATA_LIMITATION, ACCEPTED_FOR_CURRENT_CALCULATION.
- **Topo fix:** `topology-edit/topology-edit-continuity-fix.js`.
  - A gap of 6 mm or less with agreeing references gets Auto-fix: a certified `MOVE_NODE` draft of the end on the longer part. The user commits it.
  - Anything else gets "Fix in 3D", with both ends selected.
- **Line-end conditions** (owner input; phase 1, 2026-12-03; 3D picker 2026-12-04):
  - Project Data `topology.lineEndConditions`: `{ "<key>": "FIXED" | "FREE" | "CONTINUES" }`. Unset keeps the end unknown (the behaviour before phase 1).
  - The key is `branchId|HEAD or TAIL|x,y,z`, the end position rounded to 1 mm (`lineEndKey` in `routes/line-end-conditions.js`). It survives a reload; a saved key that matches no line end any more is listed as "not found", never dropped.
  - Asked only for ends the model cannot classify: BOUNDARY, NOZZLE, DEAD_END, UNKNOWN. 1885S has 5 (3 model boundaries, 2 open ends).
  - Two pickers, one save: Check Topology (`routes/line-end-review-view.js`) and the 3D "Pipe continuity" panel (select a line end; `viewport-productivity/topology-edit-continuity-runtime.js`). Both call `saveLineEndPicks` in `routes/line-end-save.js`, which writes the value as an approved owner decision with a dated locator. Like any Project Data write, it puts the Run out of date.
  - Used by the thermal push and movement friction (6.4) through `applyLineEndConditions`.

### 6.3 Run (vertical, ACCURATE)
- `engineering-model-controller.js` → `engineering-loads/current-common-input-empirical-support-load-execution.js`. This file checks the sealed route-model hash, then builds the continuity model and runs on `joinedRoutePartitionModel` plus the branch-offs. The execution record keeps a `continuity` block.
- `engineering-loads/current-common-input-empirical-mass-projection.js` gives masses and the CoG fallback.
- `engineering-loads/support-load-distribution-v3.js` uses method `CONTINUOUS_SPAN_THREE_MOMENT_V1` (Option B, AUTO default); V2 and V3_COG stay selectable.
  - Pass 1 collects each entity's load. Pipes are `{startMm, endMm, forceN}`; others are `{chainageMm, forceN}`.
  - `solveContinuousSpan` (`src/core/empirical-continuous-span/index.js`) runs once per route and case, along **plan length** (so a riser has zero span length and its weight lands at the joint). It uses an exact uniform-load integration, an active set for lift-off and re-contact, and per-load contributions.
  - Branch-offs: `attachContinuityBranchTransfers` adds a **two-way** virtual support at the branch end; its reaction becomes a point load on the header at the fitting.
    - `transferOrder` sorts routes topologically, branches before their host. A loop gives BRANCH_TRANSFER_LOOP.
    - Lift-off never releases a two-way support.
  - `recordContribution` writes the per-entity audit ledger. `equilibriumCheck` and `completenessAudit` must pass.
- **Method registry:** `engineering-loads/empirical-method-registry.js`. Adding a method also needs bindings in `core/non-fea-method-consumption`, `core/non-fea-engineering-foundation/handoff.js`, the contracts and Project Data (HANDOVER section 5.8).

### 6.4 Horizontal results (`support-sites/horizontal-load-results.js`, pure)
`buildHorizontalLoadResults({ distribution, profile, supportSiteModel, routePartitionModel, lineRows, commonInputSnapshot, lineEnds })` is called by:
- `currentFrictionLoads()` in `load-calc-consumer-controller.js` (Results page);
- `currentHorizontalLoads()` in `engineering-loads/current-support-loads.js` (3D panel and right panel), on the joined routes with `lineEnds`.

A failure in a thermal part hides only that part, with a console warning.

| Piece | File | Label | Method |
| --- | --- | --- | --- |
| Restraint table | `support-restraint-table.js` | data | Per site: functions (REST, GUIDE, LINESTOP, ANCHOR), what it restrains (vertical one-way or both, axial, lateral), friction directions, μ, gap, and the pipe at the site (`routeId, entityId, chainageMm, axis, lateral, orientation`). Unknown function → BLOCKED (never silently a REST). |
| Line temperatures | `line-list-temperatures.js` | input | The Line List T2 per Service + Line number, where Project Data sets none for the line (a view; Project Data unchanged). |
| Expansion coefficient | `thermal-expansion-table.js` | input | The approved table `thermoMechanicalBasis.thermalExpansionTable` (material × temperature, mean from installation). Empty placeholder now, so `materialElasticProperties` α = 1.17×10⁻⁵ applies. Filled from the Calculation Defaults card (`project-data/thermal-expansion-table-view.js`, parser `parseThermalExpansionCsv`): a wrong unit is refused with a hint and never rescaled; values outside 0.8–2.0×10⁻⁵ warn. |
| Design friction | `support-friction-loads.js` | ACCURATE | μ·N_OPE in each free horizontal direction (the most in any one direction). |
| Legs, axial runs | `routes/route-legs.js` | data | Straight legs between direction changes; BEND legs kept; axial runs join legs through offsets of at most `topology.legOffsetMaxAngleDeg` (30° for 1885S). |
| Line stop axial, friction part | `support-line-stop-loads.js` | ACCURATE | Per side, Σ axial μN up to the run end or next stop; design = larger side, net = |difference|; two stops on one run → design finding (E·A·α·ΔT). |
| Line stop thermal push | `support-line-stop-thermal.js` (+ `thermal-bending-context.js`) | SCREENING | Per side, friction + push from the run past the elbow. A guide there gives 3EIδ/L³ to 12EIδ/L³; no guide gives a lower bound only (upper open); a free line end gives no push; an unknown line end is named; "if the line end is fixed" findings. With the owner's line-end condition: FIXED past an unguided elbow becomes the upper bound, FIXED straight ahead gives the finding GROWTH_BLOCKED_TO_FIXED_LINE_END, FREE gives no push, CONTINUES stays unknown. |
| Guide lateral | `support-guide-lateral-loads.js` | SCREENING | Guided cantilever at the first guide from an elbow: lower 3EIΔ/L³, upper 12EIΔ/L³, Δ = α·ΔT·L_growth·(sideways part); the too-close flag needs `restraintPolicy.guideLateralCapacityN`, entered in kN on the Restraints tab card (`support-sites/guide-capacity-review-view.js`) and saved in N. |
| **Movement-based friction** | `support-movement-friction.js` | ACCURATE (movement mm: ESTIMATE) | Fixed point per run: its stop, or the friction neutral point; u = α·ΔT·(x − x_fixed); friction μN against u where it slides, 0 at the fixed point, the balancing part at a neutral support; Σ friction + stop forces = 0. A FIXED line end is a fixed point; a stop plus a FIXED end on one run gives a two-fixed-point finding. |

**Result row shapes** (stable; tests read them):
- **Friction row:** `{siteId, tags, code, status, normalForceN, mu, directions, designFrictionN, axialMaxN, lateralMaxN, axis, lateral, movementBasedFrictionN}`.
- **Line stop row:** `{siteId, tags, code, routeId, chainageMm, status, legId, leg, sides[{towards, status, boundary, supports, frictionN}], designAxialN, netAxialN, findings}`.
- **Movement row:** `{siteId, tags, code, runId, status, chainageMm, basis (FROM_STOP | FROM_NEUTRAL_POINT | NEUTRAL_SUPPORT | BETWEEN_STOPS | NO_FRICTION_ON_RUN), fixedSiteId, movementMm, slides, designAxialFrictionN, movementBasedFrictionN, frictionAlongAxisN}`. Stops have `status: AXIAL_STOP, stopForceAlongAxisN`.
- **Movement run:** `{runId, routeId, lineKey, axis, deltaTC, thermalExpansionPerC, fixedPoint, stopForces[{siteId, alongAxisN, netN}], equilibriumResidualN, ends[{towards, kind, mayBeHeld}], siteIds}`.

### 6.5 Views
- **Results:** `load-calc-consumer-view.js`.
  - `caseMarkup`: the per-case table, with friction columns in OPE.
  - `lineStopMarkup`, `guideMarkup`, `movementMarkup`.
  - `force()` keeps the exact N in `data-force-n`.
- **Summary per support** (pure, shared): `engineering-loads/support-load-summary.js` (`supportLoadSummary`, `supportLoadLabels`, `plainStatus`).
- **3D Edit:**
  - Support loads panel: `viewport-productivity/topology-edit-support-loads-runtime.js`.
  - kN labels: `topology-edit/topology-edit-support-load-labels.js`. They are placed at the Run's site position; shared label maths is in `topology-edit-point-labels.js`.
  - Continuity labels and panel: `topology-edit/topology-edit-continuity-labels.js`, `viewport-productivity/topology-edit-continuity-runtime.js`. Inside Load Calc the panel's source is `LoadCalcConsumerController.continuitySourceFor3D()`: the same check, Skip path and line-end save as Check Topology. Each line-end row shows its saved value; the selected one shows the picker.
- **3D support markers:** `topology-edit/topology-edit-sjson-restraint-projection.js` groups support parts for drawing. MDSSREF / MDSGUIDEREF / PREV-NAME references are followed only between parts at the same 0.001 mm position (fixed 2026-11-30; copied references had pulled 30 parts into far markers).
- **Browser API for checks:** `AnalysisWorkspace.getEngineeringSupportLoadDistribution()`, `getRoutePartitionModel()`, `getSnapshot()`.

### 6.6 Accuracy check (Load Calc step 9; phase 2, 2026-12-03)
Code in `src/workspace/accuracy/`. It reads the Run's results and changes no load.
- `reference-import.js`, `parseReferenceCsv`: a generic CSV with tag or node, case, FX/FY/FZ in N or kN, and optional X/Y/Z in mm or m.
  - A `# vertical: Y|Z` line is required. `# sign: down-negative` (CAESAR II) is the default.
  - A Y-up file's positions are turned to Z-up (x = X, y = −Z, z = Y).
  - Rows it cannot read are listed with their line numbers, never skipped silently.
  - A CAESAR II restraint-summary layout is added once the owner's file arrives.
- `reference-mapping.js`: a unique tag maps as it is; otherwise the nearest support within max(1 mm, grouping tolerance) is proposed and compared only after the owner approves it. Load cases map by name or by a saved choice.
- `accuracy-comparison.js`, `compareWithReference`:
  - allowed difference = target % × max(|reference|, floor); target 10 %, floor 500 N (placeholder until the owner sets it);
  - several points on one support are added together;
  - the headline counts only `CONTINUOUS_SPAN_THREE_MOMENT_V1` (ACCURATE); other methods are SCREENING and not counted;
  - it gives the worst 5, a total-weight check, unmapped points and supports with no reference. Horizontal loads are not compared.
- `accuracy-settings-store.js`: localStorage key `loadcalc.accuracy-settings.v1` (target, floor, mappings, dated log). **Not Project Data**: Project Data is sealed into the Run, so saving there would put the Run out of date. The reference file stays in memory only.

### 6.7 Support load schedule and exports (Results page; phase 3, 2026-12-03)
- `src/workspace/report/support-load-schedule.js`, `buildSupportLoadSchedule`: one row per support from the same Run results as the Results page.
  - `SCHEDULE_COLUMNS`: 23 columns in the owner-approved order ([support-load-schedule-columns.md](support-load-schedule-columns.md)). Loads are exported in kN.
  - Header: method, Run id, hashes, Current / Out of date.
  - It also carries the continuity skips with reasons, every SAMPLE ASSUMPTION (per support too), the not-a-support items, totals and notes.
  - SCREENING and ESTIMATE values never go in a design-load column. Friction is from OPE until the owner picks the case.
- `src/workspace/report/support-load-schedule-export.js`:
  - `scheduleCsv`: `#` header lines, then one header row; kN unrounded (N / 1000 exactly). `readScheduleCsv` reads it back.
  - `scheduleWorkbook`: XLSX sheets "Schedule", "Assumptions and skips", "Run and notes".
  - `schedulePrintHtml`: A3 landscape, 0.1 kN.
  - Every export throws `ScheduleExportBlockedError` for a blocked schedule (out-of-date Run, or open continuity). The Results card disables its three buttons and gives the reasons.
- Print it in Node: `node benchmarks/checks/1885s-support-load-schedule.mjs --sample`.

### 6.8 Project file: save and reopen (next-5 step 2, 2026-12-04)
- "Save project" and "Open project" in the Dataset Tree toolbar (`project-file/project-file-toolbar.js`). Save lists what the file holds before the download.
- Format `loadcalc-project.v1` (`project-file/project-file-format.js`, pure): seven sections, each with its own check hash:
  - `model`: the model file exactly as read (UTF-8 text, or base64), its SHA-256 and dataset id. The bytes come from `project-file/dataset-source.js`, which the dataset controller fills on every load.
  - `masters`: the Line List as accepted (normalised) rows only, never its source rows or file; the bundled piping class, weight and material map by source hash plus a hash of their accepted rows.
  - `projectData` (profile and origin), `acceptedValues` (the enrichment sidecar), `continuityReview` (this model's Check Topology receipts and the gap limit), `inputCheckSettings`, `accuracySettings`.
  - No Run results. Pending proposals are not saved (Save warns).
- Save refuses: no model; a model with 3D edits; the model bytes not in memory (page reloaded); a non-bundled piping class, weight or material map master.
- Open (`project-file-open.js`) checks everything first and changes nothing if any check fails: section hashes, the model SHA-256 and dataset id, each bundled master rebuilt from the app's own copy to the same hash, Project Data, the sidecar hash, every review receipt's own hash. Then it restores through each store's public functions (`restoreProfile`, `importAcceptedSidecar`, `configure`, `importDatasetReview`, `replace`) and checks again after the app's automatic steps.
- Gotcha: the master auto-map and normalisers add derived columns (e.g. `convertedBore`) to the source rows they read, so fresh bundled rows are auto-mapped before they are normalised on Open.
- The sealed input hash changes after Open, because the seal records its time; the sealed content and the schedule rows do not.

### 6.9 Step states and guidance (next-5 step 3, 2026-12-04)
- **One source for the step states:** `workflow/step-states.js` (pure). `buildStepStates({ readiness, runState, accuracyReferenceLoaded })` takes the controller's `createWorkflowReadiness(...)` and returns the 9 steps, each with:
  - `state`: done / next / blocked / waiting;
  - `count`, the bar text (`status`) and one `sentence`.
- How the states are set:
  - The first step not done is the only "next".
  - A later step that is not done is "blocked" if it has items of its own, else "waiting".
  - A waiting step's sentence says what it waits for.
- What reads it:
  - the step bar (`applyStepStates` in `load-calc-current-system-view.js`, and `workflowStep` in the legacy view);
  - the page heading (`stepHeadingMarkup`, "Step N · Label: sentence");
  - the Run page's gates pill.
  - The controller refreshes all three after the Input Check page evaluates (`refreshStepStatesOnPage`).
- **Which Input Check rows are input problems:** `workflow/input-check-issues.js`. A stale seal (scope COMMON_INPUT or H_SEAL_EXPORT) is not one, because Run seals the input again. The bar, the heading and the page's "issues need attention" count all use this one rule.
- **Guidance in place of codes:** `workflow/guidance-messages.js` (pure). `GUIDANCE` maps each blocker code to a sentence with its count ("43 pipes have no Line List entry.") and one button (`GUIDANCE_ACTIONS`). Other rules:
  - Every seal row shares one message.
  - A code not in the table gets `FALLBACK_GUIDANCE`, never the bare code.
  - Codes, scopes and the longer technical notes go under a "Details for checking" fold (`detailsForCheckingMarkup`).
- Where the guidance is used:
  - On the Input Check page: the quick-fix strip, each cause and the header hint. The header buttons go to the same pages.
  - The "Generate proposals" failure in Enrichment.
  - The Load Calc header chips (`plainState`).
- Check Topology findings keep their own plain words (`routes/continuity-review-words.js`).
- Still showing ids: the Enrichment ledgers (field ids, authority names, coverage causes) and the Calculation Defaults status and method ids.

### 6.10 3D Edit → Load Calc round trip (next-5 step 4, 2026-12-04)
- **Commit path:** `TopologyEditLifecycleController.commitDraft()` → `prepareTopologyEditWorkspaceCommit` → `applyCanonicalTopologyToWorkspaceEntities` (`topology-edit-source-adapter.js`) → `rebuildWorkspaceDataset` → `WorkspaceState.loadDataset`. The new model hash puts the Run out of date (STALE) and the schedule export refuses it.
- **Writeback rule:** an entity changes only when one of its own nodes moved. Supports translate by their resolved node's displacement; junctions are rewritten only when a node of theirs moved. On 1885S a Move +Z of one pipe node changes exactly 2 entities and no support site.
- **Supports block moves:** `assertNoTopologyEditSupportGeometryDependencies` refuses a MOVE_NODE whose pipes carry a support (code SUPPORT_GEOMETRY_POLICY_REQUIRED). The button is disabled with the reason; a refused command says it in words (`topology-edit-command-words.js`). 125 of 169 nodes can be moved on 1885S.
- **Accepted values after a commit:** the enrichment store keeps the values bound to the old model. `acceptedValuesToRecheck()` in the controller counts them; the step bar makes Enrichment next with "Re-check values", and the button "Re-check accepted values" (`recheckAcceptedValues`) rebinds them by exact match only. The Run refuses until then. Nothing is rebound silently.
- **What changes in the loads:** only on the route of the moved pipe. Moving a 0.05 m longer pipe adds 0.050 m × 2.198 kg/m × g = 1.078 N in EMPTY (1.215 N in OPE and HYD); equilibrium passes.
- **Editable in 3D:** pipe, valve and tee rows (`EDITABLE_TYPES`); other rows say so.
- **Basis chip** (2026-12-05, ROADMAP E1): The 3D Edit view passed `scopeHash: null` (since the first commit), so every model showed "Basis: incomplete" and saved reviews and bookmarks were always INCOMPLETE_BASIS, never CURRENT or STALE. The editor always works on the whole model, so the scope is now "the whole model of this source" (`topologyEditWholeModelScopeHash(sourceHash)` in `viewport-presentation/topology-edit-presentation-contract.js`). The chip (View menu) reads "Basis: current" on 1885S; its hover text (`topologyEditBasisTitle`) names the parts in plain words, or lists what is not known yet. Test: `tests/topology-edit-presentation-basis-scope.test.mjs`.
- **Operation panel words** (2026-12-05): the "Professional operation" capability box shows a status word (Ready, Needs input, Blocked, Not possible yet) and one instruction from `topology-edit/topology-edit-operation-capability-words.js` (e.g. "Select one pipe (click the pipe itself, not a node)."). The status and reason codes stay in `data-capability-status` / `data-capability-reason`, and the planner's message in the hover title.

### 6.11 Line List rows from the model source (next-5 step 5, 2026-12-05)
- **Derivation** (`line-list/derive-from-source.js`, pure): `deriveLineListFromSource({ branchNames })` parses each branch name with `parseSjsonBranchIdentity` and gives one proposal per line key: the columns Line number, Service, Piping class and NPS, each citing the branch name it came from. `MISSING_FROM_SOURCE` (Material, Phase, Density, Insulation thickness, T2) stays blank and is listed. Branches of one line that disagree leave the value blank and list it. Names with no line identity are listed.
- **Review:** `compareWithLineList` sorts proposals into to review (no row), approved (a model row) and covered (an uploaded row, which wins, with its differences on class and size). The panel is `line-list/model-line-list-panel.js` on the Master Data Line List tab.
- **Approve** (`line-list/model-line-list-approval.js`, only on the owner's press): the chosen proposals go through `normalizeLineList` like an uploaded file, are marked `origin: 'MODEL_SOURCE'` with their sources, and are added to the Line List master by `mergeModelRows` (every uploaded row kept). The master gets a new hash and Project Data binds it (`autoBindMasterSources`), so a current Run goes out of date. Uploading or re-mapping a Line List replaces the master: model rows go, and lines still missing are offered again.
- **Labels:** `sampleAssumptionItems` and `sampleAssumptionSources` take `lineRows`. Results lists the lines whose row came from the model, and each schedule row on such a line says "Line List row from the model source for line …".
- **Input Check done rule:** Input Check is done only when the saved report is READY and the live check finds no issue (`validationBlockerCount`), so the bar agrees with the page after a master change.
- **Calculation Defaults names its entries** (2026-12-05): `project-data/project-data-problem-words.js` (pure) turns each Project Data audit row (`currentProjectDataAuditErrors()` in `non-fea-analysis-plan-runtime.js`) into one sentence naming the entry and, for STALE_SOURCE_HASH, the source that changed. The controller passes them as `projectDataProblemTexts`; the step bar and the Calculation Defaults heading append them to "N Calculation Defaults issue(s) to fix".

## 7. Directions, signs, units
- Source frame: +Z is up; lengths in mm, forces in N (the views show kN), temperatures in °C.
- Restraint table directions are relative to the pipe at the site:
  - AXIAL: along the pipe.
  - LATERAL: horizontal and perpendicular to it.
  - VERTICAL: source +Z.
- **Movement:** + along the run's axis, which is the route chainage direction. `frictionAlongAxisN` is signed the same way. A stop's `alongAxisN` is the force the pipe puts on it.

## 8. Project Data used (`project-data/1885s-project-data-profile.json`)
Every entry is `{ value, evidence, approved }`; only approved values are used. Fields: `src/workspace/project-data/project-data-fields.js`.

| Path | 1885S value | Used by |
| --- | --- | --- |
| `topology.portMatchToleranceMm` | 1 | routes, legs, restraint table |
| `topology.supportSiteGroupingToleranceMm` | grouping (PS-12248 merged) | support sites |
| `topology.supportTypeOverridesByTag` | PS-12297 REST; 5 × NONE | sites, restraint table |
| `topology.legOffsetMaxAngleDeg` | 30 | axial runs |
| `topology.lineEndConditions` | `{}` (owner: "later") | thermal push, movement friction |
| `loadCalculation.*` | gravity, densities, insulation, weights, load cases | Run |
| `thermoMechanicalBasis.installationTemperatureC` | 21 | all thermal |
| `thermoMechanicalBasis.operatingTemperaturesC` | `{ DEFAULT: 21 }` (Line List T2 309 °C overrides per line) | all thermal |
| `thermoMechanicalBasis.materialElasticProperties` | E 203,000 MPa, α 1.17×10⁻⁵ | thermal |
| `thermoMechanicalBasis.thermalExpansionTable` | empty, not approved (placeholder); filled from the Calculation Defaults card | thermal, once filled |
| `restraintPolicy.frictionCoefficients` | steel 0.3, PTFE 0.1, DEFAULT 0.3 | friction |
| `restraintPolicy.guideLateralCapacityN` | `{}`; filled from the Restraints tab card | too-close flag |

Project Data is hashed into the Run seal, so any write here puts the Run out of date. Settings that change no load keep their own store (the accuracy settings, 6.6).

## 9. Tests and checks

- **`npm test`** runs every `tests/*.test.mjs` file (node:test, one process per file) and the scripts in `scripts/check-manifest.json`. Expect all to pass: 360/360 on 2026-12-05 (348 on `main` after phase 3, plus the 3D line-end picker file, the project file test, the three step-3 files, the two step-4 files, the two step-5 files, `tests/project-data-problem-words.test.mjs`, `tests/topology-edit-operation-capability-words.test.mjs` and `tests/topology-edit-presentation-basis-scope.test.mjs`). The client Line List e2e file counts as passed when it skips.
- **End-to-end** (`tests/e2e/`, about 6 s per run, no browser): `headless-1885s-run.mjs` drives the app's own controllers in the browser benchmark's order.
  - It runs once per process (singleton stores).
  - It records the Run refusal, then skips the 2 continuity dead ends as a test assumption.
  - Files:
    - `tests/e2e-1885s-sample-line-list.test.mjs` always runs.
    - `tests/e2e-1885s-real-line-list.test.mjs` is skipped when the client file is absent. **CI never runs it.**
  - Hand checks are in `tests/e2e/checks-1885s.mjs`:
    - every weight item is m·g;
    - Σ reactions = applied;
    - friction = μN;
    - each line stop side is Σ its supports' friction;
    - guide bounds follow 3EIΔ/L³ and 12EIΔ/L³;
    - movement u = α·ΔT·(x − x_stop), friction opposes u, each run balances, and a stop takes the line stop net;
    - the Results pane shows the same values with their labels.
  - Expected numbers are in `tests/e2e/expected-1885s.mjs`. Change them only with the owner's yes (rule 8).
- **Continuity tests:**
  - `tests/continuity-model.test.mjs`, plus break tests in `tests/e2e-1885s-continuity.test.mjs`.
  - `tests/e2e-1885s-continuity-joint-equivalence.test.mjs`: a joint joined by the Run gives the same reactions as one drawn branch (within 0.01 N).
- **Owner inputs (phase 1):**
  - `tests/line-end-conditions.test.mjs`: keys, picks, "not found", the shared save.
  - `tests/e2e-1885s-line-end-picker-3d.test.mjs`: on 1885S, both pickers offer the same 5 line ends; a 3D save puts the Run out of date and gives the same Project Data entry as a Check Topology save; a stale key shows "not found" in both and can be cleared from 3D.
  - `tests/thermal-expansion-csv.test.mjs`, `tests/guide-capacity-review.test.mjs`.
  - With nothing entered, every pinned e2e number is unchanged.
- **Accuracy (phase 2):** `tests/accuracy-check.test.mjs`. By hand: `node benchmarks/checks/route-b2-reference.mjs` (B2 beam as a CAESAR-style CSV; all 6 supports within 1 %, a support set 20 % off is flagged) and `benchmarks/checks/1885s-reference-from-run.mjs` (a CSV from the Run itself; `--perturb`, `--untag`).
- **Project file (next-5 step 2):** `tests/e2e-1885s-project-file.test.mjs` on 1885S: Save, clear every store, Open, Run gives the same sealed content and the same schedule CSV apart from its three seal-time lines; a changed model, a newer file and an unknown master version are refused and change nothing.
- **Step states and guidance (next-5 step 3):**
  - `tests/step-states.test.mjs` runs the builder on the empty app and on 1885S: after the Run, before it (continuity open), out of date, and with a fitting weight removed. Each time exactly one step is "next", and each count equals the list on that step's page.
  - `tests/guidance-messages.test.mjs` covers the table and the empty app's Input Check page.
  - `tests/guidance-1885s.test.mjs` walks every code the 1885S flow raises (Input Check rows, "Generate proposals" with values, Project Data or masters cleared, and the Check Topology findings). Each code has a message, and the page shows no code outside its folds (`tests/helpers/guidance-check.mjs`).
  - A new code fails that test until it is added to the table.
- **3D Edit round trip (next-5 step 4):** `tests/e2e-1885s-3d-edit-roundtrip.test.mjs`: a node on supported pipe is refused with 0 edits; Move +Z 100 mm and Commit change only the 2 moved entities, put the Run out of date, block the export and ask to re-check accepted values; after the re-check and Run, the loads change only on that pipe's route and equilibrium passes. Also `tests/topology-edit-support-placement-writeback.test.mjs` (supports move only with their node) and `tests/topology-edit-command-words.test.mjs`.
- **Line List from the model (next-5 step 5):** `tests/line-list-derive-from-source.test.mjs` (the 1885S branch names give the sample Line List's 5 lines; no invented value; disagreeing branches; uploaded rows win; the panel; the labels) and `tests/e2e-1885s-model-line-list.test.mjs` (with the sample Line List nothing is proposed; with none, approving gives every pipe a line, the Run goes out of date, Input Check lists what is left and the bar agrees; loading the Line List again drops the model rows).
- **Schedule (phase 3):** `tests/support-load-schedule.test.mjs`: the columns add up to the Run totals, the CSV round trip matches, the XLSX values equal the CSV values, and a blocked schedule refuses every export.
- **Benchmarks:**
  - `node benchmarks/checks/1885s-results-table.mjs [--sample]` rebuilds the ROADMAP results table; it fails if a column does not add up to the Run.
  - `node benchmarks/continuity-before-after.mjs` and `continuity-horizontal-before-after.mjs [--sample] [--markdown F]`.
  - `node benchmarks/checks/route-b2-empirical-methods.mjs` compares V2, A and B against an independent beam.

## 10. 1885S reference numbers (current)

| Value | Sample Line List | Client Line List |
| --- | --- | --- |
| Applied EMPTY / OPE / HYD | 87.6 / 100.4 / 104.0 kN | 101.4 / 102.5 / 117.8 kN |
| PS-12244 EMPTY / OPE / HYD | 4,254 / 4,297 / 4,566 N | 4,520 / 4,541 / 4,832 N |
| PS-12059 | 2,185 / 3,168 / 3,168 N | 2,931 / 2,996 / 3,913 N |
| Design friction, 26 sliding supports | 23,114 N | 23,682 N |
| Line stop design (friction) | PS-12248 4,464; PS-12060 950; PS-12166 168 | PS-12248 4,674; PS-12060 899; PS-12240 1,415; PS-12166 169 |
| Guides (SCREENING) | 0 (no ΔT) | PS-12268 2,144–8,578; PS-12242 496–1,984; PS-12248 94–375; PS-12169 580–2,322 N |
| Thermal push | lower = upper = friction | 4 stops to an unknown line end; 1 finding (PS-12034 ≈ 114 kN if the line end is fixed) |
| Movement-based friction | 0 (no ΔT) | 13,930 of 15,777 N along the pipe; max movement 25.9 mm (PS-12263) |
| Continuity | 6 joints, 5 branch-offs, 3 boundaries, 2 closed, 2 dead ends | same |
| Line ends to set (owner) | 5: 3 model boundaries, 2 open ends; none set | same |
| Run exceptions | 21 overhang transfers, 5 branch transfers, 0 lift-offs | same |
| Support load schedule | 31 supports; 5 not-a-support items and 2 continuity skips listed | same layout |
| Accuracy, route S8811951/B2 vs an independent beam | all 6 supports within 1 % | — |

## 11. Waiting on the owner, and not built
Each input below has a place in the app already (phases 1–3); none needs new code except where noted.
- **Later, from the owner** (said 2026-11-30):
  - the filled expansion table (Calculation Defaults card);
  - what holds each of the 5 open line ends: Fixed, Free or Continues (Check Topology or the 3D "Pipe continuity" panel). On the client Line List, 4 line stops run to one of them, and the PS-12034 finding (about 114 kN if fixed) depends on it.
- **Agreed but no file yet:** a CAESAR II (or other stiffness) result for 1885S, for the real accuracy figure. Its restraint-summary layout is added to `accuracy/reference-import.js` when the file arrives.
- **Open questions on what is built:**
  - the small-load floor for the accuracy check (500 N placeholder; set on the Accuracy page);
  - the friction load case for the schedule (OPE until answered; HYD would add a column choice);
  - extra schedule columns (none until answered).
- **Optional:** guide lateral capacities (Restraints tab card); which supports have PTFE plates (would need per-tag μ); the 697 kg instrument `=1006649732/51250`.
- **Not built:**
  - save and reopen a project in one file (next-5 step 2);
  - one source for step states, and guidance in place of error codes (next-5 step 3);
  - a 3D Edit ↔ Load Calc round-trip test (next-5 step 4);
  - a Line List proposed from the model source (next-5 step 5);
  - multi-leg flexibility for open upper bounds (needs an owner decision; no whole-system stiffness solve);
  - across-pipe (lateral) movement friction;
  - g-factor loads (skipped by the owner).

## 12. Recipe: adding a new horizontal result
1. A pure module in `src/workspace/support-sites/`. It takes the restraint table, route legs, friction rows and the profile; it returns rows with `status` and `label`, plus a `summary`. Use `freezeDeep`.
2. Unit tests on small built fixtures with hand checks in the header comment, as in `tests/support-movement-friction.test.mjs`.
3. Wire it into `horizontal-load-results.js` inside its own try/catch, so a failure hides only that part.
4. Show it in `load-calc-consumer-view.js` (a `*Markup` function after the OPE table) and, if per support, in `support-load-summary.js` and the 3D panel.
5. End-to-end: a `check*` hand check in `tests/e2e/checks-1885s.mjs`, called from both e2e files. Add expected values (new ones are fine; changing old ones needs the owner, rule 8).
6. Docs: a ROADMAP section with the method, numbers and tests; the HANDOVER checkpoint; the plan's build order.

## 13. Gotchas
- **Agent tooling:**
  - Browser JS calls time out at about 45 s; split the work.
  - The pane runs slowly while hidden.
  - A source edit reloads the page and loses the Run.
  - In a narrow pane, 3D Edit hides the Load Calc steps; "Exit 3D Edit" (top right, at 1600 px wide) and then "Edit, Topo fix and Load Calc" bring them back.
- **Windows:**
  - PowerShell 5 `Set-Content` writes ANSI and `-Encoding utf8` adds a BOM: write files with the editor or Node.
  - Write commit messages to a file and use `git commit -F`.
- **Benchmark data:** `Sjson.json` must stay LF. CRLF changes its hash and makes Project Data look stale.
- **Node:**
  - `runHeadless1885S` runs once per process.
  - Importing a helper from a `.test.mjs` file runs its tests, so shared helpers live in `tests/e2e/*.mjs`.
- **Code behaviour:**
  - Two support sites are tagged PS-12034, and two PS-12228: always key by `siteId`.
  - The 3D Edit canonical topology is separate from the Run's routes. It has 42 pieces, and its tees are not junctions. Do not assume one equals the other.
  - `engineering-model-controller.js` has a 300-line limit.
  - **Project Data is hashed into the Run seal.** Any Project Data write puts the Run out of date. Settings that change no load get their own store, as `accuracy/accuracy-settings-store.js` does.
  - The 3D "Pipe continuity" list is drawn again on every change; keep the selected row in view (`select(id, { scroll: true })`) or the owner loses their place.
  - A 3D Edit commit changes the model hash, so every accepted enrichment value must be re-checked ("Re-check accepted values") before the Run. A test that commits in 3D must do this step too.
  - The 3D Edit writeback must not move entities whose nodes did not move; before step 4 it snapped every support to its node on each commit.
  - Line List rows from the model carry `origin: 'MODEL_SOURCE'`. Any change to the Line List gives it a new hash, and Project Data entries that cite the Line List by hash (on 1885S, the operating fluid densities) must then be checked again.
  - Line-end keys contain branch names with `"` (for example `6"`): escape them in HTML attributes and unescape them when reading markup back.
