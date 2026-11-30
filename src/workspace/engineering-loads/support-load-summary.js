// Loads for one support site, in plain words, from the routine Run result
// (vertical per load case) and the horizontal results built from it (friction,
// line stop, guide). Pure: the 3D Edit panel, the 3D load labels, the workspace
// right panel and the Results tables read the same numbers through it.
//
// Labels follow the owner rule: weight and friction are ACCURATE, guide and
// line stop thermal values are SCREENING bounds only.
import { findSupportSiteByEntityId } from '../support-sites/support-site-model.js';

export const SUPPORT_LOAD_SUMMARY_SCHEMA = 'support-load-summary/v1';
export const DEFAULT_LABEL_LOAD_CASE = 'OPE';

const STATUS_WORDS = Object.freeze({
  CALCULATED: 'OK',
  CALCULATED_WITH_EXCEPTIONS: 'OK, with notes',
  BLOCKED: 'Not calculated',
  FAILED: 'Failed',
  NOT_CALCULATED: 'Not run yet',
  NO_RUN: 'Not run yet',
  NO_VERTICAL_RESULT: 'No vertical load',
  NO_LEG: 'No straight leg found',
  LINE_END_UNKNOWN: 'Line end condition unknown',
  BLOCKED_THERMAL_DATA: 'No temperature or material',
  BLOCKED_NO_PIPE_SECTION: 'No pipe size',
  GROWTH_BLOCKED_BY_NEXT_STOP: 'Growth blocked by next stop',
});

export function isPublishableCaseStatus(value) {
  return value === 'CALCULATED' || value === 'CALCULATED_WITH_EXCEPTIONS';
}

/** Plain words for a status code; unknown codes become "Lower case words". */
export function plainStatus(code) {
  const key = String(code ?? '').trim();
  if (!key) return '—';
  if (STATUS_WORDS[key]) return STATUS_WORDS[key];
  const words = key.toLowerCase().replace(/_/gu, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** PS- tag first, then the first tag, then the site id. */
export function supportDisplayTag(tags, fallback = '') {
  const list = Array.isArray(tags) ? tags : [];
  return list.find((tag) => String(tag).startsWith('PS-')) || list[0] || fallback;
}

/** "12.4 kN" from newtons; "—" when not a number. */
export function formatKn(newtons, digits = 1) {
  return Number.isFinite(newtons) ? `${(newtons / 1000).toFixed(digits)} kN` : '—';
}

/** The support site a 3D or workspace entity belongs to, or null. */
export function supportSiteForEntity(supportSiteModel, entityId) {
  if (!entityId) return null;
  return findSupportSiteByEntityId(supportSiteModel, entityId);
}

/** NOT_RUN, CURRENT or STALE for the whole Run result. */
export function runResultState(distribution) {
  if (!distribution?.loadCases?.length) return 'NOT_RUN';
  return distribution.freshness?.status === 'CURRENT' ? 'CURRENT' : 'STALE';
}

/**
 * All loads for one support site.
 * @param {object} input
 * @param {object|null} input.distribution routine Run result (engineeringSupportLoadStore)
 * @param {object|null} input.horizontal buildHorizontalLoadResults output (may be null)
 * @param {object|null} input.supportSiteModel support-site model
 * @param {string} input.siteId support site id
 */
export function supportLoadSummary({ distribution = null, horizontal = null, supportSiteModel = null, siteId } = {}) {
  const site = (supportSiteModel?.sites || []).find((row) => row.siteId === siteId) || null;
  const state = runResultState(distribution);
  const base = {
    schema: SUPPORT_LOAD_SUMMARY_SCHEMA,
    siteId: siteId ?? null,
    tag: supportDisplayTag(site?.tags, siteId ?? ''),
    tags: site?.tags ? [...site.tags] : [],
    primaryEntityId: site?.primaryEntityId ?? null,
    state,
    current: state === 'CURRENT',
  };
  if (!site) return Object.freeze({ ...base, state: 'NO_SITE', current: false, cases: [], friction: null, lineStop: null, guide: null });
  const cases = (distribution?.loadCases || []).map((loadCase) => {
    const row = loadCase.supportResults?.find((result) => result.supportSiteId === siteId) || null;
    const status = row?.status || loadCase.status;
    const publishable = isPublishableCaseStatus(loadCase.status) && isPublishableCaseStatus(status);
    return Object.freeze({
      loadCaseId: loadCase.loadCaseId,
      status,
      statusText: plainStatus(status),
      verticalN: publishable && Number.isFinite(row?.verticalForceN) ? row.verticalForceN : null,
      label: 'ACCURATE',
    });
  });
  return Object.freeze({
    ...base,
    cases: Object.freeze(cases),
    friction: frictionPart(horizontal, siteId),
    lineStop: lineStopPart(horizontal, siteId),
    guide: guidePart(horizontal, siteId),
  });
}

/**
 * One kN label per support site for one load case, for the 3D canvas.
 * Sites with no publishable value are left out.
 */
export function supportLoadLabels({ distribution = null, supportSiteModel = null, loadCaseId = DEFAULT_LABEL_LOAD_CASE } = {}) {
  const loadCase = (distribution?.loadCases || []).find((row) => row.loadCaseId === loadCaseId);
  if (!loadCase || !isPublishableCaseStatus(loadCase.status)) return [];
  const current = runResultState(distribution) === 'CURRENT';
  const sites = new Map((supportSiteModel?.sites || []).map((site) => [site.siteId, site]));
  return loadCase.supportResults
    .filter((row) => isPublishableCaseStatus(row.status) && Number.isFinite(row.verticalForceN) && sites.has(row.supportSiteId))
    .map((row) => {
      const site = sites.get(row.supportSiteId);
      return Object.freeze({
        siteId: row.supportSiteId,
        tag: supportDisplayTag(site.tags, row.supportSiteId),
        memberEntityIds: Object.freeze([...(site.memberEntityIds || [])]),
        positionMm: site.positionMm ? Object.freeze({ ...site.positionMm }) : null,
        loadCaseId,
        verticalN: row.verticalForceN,
        text: formatKn(row.verticalForceN),
        current,
      });
    });
}

function frictionPart(horizontal, siteId) {
  if (horizontal?.status !== 'CALCULATED') return null;
  const row = horizontal.rows?.find((entry) => entry.siteId === siteId);
  if (!row || row.designFrictionN === null || row.designFrictionN === undefined) return null;
  const acts = row.directions?.length
    ? row.directions.map((direction) => (direction === 'AXIAL' ? 'along pipe' : 'across pipe')).join(' or ')
    : 'none (held)';
  const movement = horizontal.movementFriction?.rows?.find((entry) => entry.siteId === siteId) || null;
  return Object.freeze({
    loadCaseId: horizontal.loadCaseId,
    code: row.code,
    designN: row.designFrictionN,
    mu: row.mu,
    acts,
    label: 'ACCURATE',
    // Along the pipe, from where the run is fixed (movement in mm: ESTIMATE).
    movement: movement && movement.status === 'CALCULATED' ? Object.freeze({
      basis: movement.basis,
      movementBasedN: movement.movementBasedFrictionN,
      movementMm: Number.isFinite(movement.movementMm) ? movement.movementMm : null,
      movementLabel: 'ESTIMATE',
    }) : null,
  });
}

function lineStopPart(horizontal, siteId) {
  const row = horizontal?.lineStops?.rows?.find((entry) => entry.siteId === siteId);
  if (!row) return null;
  const thermal = horizontal.lineStopThermal?.rows?.find((entry) => entry.siteId === siteId) || null;
  return Object.freeze({
    code: row.code,
    status: row.status,
    statusText: plainStatus(row.status),
    designAxialN: Number.isFinite(row.designAxialN) ? row.designAxialN : null,
    netAxialN: Number.isFinite(row.netAxialN) ? row.netAxialN : null,
    label: 'ACCURATE',
    thermal: thermal ? Object.freeze({
      status: thermal.status,
      statusText: plainStatus(thermal.status),
      lowerN: Number.isFinite(thermal.lowerN) ? thermal.lowerN : null,
      upperN: Number.isFinite(thermal.upperN) ? thermal.upperN : null,
      findingCount: thermal.findings?.length || 0,
      label: 'SCREENING',
    }) : null,
  });
}

function guidePart(horizontal, siteId) {
  const row = horizontal?.guides?.rows?.find((entry) => entry.siteId === siteId);
  if (!row) return null;
  return Object.freeze({
    code: row.code,
    status: row.status,
    statusText: plainStatus(row.status),
    lowerN: Number.isFinite(row.lowerN) ? row.lowerN : null,
    upperN: Number.isFinite(row.upperN) ? row.upperN : null,
    flagText: guideFlagText(row.flag),
    tooCloseToElbow: Boolean(row.flag && row.flag.code !== 'WITHIN_CAPACITY'),
    label: 'SCREENING',
  });
}

function guideFlagText(flag) {
  if (!flag) return 'capacity not set';
  if (flag.code === 'WITHIN_CAPACITY') return `within ${flag.capacityN} N`;
  return `too close to elbow (capacity ${flag.capacityN} N; move to ≥ ${flag.minimumDistanceMm} mm from the elbow corner)`;
}
