# Support load schedule: column list (owner review 2026-12-03)

Phase 3 of [next-3-phases-plan.md](next-3-phases-plan.md). The schedule is the owner's deliverable, so the column order and names are theirs to set.

**Owner answers, 2026-12-03:**
1. The column order and names below: OK.
2. Units: **kN** in the export (positions and movement stay in mm).
3. and 4. were not clear as asked. They are reworded below, and the defaults hold until the owner answers.

Exports built: CSV, XLSX and a printable page, from the Results page ("Support load schedule").

Built so far: `src/workspace/report/support-load-schedule.js` (one row per support, from the same Run results as the Results page). See it with:

```
node benchmarks/checks/1885s-support-load-schedule.mjs --sample
```

## Columns (draft order)

| # | Column | Unit | Label | Source |
|---:|---|---|---|---|
| 1 | No | | | Row number. Sorted by line, branch, tag. |
| 2 | Support tag | | | PS tag, or the support's model id when it has no tag. |
| 3 | Type | | | R, G, LS, R+G+LS … (model or your Restraints review). |
| 4 | Line | | | Line List line. |
| 5 | Branch | | | Model branch (B1, B2 …). |
| 6–8 | E, N, U | mm | | Support position. |
| 9–11 | EMPTY / OPE / HYD vertical | kN | ACCURATE | Three-moment continuous span with lift-off. |
| 12 | Friction, design (μ·OPE) | kN | ACCURATE | μ × OPE vertical. Blank where the support holds the pipe. |
| 13 | Friction acts | | | along / across / along or across / held. |
| 14 | Friction from pipe movement | kN | ACCURATE | From the run's fixed point. |
| 15–16 | Line stop axial, design / net | kN | ACCURATE | Friction the stop takes. |
| 17 | Pipe movement along the pipe | mm | ESTIMATE | α·ΔT·distance from the fixed point. |
| 18–19 | Line stop with thermal push, lower / upper | kN | SCREENING | Bounds. Upper is blank when the far end is unknown. |
| 20–21 | Guide lateral, lower / upper | kN | SCREENING | Guided cantilever bounds. |
| 22 | Findings | | | Lift-off, guide too close to the elbow, "if the line end is fixed …", growth blocked. |
| 23 | SAMPLE ASSUMPTION inputs | | | Placeholder fitting weights that reach this support (N of OPE), and fallback fluid density on its line. |

Model items the restraint table marks "not a support" (type NONE; 5 in the 1885S sample, each 0 N) are left out of the rows but listed on the schedule.

**Rules already in the builder:**
- SCREENING and ESTIMATE values are never in a design load column. Their headings end in [SCREENING] or [ESTIMATE].
- Every schedule also carries:
  - a header: method, Run id, sealed input hash, model hash, Project Data hash, date, and "Current" or "Out of date";
  - the skipped continuity points with your reasons;
  - every SAMPLE ASSUMPTION;
  - short notes on the method.
- Export is blocked when the Run is out of date or a continuity point is open.
- The CSV and XLSX hold kN (N / 1000 exactly) and mm, unrounded. The printable page rounds to 0.1.

## Still open (reworded)

3. **Which case should friction use?** Friction on a sliding support = μ × the support's vertical load. Today it uses the OPE load (pipe plus operating contents, at operating temperature). The other choice is HYD (full of test water), which is heavier, so friction would be higher. Hydrotest is done cold, though, so the pipe does not grow and nothing slides. **Default: OPE.** The thermal columns (pipe movement, line stop push, guide bounds) only exist hot, so they stay OPE either way.
4. **Any column missing for your support designers?** Examples: pipe size (NPS), the support's elevation above grade, the design temperature, or the Line List document number. **Default: none added.** Name any you want and they are added after the last current column.
