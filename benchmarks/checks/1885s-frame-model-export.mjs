// Port step 4: exports the 1885S sample run as a 3D Calc model (Simplified_Analysis
// shape) so Simplified's frame (stiffness) solver can produce an outside
// reference for the Accuracy step. LOADCALC computes nothing here: it writes the
// geometry, its own masses per load case and the supports, and Simplified solves.
//
// Model per load case (EMPTY, OPE, HYD), same geometry, masses from that case's
// contribution ledger (the same masses the Run used):
// - nodes: pipe part ends (merged within 1 mm), support positions and point-mass
//   positions (each splits the pipe part it lies on);
// - segments: every pipe part with length, with its pipe OD and wall (non-pipe
//   parts take the section of a pipe on the same branch); a DISTRIBUTED mass is
//   spread over its part by length, a POINT mass is a zero-length segment at its
//   chainage; a branch-off is joined to its host at the host chainage;
// - supports: the restraint table (rest = vertical, up only; guide = lateral;
//   vertical only for kinds the approved Project Data marks as bearing weight;
//   line stop = axial, in the global axis nearest the pipe's), not-a-support
//   rows left out. Line ends are free, as in the Run.
// Run: node benchmarks/checks/1885s-frame-model-export.mjs [out.json] [--model benchmarks/models/bm-01]
//   (--model: another model folder instead of the 1885S sample)
import { writeFileSync } from 'node:fs';
import { modelFolderRunOptions, runHeadless1885S, tagOf } from '../../tests/e2e/headless-1885s-run.mjs';
import { currentContinuity } from '../../src/workspace/routes/current-continuity.js';
import { nonFeaCommonInputStore } from '../../src/workspace/non-fea-common-input-store.js';
import { pipeSectionsFromCommonInput } from '../../src/workspace/support-sites/horizontal-load-results.js';

const args = process.argv.slice(2);
const modelAt = args.indexOf('--model');
const modelFolder = modelAt >= 0 ? args.splice(modelAt, 2)[1] : null;
const out = args[0] || 'D:/CodeE/_cache/tmp/1885s-frame-model.json';
const TOL_MM = 1;
const STEEL_KG_M3 = 7850;

const result = await runHeadless1885S(modelFolder ? modelFolderRunOptions(modelFolder) : {});
const rpm = currentContinuity().model.joinedRoutePartitionModel;
const continuity = currentContinuity().model;
const edgeById = new Map(rpm.edges.map((edge) => [edge.entityId, edge]));
const routeById = new Map(rpm.routes.map((route) => [route.routeId, route]));
const P = (p) => [p.x, p.y, p.z];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const dist = (a, b) => Math.hypot(...sub(a, b));
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// --- nodes (merged within 1 mm) and pipe parts with length ---
const nodes = [];
function nodeAt(p) {
  const found = nodes.find((n) => dist(n.p, p) <= TOL_MM);
  if (found) return found.id;
  const id = `N${nodes.length + 1}`;
  nodes.push({ id, p });
  return id;
}
const sectionByEntity = new Map(pipeSectionsFromCommonInput(nonFeaCommonInputStore.getSnapshot(), rpm)
  .map((row) => [row.entityId, { od_mm: row.outsideDiameterMm, wall_mm: row.wallThicknessMm }]));
const branchSection = new Map();
rpm.edges.forEach((edge) => { if (sectionByEntity.has(edge.entityId) && !branchSection.has(edge.branchId)) branchSection.set(edge.branchId, sectionByEntity.get(edge.entityId)); });
const sectionOf = (edge) => sectionByEntity.get(edge.entityId) || branchSection.get(edge.branchId) || null;

// Pieces: { id, edgeId, a, b, section } (a pipe part may be split into several).
let pieces = rpm.edges.filter((edge) => edge.lengthMm >= TOL_MM).map((edge) => ({
  id: edge.entityId, edgeId: edge.entityId, a: nodeAt(P(edge.startMm)), b: nodeAt(P(edge.endMm)), section: sectionOf(edge),
}));
const pos = (id) => nodes.find((n) => n.id === id).p;

/** Node at p, splitting the nearest piece if p lies inside it. Returns { nodeId, offsetMm }. */
function insertPoint(p, onlyEdgeIds = null) {
  const existing = nodes.find((n) => dist(n.p, p) <= TOL_MM);
  if (existing) return { nodeId: existing.id, offsetMm: 0 };
  let best = null;
  pieces.forEach((piece) => {
    if (onlyEdgeIds && !onlyEdgeIds.includes(piece.edgeId)) return;
    const a = pos(piece.a), b = pos(piece.b), ab = sub(b, a), len2 = dot(ab, ab);
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2));
    const d = dist(lerp(a, b, t), p);
    if (!best || d < best.d) best = { piece, t, d };
  });
  if (!best) return { nodeId: nodeAt(p), offsetMm: Infinity };
  const { piece, t } = best;
  const a = pos(piece.a), b = pos(piece.b);
  const q = lerp(a, b, t);
  if (dist(q, a) <= TOL_MM) return { nodeId: piece.a, offsetMm: best.d };
  if (dist(q, b) <= TOL_MM) return { nodeId: piece.b, offsetMm: best.d };
  const mid = nodeAt(q);
  pieces = pieces.flatMap((x) => (x !== piece ? [x] : [
    { ...piece, id: `${piece.id}#a${mid}`, b: mid },
    { ...piece, id: `${piece.id}#b${mid}`, a: mid },
  ]));
  return { nodeId: mid, offsetMm: best.d };
}

// Position at a route chainage: the route's parts in chainage order, each
// oriented by the end it shares with the part before it.
function pointAtChainage(routeId, chainageMm) {
  const route = routeById.get(routeId);
  if (!route) return null;
  const chain = [...route.entityChainages].sort((x, y) => x.startMm - y.startMm);
  let prevEnd = null;
  for (let i = 0; i < chain.length; i += 1) {
    const item = chain[i], edge = edgeById.get(item.entityId);
    if (!edge) continue;
    let s = P(edge.startMm), e = P(edge.endMm);
    if (prevEnd ? dist(e, prevEnd) < dist(s, prevEnd) : (() => {
      const next = edgeById.get(chain[i + 1]?.entityId);
      return next && Math.min(dist(s, P(next.startMm)), dist(s, P(next.endMm))) < Math.min(dist(e, P(next.startMm)), dist(e, P(next.endMm)));
    })()) [s, e] = [e, s];
    if (chainageMm >= item.startMm - 1e-6 && chainageMm <= item.endMm + 1e-6) {
      const span = item.endMm - item.startMm;
      return { p: span > 0 ? lerp(s, e, (chainageMm - item.startMm) / span) : s, edgeId: item.entityId };
    }
    prevEnd = e;
  }
  return null;
}

// --- supports ---
const AX = ['x', 'y', 'z'];
const nearestAxis = (v) => AX[[0, 1, 2].reduce((best, i) => (Math.abs(v[i]) > Math.abs(v[best]) ? i : best), 0)];
const supports = [];
const notes = [];
// Vertical only where the approved Project Data says the support kind bears
// weight, as in the Run (1885S: REST; BM-01 also ANCHOR; a guide alone does not).
const capabilities = result.profile.topology?.supportTypeCapabilities?.value || {};
result.restraintTable.rows.forEach((row) => {
  if (!row.restrains) return; // NOT_A_SUPPORT
  const { nodeId, offsetMm } = insertPoint(P(row.positionMm));
  if (offsetMm > 5) notes.push(`${tagOf(row)}: ${offsetMm.toFixed(1)} mm off the pipe; joined at the nearest point.`);
  const restraint = { x: false, y: false, z: false, rx: false, ry: false, rz: false };
  const bearsWeight = row.functions.some((fn) => capabilities[fn]?.vertical === true);
  if (bearsWeight && row.restrains.vertical && row.restrains.vertical !== 'FREE') restraint.z = true;
  if (row.restrains.axial && row.restrains.axial !== 'FREE' && row.pipe?.axis) restraint[nearestAxis(P(row.pipe.axis))] = true;
  if (row.restrains.lateral && row.restrains.lateral !== 'FREE' && row.pipe?.lateral) restraint[nearestAxis(P(row.pipe.lateral))] = true;
  if (row.restrains.rotation && row.restrains.rotation !== 'FREE') Object.assign(restraint, { rx: true, ry: true, rz: true });
  supports.push({
    id: row.siteId, nodeId, type: row.code, tag: tagOf(row), restraint,
    upOnly: bearsWeight && row.restrains.vertical === 'UP_ONLY_LIFT_OFF_ALLOWED',
    positionMm: row.positionMm,
  });
});

// --- branch-offs: join the branch end to its host at the host chainage ---
const joins = [];
continuity.branchOffs.forEach((branch) => {
  const host = pointAtChainage(branch.hostRouteId, branch.hostChainageMm);
  const branchEnd = P(branch.branchEndMm);
  const endNode = insertPoint(branchEnd).nodeId;
  if (!host) { notes.push(`${branch.branchId}: host point not found; branch left unjoined.`); return; }
  const hostNode = insertPoint(host.p).nodeId;
  if (hostNode === endNode) return;
  const section = branchSection.get(branch.branchId) || sectionOf(edgeById.get(branch.fittingEntityId));
  joins.push({ id: `JOIN ${branch.pointId}`, a: hostNode, b: endNode, section, lengthMm: dist(pos(hostNode), pos(endNode)) });
});

// --- masses per load case ---
const pointMassNodes = new Map(); // contributionId key -> nodeId (same geometry for every case)
const cases = {};
for (const loadCase of result.distribution.loadCases) {
  const segMass = new Map(); // edgeId -> kg
  const pointMass = []; // { nodeId, kg, entityId }
  let skippedKg = 0;
  for (const entry of loadCase.contributionLedger) {
    const kg = entry.massKg || 0;
    if (!kg) continue;
    const edge = edgeById.get(entry.entityId);
    const mode = entry.formula?.massAuthority?.mode;
    if (mode === 'DISTRIBUTED' && edge && edge.lengthMm >= TOL_MM) { segMass.set(edge.entityId, (segMass.get(edge.entityId) || 0) + kg); continue; }
    const key = `${entry.routeId}@${entry.chainageMm}`;
    if (!pointMassNodes.has(key)) {
      const at = pointAtChainage(entry.routeId, entry.chainageMm);
      if (!at) { skippedKg += kg; continue; }
      pointMassNodes.set(key, insertPoint(at.p).nodeId);
    }
    pointMass.push({ nodeId: pointMassNodes.get(key), kg, entityId: entry.entityId });
  }
  cases[loadCase.loadCaseId] = { segMass, pointMass, skippedKg, totalKg: loadCase.contributionLedger.reduce((s, e) => s + (e.massKg || 0), 0) };
}

// --- write the 3D Calc models (pieces are final only now: all points inserted) ---
const pieceLength = (piece) => dist(pos(piece.a), pos(piece.b));
const edgePieceLength = new Map();
pieces.forEach((piece) => edgePieceLength.set(piece.edgeId, (edgePieceLength.get(piece.edgeId) || 0) + pieceLength(piece)));
const pipeOf = (section) => ({ od_mm: section?.od_mm ?? null, wall_mm: section?.wall_mm ?? null, materialDensity_kg_m3: STEEL_KG_M3 });
const segment = (id, a, b, length_mm, section, kg) => ({
  id, type: 'PIPE', startNode: a, endNode: b, length_mm, pipe: pipeOf(section),
  contents: { fluidDensity_kg_m3: 0 }, insulation: { thickness_mm: 0 },
  component: { componentWeight_kg: kg, weightIncludesBody: true },
});
const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, { id: n.id, point: { x_mm: n.p[0], y_mm: n.p[1], z_mm: n.p[2] } }]));
const models = Object.fromEntries(Object.entries(cases).map(([caseId, c]) => {
  const segments = [
    ...pieces.map((piece) => segment(piece.id, piece.a, piece.b, pieceLength(piece), piece.section,
      (c.segMass.get(piece.edgeId) || 0) * pieceLength(piece) / edgePieceLength.get(piece.edgeId))),
    ...joins.map((join) => segment(join.id, join.a, join.b, join.lengthMm, join.section, 0)),
    ...c.pointMass.map((m, i) => segment(`MASS ${i + 1} ${m.entityId}`, m.nodeId, m.nodeId, 0, null, m.kg)),
  ];
  const modelKg = segments.reduce((s, x) => s + x.component.componentWeight_kg, 0);
  return [caseId, { nodes: nodeMap, segments, supports: supports.map(({ id, nodeId, type, restraint }) => ({ id, nodeId, type, restraint })), massCheck: { runKg: c.totalKg, modelKg, skippedKg: c.skippedKg } }];
}));

const payload = {
  schema: 'loadcalc-frame-model/v1',
  source: modelFolder
    ? `${modelFolder} (converted Simplified_Analysis benchmark), LOADCALC headless Run`
    : '1885S sample (public/master-data/sample-1885s-line-list.csv), LOADCALC headless Run',
  unit: 'mm', verticalAxis: 'Z', gravity: '-Z',
  supports: supports.map(({ id, nodeId, type, tag, upOnly, positionMm, restraint }) => ({ id, nodeId, type, tag, upOnly, positionMm, restraint })),
  cases: models,
  notes,
};
writeFileSync(out, JSON.stringify(payload));
console.log(`nodes ${nodes.length}, pipe pieces ${pieces.length}, branch joins ${joins.length}, supports ${supports.length}`);
Object.entries(models).forEach(([caseId, m]) => console.log(`${caseId}: Run ${m.massCheck.runKg.toFixed(1)} kg, model ${m.massCheck.modelKg.toFixed(1)} kg, skipped ${m.massCheck.skippedKg.toFixed(1)} kg`));
const noSection = pieces.filter((piece) => !(piece.section?.od_mm > 0));
if (noSection.length) console.log(`no section: ${noSection.map((p) => p.id).join(', ')}`);
notes.forEach((n) => console.log(`note: ${n}`));
console.log(`written ${out}`);
process.exit(0);
