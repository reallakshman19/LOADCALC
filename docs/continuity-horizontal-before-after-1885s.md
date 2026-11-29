# 1885S line stops, guides and thermal push: today vs. following the joined pipe (client Line List)

Approved by the owner on 2026-11-29; the joined values are now the Run's results.

Made by `node benchmarks/continuity-horizontal-before-after.mjs`. Friction total (all sliding supports) 23,682 -> 23,682 N.

Line stop axial friction (ACCURATE): larger side, N; supports counted on each side.

| Line stop | Design, today | Design, joined | Change | Sides today | Sides joined |
|---|---:|---:|---:|---|---|
| PS-12248 | 4,674 | 4,674 | +0% | S:3 E:2 | S:3 E:2 |
| PS-12231 | 415 | 415 | +0% | S:0 E:1 | S:0 E:1 |
| PS-12295 | 709 | 709 | +0% | S:1 E:0 | S:1 E:0 |
| PS-12268 | 342 | 342 | +0% | S:1 E:0 | S:1 E:0 |
| PS-12034 | 180 | 180 | +0% | S:1 E:0 | S:1 E:0 |
| PS-12240 | 1,415 | 1,415 | +0% | S:2 E:1 | S:1 E:2 |
| PS-12243 | 0 | 0 |  | S:0 E:0 | S:0 E:0 |
| PS-12169 | 1,227 | 1,227 | +0% | S:2 E:1 | S:1 E:2 |
| PS-12034 | 902 | 902 | +0% | S:1 E:0 | S:1 E:0 |
| PS-12060 | 899 | 899 | +0% | S:1 E:0 | S:0 E:1 |
| PS-12166 | 0 | 169 | new | S:0 E:0 | S:0 E:1 |

Line stop with thermal push (SCREENING): lower – upper, N; line end kinds from the continuity check.

| Line stop | Today | Joined | Status today -> joined | Findings | Line ends (joined) |
|---|---|---|---|---|---|
| PS-12248 | 4,674 – open | 5,372 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED | 1 -> 0 | – |
| PS-12231 | 1,972 – open | 1,972 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED | 0 -> 0 | – |
| PS-12295 | 2,626 – open | 2,626 – open | CALCULATED -> CALCULATED | 1 -> 0 | – |
| PS-12268 | 1,900 – open | 1,900 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED_LINE_END_UNKNOWN | 0 -> 0 | BOUNDARY |
| PS-12034 | 180 – open | 180 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED_LINE_END_UNKNOWN | 1 -> 1 | BRANCH_OFF, DEAD_END |
| PS-12240 | 1,415 – open | 1,415 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED | 0 -> 0 | – |
| PS-12243 | 0 – open | 107 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED | 0 -> 0 | – |
| PS-12169 | 1,227 – open | 1,227 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED | 0 -> 0 | – |
| PS-12034 | 902 – open | 902 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED_LINE_END_UNKNOWN | 1 -> 0 | BOUNDARY |
| PS-12060 | 899 – open | 899 – open | CALCULATED_LINE_END_UNKNOWN -> CALCULATED_LINE_END_UNKNOWN | 1 -> 0 | BOUNDARY |
| PS-12166 | 0 – open | 169 – open | CALCULATED -> CALCULATED | 2 -> 0 | – |

Summary: today bounded 0, line end unknown 9, findings 7; joined bounded 0, line end unknown 4, findings 1.

Guide lateral (SCREENING), N: PS-12248 3–153 -> 94–375; PS-12268 2,144–8,578 -> 2,144–8,578; PS-12034 0–0 -> 0–0; PS-12242 496–1,984 -> 496–1,984; PS-12169 0–0 -> 580–2,322; PS-12060 0–0 -> 0–0.
