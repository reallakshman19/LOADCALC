# LOADCALC: specification for a new agent

Written 2026-11-30. This is the one document a new agent or engineer needs to pick up the work. It describes what the app does today, how the code is laid out, the rules it must keep, the methods and formulas, how to test it, and what comes next.

Read it whole once, then keep it open. Other documents, by need:
- [HANDOVER.md](../HANDOVER.md): checkpoint log and the owner decision table (section 2).
- [ROADMAP.md](../ROADMAP.md): history of each piece with its 1885S numbers; the results table.
- [docs/guide-line-stop-load-plan.md](guide-line-stop-load-plan.md): the horizontal-load method plan and its build order.
- [docs/next-3-phases-plan.md](next-3-phases-plan.md): the next three phases of coding.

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

## 5. The user flow (Load Calc, 8 steps)

| Step | Screen | What it does | Gate |
| --- | --- | --- | --- |
| 1 | Import | Loads SJSON (or the Sample 1885S button: model, bundled masters, sample Line List, accepted proposals, clear-winner fitting weights, 5 SAMPLE ASSUMPTION weights) | — |
| 2 | Check Topology | Canonical topology findings plus **Pipe continuity** (what the Run uses). Problems must be fixed or skipped (reason required) | Continuity problems block the Run |
| 3 | Calculation Defaults | Project Data defaults (product defaults written on first open; the seal writes them first so a Run never goes stale from this) | — |
| 4 | Master Data | Line List, piping class, component weights; proposals are reviewed, never silently written | — |
| 5 | Enrichment & Overrides | Accept or override proposed values per component | — |
| 6 | Input Check | Seals the common input (`non-fea-common-checker`) | Run blocked on issues |
| 7 | Run | `EngineeringModelController.calculateCurrentCommonInput` | Refuses with `CONTINUITY_NOT_CLEAR` / `CONTINUITY_NOT_AVAILABLE` / `CONTINUITY_CHECK_FAILED` or input issues |
| 8 | Results | Vertical per case, friction, line stops, guides, pipe movement; Restraints tab; SAMPLE ASSUMPTION box | Results go "Out of date" when inputs change |

Load Calc tabs also include Restraints (the restraint table review with a type picker for blank-type supports), Load Cases, Methods, Evidence, Seal & Export and Model / 3D.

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
| Expansion coefficient | `thermal-expansion-table.js` | input | The approved table `thermoMechanicalBasis.thermalExpansionTable` (material × temperature, mean from installation). Empty placeholder now, so `materialElasticProperties` α = 1.17×10⁻⁵ applies. |
| Design friction | `support-friction-loads.js` | ACCURATE | μ·N_OPE in each free horizontal direction (the most in any one direction). |
| Legs, axial runs | `routes/route-legs.js` | data | Straight legs between direction changes; BEND legs kept; axial runs join legs through offsets of at most `topology.legOffsetMaxAngleDeg` (30° for 1885S). |
| Line stop axial, friction part | `support-line-stop-loads.js` | ACCURATE | Per side, Σ axial μN up to the run end or next stop; design = larger side, net = |difference|; two stops on one run → design finding (E·A·α·ΔT). |
| Line stop thermal push | `support-line-stop-thermal.js` (+ `thermal-bending-context.js`) | SCREENING | Per side, friction + push from the run past the elbow. A guide there gives 3EIδ/L³ to 12EIδ/L³; no guide gives a lower bound only (upper open); a free line end gives no push; an unknown line end is named; "if the line end is fixed" findings. |
| Guide lateral | `support-guide-lateral-loads.js` | SCREENING | Guided cantilever at the first guide from an elbow: lower 3EIΔ/L³, upper 12EIΔ/L³, Δ = α·ΔT·L_growth·(sideways part); the too-close flag needs `restraintPolicy.guideLateralCapacityN`. |
| **Movement-based friction** | `support-movement-friction.js` | ACCURATE (movement mm: ESTIMATE) | Fixed point per run: its stop, or the friction neutral point; u = α·ΔT·(x − x_fixed); friction μN against u where it slides, 0 at the fixed point, the balancing part at a neutral support; Σ friction + stop forces = 0. |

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
  - Continuity labels and panel: `topology-edit/topology-edit-continuity-labels.js`, `viewport-productivity/topology-edit-continuity-runtime.js`.
- **3D support markers:** `topology-edit/topology-edit-sjson-restraint-projection.js` groups support parts for drawing. MDSSREF / MDSGUIDEREF / PREV-NAME references are followed only between parts at the same 0.001 mm position (fixed 2026-11-30; copied references had pulled 30 parts into far markers).
- **Browser API for checks:** `AnalysisWorkspace.getEngineeringSupportLoadDistribution()`, `getRoutePartitionModel()`, `getSnapshot()`.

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
| `loadCalculation.*` | gravity, densities, insulation, weights, load cases | Run |
| `thermoMechanicalBasis.installationTemperatureC` | 21 | all thermal |
| `thermoMechanicalBasis.operatingTemperaturesC` | `{ DEFAULT: 21 }` (Line List T2 309 °C overrides per line) | all thermal |
| `thermoMechanicalBasis.materialElasticProperties` | E 203,000 MPa, α 1.17×10⁻⁵ | thermal |
| `thermoMechanicalBasis.thermalExpansionTable` | empty, not approved (placeholder) | thermal, once filled |
| `restraintPolicy.frictionCoefficients` | steel 0.3, PTFE 0.1, DEFAULT 0.3 | friction |
| `restraintPolicy.guideLateralCapacityN` | `{}` | too-close flag |

## 9. Tests and checks

- **`npm test`** runs every `tests/**/*.test.mjs` file (node:test) and the scripts in `scripts/check-manifest.json`. Expect all to pass. 342 passed on 2026-11-30, before this branch's new file.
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
| Run exceptions | 21 overhang transfers, 5 branch transfers, 0 lift-offs | same |

## 11. Waiting on the owner, and not built
- **Later, from the owner** (said 2026-11-30):
  - the filled expansion table;
  - what the 4 open line ends are (nozzle, free, or continuing).
- **Agreed but no file yet:** a CAESAR II (or other stiffness) result for 1885S, for the real accuracy figure.
- **Optional:** guide lateral capacities; which supports have PTFE plates; the 697 kg instrument `=1006649732/51250`.
- **Not built:**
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
