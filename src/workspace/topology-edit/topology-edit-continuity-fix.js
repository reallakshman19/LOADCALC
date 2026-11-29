// Topo fix for a pipe continuity gap: find the two open pipe ends in the 3D
// Edit (canonical) topology, so they can be selected for Bridge gap / Merge
// nodes, or joined as a draft when the gap is small and the references agree:
// one end moves exactly onto the other, as the model draws its real joints
// (ends that coincide), so no new 3D node or kink is made.
// Pure: it finds nodes; it changes nothing.

/** Problem types whose two pipe ends can be joined in 3D Edit. */
export const CONTINUITY_GAP_TYPES = Object.freeze(new Set(['BROKEN_PIPE', 'BROKEN_JOINT', 'GAP']));

const MATCH_MM = 1;

/**
 * @param {object} canonical 3D Edit canonical topology (nodes, edges with componentKey)
 * @param {object} point continuity point from the check snapshot (ends with positionMm, entityId)
 * @returns {{ ok: true, nodeIds: string[] } | { ok: false, reason: string }}
 */
export function continuityFixNodeIds(canonical, point) {
  if (!CONTINUITY_GAP_TYPES.has(point?.type)) return fail('This problem is not a gap between two pipe ends.');
  const ends = point?.ends || [];
  if (ends.length !== 2) return fail('Only one end of this gap is known: look at it with Show.');
  if (!Array.isArray(canonical?.nodes) || !Array.isArray(canonical?.edges)) return fail('The 3D model is not ready.');
  const nodesById = new Map(canonical.nodes.map((node) => [node.id, node]));
  const degree = new Map();
  canonical.edges.forEach((edge) => {
    degree.set(edge.fromNodeId, (degree.get(edge.fromNodeId) || 0) + 1);
    degree.set(edge.toNodeId, (degree.get(edge.toNodeId) || 0) + 1);
  });
  const nodeIds = [];
  for (const end of ends) {
    const nodeId = endNodeId(canonical, nodesById, degree, end);
    if (!nodeId) return fail('A pipe end of this gap was not found in the 3D model.');
    nodeIds.push(nodeId);
  }
  if (nodeIds[0] === nodeIds[1]) return fail('Both ends are the same 3D node already.');
  // The end on the longer part moves: its direction then barely changes.
  const reach = (nodeId) => Math.max(0, ...canonical.edges
    .filter((edge) => edge.fromNodeId === nodeId || edge.toNodeId === nodeId)
    .map((edge) => distance(nodesById.get(edge.fromNodeId)?.position, nodesById.get(edge.toNodeId)?.position)));
  const [moveNodeId, anchorNodeId] = reach(nodeIds[1]) > reach(nodeIds[0]) ? [nodeIds[1], nodeIds[0]] : nodeIds;
  const anchor = nodesById.get(anchorNodeId).position;
  return Object.freeze({
    ok: true,
    nodeIds: Object.freeze(nodeIds),
    moveNodeId,
    anchorNodeId,
    anchorPosition: Object.freeze({ x: Number(anchor.x), y: Number(anchor.y), z: Number(anchor.z || 0) }),
  });
}

function distance(a, b) {
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)) : 0;
}

// The node of the end's own part at that position; else the one open node there.
function endNodeId(canonical, nodesById, degree, end) {
  const at = (nodeId) => near(nodesById.get(nodeId)?.position, end.positionMm);
  const own = canonical.edges
    .filter((edge) => end.entityId && edge.componentKey === end.entityId)
    .flatMap((edge) => [edge.fromNodeId, edge.toNodeId])
    .filter(at);
  if (own.length) return [...new Set(own)].sort((a, b) => (degree.get(a) || 0) - (degree.get(b) || 0))[0];
  const open = canonical.nodes.filter((node) => (degree.get(node.id) || 0) === 1 && near(node.position, end.positionMm));
  return open.length === 1 ? open[0].id : null;
}

function near(a, b) {
  return Boolean(a && b) && Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)) <= MATCH_MM;
}

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}
