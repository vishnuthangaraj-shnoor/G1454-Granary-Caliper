/**
 * G1454 Granary Caliper — Versioned localStorage persistence with clamping,
 * migration hooks, in-memory fallback, and settings-preserving progress reset.
 * Pure, DOM-free ES6+ module (accepts custom storage backend for testing).
 */

import { LOG_LEVELS, SCORING } from "./constants.js";
import { clamp, isFiniteNumber } from "./math.js";

export const STORAGE_KEY = "granary_caliper_g1454_v1";
export const SCHEMA_VERSION = 1;

const VALID_GRADES = Object.freeze(["S", "A", "B", "C", "D"]);
const GRADE_RANK = Object.freeze({ S: 5, A: 4, B: 3, C: 2, D: 1 });
const VALID_LOG_LEVELS = new Set(Object.values(LOG_LEVELS));
const MAX_STAT_INT = 1_000_000_000;
const MAX_TIME_S = 86_400; // 24h per run sanity cap

function clampInt(value, min, max, fallback = min) {
  if (!isFiniteNumber(value)) return fallback;
  return clamp(Math.floor(value), min, max);
}

function clampFloat(value, min, max, fallback = min) {
  if (!isFiniteNumber(value)) return fallback;
  return clamp(value, min, max);
}

function normalizeGrade(value) {
  if (typeof value !== "string") return null;
  const upper = value.toUpperCase();
  return VALID_GRADES.includes(upper) ? upper : null;
}

export function isBetterGrade(candidate, current) {
  const c = normalizeGrade(candidate);
  if (!c) return false;
  const cur = normalizeGrade(current);
  if (!cur) return true;
  return GRADE_RANK[c] > GRADE_RANK[cur];
}

export function createDefaultLevelRecord() {
  return {
    bestScore: 0,
    bestGrade: null,
    bestAccuracy: 0,
    bestTimeS: null,
    completions: 0,
    attempts: 0,
  };
}

export function createDefaultStats() {
  return {
    totalSorted: 0,
    totalPerfect: 0,
    totalGood: 0,
    totalLoose: 0,
    totalPinched: 0,
    totalRejectSaved: 0,
    totalContaminated: 0,
    totalPlayTimeS: 0,
    totalAttempts: 0,
    totalCompletions: 0,
  };
}

export function createDefaultSettings() {
  return {
    masterVolume: 0.8,
    sfxVolume: 0.9,
    ambienceVolume: 0.35,
    uiVolume: 0.7,
    muted: false,
    reducedMotion: false,
    highContrast: false,
    showHints: true,
    logLevel: LOG_LEVELS.INFO,
  };
}

export function createDefaultSave() {
  const levels = {};
  for (let i = 1; i <= SCORING.MAX_LEVELS; i++) {
    levels[String(i)] = createDefaultLevelRecord();
  }
  return {
    version: SCHEMA_VERSION,
    updatedAt: null,
    unlockedLevel: 1,
    levels,
    stats: createDefaultStats(),
    settings: createDefaultSettings(),
  };
}

function sanitizeLevelRecord(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    bestScore: clampInt(src.bestScore, 0, MAX_STAT_INT, 0),
    bestGrade: normalizeGrade(src.bestGrade),
    bestAccuracy: Number(clampFloat(src.bestAccuracy, 0, 1, 0).toFixed(4)),
    bestTimeS: isFiniteNumber(src.bestTimeS) && src.bestTimeS >= 0
      ? Number(clampFloat(src.bestTimeS, 0, MAX_TIME_S, 0).toFixed(3))
      : null,
    completions: clampInt(src.completions, 0, MAX_STAT_INT, 0),
    attempts: clampInt(src.attempts, 0, MAX_STAT_INT, 0),
  };
}

function sanitizeStats(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    totalSorted: clampInt(src.totalSorted, 0, MAX_STAT_INT, 0),
    totalPerfect: clampInt(src.totalPerfect, 0, MAX_STAT_INT, 0),
    totalGood: clampInt(src.totalGood, 0, MAX_STAT_INT, 0),
    totalLoose: clampInt(src.totalLoose, 0, MAX_STAT_INT, 0),
    totalPinched: clampInt(src.totalPinched, 0, MAX_STAT_INT, 0),
    totalRejectSaved: clampInt(src.totalRejectSaved, 0, MAX_STAT_INT, 0),
    totalContaminated: clampInt(src.totalContaminated, 0, MAX_STAT_INT, 0),
    totalPlayTimeS: Number(clampFloat(src.totalPlayTimeS, 0, MAX_STAT_INT, 0).toFixed(2)),
    totalAttempts: clampInt(src.totalAttempts, 0, MAX_STAT_INT, 0),
    totalCompletions: clampInt(src.totalCompletions, 0, MAX_STAT_INT, 0),
  };
}

export function sanitizeSettings(raw) {
  const defaults = createDefaultSettings();
  const src = raw && typeof raw === "object" ? raw : {};
  const logLevel = typeof src.logLevel === "string" && VALID_LOG_LEVELS.has(src.logLevel.toUpperCase())
    ? src.logLevel.toUpperCase()
    : defaults.logLevel;

  return {
    masterVolume: Number(clampFloat(src.masterVolume, 0, 1, defaults.masterVolume).toFixed(3)),
    sfxVolume: Number(clampFloat(src.sfxVolume, 0, 1, defaults.sfxVolume).toFixed(3)),
    ambienceVolume: Number(clampFloat(src.ambienceVolume, 0, 1, defaults.ambienceVolume).toFixed(3)),
    uiVolume: Number(clampFloat(src.uiVolume, 0, 1, defaults.uiVolume).toFixed(3)),
    muted: typeof src.muted === "boolean" ? src.muted : defaults.muted,
    reducedMotion: typeof src.reducedMotion === "boolean" ? src.reducedMotion : defaults.reducedMotion,
    highContrast: typeof src.highContrast === "boolean" ? src.highContrast : defaults.highContrast,
    showHints: typeof src.showHints === "boolean" ? src.showHints : defaults.showHints,
    logLevel,
  };
}

export function sanitizeSave(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createDefaultSave();
  }

  const levels = {};
  const rawLevels = raw.levels && typeof raw.levels === "object" ? raw.levels : {};
  for (let i = 1; i <= SCORING.MAX_LEVELS; i++) {
    const key = String(i);
    levels[key] = sanitizeLevelRecord(rawLevels[key]);
  }

  return {
    version: SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
    unlockedLevel: clampInt(raw.unlockedLevel, 1, SCORING.MAX_LEVELS, 1),
    levels,
    stats: sanitizeStats(raw.stats),
    settings: sanitizeSettings(raw.settings),
  };
}

/**
 * Steps a raw save object forward through registered version migrations.
 *
 * @param {object} raw
 * @param {Map<number, (data: object) => object>} migrations
 * @param {number} [targetVersion=SCHEMA_VERSION]
 */
export function runMigrations(raw, migrations, targetVersion = SCHEMA_VERSION) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { data: createDefaultSave(), migrated: false, fromVersion: 0 };
  }

  const fromVersion = clampInt(raw.version, 0, targetVersion, 0);
  if (fromVersion >= targetVersion || !migrations || migrations.size === 0) {
    return { data: raw, migrated: false, fromVersion };
  }

  let data = { ...raw };
  let version = fromVersion;
  let migrated = false;
  let guard = 0;

  while (version < targetVersion && guard < 32) {
    guard++;
    const fn = migrations.get(version);
    if (typeof fn === "function") {
      data = fn(data) ?? data;
      migrated = true;
    }
    version++;
    data.version = version;
  }

  return { data, migrated, fromVersion };
}

export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function probeStorage(candidate) {
  if (!candidate || typeof candidate.getItem !== "function" || typeof candidate.setItem !== "function" || typeof candidate.removeItem !== "function") {
    return false;
  }
  try {
    const probeKey = "__g1454_storage_probe__";
    candidate.setItem(probeKey, "1");
    const ok = candidate.getItem(probeKey) === "1";
    candidate.removeItem(probeKey);
    return ok;
  } catch {
    return false;
  }
}

function getDefaultBrowserStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function cloneSave(save) {
  const levels = {};
  for (const [k, v] of Object.entries(save.levels)) {
    levels[k] = { ...v };
  }
  return {
    version: save.version,
    updatedAt: save.updatedAt,
    unlockedLevel: save.unlockedLevel,
    levels,
    stats: { ...save.stats },
    settings: { ...save.settings },
  };
}

/**
 * Creates a persistent save store with strict clamping, migration hooks,
 * and automatic in-memory fallback.
 *
 * @param {{
 *   key?: string,
 *   storage?: Storage | ReturnType<typeof createMemoryStorage> | null,
 *   migrations?: Record<number, (data: object) => object> | Map<number, (data: object) => object>,
 *   onError?: (op: string, error: unknown) => void,
 * }} [options]
 */
export function createSaveStore(options = {}) {
  const key = options.key ?? STORAGE_KEY;
  const onError = typeof options.onError === "function" ? options.onError : null;
  const migrations = options.migrations instanceof Map
    ? new Map(options.migrations)
    : new Map(Object.entries(options.migrations ?? {}).map(([k, v]) => [Number(k), v]));

  const candidate = options.storage !== undefined ? options.storage : getDefaultBrowserStorage();
  const memoryFallback = createMemoryStorage();
  let usingFallback = !probeStorage(candidate);
  let backend = usingFallback ? memoryFallback : candidate;
  let current = createDefaultSave();

  function handleError(op, error) {
    if (onError) onError(op, error);
  }

  function registerMigration(fromVersion, migrateFn) {
    if (typeof migrateFn === "function" && Number.isInteger(fromVersion) && fromVersion >= 0) {
      migrations.set(fromVersion, migrateFn);
    }
  }

  function writeRaw(data) {
    const payload = JSON.stringify(data);
    try {
      backend.setItem(key, payload);
      return true;
    } catch (error) {
      handleError("write", error);
      if (!usingFallback) {
        usingFallback = true;
        backend = memoryFallback;
        backend.setItem(key, payload);
      }
      return false;
    }
  }

  function load() {
    try {
      const rawText = backend.getItem(key);
      if (!rawText) {
        current = createDefaultSave();
        return cloneSave(current);
      }
      const parsed = JSON.parse(rawText);
      const { data, migrated } = runMigrations(parsed, migrations, SCHEMA_VERSION);
      current = sanitizeSave(data);
      if (migrated) {
        current.updatedAt = new Date().toISOString();
        writeRaw(current);
      }
      return cloneSave(current);
    } catch (error) {
      handleError("load", error);
      current = createDefaultSave();
      return cloneSave(current);
    }
  }

  function save(nextSave = current) {
    current = sanitizeSave(nextSave);
    current.updatedAt = new Date().toISOString();
    writeRaw(current);
    return cloneSave(current);
  }

  function get() {
    return cloneSave(current);
  }

  function updateSettings(patch) {
    const merged = { ...current.settings, ...(patch ?? {}) };
    current = {
      ...current,
      settings: sanitizeSettings(merged),
    };
    return save(current);
  }

  function recordLevelResult(levelId, result = {}) {
    const id = clampInt(levelId, 1, SCORING.MAX_LEVELS, 1);
    const idKey = String(id);
    const record = { ...current.levels[idKey] };
    const stats = { ...current.stats };

    record.attempts = clampInt(record.attempts + 1, 0, MAX_STAT_INT, 0);
    stats.totalAttempts = clampInt(stats.totalAttempts + 1, 0, MAX_STAT_INT, 0);

    const score = clampInt(result.score, 0, MAX_STAT_INT, 0);
    const accuracy = clampFloat(result.accuracy, 0, 1, 0);
    const timeS = isFiniteNumber(result.timeS) && result.timeS >= 0
      ? Number(clampFloat(result.timeS, 0, MAX_TIME_S, 0).toFixed(3))
      : null;

    if (score > record.bestScore) record.bestScore = score;
    if (accuracy > record.bestAccuracy) record.bestAccuracy = Number(accuracy.toFixed(4));
    if (result.completed) {
      record.completions = clampInt(record.completions + 1, 0, MAX_STAT_INT, 0);
      stats.totalCompletions = clampInt(stats.totalCompletions + 1, 0, MAX_STAT_INT, 0);
      if (isBetterGrade(result.grade, record.bestGrade)) {
        record.bestGrade = normalizeGrade(result.grade);
      }
      if (timeS !== null && (record.bestTimeS === null || timeS < record.bestTimeS)) {
        record.bestTimeS = timeS;
      }
      if (id < SCORING.MAX_LEVELS && current.unlockedLevel < id + 1) {
        current.unlockedLevel = id + 1;
      }
    }

    if (result.statsDelta && typeof result.statsDelta === "object") {
      for (const statKey of Object.keys(stats)) {
        const delta = result.statsDelta[statKey];
        if (isFiniteNumber(delta) && delta > 0) {
          stats[statKey] = statKey === "totalPlayTimeS"
            ? Number(clampFloat(stats[statKey] + delta, 0, MAX_STAT_INT, 0).toFixed(2))
            : clampInt(stats[statKey] + delta, 0, MAX_STAT_INT, 0);
        }
      }
    }

    current.levels[idKey] = sanitizeLevelRecord(record);
    current.stats = sanitizeStats(stats);
    return save(current);
  }

  /**
   * Resets campaign progress, bests, and stats while preserving user settings.
   */
  function resetProgress() {
    const fresh = createDefaultSave();
    fresh.settings = sanitizeSettings(current.settings);
    return save(fresh);
  }

  function resetAll() {
    return save(createDefaultSave());
  }

  function exportJson() {
    return JSON.stringify(current, null, 2);
  }

  function importJson(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const { data } = runMigrations(parsed, migrations, SCHEMA_VERSION);
      return { ok: true, data: save(data) };
    } catch (error) {
      handleError("import", error);
      return { ok: false, error: error?.message ?? "Invalid save JSON." };
    }
  }

  load();

  return {
    key,
    load,
    save,
    get,
    updateSettings,
    recordLevelResult,
    resetProgress,
    resetAll,
    registerMigration,
    exportJson,
    importJson,
    isUsingMemoryFallback: () => usingFallback,
  };
}

export const saveStore = createSaveStore();
