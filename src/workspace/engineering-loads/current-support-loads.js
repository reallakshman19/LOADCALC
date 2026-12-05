// The current Run's loads, read from the live stores, for views outside the
// Load Calc pane: the 3D Edit "Support loads" panel and 3D load labels, and the
// workspace right panel. Read-only: it never runs or changes anything.
import { EVENT_TOPICS } from '../event-topics.js';
import { ENGINEERING_MODEL_EVENTS } from '../engineering-model-controller.js';
import { engineeringModelStore } from '../engineering-model-store.js';
import { nonFeaEnrichmentStore } from '../enrichment/non-fea-enrichment-store.js';
import { masterDataController } from '../master-data-controller.js';
import { nonFeaCommonInputStore } from '../non-fea-common-input-store.js';
import { projectDataStore } from '../project-data/project-data-store.js';
import { sampleAssumptionItems } from '../sample-project/sample-assumption-notice.js';
import { buildHorizontalLoadResults } from '../support-sites/horizontal-load-results.js';
import { currentContinuity } from '../routes/current-continuity.js';
import { continuityHorizontalJoinsEnabled } from '../routes/continuity-run-joins.js';
import {
  DEFAULT_LABEL_LOAD_CASE,
  supportLoadLabels,
  supportLoadSummary,
  supportSiteForEntity,
} from './support-load-summary.js';

let horizontalCache = null;

/** Friction, line stop and guide results for a Run (same inputs as Results). */
export function currentHorizontalLoads(distribution) {
  // With the continuity joins on, line stops and guides follow the joined
  // pipe (the same routes the vertical Run solves) and its line ends.
  const continuity = continuityHorizontalJoinsEnabled() ? currentContinuity().model : null;
  const inputs = {
    distribution,
    profile: projectDataStore.getProfile(),
    supportSiteModel: engineeringModelStore.getSupportSiteModel(),
    routePartitionModel: continuity?.joinedRoutePartitionModel ?? engineeringModelStore.getRoutePartitionModel(),
    lineRows: masterDataController.getMasterData()?.lineList?.normalizedRows || [],
    commonInputSnapshot: nonFeaCommonInputStore.getSnapshot(),
    lineEnds: continuity?.lineEnds ?? null,
  };
  const key = [inputs.distribution, inputs.profile, inputs.supportSiteModel, inputs.routePartitionModel, inputs.lineRows, inputs.commonInputSnapshot, inputs.lineEnds];
  if (horizontalCache && horizontalCache.key.every((value, index) => value === key[index])) return horizontalCache.value;
  const value = buildHorizontalLoadResults(inputs);
  horizontalCache = { key, value };
  return value;
}

/** Loads for the support site that holds this entity, or null if it is not a support. */
export function currentSupportLoadSummaryForEntity(entityId) {
  const supportSiteModel = engineeringModelStore.getSupportSiteModel();
  const site = supportSiteForEntity(supportSiteModel, entityId);
  if (!site) return null;
  const distribution = engineeringModelStore.getDistribution();
  return supportLoadSummary({
    distribution,
    horizontal: distribution?.loadCases?.length ? currentHorizontalLoads(distribution) : null,
    supportSiteModel,
    siteId: site.siteId,
  });
}

/** One kN label per support site for a load case. */
export function currentSupportLoadLabels(loadCaseId = DEFAULT_LABEL_LOAD_CASE) {
  return supportLoadLabels({
    distribution: engineeringModelStore.getDistribution(),
    supportSiteModel: engineeringModelStore.getSupportSiteModel(),
    loadCaseId,
  });
}

/** Load case ids of the current Run, in Run order. */
export function currentLoadCaseIds() {
  return (engineeringModelStore.getDistribution()?.loadCases || []).map((loadCase) => loadCase.loadCaseId);
}

/** How many SAMPLE ASSUMPTION inputs the current inputs carry (0 for real data). */
export function currentSampleAssumptionCount() {
  return sampleAssumptionItems({
    acceptedRecords: nonFeaEnrichmentStore.getSnapshot().acceptedRecords,
    profile: projectDataStore.getProfile(),
    lineRows: masterDataController.getMasterData()?.lineList?.normalizedRows || [],
  }).length;
}

/** Calls back when the Run result or the model changes; returns an unsubscribe. */
export function subscribeCurrentSupportLoads(eventBus, callback) {
  if (!eventBus?.subscribe) return () => {};
  const offs = [
    eventBus.subscribe(ENGINEERING_MODEL_EVENTS.CHANGED, () => callback()),
    eventBus.subscribe(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, () => callback()),
    eventBus.subscribe(EVENT_TOPICS.DATASET_CLEARED, () => callback()),
  ];
  return () => offs.forEach((off) => off?.());
}
