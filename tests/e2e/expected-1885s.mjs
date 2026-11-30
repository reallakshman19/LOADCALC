// Expected 1885S end-to-end results (Option B, AUTO). Change these only with a
// reason recorded in ROADMAP.md: a new number here is a change in a result.
//
// Sample Line List (repo): 0 mm insulation and the 1000 kg/m3 fluid density
// fallback (SAMPLE ASSUMPTIONS), no line temperatures, so thermal results are 0.
// Real Line List (local only): insulation, densities and T2 = 309 degC per line.
//
// 2026-11-29 (owner-approved, ROADMAP "Pipe continuity"): the Run joins the
// pipe at the 6 confirmed joints and carries the 5 branch-offs onto their
// header, so the vertical loads near joints and tees changed. Totals did not.
// Before -> after for every support: docs/continuity-before-after-1885s.md.

export const SAMPLE_EXPECTED = Object.freeze({
  proposals: 172,
  appliedN: { EMPTY: 87618.5, OPE: 100365.6, HYD: 104040.9 },
  // Golden vertical loads, N: [EMPTY, OPE, HYD]. With the sample's 1000 kg/m3
  // fluid fallback, OPE = HYD on the 10" S8810101 line (PS-12059).
  supportVerticalN: {
    'PS-12244': [4253.8, 4297.1, 4565.6],
    'PS-12247': [8284.2, 8306.7, 8595.5],
    'PS-12250': [3462.3, 3466.8, 3529.6],
    'PS-12059': [2185.0, 3167.8, 3167.8],
    'PS-12268': [2500.7, 2530.1, 2939.3],
  },
  frictionTotalN: 23113.8,
  // PS-12166 takes PS-12156 across the straight reducer joint (line stops
  // follow the joined pipe, owner-approved 2026-11-29).
  lineStopDesignN: { 'PS-12248': 4464, 'PS-12060': 950, 'PS-12166': 168 },
  // The sample Line List gives no operating temperatures (every line at 21 C
  // installation): the pipe does not move, so no movement-based friction.
  movementFriction: { designAxialN: 15340.1, movementBasedN: 0, maxMovementMm: 0, neutralPointRuns: 2 },
});

export const REAL_EXPECTED = Object.freeze({
  proposals: 215,
  appliedN: { EMPTY: 101421.0, OPE: 102521.3, HYD: 117843.5 },
  supportVerticalN: {
    'PS-12244': [4520.3, 4541.2, 4832.1],
    'PS-12247': [8552.2, 8573.1, 8863.5],
    'PS-12250': [3654.1, 3658.6, 3721.3],
    'PS-12059': [2930.5, 2996.3, 3913.3],
    'PS-12268': [2875.4, 2904.8, 3314.0],
  },
  // EMPTY difference from the sample run: Line List insulation, 1,407 kg
  // (hand check 2026-11-27: 120 / 100 / 80 mm on 10" / 8" / 6").
  insulationN: 13802.5,
  operatingC: 309,
  frictionTotalN: 23682.2,
  lineStopDesignN: { 'PS-12248': 4674, 'PS-12060': 899, 'PS-12240': 1415, 'PS-12166': 169 },
  // Guides and thermal push follow the joined pipe and the continuity line
  // ends (owner-approved 2026-11-29): PS-12248 and PS-12169 now see the elbow
  // past a joint; only 4 stops still run to an unknown line end and one
  // "if the line end is fixed" finding is left (PS-12034 on S8810112/B6).
  guideBoundsN: { 'PS-12268': [2144.4, 8577.8], 'PS-12242': [496.0, 1984.1], 'PS-12248': [93.8, 375.2], 'PS-12169': [580.5, 2322.0] },
  lineStopThermal: { bounded: 0, lineEndUnknown: 4, findings: 1, ps12034FindingKN: 114.0 },
  // Movement-based friction along the pipe (2026-11-30): every support slides
  // except the 2 neutral supports (=1006649732/51478 450 N, PS-12171 1,396 N);
  // largest movement PS-12263, 25.9 mm (1.17e-5 x 288 C x 7,678 mm).
  movementFriction: { designAxialN: 15776.8, movementBasedN: 13930.2, maxMovementMm: 25.87, neutralPointRuns: 2 },
});

// Shared by both runs: model, supports and the vertical exception ledger.
export const COMMON_EXPECTED = Object.freeze({
  method: 'CONTINUOUS_SPAN_THREE_MOMENT_V1',
  supportSites: 36,
  restraintCodes: { R: 19, NONE: 5, 'R+G+LS': 5, 'R+LS': 6, 'R+G': 1 },
  // Joined pipe: 21 free pipe ends carry an overhang (37 before the joins),
  // all 5 branch-offs pass their end load to the header, no support lifts off.
  exceptionCounts: { OVERHANG_CANTILEVER_TRANSFER: 21, BRANCH_LOAD_TRANSFERRED_TO_HOST: 5 },
  fittingClearWinners: 26,
  fittingReviewRows: 31,
  sampleFittingWeights: 5,
  slidingSupports: 26,
  liftedOffSupports: 0,
  lineStops: 11,
  guides: 6,
});

// The SAMPLE ASSUMPTION notice at the top of the Results page (owner rule:
// sample assumptions stay labelled), with the sample Line List. The client
// Line List gives every line a density, so its notice has no density line.
export const SAMPLE_ASSUMPTION_NOTICE = Object.freeze([
  '5 fitting weights are placeholders (408 kg, 15 kg, 4 kg, 4 kg, 3 kg), not project data.',
  'Operating fluid density 1000 kg/m³ fallback on 4 line(s) with no density in the Line List: S8810101, S8810103, S8810111, S8810112.',
  'Insulation thickness 0 mm wherever the Line List gives none (Project Data default 1885S_INSULATION_THICKNESS_SAMPLE_ZERO).',
]);
