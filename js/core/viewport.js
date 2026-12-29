/**
 * G1454 Granary Caliper — Responsive DPR-capped viewport, exact client<->world
 * coordinate conversion, and render-only micro screen-shake camera.
 */

import { MAX_DPR, WORLD_HEIGHT, WORLD_WIDTH } from "./constants.js";
import { clamp } from "./math.js";

const WORLD_ASPECT = WORLD_WIDTH / WORLD_HEIGHT;

/**
 * Computes the largest 16:9 fitted rectangle centered within a container box.
 */
export function fitAspectRect(containerW, containerH, aspect = WORLD_ASPECT) {
  const safeW = Math.max(0, Number(containerW) || 0);
  const safeH = Math.max(0, Number(containerH) || 0);
  if (safeW === 0 || safeH === 0) {
    return { x: 0, y: 0, width: WORLD_WIDTH, height: WORLD_HEIGHT, scale: 1 };
  }

  let width = safeW;
  let height = width / aspect;
  if (height > safeH) {
    height = safeH;
    width = height * aspect;
  }

  const x = (safeW - width) / 2;
  const y = (safeH - height) / 2;
  return { x, y, width, height, scale: width / WORLD_WIDTH };
}

/**
 * Creates a render-only micro screen-shake controller.
 * Shake offsets never affect coordinate conversion, physics, or hit-testing.
 */
export function createCameraShake(options = {}) {
  const maxOffsetPx = Math.max(0, options.maxOffsetPx ?? 6);
  let reducedMotion = Boolean(options.reducedMotion);
  let magnitude = 0;
  let durationS = 0;
  let remainingS = 0;
  let phase = 0;
  let offsetX = 0;
  let offsetY = 0;

  function setReducedMotion(enabled) {
    reducedMotion = Boolean(enabled);
    if (reducedMotion) reset();
  }

  function addShake(amount, durS = 0.14) {
    if (reducedMotion) return;
    const mag = Math.max(0, Number(amount) || 0);
    const dur = Math.max(0, Number(durS) || 0);
    if (mag <= 0 || dur <= 0) return;

    magnitude = Math.min(maxOffsetPx, Math.max(magnitude, mag));
    durationS = Math.max(durationS, dur);
    remainingS = Math.max(remainingS, dur);
  }

  function update(dt) {
    if (reducedMotion || remainingS <= 0 || durationS <= 0) {
      offsetX = 0;
      offsetY = 0;
      magnitude = 0;
      remainingS = 0;
      durationS = 0;
      return { x: 0, y: 0 };
    }

    const step = Math.max(0, Number(dt) || 0);
    remainingS = Math.max(0, remainingS - step);
    if (remainingS <= 0) {
      reset();
      return { x: 0, y: 0 };
    }

    phase += step * 52;
    const envelope = remainingS / durationS;
    const amp = magnitude * envelope * envelope;
    offsetX = Math.sin(phase * 1.37) * amp;
    offsetY = Math.cos(phase * 1.93) * amp * 0.85;
    return { x: offsetX, y: offsetY };
  }

  function reset() {
    magnitude = 0;
    durationS = 0;
    remainingS = 0;
    offsetX = 0;
    offsetY = 0;
  }

  return {
    addShake,
    update,
    reset,
    setReducedMotion,
    getOffset: () => ({ x: offsetX, y: offsetY }),
    isActive: () => remainingS > 0 && !reducedMotion,
    isReducedMotion: () => reducedMotion,
  };
}

/**
 * Manages DPR-capped (<= 2) canvas sizing, exact client<->world mapping,
 * and render-time-only camera shake transforms.
 *
 * @param {HTMLCanvasElement | object} canvas
 * @param {{
 *   worldWidth?: number,
 *   worldHeight?: number,
 *   maxDpr?: number,
 *   reducedMotion?: boolean,
 *   maxShakePx?: number,
 *   getDevicePixelRatio?: () => number,
 *   onResize?: (metrics: object) => void,
 * }} [options]
 */
export function createViewport(canvas, options = {}) {
  const worldWidth = options.worldWidth ?? WORLD_WIDTH;
  const worldHeight = options.worldHeight ?? WORLD_HEIGHT;
  const maxDpr = options.maxDpr ?? MAX_DPR;
  const getDpr = options.getDevicePixelRatio ?? (
    () => (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)
  );
  const cameraShake = createCameraShake({
    maxOffsetPx: options.maxShakePx ?? 6,
    reducedMotion: options.reducedMotion,
  });

  let metrics = {
    worldWidth,
    worldHeight,
    dpr: 1,
    cssWidth: worldWidth,
    cssHeight: worldHeight,
    pixelWidth: worldWidth,
    pixelHeight: worldHeight,
    fitX: 0,
    fitY: 0,
    fitWidth: worldWidth,
    fitHeight: worldHeight,
    scale: 1,
  };

  function getCanvasRect() {
    if (canvas && typeof canvas.getBoundingClientRect === "function") {
      return canvas.getBoundingClientRect();
    }
    return { left: 0, top: 0, width: metrics.cssWidth, height: metrics.cssHeight };
  }

  function resize(explicitWidth, explicitHeight) {
    const rect = (explicitWidth !== undefined && explicitHeight !== undefined)
      ? { left: 0, top: 0, width: explicitWidth, height: explicitHeight }
      : getCanvasRect();

    const cssWidth = rect.width > 0 ? rect.width : worldWidth;
    const cssHeight = rect.height > 0 ? rect.height : worldHeight;
    const dpr = clamp(Number(getDpr()) || 1, 1, maxDpr);

    const fit = fitAspectRect(cssWidth, cssHeight, worldWidth / worldHeight);
    const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

    if (canvas && (canvas.width !== pixelWidth || canvas.height !== pixelHeight)) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    metrics = {
      worldWidth,
      worldHeight,
      dpr,
      cssWidth,
      cssHeight,
      pixelWidth,
      pixelHeight,
      fitX: fit.x,
      fitY: fit.y,
      fitWidth: fit.width,
      fitHeight: fit.height,
      scale: fit.width / worldWidth,
    };

    if (typeof options.onResize === "function") {
      options.onResize({ ...metrics });
    }
    return { ...metrics };
  }

  /**
   * Exact client -> logical world (1280x720) coordinate conversion.
   * Deliberately ignores screen-shake so hit-testing never drifts.
   */
  function clientToWorld(clientX, clientY) {
    const rect = getCanvasRect();
    const fit = fitAspectRect(rect.width, rect.height, worldWidth / worldHeight);
    const localX = clientX - rect.left - fit.x;
    const localY = clientY - rect.top - fit.y;
    const worldX = (localX / fit.width) * worldWidth;
    const worldY = (localY / fit.height) * worldHeight;
    const inside = worldX >= 0 && worldX <= worldWidth && worldY >= 0 && worldY <= worldHeight;

    return { x: worldX, y: worldY, inside };
  }

  /**
   * Exact logical world (1280x720) -> client coordinate conversion.
   * Deliberately ignores screen-shake.
   */
  function worldToClient(worldX, worldY) {
    const rect = getCanvasRect();
    const fit = fitAspectRect(rect.width, rect.height, worldWidth / worldHeight);
    return {
      x: rect.left + fit.x + (worldX / worldWidth) * fit.width,
      y: rect.top + fit.y + (worldY / worldHeight) * fit.height,
    };
  }

  /**
   * Applies the render transform mapping logical 1280x720 space onto the backing
   * canvas pixels, optionally adding micro screen-shake at render time only.
   */
  function applyTransform(ctx, { includeShake = true } = {}) {
    if (!ctx || typeof ctx.setTransform !== "function") return;
    const { dpr, fitX, fitY, scale } = metrics;
    const shake = includeShake ? cameraShake.getOffset() : { x: 0, y: 0 };
    const sx = scale * dpr;
    const tx = (fitX + shake.x * scale) * dpr;
    const ty = (fitY + shake.y * scale) * dpr;
    ctx.setTransform(sx, 0, 0, sx, tx, ty);
  }

  function restoreTransform(ctx) {
    applyTransform(ctx, { includeShake: false });
  }

  function clearLetterbox(ctx, color = "#0f0e0b") {
    if (!ctx || typeof ctx.setTransform !== "function") return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, metrics.pixelWidth, metrics.pixelHeight);
    restoreTransform(ctx);
  }

  return {
    resize,
    clientToWorld,
    worldToClient,
    applyTransform,
    restoreTransform,
    clearLetterbox,
    shake: cameraShake,
    getMetrics: () => ({ ...metrics }),
  };
}
