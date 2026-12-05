# Next 3 phases of coding (plan, 2026-11-30)

Written after movement-based friction. Read [AGENT-SPEC.md](AGENT-SPEC.md) first.

**Status 2026-12-04: done.** Phases 1–3 are merged (PRs #2, #3, #4). What is still open moved to [next-5-coding-steps.md](next-5-coding-steps.md):
- Phase 1: the 3D line-end picker and the spec text.
- Phase 2: step 6, which waits for the owner's CAESAR II file.

All three phases keep the owner rules: empirical only (no whole-system stiffness solve), ACCURATE / SCREENING / ESTIMATE labels, SAMPLE ASSUMPTIONS labelled, no client documents in the repo, and no change to pinned numbers without the owner's yes.

| Phase | Goal | Needs from the owner to build | Needs from the owner to finish |
| --- | --- | --- | --- |
| 1 | Owner inputs in the app: line ends, expansion table, guide capacities | nothing | the values ("later") |
| 2 | Accuracy check against a stiffness reference (CAESAR II) | nothing (synthetic reference) | a CAESAR II result for 1885S |
| 3 | Support load schedule: the deliverable | column list approval | — |

Why this order:
- Phase 1 turns the open "line end unknown" and "if the line end is fixed" items into answers the moment the owner enters a value, with no code change at that point.
- Phase 2 measures the 10 % target; the owner agreed it is needed.
- Phase 3 packages the results for issue. It comes last so the schedule carries the line-end and accuracy information.

---

## Phase 1: owner inputs in the app

**Why.** Three results wait on owner data:
- 4 line stops run to a line end of unknown kind;
- 1 "if the line end is fixed" finding (PS-12034, about 114 kN);
- the movement in mm and the thermal bounds use one α for every material.

Today an owner value means editing JSON. The owner said "later", so build the inputs now. Until a value is entered, nothing changes.

**Steps (one commit each):**
1. **Line-end conditions in Project Data.**
   - New field `topology.lineEndConditions`: `{ "<line end key>": "FIXED" | "FREE" | "CONTINUES" }`.
   - The key is stable across reloads: branch id + START/END + rounded position, the same way the continuity fingerprints are made. Unset means today's behaviour.
   - Add the field to `project-data-fields.js`, the empty value to the 1885S profile (approved, empty), and a validator test.
2. **Line-end review on Check Topology.**
   - In the "Pipe continuity" section, list every BOUNDARY, NOZZLE, DEAD_END (skipped) and UNKNOWN line end, with Show in 3D and a picker: Fixed (anchor or held nozzle) / Free / Continues (unknown stiffness).
   - Saving writes Project Data as a reviewed value, never silently.
   - The same picker goes in the 3D "Pipe continuity" panel.
3. **Use it in the thermal push** (`support-line-stop-thermal.js`, SCREENING):
   - FREE: no push (as for blind ends today).
   - FIXED: the side becomes bounded. The finding force (`forceIfLineEndFixedN`, capped at E·A·α·ΔT) becomes that side's upper bound, labelled SCREENING.
   - CONTINUES: stays unknown.
   - Tests: an L-bend with each choice; the 1885S client run with a what-if value in the test only, not saved.
4. **Use it in movement-based friction** (`support-movement-friction.js`):
   - A FIXED run end is a fixed point. A run with no stop grows from it instead of its neutral point.
   - A run with a stop and a FIXED end gets the two-fixed-points rule: no sliding between, plus a design finding.
   - Tests: an end held on a run with no stop, and one on a run with a stop.
5. **Expansion table in the app.**
   - On the Calculation Defaults (Project Data) screen: upload the CSV template (`project-data/thermal-expansion-table-template.csv`).
   - Show a preview table with a check: values in mm/mm/°C, temperatures rising, within 0.8–2.0×10⁻⁵ for carbon and stainless steels.
   - Approve to write `thermoMechanicalBasis.thermalExpansionTable`. Reuse `benchmarks/checks/expansion-table-from-csv.mjs` logic, moved into `src/`.
   - Tests: CSV parse, a bad unit refused, approve then α per line.
6. **Guide capacities** on the Restraints tab: a DEFAULT value plus per-tag rows, saved to `restraintPolicy.guideLateralCapacityN`. The too-close flag then shows on Results.
7. **Docs and expected values.**
   - With nothing entered, every pinned number is unchanged, and the e2e suite proves it.
   - Record the what-if results (each line end FIXED, then FREE) in a doc for the owner.

**Acceptance:**
- Entering a line end or table value changes only the parts that depend on it.
- The Run goes "out of date" as for any Project Data change.
- No pinned number changes with empty inputs.
- The 3D and Results labels name the entered condition.

**Risks:**
- A line-end key that moves when the model is edited. Mitigation: key on branch + side + position rounded to 1 mm, and show orphaned entries as "not found" instead of dropping them.

---

## Phase 2: accuracy check against a stiffness reference

**Why.** The owner's target is each support's vertical load within about 10 % of a stiffness-based reference, and the owner agreed the check is needed. Today only route S8811951/B2 is compared, and only against an internal beam (`benchmarks/checks/route-b2-*.mjs`). The reference is an outside program's result. Loading it is allowed; computing it in LOADCALC is not (that is LFEA scope).

**Steps:**
1. **Reference format and parser** (`src/workspace/accuracy/reference-import.js`, pure). Accept:
   - (a) a generic CSV: `node or tag, load case, FX, FY, FZ` in N or kN;
   - (b) a CAESAR II restraint summary exported as text or CSV.
   The parse result names its units and cases, and refuses rows it cannot read, listing them rather than skipping them silently.
2. **Mapping a reference node to a support site.**
   - Use the tag where the reference has one. Otherwise, propose by position (node coordinates within the grouping tolerance), shown for review.
   - Save approved mappings (built 2026-12-03 in `accuracy/accuracy-settings-store.js`, not Project Data: Project Data is sealed into the Run, and a mapping changes no load).
   - Load case mapping: EMPTY / OPE / HYD → the reference case names.
3. **Comparison** (`src/workspace/accuracy/accuracy-comparison.js`, pure). Per support and case:
   - LOADCALC vertical, reference vertical, difference in N and %, and pass if within 10 %.
   - A small-load rule: below a floor, compare in N instead of %, since a percentage of a near-zero load means nothing. The owner sets the floor, for example 500 N.
   - Totals: the share of supports within 10 % per case, the worst 5, and Σ applied versus the reference Σ (a check that the same weight is in both).
   - Friction and line stop (ACCURATE) are compared only where the reference has the same restraint model; otherwise "not comparable".
4. **Accuracy page** (Load Calc, a tab next to Results). Upload, mapping review, then a table coloured within / outside 10 % with exact numbers, and one line, for example "OPE: 31 of 34 supports within 10 %".
   - SCREENING results are shown for information and never counted.
   - The reference file is kept in the browser only, and never committed if it is a client document.
5. **Synthetic reference for tests.** Build a reference CSV from `benchmarks/checks/route-b2-data.mjs` (the independent beam), and test parser → mapping → comparison end to end. The B2 supports should land within 1 %, the same as the current hand check.
6. **The owner's CAESAR II file:** run it locally and record the figure in ROADMAP ("Accuracy target"). Agree any method follow-ups with the owner.

**Acceptance:**
- The synthetic reference passes.
- A deliberately wrong reference (one support 20 % off) is flagged.
- Unmapped supports and unread rows are listed, never dropped.
- The headline figure counts ACCURATE results only.

**Risks:**
- CAESAR II report layouts vary. Mitigation: support the generic CSV first, then add one CAESAR II layout from the owner's file.
- Restraint model differences (CAESAR friction or gaps): compare vertical first.

---

## Phase 3: support load schedule (the deliverable)

**Why.** The Results page is for checking. A support designer needs one schedule per Run that can be sent, printed or loaded into a spreadsheet, with the labels and assumptions on it. This was also ROADMAP Phase 5 ("Results export").

**Steps:**
1. **Schedule builder** (`src/workspace/report/support-load-schedule.js`, pure). One row per support site:
   - tag, type code, line, branch, position (E / N / U);
   - EMPTY / OPE / HYD vertical;
   - design friction and movement-based friction, and pipe movement (mm, ESTIMATE);
   - line stop design and net, and with push lower–upper (SCREENING);
   - guide lower–upper (SCREENING);
   - findings (lift-off, too close to elbow, "if line end fixed"), labels;
   - SAMPLE ASSUMPTION flags for inputs that touch this support.
   Header: model hash, Run id, sealed input hash, continuity hash, skipped continuity points with their reasons, date, and "Current" or "Out of date".
2. **Exports:**
   - CSV: plain, one header row, N with no rounding.
   - XLSX: the `xlsx` dependency is already there; one sheet for the schedule, one for assumptions and skips, one for notes.
   - A printable HTML page with the labels in words and kN to 0.1, for print to PDF from the browser.
3. **Rules:**
   - Export is blocked when the Run is out of date or continuity is not clear.
   - SCREENING values are never put in a column headed as a design load. They have their own columns, labelled.
   - Skipped continuity points and SAMPLE ASSUMPTIONS are always on the schedule.
4. **Tests:**
   - The schedule columns add up to the Run's totals (as `1885s-results-table.mjs` does).
   - CSV round trip.
   - Out of date blocks export.
   - The labels are present.
   - The 1885S sample schedule is checked against the expected values.
5. **The owner reviews the column list** before step 2. It is their deliverable, so the column order and names are theirs to set. (2026-12-03: order OK, loads in kN; see [support-load-schedule-columns.md](support-load-schedule-columns.md).)

**Acceptance:**
- One click from Results gives a CSV, XLSX and printable page.
- The numbers equal the Results page (exact N in CSV).
- An out-of-date Run cannot be exported.
- Every SCREENING value and every assumption is labelled in words.

---

## Smaller items to fit in

- Across-pipe (lateral) movement friction near elbows. This is SCREENING, because it needs the bending of the run past the elbow.
- Treat any reducer as in-line whatever its eccentricity (ROADMAP note).
- ROADMAP Phase 2 and 3 items: the step-state single source, error guidance, deriving the Line List from the source, and the 3D Edit ↔ Load Calc round-trip test.
- A second benchmark model, to show the method is not tuned to 1885S. It needs a non-client model from the owner.
