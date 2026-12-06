# 1885S sample: LOADCALC against a frame (stiffness) reference (port step 4)

## Summary

- **Reference:** Simplified_Analysis's 3D Calc frame method (a linear 3D stiffness solve), run locally on the 1885S **sample** geometry. Nothing from the client is used. The model was exported by LOADCALC with **the Run's own masses per case**, so only the method differs.
  - Rests lift off: a rest that would pull down is released, and the case is solved again.
  - Line ends are free, as in the Run.
  - Weight balances exactly: 87.62 / 100.37 / 104.04 kN for EMPTY / OPE / HYD.
- **Result:** EMPTY has **19 of 31** supports within 10 %; OPE and HYD have **18 of 31**. The target is about 90 %, so LOADCALC's three-moment Run does **not** meet it on this model against this reference.
- **Where the misses are:**
  1. **Within about 2 m of a branch-off, riser or free/dead end** (=1006649732/51478 +71 %, PS-12171 −45 %, PS-12059, PS-12156, PS-12228 ×2). Here the load path is 3D:
     - the frame carries load through the tee and around the riser;
     - the Run splits the model into routes and passes branch loads at the tee;
     - PS-12059 lifts off in the frame but carries 2–3 kN in the Run.
  2. **The middle of line S8811951**, where load moves between neighbours: PS-12250 +45 %, PS-12249 −27 %, PS-12231 −28 %, PS-12246 and PS-12267 −14 %, and PS-12311 lifts off in the frame. These supports are far from branches and risers. The cause is **not pinned down yet**. Likely candidates:
     - flat bends, where bending in one leg becomes twisting in the other, which the plan-length three-moment beam does not model;
     - unequal neighbouring spans.
- **What the reference simplifies:**
  - elbows are straight chords with the pipe's own stiffness (no flexibility factor);
  - a branch is joined at its host chainage by a short pipe;
  - no friction;
  - only vertical, guide and line-stop directions are held.

  A CAESAR II run would be the stronger reference.
- **LOADCALC is unchanged:** it only reads the file in the Accuracy step. No pinned result changes.

## How to repeat

1. LOADCALC: `node benchmarks/checks/1885s-frame-model-export.mjs D:/CodeE/_cache/tmp/1885s-frame-model.json`
2. Simplified_Analysis: `node scripts/frame-reference-from-model.mjs D:/CodeE/_cache/tmp/1885s-frame-model.json benchmarks/references/1885s-sample-frame-reference.csv` (the output path is in LOADCALC)
3. LOADCALC: `node benchmarks/checks/1885s-frame-reference-compare.mjs --md out.md`, or upload the CSV in the Accuracy step. The two shared tags (PS-12034, PS-12228) come with no tag and match by position, so approve the four position proposals there.


Reference file: 93 rows, 0 errors. Mapping: 27 TAG, 4 SAVED.

LOADCALC method class: ACCURATE (counted toward the accuracy target; this is the method class, not a pass).

## EMPTY: 19 of 31 supports within 10 %

Weight: LOADCALC vs reference -0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| =1006649732/51478 | R | 1.47 | 0.86 | 70.7 % | PERCENT | OUTSIDE |
| PS-12034 | R+G+LS | 2.90 | 2.88 | 0.8 % | PERCENT | WITHIN |
| PS-12034 | R+LS | 4.70 | 4.60 | 2.3 % | PERCENT | WITHIN |
| PS-12059 | R | 2.18 | 0.00 | 2.18 kN | SMALL_LOAD | OUTSIDE |
| PS-12060 | R+G+LS | 7.46 | 7.56 | -1.2 % | PERCENT | WITHIN |
| PS-12061 | R | 2.11 | 2.11 | 0.1 % | PERCENT | WITHIN |
| PS-12156 | R | 0.49 | 0.19 | 0.30 kN | SMALL_LOAD | OUTSIDE |
| PS-12165 | R | 1.79 | 1.82 | -1.8 % | PERCENT | WITHIN |
| PS-12166 | R+LS | 6.23 | 6.37 | -2.2 % | PERCENT | WITHIN |
| PS-12169 | R+G+LS | 3.25 | 3.29 | -1.3 % | PERCENT | WITHIN |
| PS-12170 | R | 3.27 | 3.31 | -1.1 % | PERCENT | WITHIN |
| PS-12171 | R | 3.96 | 7.09 | -44.2 % | PERCENT | OUTSIDE |
| PS-12228 | R | 0.29 | 0.37 | -0.08 kN | SMALL_LOAD | OUTSIDE |
| PS-12228 | R | 2.31 | 2.02 | 14.6 % | PERCENT | OUTSIDE |
| PS-12231 | R+LS | 4.68 | 6.49 | -27.9 % | PERCENT | OUTSIDE |
| PS-12240 | R+LS | 2.68 | 2.68 | -0.0 % | PERCENT | WITHIN |
| PS-12242 | R+G | 1.97 | 2.05 | -4.0 % | PERCENT | WITHIN |
| PS-12243 | R+LS | 1.84 | 1.98 | -7.1 % | PERCENT | WITHIN |
| PS-12244 | R | 4.25 | 3.97 | 7.1 % | PERCENT | WITHIN |
| PS-12246 | R | 2.27 | 2.66 | -14.7 % | PERCENT | OUTSIDE |
| PS-12247 | R | 8.28 | 8.13 | 1.9 % | PERCENT | WITHIN |
| PS-12248 | R+G+LS | 4.18 | 3.90 | 7.4 % | PERCENT | WITHIN |
| PS-12249 | R | 1.01 | 1.39 | -27.5 % | PERCENT | OUTSIDE |
| PS-12250 | R | 3.46 | 2.38 | 45.4 % | PERCENT | OUTSIDE |
| PS-12263 | R | 1.83 | 1.71 | 6.9 % | PERCENT | WITHIN |
| PS-12267 | R | 0.83 | 0.97 | -14.0 % | PERCENT | OUTSIDE |
| PS-12268 | R+G+LS | 2.50 | 2.40 | 4.0 % | PERCENT | WITHIN |
| PS-12295 | R+LS | 2.27 | 2.34 | -3.2 % | PERCENT | WITHIN |
| PS-12297 | R | 0.19 | 0.14 | 0.05 kN | SMALL_LOAD | WITHIN |
| PS-12311 | R | 1.05 | 0.00 | 1.05 kN | SMALL_LOAD | OUTSIDE |
| PS-12321 | R | 1.91 | 1.97 | -2.9 % | PERCENT | WITHIN |

## OPE: 18 of 31 supports within 10 %

Weight: LOADCALC vs reference -0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| =1006649732/51478 | R | 1.47 | 0.86 | 70.6 % | PERCENT | OUTSIDE |
| PS-12034 | R+G+LS | 3.43 | 3.41 | 0.8 % | PERCENT | WITHIN |
| PS-12034 | R+LS | 5.61 | 5.51 | 1.8 % | PERCENT | WITHIN |
| PS-12059 | R | 3.17 | 0.00 | 3.17 kN | SMALL_LOAD | OUTSIDE |
| PS-12060 | R+G+LS | 8.99 | 9.25 | -2.8 % | PERCENT | WITHIN |
| PS-12061 | R | 2.70 | 2.70 | 0.0 % | PERCENT | WITHIN |
| PS-12156 | R | 0.56 | 0.15 | 0.41 kN | SMALL_LOAD | OUTSIDE |
| PS-12165 | R | 2.29 | 2.34 | -2.0 % | PERCENT | WITHIN |
| PS-12166 | R+LS | 7.52 | 7.84 | -4.1 % | PERCENT | WITHIN |
| PS-12169 | R+G+LS | 4.16 | 4.22 | -1.3 % | PERCENT | WITHIN |
| PS-12170 | R | 4.16 | 4.21 | -1.1 % | PERCENT | WITHIN |
| PS-12171 | R | 4.80 | 8.70 | -44.8 % | PERCENT | OUTSIDE |
| PS-12228 | R | 0.63 | 0.76 | -18.0 % | PERCENT | OUTSIDE |
| PS-12228 | R | 3.11 | 2.72 | 14.3 % | PERCENT | OUTSIDE |
| PS-12231 | R+LS | 4.70 | 6.52 | -27.9 % | PERCENT | OUTSIDE |
| PS-12240 | R+LS | 3.43 | 3.43 | -0.0 % | PERCENT | WITHIN |
| PS-12242 | R+G | 2.55 | 2.66 | -4.0 % | PERCENT | WITHIN |
| PS-12243 | R+LS | 2.35 | 2.48 | -5.4 % | PERCENT | WITHIN |
| PS-12244 | R | 4.30 | 4.05 | 6.1 % | PERCENT | WITHIN |
| PS-12246 | R | 2.28 | 2.65 | -14.1 % | PERCENT | OUTSIDE |
| PS-12247 | R | 8.31 | 8.16 | 1.8 % | PERCENT | WITHIN |
| PS-12248 | R+G+LS | 4.20 | 3.92 | 7.4 % | PERCENT | WITHIN |
| PS-12249 | R | 1.02 | 1.40 | -27.4 % | PERCENT | OUTSIDE |
| PS-12250 | R | 3.47 | 2.39 | 45.3 % | PERCENT | OUTSIDE |
| PS-12263 | R | 2.25 | 2.09 | 7.7 % | PERCENT | WITHIN |
| PS-12267 | R | 0.86 | 1.00 | -13.9 % | PERCENT | OUTSIDE |
| PS-12268 | R+G+LS | 2.53 | 2.43 | 4.1 % | PERCENT | WITHIN |
| PS-12295 | R+LS | 2.31 | 2.38 | -3.1 % | PERCENT | WITHIN |
| PS-12297 | R | 0.21 | 0.14 | 0.07 kN | SMALL_LOAD | OUTSIDE |
| PS-12311 | R | 1.07 | 0.00 | 1.07 kN | SMALL_LOAD | OUTSIDE |
| PS-12321 | R | 1.94 | 2.02 | -3.7 % | PERCENT | WITHIN |

## HYD: 18 of 31 supports within 10 %

Weight: LOADCALC vs reference 0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| =1006649732/51478 | R | 1.47 | 0.86 | 70.6 % | PERCENT | OUTSIDE |
| PS-12034 | R+G+LS | 3.43 | 3.41 | 0.8 % | PERCENT | WITHIN |
| PS-12034 | R+LS | 5.61 | 5.51 | 1.8 % | PERCENT | WITHIN |
| PS-12059 | R | 3.17 | 0.00 | 3.17 kN | SMALL_LOAD | OUTSIDE |
| PS-12060 | R+G+LS | 8.99 | 9.25 | -2.8 % | PERCENT | WITHIN |
| PS-12061 | R | 2.70 | 2.70 | 0.0 % | PERCENT | WITHIN |
| PS-12156 | R | 0.56 | 0.15 | 0.41 kN | SMALL_LOAD | OUTSIDE |
| PS-12165 | R | 2.29 | 2.34 | -2.0 % | PERCENT | WITHIN |
| PS-12166 | R+LS | 7.52 | 7.84 | -4.1 % | PERCENT | WITHIN |
| PS-12169 | R+G+LS | 4.16 | 4.22 | -1.3 % | PERCENT | WITHIN |
| PS-12170 | R | 4.16 | 4.21 | -1.1 % | PERCENT | WITHIN |
| PS-12171 | R | 4.80 | 8.70 | -44.8 % | PERCENT | OUTSIDE |
| PS-12228 | R | 0.63 | 0.76 | -18.0 % | PERCENT | OUTSIDE |
| PS-12228 | R | 3.11 | 2.72 | 14.3 % | PERCENT | OUTSIDE |
| PS-12231 | R+LS | 5.05 | 6.89 | -26.7 % | PERCENT | OUTSIDE |
| PS-12240 | R+LS | 3.43 | 3.43 | -0.0 % | PERCENT | WITHIN |
| PS-12242 | R+G | 2.55 | 2.66 | -4.0 % | PERCENT | WITHIN |
| PS-12243 | R+LS | 2.37 | 2.50 | -5.1 % | PERCENT | WITHIN |
| PS-12244 | R | 4.57 | 4.35 | 5.1 % | PERCENT | WITHIN |
| PS-12246 | R | 2.48 | 2.83 | -12.4 % | PERCENT | OUTSIDE |
| PS-12247 | R | 8.60 | 8.46 | 1.6 % | PERCENT | WITHIN |
| PS-12248 | R+G+LS | 4.52 | 4.22 | 7.2 % | PERCENT | WITHIN |
| PS-12249 | R | 1.10 | 1.49 | -26.3 % | PERCENT | OUTSIDE |
| PS-12250 | R | 3.53 | 2.46 | 43.6 % | PERCENT | OUTSIDE |
| PS-12263 | R | 2.24 | 2.08 | 7.9 % | PERCENT | WITHIN |
| PS-12267 | R | 1.17 | 1.31 | -11.3 % | PERCENT | OUTSIDE |
| PS-12268 | R+G+LS | 2.94 | 2.83 | 3.9 % | PERCENT | WITHIN |
| PS-12295 | R+LS | 2.88 | 2.97 | -2.9 % | PERCENT | WITHIN |
| PS-12297 | R | 0.21 | 0.14 | 0.07 kN | SMALL_LOAD | OUTSIDE |
| PS-12311 | R | 1.41 | 0.28 | 1.12 kN | SMALL_LOAD | OUTSIDE |
| PS-12321 | R | 2.40 | 2.49 | -3.6 % | PERCENT | WITHIN |

