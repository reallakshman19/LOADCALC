// Clicking a support publishes a workspace snapshot with the same dataset. That
// must not re-send the shared model: doing so rebuilt topology and marked a
// current Run "stale" just by selecting something.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SharedModelController } from '../src/workspace/shared-model-controller.js';
import { SHARED_MODEL_EVENTS } from '../src/workspace/shared-model-events.js';
import { EVENT_TOPICS } from '../src/workspace/event-topics.js';

function fakeBus() {
  const handlers = new Map();
  const sent = [];
  return {
    sent,
    subscribe(topic, handler) {
      handlers.set(topic, [...(handlers.get(topic) || []), handler]);
      return () => {};
    },
    publish(topic, payload) {
      if (topic === SHARED_MODEL_EVENTS.CHANGED) sent.push(payload.model);
      (handlers.get(topic) || []).forEach((handler) => handler(payload));
    },
  };
}

test('same dataset (a selection): shared model is not sent again', () => {
  const bus = fakeBus();
  const modelA = Object.freeze({ id: 'A' });
  const snapshotA = { status: 'ready', dataset: { sharedModel: modelA } };
  const state = { getSnapshot: () => ({ status: 'empty' }) };
  const controller = new SharedModelController(bus, state, null);
  controller.init();
  assert.deepEqual(bus.sent, [null]);
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: snapshotA });
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: { ...snapshotA, selectedEntityId: 'S1' } });
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: { ...snapshotA, selectedEntityId: 'S2' } });
  assert.deepEqual(bus.sent, [null, modelA]);
});

test('a new model (dataset edited or replaced) and a clear are still sent', () => {
  const bus = fakeBus();
  const state = { getSnapshot: () => ({ status: 'empty' }) };
  const controller = new SharedModelController(bus, state, null);
  controller.init();
  const modelA = Object.freeze({ id: 'A' });
  const modelB = Object.freeze({ id: 'B' });
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: { status: 'ready', dataset: { sharedModel: modelA } } });
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: { status: 'ready', dataset: { sharedModel: modelB } } });
  bus.publish(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, { snapshot: { status: 'empty' } });
  assert.deepEqual(bus.sent, [null, modelA, modelB, null]);
});
