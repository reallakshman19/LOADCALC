# LOADCALC audit and roadmap

Audit date: 2026-11-25, on commit `0f420e5`. I clicked through the built app
in a browser using both bundled datasets: the 20-element "3D Demo" and the
1885S benchmark `Sjson.json`, which has 279 entities and 43 pipes. I also read
the code.

## Verdict

The app is **stable but cannot produce a Load Calc result out of the box**.
- **Stable:** it boots cleanly with no console errors, and 312 tests pass.
- **Not usable yet:** neither bundled dataset gets through the 8-step Load Calc
  workflow to Results. The main gap is master data that doesn't ship with the
  app, not broken code.
- **3D Edit:** it opens, selects and inspects models, but I could not finish an
  edit-and-commit round trip in the audit.

## Audit findings

Severity: **P0** blocks the core use, **P1** misleads or confuses users,
**P2** is technical debt.

### Load Calc (first priority)

| # | Sev | Finding | Evidence |
| --- | --- | --- | --- |
| L1 | P0 | **No dataset can reach Results.** Every pipe needs a Line List row to find its piping class, and no Line List ships with the app. | Benchmark: `Generate proposals from approved masters` → "No approved-master proposal could be derived for 43 pipe(s). 43 blocker(s): LOAD_CALC_MASTER_LINE_UNRESOLVED" (`src/workspace/load-calc-master-candidates.js:83`). **2026-12-05 (next-5 step 5):** with no Line List, Master Data now proposes each line's row from the model's branch names (line number, service, piping class, size); once approved, every pipe finds its line. |
| L2 | P0 | Input Check stays blocked even after the master step. | Demo: 9 blockers, including MASTER_NOT_READY, ACTIVE_SOURCE_HASH_MISSING, MISSING_VALUE and STALE_SOURCE_HASH. "14 components still need mass evidence". "1 of 15 governed entities resolved". |
| L3 | P1 | **Run claims "ONE-CLICK" while inputs are blocked.** Pressing it shows an internal message and leaves the page where it was. | Message: "A product screening snapshot requires a fully READY Common Input checker report." |
| L4 | P1 | Step counts and states disagree. | Step 2's card says "8 BLOCKERS" while the panel lists 10 findings. Four steps say "NEXT" at once. Step 5 says "AFTER MASTERS" while step 4 is still "NEXT". The Input Check page is titled "STEP 5", but the navigation shows it as step 6. |
| L5 | P1 | The demo dataset is the 3D Edit topology demo, which is broken on purpose. Using it for Load Calc gives 10 HIGH/MEDIUM findings on first open. | Some may be false positives: two CENTERLINE_CLASH findings say "Edge centerlines are 0.00mm apart" (not verified). |
| L6 | P1 | Internal vocabulary is shown to users. | Examples: `BLOCKED_NOT_READY`, `EXACT_APPROVED_MASTER`, `fnv1a64:` receipts, "Phase 3 · Common preprocessing", authority-order prose. A banner saying "Project Data changed. Nothing is sealed…" appears on a fresh load. |
| L7 | P1 | When "Generate proposals" fails, it lists blocker codes but doesn't say what to do (load a Line List, or map line → class). | Same message as L1. |
| L8 | P2 | Engineering data is hard-coded in JS. | `DN_TO_OD_MM` table in `load-calc-master-candidates.js`. A 606 kB weight master inlined in `default-weight-master-rows.js`, which loads at startup. |
| L9 | P2 | At least five support-load computations overlap, and which one "Run" uses isn't written down anywhere. | `support-load-screening`, `vertical-beam-solver`, `model-calculation-package`, empirical V2/V3 COG gravity methods (`engineering-loads/`), and the CII port's `supportLoadEngine.js`. |
| L10 | P2 | Some files are very large. | `load-calc-consumer-controller.js` 1,130 lines; `empirical-beam-contact-runtime.js` 1,473; `support-load-distribution-v3.js` 1,201; `non-fea-common-checker/index.js` 984. |
| L11 | P2 | No test runs the whole pipeline (dataset → masters → enrichment → Run → Results). Tests cover contracts and individual steps. | 312 tests pass. Only `load-calc-current-common-input-run-routing-check.mjs` touches the run path. |

### 3D Edit

| # | Sev | Finding | Evidence |
| --- | --- | --- | --- |
| E1 | P1 | On the benchmark model, the status bar shows **"Basis: incomplete"** and command notes say BLOCKED. Elbows are "read-only in the current implementation slice". | 169 nodes, 127 edges, 139 supports. Note: "endpoint … must be graph-open on exactly edge …". |
| E2 | P1 | Could not stage an edit in the audit. With an edge selected, *Move +Z* left the draft at "Clean · 0 edits", and selection jumped to another node. | It is not verified whether a 3D Edit commit updates the Load Calc inputs. **2026-12-04 (next-5 step 4):** verified by a test: the commit updates the inputs and the Run goes out of date. Move +Z stages 1 edit on a node whose pipes carry no support; on supported pipe it is refused with a reason (button disabled). Selection did not jump. |
| E3 | P1 | The DOM holds **1,533 buttons**, with controls duplicated (8× "Move +Z"). This hurts accessibility and makes the UI hard to test or automate. | Counted in the browser. |
| E4 | P2 | The Engineering table opens as an overlay covering the viewport, so you can't see what you selected. | Screenshot during the audit. |
| E5 | P2 | The 3D Edit chunk is 1.15 MB, loaded lazily (see `vite.config.js`). | Accepted for now. |

### Workspace, repo and infrastructure

| # | Sev | Finding |
| --- | --- | --- |
| R1 | P0 | **The public repo has no LICENSE**, and upstream has none either. Legally that means all rights reserved. Choose a license, or make the repo private. **Decision 2026-11-25:** stays public with no license. |
| R2 | P1 | `xlsx@0.18.5` has a high-severity advisory (`npm audit`). SheetJS no longer publishes fixes to npm, so the fixed version has to be installed from SheetJS's own CDN. |
| R3 | P1 | No CI. `npm test` and `npm run build` don't run on push or PR. |
| R4 | P2 | No linter or formatter config. Line endings are mixed (upstream CRLF, my edits LF). |
| R5 | P2 | Some names are misleading: `lfea-svg/` is the 2D sketcher's scene builder, and "empirical" is the Load Calc engine family. |
| R6 | P2 | Re-syncing from upstream is manual (`scripts/trace-deps.mjs` + copy). |

## Roadmap

Each phase ends with something you can demo. The order follows "Load Calc first".

### Phase 0 — Hygiene (½ day)
- R1: add a LICENSE (or make the repo private).
- R3: GitHub Actions running `npm ci && npm test && npm run build` on push and PR.
- R2: move `xlsx` to the SheetJS CDN build (0.20.x) and re-run the import/export tests.
- R4: `.editorconfig` + `.gitattributes` (LF), and ESLint using upstream's flat config.

**Done when:** CI passes on `main`, `npm audit` is clean, and the LICENSE is present.

**Status (2026-11-25):** done. The owner chose to keep the repo public
without a license. `xlsx` is 0.20.3 from the SheetJS CDN, `vite` is 7.3.8, and `npm audit`
reports 0 vulnerabilities. CI (`.github/workflows/ci.yml`) runs audit, lint,
tests and build. ESLint 9 uses upstream's rules; it reports 0 errors and 39
`no-unused-vars` warnings, left for later.

### Phase 1 — Load Calc golden path (1–2 weeks) · fixes L1, L2, L3, L5, L11
1. Ship a **sample master set** for the 1885S benchmark under `public/master-data/`: a Line List (line → piping class, material), plus the piping-class mapping and Project Data values the Input Check asks for.
2. Add a **"Load sample project"** button that loads `Sjson.json` and those masters in one step.
3. Write down which Load Calc pipeline "Run" executes, and which engine it uses (L9).
4. **Gate Run on Input Check.** Show "Blocked: N issues — open Input Check" instead of ONE-CLICK, and turn the internal error into a sentence a user can act on.
5. Add an **end-to-end test**: sample project → masters → auto-enrichment → Input Check READY → Run → Results package with support loads. Include golden numbers for at least 5 supports, checked against the upstream 1885S benchmark evidence.

**Progress (2026-11-25), step 1 — Line List.** `public/master-data/sample-1885s-line-list.csv`
holds the 5 lines in the benchmark (S8810101, S8810103, S8810111, S8810112,
S8811951). The class (91261M7) and material (CSS) come from the model's own
line names and from the upstream qualification record for S8811951
(`1885s-webgl-load-benchmark.json`). Uploading it in the browser takes the
benchmark from 0 to 129 accepted proposals. Applying the 26 catalogue weights
with a clear winner brings Input Check to 79/127 entities resolved. Follow-up
fixes the same day:

| Gap | Status |
| --- | --- |
| Operating fluid density, 4 lines | **Fixed.** Owner-approved fallback `DEFAULT: 1000 kg/m³` in Project Data; Load Calc proposes it (as PROJECT_CONFIGURED_DEFAULT) when a Line List row has no density. S8811951 keeps 67 kg/m³ from the sample Line List. |
| Project Data `STALE_SOURCE_HASH` | **Fixed.** The bundled profile now points at the sample Line List. A Line List the user loads is now re-bound in Project Data (before, only bundled masters were). Locally, `Sjson.json` also read as stale because Git checked it out with CRLF; it is now LF, matching the committed file. |
| `pipeSectionProperties` `MISSING_VALUE` | **Fixed.** An approved empty map is accepted, as it already was for insulation densities and component weights. Section sizes come from accepted per-entity master proposals. |
| Fitting weights, 5 items | **Placeholders (owner-approved 2026-11-26).** Closest 900# catalogue items, labelled SAMPLE ASSUMPTION; listed in `public/master-data/sample-1885s-placeholder-weights.json`. With them, Input Check passes with 0 blockers. |
| Run authorization (upstream bug) | **Fixed.** The run decision sorts its method IDs but the coordinator's receipt keeps registry order; an exact JSON compare made every Run fail with "receipt that does not bind the system Run authorization". Now compared as sets. |
| Run error message | **Improved.** "selectedMethod must be a non-empty trimmed string" now says why no gravity method qualified and names the component. |
| Zero-length branch B5 (pressure gauge 88-PG-10052) | **Fixed.** A branch made only of zero-length point items now attaches to the one READY route on the same line that it touches; the gauge acts at the B4 blind flange. Test: `tests/route-partition-point-only-branch.test.mjs`. |
| Configured-default unit spelling | **Fixed.** Project Data writes `kg/m³`, common-enriched fields name `kg/m3`; the overlay now compares them as one unit. |
| Elbow / lumped CoG | **Fixed.** The mass projection now applies the existing product default PD-COMPONENT-COG-FALLBACK (geometric midpoint) when no CoG evidence exists, and records `applicationPointBasis` per row. |
| Zero-mass point with no position | **Fixed.** Mass ledger treats a 0 kg point (e.g. gasket) without an application point as zero moment; a non-zero one fails with a coded error. |
| Model length unit + support attachment | **Fixed.** The shared model reads mm from the SJSON POSI text when the package declares no unit (only if every POSI agrees). That exposed two attachment bugs, both fixed: a straight component's reference target snapped supports to its centre instead of projecting onto its centreline; and source order picked elbow 23 for B1 supports that sit on the TAIL pipe (indexed later); exact containment now corrects an order-based pick. All 139 supports attach within 0.5 mm; 37 distinct sites kept. Test: `tests/load-calc-run-path-fixes.test.mjs`. |
| Insulation thickness | **Sample assumption.** Project Data configured default `1885S_INSULATION_THICKNESS_SAMPLE_ZERO` = 0 mm, labelled SAMPLE ASSUMPTION. Benchmark Run now completes: EMPTY case 87,618 N evaluated, 86,617 N allocated (98.9 %), 1,001 N unallocated, 81 exceptions, CALCULATED_WITH_EXCEPTIONS. Exceptions and 0 N sites not yet reviewed; numbers not yet hand-checked. |

**Progress (2026-11-28), step 2 — "Load sample project" button. Done.** The **Sample 1885S** button (Dataset Tree toolbar) loads `Sjson.json`, the bundled masters and the sample Line List, accepts the master proposals and clear-winner fitting weights, adds the 5 SAMPLE ASSUMPTION placeholder weights and opens Load Calc at the Run step with Input Check READY. Support loads in 2 clicks (Sample 1885S, Run): 87.6 / 100.4 / 104.0 kN, checked in the browser from a clean state. The end-to-end test runs through the same function (`src/workspace/sample-project/load-sample-project.js`). The Results page now lists the Run's SAMPLE ASSUMPTION inputs at the top.

Browser click-through after the Run (2026-11-28, all 8 steps opened): no page errors; numbers unchanged. Findings:
- **Fixed for every model (2026-11-28):** opening Calculation Defaults (step 3) for the first time wrote the product defaults into Project Data (`projectDataStore.applyProductDefaults()` in the view's render). That made the sealed input stale: Input Check showed PROJECT_DATA_CHANGED with 2 blockers and Results turned HISTORICAL until a re-Run. Both seal functions in `non-fea-common-input-runtime.js` now write the defaults first, so the screen later finds nothing to fill. No input value changes: only empty fields are filled, and the checker already read the profile with them filled. The sample-only workaround in the loader is removed. The 1885S sample e2e test opens the screens after the Run and checks the Run stays current; with the fix switched off, that test fails. Browser: Sample → Run → all 8 steps and 10 Advanced views → Results "Current", 0 HISTORICAL.
- **Fixed (2026-11-28): Check Topology "1 TO REVIEW"** was support `=1006649732/51465` (S8810101/B3), UNKNOWN_RESTRAINT_FAMILY. The owner had set it to NONE in Project Data (`supportTypeOverridesByTag`, 2026-11-26), but the topology check read only the source fields. Now the check uses the Project Data type the same way the support-site model does: matched by tag, and only when the source type is blank. A support with such a type is no longer an open review; Check Topology lists it under "Support types set in Project Data". Step 2 now shows Done. The 1885S sample e2e test checks this, and fails with the fix switched off.

**Progress (2026-11-28), step 4 — gate Run on Input Check. Done (fixes L3).** Once Input Check has been evaluated and is not READY, the Run button reads "Blocked: N issues — open Input Check" and opens Input Check. N is the same count as Input Check's "N actions required". The Run step shows "Blocked: N", and the status line says in plain words what to do. Before the first evaluation Run stays one-click: the Run checks the inputs itself. If they are not READY, it stops with "Run stopped: Input Check is not READY (N issues)…" instead of the internal message, and opens Input Check. Code: `runInputGate` (`load-calc-current-system-view.js`) and `runInputFailureSentence` (`load-calc-consumer-controller.js`). Test: `tests/load-calc-run-input-gate.test.mjs`. Browser: model only → Run → plain sentence, Input Check opened, button "Blocked: 7 issues — open Input Check" (Input Check: 7 actions required); from step 2 that button opens Input Check; then Sample 1885S → Run is normal again → Run → Results Current.

**Progress (2026-11-28), step 5 — end-to-end test. Done.** `npm run test:e2e`, no browser: the app's own controllers and stores run the browser benchmark's steps in Node, from `Sjson.json` and the masters to Input Check READY, the Run, the friction / line stop / guide view and the Results pane markup (`tests/e2e/`). Same numbers as the browser: sample Line List 87.6 / 100.4 / 104.0 kN, client Line List 101.4 / 102.5 / 117.8 kN (EMPTY / OPE / HYD). Golden vertical loads for 5 supports in all three cases (PS-12244, PS-12247, PS-12250, PS-12059, PS-12268), plus hand checks of every weight item (m·g), vertical equilibrium, friction μ·N, line stop sides and the guided-cantilever bounds. The client Line List test is skipped where that file is absent, so CI runs the sample one. Not checked against the upstream 1885S evidence: that file is not in this repo.

#### Accuracy target: 90 % (owner, 2026-11-26)

Read as each support's vertical load within ~10 % of a stiffness-based reference. Independent check, `benchmarks/checks/route-b2-continuous-beam-check.mjs` (route S8811951/B2, EMPTY, continuous beam with uniform EI and rigid pinned supports):

| Support ch (mm) | V2 (N) | Continuous beam, lift-off released (N) | V2 vs beam |
| ---: | ---: | ---: | ---: |
| 1,493 | 3,792 | 3,726 | +1.8 % |
| 4,003 | 3,484 | 2,457 | +41.8 % |
| 5,837 | 7,014 | 8,748 | −19.8 % |
| 9,123 | 3,840 | 3,407 | +12.7 % |
| 11,259 | 1,859 | 0 (lifts off) | — |
| 14,900 | 5,673 | 7,323 | −22.5 % |

**Conclusion: V2 tributary cannot meet 90 %.** Needed, in order of effect: (1) continuity between spans with one-way (lift-off) supports; (2) real insulation thickness (0 mm sample under-weights insulated lines by roughly 10–20 %); (3) branch load transfer — done 2026-11-26. (Distributed pipe mass was already in place.) A reference result (e.g. CAESAR II) for 1885S is needed to measure the target.

**Owner decision (2026-11-26): no beam solver.** `src/core/vertical-beam-solver` and any whole-system stiffness solve are LFEA scope. Improve the empirical calculation instead. Empirical options tested on B2 (`benchmarks/checks/route-b2-empirical-methods.mjs`):

| Method | 1,493 | 4,003 | 5,837 | 9,123 | 11,259 | 14,900 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A: lever rule, overhang moment carried by the end span | +8.3 % | +31.9 % | −19.8 % | +12.7 % | 145 N (beam 0) | +0.9 % |
| B: three-moment hand calc (Clapeyron) + lift-off | +0.2 % | −0.8 % | +0.1 % | 0.0 % | 0 | 0.0 % |

Core code for both is in `src/core/empirical-continuous-span/`. Guide and line stop loads: [docs/guide-line-stop-load-plan.md](docs/guide-line-stop-load-plan.md), formulas in `src/core/empirical-restraint-loads/`. Full handover: [HANDOVER.md](HANDOVER.md).

**Accuracy step in the app (2026-12-03, PR #3).** Load Calc step 9 compares each support's vertical load with an uploaded stiffness reference: allowed difference = 10 % × max(|reference|, floor), floor 500 N until the owner sets it; only Option B is counted. On a synthetic B2 reference all 6 supports are within 1 %, and a support set 20 % off is flagged. **The accuracy figure itself waits for the owner's CAESAR II file for 1885S;** record it here when it is run. Details: [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md) section 6.6.

#### Option B in the Run (owner-approved as empirical, 2026-11-26)

(The Run columns in this section are from before the 2026-11-29 continuity joins; current values in "Pipe continuity" below.)

The Run now uses **`CONTINUOUS_SPAN_THREE_MOMENT_V1`** (Option B) by default: Project Data `gravityMethod = AUTO` selects it wherever V2 used to be selected. V2 stays selectable by setting `loadCalculation.gravityMethod` to `CHAINAGE_TRIBUTARY_SPAN_V2`. V3_COG is still chosen when every component has a qualified CoG, because B uses V2's midpoint application points.

How it works, per route and load case:
- **One solve.** All the route's loads (including branch loads handed over at an HREF fitting) go into one three-moment solve with lift-off; each load's share is then written to the contribution ledger. The shares add up to each load exactly.
- **Plan length.** Spans are measured along the route's horizontal (plan) length, not along the pipe. A vertical riser therefore has zero span length: its weight acts as a point load where it meets the horizontal run, and a support on a riser acts at that point. Horizontal elbows keep their arc length (the same assumption as the beam check).
- **Fallback.** A route with fewer than two bearing supports keeps the V2 bookkeeping (overhang force + cantilever moment demand).
- **Labels.** Weight results are ACCURATE (owner decision). Exceptions: `SUPPORT_LIFTOFF_RELEASED` per released support; `CONTINUOUS_SPAN_UNRESOLVED_TRIBUTARY_FALLBACK` if a multi-support route cannot be resolved (not seen on 1885S).
- **Known limits.** Uniform EI along a route (no per-span size change); the riser joint is treated as rigid (its own bending flexibility is ignored); torsion through horizontal elbows is ignored; nozzles carry nothing, so a riser at a nozzle loads the first support.

Checks: `tests/support-load-three-moment.test.mjs` (B2 within 1 % of the beam; textbook two-span cases with a riser, an end riser by statics, a branch load inside the host solve; V2 still selectable). A separate hand check (unit-load / virtual-work force method, written independently of the solver) agrees with B on B2 within 0.02 %.

**1885S browser Run with B (2026-11-26):** EMPTY / OPE / HYD applied 87.6 / 100.4 / 104.0 kN (unchanged), equilibrium PASSED, coverage 100 %, unallocated 0. Exceptions per case: 37 × OVERHANG_CANTILEVER_TRANSFER (single-support routes only, was 83), 2 × BRANCH_LOAD_TRANSFERRED_TO_HOST, 1 × SUPPORT_LIFTOFF_RELEASED (S8811951/B2 at 11,260 mm).

Route S8811951/B2 in the Run vs the independent beam (EMPTY):

| Support ch (mm) | 1,493 | 4,003 | 5,837 | 9,123 | 11,260 | 14,900 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Beam reference (N) | 3,726 | 2,457 | 8,748 | 3,407 | 0 | 7,323 |
| B in the Run (N) | 3,733 | 2,439 | 8,753 | 3,418 | 0 | 7,316 |
| B vs beam | +0.2 % | −0.7 % | +0.1 % | +0.3 % | 0 | −0.1 % |

Every bearing support, vertical force in N. "EMPTY V2" is V2 recomputed from the same Run's loads and supports (it reproduces the earlier V2 Run on B2 exactly). The 5 points that are not supports carry 0 N and are not listed. OPE = HYD on most lines because both use the 1000 kg/m³ fallback; S8811951 uses 67 kg/m³ for OPE.

| Route | Support ch (mm) | Tag | EMPTY V2 | EMPTY B | B vs V2 | OPE B | HYD B |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10″-S8810101/B1 | 2,721 | PS-12059 | 6,805 | 6,787 | −0.3 % | 8,234 | 8,234 |
| 10″-S8810101/B1 | 5,346 | PS-12060 | 5,552 | 5,570 | +0.3 % | 6,859 | 6,859 |
| 10″-S8810101/B4 | 100 | =1006649732/51478 | 329 | 329 | +0.0 % | 330 | 330 |
| 10″-S8810101/B6 | 850 | PS-12171 | 2,845 | 2,845 | +0.0 % | 3,623 | 3,623 |
| 10″-S8810101/B7 | 642 | PS-12166 | 3,384 | 3,384 | +0.0 % | 4,109 | 4,109 |
| 6″-S8810111/B1 | 1,628 | PS-12243 | 2,006 | 2,166 | +8.0 % | 2,705 | 2,705 |
| 6″-S8810111/B1 | 6,207 | PS-12263 | 1,948 | 1,754 | −10.0 % | 2,154 | 2,154 |
| 6″-S8810111/B1 | 9,234 | PS-12242 | 2,041 | 1,935 | −5.2 % | 2,503 | 2,503 |
| 6″-S8810111/B1 | 13,884 | PS-12240 | 2,501 | 2,871 | +14.8 % | 3,680 | 3,680 |
| 6″-S8810111/B1 | 18,640 | PS-12061 | 1,698 | 1,468 | −13.5 % | 1,883 | 1,883 |
| 6″-S8810111/B2 | 845 | PS-12297 * | 0 | 824 | new REST | 1,004 | 1,004 |
| 6″-S8810111/B2 | 2,891 | PS-12165 * | 2,726 | 1,616 | −40.7 % | 2,088 | 2,088 |
| 6″-S8810111/B2 | 7,505 | PS-12169 * | 2,978 | 3,306 | +11.0 % | 4,241 | 4,241 |
| 6″-S8810111/B2 | 14,091 | PS-12170 * | 2,512 | 2,647 | +5.4 % | 3,378 | 3,378 |
| 6″-S8810111/B2 | 17,098 | PS-12156 * | 1,835 | 1,658 | −9.6 % | 2,043 | 2,043 |
| 6″-S8810112/B6 | 2,530 | PS-12228 | 2,148 | 1,888 | −12.1 % | 2,465 | 2,465 |
| 6″-S8810112/B6 | 5,691 | PS-12034 | 2,303 | 2,563 | +11.3 % | 3,043 | 3,043 |
| 6″-S8811951/B2 | 1,493 | PS-12244 | 3,792 | 3,733 | −1.6 % | 3,756 | 4,063 |
| 6″-S8811951/B2 | 4,003 | PS-12246 | 3,484 | 2,439 | −30.0 % | 2,453 | 2,642 |
| 6″-S8811951/B2 | 5,837 | PS-12247 | 7,014 | 8,753 | +24.8 % | 8,772 | 9,031 |
| 6″-S8811951/B2 | 9,123 | PS-12248 | 3,840 | 3,418 | −11.0 % | 3,447 | 3,854 |
| 6″-S8811951/B2 | 11,260 | PS-12249 | 1,858 | 0 | lifts off | 0 | 0 |
| 6″-S8811951/B2 | 14,900 | PS-12250 | 5,673 | 7,316 | +29.0 % | 7,324 | 7,437 |
| 6″-S8811951/B7 | 754 | PS-12231 | 1,901 | 1,939 | +2.0 % | 1,960 | 2,249 |
| 6″-S8811951/B7 | 4,001 | PS-12311 | 1,590 | 1,449 | −8.9 % | 1,475 | 1,849 |
| 6″-S8811951/B7 | 6,281 | PS-12321 | 1,731 | 1,784 | +3.1 % | 1,816 | 2,262 |
| 6″-S8811951/B7 | 10,616 | PS-12295 | 1,996 | 2,284 | +14.4 % | 2,325 | 2,898 |
| 6″-S8811951/B7 | 13,824 | PS-12267 | 1,542 | 828 | −46.3 % | 851 | 1,159 |
| 6″-S8811951/B7 | 16,524 | PS-12268 | 2,027 | 2,502 | +23.4 % | 2,531 | 2,941 |
| 8″-S8810103/B1 | 2,825 | PS-12228 | 3,725 | 3,334 | −10.5 % | 4,237 | 4,237 |
| 8″-S8810103/B1 | 5,985 | PS-12034 | 3,837 | 4,228 | +10.2 % | 5,076 | 5,076 |

\* S8810111/B2 rows are after the owner's support-type decisions below (PS-12297 = REST); "EMPTY V2" there is the earlier V2 Run, without PS-12297. Route total is unchanged (10,051 N EMPTY).

Only B2 has an independent reference. The other routes' B numbers are not yet checked against a stiffness reference; a CAESAR II (or similar) run for 1885S is still needed to measure the 90 % target on every support. Insulation is still the 0 mm SAMPLE ASSUMPTION.

#### Support restraint table (guide / line stop plan, step 1, 2026-11-26)

`src/workspace/support-sites/support-restraint-table.js` builds one row per support site: type code (R, R+G, R+LS, R+G+LS, NONE), restrained directions (vertical up only with lift-off; axial and lateral relative to the pipe at the site), friction directions with μ, gap, pipe direction and chainage, and whether the type came from the source or an owner decision. A site with an unknown type is BLOCKED, never treated as a REST. Print it: `node benchmarks/checks/1885s-restraint-table.mjs` (`--json` for the full rows). Test: `tests/support-restraint-table.test.mjs`.

Owner decisions (2026-11-26), stored in Project Data with that evidence:
- **PS-12297 = REST** (`topology.supportTypeOverridesByTag`, a new optional field used only where the source type is blank). It only has a frame part (TYPE-108, FT17-7.6). It now carries 824 N EMPTY on S8810111/B2.
- **PS-12248 is one R+G+LS support.** Its line stop part sat 0.205 mm from its rest/guide parts, so it was a separate site at 0 N. The support grouping tolerance is now 1 mm (was 0.1 mm); the next-closest pair of separate supports is 571 mm apart, so nothing else merges. 1885S now has 36 support sites (was 37).
- **5 points are NONE (not supports):** bare ATTA-20 =1006649732/51465, bare ATTA-150 =1006649732/51422 and =1006649732/51254, PENE-150 floor openings =1006657924/39580 and =1006649732/51378.

1885S result: 19 R, 6 R+LS, 1 R+G, 5 R+G+LS, 5 NONE, 0 blocked; every support sits on horizontal pipe. μ is the 0.3 default everywhere (which supports have PTFE plates is still unknown); gaps are the 0 mm default. Browser Run after the decisions: equilibrium PASSED, coverage 100 % in EMPTY / OPE / HYD, same applied loads.

**Restraints review screen (2026-11-28):** the Load Calc **Restraints** tab now opens with the restraint table (`src/workspace/support-sites/support-restraint-review-view.js`).
- **What it shows**, one row per support site: tag, line, X/Y/Z, type code, what it holds (vertical / along / across), friction directions and μ, gap, pipe orientation, where the type came from (model or owner decision) and status. Blocked supports are named.
- **Editing:** a support whose parts all have a blank SUPPORT_TYPE in the model gets a type picker (REST / GUIDE / LINESTOP / NONE). "Save support types" writes `topology.supportTypeOverridesByTag` as an approved owner decision, adding the dated change to its evidence. Types from the model are shown, not edited.
- **Model rebuild:** `topology.supportTypeOverridesByTag` and `topology.supportTypeCapabilities` are now in the support-model rebuild basis (`engineering-model-basis.js`), so a saved type rebuilds the support-site model. As with any Project Data change, the sealed input and the Run go stale.
- **Blank count:** `blankTypePartCount` counts parts blank in the source model, including those typed since by an owner decision, so they stay editable.
- **Browser check, 1885S:** 36 sites (19 R, 6 R+LS, 1 R+G, 5 R+G+LS, 5 NONE) and 6 pickers (PS-12297 and the 5 ATTA / PENE points). Round trip PS-12297 REST → NONE → REST: Project Data, the evidence and the support model followed each time.
- Tests: `tests/support-restraint-review.test.mjs`, plus a rebuild test in `tests/engineering-model-controller-dataset-guard.test.mjs`.

#### Friction loads (guide / line stop plan, step 3, 2026-11-27)

`src/workspace/support-sites/support-friction-loads.js`: **design friction = μ × N_OPE** at each sliding support, in each horizontal direction the restraint table leaves free (R: along or across the pipe; R+G: along; R+LS: across; R+G+LS: none). It is the most friction can be in any one direction; along and across are alternatives (their vector sum is at most μN). Label ACCURATE (owner decision), so it is only as good as the vertical result and μ. Shown on the Results page in the OPE table (columns Type, Friction, Friction acts). Test: `tests/support-friction-loads.test.mjs`.

Movement-based friction (zero where the pipe does not move): **built 2026-11-30**, next section.

#### Movement-based friction: fixed and neutral points (guide / line stop plan, steps 3–4, 2026-11-30)

`src/workspace/support-sites/support-movement-friction.js`, per straight run (route-legs axial runs, joined pipe):
- **Fixed point:**
  - With one line stop (or anchor), the run grows away from it.
  - With two or more, the parts outside the outer stops grow from their nearest stop, and the pipe between two stops does not slide (the two-stop design finding covers that force).
  - With no stop, the run grows from its **neutral point**, the friction-weighted median where Σ μN before = Σ μN after. The support there takes only the balancing part, so the run is in equilibrium.
- **Movement** u = α·ΔT·(x − x_fixed), positive along the run. Label **ESTIMATE**: α is the 1.17×10⁻⁵ material value until the expansion table is filled.
- **Movement-based friction** = μ·N_OPE against u where the pipe slides, 0 at the fixed point, and the balancing part at a neutral support. Label **ACCURATE**: which supports slide, which way, and the force on the stops follow from where the fixed point is, not from α.
- **Checks on every run:**
  - Σ friction + stop forces = 0.
  - A run's only stop takes |Σ start side − Σ end side|, exactly the line stop table's net value.
- **Assumptions:**
  - Each run end is assumed free to slide along the run. A run end at a nozzle, model boundary, tee or open end is named, because a held end would move the fixed point there.
  - Across-pipe friction from the legs past the elbows bending the run is not given (SCREENING work).
- **Shown in:** the Results page table "Pipe movement along the pipe and movement-based friction", and the 3D Support loads panel.
- **1885S, client Line List (309 °C, ΔT 288 °C):**
  - Every sliding support slides except 2 neutral supports (=1006649732/51478 450 N, PS-12171 1,396 N). Movement-based 13,930 N of 15,777 N design along the pipe.
  - Largest movement: PS-12263, 25.9 mm (1.17e-5 × 288 × 7,678 mm).
  - Stop forces match the line stop net values: PS-12248 3,210 N, PS-12240 619 N, PS-12169 488 N.
- **Sample Line List** (21 °C): no movement, so the movement-based friction is 0.
- **Tests:** `tests/support-movement-friction.test.mjs` (one stop, neutral support, exactly balanced, two stops, cold line, line ends, blocked support) and `checkMovementFriction` in the end-to-end suite.
- Design friction (μ·N) and every other number are unchanged.

1885S OPE (browser Run 2026-11-27): 25 sliding supports, total design friction 24,073 N; equilibrium PASSED and coverage 100 % unchanged. Hand checks: PS-12059 R 0.3 × 8,234 = 2,470 N; PS-12242 R+G 751 N along the pipe; PS-12243 R+LS 811 N across; PS-12060 R+G+LS 0 N; lifted-off PS-12249 0 N. μ is the 0.3 default everywhere until PTFE plates are known.

#### Line stop axial loads, friction part (guide / line stop plan, steps 2 and 4, 2026-11-27)

- `src/workspace/routes/route-legs.js` splits each route into straight legs. A leg runs through flanges, valves, reducers and the run of a tee, and ends at an elbow, a bend or any change of direction (sloped offsets included). "On one line" means within `topology.portMatchToleranceMm` (1 mm for 1885S). 1885S: 47 legs, 33 straight.
- `src/workspace/support-sites/support-line-stop-loads.js`: for each line stop, the axial friction on each side along its own leg, from the stop to the leg end or the next axial stop. **Design axial = the larger side**, because one side may not slide (for example on start-up). The net value (|start − end|, only if both sides slide fully) is shown too. Label ACCURATE.
- Friction beyond an elbow acts along the next leg. It reaches the stop only by bending the elbow, which is the thermal push (SCREENING, not built).
- Two stops on one leg raise the design finding `TWO_AXIAL_STOPS_ON_ONE_LEG` (none in 1885S).
- An unknown support or a missing vertical result on a held side blocks that stop.
- Shown on the Results page under the OPE table. Test: `tests/support-line-stop-loads.test.mjs`.

1885S OPE (browser Run 2026-11-27), μ 0.3; equilibrium PASSED, coverage 100 %:

| Line stop | Type | Leg (mm) | Start side (N) | End side (N) | Design axial (N) |
| --- | --- | ---: | ---: | ---: | ---: |
| PS-12248 | R+G+LS | 15,732 (through two eccentric reducers) | 4,494 (3 rests) | 2,197 (PS-12250; PS-12249 lifted off) | 4,494 |
| PS-12060 | R+G+LS | 5,497 | 2,470 | 0 | 2,470 |
| PS-12240 | R+LS | 13,792 | 1,397 (incl. guide PS-12242) | 565 | 1,397 |
| PS-12034 (8″ S8810103) | R+LS | 5,573 | 1,271 | 0 | 1,271 |
| PS-12169 | R+G+LS | 14,642 | 928 | 1,013 | 1,013 |
| PS-12034 (6″ S8810112) | R+G+LS | 5,594 | 739 | 0 | 739 |
| PS-12295 | R+LS | 7,034 | 545 | 0 | 545 |
| PS-12231 | R+LS | 5,521 | 0 | 443 | 443 |
| PS-12268 | R+G+LS | 4,844 | 255 | 0 | 255 |
| PS-12243 | R+LS | 2,142 | 0 | 0 | 0 |
| PS-12166 | R+LS | 1,776 | 0 | 0 | 0 |

Hand checks: PS-12248 (8,772 + 2,453 + 3,756) × 0.3 = 4,494 N; PS-12240 (2,503 + 2,154) × 0.3 = 1,397 N and 1,883 × 0.3 = 565 N.

**Shallow offsets (owner decision 2026-11-27):** a sloped offset of at most `topology.legOffsetMaxAngleDeg` = 30° between two legs running the same way counts as straight pipe for line stop loads.
- `route-legs.js` gives these as `axialRuns`. An elbow counts at its turn angle (twice its chord), so a pair of 45° elbows is a 45° step and is not joined. An unset or unapproved angle joins nothing.
- 1885S: only S8811951/B2 joins. The two "steps" are **6″ × 3″ eccentric reducers** (146 mm long; centreline step (168.3 − 88.9)/2 = 40 mm, chord 15.8°) around a 3″ instrument run at 10,350–15,760 mm. (Corrected 2026-11-27: first described as sloped pipe.) Axial load passes straight through a reducer.
- Result: PS-12248's design load is unchanged at 4,494 N; its net value goes from 4,494 N to 2,297 N.
- Why it matters for thermal: stopping at the reducer would miss 84 % of the growth toward the far elbow (1,081 mm instead of 6,933 mm of pipe).
- Possible follow-up: treat any reducer as in-line whatever its eccentricity, independent of the angle setting.

#### Guide lateral loads (guide / line stop plan, step 7, 2026-11-27)

`src/workspace/support-sites/support-guide-lateral-loads.js`, label **SCREENING** (two bounds). Guided cantilever (Kellogg):
- At each end of a guide's straight run that turns at an elbow, the run past the elbow grows towards it: δ = α·ΔT·Lg. Lg runs from that run's nearest line stop to the elbow, or is the whole run when it has no stop (an upper value).
- Only the part of δ across the guided run counts (horizontal, perpendicular), Δ = δ·|cos|. A riser past the elbow grows vertically and loads the rests, not the guide.
- The FIRST guide from the elbow takes it, over L = guide to elbow corner (tangent point + R·tan(θ/2), taken from the elbow chord). Guides further away are shown as shielded.
- **Lower = 3·E·I·Δ/L³** (elbow free to rotate), **upper = 12·E·I·Δ/L³** (held).
- E and α come from `thermoMechanicalBasis.materialElasticProperties` (1885S: 203,000 MPa, 1.17×10⁻⁵ /°C); ΔT per line from `operatingTemperaturesC` (line key, else DEFAULT) minus installation.
- I comes from the pipe between the guide and the elbow: OD and wall from the sealed input (master data), else from the Run's ledger. With a reducer in that stretch, the lower bound uses the smaller I and the upper the larger.
- "Guide too close to the elbow": upper bound above `restraintPolicy.guideLateralCapacityN` (DEFAULT or per tag), with the minimum distance (12·E·I·Δ/F)^⅓ from the elbow corner. 1885S has no capacities yet, so no flag.
- Shown on the Results page under the line stop table. Test: `tests/support-guide-lateral-loads.test.mjs` (hand check: 6″ Sch 40 L-bend, 6,000 mm run past the elbow, ΔT 100 °C, L 3,229 mm: 1,487 / 5,950 N).

1885S (browser Run 2026-11-27): 6 guides, all **0 N**, because every line is at 21 °C. PS-12034, PS-12169 and PS-12060 have only risers past their elbows, so they would stay 0 when hot.

What-if, ΔT = 100 °C on every line (computed in the page, not saved):

| Guide | L to elbow (mm) | Run past elbow grows (mm) | Δ (mm) | Lower–upper (N) |
| --- | ---: | ---: | ---: | ---: |
| PS-12268 | 3,550 | 2,263 (from line stop PS-12295) | 2.65 | 745 – 2,978 |
| PS-12242 | 3,800 | 642 (whole run) | 0.75 | 172 – 689 |
| PS-12248 | 6,933 | 424 (45° piece, 0.71 across) | 0.35 | 1 – 53 (3″ and 6″ in the stretch) |
| PS-12034, PS-12169, PS-12060 | — | riser | 0 | 0 |

Hand check PS-12268: 6″ wall 14.27 mm, I = 2.066×10⁷ mm⁴, 3 × 203,000 × 2.066×10⁷ × 2.65 / 3,550³ = 745 N.

#### Line temperatures from the Line List (2026-11-27)

The app's Line List master already reads the client Line List .xlsx (kept out of git; excluded locally in `.git/info/exclude`). The auto-mapping keys on Service + Line number (e.g. S + 8811951 = S8811951, as in the model's branch names) and maps:
- T2 = AT WORKING CONDITIONS Temp. ºC (operating)
- T1 = DESIGN CONDITIONS Temp Max ºC
- insulation thickness, and the mixed / gas / liquid densities

The key needs the service letter, because W8810111 and W8810112 exist too.

- `src/workspace/support-sites/line-list-temperatures.js`: the thermal checks (friction movement state, guide bounds) use each model line's **T2 operating temperature** from the Line List, unless Project Data sets that line itself. Lines not in the Line List keep Project Data's DEFAULT.
- This follows Project Data's own evidence note ("line-list master takes precedence for hot lines"). It is a view for these checks only; Project Data is not changed.
- A line listed twice with different temperatures is not used.
- The Results page lists the temperatures used and where each came from. Test: `tests/line-list-temperatures.test.mjs`.

1885S Line List, all 5 steam lines (S, phase M):

| Line | NPS | Operating T2 | Design T1 max | Insulation (HC) | Mixed density |
| --- | ---: | ---: | ---: | ---: | ---: |
| S8810101 | 10″ | 309 °C | 325 °C | 120 mm | 67 kg/m³ |
| S8810103 | 8″ | 309 °C | 325 °C | 100 mm | 67 kg/m³ |
| S8810111, S8810112, S8811951 | 6″ | 309 °C | 325 °C | 80 mm | 67 kg/m³ |

Browser Run with the real Line List in place of the sample CSV (2026-11-27):
- **EMPTY / OPE / HYD:** 87.6 / **88.7** / 104.0 kN; equilibrium PASSED, coverage 100 %.
- **Why OPE dropped:** OPE falls from 100.4 kN because the sample CSV gave 67 kg/m³ only for S8811951, so the other 4 lines used the 1,000 kg/m³ fallback (a SAMPLE ASSUMPTION). The Line List gives 67 kg/m³ for all 5.
- **Insulation:** still 0 mm, because the 1885S Project Data default (SAMPLE ASSUMPTION) takes priority over the Line List thickness. Owner decision pending.
- **Friction:** total design friction is 21,336 N over 25 sliding supports.
- **Line stop design axial (friction part):** PS-12248 4,494 N; PS-12060 2,065; PS-12240 1,126; PS-12034 (8″) 1,018; PS-12169 809; PS-12034 (6″) 578; PS-12295 545; PS-12231 443; PS-12268 255; PS-12243 and PS-12166 0.
- **Guides (SCREENING) at ΔT = 309 − 21 = 288 °C:**

| Guide | Δ (mm) | Lower – upper (N) |
| --- | ---: | ---: |
| PS-12268 | 7.63 | 2,144 – 8,578 |
| PS-12242 | 2.16 | 496 – 1,984 |
| PS-12248 | 1.01 | 3 – 153 |
| PS-12034, PS-12169, PS-12060 | riser | 0 |

Hand check: PS-12268, Δ = 1.17×10⁻⁵ × 288 × 2,263 = 7.63 mm; lower = 745 N × 2.88 = 2,145 N.

#### Insulation from the Line List (owner decision 2026-11-27)

- `load-calc-master-candidates.js` now also proposes **INSULATION_THICKNESS** from the Line List row (`insThk`), as EXACT_APPROVED_MASTER from the Line List, like the operating fluid density.
- A blank or zero thickness is not proposed, so the 0 mm configured default (SAMPLE ASSUMPTION) applies only where the Line List gives no thickness.
- Insulation density stays the owner-approved 210 kg/m³ configured default.
- Test: `tests/load-calc-master-candidates.test.mjs`.

Hand check, kg/m at 210 kg/m³:
- 6″ / 80 mm: π/4 (328.3² − 168.3²) = 0.0624 m², 13.1 kg/m
- 8″ / 100 mm: 21.1 kg/m
- 10″ / 120 mm: 31.1 kg/m

The pipes the Run counts add 1,407 kg = **13.80 kN**, exactly the EMPTY increase. Three duplicate AUTO carrier pieces (18 kg) are correctly not counted.

**1885S, browser Run with the real Line List (2026-11-27):**
- EMPTY / OPE / HYD: **101.4 / 102.5 / 117.8 kN** (was 87.6 / 100.4 / 104.0 with the sample CSV). Equilibrium PASSED, coverage 100 %, same exceptions (37 overhang, 2 branch transfers, 1 lift-off).
- Design friction: 24,565 N over 25 sliding supports.
- Line stop design axial (friction part): PS-12248 4,690 N; PS-12060 2,405; PS-12240 1,374; PS-12034 (8″) 1,236; PS-12169 996; PS-12034 (6″) 726; PS-12295 667; PS-12231 545; PS-12268 340; PS-12243 and PS-12166 0.
- Guides: unchanged (they depend on temperature and stiffness, not weight). PS-12268 2,144–8,578 N; PS-12242 496–1,984 N; PS-12248 3–153 N.
- Sample assumptions left: the 5 placeholder fitting weights. The 1,000 kg/m³ fluid fallback and the 0 mm insulation no longer apply to any 1885S line.

#### Line stop thermal push (guide / line stop plan, step 6, 2026-11-28)

`src/workspace/support-sites/support-line-stop-thermal.js`, label **SCREENING**. The shared geometry and thermal ground used with the guide check is in `thermal-bending-context.js`. On each side of a stop, its run grows towards the elbow by δ = α·ΔT·L (L = stop to elbow corner), and the run past the elbow must move sideways by δ·sin(turn). The push on the stop depends on what is past the elbow:
- **A guide there** (first from the elbow, L_b = elbow corner to that guide): 3·E·I·δ/L_b³ to 12·E·I·δ/L_b³, plus the sideways friction of the rests between.
- **No guide there:** lower = the sideways friction of its rests. There is no upper bound from this hand method, because its far end decides it:
  - more legs beyond → "needs the following legs" (multi-leg flexibility, not modelled);
  - it runs to the line end → design finding SHORT_LEG_TO_LINE_END: the force if that end were fixed (e.g. a nozzle), capped at the fully blocked force E·A·α·ΔT of the stop's run when bending would need more.
- **A side running to the line end itself:** end condition unknown, so no push is estimated.
- **A side ending at another stop:** growth blocked, design finding E·A·α·ΔT, never a load.
- **Per side:** friction (ACCURATE) + push; design = the larger side. An upper bound is shown only when every side has one; otherwise it is "open", never understated.
- Results page: the last column of the line stop table. Tests: `tests/support-line-stop-thermal.test.mjs`. Hand check on a 6″ Sch 40 L-bend, ΔT 100 °C: δ = 3.78 mm; guide 2,229 mm past the corner gives 2,433 / 9,733 N; fully blocked 855 kN.

1885S (browser Run 2026-11-28, Line List temperatures 309 °C, α 1.17×10⁻⁵):
- **Lower bounds (friction + known push):** PS-12248 4,690 N; PS-12060 2,405; PS-12295 2,361; PS-12231 2,068; PS-12268 1,862; PS-12240 1,374; PS-12034 (8″) 1,236; PS-12169 996; PS-12034 (6″) 726; PS-12243 and PS-12166 0.
- **Upper bounds:** open for all 11. Every stop has a side running to a line end or past an unguided elbow into more legs.
- **Findings ("if the line end is fixed"):** PS-12060 ≈ 739 kN (1.8 m riser); PS-12034 (8″) ≈ 378 kN; PS-12034 (6″) ≈ 114 kN; PS-12295 ≈ 6 kN; PS-12248 and PS-12166 are too short to absorb the growth at all (up to the fully blocked force, about 4.7 and 11.6 MN). Whether those line ends are nozzles, tees or free ends decides whether these matter.
- **To close the upper bounds:** a multi-leg flexibility method (e.g. the existing reference solver in `src/core/empirical-piping-mechanics/thermal-restraint-compatibility.js`, owner decision), or a CAESAR II run.

#### Thermal expansion table (placeholder, 2026-11-27)

- **Project Data:** `thermoMechanicalBasis.thermalExpansionTable` holds the expansion coefficient by material and temperature.
  - Unit mm/mm/°C. Basis MEAN_FROM_INSTALLATION: growth = coefficient × (T − 21 °C) × L.
  - Columns −29, 0, 21, 50 … 400 °C in 25 °C steps; rows are the Line List material codes: CSS, SS316L, SA825.
  - 1885S has it as an **empty placeholder, not approved**, waiting for the owner's values.
- **Template:** `project-data/thermal-expansion-table-template.csv`. Converter: `node benchmarks/checks/expansion-table-from-csv.mjs <filled.csv>` prints the Project Data value and rejects non-numbers and values that are not about 1e-5.
- **`src/workspace/support-sites/thermal-expansion-table.js`:**
  - Each line's coefficient is interpolated linearly at its operating temperature, with the material taken from the Line List.
  - Only an approved table is used. A blank cell either side, a missing row or a temperature outside the columns gives no value, and Project Data `materialElasticProperties` applies.
  - The guide check uses the growing run's line for α and the guided run's line for E.
  - The Results page states which α was used.
- Tests: `tests/thermal-expansion-table.test.mjs` (test values 1.30/1.32×10⁻⁵ at 300/325 °C give 1.3072×10⁻⁵ at 309 °C); guide bounds scale by α.

**Upload card (2026-12-03, PR #2).** The table is filled in the app: Calculation Defaults → upload the CSV, preview, approve. A wrong unit is refused with a hint and never rescaled; values outside 0.8–2.0×10⁻⁵ give a warning. Still empty for 1885S.

#### Line-end conditions (owner input; 2026-12-03, PR #2; 3D picker 2026-12-04)

- The owner says what holds each open line end the model cannot classify: **Fixed** (anchor, or a nozzle held by its equipment), **Free**, or **Continues** (the line goes on outside the model). Not set keeps it unknown.
- Saved in Project Data `topology.lineEndConditions` as the owner's decision, from either Check Topology → "Pipe continuity" or the 3D "Pipe continuity" panel (select a line end). Both use one save, so both show the same value. A saved end that no longer matches the model shows "not found".
- Used by the line stop thermal push (FIXED gives an upper bound or a "growth blocked" finding; FREE gives no push) and by movement friction (a FIXED end is a fixed point).
- 1885S: 5 line ends to set (3 model boundaries, 2 open ends), none set yet. On the client Line List, 4 line stops run to one of them. With nothing set, every number is unchanged.

**Open: α at temperature.** Project Data's α = 1.17×10⁻⁵ /°C is labelled "at 21 °C". The mean coefficient from 21 °C to 309 °C for carbon steel is higher (to be confirmed from ASME B31.3 Appendix C). Growth, and so the guide bounds, scale with it.

#### 1885S results table (guide / line stop plan, step 7, 2026-11-28)

Every support site, client Line List (insulation, densities, T2 = 309 °C), Option B, N rounded. Rebuild with `node benchmarks/checks/1885s-results-table.mjs` (`--sample` for the repo's sample Line List); the script stops with an error if a column does not add up to the Run's own total. The same run is guarded by `npm run test:e2e`.

- **ACCURATE:** EMPTY / OPE / HYD vertical, friction μ·N_OPE (μ 0.3 default), line stop axial friction (larger side).
- **SCREENING:** line stop with thermal push, and guide lateral bounds. "open" = no upper bound until the line ends (nozzle, tee or free end) are known. A FINDING is the force *if* that line end were fixed; where the leg is very short it is capped at the fully blocked growth E·A·α·ΔT.
- Friction "—": the support holds both horizontal directions (R+G+LS), or bears no load (NONE). PS-12249 lifts off (Option B), so 0 in every case.
- PS-12034 and PS-12228 each appear at two sites on two different lines (same tag in the model); kept as separate rows.
- Expansion α = 1.17×10⁻⁵ /°C (Project Data at 21 °C) until the owner's expansion table is filled; the thermal columns scale with it.

| # | Support | Line | Branch | Type | EMPTY | OPE | HYD | Friction μ·N_OPE | Line stop axial, friction | Line stop with push, lower – upper | Guide lateral, lower – upper |
| ---: | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 1 | PS-12060 | S8810101 | B1 | R+G+LS | 8,603 | 8,705 | 10,125 | — | 899 | 899 – open | 0 – 0 |
| 2 | PS-12059 | S8810101 | B1 | R | 2,930 | 2,996 | 3,913 | 899 |  |  |  |
| 3 | =1006649732/51465 | S8810101 | B3 | NONE | 0 | 0 | 0 | — |  |  |  |
| 4 | =1006649732/51478 | S8810101 | B4 | R | 1,501 | 1,501 | 1,502 | 450 |  |  |  |
| 5 | PS-12171 | S8810101 | B6 | R | 4,598 | 4,654 | 5,440 | 1,396 |  |  |  |
| 6 | PS-12166 | S8810101 | B7 | R+LS | 7,239 | 7,325 | 8,529 | 2,198 | 169 | 169 – open |  |
| 7 | PS-12034 | S8810103 | B1 | R+LS | 5,429 | 5,489 | 6,333 | 1,647 | 902 | 902 – open |  |
| 8 | PS-12228 | S8810103 | B1 | R | 2,953 | 3,006 | 3,753 | 902 |  |  |  |
| 9 | PS-12243 | S8810111 | B1 | R+LS | 2,292 | 2,327 | 2,816 | 698 | 0 | 107 – open |  |
| 10 | =1006649732/51422 | S8810111 | B1 | NONE | 0 | 0 | 0 | — |  |  |  |
| 11 | PS-12263 | S8810111 | B1 | R | 2,183 | 2,210 | 2,596 | 663 |  |  |  |
| 12 | PS-12242 | S8810111 | B1 | R+G | 2,467 | 2,506 | 3,047 | 752 |  |  | 496 – 1,984 |
| 13 | PS-12240 | S8810111 | B1 | R+LS | 3,319 | 3,370 | 4,073 | 1,011 | 1,415 | 1,415 – open |  |
| 14 | PS-12061 | S8810111 | B1 | R | 2,613 | 2,652 | 3,198 | 796 |  |  |  |
| 15 | PS-12170 | S8810111 | B2 | R | 4,031 | 4,090 | 4,922 | 1,227 |  |  |  |
| 16 | PS-12169 | S8810111 | B2 | R+G+LS | 4,031 | 4,093 | 4,951 | — | 1,227 | 1,227 – open | 580 – 2,322 |
| 17 | PS-12165 | S8810111 | B2 | R | 2,220 | 2,254 | 2,727 | 676 |  |  |  |
| 18 | PS-12297 | S8810111 | B2 | R | 210 | 212 | 236 | 63 |  |  |  |
| 19 | PS-12156 | S8810111 | B2 | R | 559 | 564 | 633 | 169 |  |  |  |
| 20 | =1006657924/39580 | S8810112 | B6 | NONE | 0 | 0 | 0 | — |  |  |  |
| 21 | PS-12034 | S8810112 | B6 | R+G+LS | 3,355 | 3,391 | 3,887 | — | 180 | 180 – open; FINDING: 114 kN if the line end is fixed | 0 – 0 |
| 22 | PS-12228 | S8810112 | B6 | R | 577 | 600 | 911 | 180 |  |  |  |
| 23 | PS-12244 | S8811951 | B2 | R | 4,520 | 4,541 | 4,832 | 1,362 |  |  |  |
| 24 | PS-12246 | S8811951 | B2 | R | 2,450 | 2,465 | 2,665 | 739 |  |  |  |
| 25 | PS-12247 | S8811951 | B2 | R | 8,552 | 8,573 | 8,863 | 2,572 |  |  |  |
| 26 | =1006649732/51254 | S8811951 | B2 | NONE | 0 | 0 | 0 | — |  |  |  |
| 27 | PS-12248 | S8811951 | B2 | R+G+LS | 4,465 | 4,488 | 4,806 | — | 4,674 | 5,372 – open | 94 – 375 |
| 28 | PS-12249 | S8811951 | B2 | R | 1,216 | 1,222 | 1,306 | 367 |  |  |  |
| 29 | PS-12250 | S8811951 | B2 | R | 3,654 | 3,659 | 3,721 | 1,098 |  |  |  |
| 30 | PS-12231 | S8811951 | B7 | R+LS | 4,984 | 5,009 | 5,354 | 1,503 | 415 | 1,972 – open |  |
| 31 | PS-12311 | S8811951 | B7 | R | 1,358 | 1,382 | 1,719 | 415 |  |  |  |
| 32 | PS-12321 | S8811951 | B7 | R | 2,329 | 2,362 | 2,819 | 709 |  |  |  |
| 33 | PS-12295 | S8811951 | B7 | R+LS | 2,789 | 2,830 | 3,401 | 849 | 709 | 2,626 – open |  |
| 34 | PS-12267 | S8811951 | B7 | R | 1,118 | 1,140 | 1,449 | 342 |  |  |  |
| 35 | PS-12268 | S8811951 | B7 | R+G+LS | 2,875 | 2,905 | 3,314 | — | 342 | 1,900 – open | 2,144 – 8,578 |
| 36 | =1006649732/51378 | S8811951 | B7 | NONE | 0 | 0 | 0 | — |  |  |  |
| | **Total** | | | | **101,421** | **102,521** | **117,843** | **23,682** | | | |

Hand checks on the table itself:
- Columns add up to the Run: EMPTY / OPE / HYD and friction differ from the Run's totals by 0.000 N.
- Friction = 0.3 × OPE, e.g. PS-12059: 0.3 × 2,996 = 899 N; PS-12244: 0.3 × 4,541 = 1,362 N.
- A line stop's axial friction is its larger side's sum: PS-12060 = PS-12059 (899, its only neighbour); PS-12240 = PS-12263 + PS-12242 = 663 + 752 = 1,415; PS-12248 = PS-12247 + PS-12246 + PS-12244 = 2,572 + 739 + 1,362 = 4,674 (the other side, PS-12250 + PS-12249 = 1,098 + 367, is smaller).
- Sample Line List totals (same script, `--sample`): 87,618 / 100,366 / 104,041 N and friction 23,114 N.

Not yet: a comparison with CAESAR II or another stiffness program for these supports (needs a run from the owner).

The table above was rebuilt on 2026-11-29 with the pipe joined (next section).

#### Pipe continuity: check and Run joins (owner-approved 2026-11-29)

**Why.** The owner named continuity the weakest link. The Run's routes are built per branch with exact ports, so on 1885S it cut the pipe into 12 pieces with 24 open ends and treated every branch boundary and every tee as a free pipe end (37 overhang transfers in OPE), while Check Topology said "Done".

**Check (preflight).** `src/workspace/routes/continuity-model.js` gives every pipe end the Run sees exactly one type, checking the geometry against the model's own branch references (HREF / TREF at HPOS / TPOS): joint, branch-off at its tee or olet, model boundary, closed end (labels only), or a problem: broken pipe, broken joint, gap, branch not at its tee, dead end, piece with no support, or "check" (several ends at one point, conflicting reference, loop). The count must balance or the check fails closed. 1885S: 6 joints, 5 branch-offs, 3 boundaries, 2 closed ends, 2 dead ends (S8810101/B3 end, S8810112/B6 end). Break tests on copies of the sample (a 40 mm joint gap, a broken pipe, a removed reference, a branch 600 mm off its tee, a line with no supports) each give the right problem.
- Check Topology lists the problems with Show in 3D, Fix and Skip (reason required, bound to that point's fingerprint; Restore). 3D Edit labels every point (red / amber skipped / green / grey) and has a "Pipe continuity" panel.
- The Run itself refuses while a problem is open (`CONTINUITY_NOT_CLEAR`), not only the button.
- Topo fix: gaps get "Fix in 3D" (both ends selected for Bridge gap / Merge nodes); gaps of 6 mm or less with agreeing references get Auto-fix, a certified MOVE_NODE draft of one end onto the other (a node merge was refused by certification at an angled instrument). Commit stays with the user.

**Run joins (results change).** The Run solves the joined routes: routes meeting at a confirmed joint are one piece (1885S: 12 -> 6), and each branch-off is held by its header at the tee or olet (two-way virtual support at the branch end, its reaction a point load on the header; branches worked before their header). Derived from the sealed inputs only; the execution record keeps the continuity hash and counts. Totals, coverage and equilibrium are unchanged; overhang transfers 37 -> 21, branch transfers 2 -> 5, lift-off releases 1 -> 0. A joint joined by the Run gives the same reactions (within 0.01 N) as the same pipe drawn as one branch (`tests/e2e-1885s-continuity-joint-equivalence.test.mjs`). Before -> after for every support: [docs/continuity-before-after-1885s.md](docs/continuity-before-after-1885s.md) (sample Line List), e.g. PS-12059 OPE 8,234 -> 3,168 N, PS-12231 1,960 -> 4,703 N, PS-12244 3,756 -> 4,297 N. Owner approved 2026-11-29; `tests/e2e/expected-1885s.mjs` updated (sample: friction 24,073 -> 23,114 N; client Line List: friction 24,565 -> 23,682 N, PS-12248 line stop 4,690 -> 4,674 N, PS-12060 2,405 -> 899 N).

**Line stops, guides and thermal push follow the joined pipe (owner-approved 2026-11-29).** Friction, line stops, guides and the thermal push are built on the same joined routes; each route leg keeps the line of its own pieces (temperature, material). The continuity check also names what is at each route end (FREE: blind, cap, plug, instrument, valve; NOZZLE; BOUNDARY; BRANCH_OFF; DEAD_END): a side that runs to a free end grows freely (no push), a run past an elbow that ends free is held only by its rests, and the other ends stay "unknown" with the end named. 1885S, client Line List ([docs/continuity-horizontal-before-after-1885s.md](docs/continuity-horizontal-before-after-1885s.md)): line stop axial friction unchanged except PS-12166 0 -> 169 N (PS-12156 across a straight reducer joint; the other joints sit at direction changes, where an axial run ends anyway); "line end unknown" 9 -> 4 stops; "if the line end is fixed" findings 7 -> 1 (PS-12034 on S8810112/B6, 114 kN; the PS-12060 739 kN finding assumed the line ended at a branch boundary); PS-12248 with push 4,674 -> 5,372 N lower; guide PS-12169 0 -> 580–2,322 N, PS-12248 3–153 -> 94–375 N. No line stop on 1885S runs to a free end yet. The results table above is rebuilt with these.

**Not changed:** the 3D Edit canonical topology (separate pieces, tees not junctions) and the TopoFix 6 mm cap. Switches: `src/workspace/routes/continuity-run-joins.js` (both on); `node benchmarks/continuity-before-after.mjs` and `node benchmarks/continuity-horizontal-before-after.mjs` compare both ways.

#### First benchmark results review (2026-11-26)

Run completes for EMPTY / OPE / HYD (87.6 / 100.4 / 104.0 kN). Force and moment equilibrium pass in all three cases (residual ≈ 1e-11 N). 37 support sites.

| Finding | Detail | Status |
| --- | --- | --- |
| Hand check | Site x 427515 (6" S8811951 B2): lever-rule between neighbouring supports gives 713.8 kg → 7,000 N vs 7,014 N reported (0.2 %, chainage-origin approximation). | Distribution arithmetic confirmed for one site. |
| 61 × OVERHANG_CANTILEVER_TRANSFER | Items beyond the last support of a route, carried as cantilever to the end support with a transfer moment. | Expected; informational. |
| 20 × UNALLOCATED_FORCE_NO_QUALIFIED_VERTICAL_SUPPORT (1,001 N) | All on 10" S8810101 branches B2 (406 N) and B3 (595 N): small branches with no bearing support. | **Fixed.** An unsupported branch gets a virtual support at its head; that reaction is applied to the host route at the BRANCH HREF fitting. Coverage now 100 % in EMPTY/OPE/HYD; equilibrium passes; 2 × BRANCH_LOAD_TRANSFERRED_TO_HOST recorded. Test: `tests/support-load-branch-transfer.test.mjs`. |
| 7 sites at 0 N | 1 LINESTOP (axial only — correct). 6 have no support type in the source (bare ATTA-150/ATTA-20 points, 2 × PENE-150 wall penetrations, and PS-12297 SREF catalogue FT17-7.6-PMP); treated as non-bearing. | Bare ATTA/PENE: acceptable. **PS-12297: needs a support-family mapping.** |
| Long pipes lumped at midpoint | Wrong finding (review read only the ledger's summary chainage). Pipes already use `allocateSupportUniformLoad` and split across supports (e.g. B2 8: 324 / 1,071 / 71 N). | No change needed. |
| Instrument =1006649732/51250 | 697 kg on a 6" line (from fitting-weight review). | Plausibility check with owner. |


**Done when:** a new user can get support loads for the benchmark within 3 clicks of opening the app, and CI guards that path.

### Phase 2 — Load Calc clarity (1 week) · fixes L4, L6, L7
**Progress 2026-11-29:**
- Results shows tags, plain status words and kN, with raw JSON under "Details for checking".
- The header shows one status line.
- The Run record (seal, authority, hashes) is folded.
- The old right-panel tools are folded and marked "not used by Run".
- Selecting a support no longer makes the Run stale. That was the cause of "Routine run ready" next to "Results stale".
- Loads now show in 3D Edit: a Support loads panel, plus "Show loads on 3D" kN labels, which is part of Phase 3.
- Pipe continuity (2026-11-29): Check Topology shows what the Run uses, problems are fixed or skipped before Run, labels and a panel in 3D Edit, and the Run joins the pipe at confirmed joints (see Phase 1, "Pipe continuity").
- Still open below: the step-state single source, error guidance, and Line List derivation.

- ~~Make one source compute the step states (counts, NEXT/blocked/done), so the cards, panels and headings agree. Add a test for it.~~ **Built 2026-12-04 (next-5 step 3, branch `step3-step-states`, draft PR #8):**
  - `workflow/step-states.js` sets every step's state, count and sentence. Only one step is "next".
  - The Input Check page no longer says "STEP 5". A stale seal is no longer counted as an input issue (L4).
  - The Input Check issues and a failed "Generate proposals" show a plain sentence and a button, with the codes under "Details for checking" (L6 in part, L7). Example: "43 pipes have no Line List entry" → [Import Line List].
  - The Enrichment ledgers and the Calculation Defaults ids still show. See AGENT-SPEC 6.9.
- ~~Plain-language pass: hide internal codes, hashes and receipts behind "Technical details".~~ Done for Results and the header, 2026-11-29 (other steps still show some codes).
- Replace error dumps with guidance. Example: "43 pipes have no Line List entry → Import Line List / derive from source".
- ~~**Derive the Line List from the source:** `Sjson.json` already carries line IDs and spec codes. Offer this as a reviewed proposal, consistent with the app's "proposals, never silent writes" rule.~~ **Built 2026-12-05 (next-5 step 5, branch `step5-line-list-proposal`, draft PR #10):** see [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md) section 6.11.
- Check the 0.00 mm CENTERLINE_CLASH findings at elbow joints, and fix the checker if they are false positives.

### Phase 3 — 3D Edit ↔ Load Calc round trip (1–2 weeks) · fixes E1–E4
- ~~Add a test for the round trip: select a pipe, *Move +Z 100 mm*, Commit, then show that Load Calc's topology and results update and go stale correctly.~~ **Built 2026-12-04 (next-5 step 4, branch `step4-3d-roundtrip`, draft PR #9):** the test passes; it found and fixed supports moving on every commit (up to 375 mm) and the Run refused after a commit with no guidance. See [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md) section 6.10.
- Work out why the benchmark shows "Basis: incomplete", and fix it or explain it in the UI. **Fixed 2026-12-05 (E1):** The 3D Edit view passed `scopeHash: null` (since the first commit), so every model showed "Basis: incomplete" and saved reviews and bookmarks were always INCOMPLETE_BASIS, never CURRENT or STALE. The editor always works on the whole model, so the scope is now "the whole model of this source" (`topologyEditWholeModelScopeHash(sourceHash)` in `viewport-presentation/topology-edit-presentation-contract.js`). 1885S now shows "Basis: current", and the hover text says in plain words what the view is tied to (or what is not known yet).
- Remove duplicate controls: one command bar, with context-sensitive actions. Target under 300 buttons in the DOM.
- Make the Engineering table a docked panel, not an overlay.
- ~~Lift the elbow "read-only" limit, or say clearly in the UI which component types can be edited.~~ **2026-12-04:** read-only rows now name the editable types (pipe, valve, tee), and a refused move says why. The limit itself stays.

### Phase 4 — Engine consolidation (2–3 weeks) · fixes L8, L9, L10
- Pick one authoritative support-load engine for "Run". Keep the others only as checks and label them in the UI, or remove them.
- Move the DN→OD table and the inlined weight master into versioned master data that loads lazily (removes 606 kB from startup).
- Split `load-calc-consumer-controller.js` and the 1,000+ line engine files along their existing step boundaries.

### Phase 5 — Product polish and release (ongoing)
- GitHub Pages deploy of `main` as a live demo (the build already uses relative paths). Needs the owner's yes: it publishes the app.
- ~~Save and reopen a project.~~ **Built 2026-12-04 (next-5 step 2, branch `step2-project-file`, draft PR #7):** "Save project" and "Open project" in the Dataset Tree. One file (`loadcalc-project.v1`) holds the model as read, the masters (the Line List as accepted values only), Project Data, the accepted values, the Check Topology skips, the Input Check and Accuracy settings. No Run results: Run again after Open. See [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md) section 6.8.
- ~~Results export: a PDF/XLSX support-load report.~~ **Done 2026-12-03 (PR #4):** the support load schedule on the Results page, exported as CSV, XLSX or a printable A3 page, loads in kN, columns in the owner-approved order. Every export refuses an out-of-date Run or open continuity. See [docs/AGENT-SPEC.md](docs/AGENT-SPEC.md) section 6.7.
- Upstream sync: a script that diffs this app's files against a newer Advanced_Analysis and reports changed and new dependencies.

## Not verified in this audit

- Numerical correctness of any support load: no run reached Results.
- ~~3D Edit commit behaviour and its effect on Load Calc.~~ Verified 2026-12-04 (next-5 step 4).
- Persistence across reloads (IndexedDB/localStorage stores exist but weren't exercised).
- Performance on models larger than the 279-entity benchmark.
