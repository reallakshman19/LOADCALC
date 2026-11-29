// The continuity check for the current workspace, from the same stores the
// Run reads: the route-partition and support-site models and Project Data.
// Cached by input identity (the models are immutable and rebuilt on change).
// Never throws: a failure is returned as state FAILED so callers fail closed.
import { WorkspaceState } from '../workspace-state.js';
import { engineeringModelStore } from '../engineering-model-store.js';
import { projectDataStore } from '../project-data/project-data-store.js';
import { buildContinuityModel } from './continuity-model.js';

let cache = null;

/** @returns {{ state: 'READY'|'NOT_AVAILABLE'|'FAILED', model: object|null, error: string|null, datasetId: string|null }} */
export function currentContinuity(dataset = null) {
  const workspace = dataset ? null : WorkspaceState.getSnapshot();
  return continuityFor({
    dataset: dataset || (workspace?.status === 'ready' ? workspace.dataset : null),
    routePartitionModel: engineeringModelStore.getRoutePartitionModel(),
    supportSiteModel: engineeringModelStore.getSupportSiteModel(),
    profile: projectDataStore.getProfile(),
  });
}

export function continuityFor({ dataset, routePartitionModel, supportSiteModel, profile }) {
  if (!dataset?.datasetId || !routePartitionModel || !supportSiteModel
      || (routePartitionModel.datasetId && routePartitionModel.datasetId !== dataset.datasetId)) {
    return Object.freeze({ state: 'NOT_AVAILABLE', model: null, error: null, datasetId: dataset?.datasetId ?? null });
  }
  if (cache && cache.dataset === dataset && cache.routes === routePartitionModel
      && cache.sites === supportSiteModel && cache.profile === profile) {
    return cache.result;
  }
  let result;
  try {
    result = Object.freeze({
      state: 'READY',
      model: buildContinuityModel({ dataset, routePartitionModel, supportSiteModel, profile }),
      error: null,
      datasetId: dataset.datasetId,
    });
  } catch (error) {
    result = Object.freeze({
      state: 'FAILED',
      model: null,
      error: error instanceof Error ? error.message : String(error),
      datasetId: dataset.datasetId,
    });
  }
  cache = { dataset, routes: routePartitionModel, sites: supportSiteModel, profile, result };
  return result;
}
