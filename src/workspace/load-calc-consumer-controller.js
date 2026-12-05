import { createLoadCalculationReviewModel, validateLoadCalculationReviewModel } from '../core/load-calculation-consumer/index.js';
import { APPLICATION_EVENTS, EVENT_TOPICS } from './event-topics.js';
import { ENGINEERING_MODEL_EVENTS } from './engineering-model-controller.js';
import { engineeringModelStore } from './engineering-model-store.js';
import { authorizedEnrichmentConsumerController } from './enrichment/authorized-enrichment-runtime.js';
import {
  isRoutineRunReady,
  renderEngineeringLoadPane,
  renderLoadCalcConsumer,
  renderLoadCalcTopologyPane,
  refreshStepStatesOnPage,
} from './load-calc-current-system-view.js';
import { classifyLoadCalcResultPresentation } from './load-calc-result-presentation.js';
import { masterDataController } from './master-data-controller.js';
import { createCurrentNonFeaWorkspaceStatusProjection, currentProjectDataAuditErrors } from './non-fea-analysis-plan-runtime.js';
import { projectDataProblemTexts } from './project-data/project-data-problem-words.js';
import { nonFeaCommonInputStore } from './non-fea-common-input-store.js';
import {
  sealCurrentNonFeaCommonInput,
  sealCurrentReadyNonFeaCalculationSnapshot,
} from './non-fea-common-input-runtime.js';
import { validateProjectDataProfile } from './project-data/project-data-contract.js';
import { projectDataStore } from './project-data/project-data-store.js';
import {
  EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS,
} from './engineering-loads/empirical-load-calc-scenario-controller.js';
import {
  empiricalLoadCalcScenarioStore,
} from './engineering-loads/empirical-load-calc-scenario-store.js';
import {
  empiricalResultOverlayStore,
} from './engineering-loads/empirical-result-overlay-store.js';
import {
  topologyEditCheckSnapshotStore,
} from './topology-edit/topology-edit-check-snapshot-store.js';
import {
  TOPOLOGY_EDIT_DEFAULT_AUTOFIX_GAP_MM,
} from './topology-edit/topology-edit-gap-autofix-policy.js';
import { SUPPORT_RESTRAINT_EVENTS } from './support-restraint-events.js';
import { buildSupportRestraintTable } from './support-sites/support-restraint-table.js';
import { currentHorizontalLoads } from './engineering-loads/current-support-loads.js';
import { nonFeaEnrichmentStore } from './enrichment/non-fea-enrichment-store.js';
import { WorkspaceState } from './workspace-state.js';
import { sampleAssumptionItems, sampleAssumptionNoticeMarkup, sampleAssumptionSources } from './sample-project/sample-assumption-notice.js';
import { buildSupportLoadSchedule } from './report/support-load-schedule.js';
import { scheduleCsv, schedulePrintHtml, scheduleWorkbook } from './report/support-load-schedule-export.js';
import { projectDataEntry, projectDataValue } from './project-data/project-data-contract.js';
import { SUPPORT_TYPE_OVERRIDE_PATH } from './support-sites/support-site-model.js';
import { applyGuideCapacityForm, guideCapacityRows, GUIDE_CAPACITY_PATH, renderGuideCapacityReview } from './support-sites/guide-capacity-review-view.js';
import {
  applyRestraintReviewPicks,
  renderSupportRestraintReview,
  restraintReviewRows,
} from './support-sites/support-restraint-review-view.js';
import { TOPOLOGY_EVENTS } from './topology-events.js';
import { CONTINUITY_GATE_CODES } from './routes/continuity-run-gate.js';
import { LINE_END_CONDITIONS_PATH } from './routes/line-end-conditions.js';
import { saveLineEndPicks, savedLineEndConditions } from './routes/line-end-save.js';
import { continuityUsedLine } from './routes/continuity-review-words.js';
import { hasAccuracyReference, renderAccuracyPane } from './accuracy/accuracy-view.js';
import { buildStepStates, stepForTab, stepHeadingMarkup } from './workflow/step-states.js';
import { inputCheckIssueRows } from './workflow/input-check-issues.js';
import { applyLoadCaseMappingPicks, applyReferenceMappingPicks } from './accuracy/reference-mapping.js';
import { accuracySettingsStore } from './accuracy/accuracy-settings-store.js';
import { runResultState } from './engineering-loads/support-load-summary.js';

const CONTINUITY_GATE_CODE_SET = new Set(Object.values(CONTINUITY_GATE_CODES));

function escapeText(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  })[character]);
}

const EMPIRICAL_SCENARIO_VIEW_TABS = new Set([
  'overview', 'restraints', 'load-cases', 'methods', 'results', 'evidence', 'model-3d',
]);

const WORKFLOW_STEP_BY_TAB = Object.freeze({
  topology: 'topology',
  'project-data': 'project-data',
  masters: 'masters',
  preflight: 'preflight',
  verify: 'verify',
  loads: 'loads',
  accuracy: 'accuracy',
});

/** Coordinates the real empirical load workflow without generating inputs. */
export class LoadCalcConsumerController {
  constructor(rootElement, consumerController, eventBus, {
    readyCalculationSnapshotProvider = sealCurrentReadyNonFeaCalculationSnapshot,
    empiricalAuthorizationController = authorizedEnrichmentConsumerController,
  } = {}) {
    if (!rootElement) throw new TypeError('Load Calc requires a stable root element.');
    if (typeof readyCalculationSnapshotProvider !== 'function') {
      throw new TypeError('Load Calc requires a READY calculation snapshot provider.');
    }
    if (!empiricalAuthorizationController
        || typeof empiricalAuthorizationController.refreshEmpirical !== 'function') {
      throw new TypeError('Load Calc requires an empirical authorization currentness controller.');
    }
    this.rootElement = rootElement;
    this.consumerController = consumerController;
    this.eventBus = eventBus;
    this.readyCalculationSnapshotProvider = readyCalculationSnapshotProvider;
    this.empiricalAuthorizationController = empiricalAuthorizationController;
    this.context = consumerController?.getContext() || null;
    this.reviewModel = buildReviewModel(this.context);
    this.activeTab = 'topology';
    this.currentWorkflowStepId = this.context?.datasetId ? 'topology' : 'import';
    this.message = '';
    this.unsubscribers = [];
    this.renderRevision = 0;
    this.topologyEdit3DController = null;
    this.pending3dInvestigationEntityId = null;
    this.pendingContinuityFixId = null;
    this.pendingCertifiedTopologyAutofix = false;
    this.topologyGapAutofixToleranceMm = TOPOLOGY_EDIT_DEFAULT_AUTOFIX_GAP_MM;
    this.topologyPolicyFeedback = '';
    this.topologyCheckRevision = 0;
    this.topologyCheck = engineeringModelStore.getTopologyCheckSnapshot()
      || pendingTopologyCheck(this.context);
    this.clickHandler = (event) => this.handleClick(event);
  }

  init() {
    if (this.unsubscribers.length) return;
    this.rootElement.addEventListener('click', this.clickHandler);
    this.unsubscribers = [
      this.eventBus.subscribe(APPLICATION_EVENTS.CONTEXT_CHANGED, ({ context }) => this.handleContext(context)),
      this.eventBus.subscribe(EVENT_TOPICS.WORKSPACE_SNAPSHOT_CHANGED, () => { void this.refreshTopologyCheck(); }),
      this.eventBus.subscribe(TOPOLOGY_EVENTS.CHANGED, () => { void this.refreshTopologyCheck(); }),
      this.eventBus.subscribe(SUPPORT_RESTRAINT_EVENTS.CHANGED, () => { void this.refreshTopologyCheck(); }),
      this.eventBus.subscribe(ENGINEERING_MODEL_EVENTS.CHANGED, ({ reason, distribution, topologyCheckAffected }) => this.handleEngineeringChange(reason, distribution, topologyCheckAffected)),
      this.eventBus.subscribe(ENGINEERING_MODEL_EVENTS.FAILED, ({ message, code }) => this.handleFailure(message, code)),
      this.eventBus.subscribe(EVENT_TOPICS.LOAD_CALC_SUBTAB_REQUESTED, ({ tab }) => { this.selectTab(tab); this.render(); }),
      this.eventBus.subscribe(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.CHANGED, ({ snapshot }) => {
        this.message = empiricalScenarioMessage(snapshot);
        this.render();
      }),
      this.eventBus.subscribe(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.RESULT_OVERLAY_CHANGED, ({ snapshot, projection }) => {
        this.topologyEdit3DController?.viewportBackend?.setGovernedResultProjection(
          projection,
          snapshot?.reasonCode || 'EMPIRICAL_EXECUTION_REQUIRED',
        );
      }),
      this.eventBus.subscribe(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.FAILED, ({ message }) => this.handleFailure(message)),
      // Auto-commit normalization for bundled masters whenever the controller
      // seeds raw rows without a committed fieldMap (async piping-class fetch,
      // sync weight/materialMap seed).  The function is idempotent — it skips
      // any master that already has normalizedRows or a user-committed fieldMap.
      this.eventBus.subscribe('MASTER_DATA_UPDATED', ({ action } = {}) => {
        if (!action?.startsWith('bundled_seed')) {
          // A user-loaded master replaces the active source, so Project Data's
          // source binding must follow it or Input Check reports it as stale.
          import('./master-data-ui.js')
            .then(({ autoBindMasterSources }) => autoBindMasterSources())
            .then((bindResult) => { if (bindResult?.bound?.length > 0) this.render(); })
            .catch(() => {});
          return;
        }
        import('./master-data-ui.js').then(async ({ autoNormalizeBundledMasters, autoGenerateMasterEnrichment, autoBindMasterSources, autoEnsureDefaultQualificationProfile }) => {
          const committed = autoNormalizeBundledMasters();
          if (committed.length > 0) this.render();
          const [enrichResult, bindResult, qualResult] = await Promise.all([
            autoGenerateMasterEnrichment(),
            autoBindMasterSources(),
            autoEnsureDefaultQualificationProfile(),
          ]);
          if (enrichResult?.accepted > 0 || bindResult?.bound?.length > 0 || qualResult) this.render();
        }).catch(() => {});
      }),
    ];
    this.render();
    void this.refreshTopologyCheck();
    // Eagerly normalize + auto-generate + auto-bind for already-seeded masters
    import('./master-data-ui.js').then(async ({ autoNormalizeBundledMasters, autoGenerateMasterEnrichment, autoBindMasterSources, autoEnsureDefaultQualificationProfile }) => {
      const committed = autoNormalizeBundledMasters();
      if (committed.length > 0) this.render();
      const [enrichResult, bindResult, qualResult] = await Promise.all([
        autoGenerateMasterEnrichment(),
        autoBindMasterSources(),
        autoEnsureDefaultQualificationProfile(),
      ]);
      if (enrichResult?.accepted > 0 || bindResult?.bound?.length > 0 || qualResult) this.render();
    }).catch(() => {});
  }

  handleContext(context) {
    const datasetChanged = this.context?.datasetId !== context?.datasetId;
    this.context = context;
    this.reviewModel = buildReviewModel(context);
    if (datasetChanged) {
      this.activeTab = 'topology';
      this.currentWorkflowStepId = context?.datasetId ? 'topology' : 'import';
      this.topologyCheck = pendingTopologyCheck(context);
      this.topologyPolicyFeedback = '';
    }
    this.render();
    if (datasetChanged) {
      void this.refreshTopologyCheck();
      // Auto-generate enrichment + bind source hashes when a new dataset arrives
      import('./master-data-ui.js').then(async ({ autoGenerateMasterEnrichment, autoBindMasterSources, autoEnsureDefaultQualificationProfile }) => {
        const [enrichResult, bindResult, qualResult] = await Promise.all([
          autoGenerateMasterEnrichment(),
          autoBindMasterSources(),
          autoEnsureDefaultQualificationProfile(),
        ]);
        if (enrichResult?.accepted > 0 || bindResult?.bound?.length > 0 || qualResult) this.render();
      }).catch(() => {});
    }
  }

  handleEngineeringChange(reason, distribution, topologyCheckAffected) {
    if (reason === 'calculated') {
      const presentation = classifyLoadCalcResultPresentation(distribution);
      this.message = presentation.message;
      if (presentation.openLoads) this.selectTab('loads');
    }
    if (reason === 'project-data-changed') this.message = authorityChangeMessage('Project Data');
    if (reason === 'master-data-changed') this.message = authorityChangeMessage('Master data');
    if (reason === 'authorization-changed') this.message = availabilityMessage(engineeringModelStore.getEmpiricalAuthorizationState());
    this.render();
    if ((reason === 'project-data-changed' || reason === 'master-data-changed')
        && topologyCheckAffected !== false) {
      void this.refreshTopologyCheck();
    }
  }

  handleFailure(message, code = null) {
    // A Run stopped by an open pipe continuity problem: Check Topology opens.
    if (CONTINUITY_GATE_CODE_SET.has(code)) {
      this.message = message;
      this.selectTab('topology');
      this.render();
      return;
    }
    // A Run that stops because the inputs are not READY is told in plain words,
    // and Input Check opens, so the user sees what is missing.
    const plain = runInputFailureSentence(code, message);
    if (plain) {
      this.message = plain;
      this.selectTab('preflight');
      this.render();
      return;
    }
    this.message = message || 'Load calculation failed.';
    this.render();
  }

  /** Updates presentation progress only; engineering readiness remains store-owned. */
  selectTab(tab) {
    this.activeTab = tab;
    const workflowStepId = WORKFLOW_STEP_BY_TAB[tab];
    if (workflowStepId) this.currentWorkflowStepId = workflowStepId;
  }

  /** Lazily evaluates the heavy canonical checker and refreshes run authority. */
  async refreshTopologyCheck() {
    const revision = ++this.topologyCheckRevision;
    const requestedDatasetId = this.context?.datasetId || null;
    if (!requestedDatasetId) {
      this.topologyCheck = pendingTopologyCheck(this.context);
      this.render();
      return;
    }
    try {
      const { evaluateCurrentTopologyCheck } = await import(
        './topology-edit/topology-edit-check-runtime.js'
      );
      const snapshot = evaluateCurrentTopologyCheck();
      if (revision !== this.topologyCheckRevision
          || requestedDatasetId !== this.context?.datasetId) return;
      this.topologyCheck = snapshot;
      this.topologyGapAutofixToleranceMm = snapshot.autoFix.exactToleranceMm;
      topologyEditCheckSnapshotStore.setSnapshot(snapshot);
      engineeringModelStore.refreshAuthorizedEmpiricalPackage(
        masterDataController.getMasterData(),
      );
      this.render();
      this.topologyEdit3DController?.continuityChanged?.();
    } catch (error) {
      if (revision !== this.topologyCheckRevision) return;
      this.message = error instanceof Error ? error.message : String(error);
      this.topologyCheck = failedTopologyCheck(this.context, this.message);
      this.render();
    }
  }

  async applyTopologyGapTolerance(value) {
    this.topologyPolicyFeedback = 'Updating the automatic gap-fix limit…';
    this.render();
    try {
      const { topologyEditFindingReviewStore } = await import(
        './topology-edit/topology-edit-finding-review-store.js'
      );
      this.topologyGapAutofixToleranceMm = topologyEditFindingReviewStore
        .setGapAutofixToleranceMm(value);
      await this.refreshTopologyCheck();
      const candidateCount = this.topologyCheck.autoFix.certifiedExactGapCount;
      this.topologyPolicyFeedback = candidateCount > 0
        ? `Limit applied. ${candidateCount} certified gap fix candidate(s) are ready; select Prepare auto-fix.`
        : `Limit applied. No certified source-backed endpoint gaps exist strictly below ${this.topologyGapAutofixToleranceMm} mm.`;
      this.message = this.topologyPolicyFeedback;
      this.render();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.topologyPolicyFeedback = `Limit not applied: ${message}`;
      this.message = message;
      this.render();
    }
  }

  async recordTopologySkip(findingId, reason, { throwOnError = false } = {}) {
    try {
      const { topologyEditFindingReviewStore } = await import(
        './topology-edit/topology-edit-finding-review-store.js'
      );
      const receipt = topologyEditFindingReviewStore.skipFinding(
        this.topologyCheck,
        findingId,
        reason,
        new Date().toISOString(),
      );
      this.message = `Finding recorded as skipped under receipt ${receipt.receiptId}.`;
      this.topologySkipError = null;
      await this.refreshTopologyCheck();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.message = message;
      // The header status sits far from the finding row that was clicked, so the
      // failure is also reported inline against that finding.
      this.topologySkipError = { findingId, message };
      this.render();
      if (throwOnError) throw error;
    }
  }

  // The 3D "Pipe continuity" panel uses this page's check, Skip path and
  // line-end save, so Check Topology and the panel always agree.
  continuitySourceFor3D() {
    return {
      snapshot: () => this.topologyCheck,
      skip: (findingId, reason) => this.recordTopologySkip(findingId, reason, { throwOnError: true }),
      restore: (findingId) => this.restoreTopologyFinding(findingId, { throwOnError: true }),
      lineEndConditions: () => savedLineEndConditions(projectDataStore),
      saveLineEnds: (picks) => this.saveLineEndConditions(picks),
    };
  }

  // Line-end review: the owner's Fixed / Free / Continues picks, saved to
  // Project Data topology.lineEndConditions as a decision. Check Topology
  // passes no picks (they are read from its page); the 3D "Pipe continuity"
  // panel passes its own. Both go through the same save.
  saveLineEndConditions(picks = null) {
    const chosen = picks || Object.fromEntries([...this.rootElement.querySelectorAll('[data-line-end-pick]')]
      .map((select) => [select.dataset.lineEndPick, select.value]));
    const result = saveLineEndPicks(projectDataStore, this.topologyCheck?.continuity?.lineEnds, chosen);
    this.lineEndNote = result.note;
    this.render();
    return result;
  }

  async restoreTopologyFinding(findingId, { throwOnError = false } = {}) {
    try {
      const { topologyEditFindingReviewStore } = await import(
        './topology-edit/topology-edit-finding-review-store.js'
      );
      topologyEditFindingReviewStore.restoreFinding(
        this.topologyCheck,
        findingId,
        new Date().toISOString(),
      );
      this.message = 'Skipped finding restored as an active blocker.';
      await this.refreshTopologyCheck();
    } catch (error) {
      this.message = error instanceof Error ? error.message : String(error);
      this.render();
      if (throwOnError) throw error;
    }
  }

  async downloadTopologyReview() {
    try {
      const { topologyEditFindingReviewStore } = await import(
        './topology-edit/topology-edit-finding-review-store.js'
      );
      const report = topologyEditFindingReviewStore.createReport(
        this.topologyCheck,
        new Date().toISOString(),
      );
      downloadJson(
        this.rootElement.ownerDocument,
        `topology-review-${report.datasetId}.json`,
        report,
      );
      this.message = `Topology review record exported with ${report.receipts.length} receipt(s).`;
      this.render();
    } catch (error) {
      this.message = error instanceof Error ? error.message : String(error);
      this.render();
    }
  }

  runCurrentCalculation() {
    const snap = empiricalLoadCalcScenarioStore.getSnapshot();
    if (snap?.calculationEligible) {
      this.message = 'Executing the current common-seal-bound empirical method…';
      this.eventBus.publish(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.CALCULATE_REQUESTED, {});
      return;
    }

    this.message = 'Executing the current governed gravity calculation…';
    this.eventBus.publish(
      ENGINEERING_MODEL_EVENTS.CURRENT_COMMON_INPUT_CALCULATE_REQUESTED,
      { source: 'load-calc' },
    );
  }

  handleClick(event) {
    const supportEntityId = event.target.closest('[data-load-support-entity-id]')?.dataset.loadSupportEntityId;
    if (supportEntityId) { this.eventBus.publish(EVENT_TOPICS.VIEWPORT_SELECTION_REQUESTED, { entityId: supportEntityId, source: 'load-table' }); return; }
    // Topo fix for a continuity gap: open 3D Edit and select / merge both pipe ends.
    const continuityFixId = event.target.closest('[data-load-calc-continuity-fix]')?.dataset.loadCalcContinuityFix;
    if (continuityFixId) {
      this.pendingContinuityFixId = continuityFixId;
      this.pending3dInvestigationEntityId = null;
      this.activeTab = '3d';
      this.render();
      return;
    }
    const investigationEntityId = event.target.closest('[data-non-fea-investigation-entity-id]')?.dataset.nonFeaInvestigationEntityId;
    if (investigationEntityId) {
      this.pending3dInvestigationEntityId = investigationEntityId;
      this.activeTab = '3d';
      this.render();
      return;
    }
    if (event.target.closest('[data-load-calc-import]')) {
      this.eventBus.publish(APPLICATION_EVENTS.CHANGE_REQUESTED, { viewId: 'WORKSPACE', source: 'load-calc-workflow' });
      return;
    }
    if (event.target.closest('[data-load-calc-topology-autofix]')) {
      const topologyCheck = this.topologyCheck;
      if (topologyCheck.autoFix.certifiedExactGapCount === 0) {
        this.topologyPolicyFeedback = 'No certified source-backed endpoint gap is available to auto-fix.';
        this.message = this.topologyPolicyFeedback;
        this.render();
        return;
      }
      this.pendingCertifiedTopologyAutofix = true;
      this.topologyPolicyFeedback = 'Opening 3D Edit and preparing the certified gap-fix draft…';
      this.message = 'Opening the certified 3D draft and applying source-backed gap fixes…';
      this.activeTab = '3d';
      this.render();
      return;
    }
    if (event.target.closest('[data-load-calc-topology-gap-apply]')) {
      const input = this.rootElement.querySelector('[data-load-calc-topology-gap-mm]');
      void this.applyTopologyGapTolerance(input?.value);
      return;
    }
    const skipButton = event.target.closest('[data-load-calc-topology-skip]');
    if (skipButton) {
      const row = skipButton.closest('[data-topology-finding-id]');
      const reason = row?.querySelector('[data-load-calc-topology-skip-reason]')?.value;
      void this.recordTopologySkip(skipButton.dataset.loadCalcTopologySkip, reason);
      return;
    }
    if (event.target.closest('[data-load-calc-line-end-save]')) {
      this.saveLineEndConditions();
      return;
    }
    const restoreButton = event.target.closest('[data-load-calc-topology-restore]');
    if (restoreButton) {
      void this.restoreTopologyFinding(restoreButton.dataset.loadCalcTopologyRestore);
      return;
    }
    if (event.target.closest('[data-load-calc-topology-review-download]')) {
      void this.downloadTopologyReview();
      return;
    }
    const tab = event.target.closest('[data-load-calc-tab]')?.dataset.loadCalcTab;
    if (tab) {
      this.pending3dInvestigationEntityId = null;
      this.selectTab(tab);
      this.render();
      return;
    }
    const scheduleFormat = event.target.closest('[data-schedule-export]')?.dataset.scheduleExport;
    if (scheduleFormat) {
      this.exportSchedule(scheduleFormat, event.target.closest('[data-schedule-card]'));
      return;
    }
    const quickFixAction = event.target.closest('[data-quick-fix-action]')?.dataset.quickFixAction;
    if (quickFixAction === 'create-qualification-profile') {
      import('./master-data-ui.js').then(({ createDefaultQualificationProfile }) =>
        createDefaultQualificationProfile(),
      ).then(() => this.render()).catch((err) => {
        this.message = `Failed to create qualification profile: ${err.message}`;
        this.render();
      });
      return;
    }
    const restraintId = event.target.closest('[data-empirical-restraint-select]')?.dataset.empiricalRestraintSelect;
    if (restraintId) {
      const occurrence = empiricalLoadCalcScenarioStore.getProposal()?.adaptedRequest?.restraintOccurrences
        ?.find((row) => row.restraintId === restraintId);
      const entityId = occurrence?.sourceEntityIds?.[0]
        || occurrence?.hostSourceEntityId
        || occurrence?.hostEntityId;
      if (entityId) this.eventBus.publish(EVENT_TOPICS.VIEWPORT_SELECTION_REQUESTED, { entityId, source: 'load-table' });
      return;
    }
    if (event.target.closest('[data-empirical-open-sjson-viewport]')) {
      this.pending3dInvestigationEntityId = null;
      this.activeTab = '3d';
      this.render();
      return;
    }
    if (event.target.closest('[data-empirical-clone-profile]')) {
      this.eventBus.publish(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.CLONE_PROFILE_REQUESTED, {});
      return;
    }
    if (event.target.closest('[data-empirical-authorize]')) {
      this.message = 'Authorizing the current empirical scenario against the common seal…';
      this.eventBus.publish(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.AUTHORIZE_REQUESTED, {});
      return;
    }
    if (event.target.closest('[data-empirical-calculate]')) {
      this.message = 'Executing the current common-seal-bound empirical method…';
      this.eventBus.publish(EMPIRICAL_LOAD_CALC_SCENARIO_EVENTS.CALCULATE_REQUESTED, {});
      return;
    }
    if (event.target.closest('[data-load-calc-run]')) {
      this.runCurrentCalculation();
      return;
    }

    if (event.target.closest('[data-seal-inputs]')) {
      this.message = 'Sealing common inputs…';
      try {
        const report = nonFeaCommonInputStore.getReport();
        sealCurrentNonFeaCommonInput({
          confirmationId: 'COMMON-SEAL:' + Date.now(),
          confirmedAt: new Date().toISOString(),
          confirmedBy: 'Verify & Run Fast Seal',
          acceptPartial: report?.packageState !== 'READY',
          acknowledgedBlockedMethods: report?.blockedMethodIds || [],
          statement: 'Sealed via Verify & Run fast-seal action.',
        });
        this.message = 'Inputs sealed successfully.';
      } catch (error) {
        this.message = error instanceof Error ? error.message : String(error);
      }
      this.render();
      return;
    }

    const gotoTab = event.target.closest('[data-goto-tab]')?.dataset.gotoTab;
    if (gotoTab) {
      this.pending3dInvestigationEntityId = null;
      this.selectTab(gotoTab);
      this.render();
      return;
    }
  }

  render() {
    if (this.activeTab !== '3d' && this.topologyEdit3DController) {
      this.topologyEdit3DController.deactivate();
      this.topologyEdit3DController = null;
      resetTopologyEditCleanShell(this.rootElement.ownerDocument);
    }
    this.renderRevision += 1;
    const revision = this.renderRevision;
    const authorizationState = engineeringModelStore.getEmpiricalAuthorizationState();
    const currentCommonInputExecution = engineeringModelStore.getCurrentCommonInputExecution();
    const topologyCheck = this.topologyCheck;
    const workflowReadiness = createWorkflowReadiness(this.context, topologyCheck);
    // One source for every step's state (step bar and page headings).
    const stepStates = buildStepStates({
      readiness: workflowReadiness,
      runState: runResultState(engineeringModelStore.getDistribution()),
      accuracyReferenceLoaded: hasAccuracyReference(),
    });
    this.stepStates = stepStates;
    const view = renderLoadCalcConsumer(this.rootElement.ownerDocument, {
      activeTab: this.activeTab,
      currentWorkflowStepId: this.currentWorkflowStepId,
      message: this.message,
      distribution: engineeringModelStore.getDistribution(),
      currentCommonInputExecution,
      authorizedExecution: engineeringModelStore.getAuthorizedExecution(),
      authorizationState,
      supportSiteModel: engineeringModelStore.getSupportSiteModel(),
      routePartitionModel: engineeringModelStore.getRoutePartitionModel(),
      empiricalScenarioState: empiricalLoadCalcScenarioStore.getSnapshot(),
      commonInputState: nonFeaCommonInputStore.getSnapshot(),
      workflowReadiness,
      stepStates,
      topologyCheck,
    });
    this.rootElement.replaceChildren(view);
    const pane = view.querySelector('[data-load-calc-pane]');
    // The step page's heading line: the same state and sentence as its step on the bar.
    pane?.insertAdjacentHTML?.('beforebegin', stepHeadingMarkup(stepForTab(stepStates, this.activeTab)));
    if (this.activeTab === 'loads') {
      renderEngineeringLoadPane(
        pane,
        engineeringModelStore.getDistribution(),
        engineeringModelStore.getSupportSiteModel(),
        engineeringModelStore.getRoutePartitionModel(),
        engineeringModelStore.getAuthorizedExecution(),
        authorizationState,
        currentCommonInputExecution,
        currentFrictionLoads(engineeringModelStore.getDistribution()),
      );
      // Owner rule: results that rest on sample assumptions say so on the page.
      if (engineeringModelStore.getDistribution()) {
        // Which pipe continuity the Run used (joints, branch-offs, free ends).
        pane.insertAdjacentHTML('afterbegin', `<p class="load-calc-continuity-used" data-continuity-used="${currentCommonInputExecution?.continuity ? 'JOINED' : 'NOT_JOINED'}">${escapeText(continuityUsedLine(currentCommonInputExecution?.continuity ?? null, this.topologyCheck))}</p>`);
        pane.insertAdjacentHTML('afterbegin', sampleAssumptionNoticeMarkup(sampleAssumptionItems({
          acceptedRecords: nonFeaEnrichmentStore.getSnapshot().acceptedRecords,
          profile: projectDataStore.getProfile(),
          lineRows: masterDataController.getMasterData()?.lineList?.normalizedRows || [],
        })));
        // Support load schedule (CSV, XLSX, printable page), after the notices.
        const notices = pane.querySelectorAll('[data-sample-assumption-notice], .load-calc-continuity-used');
        const anchor = notices[notices.length - 1];
        const card = scheduleCardMarkup(this.supportLoadSchedule());
        if (anchor) anchor.insertAdjacentHTML('afterend', card); else pane.insertAdjacentHTML('afterbegin', card);
      }
    } else this.renderDeferredPane(this.activeTab, pane, revision);
  }

  // The support load schedule from the current stores (plan phase 3).
  supportLoadSchedule() {
    const distribution = engineeringModelStore.getDistribution();
    const profile = projectDataStore.getProfile();
    const supportSiteModel = engineeringModelStore.getSupportSiteModel();
    const routePartitionModel = engineeringModelStore.getRoutePartitionModel();
    let restraintTable = null;
    try {
      if (supportSiteModel && routePartitionModel) restraintTable = buildSupportRestraintTable({ supportSiteModel, routePartitionModel, profile });
    } catch {
      restraintTable = null; // the Restraints review says why
    }
    const acceptedRecords = nonFeaEnrichmentStore.getSnapshot().acceptedRecords;
    const lineRows = masterDataController.getMasterData()?.lineList?.normalizedRows || [];
    return buildSupportLoadSchedule({
      distribution,
      horizontal: currentFrictionLoads(distribution),
      restraintTable,
      runtime: engineeringModelStore.getCurrentCommonInputExecution(),
      topologyCheck: this.topologyCheck,
      sampleAssumptions: sampleAssumptionItems({ acceptedRecords, profile, lineRows }),
      assumptionSources: sampleAssumptionSources({ acceptedRecords, lineRows }),
    });
  }

  async exportSchedule(format, card) {
    const note = card?.querySelector('[data-schedule-note]');
    const say = (text) => { if (note) note.textContent = text; };
    try {
      const schedule = this.supportLoadSchedule();
      const doc = this.rootElement.ownerDocument;
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === 'csv') {
        downloadBlob(doc, `support-load-schedule-${stamp}.csv`, new Blob([scheduleCsv(schedule)], { type: 'text/csv' }));
        say(`CSV saved: ${schedule.rows.length} supports, loads in kN.`);
      } else if (format === 'xlsx') {
        const XLSX = await import('xlsx');
        const bytes = scheduleWorkbook(schedule, XLSX);
        downloadBlob(doc, `support-load-schedule-${stamp}.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        say(`XLSX saved: ${schedule.rows.length} supports, 3 sheets.`);
      } else if (format === 'print') {
        const html = schedulePrintHtml(schedule);
        const view = doc.defaultView?.open('', '_blank');
        if (!view) { say('The browser blocked the new window: allow pop-ups for this page and try again.'); return; }
        view.document.open();
        view.document.write(html);
        view.document.close();
        say('Printable page opened in a new window: print it to PDF from there.');
      }
    } catch (error) {
      say(`Not exported: ${error.message}`);
    }
  }

  // Restraints review (guide / line stop step 1): the restraint table, with a
  // type picker for supports the model gives no type. Saving writes
  // topology.supportTypeOverridesByTag, which rebuilds the support model.
  renderRestraintReview(host) {
    const profile = projectDataStore.getProfile();
    const supportSiteModel = engineeringModelStore.getSupportSiteModel();
    const routePartitionModel = engineeringModelStore.getRoutePartitionModel();
    let restraintTable = null;
    let message = null;
    try {
      if (supportSiteModel && routePartitionModel) {
        restraintTable = buildSupportRestraintTable({ supportSiteModel, routePartitionModel, profile });
      } else {
        message = 'Load a model to review its supports.';
      }
    } catch (error) {
      message = `The restraint table could not be built: ${error.message}`;
    }
    const overrides = projectDataValue(profile, SUPPORT_TYPE_OVERRIDE_PATH) || {};
    renderSupportRestraintReview(host, {
      restraintTable,
      overrides,
      message,
      onSave: (picks) => {
        const rows = restraintReviewRows(restraintTable, overrides);
        const result = applyRestraintReviewPicks(overrides, rows, picks);
        if (!result.changes.length) return result;
        const prior = projectDataEntry(profile, SUPPORT_TYPE_OVERRIDE_PATH)?.evidence || {};
        const stamp = new Date().toISOString().slice(0, 10);
        projectDataStore.update(SUPPORT_TYPE_OVERRIDE_PATH, result.overrides, {
          source: 'Owner decisions in the Restraints review (support types for supports with no SUPPORT_TYPE in the model)',
          locator: [prior.locator, `${stamp}: ${result.changes.join('; ')}`].filter(Boolean).join(' | '),
        }, true);
        return result;
      },
    });
  }

  // Guide lateral design capacities (Restraints tab), saved to Project Data
  // restraintPolicy.guideLateralCapacityN as the owner's decision.
  renderGuideCapacities(host) {
    const profile = projectDataStore.getProfile();
    const supportSiteModel = engineeringModelStore.getSupportSiteModel();
    const routePartitionModel = engineeringModelStore.getRoutePartitionModel();
    let restraintTable = null;
    try {
      if (supportSiteModel && routePartitionModel) restraintTable = buildSupportRestraintTable({ supportSiteModel, routePartitionModel, profile });
    } catch {
      restraintTable = null; // the restraints review above says why
    }
    const capacities = projectDataValue(profile, GUIDE_CAPACITY_PATH) || {};
    renderGuideCapacityReview(host, {
      restraintTable,
      capacities,
      onSave: (form) => {
        const result = applyGuideCapacityForm(capacities, guideCapacityRows(restraintTable, capacities), form);
        if (!result.changes.length) return result;
        const prior = projectDataEntry(profile, GUIDE_CAPACITY_PATH)?.evidence || {};
        const stamp = new Date().toISOString().slice(0, 10);
        projectDataStore.update(GUIDE_CAPACITY_PATH, result.capacities, {
          source: 'Owner decisions in the Restraints tab (guide lateral design capacity)',
          locator: [prior.locator && !/^Empty:/u.test(prior.locator) ? prior.locator : null, `${stamp}: ${result.changes.join('; ')}`].filter(Boolean).join(' | '),
        }, true);
        return result;
      },
    });
  }

  // Accuracy step (after Results): the Run's vertical loads, the support sites
  // and the owner's mappings (accuracy settings store, not Project Data: they
  // change no load, so saving them leaves the Run current).
  accuracyInput() {
    const distribution = engineeringModelStore.getDistribution();
    const sites = engineeringModelStore.getSupportSiteModel()?.sites || [];
    const groupingMm = projectDataValue(projectDataStore.getProfile(), 'topology.supportSiteGroupingToleranceMm');
    const settings = accuracySettingsStore.get();
    return {
      distribution,
      sites,
      runCurrent: runResultState(distribution) === 'CURRENT',
      settings: {
        ...settings,
        // Position match: the support grouping tolerance, at least 1 mm.
        toleranceMm: Math.max(1, Number.isFinite(groupingMm) ? groupingMm : 0),
      },
      onSaveSupportMapping: (picks, { mappingRows }) => {
        const result = applyReferenceMappingPicks(settings.supportMapping, mappingRows, picks, sites);
        if (result.changes.length) accuracySettingsStore.update({ supportMapping: result.mapping }, 'reference node → support', result.changes);
        return result;
      },
      onSaveCaseMapping: (picks, { caseRows, reference }) => {
        const result = applyLoadCaseMappingPicks(settings.caseMapping, caseRows, picks, reference?.cases || []);
        if (result.changes.length) accuracySettingsStore.update({ caseMapping: result.mapping }, 'load case → reference case', result.changes);
        return result;
      },
      onSaveFloor: (text) => {
        const value = Number(String(text).trim());
        if (String(text).trim() === '' || !Number.isFinite(value) || value < 0) throw new RangeError(`"${text}" is not a load in N (0 or more).`);
        if (value === settings.smallLoadFloorN && settings.floorApproved) return { changes: [] };
        const changes = [`small-load floor ${settings.smallLoadFloorN} N${settings.floorApproved ? '' : ' (placeholder)'} → ${value} N`];
        accuracySettingsStore.update({ smallLoadFloorN: value, floorApproved: true, floorSource: 'Set by the owner in the Accuracy tab' }, 'small-load floor', changes);
        return { changes };
      },
    };
  }

  /** Recomputes the step states and puts them on the bar and heading, without drawing the page again. */
  refreshStepStates() {
    const stepStates = buildStepStates({
      readiness: createWorkflowReadiness(this.context, this.topologyCheck),
      runState: runResultState(engineeringModelStore.getDistribution()),
      accuracyReferenceLoaded: hasAccuracyReference(),
    });
    this.stepStates = stepStates;
    refreshStepStatesOnPage(this.rootElement, stepStates, stepHeadingMarkup(stepForTab(stepStates, this.activeTab)));
    return stepStates;
  }

  async renderDeferredPane(tab, pane, revision) {
    try {
      const empiricalState = {
        snapshot: empiricalLoadCalcScenarioStore.getSnapshot(),
        proposal: empiricalLoadCalcScenarioStore.getProposal(),
        authorization: empiricalLoadCalcScenarioStore.getAuthorization(),
        execution: empiricalLoadCalcScenarioStore.getExecution(),
        overlaySnapshot: empiricalResultOverlayStore.getSnapshot(),
        selectedEntityId: this.context?.selectedEntityId || null,
      };
      if (tab === 'verify' || !tab) {
        if (revision === this.renderRevision) this.renderVerifyPane(pane);
      } else if (tab === 'topology') {
        if (revision === this.renderRevision) renderLoadCalcTopologyPane(
          pane,
          engineeringModelStore.getSupportSiteModel(),
          engineeringModelStore.getRoutePartitionModel(),
          this.topologyCheck,
          this.topologyPolicyFeedback,
          this.topologySkipError,
          { conditions: projectDataValue(projectDataStore.getProfile(), LINE_END_CONDITIONS_PATH) || {}, note: this.lineEndNote || '' },
        );
      } else if (EMPIRICAL_SCENARIO_VIEW_TABS.has(tab)) {
        const scenarioView = await import('./engineering-loads/empirical-load-calc-scenario-view.js');
        if (revision !== this.renderRevision) return;
        if (tab === 'overview') scenarioView.renderEmpiricalScenarioOverview(pane, empiricalState);
        else if (tab === 'restraints') {
          pane.innerHTML = '<div data-restraint-review-host></div><div data-guide-capacity-host></div><div data-scenario-restraints-host></div>';
          this.renderRestraintReview(pane.querySelector('[data-restraint-review-host]'));
          this.renderGuideCapacities(pane.querySelector('[data-guide-capacity-host]'));
          scenarioView.renderEmpiricalScenarioRestraints(pane.querySelector('[data-scenario-restraints-host]'), empiricalState);
        }
        else if (tab === 'load-cases') scenarioView.renderEmpiricalScenarioLoadCases(pane, empiricalState);
        else if (tab === 'methods') scenarioView.renderEmpiricalScenarioMethods(pane, empiricalState);
        else if (tab === 'results') scenarioView.renderEmpiricalScenarioResults(pane, empiricalState);
        else if (tab === 'evidence') scenarioView.renderEmpiricalScenarioEvidence(pane, empiricalState);
        else scenarioView.renderEmpiricalScenarioModel3d(pane, empiricalState);
      } else if (tab === 'accuracy') {
        if (revision === this.renderRevision) renderAccuracyPane(pane, () => this.accuracyInput());
      } else if (tab === 'preflight') {
        const { renderEmpiricalPreflightView } = await import('./empirical-preflight-view.js');
        if (revision === this.renderRevision) {
          renderEmpiricalPreflightView(pane, this.context);
          // The page has just checked the inputs again: show that on the bar and heading too.
          this.refreshStepStates();
        }
      } else if (tab === 'project-data') {
        const { renderProjectDataView } = await import('./project-data/project-data-view.js');
        if (revision === this.renderRevision) renderProjectDataView(pane, () => this.render());
      } else if (tab === 'masters') {
        const { renderMasterDataUI } = await import('./master-data-ui.js');
        if (revision === this.renderRevision) pane.replaceChildren(renderMasterDataUI(pane.ownerDocument));
      } else if (tab === 'enrichment') {
        const { renderNonFeaEnrichmentView } = await import('./enrichment/non-fea-enrichment-view.js');
        if (revision === this.renderRevision) renderNonFeaEnrichmentView(pane, () => this.render());
      } else if (tab === 'method-basis') {
        const { renderNonFeaMethodBasisView } = await import('./non-fea-method-basis-view.js');
        if (revision === this.renderRevision) renderNonFeaMethodBasisView(pane, () => this.render());
      } else if (tab === 'seal-export') {
        const { renderNonFeaSealExportView } = await import('./non-fea-seal-export-view.js');
        if (revision === this.renderRevision) renderNonFeaSealExportView(pane, () => this.render());
      } else if (tab === 'json-trace') {
        const { renderJsonTraceUI } = await import('./json-trace-ui.js');
        if (revision === this.renderRevision) pane.replaceChildren(renderJsonTraceUI(pane.ownerDocument));
      } else if (tab === '3d') {
        const { TopologyEdit3DViewController } = await import('./topology-edit-3d-sjson-fidelity-controller.js');
        if (revision !== this.renderRevision) return;
        if (!this.topologyEdit3DController?.hostElement) {
          resetTopologyEditCleanShell(this.rootElement.ownerDocument);
          const controller = new TopologyEdit3DViewController(this.eventBus);
          this.topologyEdit3DController = controller;
          controller.continuitySource = this.continuitySourceFor3D();
          controller.setHighConfidenceGapToleranceMm(
            this.topologyGapAutofixToleranceMm,
          );
          await controller.activate();
          if (revision !== this.renderRevision) {
            const stillCurrent3D = this.activeTab === '3d'
              && this.topologyEdit3DController === controller;
            if (!stillCurrent3D) {
              controller.deactivate();
              if (this.topologyEdit3DController === controller) {
                this.topologyEdit3DController = null;
              }
              resetTopologyEditCleanShell(this.rootElement.ownerDocument);
            }
            return;
          }
        }
        if (revision === this.renderRevision) {
          const overlaySnapshot = empiricalResultOverlayStore.getSnapshot();
          this.topologyEdit3DController.viewportBackend?.setGovernedResultProjection(
            empiricalResultOverlayStore.getProjection(),
            overlaySnapshot.reasonCode || 'EMPIRICAL_EXECUTION_REQUIRED',
          );
          this.topologyEdit3DController.renderPane(pane);
          const entityId = this.pending3dInvestigationEntityId;
          this.pending3dInvestigationEntityId = null;
          if (entityId) {
            const focus = this.topologyEdit3DController.focusWorkspaceEntity?.(entityId);
            if (focus && focus.status !== 'FOCUSED') {
              this.message = `3D investigation target ${entityId} is not available in the current governed render projection.`;
            }
          }
          const fixId = this.pendingContinuityFixId;
          this.pendingContinuityFixId = null;
          if (fixId) {
            const point = (this.topologyCheck?.continuity?.points || []).find((row) => row.pointId === fixId);
            const result = point ? this.topologyEdit3DController.prepareContinuityFix?.(point) : null;
            this.message = result?.message || 'That continuity problem is no longer current.';
            const output = this.rootElement.querySelector('[data-engineering-load-status]');
            if (output) output.textContent = this.message;
          }
          if (this.pendingCertifiedTopologyAutofix) {
            this.pendingCertifiedTopologyAutofix = false;
            const result = this.topologyEdit3DController.applyHighConfidenceGapFixes(
              this.topologyGapAutofixToleranceMm,
            );
            this.message = result
              ? `Certified TopoFix prepared ${result.applied.length} gap merge(s) in the 3D draft. Review and Commit draft to update the workspace.`
              : 'Certified TopoFix could not prepare a draft; review the 3D checker status.';
            const output = this.rootElement.querySelector('[data-engineering-load-status]');
            if (output) output.textContent = this.message;
          }
        }
      } else {
        throw new RangeError(`Unknown Load Calc tab: ${tab}.`);
      }
    } catch (error) {
      if (revision === this.renderRevision) pane.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  renderVerifyPane(container) {
    const authState = engineeringModelStore.getEmpiricalAuthorizationState();
    const commonState = nonFeaCommonInputStore.getSnapshot();
    const scenarioState = empiricalLoadCalcScenarioStore.getSnapshot();
    const freshProfile = projectDataStore.getProfile();
    const routineRunReady = isRoutineRunReady(commonState);

    // Gate statuses
    const datasetOk  = Boolean(this.context?.datasetId);
    const sealOk     = !!(commonState?.commonInput && !commonState?.staleness?.stale);
    const effectiveSealOk = sealOk || routineRunReady;
    const authOk     = !!(scenarioState?.calculationEligible || routineRunReady);

    // Human-readable status detail (P0: no raw enum codes shown to users)
    const sealDetail = sealOk ? 'Inputs sealed ✓' : routineRunReady
      ? 'READY validation will be sealed automatically when Run is selected'
      : (commonState?.commonInput ? 'Seal is stale — changes were made after sealing' : 'Validate inputs to READY; Run will seal automatically');
    const authDetail = scenarioState?.calculationEligible
      ? 'Scenario authorization current ✓'
      : routineRunReady
        ? 'Routine system Run authority will be created at execution ✓'
        : 'A fully READY current Common Input is required';

    // Loads field audit — read current values from fresh profile
    const lc = freshProfile?.loadCalculation || {};
    const su = freshProfile?.sourcesAndUnits || {};

    function fieldVal(group, key) {
      const entry = (group === 'lc' ? lc : su)[key];
      return entry?.value ?? null;
    }
    const gravitySet   = fieldVal('lc', 'gravityMPerS2') !== null;
    const factorSet    = fieldVal('lc', 'loadFactor') !== null && fieldVal('lc', 'loadFactor') > 0;
    const equilSet     = fieldVal('lc', 'equilibriumTolerances') !== null;
    const casesSet     = Array.isArray(fieldVal('lc', 'activeLoadCases')) && fieldVal('lc', 'activeLoadCases').length > 0;

    const pipeSectSet  = fieldVal('lc', 'pipeSectionProperties') !== null;
    const matDensSet   = fieldVal('lc', 'materialDensitiesKgPerM3') !== null;
    const opFluidSet   = fieldVal('lc', 'operatingFluidDensitiesKgPerM3') !== null;
    const hydFluidSet  = fieldVal('lc', 'hydroFluidDensitiesKgPerM3') !== null;
    const insulSet     = fieldVal('lc', 'insulationDensitiesKgPerM3') !== null;
    const compWtSet    = fieldVal('lc', 'componentWeightsKg') !== null;
    const lineListSet  = fieldVal('su', 'lineListSource') !== null;
    const pipClassSet  = fieldVal('su', 'pipingClassSource') !== null;
    const compSrcSet   = fieldVal('su', 'componentWeightSource') !== null;

    // The raw-field checks above predate the #1321 effective-value/default
    // ledger: they only see literal Project Data values, never Product/Project
    // defaults or ledger-resolved targets. A READY Common Input or an eligible
    // explicit legacy package proves those fields were resolved by the governed
    // authority path, so raw emptiness must not be reintroduced as a UI blocker.
    const ledgerAuthorized = routineRunReady || authState?.calculationEligible === true;

    const allSafeSet       = (gravitySet && factorSet && equilSet && casesSet) || ledgerAuthorized;
    const masterFieldsSet  = (pipeSectSet && matDensSet && opFluidSet && hydFluidSet && insulSet && compWtSet) || ledgerAuthorized;
    const sourceFieldsSet  = (lineListSet && pipClassSet && compSrcSet) || ledgerAuthorized;

    // Count blockers for the loads gate
    const rawLoadsBlockerCount = [gravitySet, factorSet, equilSet, casesSet, pipeSectSet, matDensSet,
      opFluidSet, hydFluidSet, insulSet, compWtSet, lineListSet, pipClassSet, compSrcSet
    ].filter((v) => !v).length;
    const loadsBlockerCount = ledgerAuthorized ? 0 : rawLoadsBlockerCount;
    const loadsOk = loadsBlockerCount === 0;

    const esc = (val) => String(val ?? '').replace(/[&<>'"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);

    // Renders a field's status: the raw value when present, a distinct
    // ledger-resolved note when the authorized path filled it via governed
    // defaults instead, or the original missing/blocked copy otherwise. This
    // never lets default/ledger evidence masquerade as raw source evidence.
    function fieldStatus(rawOk, rawLabel, missingLabel) {
      if (rawOk) return rawLabel;
      if (ledgerAuthorized) return '<em>resolved via effective-value ledger</em>';
      return missingLabel;
    }

    function gate(ok, label, detail, actionHtml = '') {
      return `<li class="verify-gate" data-status="${ok ? 'ok' : 'fail'}">
        <span class="verify-gate__icon">${ok ? '✅' : '❌'}</span>
        <span class="verify-gate__label">${esc(label)}</span>
        <span class="verify-gate__detail">${esc(detail)}</span>
        ${actionHtml}
      </li>`;
    }

    // The Run step's state, from the one step-state builder (not a count of these gates).
    const runStep = this.stepStates?.steps.find((step) => step.id === 'run') || null;
    const sealBtn = !sealOk && !routineRunReady
      ? `<button class="verify-gate__action" data-seal-inputs title="Optional explicit audit seal">→ Seal for audit</button>`
      : '';

    const loadsDetail = loadsOk
      ? (ledgerAuthorized && rawLoadsBlockerCount > 0
        ? `Ready — effective-value ledger resolved ${rawLoadsBlockerCount} field${rawLoadsBlockerCount > 1 ? 's' : ''} via governed defaults`
        : 'All 13 fields ready')
      : `${loadsBlockerCount} field${loadsBlockerCount > 1 ? 's' : ''} need values`;
  
    container.innerHTML = `
      <div class="verify-run-pane">
        <div class="verify-layout">
  
          <!-- LEFT: Gates -->
          <div class="verify-gates-col">
            <div class="verify-section-header">
              <h2>Readiness Gates</h2>
              <span class="verify-progress" data-ok="${['next', 'done'].includes(runStep?.state)}" title="${esc(runStep?.sentence || '')}">
                ${esc(runStep?.status || '')}
              </span>
            </div>
            <ul class="verify-checklist">
              ${gate(datasetOk, 'Dataset', datasetOk ? 'SJSON active' : 'No dataset loaded')}
              ${gate(loadsOk, 'Load calc fields', loadsDetail,
                !loadsOk && !allSafeSet
                  ? '<button class="verify-gate__action verify-gate__action--primary" data-goto-tab="project-data">→ Open Project Data</button>'
                  : (!loadsOk ? '<button class="verify-gate__action verify-gate__action--secondary" data-goto-tab="masters">→ Open Masters</button>' : '')
              )}
              ${gate(effectiveSealOk, 'Common seal', sealDetail, sealBtn)}
              ${gate(authOk, 'Run authority', authDetail)}
            </ul>
            <p class="engineering-note">Results publish Fv / Fl(guide) / Fa(lineStop) per restraint after calculation.</p>
          </div>
  
          <!-- RIGHT: Quick-fix panel -->
          <div class="verify-quickfix-col">
  
            <!-- Safe defaults card -->
            <div class="verify-card ${allSafeSet ? 'verify-card--ok' : 'verify-card--warn'}">
              <div class="verify-card__header">
                <span>${allSafeSet ? '✅' : '⚠'} Project and method basis</span>
                <span class="verify-card__subtitle">${allSafeSet ? 'Approved values loaded' : 'Configuration required'}</span>
              </div>
              <dl class="verify-defaults-dl">
                <dt>Gravity</dt><dd>${fieldStatus(gravitySet, `${esc(fieldVal('lc', 'gravityMPerS2'))} m/s²`, '<em>empty</em>')}</dd>
                <dt>Load factor</dt><dd>${fieldStatus(factorSet, fieldVal('lc','loadFactor') + ' (ratio)', '<em>0 — invalid</em>')}</dd>
                <dt>Equilibrium tolerances</dt><dd>${fieldStatus(equilSet, esc(JSON.stringify(fieldVal('lc', 'equilibriumTolerances'))), '<em>missing</em>')}</dd>
                <dt>Active load cases</dt><dd>${fieldStatus(casesSet, esc(JSON.stringify(fieldVal('lc','activeLoadCases'))), '<em>missing</em>')}</dd>
              </dl>
              ${!allSafeSet ? '<p class="engineering-note">Configure and approve the missing project-owned values in Project Data.</p>' : ''}
            </div>
  
            <!-- Master-dependent fields card -->
            <div class="verify-card verify-card--info" style="margin-top:12px">
              <div class="verify-card__header">
                <span>${masterFieldsSet ? '✅' : '📋'} Master-dependent fields</span>
                <span class="verify-card__subtitle">Must come from master data</span>
              </div>
              <dl class="verify-defaults-dl">
                <dt>Pipe section properties</dt><dd>${fieldStatus(pipeSectSet, '✓ Set', '<em>missing</em>')}</dd>
                <dt>Material densities</dt><dd>${fieldStatus(matDensSet, '✓ Set', '<em>missing</em>')}</dd>
                <dt>Operating fluid densities</dt><dd>${fieldStatus(opFluidSet, '✓ Set', '<em>missing</em>')}</dd>
                <dt>Hydro fluid densities</dt><dd>${fieldStatus(hydFluidSet, '✓ Set', '<em>missing</em>')}</dd>
                <dt>Insulation densities</dt><dd>${fieldStatus(insulSet, '✓ Set', '<em>missing</em>')}</dd>
                <dt>Component weights</dt><dd>${fieldStatus(compWtSet, '✓ Set', '<em>missing</em>')}</dd>
              </dl>
              ${!masterFieldsSet ? '<button class="verify-gate__action verify-gate__action--secondary" style="width:100%;margin-top:8px" data-goto-tab="masters">→ Open Masters tab</button>' : ''}
            </div>

            <!-- Source fields card -->
            <div class="verify-card verify-card--info" style="margin-top:12px">
              <div class="verify-card__header">
                <span>${sourceFieldsSet ? '✅' : '🔗'} Source bindings</span>
                <span class="verify-card__subtitle">Auto-resolve when masters are loaded</span>
              </div>
              <dl class="verify-defaults-dl">
                <dt>Line-list source</dt><dd>${fieldStatus(lineListSet, '✓ Bound', '<em>not bound</em>')}</dd>
                <dt>Piping-class source</dt><dd>${fieldStatus(pipClassSet, '✓ Bound', '<em>not bound</em>')}</dd>
                <dt>Component-weight source</dt><dd>${fieldStatus(compSrcSet, '✓ Bound', '<em>not bound</em>')}</dd>
              </dl>
            </div>

            <!-- Checker status badge — links to the full Input Check view (Step 6) -->
            ${checkerStatusBadge(commonState)}

          </div>
        </div>
      </div>
    `;
  }

  getReviewModel() {
    return this.reviewModel && validateLoadCalculationReviewModel(this.reviewModel).ok ? this.reviewModel : null;
  }

  destroy() {
    this.topologyEdit3DController?.deactivate();
    this.topologyEdit3DController = null;
    this.pending3dInvestigationEntityId = null;
    resetTopologyEditCleanShell(this.rootElement.ownerDocument);
    this.rootElement.removeEventListener('click', this.clickHandler);
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
    this.rootElement.replaceChildren();
    this.context = null;
    this.reviewModel = null;
  }
}

// Friction, line stop and guide loads for the Results page, from the current
// stores. An extra view on the vertical Run: a failure here hides those
// columns and never blocks the Results page. Exported for the end-to-end suite.
export function currentFrictionLoads(distribution) {
  // Same inputs and cache as the 3D Edit Support loads panel.
  return currentHorizontalLoads(distribution);
}

/**
 * Projects read-only progress for the guided UI. It never supplies missing
 * values or changes the stores that own engineering readiness and authority.
 */

export function createWorkflowReadiness(context, topologyCheck) {
  const supportSites = engineeringModelStore.getSupportSiteModel();
  const routes = engineeringModelStore.getRoutePartitionModel();
  const distribution = engineeringModelStore.getDistribution();
  const commonInput = nonFeaCommonInputStore.getSnapshot();
  const topologyReady = supportSites?.status === 'READY' && routes?.status === 'READY';
  const topologyBlockerCount = (supportSites?.blockers?.length || 0)
    + (routes?.blockers?.length || 0)
    + (topologyCheck?.blockingIssueCount || 0);
  // null-hash check: used only as pre-checker fallback when projection not yet available
  const projectDataCheck = validateProjectDataProfile(
    projectDataStore.getProfile(),
    'loadCalcProjectBasis',
    null,
  );
  const masterDataAudit = requiredMastersAudit(masterDataController.getMasterData());
  const validationEvaluated = Boolean(commonInput.report);
  const validationBlockerCount = validationEvaluated ? safeValidationBlockerCount() : 0;

  // Use live projection (real hashes) so STALE_SOURCE_HASH is correctly detected.
  // projectDataActionCount feeds workflowStepState (legacy renderer) directly on the
  // active tab — it MUST be accurate here; a DOM post-patch is wiped on next re-render.
  const pdBlockerCodes = validationEvaluated ? safeProjectionPdBlockerCodes() : [];
  const pdBlockerCount = validationEvaluated
    ? safePdBlockerCount()                    // raw (non-deduped) PD blocker count
    : projectDataCheck.errors.length;         // pre-checker fallback

  return Object.freeze({
    datasetReady: Boolean(context?.datasetId),
    topologyBlockerCount,
    // Open pipe continuity problems (fix or skip each before Run).
    topologyContinuityOpenCount: (topologyCheck?.blockingFindings || [])
      .filter((finding) => finding.reviewCategory === 'CONTINUITY' || finding.kind === 'CONTINUITY_CHECK_FAILED').length,
    topologyOpenReviewCount: topologyCheck?.reviewIssueCount || 0,
    topologySkippedCount: topologyCheck?.skippedIssueCount || 0,
    topologyReviewIssueCount: (topologyCheck?.reviewIssueCount || 0)
      + (topologyCheck?.skippedIssueCount || 0),
    topologyCheckReady: topologyReady
      && topologyBlockerCount === 0
      && topologyCheck?.state !== 'NOT_AVAILABLE',
    topologyCheckState: topologyCheck?.state || 'NOT_AVAILABLE',
    projectDataReady: pdBlockerCodes.length === 0 && projectDataCheck.valid,
    projectDataActionCount: pdBlockerCount,
    projectDataBlockerCodes: pdBlockerCodes,
    // Which entries, in words (the step bar and the Calculation Defaults heading).
    projectDataProblemTexts: pdBlockerCodes.length ? safeProjectDataProblemTexts() : [],
    masterDataReady: masterDataAudit.ready,
    masterDataActionCount: masterDataAudit.missingCount,
    enrichmentUnresolvedCount: validationEvaluated ? safeEnrichmentUnresolvedCount() : null,
    // Accepted values reviewed on another model (e.g. before a 3D Edit commit):
    // the Run refuses them until they are re-checked (never rebound silently).
    enrichmentRebindCount: acceptedValuesToRecheck(),
    validationReady: commonInput.report?.packageState === 'READY',
    validationState: commonInput.report?.packageState || 'NOT_EVALUATED',
    validationEvaluated,
    validationBlockerCount,
    resultsCurrent: distribution?.freshness?.status === 'CURRENT',
  });
}

function pendingTopologyCheck(context) {
  const datasetLoaded = Boolean(context?.datasetId);
  return topologyCheckPlaceholder(
    datasetLoaded ? 'TOPOLOGY_CHECK_PENDING' : 'TOPOLOGY_DATASET_UNAVAILABLE',
    datasetLoaded
      ? 'Checking the current committed canonical topology…'
      : 'Import a dataset before checking topology.',
    datasetLoaded ? 'PENDING' : 'NOT_AVAILABLE',
  );
}

function failedTopologyCheck(context, message) {
  return topologyCheckPlaceholder(
    'TOPOLOGY_CHECK_FAILED',
    message || `Topology check failed for dataset ${context?.datasetId || 'NOT_AVAILABLE'}.`,
    'BLOCKED',
  );
}

function topologyCheckPlaceholder(kind, message, state) {
  const finding = Object.freeze({
    id: `system:${kind}`,
    kind,
    severity: 'HIGH',
    disposition: 'BLOCK',
    message,
    nodeIds: Object.freeze([]),
    edgeIds: Object.freeze([]),
    suggestedAutofix: null,
    distanceMm: null,
    sourceScope: Object.freeze({
      entityIds: Object.freeze([]),
      branchIds: Object.freeze([]),
      lineKeys: Object.freeze([]),
    }),
  });
  return Object.freeze({
    state,
    issueCount: 1,
    blockingIssueCount: 1,
    reviewIssueCount: 0,
    issues: Object.freeze([]),
    findings: Object.freeze([finding]),
    blockingFindings: Object.freeze([finding]),
    reviewFindings: Object.freeze([]),
    countsByKind: Object.freeze({ [kind]: 1 }),
    countsBySeverity: Object.freeze({ HIGH: 1 }),
    autoFix: Object.freeze({
      certifiedExactGapCount: 0,
      reviewOnlyNearGapCount: 0,
      exactGapIssueIds: Object.freeze([]),
      nearGapIssueIds: Object.freeze([]),
    }),
  });
}

/** Never lets a status-projection failure hide the rest of the guided workflow. */
// Run failure codes that mean "the inputs are not READY" (thrown by the seal,
// the Run authorization and the Run itself).
const RUN_INPUT_NOT_READY_CODES = new Set([
  'COMMON_INPUT_PRODUCT_SCREENING_SNAPSHOT_NOT_READY',
  'NON_FEA_EMPIRICAL_RUN_AUTHORIZATION_NOT_READY',
  'CURRENT_COMMON_INPUT_EMPIRICAL_RUN_COMMON_INPUT_NOT_READY',
]);

/** Plain sentence for a Run stopped by its inputs, or null for other failures. */
export function runInputFailureSentence(code, message = '') {
  if (RUN_INPUT_NOT_READY_CODES.has(code)) {
    const count = safeValidationBlockerCount();
    const issues = count > 0 ? ` (${count} issue${count === 1 ? '' : 's'})` : '';
    return `Run stopped: Input Check is not READY${issues}. Input Check is open below; fix what it lists, then press Run again.`;
  }
  if (code === 'COMMON_INPUT_EVALUATION_FAILED') {
    return `Run stopped: the inputs could not be checked (${message || 'no detail'}). Input Check is open below.`;
  }
  return null;
}

function safeValidationBlockerCount() {
  try {
    // Input problems only; a seal that must be made again is the Run's job.
    return inputCheckIssueRows(createCurrentNonFeaWorkspaceStatusProjection()?.blockers).length;
  } catch {
    return 0;
  }
}

/**
 * Project-data blocker codes from the live status projection (uses real
 * authority hashes — catches STALE_SOURCE_HASH that validateProjectDataProfile
 * with null hashes misses). Returns [] on any error so badge degrades gracefully.
 */
const PD_BLOCKER_CODES = new Set([
  'MISSING_VALUE', 'STALE_SOURCE_HASH', 'GRAVITY_BASIS_REQUIRED',
  'ACTIVE_LOAD_CASES_REQUIRED', 'CONFIGURED_DEFAULT_LEDGER_STALE',
  'NOT_APPROVED', 'MISSING_EVIDENCE',
]);
function safeProjectDataProblemTexts() {
  try {
    return projectDataProblemTexts(currentProjectDataAuditErrors().filter((row) => PD_BLOCKER_CODES.has(row.code)));
  } catch {
    return [];
  }
}
function safeProjectionPdBlockerCodes() {
  try {
    const projection = createCurrentNonFeaWorkspaceStatusProjection();
    return [...new Set(
      (projection?.blockers ?? [])
        .map((b) => b.code)
        .filter((c) => PD_BLOCKER_CODES.has(c)),
    )];
  } catch {
    return [];
  }
}

/** Raw (non-deduplicated) count of PD blocker entries from the live projection.
 *  Used as projectDataActionCount so the legacy renderer shows the correct number. */
function safePdBlockerCount() {
  try {
    const projection = createCurrentNonFeaWorkspaceStatusProjection();
    return (projection?.blockers ?? []).filter((b) => PD_BLOCKER_CODES.has(b.code)).length;
  } catch {
    return 0;
  }
}

/**
 * Count distinct unresolved entity IDs for MASS_COVERAGE from the live projection.
 * Each missing token is "entityId:FIELD" — distinct entityIds gives the entity count.
 * Returns null when coverage is clear or the projection is unavailable.
 */
/** Accepted values bound to a model other than the one loaded now (0 when none). */
function acceptedValuesToRecheck() {
  const snapshot = nonFeaEnrichmentStore.getSnapshot();
  const current = WorkspaceState.getSnapshot()?.dataset?.sharedModel?.semanticHash || '';
  const bound = snapshot.boundSourceSemanticHash || '';
  if (!snapshot.acceptedRecords.length || !bound || !current) return 0;
  return snapshot.stale || bound !== current ? snapshot.acceptedRecords.length : 0;
}

function safeEnrichmentUnresolvedCount() {
  try {
    const projection = createCurrentNonFeaWorkspaceStatusProjection();
    const entityIds = new Set();
    // The same rows the Input Check page reads (status.commonInput.methodRows).
    for (const method of (projection?.commonInput?.methodRows ?? [])) {
      for (const req of (method.coverageRequirements ?? [])) {
        if (req.code !== 'MASS_COVERAGE_INCOMPLETE') continue;
        for (const token of (req.missing ?? [])) {
          const entityId = typeof token === 'string' ? token.split(':')[0] : token?.entityId;
          if (entityId) entityIds.add(entityId);
        }
      }
    }
    return entityIds.size > 0 ? entityIds.size : null;
  } catch {
    return null;
  }
}

function requiredMastersAudit(masters) {
  const missingCount = [masters?.lineList, masters?.pipingClass, masters?.weight].filter((master) => !(
    Array.isArray(master?.normalizedRows)
    && master.normalizedRows.length > 0
    && typeof master.sourceHash === 'string'
    && master.sourceHash.length > 0
  )).length;
  return { ready: missingCount === 0, missingCount };
}

/** Preserves the prior public W10.9 readiness contract. */
export function createLoadCalcActionAvailability(context, reviewModel) {
  const contracts = context?.contracts || {};
  const hasModelLoads = Boolean(reviewModel);
  const canRebuildModelLoads = Boolean(contracts.topologyGraph);
  const hasPathInputs = Boolean(hasModelLoads && contracts.sharedModel && contracts.topologyGraph && contracts.supportAttachmentModel && contracts.restraintCapabilityModel);
  const hasPathModel = Boolean(hasModelLoads && contracts.verticalLoadPathModel);
  return Object.freeze({
    rebuildModelLoads: canRebuildModelLoads,
    exportModelLoads: hasModelLoads,
    rebuildPaths: hasPathInputs,
    runScreening: hasPathModel,
    exportScreening: Boolean(reviewModel?.summary.screeningIncluded),
  });
}

/**
 * Reports an authority change against what actually exists.
 *
 * Announcing that the seal, authorization and previous calculations need a
 * refresh reads as breakage when none of them were ever established, which is
 * the normal state while a dataset is still being prepared. Only work that
 * exists is named as invalidated.
 */
function authorityChangeMessage(subject) {
  const invalidated = [];
  try {
    if (nonFeaCommonInputStore.getSnapshot().commonInput) invalidated.push('the common seal');
    const authState = engineeringModelStore.getEmpiricalAuthorizationState();
    if (authState?.authorization || authState?.authorized) invalidated.push('authorization');
    if (engineeringModelStore.getDistribution()) invalidated.push('previous calculations');
  } catch {
    return `${subject} changed.`;
  }
  return invalidated.length === 0
    ? `${subject} changed. Nothing is sealed or calculated yet, so there is nothing to refresh.`
    : `${subject} changed; ${invalidated.join(', ')} require refresh.`;
}

function availabilityMessage(state) {
  const reason = state?.reasonCode || state?.state || 'EMPIRICAL_PACKAGE_REQUIRED';
  const messages = {
    NO_ACTIVE_DATASET: 'Load calculation requires an active normalized dataset.',
    EMPIRICAL_PACKAGE_REQUIRED: 'Load calculation requires an explicitly authorized empirical package.',
    AUTHORIZATION_BINDINGS_CHANGED: 'The authorized empirical package is stale; authorize a package for the current dataset and evidence.',
    PROJECT_DATA_CHANGED: 'Project Data changed; a new common seal and authorized empirical package are required.',
    MASTER_DATA_CHANGED: 'Master data changed; a new common seal and authorized empirical package are required.',
    DATASET_EDITED: 'The dataset changed; a new common seal and authorized empirical package are required.',
    DATASET_REBUILT: 'The dataset model was rebuilt; a new common seal and authorized empirical package are required.',
    DATASET_REPLACED: 'The active dataset changed; a new common seal and authorized empirical package are required.',
    COMMON_INPUT_REQUIRED: 'A current common enriched piping input seal is required.',
    COMMON_INPUT_STALE: 'The common enriched piping input seal is stale.',
    COMMON_INPUT_METHOD_NOT_READY: 'The common input is not sealed for the requested empirical method.',
  };
  return messages[reason] || `Load calculation is disabled: ${reason}.`;
}

function empiricalScenarioMessage(snapshot) {
  const messages = {
    NOT_CONFIGURED: 'Configure an empirical scenario before authorization.',
    DRAFT_BLOCKED: 'Empirical scenario is blocked; review the Overview and Evidence panes.',
    DRAFT_READY: 'Empirical scenario is ready for common-seal-bound authorization.',
    AUTHORIZED_CURRENT: 'Empirical scenario is authorized against the current common seal.',
    AUTHORIZED_STALE: 'Empirical scenario authorization is stale.',
    EXECUTED_CURRENT: 'Empirical method execution is current and common-seal-bound.',
    EXECUTED_STALE: 'Empirical method results are stale and are not current overlays.',
  };
  return messages[snapshot?.state] || '';
}

function resetTopologyEditCleanShell(documentRef) {
  const host = documentRef?.querySelector('[data-role="topology-edit-render-host"]');
  if (!host) return;
  const mountedWorkspace = host.querySelector('[data-role="topology-edit-workspace"]');
  if (mountedWorkspace?.isConnected) return;
  delete host.dataset.topologyEditCleanShell;
  host.classList.remove('topology-edit-clean-shell');
}

function downloadJson(documentRef, fileName, value) {
  const windowRef = documentRef?.defaultView;
  if (!windowRef?.Blob || !windowRef?.URL?.createObjectURL) {
    throw new Error('Browser download services are unavailable.');
  }
  const url = windowRef.URL.createObjectURL(new windowRef.Blob(
    [JSON.stringify(value, null, 2)],
    { type: 'application/json;charset=utf-8' },
  ));
  const anchor = documentRef.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  windowRef.URL.revokeObjectURL(url);
}

/**
 * Compact checker status badge rendered inside the Verify pane.
 * Shows BLOCKED / READY state + first blocker cause + a link to the full
 * Input Check view (Step 6) where all root-cause detail lives.
 *
 * Presentation only: no authority, seal, store, or engineering logic is touched.
 */
function checkerStatusBadge(commonState) {
  const report = commonState?.report;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const ready = !report || report.packageState === 'READY';
  if (ready) return '';

  // Collect unique cause codes from method rows (de-duped across methods)
  const causeCodes = [...new Set(
    (report.methodRows || []).flatMap((row) => (row.blockers || []).map((b) => b.code)).filter(Boolean),
  )].slice(0, 3);

  const blockerCount = (report.methodRows || []).reduce((sum, row) => sum + (row.blockers || []).length, 0);

  return `<div class="verify-card verify-card--warn" style="margin-top:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
    <div>
      <strong style="color:#fca5a5">❌ BLOCKED — ${blockerCount} checker issue${blockerCount === 1 ? '' : 's'}</strong>
      ${causeCodes.length ? `<div style="margin-top:4px;font-size:11px;color:#94a3b8">${causeCodes.map(esc).join(' · ')}</div>` : ''}
    </div>
    <button type="button" class="verify-gate__action verify-gate__action--secondary" data-load-calc-tab="verify" style="white-space:nowrap">
      Open Input Check →
    </button>
  </div>`;
}

function buildReviewModel(context) {
  const contracts = context?.contracts || {};
  if (!context || !contracts.sharedModel || !contracts.loadCaseSet || !contracts.loadPrimitiveSet || !contracts.modelLoadReadinessAudit) return null;
  try { return createLoadCalculationReviewModel(context); } catch { return null; }
}

// Support load schedule card on Results: three exports, or why they are blocked.
function scheduleCardMarkup(schedule) {
  const blocked = schedule.exportBlocked.blocked;
  const disabled = blocked ? ' disabled' : '';
  return `<section class="engineering-card load-calc-schedule" data-schedule-card data-schedule-blocked="${blocked}">
    <div class="engineering-card__header"><div><p class="eyebrow">Deliverable</p><h3>Support load schedule</h3></div>
      <span class="status-badge">${escapeText(schedule.header.runStateText)}</span></div>
    <p>One row per support (${schedule.rows.length}), loads in kN, with the skipped continuity points and the SAMPLE ASSUMPTIONS. SCREENING and ESTIMATE values have their own labelled columns.</p>
    ${blocked ? `<ul class="load-calc-schedule__blocked" data-schedule-blocked-reasons>${schedule.exportBlocked.reasons.map((reason) => `<li>${escapeText(reason)}</li>`).join('')}</ul>` : ''}
    <p><button type="button" class="button button--primary" data-schedule-export="csv"${disabled}>Download CSV</button>
      <button type="button" class="button" data-schedule-export="xlsx"${disabled}>Download XLSX</button>
      <button type="button" class="button" data-schedule-export="print"${disabled}>Printable page</button>
      <span data-schedule-note role="status"></span></p>
  </section>`;
}

function downloadBlob(doc, fileName, blob) {
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  doc.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
