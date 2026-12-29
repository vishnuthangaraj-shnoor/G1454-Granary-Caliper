/**
 * G1454 Granary Caliper — Rolling frame / update / render performance tracker.
 * Uses fixed-size Float64Array ring buffers to avoid per-frame allocations.
 * Pure, DOM-free ES6+ module.
 */

export const DEFAULT_PERF_WINDOW = 120;
const JANK_THRESHOLD_MS = 22;

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function summarize(ring, count) {
  if (count === 0) {
    return { avg: 0, min: 0, max: 0, p95: 0 };
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  const sorted = new Array(count);

  for (let i = 0; i < count; i++) {
    const v = ring[i];
    sorted[i] = v;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  sorted.sort((a, b) => a - b);
  const p95Index = Math.min(count - 1, Math.floor(count * 0.95));

  return {
    avg: Number((sum / count).toFixed(3)),
    min: Number(min.toFixed(3)),
    max: Number(max.toFixed(3)),
    p95: Number(sorted[p95Index].toFixed(3)),
  };
}

/**
 * Creates a rolling performance tracker.
 *
 * @param {{ windowSize?: number, jankThresholdMs?: number }} [options]
 */
export function createPerfTracker(options = {}) {
  const windowSize = Math.max(10, Math.floor(options.windowSize ?? DEFAULT_PERF_WINDOW));
  const jankThresholdMs = options.jankThresholdMs ?? JANK_THRESHOLD_MS;

  const frameBuf = new Float64Array(windowSize);
  const updateBuf = new Float64Array(windowSize);
  const renderBuf = new Float64Array(windowSize);
  const substepBuf = new Uint16Array(windowSize);

  let head = 0;
  let count = 0;
  let totalFrames = 0;
  let jankFrames = 0;

  let updateStartMs = 0;
  let renderStartMs = 0;
  let pendingUpdateMs = 0;
  let pendingRenderMs = 0;

  function beginUpdate() {
    updateStartMs = nowMs();
  }

  function endUpdate() {
    if (updateStartMs > 0) {
      pendingUpdateMs = Math.max(0, nowMs() - updateStartMs);
      updateStartMs = 0;
    }
    return pendingUpdateMs;
  }

  function beginRender() {
    renderStartMs = nowMs();
  }

  function endRender() {
    if (renderStartMs > 0) {
      pendingRenderMs = Math.max(0, nowMs() - renderStartMs);
      renderStartMs = 0;
    }
    return pendingRenderMs;
  }

  /**
   * Records one completed frame sample into the rolling buffers.
   *
   * @param {{ frameMs: number, updateMs?: number, renderMs?: number, substeps?: number }} sample
   */
  function recordFrame(sample) {
    const fMs = Math.max(0, Number(sample?.frameMs) || 0);
    const uMs = Math.max(0, sample?.updateMs !== undefined ? Number(sample.updateMs) || 0 : pendingUpdateMs);
    const rMs = Math.max(0, sample?.renderMs !== undefined ? Number(sample.renderMs) || 0 : pendingRenderMs);
    const sub = Math.max(0, Math.floor(Number(sample?.substeps) || 0));

    frameBuf[head] = fMs;
    updateBuf[head] = uMs;
    renderBuf[head] = rMs;
    substepBuf[head] = sub;

    head = (head + 1) % windowSize;
    if (count < windowSize) count++;
    totalFrames++;
    if (fMs > jankThresholdMs) jankFrames++;

    pendingUpdateMs = 0;
    pendingRenderMs = 0;
  }

  function getSummary() {
    const frame = summarize(frameBuf, count);
    const update = summarize(updateBuf, count);
    const render = summarize(renderBuf, count);

    let subSum = 0;
    for (let i = 0; i < count; i++) subSum += substepBuf[i];
    const avgSubsteps = count > 0 ? Number((subSum / count).toFixed(2)) : 0;
    const fps = frame.avg > 0 ? Number((1000 / frame.avg).toFixed(1)) : 0;

    return {
      windowSize,
      samples: count,
      totalFrames,
      jankFrames,
      fps,
      avgFrameMs: frame.avg,
      minFrameMs: frame.min,
      maxFrameMs: frame.max,
      p95FrameMs: frame.p95,
      avgUpdateMs: update.avg,
      maxUpdateMs: update.max,
      p95UpdateMs: update.p95,
      avgRenderMs: render.avg,
      maxRenderMs: render.max,
      p95RenderMs: render.p95,
      avgSubsteps,
    };
  }

  function getHistory(limit = count) {
    const take = Math.max(0, Math.min(count, Math.floor(limit)));
    const out = new Array(take);
    const start = (head - take + windowSize) % windowSize;

    for (let i = 0; i < take; i++) {
      const idx = (start + i) % windowSize;
      out[i] = {
        frameMs: Number(frameBuf[idx].toFixed(3)),
        updateMs: Number(updateBuf[idx].toFixed(3)),
        renderMs: Number(renderBuf[idx].toFixed(3)),
        substeps: substepBuf[idx],
      };
    }
    return out;
  }

  function reset() {
    frameBuf.fill(0);
    updateBuf.fill(0);
    renderBuf.fill(0);
    substepBuf.fill(0);
    head = 0;
    count = 0;
    totalFrames = 0;
    jankFrames = 0;
    updateStartMs = 0;
    renderStartMs = 0;
    pendingUpdateMs = 0;
    pendingRenderMs = 0;
  }

  return {
    beginUpdate,
    endUpdate,
    beginRender,
    endRender,
    recordFrame,
    getSummary,
    getHistory,
    reset,
  };
}

export const perf = createPerfTracker({ windowSize: DEFAULT_PERF_WINDOW });
