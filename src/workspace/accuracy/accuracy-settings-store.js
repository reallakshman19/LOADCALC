// Accuracy check settings and the owner's mapping decisions (next-3-phases
// plan, phase 2). Kept here, not in Project Data: Project Data is sealed into
// the Run, so any change there marks the Run out of date, and nothing here
// changes a load. Saved in this browser (localStorage) so a re-uploaded
// reference keeps its mapping. Each change is logged with its date.
//   tolerancePct      the owner's target per support (10 %)
//   smallLoadFloorN   below it the check is in N; 500 N is a placeholder from
//                     the plan until the owner sets it (floorApproved)
//   supportMapping    { reference point: siteId | 'IGNORE' }
//   caseMapping       { EMPTY | OPE | HYD: reference case | 'NONE' }

export const ACCURACY_SETTINGS_KEY = 'loadcalc.accuracy-settings.v1';
const LOG_LIMIT = 200;

export function defaultAccuracySettings() {
  return {
    tolerancePct: 10,
    toleranceSource: 'Owner target: each support within about 10 % of a stiffness-based reference',
    smallLoadFloorN: 500,
    floorApproved: false,
    floorSource: 'Placeholder from the plan (500 N); the owner sets it',
    supportMapping: {},
    caseMapping: {},
    log: [],
  };
}

export class AccuracySettingsStore {
  #storage;
  #settings = null;
  #listeners = new Set();

  constructor(storage = globalThis.localStorage ?? null) {
    this.#storage = storage;
  }

  get() {
    if (!this.#settings) this.#settings = this.#load();
    return this.#settings;
  }

  /** Records an owner decision. patch: partial settings; changes: words for the log. */
  update(patch, what, changes = []) {
    const current = this.get();
    const entry = { date: new Date().toISOString().slice(0, 10), what, changes };
    this.#settings = { ...current, ...patch, log: [...current.log, entry].slice(-LOG_LIMIT) };
    try {
      this.#storage?.setItem(ACCURACY_SETTINGS_KEY, JSON.stringify(this.#settings));
    } catch {
      // Storage full or blocked: the choice still holds for this tab.
    }
    this.#listeners.forEach((listener) => listener(this.#settings));
    return this.#settings;
  }

  /** Replaces every setting with saved ones (project file Open), checked as on load. */
  replace(saved) {
    this.#settings = normalizeAccuracySettings(saved);
    try {
      this.#storage?.setItem(ACCURACY_SETTINGS_KEY, JSON.stringify(this.#settings));
    } catch {
      // Storage full or blocked: the settings still hold for this tab.
    }
    this.#listeners.forEach((listener) => listener(this.#settings));
    return this.#settings;
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #load() {
    try {
      return normalizeAccuracySettings(JSON.parse(this.#storage?.getItem(ACCURACY_SETTINGS_KEY) || 'null'));
    } catch {
      return defaultAccuracySettings();
    }
  }
}

/** Saved settings with every field checked; anything unreadable takes the default. */
export function normalizeAccuracySettings(saved) {
  const base = defaultAccuracySettings();
  if (!saved || typeof saved !== 'object') return base;
  const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
  return {
    ...base,
    tolerancePct: saved.tolerancePct > 0 ? saved.tolerancePct : base.tolerancePct,
    smallLoadFloorN: saved.smallLoadFloorN >= 0 ? saved.smallLoadFloorN : base.smallLoadFloorN,
    floorApproved: saved.floorApproved === true,
    floorSource: typeof saved.floorSource === 'string' ? saved.floorSource : base.floorSource,
    supportMapping: object(saved.supportMapping),
    caseMapping: object(saved.caseMapping),
    log: Array.isArray(saved.log) ? saved.log.slice(-LOG_LIMIT) : [],
  };
}

export const accuracySettingsStore = new AccuracySettingsStore();
