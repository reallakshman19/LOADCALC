# BM-01 against a frame (stiffness) reference

Reference: Simplified_Analysis 3D Calc frame method on the benchmarks/models/bm-01 model geometry, with the Run's own masses per case; rests lift off; line ends free, as in the Run. Compared with the Accuracy step: 10 %, or 50 N below 500 N.

Reference file: 21 rows, 0 errors. Mapping: 7 TAG.

LOADCALC method class: ACCURATE (counted toward the accuracy target; this is the method class, not a pass).

## EMPTY: 3 of 7 supports within 10 %

Weight: LOADCALC vs reference 0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| BM01-A100 | A | 0.34 | 0.62 | -45.0 % | PERCENT | OUTSIDE |
| BM01-A220 | A | 1.72 | 2.11 | -18.5 % | PERCENT | OUTSIDE |
| BM01-A360 | A | 0.71 | 1.01 | -29.8 % | PERCENT | OUTSIDE |
| BM01-G110 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G210 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G310 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-R160 | R | 6.68 | 5.71 | 17.0 % | PERCENT | OUTSIDE |

## OPE: 3 of 7 supports within 10 %

Weight: LOADCALC vs reference -0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| BM01-A100 | A | 0.53 | 0.93 | -42.9 % | PERCENT | OUTSIDE |
| BM01-A220 | A | 2.84 | 3.50 | -18.7 % | PERCENT | OUTSIDE |
| BM01-A360 | A | 1.00 | 1.45 | -31.3 % | PERCENT | OUTSIDE |
| BM01-G110 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G210 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G310 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-R160 | R | 10.05 | 8.53 | 17.7 % | PERCENT | OUTSIDE |

## HYD: 3 of 7 supports within 10 %

Weight: LOADCALC vs reference -0.00 %.

| Support | Type | LOADCALC (kN) | Frame (kN) | Diff | Basis | Status |
|---|---|---|---|---|---|---|
| BM01-A100 | A | 0.53 | 0.93 | -42.9 % | PERCENT | OUTSIDE |
| BM01-A220 | A | 2.84 | 3.50 | -18.7 % | PERCENT | OUTSIDE |
| BM01-A360 | A | 1.00 | 1.45 | -31.3 % | PERCENT | OUTSIDE |
| BM01-G110 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G210 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-G310 | G | 0.00 | 0.00 | 0.00 kN | SMALL_LOAD | WITHIN |
| BM01-R160 | R | 10.05 | 8.53 | 17.7 % | PERCENT | OUTSIDE |

