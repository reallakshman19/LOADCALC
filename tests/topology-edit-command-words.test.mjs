// Plain words for what 3D Edit cannot do yet (next-5-coding-steps, step 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { topologyEditCommandFailureText, topologyEditReadOnlyRowText } from '../src/workspace/topology-edit/topology-edit-command-words.js';
import { SUPPORT_GEOMETRY_POLICY_REQUIRED } from '../src/workspace/topology-edit/professional/topology-edit-support-geometry-dependency.js';
import { EDITABLE_TYPES } from '../src/workspace/viewport-productivity/topology-edit-table-engineering-editor.js';

test('Move refused because supports sit on the pipe: plain words, no code', () => {
  const error = new RangeError('TopologyEditSupportGeometryDependency: SUPPORT_GEOMETRY_POLICY_REQUIRED: support X depends on affected geometry.');
  error.code = SUPPORT_GEOMETRY_POLICY_REQUIRED;
  error.dependencies = [{ supportId: 'support:A' }, { supportId: 'support:A' }, { supportId: 'support:B' }];
  const text = topologyEditCommandFailureText(error);
  assert.match(text, /^Not moved: 2 supports sit on the pipe at this node\./u);
  assert.doesNotMatch(text, /[A-Z]+_[A-Z_]+/u);
  assert.equal(topologyEditCommandFailureText(new Error('other')), 'Command failed: other');
});

test('A table row with no editor says which rows can be edited', () => {
  assert.equal(
    topologyEditReadOnlyRowText('ELBO', EDITABLE_TYPES),
    'Elbow rows cannot be edited here yet; only pipe, valve and tee rows can. Its identity, engineering values and source stay visible below.',
  );
});
