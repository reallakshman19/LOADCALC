// Shared checks for the continuity model (unit and 1885S tests).
import assert from 'node:assert/strict';

/**
 * Every node of a joined route has one chainage, whichever part touches it;
 * each part spans its own length; chainage stays within the route.
 */
export function assertChainageContinuous(route, model) {
  const edges = new Map(model.joinedRoutePartitionModel.edges.map((edge) => [edge.edgeId, edge]));
  const atPoint = new Map();
  const key = (p) => `${Math.round(p.x)}|${Math.round(p.y)}|${Math.round(p.z)}`;
  for (const row of route.entityChainages) {
    const edge = edges.get(row.entityId);
    if (!edge || edge.pointComponent || edge.topologyCarrier || !(edge.lengthMm > 0)) continue;
    assert.ok(Math.abs(Math.abs(row.sourceEndChainageMm - row.sourceStartChainageMm) - edge.lengthMm) < 1e-6,
      `${row.entityId} spans its length`);
    for (const [p, c] of [[edge.startMm, row.sourceStartChainageMm], [edge.endMm, row.sourceEndChainageMm]]) {
      const k = key(p);
      if (atPoint.has(k)) assert.ok(Math.abs(atPoint.get(k) - c) < 1.5, `one chainage at ${k}: ${atPoint.get(k)} vs ${c}`);
      else atPoint.set(k, c);
      assert.ok(c >= -1e-6 && c <= route.totalLengthMm + 1e-6, `${row.entityId} chainage in range`);
    }
  }
}
