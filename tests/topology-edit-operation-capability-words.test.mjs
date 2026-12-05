// The 3D Edit operation panel shows plain words, not NEEDS_INPUT and
// "TopologyEditProfessionalOperationSession: edgeId is required.".
import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilityReasonText, capabilityStatusWord } from '../src/workspace/topology-edit/topology-edit-operation-capability-words.js';
import { deriveTopologyEditProfessionalCapability } from '../src/workspace/topology-edit/editor-state/topology-edit-capability-authority.js';
import { renderTopologyEditProfessionalOperationPanel } from '../src/workspace/viewport-productivity/topology-edit-professional-operation-panel.js';

const raw = {
  status: 'NEEDS_INPUT',
  reasonCode: 'REQUIRED_ENGINEERING_INPUT_MISSING',
  reason: 'TopologyEditProfessionalOperationSession: edgeId is required.',
  missingEvidence: ['edgeId'],
};

test('Status words and the reason say what to select, with no class names or field ids', () => {
  assert.equal(capabilityStatusWord('NEEDS_INPUT'), 'Needs input');
  assert.equal(capabilityStatusWord('AVAILABLE'), 'Ready');
  assert.equal(capabilityStatusWord('UNREPRESENTABLE'), 'Not possible yet');
  assert.equal(capabilityReasonText(raw), 'Select one pipe (click the pipe itself, not a node).');
  assert.equal(capabilityReasonText({ status: 'BLOCKED', reason: 'TopologyEditProfessionalOperationSession: distanceMm must be positive.' }), 'Enter the distance in mm.');
  assert.equal(capabilityReasonText({ status: 'NEEDS_INPUT', reason: 'Widget: someOddField is required.' }), 'Enter some odd field.');
  assert.equal(capabilityReasonText({ status: 'BLOCKED', reason: 'Canonical topology is unavailable.' }), 'Canonical topology is unavailable.');
});

test('A node selected for an edge operation: the planner still says edgeId; the panel says to select a pipe', () => {
  // A one-pipe topology with a node selected, as in the browser finding.
  const [n1, n2, e1] = ['node:fnv1a64:0000000000a1', 'node:fnv1a64:0000000000a2', 'edge:fnv1a64:0000000000e1'];
  const topology = {
    canonicalTopologyHash: 'sha256:test',
    nodes: [{ id: n1, position: { x: 0, y: 0, z: 0 } }, { id: n2, position: { x: 1000, y: 0, z: 0 } }],
    edges: [{ id: e1, fromNodeId: n1, toNodeId: n2, entityType: 'PIPE' }],
  };
  const capability = deriveTopologyEditProfessionalCapability({
    topology,
    selection: { primary: { kind: 'node', id: n1 }, nodeIds: [n1], edgeIds: [] },
    values: { operationType: 'EXTEND_EDGE', distanceMm: '100' },
  });
  assert.equal(capability.status, 'NEEDS_INPUT');
  assert.equal(capability.reason, 'TopologyEditProfessionalOperationSession: edgeId is required.', 'the planner message is unchanged (kept for checking)');
  const element = { innerHTML: '' };
  renderTopologyEditProfessionalOperationPanel(element, { values: { operationType: 'EXTEND_EDGE' }, capability, operationCapabilities: {} });
  const box = element.innerHTML.match(/<section class="topology-edit-professional-operation__capability"[\s\S]*?<\/section>/u)?.[0] || '';
  assert.ok(box, 'the capability box is drawn');
  assert.doesNotMatch(box.replace(/title="[^"]*"/gu, '').replace(/data-[a-z-]+="[^"]*"/gu, ''), /NEEDS_INPUT|TopologyEdit\w+:|edgeId/u, 'no code, class name or field id in the visible text');
  assert.match(box, /<strong>Needs input<\/strong>/u);
  assert.match(box, />Select one pipe \(click the pipe itself, not a node\)\.<\/span>/u);
  assert.match(box, new RegExp(`data-capability-status="${capability.status}"`, 'u'), 'the code stays in the data attribute');
});
