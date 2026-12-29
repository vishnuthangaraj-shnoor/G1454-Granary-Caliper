/**
 * G1454 Granary Caliper — JSON diagnostic report & download helper.
 */

import { GAME_ID, GAME_TITLE } from "./constants.js";
import { logger as defaultLogger, safeClone } from "./logger.js";
import { perf as defaultPerf } from "./perf.js";

function collectEnvironment() {
  const env = {
    hasWindow: typeof window !== "undefined",
    hasDocument: typeof document !== "undefined",
  };

  if (typeof navigator !== "undefined") {
    env.userAgent = navigator.userAgent;
    env.language = navigator.language;
  }
  if (typeof window !== "undefined") {
    env.viewport = {
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    };
  }
  if (typeof location !== "undefined") {
    env.origin = location.origin;
  }
  return env;
}

/**
 * Builds a JSON-safe diagnostic snapshot object.
 *
 * @param {{
 *   logger?: ReturnType<typeof import("./logger.js").createLogger>,
 *   perf?: ReturnType<typeof import("./perf.js").createPerfTracker>,
 *   state?: unknown,
 *   extra?: unknown,
 *   includeHistory?: boolean,
 *   logLimit?: number,
 *   logFilter?: object,
 * }} [options]
 */
export function buildDiagnosticReport(options = {}) {
  const activeLogger = options.logger ?? defaultLogger;
  const activePerf = options.perf ?? defaultPerf;
  const logFilter = { ...(options.logFilter ?? {}) };
  if (options.logLimit !== undefined) {
    logFilter.limit = options.logLimit;
  }

  return {
    gameId: GAME_ID,
    title: GAME_TITLE,
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    environment: collectEnvironment(),
    performance: {
      summary: activePerf ? activePerf.getSummary() : null,
      history: activePerf && options.includeHistory ? activePerf.getHistory() : undefined,
    },
    logs: activeLogger
      ? {
          stats: activeLogger.getStats(),
          entries: activeLogger.getEntries(logFilter),
        }
      : null,
    state: options.state !== undefined ? safeClone(options.state) : undefined,
    extra: options.extra !== undefined ? safeClone(options.extra) : undefined,
  };
}

/**
 * Serializes a diagnostic report as formatted JSON.
 */
export function serializeDiagnostics(options = {}) {
  return JSON.stringify(buildDiagnosticReport(options), null, options.pretty === false ? 0 : 2);
}

/**
 * Triggers a browser JSON file download for the diagnostic report.
 * Returns `{ ok: false, reason }` in headless / non-DOM environments.
 */
export function downloadDiagnostics(options = {}) {
  const json = serializeDiagnostics(options);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = options.filename ?? `${GAME_ID.toLowerCase()}-diagnostics-${stamp}.json`;

  if (typeof document === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return { ok: false, reason: "DOM download APIs unavailable.", filename, bytes: json.length };
  }

  try {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, filename, bytes: json.length };
  } catch (error) {
    return { ok: false, reason: error?.message ?? "Download failed.", filename, bytes: json.length };
  }
}
