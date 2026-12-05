// ROADMAP E1: 3D Edit showed "Basis: incomplete" on every model, 1885S
// included, because the view passed scopeHash: null. The editor always works on
// the whole model, so the scope is now "the whole model of this source". With
// it the basis is complete ("Basis: current"), and saved reviews can be told
// CURRENT from STALE again (before, they were always INCOMPLETE_BASIS).
import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless1885S } from './e2e/headless-1885s-run.mjs';

await runHeadless1885S();
const { WorkspaceState } = await import('../src/workspace/workspace-state.js');
const { TopologyStore } = await import('../src/workspace/topology-store.js');
const { SupportRestraintStore } = await import('../src/workspace/support-restraint-store.js');
const { buildCanonicalTopologyFromWorkspaceDataset } = await import('../src/workspace/topology-edit/topology-edit-source-adapter-dispatch.js');
const {
  PRESENTATION_BASIS_STATUS, classifyTopologyEditPresentationBasis, createTopologyEditPresentationBasis,
  topologyEditWholeModelScopeHash,
} = await import('../src/workspace/viewport-presentation/topology-edit-presentation-contract.js');
const { topologyEditBasisTitle } = await import('../src/workspace/viewport-presentation/topology-edit-presentation-toolbar.js');
const { classifyReviewBasis } = await import('../src/workspace/viewport-productivity/topology-edit-review-bookmark.js');

const canonical = buildCanonicalTopologyFromWorkspaceDataset(
  WorkspaceState.getSnapshot().dataset,
  TopologyStore.getGraph(),
  SupportRestraintStore.getAttachmentModel(),
  SupportRestraintStore.getRestraintModel(),
);
// As the 3D Edit view builds it (updatePresentationBasis); the drawing hash
// needs a render, so a stand-in is used here.
const viewBasis = (scopeHash) => createTopologyEditPresentationBasis({
  sourceHash: canonical.sourceHash,
  baseCanonicalHash: canonical.canonicalTopologyHash,
  draftCanonicalHash: canonical.canonicalTopologyHash,
  visualModelHash: 'sha256:drawing',
  scopeHash,
});

test('1885S: with no scope the basis is incomplete; with the whole-model scope it is current', () => {
  assert.ok(canonical.sourceHash, '1885S canonical topology has a source hash');
  assert.ok(canonical.canonicalTopologyHash);
  const before = viewBasis(null);
  assert.equal(classifyTopologyEditPresentationBasis(before, before), PRESENTATION_BASIS_STATUS.INCOMPLETE, 'the old behaviour');
  const after = viewBasis(topologyEditWholeModelScopeHash(canonical.sourceHash));
  assert.match(after.scopeHash, /\S/u);
  assert.equal(classifyTopologyEditPresentationBasis(after, after), PRESENTATION_BASIS_STATUS.CURRENT);
  assert.equal(topologyEditWholeModelScopeHash(canonical.sourceHash), after.scopeHash, 'same source, same scope');
  assert.notEqual(topologyEditWholeModelScopeHash('sha256:other-source'), after.scopeHash, 'another source, another scope');
  assert.equal(topologyEditWholeModelScopeHash(null), null, 'no model loaded: scope unknown, basis stays incomplete');
});

test('Saved reviews: current on the same view, stale after an edit (before: always incomplete)', () => {
  const saved = viewBasis(topologyEditWholeModelScopeHash(canonical.sourceHash));
  assert.equal(classifyReviewBasis(viewBasis(null), viewBasis(null)), 'INCOMPLETE_BASIS', 'the old behaviour');
  assert.equal(classifyReviewBasis(saved, saved), 'CURRENT');
  const edited = { ...saved, draftCanonicalHash: 'sha256:edited' };
  assert.equal(classifyReviewBasis(saved, edited), 'STALE_BASIS');
});

test('The chip\'s hover text is plain words, not field names', () => {
  const incomplete = { basis: viewBasis(null), basisStatus: PRESENTATION_BASIS_STATUS.INCOMPLETE };
  assert.equal(topologyEditBasisTitle(incomplete),
    'Not known yet: the edit scope (the whole model). Saved reviews and bookmarks cannot be checked against this view until then.');
  const current = viewBasis(topologyEditWholeModelScopeHash(canonical.sourceHash));
  const text = topologyEditBasisTitle({ basis: current, basisStatus: PRESENTATION_BASIS_STATUS.CURRENT });
  assert.match(text, /^This view is tied to the model source/u);
  assert.doesNotMatch(text, /Hash|scopeHash|basis fields/u);
});
