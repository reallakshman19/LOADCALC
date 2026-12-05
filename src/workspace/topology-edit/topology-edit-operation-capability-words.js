// Plain words for the 3D Edit operation panel's capability box. Pure.
// The capability receipt keeps its status and reason codes (and the planner's
// own message) for checking; the panel shows a status word and one sentence
// that says what to select or enter.

const STATUS_WORDS = Object.freeze({
  AVAILABLE: 'Ready',
  NEEDS_INPUT: 'Needs input',
  BLOCKED: 'Blocked',
  UNREPRESENTABLE: 'Not possible yet',
});

// What the planner asks for, as an instruction.
const FIELD_WORDS = Object.freeze({
  edgeId: 'Select one pipe (click the pipe itself, not a node).',
  nodeId: 'Select one node.',
  endpoint: 'Select the open pipe end to work from.',
  fromNodeId: 'Select two end nodes.',
  toNodeId: 'Select two end nodes.',
  orderedNodeIds: 'Select the nodes of the run, in order.',
  operationType: 'Choose an operation.',
  catalogueRecordId: 'Choose a catalogue record for the component.',
  entityType: 'Choose the component type.',
  diameterMm: 'Enter the diameter in mm.',
  distanceMm: 'Enter the distance in mm.',
  lengthMm: 'Enter the length in mm.',
  deltaX: 'Enter the move in mm (X, Y and Z).',
  deltaY: 'Enter the move in mm (X, Y and Z).',
  deltaZ: 'Enter the move in mm (X, Y and Z).',
  riseMm: 'Enter the rise in mm.',
  runMm: 'Enter the run in mm.',
  direction: 'Choose the direction.',
});

/** The status as a word: "Needs input", not NEEDS_INPUT. */
export function capabilityStatusWord(status) {
  return STATUS_WORDS[String(status || '').toUpperCase()] || 'Not checked';
}

/** One sentence for the capability's reason, with no class names or field ids. */
export function capabilityReasonText(capability) {
  if (!capability) return '';
  const missing = [...new Set((capability.missingEvidence || []).map((field) => FIELD_WORDS[field]).filter(Boolean))];
  if (capability.status === 'NEEDS_INPUT' && missing.length) return missing.join(' ');
  // Drop a "SomeClassName: " prefix from a planner message.
  const reason = String(capability.reason || '').replace(/^[A-Z][A-Za-z]+:\s*/u, '').trim();
  const required = reason.match(/^(\w+) (?:is required|must be positive|must be finite)\.?$/u);
  if (required) return FIELD_WORDS[required[1]] || `Enter ${required[1].replace(/([a-z])([A-Z])/gu, '$1 $2').toLowerCase()}.`;
  return reason;
}
