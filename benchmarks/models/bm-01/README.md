# BM-01: second test model (port step B3)

LOADCALC's second model, after the 1885S sample. It is benchmark BM-01 from
Simplified_Analysis (`benchmarks/samples/BM-01/model.json`, commit 35ad12f), a
**synthetic** model: its basis reads "Designed engineering reference inputs, not
manufacturer-certified or customer data". No client data is in this folder.

**BM-01:** a flat (all z = 0) three-anchor network, 28.5 m of pipe.
- **Header:** 8" from anchor 100, with a guide, a gate valve between flanges, a rest at 160 and an 8"→6" reducer. At the tee at 180 it turns twice and ends at anchor 220.
- **Branch:** a 4" branch leaves the tee with a guide and a gate valve between flanges, then turns once to anchor 360.
- **Fitting masses:** 204 kg, from the benchmark.

## Files

The files were made by `node benchmarks/checks/bm-model-to-sjson.mjs <model.json> benchmarks/models/bm-01`.

| File | What |
|---|---|
| `sjson.json` | The model, in the E3D-style JSON the Workspace loads: two branches; the 4" branch names the tee (HREF) and the tee names the branch (CREF) |
| `line-list.csv` | Two lines, piping class 31003, material CSS, water |
| `fitting-weights.json` | The benchmark's fitting masses (flanges 18 / 8 kg, valves 105 / 35 kg, reducer 12 kg; tee 0 kg), accepted as records |
| `project-data.json` | Which support kinds bear weight: REST and ANCHOR yes, GUIDE and LINESTOP no |

## Choices (check these)

- **Piping class 31003** (bundled master, ASTM A106-B, Sch 40). Its walls at DN100, 150 and 200 equal BM-01's (6.0198, 7.112 and 8.1788 mm). No class-150 carbon-steel class in the bundled master has Sch 40 walls, and rating does not change the wall.
- **Fluid:** BM-01 states none. TEST ASSUMPTION: water at 1,000 kg/m³ and no insulation, so OPE and HYD are equal.
- **Corners have no elbow element**, and the tee has zero length and 0 kg. BM-01 uses "fitting centerline junctions; no tangent deduction" and gives them no mass. LOADCALC spreads an elbow's mass along its length, which is zero here.
- **Supports:**
  - The benchmark's own restraints decide which supports bear weight. Anchors hold x, y and z; the rest at 160 holds z; the guides are lateral only.
  - The 1885S project lists only REST as bearing. BM-01's own Project Data adds ANCHOR.
- **Line ends:** the 3 open line ends at the anchors are continuity findings. The test skips them with a reason, as it does for 1885S.

## Hand check

The Run and the export agree on the mass:
- **EMPTY, 963.3 kg (9,446.6 N):**
  - 8" Sch 40 pipe: 5.5 m × 42.54 kg/m;
  - 6" pipe: 14.6 m × 28.27 kg/m;
  - 4" pipe: 7.0 m × 16.08 kg/m (steel at 7,850 kg/m³);
  - plus 204 kg of fittings.
- **OPE, 1,470.5 kg:** water adds 507.1 kg:
  - 8": 5.5 × 32.28 kg/m;
  - 6": 14.6 × 18.64 kg/m;
  - 4": 7.0 × 8.21 kg/m.

## Against the frame reference

The reference is in `benchmarks/references/bm-01-frame-reference.csv` and the report is in `docs/frame-reference-bm-01.md`. In each case 3 of 7 supports are within 10 %, and those 3 are the zero-load guides. The weight agrees exactly.

EMPTY, in N:

| Support | LOADCALC Run | Frame, anchors fixed | Frame, anchors pinned (experiment) |
|---|---|---|---|
| A100 | 340.5 | 618.5 | 170.0 |
| R160 | 6,677.6 | 5,708.1 | 7,190.3 |
| A220 | 1,722.1 | 2,113.5 | 1,471.7 |
| A360 | 706.3 | 1,006.3 | 614.5 |

LOADCALC's three-moment Run lies between the two frames:
- **Anchor fixity:** the Run's anchors act as pinned points, while a real anchor (and the reference) holds rotation.
- **Plan-length view:** the Run treats each route as a straight beam on plan length. The flat corners therefore carry no torsion, and the 4" branch gives the header a point load at the tee.

This is the 3D limit of the empirical method. Nothing in LOADCALC's calculation was changed for it.
