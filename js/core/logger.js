/**
 * G1454 Granary Caliper — Structured ring-buffer logger.
 * Capacity: 5000 entries, severity/category tags, per-key throttling,
 * and circular-safe metadata cloning. Pure, DOM-free ES6+ module.
 */

import { LOG_LEVELS } from "./constants.js";

export const DEFAULT_LOG_CAPACITY = 5000;

const LEVEL_RANK = Object.freeze({
  [LOG_LEVELS.DEBUG]: 10,
  [LOG_LEVELS.INFO]: 20,
  [LOG_LEVELS.WARN]: 30,
  [LOG_LEVELS.ERROR]: 40,
});

const VALID_LEVELS = new Set(Object.values(LOG_LEVELS));

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function normalizeLevel(level) {
  const upper = String(level ?? LOG_LEVELS.INFO).toUpperCase();
  return VALID_LEVELS.has(upper) ? upper : LOG_LEVELS.INFO;
}

/**
 * Produces a JSON-safe, circular-safe snapshot of arbitrary metadata.
 *
 * @param {unknown} value
 * @param {number} [maxDepth=4]
 * @returns {unknown}
 */
export function safeClone(value, maxDepth = 4) {
  const seen = new WeakSet();

  function clone(item, depth) {
    if (item === null || item === undefined) return item;

    const type = typeof item;
    if (type === "string" || type === "boolean") return item;
    if (type === "number") {
      return Number.isFinite(item) ? item : String(item);
    }
    if (type === "bigint") return `${item.toString()}n`;
    if (type === "symbol") return item.toString();
    if (type === "function") return `[Function ${item.name || "anonymous"}]`;

    if (item instanceof Error) {
      return {
        name: item.name,
        message: item.message,
        stack: typeof item.stack === "string" ? item.stack.split("\n").slice(0, 6).join("\n") : undefined,
      };
    }

    if (item instanceof Date) {
      return Number.isNaN(item.getTime()) ? "Invalid Date" : item.toISOString();
    }

    if (seen.has(item)) return "[Circular]";
    if (depth >= maxDepth) return "[MaxDepth]";

    seen.add(item);

    try {
      if (Array.isArray(item)) {
        const limit = 64;
        const out = [];
        const count = Math.min(item.length, limit);
        for (let i = 0; i < count; i++) {
          out.push(clone(item[i], depth + 1));
        }
        if (item.length > limit) {
          out.push(`[+${item.length - limit} more]`);
        }
        return out;
      }

      if (item instanceof Map) {
        const out = {};
        let i = 0;
        for (const [k, v] of item.entries()) {
          if (i >= 32) {
            out["__truncated__"] = item.size - i;
            break;
          }
          out[String(k)] = clone(v, depth + 1);
          i++;
        }
        return out;
      }

      if (item instanceof Set) {
        const out = [];
        let i = 0;
        for (const v of item.values()) {
          if (i >= 32) {
            out.push(`[+${item.size - i} more]`);
            break;
          }
          out.push(clone(v, depth + 1));
          i++;
        }
        return out;
      }

      // Guard against DOM nodes in browsers without referencing DOM globals directly
      if (typeof item.nodeType === "number" && typeof item.nodeName === "string") {
        return `[DOMNode ${item.nodeName}]`;
      }

      const out = {};
      const keys = Object.keys(item);
      const limit = 64;
      const count = Math.min(keys.length, limit);
      for (let i = 0; i < count; i++) {
        const key = keys[i];
        try {
          out[key] = clone(item[key], depth + 1);
        } catch {
          out[key] = "[Unreadable]";
        }
      }
      if (keys.length > limit) {
        out.__truncatedKeys = keys.length - limit;
      }
      return out;
    } finally {
      seen.delete(item);
    }
  }

  return clone(value, 0);
}

/**
 * Creates a structured ring-buffer logger.
 *
 * @param {{ capacity?: number, minLevel?: string, defaultThrottleMs?: number, maxMetaDepth?: number }} [options]
 */
export function createLogger(options = {}) {
  const capacity = Math.max(16, Math.floor(options.capacity ?? DEFAULT_LOG_CAPACITY));
  let minLevel = normalizeLevel(options.minLevel ?? LOG_LEVELS.DEBUG);
  const defaultThrottleMs = Math.max(0, options.defaultThrottleMs ?? 0);
  const maxMetaDepth = Math.max(1, options.maxMetaDepth ?? 4);

  /** @type {Array<object | undefined>} */
  const buffer = new Array(capacity);
  let head = 0; // next write slot
  let size = 0;
  let seq = 0;
  let totalLogged = 0;
  let dropped = 0;
  let suppressed = 0;

  const countsByLevel = {
    [LOG_LEVELS.DEBUG]: 0,
    [LOG_LEVELS.INFO]: 0,
    [LOG_LEVELS.WARN]: 0,
    [LOG_LEVELS.ERROR]: 0,
  };

  /** @type {Map<string, { lastMs: number, skipped: number }>} */
  const throttleMap = new Map();
  /** @type {Set<(entry: object) => void>} */
  const subscribers = new Set();

  function emit(entry) {
    for (const listener of subscribers) {
      try {
        listener(entry);
      } catch {
        // Isolate subscriber errors so logging never crashes simulation.
      }
    }
  }

  function pushEntry(entry) {
    if (size === capacity) {
      dropped++;
    } else {
      size++;
    }
    buffer[head] = entry;
    head = (head + 1) % capacity;
    totalLogged++;
    countsByLevel[entry.level] = (countsByLevel[entry.level] ?? 0) + 1;
    emit(entry);
  }

  function log(level, category, message, meta = undefined, logOptions = undefined) {
    const normLevel = normalizeLevel(level);
    if (LEVEL_RANK[normLevel] < LEVEL_RANK[minLevel]) {
      return null;
    }

    const cat = String(category || "APP").toUpperCase();
    const msg = String(message ?? "");
    const throttleMs = logOptions?.throttleMs ?? defaultThrottleMs;
    const tMs = nowMs();

    let skippedBeforeThis = 0;
    if (throttleMs > 0) {
      const key = logOptions?.throttleKey ?? `${normLevel}:${cat}:${msg}`;
      const record = throttleMap.get(key);
      if (record && tMs - record.lastMs < throttleMs) {
        record.skipped++;
        suppressed++;
        return null;
      }
      if (record) {
        skippedBeforeThis = record.skipped;
        record.lastMs = tMs;
        record.skipped = 0;
      } else {
        // Keep throttle map bounded
        if (throttleMap.size >= 512) {
          const oldestKey = throttleMap.keys().next().value;
          throttleMap.delete(oldestKey);
        }
        throttleMap.set(key, { lastMs: tMs, skipped: 0 });
      }
    }

    const entry = {
      seq: ++seq,
      ts: new Date().toISOString(),
      tMs: Number(tMs.toFixed(2)),
      level: normLevel,
      category: cat,
      message: msg,
    };

    if (meta !== undefined) {
      entry.meta = safeClone(meta, maxMetaDepth);
    }
    if (skippedBeforeThis > 0) {
      entry.suppressedCount = skippedBeforeThis;
    }

    pushEntry(entry);
    return entry;
  }

  function getEntries(filter = {}) {
    const filterLevel = filter.level ? normalizeLevel(filter.level) : null;
    const minRank = filterLevel ? LEVEL_RANK[filterLevel] : 0;
    const filterCat = filter.category ? String(filter.category).toUpperCase() : null;
    const search = filter.search ? String(filter.search).toLowerCase() : null;
    const limit = typeof filter.limit === "number" && filter.limit > 0 ? Math.floor(filter.limit) : size;

    const results = [];
    const start = (head - size + capacity) % capacity;

    for (let i = 0; i < size; i++) {
      const entry = buffer[(start + i) % capacity];
      if (!entry) continue;
      if (filterLevel && LEVEL_RANK[entry.level] < minRank) continue;
      if (filterCat && entry.category !== filterCat) continue;
      if (search) {
        const hay = `${entry.category} ${entry.message}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }
      results.push(entry);
    }

    if (results.length > limit) {
      return results.slice(results.length - limit);
    }
    return results;
  }

  function getStats() {
    return {
      capacity,
      size,
      totalLogged,
      dropped,
      suppressed,
      minLevel,
      countsByLevel: { ...countsByLevel },
    };
  }

  function setMinLevel(nextLevel) {
    minLevel = normalizeLevel(nextLevel);
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    subscribers.add(listener);
    return () => {
      subscribers.delete(listener);
    };
  }

  function clear() {
    buffer.fill(undefined);
    head = 0;
    size = 0;
    dropped = 0;
    suppressed = 0;
    throttleMap.clear();
    countsByLevel[LOG_LEVELS.DEBUG] = 0;
    countsByLevel[LOG_LEVELS.INFO] = 0;
    countsByLevel[LOG_LEVELS.WARN] = 0;
    countsByLevel[LOG_LEVELS.ERROR] = 0;
  }

  function exportJson(filter = {}) {
    return JSON.stringify(
      {
        stats: getStats(),
        entries: getEntries(filter),
      },
      null,
      2
    );
  }

  return {
    log,
    debug: (cat, msg, meta, opts) => log(LOG_LEVELS.DEBUG, cat, msg, meta, opts),
    info: (cat, msg, meta, opts) => log(LOG_LEVELS.INFO, cat, msg, meta, opts),
    warn: (cat, msg, meta, opts) => log(LOG_LEVELS.WARN, cat, msg, meta, opts),
    error: (cat, msg, meta, opts) => log(LOG_LEVELS.ERROR, cat, msg, meta, opts),
    getEntries,
    getStats,
    setMinLevel,
    subscribe,
    clear,
    exportJson,
  };
}

export const logger = createLogger({ capacity: DEFAULT_LOG_CAPACITY });
