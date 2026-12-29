/**
 * G1454 Granary Caliper — Offscreen static background cache.
 * Renders terraced grain-elevator walls, silos, steel beams, and platforms
 * once per level or resize so gameplay stays at a steady 60 FPS.
 */

import { MAX_DPR, WORLD_HEIGHT, WORLD_WIDTH } from "../core/constants.js";
import { clamp } from "../core/math.js";
import { createRng } from "../core/rng.js";
import { drawBeam, drawRivets, drawSiloCylinder } from "./draw-utils.js";

function defaultCreateCanvas(width, height) {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  }
  return null;
}

const LEVEL_PALETTES = Object.freeze({
  1: { skyTop: "#27221b", skyBottom: "#14120e", glow: "rgba(243, 216, 155, 0.11)", wall: "#211d17" },
  2: { skyTop: "#24211a", skyBottom: "#12110d", glow: "rgba(218, 178, 92, 0.11)", wall: "#1f1b16" },
  3: { skyTop: "#1f2224", skyBottom: "#111212", glow: "rgba(114, 213, 255, 0.08)", wall: "#1d1e1f" },
  4: { skyTop: "#25201d", skyBottom: "#12100e", glow: "rgba(240, 156, 78, 0.09)", wall: "#211b17" },
  5: { skyTop: "#1d1f23", skyBottom: "#0f0e0d", glow: "rgba(243, 216, 155, 0.12)", wall: "#1b1a1b" },
});

function paintTerracedElevator(ctx, level, dpr) {
  const w = WORLD_WIDTH;
  const h = WORLD_HEIGHT;
  const levelId = Math.max(1, Math.min(5, level?.id ?? 1));
  const palette = LEVEL_PALETTES[levelId] ?? LEVEL_PALETTES[1];
  const rng = createRng(`bg-elevator-${levelId}`);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Atmospheric base gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. Overhead skylight halo
  const halo = ctx.createRadialGradient(w * 0.5, 90, 40, w * 0.5, 220, 660);
  halo.addColorStop(0, palette.glow);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 3. Distant terraced concrete grain-elevator walls
  const tiers = [
    { x: 0, y: 120, w: 280, h: h - 120, shade: "rgba(15, 13, 10, 0.55)" },
    { x: 240, y: 80, w: 260, h: h - 80, shade: "rgba(20, 18, 14, 0.48)" },
    { x: 760, y: 95, w: 290, h: h - 95, shade: "rgba(19, 17, 13, 0.5)" },
    { x: 1010, y: 135, w: 270, h: h - 135, shade: "rgba(14, 12, 10, 0.58)" },
  ];
  for (const tier of tiers) {
    ctx.fillStyle = tier.shade;
    ctx.fillRect(tier.x, tier.y, tier.w, tier.h);
    ctx.strokeStyle = "rgba(212, 163, 75, 0.08)";
    ctx.lineWidth = 1;
    ctx.strokeRect(tier.x, tier.y, tier.w, tier.h);

    // Subtle recessed clerestory windows
    ctx.fillStyle = "rgba(243, 216, 155, 0.045)";
    for (let wx = tier.x + 28; wx < tier.x + tier.w - 40; wx += 54) {
      ctx.fillRect(wx, tier.y + 24, 24, 38);
    }
  }

  // 4. Corrugated background grain silos
  const siloCount = 4 + (levelId % 2);
  for (let i = 0; i < siloCount; i++) {
    const sw = rng.float(92, 146);
    const sx = clamp((i / siloCount) * w + rng.float(-12, 34), 10, w - sw - 10);
    const sy = rng.float(115, 220);
    drawSiloCylinder(ctx, sx, sy, sw, h - sy, {
      hoopColor: "rgba(212, 163, 75, 0.12)",
    });
  }

  // 5. Crisp calibration drafting grid
  ctx.strokeStyle = "rgba(212, 163, 75, 0.055)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 64; gx < w; gx += 64) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 64; gy < h; gy += 64) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.stroke();

  // 6. Vertical structural stanchions & diagonal truss braces
  const columns = [84, 360, 640, 920, 1196];
  for (const cx of columns) {
    drawBeam(ctx, cx, 0, cx, h, 14, { color: "rgba(38, 33, 26, 0.72)", rivets: true });
  }
  // Upper cross-truss
  drawBeam(ctx, 0, 68, w, 68, 12, { color: "rgba(42, 36, 28, 0.78)" });
  drawBeam(ctx, 84, 68, 360, 210, 8, { color: "rgba(36, 31, 24, 0.45)", rivets: false });
  drawBeam(ctx, 1196, 68, 920, 210, 8, { color: "rgba(36, 31, 24, 0.45)", rivets: false });

  // 7. Terraced catwalk platforms under caliper / main tier heights
  const platformYs = [248, 438, 592];
  for (const py of platformYs) {
    drawBeam(ctx, 0, py, w, py, 10, {
      color: "rgba(48, 41, 32, 0.56)",
      edgeColor: "rgba(212, 163, 75, 0.14)",
    });
    // Subtle guardrail line
    ctx.strokeStyle = "rgba(212, 163, 75, 0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, py - 14);
    ctx.lineTo(w, py - 14);
    ctx.stroke();
  }

  // Extra mounting plates beneath level calipers when present
  if (Array.isArray(level?.calipers)) {
    for (const cal of level.calipers) {
      if (!cal) continue;
      ctx.fillStyle = "rgba(28, 24, 19, 0.78)";
      ctx.fillRect(cal.x - 58, cal.y - 52, 116, 104);
      ctx.strokeStyle = "rgba(212, 163, 75, 0.18)";
      ctx.strokeRect(cal.x - 58, cal.y - 52, 116, 104);
      drawRivets(ctx, [
        [cal.x - 50, cal.y - 44],
        [cal.x + 50, cal.y - 44],
        [cal.x - 50, cal.y + 44],
        [cal.x + 50, cal.y + 44],
      ], 2.2);
    }
  }

  // 8. Grounded floor apron & edge vignette
  const floorGrad = ctx.createLinearGradient(0, h - 110, 0, h);
  floorGrad.addColorStop(0, "rgba(10, 9, 7, 0)");
  floorGrad.addColorStop(1, "rgba(10, 9, 7, 0.78)");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, h - 110, w, 110);

  // Subtle decorative grain dust motes (static, zero frame cost)
  ctx.fillStyle = "rgba(243, 216, 155, 0.11)";
  for (let i = 0; i < 42; i++) {
    ctx.beginPath();
    ctx.arc(rng.float(0, w), rng.float(0, h), rng.float(0.8, 2.1), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Creates a reusable offscreen static background cache rebuilt only on level change or resize.
 */
export function createBackgroundCache(options = {}) {
  const createCanvas = options.createCanvas ?? defaultCreateCanvas;
  let canvas = null;
  let ctx = null;
  let cacheKey = "";
  let buildCount = 0;
  let lastDpr = 1;

  function ensure(level = null, dpr = 1) {
    const safeDpr = clamp(Number(dpr) || 1, 1, MAX_DPR);
    const levelId = level?.id ?? 0;
    const key = `${levelId}:${safeDpr.toFixed(2)}:${WORLD_WIDTH}x${WORLD_HEIGHT}`;
    if (canvas && cacheKey === key) {
      return false; // cache hit
    }

    const pxW = Math.round(WORLD_WIDTH * safeDpr);
    const pxH = Math.round(WORLD_HEIGHT * safeDpr);
    if (!canvas || canvas.width !== pxW || canvas.height !== pxH) {
      canvas = createCanvas(pxW, pxH);
      ctx = canvas ? canvas.getContext("2d") : null;
    }
    if (!ctx) return false;

    paintTerracedElevator(ctx, level, safeDpr);
    cacheKey = key;
    lastDpr = safeDpr;
    buildCount++;
    return true;
  }

  function invalidate() {
    cacheKey = "";
  }

  function draw(targetCtx, width = WORLD_WIDTH, height = WORLD_HEIGHT) {
    if (!canvas || !targetCtx) return false;
    targetCtx.drawImage(canvas, 0, 0, width, height);
    return true;
  }

  function destroy() {
    canvas = null;
    ctx = null;
    cacheKey = "";
  }

  return {
    ensure,
    invalidate,
    draw,
    destroy,
    getCanvas: () => canvas,
    getStats: () => ({
      buildCount,
      cacheKey,
      dpr: lastDpr,
      width: canvas?.width ?? 0,
      height: canvas?.height ?? 0,
    }),
  };
}
