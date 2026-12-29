/**
 * G1454 Granary Caliper — Single-instance fixed-timestep requestAnimationFrame loop.
 * Fixed 1/60s accumulator, 0.05s max delta clamp, max 5 substeps, pause-safe game clock,
 * micro hitstop timer, and automatic pause on tab blur / visibility loss.
 */

import { FIXED_DT, MAX_FRAME_DT, MAX_SUBSTEPS } from "./constants.js";
import { clamp } from "./math.js";

/** @type {Set<object>} */
const activeInstances = new Set();

function defaultNowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function defaultRaf(cb) {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(cb);
  }
  return setTimeout(() => cb(defaultNowMs()), 16);
}

function defaultCaf(id) {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id);
  } else {
    clearTimeout(id);
  }
}

/**
 * Creates a fixed-timestep engine loop with pause-safe clock, hitstop,
 * and automatic focus/visibility pause.
 *
 * @param {{
 *   fixedDt?: number,
 *   maxFrameDt?: number,
 *   maxSubsteps?: number,
 *   singleInstance?: boolean,
 *   autoPause?: boolean,
 *   onFixedUpdate?: (dt: number, clock: object) => void,
 *   onRender?: (alpha: number, realDt: number, clock: object) => void,
 *   onAutoPause?: (reason: "blur" | "visibility") => void,
 *   onPauseChange?: (paused: boolean, reason: string) => void,
 *   perf?: ReturnType<typeof import("./perf.js").createPerfTracker> | null,
 *   now?: () => number,
 *   raf?: (cb: (ts: number) => void) => number,
 *   caf?: (id: number) => void,
 *   targetWindow?: Window | EventTarget | null,
 *   targetDocument?: Document | EventTarget | null,
 * }} [options]
 */
export function createEngineLoop(options = {}) {
  const fixedDt = options.fixedDt ?? FIXED_DT;
  const maxFrameDt = options.maxFrameDt ?? MAX_FRAME_DT;
  const maxSubsteps = Math.max(1, Math.floor(options.maxSubsteps ?? MAX_SUBSTEPS));
  const singleInstance = options.singleInstance !== false;
  const autoPause = options.autoPause !== false;

  const onFixedUpdate = typeof options.onFixedUpdate === "function" ? options.onFixedUpdate : null;
  const onRender = typeof options.onRender === "function" ? options.onRender : null;
  const onAutoPause = typeof options.onAutoPause === "function" ? options.onAutoPause : null;
  const onPauseChange = typeof options.onPauseChange === "function" ? options.onPauseChange : null;
  const perf = options.perf ?? null;

  const now = options.now ?? defaultNowMs;
  const raf = options.raf ?? defaultRaf;
  const caf = options.caf ?? defaultCaf;
  const win = options.targetWindow !== undefined
    ? options.targetWindow
    : (typeof window !== "undefined" ? window : null);
  const doc = options.targetDocument !== undefined
    ? options.targetDocument
    : (typeof document !== "undefined" ? document : null);

  let running = false;
  let paused = false;
  let pauseReason = "";
  let rafId = null;
  let lastTimestampMs = null;
  let accumulator = 0;

  let realTimeS = 0;
  let gameTimeS = 0;
  let tickCount = 0;
  let hitstopRemainingS = 0;
  let lastSubsteps = 0;
  let destroyed = false;
  let lifecycleBound = false;

  const clock = {
    get realTimeS() { return realTimeS; },
    get gameTimeS() { return gameTimeS; },
    get tick() { return tickCount; },
    get paused() { return paused; },
    get pauseReason() { return pauseReason; },
    get hitstopS() { return hitstopRemainingS; },
    get fixedDt() { return fixedDt; },
    get substeps() { return lastSubsteps; },
  };

  function handleBlur() {
    if (!running || paused) return;
    pause("blur");
    if (onAutoPause) onAutoPause("blur");
  }

  function handleVisibilityChange() {
    if (!running || paused) return;
    const isHidden = doc && "hidden" in doc ? Boolean(doc.hidden) : false;
    if (isHidden) {
      pause("visibility");
      if (onAutoPause) onAutoPause("visibility");
    }
  }

  function bindLifecycle() {
    if (!autoPause || lifecycleBound) return;
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("blur", handleBlur);
    }
    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", handleVisibilityChange);
    }
    lifecycleBound = true;
  }

  function unbindLifecycle() {
    if (!lifecycleBound) return;
    if (win && typeof win.removeEventListener === "function") {
      win.removeEventListener("blur", handleBlur);
    }
    if (doc && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    lifecycleBound = false;
  }

  function stepFrame(timestampMs) {
    const ts = typeof timestampMs === "number" && Number.isFinite(timestampMs) ? timestampMs : now();
    if (lastTimestampMs === null) {
      lastTimestampMs = ts;
    }

    const rawFrameMs = Math.max(0, ts - lastTimestampMs);
    lastTimestampMs = ts;

    const frameDt = clamp(rawFrameMs / 1000, 0, maxFrameDt);
    realTimeS += frameDt;

    let substeps = 0;

    if (perf) perf.beginUpdate();
    if (!paused) {
      if (hitstopRemainingS > 0) {
        hitstopRemainingS = Math.max(0, hitstopRemainingS - frameDt);
        // Keep accumulator clean during hitstop so resuming feels crisp.
        accumulator = 0;
      } else {
        accumulator += frameDt;
        while (accumulator >= fixedDt && substeps < maxSubsteps) {
          accumulator -= fixedDt;
          substeps++;
          tickCount++;
          gameTimeS += fixedDt;
          if (onFixedUpdate) onFixedUpdate(fixedDt, clock);
        }
        // Prevent spiral-of-death if hit maxSubsteps.
        if (substeps >= maxSubsteps && accumulator >= fixedDt) {
          accumulator = 0;
        }
      }
    }
    lastSubsteps = substeps;
    if (perf) perf.endUpdate();

    const alpha = !paused && hitstopRemainingS <= 0 ? clamp(accumulator / fixedDt, 0, 1) : 0;

    if (perf) perf.beginRender();
    if (onRender) onRender(alpha, frameDt, clock);
    if (perf) {
      perf.endRender();
      perf.recordFrame({ frameMs: rawFrameMs, substeps });
    }

    return { frameDt, substeps, alpha };
  }

  function onRaf(timestampMs) {
    if (!running || destroyed) return;
    rafId = raf(onRaf);
    stepFrame(timestampMs);
  }

  function start() {
    if (destroyed) return false;
    if (running) return false;

    if (singleInstance) {
      for (const other of Array.from(activeInstances)) {
        if (other !== api) other.stop();
      }
    }

    running = true;
    activeInstances.add(api);
    lastTimestampMs = null;
    accumulator = 0;
    bindLifecycle();
    rafId = raf(onRaf);
    return true;
  }

  function stop() {
    if (!running && rafId === null) return false;
    running = false;
    if (rafId !== null) {
      caf(rafId);
      rafId = null;
    }
    lastTimestampMs = null;
    accumulator = 0;
    activeInstances.delete(api);
    unbindLifecycle();
    return true;
  }

  function pause(reason = "user") {
    if (paused) return false;
    paused = true;
    pauseReason = String(reason || "user");
    accumulator = 0;
    lastTimestampMs = null;
    if (onPauseChange) onPauseChange(true, pauseReason);
    return true;
  }

  function resume() {
    if (!paused) return false;
    paused = false;
    pauseReason = "";
    accumulator = 0;
    lastTimestampMs = null;
    if (onPauseChange) onPauseChange(false, "");
    return true;
  }

  function triggerHitstop(durationS) {
    const dur = Math.max(0, Number(durationS) || 0);
    if (dur > hitstopRemainingS) {
      hitstopRemainingS = dur;
    }
  }

  function clearHitstop() {
    hitstopRemainingS = 0;
  }

  function resetClock() {
    realTimeS = 0;
    gameTimeS = 0;
    tickCount = 0;
    accumulator = 0;
    hitstopRemainingS = 0;
    lastSubsteps = 0;
    lastTimestampMs = null;
  }

  function destroy() {
    destroyed = true;
    stop();
  }

  const api = {
    start,
    stop,
    pause,
    resume,
    triggerHitstop,
    clearHitstop,
    resetClock,
    stepFrame,
    destroy,
    getClock: () => clock,
    isRunning: () => running,
    isPaused: () => paused,
    getPauseReason: () => pauseReason,
    getHitstopRemaining: () => hitstopRemainingS,
  };

  return api;
}

export function getActiveLoopCount() {
  return activeInstances.size;
}
