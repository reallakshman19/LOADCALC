// Topo fix for a pipe continuity gap: both pipe ends are found in the 3D Edit
// topology (to select them, or to merge them as a draft when small).
import test from 'node:test';
import assert from 'node:assert/strict';
import { continuityFixNodeIds, CONTINUITY_GAP_TYPES } from '../src/workspace/topology-edit/topology-edit-continuity-fix.js';
import { continuityPanelMarkup } from '../src/workspace/viewport-productivity/topology-edit-continuity-runtime.js';

const P = (x, y = 0, z = 0) => ({ x, y, z });
// Two pipes A (0 -> 1000) and B (1040 -> 2000), each with its own nodes; a
// stray open node of another part also sits near B's start.
const canonical = {
  nodes: [
    { id: 'node:a0', position: P(0) }, { id: 'node:a1', position: P(1000) },
    { id: 'node:b0', position: P(1040) }, { id: 'node:b1', position: P(2000) },
  ],
  edges: [
    { id: 'edge:A', componentKey: 'A-1', fromNodeId: 'node:a0', toNodeId: 'node:a1' },
    { id: 'edge:B', componentKey: 'B-1', fromNodeId: 'node:b0', toNodeId: 'node:b1' },
  ],
};
const gap = (extra = {}) => ({
  pointId: 'continuity:BROKEN_JOINT:x', type: 'BROKEN_JOINT', problem: true, fix: 'IN_3D', label: 'Gap 40 mm',
  text: 'gap', positionMm: P(1020), entityIds: ['A-1'],
  ends: [{ positionMm: P(1000), entityId: 'A-1' }, { positionMm: P(1040), entityId: 'B-1' }],
  ...extra,
});

test('Both pipe ends of a gap are found by their own part; the end on the longer part moves onto the other', () => {
  assert.deepEqual(continuityFixNodeIds(canonical, gap()), {
    ok: true,
    nodeIds: ['node:a1', 'node:b0'],
    moveNodeId: 'node:a1',
    anchorNodeId: 'node:b0',
    anchorPosition: P(1040),
  });
});

test('Without the part, the one open node at that end is used', () => {
  const point = gap({ ends: [{ positionMm: P(1000), entityId: null }, { positionMm: P(1040.4), entityId: 'GONE' }] });
  assert.deepEqual(continuityFixNodeIds(canonical, point).nodeIds, ['node:a1', 'node:b0']);
});

test('Not a gap, one end only, or an end not in 3D: nothing is selected, and it says why', () => {
  assert.match(continuityFixNodeIds(canonical, gap({ type: 'DEAD_END' })).reason, /not a gap/u);
  assert.match(continuityFixNodeIds(canonical, gap({ ends: [gap().ends[0]] })).reason, /Only one end/u);
  assert.match(continuityFixNodeIds(canonical, gap({ ends: [gap().ends[0], { positionMm: P(5000), entityId: null }] })).reason, /not found in the 3D model/u);
  assert.match(continuityFixNodeIds(null, gap()).reason, /not ready/u);
  assert.deepEqual([...CONTINUITY_GAP_TYPES].sort(), ['BROKEN_JOINT', 'BROKEN_PIPE', 'GAP']);
});

test('3D panel: "Fix in 3D" on gaps, "Auto-fix (draft)" when 6 mm or less; none on dead ends or skipped gaps', () => {
  const snapshot = (point, review = 'OPEN') => ({
    findings: [{ id: point.pointId, reviewCategory: 'CONTINUITY', reviewDisposition: review, skipReason: 'KEEP_AS_SEPARATE_PIECES' }],
    continuity: { state: 'READY', summaryText: 's', points: [point] },
  });
  assert.match(continuityPanelMarkup({ snapshot: snapshot(gap()) }), /data-continuity-topofix="continuity:BROKEN_JOINT:x"[^>]*>Fix in 3D</u);
  assert.match(continuityPanelMarkup({ snapshot: snapshot(gap({ fix: 'AUTO_JOIN' })) }), />Auto-fix \(draft\)</u);
  assert.doesNotMatch(continuityPanelMarkup({ snapshot: snapshot(gap({ type: 'DEAD_END' })) }), /data-continuity-topofix/u);
  assert.doesNotMatch(continuityPanelMarkup({ snapshot: snapshot(gap(), 'SKIPPED') }), /data-continuity-topofix/u);
});
