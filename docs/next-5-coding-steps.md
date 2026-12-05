# Next 5 coding steps (plan, 2026-12-04)

Written after phases 1–3 of [next-3-phases-plan.md](next-3-phases-plan.md) were merged (PRs #2, #3, #4). Read [AGENT-SPEC.md](AGENT-SPEC.md) and [handover-report-2026-12-04.md](handover-report-2026-12-04.md) first.

**Rules that hold for every step:**
- Empirical only: no beam, FE or stiffness solve of the whole system (LFEA scope).
- Keep the ACCURATE / SCREENING / ESTIMATE labels and the SAMPLE ASSUMPTION labels.
- No client documents or secrets in the repo.
- No change to a pinned number (`tests/e2e/expected-1885s.mjs`) without a before/after table and the owner's yes.
- One branch and one draft PR per step. Push and merge only on the owner's yes.

**Why these five.** Each one can be built now, without waiting for an owner file. They are ordered by how much they help the owner use what is already built:
- Steps 1–2 make the schedule repeatable and easy to reach.
- Steps 3–4 remove the two biggest sources of confusion in the app.
- Step 5 makes a second model possible.

Owner-gated work (the CAESAR II layout, the friction case, extra columns, line ends) is listed at the end. It is picked up the moment the owner sends the input, ahead of these steps.

| Step | Goal | Size | Needs from the owner |
| --- | --- | --- | --- |
| 1 | Finish Phase 1 leftovers: 3D line-end picker, spec text | small (1–2 days) | nothing |
| 2 | Save and reopen a project in one file | large (1 week) | nothing to build; a look at the file contents |
| 3 | One source for step states, plus guidance in place of error codes | medium (3–4 days) | nothing |
| 4 | 3D Edit ↔ Load Calc round-trip test, and fix what it finds | medium (3–5 days) | nothing |
| 5 | Propose the Line List from the model source | medium (4–5 days) | review of the proposals on 1885S |

---

## Step 1: finish the Phase 1 leftovers

**Why.** Line ends can be set only in Check Topology today. The owner works in 3D, where the open line ends are drawn. The spec and roadmap still describe the state before phases 1–3.

**Build:**
1. **Line-end picker in the 3D "Pipe continuity" panel.**
   - Reuse the Check Topology picker (`routes/line-end-conditions.js`: the keys, the choices Fixed / Free / Continues, the save as an owner decision).
   - Selecting a line end in the panel shows the picker. Saving writes Project Data the same way, and the Run goes out of date as for any Project Data change.
   - A saved key that no longer matches a line end shows "not found", as in Check Topology.
2. **Spec text.** Update `docs/AGENT-SPEC.md` sections 6, 9, 10 and 11, and ROADMAP:
   - the line-end, expansion-table and guide-capacity inputs;
   - the Accuracy step (step 9);
   - the support load schedule and its exports;
   - the test count.
   Update `docs/new-agent-prompt.md` to point at this plan.

**Tests:**
- One test: a save from the 3D panel gives the same Project Data value as a save from Check Topology.
- The e2e numbers are unchanged with nothing entered.

**Done when:** a line end can be set from 3D, both pickers show the same saved value, and a new agent reading AGENT-SPEC finds phases 1–3 described.

**Status (2026-12-04):** built on branch `step1-line-end-picker-3d` (HANDOVER checkpoint 0f), pushed as draft PR #6 (owner's yes, 2026-12-04); merge waits for the owner. Note: 1885S has 5 line ends to set, not 4.

---

## Step 2: save and reopen a project

**Why.** Everything the owner decides lives in one browser's storage: the model, the masters and accepted proposals, Project Data, continuity skips, the accuracy mappings. Clearing the browser, or moving to another computer, loses it. An issued schedule should be reproducible from a file. (ROADMAP Phase 5.)

**Build:**
1. **Project file format** (`src/workspace/project-file/`, pure): one JSON file, `loadcalc-project.v1`.
   - It holds: the model source (Sjson) and its hash; the masters in use and their hashes; the accepted proposals and overrides; Project Data; continuity skips with their reasons; the line-end, expansion-table and guide-capacity decisions; the accuracy settings (not the reference file).
   - It does not hold Run results. The Run is computed again on open, and the sealed input hash must come out the same.
   - A client Line List is written as the accepted values only, never the source `.xlsx`. The save dialog says so.
2. **Save** from the workspace toolbar: download the file.
3. **Open:** read the file, check the schema and hashes, and restore each store through its own public functions, never by writing raw storage.
   - Anything that does not match is listed and the open stops. Examples: a different model hash, an unknown master version, a key that no longer matches.
4. **Round trip:** after Open, Run gives the same sealed input hash and the same schedule as before the Save.

**Tests:**
- Save → clear every store → Open → Run on the 1885S sample: same sealed input hash, same schedule CSV byte for byte.
- A file with a changed model hash is refused with a plain message.
- A file from a future version is refused.

**Risks:**
- Stores that hold state the file misses. Mitigation: the round-trip test compares the sealed input hash, which covers every Run input.
- File size: Sjson is about 1 MB. That is acceptable, so no compression.

**Done when:** the round-trip test passes in Node and in the browser, and the owner has seen the file's sections listed.

**Status (2026-12-04):** built on branch `step2-project-file` (HANDOVER checkpoint 0g), pushed as draft PR #7 (owner's yes, 2026-12-04), stacked on PR #6; merge waits for the owner. The round trip passes in Node; Save and Open were checked in the browser on the sample. Two findings:
- The sealed input hash cannot come out the same after Open: the seal records the time it was made, and Open seals again. The test compares the sealed content without that time, and the schedule CSV with its three seal-time lines ("Run id", "Sealed input hash", "Project Data hash") set aside. Every other byte matches.
- The schedule's "Project Data hash" is the hash of the profile the Run projects, which carries the seal hash, so it changes at every new seal even when Project Data does not.
Limits: only the bundled piping class, weight and material map masters can be saved; a model with 3D edits cannot be saved yet; the 3D inline replacement tool needs the Line List file loaded again after Open (its source rows are not saved).

---

## Step 3: one source for step states, and guidance in place of error codes

**Why.** ROADMAP findings L4, L6 and L7, still open:
- the step cards, panels and headings each count blockers their own way, and can disagree;
- some steps still show internal codes;
- a failed "Generate proposals" lists codes without saying what to do.

**Build:**
1. **Step-state builder** (`src/workspace/workflow/step-states.js`, pure).
   - From the stores' snapshots it returns, for each of the 10 Load Calc steps: state (done / next / blocked / waiting), the count, and one sentence.
   - The step bar, the step cards and each page heading read only this. Remove the other counters.
   - Only one step is "next" at a time.
2. **Guidance messages:** a table from each blocker code to a plain sentence and an action button. Example: "43 pipes have no Line List entry" → [Import Line List].
   - Codes stay under "Details for checking", as Results already does.
   - Start with the codes the 1885S flow and the empty app actually show.

**Tests:**
- The builder on: an empty app, the sample before Run, the sample after Run, and an out-of-date Run. Exactly one "next", and the counts equal the panels' lists.
- Every code the 1885S flow can raise has a message (a test walks the code list).

**Done when:** on a fresh load and through the sample flow, every card, panel and heading agree, and no raw code is shown outside the details folds.

**Status (2026-12-04):** built on branch `step3-step-states` (HANDOVER checkpoint 0h), pushed as draft PR #8 (owner's yes, 2026-12-04), stacked on PR #7; merge waits for the owner. Load Calc has 9 numbered steps, not 10. Spec: AGENT-SPEC 6.9.
- The step bar, the page headings and the Run page's pill agree on the sample, in the browser.
- The Input Check, Run, Results, Master Data and Check Topology pages show no raw code outside their folds.
- Still open: the Enrichment ledgers (field ids, authority names, coverage causes) and the Calculation Defaults status and method ids. These are ids, not blocker codes, and are not yet given plain words.

---

## Step 4: 3D Edit ↔ Load Calc round-trip test

**Why.** It is still not proven that a 3D Edit commit updates the Load Calc inputs and marks the Run out of date (ROADMAP E1, E2, Phase 3). The schedule export relies on that "out of date" check.

**Build:**
1. **Headless test** (`tests/e2e/`, same singleton run as the e2e suite):
   - select a pipe, Move +Z 100 mm, Commit;
   - check: topology rebuilt; the Run is out of date; schedule export is blocked;
   - Run again: the loads change only on the routes that pipe touches, and equilibrium still passes.
2. **Fix what it finds.** Known suspects:
   - "Basis: incomplete" on 1885S;
   - the draft staying at "0 edits" after Move +Z;
   - selection jumping to another node.
   Each fix gets its own commit and test.
3. **UI:** say clearly in 3D which component types can be edited (elbows are read-only today).

**Tests:** the round trip above, plus one test per fix.

**Risks:** a fix in the 3D topology code may move a pinned number. If it does, stop and give the owner a before/after table.

**Done when:** the round-trip test passes, and an edit in 3D is followed by "out of date" in Load Calc, every time.

**Status (2026-12-04):** built on branch `step4-3d-roundtrip` (HANDOVER checkpoint 0i), pushed as draft PR #9 (owner's yes, 2026-12-04), stacked on PR #8; merge waits for the owner. Spec: AGENT-SPEC 6.10.
- The round-trip test (`tests/e2e-1885s-3d-edit-roundtrip.test.mjs`) passes. It is in `tests/`, not `tests/e2e/`, because helpers there are not test files.
- What it found, each fixed with its own commit and test:
  - **Supports moved on every commit.** The writeback snapped each support to its resolved node, so moving one pipe moved 34 of 36 support sites on 1885S, by up to 375 mm. Now a support moves only when its own node moved, by that node's displacement.
  - **The Run was refused after a commit**, with "Accepted enrichment records are stale", while the bar showed Enrichment done. Enrichment is now next with "Re-check values" and says which button to press.
  - **A refused move showed a code.** It now says how many supports sit on that pipe and what to do instead. Rows with no editor name the types that can be edited (pipe, valve, tee).
- The suspects: the draft did not stay at "0 edits" and the selection did not jump, in the test or in the browser. Move +Z is refused (button disabled, with a reason) on any node whose pipes carry a support: 125 of the 169 nodes can be moved on 1885S. "Basis: incomplete" (ROADMAP E1) was not looked into.
- Still open: the "Professional operations" panel shows "NEEDS_INPUT … edgeId is required." when a node is selected (raw text, there before this step).
- Pinned numbers: unchanged.

---

## Step 5: propose the Line List from the model source

**Why.** Every pipe needs a Line List row, so no model reaches Results without one (ROADMAP L1). The model source already carries the line ids and spec codes. Offering them as reviewed proposals:
- lets a second, non-client model be run, to show the method is not tuned to 1885S;
- fills gaps in a partial Line List.

**Build:**
1. **Derivation** (`src/workspace/line-list/derive-from-source.js`, pure).
   - From Sjson, take each pipe's line id, spec code, size and, where present, temperature, fluid and insulation.
   - Return proposal rows, each with its source attribute.
   - Never fill a value the source does not carry. Leave it blank and list it.
2. **Review in Master Data:** the proposals sit next to the uploaded Line List, marked "from the model", and must be approved like any other proposal.
   - An uploaded Line List value always wins.
   - A difference between the two is listed.
3. **Labels:** any value used only because the source carried it is named on Results and on the schedule, the way SAMPLE ASSUMPTIONS are.

**Tests:**
- On 1885S: the derived line ids match the sample Line List's 5 lines.
- No value is invented.
- Uploaded values win.
- With the sample Line List, the e2e numbers are unchanged.

**Done when:** a model with no Line List can reach Input Check with every missing value listed, and 1885S with the sample Line List gives the same numbers as today.

**Status (2026-12-05):** built on branch `step5-line-list-proposal` (HANDOVER checkpoint 0j), pushed as draft PR #10 (owner's yes, 2026-12-05), stacked on PR #9; merge waits for the owner. Spec: AGENT-SPEC 6.11.
- The 1885S source has no line attributes of its own. Each branch name carries them (`/ASIM-1885-10"-S8810101-91261M7-HC-01/B1`): line number, service, piping class and size. Those are proposed; material, phase, density, insulation thickness and T2 stay blank and are listed.
- On 1885S the 5 derived lines equal the sample Line List's 5 lines, with the same service, class and size.
- Master Data → Line List shows "Line List rows from the model" with Approve per line and Approve all. Uploaded rows win; a difference is listed. Results and the schedule name each line whose row came from the model.
- With no Line List: approving gives every pipe its line, Master Data is done, the Run goes out of date, and Input Check lists what is left. On the 1885S profile that is 1 Project Data entry (the operating fluid densities cite the uploaded Line List by its hash), and the missing densities fall back to the labelled Project Data DEFAULT.
- Found on the way, fixed with its own test: the step bar called Input Check READY from the last saved report while its page listed new issues. The live count now wins.
- With the sample Line List nothing is proposed or changed, so the pinned numbers stay as they are.
- Not done: a second, non-client model has not been run.

**All five steps merged to `main` on 2026-12-05** (owner's "merge"): PR #5 (this plan) and PRs #6–#10, in order, as merge commits.

---

## Picked up first when the owner sends the input

| Input | Work it starts | Size |
| --- | --- | --- |
| CAESAR II result for 1885S | Add its restraint-summary layout to `accuracy/reference-import.js`, run the Accuracy step, record the figure in ROADMAP ("Accuracy target"), and agree any method follow-ups | 1–2 days |
| Small-load floor | Entered on the Accuracy page; no code | none |
| Friction load case (OPE or HYD) | OPE is built. HYD would add a column choice in `support-load-schedule.js` and the Results friction table | half a day |
| Extra schedule columns | Add after the last column, with tests | half a day per column |
| Line ends, expansion table, guide capacities | Entered in the app; no code. Then run the what-if script on the computer with the client Line List, and write the doc for the owner | half a day |
| PTFE slide plates (μ 0.1) | Per-tag μ in Project Data, shown on Results and the schedule | 1 day |
| A second, non-client model | Run it end to end after step 5 | 1–2 days |

## Later (not in the five)

- Split `load-calc-consumer-controller.js` (1,491 lines) and `support-load-distribution-v3.js` (1,597 lines) along their step boundaries (ROADMAP Phase 4).
- Move the DN→OD table and the 606 kB weight master into lazy master data.
- Across-pipe (lateral) movement friction near elbows (SCREENING).
- GitHub Pages demo of `main`. It publishes the app, so it needs the owner's yes.
