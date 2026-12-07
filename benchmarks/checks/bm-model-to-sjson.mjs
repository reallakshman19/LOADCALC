// Second test model for LOADCALC (port step B3): converts a Simplified_Analysis
// benchmark model (benchmarks/samples/BM-xx/model.json, synthetic: "Designed
// engineering reference inputs, not manufacturer-certified or customer data")
// into LOADCALC's own input files:
//   sjson.json          the model, in the E3D-style JSON the Workspace loads
//   line-list.csv       one row per line (class, material, NPS, density)
//   fitting-weights.json the benchmark's own fitting masses, accepted as records
// Run: node benchmarks/checks/bm-model-to-sjson.mjs <model.json> <out folder>
//
// Choices, stated so a reader can check them:
// - Piping class 31003 (bundled master, ASTM A106-B, Sch 40): its walls at DN100,
//   150 and 200 equal BM-01's (6.0198, 7.112, 8.1788 mm). No class-150 carbon
//   steel class in the bundled master has Sch 40 walls; rating does not change
//   the wall.
// - Fluid: BM-01 states none. TEST ASSUMPTION: water, 1000 kg/m3, no insulation.
// - Each run of pipe from a tee or line end is one branch; the branch off a tee
//   names the tee (HREF) and the tee names the branch (CREF).
// - The tee is zero-length with 0 kg and corners have no elbow element: BM-01
//   uses "fitting centerline junctions; no tangent deduction" and gives them
//   no mass, and LOADCALC spreads an elbow's mass along its (here zero) length.
// - Supports: ANCHOR -> ANCHOR, SUPPORT (z only) -> REST, GUIDE -> GUIDE. In
//   LOADCALC a guide also carries vertical load (a guide on a rack); in BM-01
//   the guides are free vertically. The frame reference made from LOADCALC's
//   own export uses LOADCALC's reading, so the comparison stays like for like.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const PIPING_CLASS = '31003';
export const LINE_MATERIAL = 'CSS';
export const FLUID_DENSITY_KG_M3 = 1000;
const LINE_BASE = 9000100;

const BORE_BY_NPS = { 2: 50, 3: 80, 4: 100, 6: 150, 8: 200, 10: 250, 12: 300 };
const FITTING = { FLANGE: ['FLAN', 'WNFL'], VALVE: ['VALV', 'GAVF'], REDUCER: ['REDU', 'REDC'] };

export function convertBenchmarkModel(model) {
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  const out = new Map();
  for (const s of model.segments) (out.get(s.startNodeId) || out.set(s.startNodeId, []).get(s.startNodeId)).push(s);
  const incoming = new Set(model.segments.map((s) => s.endNodeId));
  const roots = model.nodes.filter((n) => !incoming.has(n.id) && out.has(n.id)).map((n) => n.id);
  if (roots.length !== 1) throw new Error(`Expected one line start, found ${roots.join(', ') || 'none'}`);

  const tag = model.id.replace(/[^A-Z0-9]/giu, '');
  const pos = (id) => ({ x: nodes.get(id).x, y: nodes.get(id).y, z: nodes.get(id).z });
  const mm = (v) => `${v}mm`;
  const bore = (s) => BORE_BY_NPS[s.meta?.nps] ?? s.diameter;
  const branches = [];
  const lines = [];
  const weights = [];
  let teeCount = 0;

  const walk = (startId, parentTee, firstSeg = null) => {
    const first = firstSeg || out.get(startId)[0];
    const lineKey = String(LINE_BASE + lines.length + 1);
    lines.push({ lineKey, nps: first.meta?.nps ?? '' });
    const name = `/${tag}-${first.meta?.nps ?? ''}"-S${lineKey}-${PIPING_CLASS}-HC-01/B1`;
    const children = [];
    // POSI text carries the length unit LOADCALC reads ("E 0mm N 0mm U 0mm").
    const posi = (p) => `${p.x < 0 ? 'W' : 'E'} ${Math.abs(p.x)}mm ${p.y < 0 ? 'S' : 'N'} ${Math.abs(p.y)}mm ${p.z < 0 ? 'D' : 'U'} ${Math.abs(p.z)}mm`;
    const attrs = (type, id, extra) => ({ NAME: id, TYPE: type, OWNER: name, ...extra, ...(extra.POS ? { POSI: posi(extra.POS) } : {}) });
    const support = (nodeId) => {
      const n = nodes.get(nodeId);
      const kind = { ANCHOR: 'ANCHOR', GUIDE: 'GUIDE', SUPPORT: 'REST' }[n.restraint];
      if (!kind) return;
      const supportTag = `${tag}-${kind[0]}${nodeId}`;
      const b = mm(bore(out.get(nodeId)?.[0] || model.segments.find((s) => s.endNodeId === nodeId)));
      const code = { ANCHOR: ['AN01', 'ANCHOR'], GUIDE: ['GT01', `PG-${parseInt(b, 10)}`], REST: ['BT01', 'REST'] }[kind];
      children.push({ name: `SUPPORT ${supportTag}`, type: 'SUPPORT', attributes: attrs('ATTA', `/${supportTag}`, {
        POS: pos(nodeId), APOS: pos(nodeId), LPOS: pos(nodeId), ABORE: b, LBORE: b,
        SPRE: `/MDS/${code[0]}.${parseInt(b, 10)}`, SUPPORT_TAG: supportTag, SUPPORT_TYPE: kind, SUPPORT_KIND: kind,
        SUPPORT_MAPPER_KIND: kind, CMPSUPTYPE: code[1], MDSSUPPTYPE: code[0], RAW_TYPE: 'ATTA', BM_NODE: nodeId,
      }) });
    };
    const point = (type, nodeId, b, extra = {}) => {
      const id = `${tag}-${type}-${nodeId}`;
      children.push({ name: `${type} ${id}`, type, attributes: attrs(type, id, { POS: pos(nodeId), APOS: pos(nodeId), LPOS: pos(nodeId), ABORE: mm(b), LBORE: mm(b), SPRE: `/${tag}/${type}-${b}`, BM_NODE: nodeId, ...extra }) });
      weights.push({ entityId: id, weightKg: 0, basis: `${model.id} tee at node ${nodeId}: centreline junction, no fitting mass in the benchmark` });
      return id;
    };

    support(startId);
    let at = startId;
    let prev = null;
    for (;;) {
      const next = out.get(at) || [];
      if (!next.length) break;
      // At a tee the run continues on the segment most nearly straight with the incoming one.
      const dir = (s) => { const a = nodes.get(s.startNodeId), b = nodes.get(s.endNodeId); const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); return [(b.x - a.x) / l, (b.y - a.y) / l, (b.z - a.z) / l]; };
      const ordered = prev ? [...next].sort((p, q) => dir(q).reduce((t, v, i) => t + v * dir(prev)[i], 0) - dir(p).reduce((t, v, i) => t + v * dir(prev)[i], 0)) : next;
      const seg = !prev && firstSeg ? firstSeg : ordered[0];
      if (prev) {
        const turn = dir(prev).reduce((t, v, i) => t + v * dir(seg)[i], 0);
        if (ordered.length > 1) {
          teeCount += 1;
          const teeId = point('TEE', at, bore(seg));
          const teeChild = children.at(-1);
          teeChild.attributes.CREF = walk(at, teeId, ordered[1]);
        }
        // A corner (turn < 1) has no element: LOADCALC spreads an elbow's mass along
        // its length, and BM-01's corners have neither length nor mass.
        void turn;
      }
      const a = pos(seg.startNodeId), b = pos(seg.endNodeId);
      const fitting = FITTING[seg.type];
      if (seg.type === 'PIPE') {
        children.push({ name: `PIPE ${seg.id}`, type: 'PIPE', attributes: attrs('PIPE', seg.id, { APOS: a, LPOS: b, ABORE: mm(bore(seg)), LBORE: mm(bore(seg)), BM_SEGMENT: seg.id }) });
      } else if (fitting) {
        const id = seg.id;
        const leave = seg.type === 'REDUCER' ? BORE_BY_NPS[seg.meta.outletNps] : bore(seg);
        children.push({ name: `${fitting[0]} ${id}`, type: fitting[0], attributes: attrs(fitting[0], id, {
          POS: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, APOS: a, LPOS: b,
          ABORE: mm(bore(seg)), LBORE: mm(leave), SPRE: `/${tag}/${fitting[1]}-${bore(seg)}`, BM_SEGMENT: seg.id,
        }) });
        weights.push({ entityId: id, weightKg: seg.meta.massKg, basis: `${model.id} ${seg.id} ${seg.type.toLowerCase()} mass, from the benchmark model` });
      } else throw new Error(`Segment type ${seg.type} (${seg.id}) is not converted`);
      support(seg.endNodeId);
      prev = seg;
      at = seg.endNodeId;
    }
    const last = children.filter((c) => c.attributes.LPOS).at(-1).attributes;
    branches.push({
      name, type: 'BRANCH', bore: mm(bore(first)), _boreValue: bore(first),
      attributes: { HBOR: mm(bore(first)), TBOR: last.LBORE, HPOS: pos(startId), TPOS: last.LPOS, NAME: name, OWNER: name.replace(/\/B1$/u, ''), OWNER_SITE: `/${tag}-SITE`, ...(parentTee ? { HREF: parentTee } : {}) },
      children,
    });
    return name;
  };
  walk(roots[0], null);
  branches.sort((a, b) => Number(Boolean(a.attributes.HREF)) - Number(Boolean(b.attributes.HREF)));

  const lineList = ['Line number,Service,Piping class,Material,NPS,Phase,Density',
    ...lines.map((l) => [l.lineKey, 'S', PIPING_CLASS, LINE_MATERIAL, l.nps, 'L', FLUID_DENSITY_KG_M3].join(','))].join('\n') + '\n';
  // The benchmark's own restraints decide which supports bear weight: anchors
  // hold every direction and the rest holds z; the guides are free in z.
  const projectData = [{
    path: 'topology.supportTypeCapabilities',
    value: { REST: { vertical: true }, ANCHOR: { vertical: true }, GUIDE: { vertical: false }, LINESTOP: { vertical: false } },
    evidence: { source: `${model.id} restraints (Simplified_Analysis benchmark, synthetic): ANCHOR x y z, SUPPORT z, GUIDE lateral only` },
  }];
  return { sjson: branches, lineList, fittingWeights: weights, projectData, teeCount };
}

if (process.argv[1]?.endsWith('bm-model-to-sjson.mjs')) {
  const [input, folder] = process.argv.slice(2);
  if (!input || !folder) { console.error('Usage: node benchmarks/checks/bm-model-to-sjson.mjs <model.json> <out folder>'); process.exit(2); }
  const model = JSON.parse(readFileSync(input, 'utf8'));
  const { sjson, lineList, fittingWeights, projectData } = convertBenchmarkModel(model);
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/sjson.json`, `${JSON.stringify(sjson, null, 1)}\n`);
  writeFileSync(`${folder}/line-list.csv`, lineList);
  writeFileSync(`${folder}/project-data.json`, `${JSON.stringify(projectData, null, 1)}
`);
  writeFileSync(`${folder}/fitting-weights.json`, `${JSON.stringify({ source: `${model.id} (Simplified_Analysis benchmarks/samples, synthetic)`, weights: fittingWeights }, null, 1)}\n`);
  console.log(`${model.id}: ${sjson.length} branches, ${sjson.reduce((n, b) => n + b.children.length, 0)} elements, ${fittingWeights.length} fitting weights -> ${folder}`);
}
