// "Show loads" in 3D Edit: one kN label per support site, overlapping ones hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  labelsBySupportId,
  layoutSupportLoadLabels,
  siteAnchors,
  supportPickPoints,
} from '../src/workspace/topology-edit/topology-edit-support-load-labels.js';
import {
  readSetting,
  SUPPORT_LOAD_LABELS_STORAGE_KEY,
} from '../src/workspace/viewport-productivity/topology-edit-support-load-labels-runtime.js';

const labels = [
  { siteId: 'S1', tag: 'PS-1', text: '3.8 kN', memberEntityIds: ['E1', 'E1b'], current: true, loadCaseId: 'OPE' },
  { siteId: 'S2', tag: 'PS-2', text: '1.0 kN', memberEntityIds: ['E2'], current: true, loadCaseId: 'OPE' },
];

test('every support of a site maps to the site label, matched by entity', () => {
  const supports = [
    { id: 'support:E1', entityId: 'E1' },
    { id: 'support:E1b', entityId: 'E1b' },
    { id: 'support:E2', entityId: 'E2' },
    { id: 'support:E9', entityId: 'E9' },
  ];
  const map = labelsBySupportId(labels, supports);
  assert.deepEqual([...map.keys()], ['support:E1', 'support:E1b', 'support:E2']);
  assert.equal(map.get('support:E1b').siteId, 'S1');
  assert.equal(map.get('support:E2').tag, 'PS-2');
});

test('overlapping labels: the nearer one is shown', () => {
  const shown = layoutSupportLoadLabels([
    { siteId: 'far', x: 100, y: 100, depth: 0.9, text: '1.0 kN' },
    { siteId: 'near', x: 105, y: 102, depth: 0.2, text: '2.0 kN' },
    { siteId: 'apart', x: 400, y: 300, depth: 0.5, text: '3.0 kN' },
  ], { width: 800, height: 600 });
  assert.deepEqual([...shown].sort(), ['apart', 'near']);
});

test('the selected support is always shown, even when crowded', () => {
  const shown = layoutSupportLoadLabels([
    { siteId: 'near', x: 100, y: 100, depth: 0.1, text: '2.0 kN' },
    { siteId: 'picked', x: 102, y: 100, depth: 0.9, text: '1.0 kN', selected: true },
  ], { width: 800, height: 600 });
  assert.deepEqual([...shown], ['picked']);
});

test('labels outside the view are not shown', () => {
  const shown = layoutSupportLoadLabels([
    { siteId: 'off', x: -200, y: 100, depth: 0.1, text: '2.0 kN' },
    { siteId: 'in', x: 200, y: 100, depth: 0.1, text: '2.0 kN' },
  ], { width: 800, height: 600 });
  assert.deepEqual([...shown], ['in']);
});

test('support points: plain pick spheres and instanced ones (render optimizer)', () => {
  const supportGroup = new THREE.Group();
  const plain = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
  plain.position.set(10, 20, 30);
  plain.userData = { pickProxy: true, pickTarget: { objectKind: 'support', supportId: 'support:E1' } };
  const instanced = new THREE.InstancedMesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial(), 2);
  instanced.setMatrixAt(0, new THREE.Matrix4().makeTranslation(100, 0, 0));
  instanced.setMatrixAt(1, new THREE.Matrix4().makeTranslation(200, 0, 0));
  instanced.userData = { pickTable: [{ objectKind: 'support', supportId: 'support:E2' }, { objectKind: 'restraint', objectId: 'r1' }] };
  supportGroup.add(plain, instanced);
  supportGroup.position.set(0, 0, 5);
  const points = supportPickPoints({ groups: { supportGroup } });
  assert.deepEqual([...points.keys()].sort(), ['support:E1', 'support:E2']);
  assert.deepEqual(points.get('support:E1').toArray(), [10, 20, 35]);
  assert.deepEqual(points.get('support:E2').toArray(), [100, 0, 5]);
});

test('label anchor: the Run site position; pick point only when a site has none', () => {
  const supportGroup = new THREE.Group();
  supportGroup.position.set(0, 0, 5);
  const proxy = (id, x) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
    mesh.position.set(x, 0, 0);
    mesh.userData = { pickProxy: true, pickTarget: { objectKind: 'support', supportId: id } };
    return mesh;
  };
  supportGroup.add(proxy('support:A', 10), proxy('support:B', 999), proxy('support:C', 30));
  const map = new Map([
    ['support:A', { siteId: 'SA', positionMm: { x: 10, y: 0, z: 0 } }],
    ['support:B', { siteId: 'SB', positionMm: { x: 20, y: 0, z: 0 } }],
    ['support:C', { siteId: 'SC', positionMm: null }],
  ]);
  const anchors = siteAnchors({ groups: { supportGroup } }, map);
  assert.deepEqual(anchors.sites.get('SA').point.toArray(), [10, 0, 5]);
  // A member drawn elsewhere: the label stays where the Run applies the load.
  assert.deepEqual(anchors.sites.get('SB').point.toArray(), [20, 0, 5]);
  assert.deepEqual(anchors.sites.get('SC').point.toArray(), [30, 0, 5]);
  assert.equal(anchors.matchedCount, 1);
  assert.equal(anchors.fromPickCount, 1);
});

test('setting: off and OPE by default; saved values read back', () => {
  assert.deepEqual(readSetting(null), { enabled: false, loadCaseId: 'OPE' });
  const storage = { getItem: (key) => (key === SUPPORT_LOAD_LABELS_STORAGE_KEY ? '{"enabled":true,"loadCaseId":"HYD"}' : null) };
  assert.deepEqual(readSetting(storage), { enabled: true, loadCaseId: 'HYD' });
  assert.deepEqual(readSetting({ getItem: () => 'not json' }), { enabled: false, loadCaseId: 'OPE' });
});
