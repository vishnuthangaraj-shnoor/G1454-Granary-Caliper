/**
 * G1454 Granary Caliper — ES6+ module entry point (Project Scaffold).
 *
 * Pure HTML5, CSS3, vanilla ES modules, Canvas 2D, Web Audio API, and
 * localStorage. Zero frameworks, build tools, or external assets.
 */

import {
  CALIPER,
  DEFAULT_KEY_BINDINGS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  validateKeyBindings,
} from "./core/constants.js";
import { logger } from "./core/logger.js";
import { createViewport } from "./core/viewport.js";

function detectCapabilities() {
  const hasCanvas2d = Boolean(document.createElement("canvas").getContext?.("2d"));
  const hasWebAudio = Boolean(window.AudioContext || window.webkitAudioContext);

  let hasLocalStorage = false;
  try {
    const probeKey = "__g1454_probe__";
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
    hasLocalStorage = true;
  } catch {
    hasLocalStorage = false;
  }

  return { hasCanvas2d, hasWebAudio, hasLocalStorage };
}

function renderScaffoldFrame(canvas, viewport, capabilities) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  viewport.resize();
  viewport.clearLetterbox(ctx, "#14130f");
  viewport.applyTransform(ctx, { includeShake: false });

  // Warm dark granary backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  bg.addColorStop(0, "#23201a");
  bg.addColorStop(1, "#14130f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Subtle calibration grid
  ctx.strokeStyle = "rgba(212, 163, 75, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 64; x < WORLD_WIDTH; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD_HEIGHT);
    ctx.stroke();
  }
  for (let y = 64; y < WORLD_HEIGHT; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_WIDTH, y);
    ctx.stroke();
  }

  // Decorative caliper scale rule
  const ruleX = 340;
  const ruleY = 420;
  const ruleW = 600;
  ctx.strokeStyle = "rgba(212, 163, 75, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ruleX, ruleY);
  ctx.lineTo(ruleX + ruleW, ruleY);
  ctx.stroke();

  ctx.fillStyle = "#b8aa8f";
  ctx.font = '12px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = "center";
  const mmSpan = CALIPER.MAX_MM - CALIPER.MIN_MM;
  for (let mm = CALIPER.MIN_MM; mm <= CALIPER.MAX_MM; mm += 2) {
    const t = (mm - CALIPER.MIN_MM) / mmSpan;
    const x = ruleX + t * ruleW;
    const major = mm % 10 === 0;
    const h = major ? 20 : 10;
    ctx.strokeStyle = major ? "rgba(243, 216, 155, 0.8)" : "rgba(212, 163, 75, 0.4)";
    ctx.beginPath();
    ctx.moveTo(x, ruleY);
    ctx.lineTo(x, ruleY + h);
    ctx.stroke();
    if (major) {
      ctx.fillText(`${mm}mm`, x, ruleY + 38);
    }
  }

  // Title plaque
  ctx.textAlign = "center";
  ctx.fillStyle = "#d4a34b";
  ctx.font = '600 16px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.fillText("G1454 · PROJECT SCAFFOLD", WORLD_WIDTH / 2, 260);

  ctx.fillStyle = "#f2ead8";
  ctx.font = '700 60px "Segoe UI", system-ui, sans-serif';
  ctx.fillText("GRANARY CALIPER", WORLD_WIDTH / 2, 328);

  ctx.fillStyle = "#b8aa8f";
  ctx.font = '18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    "Pure HTML5 · CSS3 · Vanilla ES6+ Modules · Canvas 2D · Web Audio · localStorage",
    WORLD_WIDTH / 2,
    370
  );

  // Capability summary line
  const keyCheck = validateKeyBindings(DEFAULT_KEY_BINDINGS);
  const statusParts = [
    `Canvas 2D: ${capabilities.hasCanvas2d ? "OK" : "MISSING"}`,
    `Web Audio: ${capabilities.hasWebAudio ? "OK" : "MISSING"}`,
    `localStorage: ${capabilities.hasLocalStorage ? "OK" : "FALLBACK"}`,
    `Keys: ${keyCheck.valid ? "OK" : "CONFLICT"}`,
  ];
  ctx.fillStyle = "rgba(243, 216, 155, 0.78)";
  ctx.font = '13px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.fillText(statusParts.join("   |   "), WORLD_WIDTH / 2, 515);
}

function renderStatusBadge(capabilities) {
  const screenLayer = document.getElementById("screen-layer");
  if (!screenLayer) return;

  const badge = document.createElement("div");
  badge.className = "scaffold-badge";

  const label = document.createElement("strong");
  label.textContent = "G1454 READY";

  const detail = document.createElement("span");
  const audioState = capabilities.hasWebAudio ? "Audio OK" : "No Audio";
  const storageState = capabilities.hasLocalStorage ? "Storage OK" : "In-Memory Fallback";
  detail.textContent = `1280×720 · ${audioState} · ${storageState}`;

  badge.append(label, detail);
  screenLayer.replaceChildren(badge);
}

function boot() {
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) return;

  const capabilities = detectCapabilities();
  const viewport = createViewport(canvas);
  renderScaffoldFrame(canvas, viewport, capabilities);
  renderStatusBadge(capabilities);

  const keyCheck = validateKeyBindings(DEFAULT_KEY_BINDINGS);
  logger.info("BOOT", "Scaffold initialized.", {
    world: { width: WORLD_WIDTH, height: WORLD_HEIGHT },
    viewport: viewport.getMetrics(),
    capabilities,
    keyBindingsValid: keyCheck.valid,
  });

  const announcer = document.getElementById("sr-announcer");
  if (announcer) {
    announcer.textContent = "G1454 Granary Caliper scaffold loaded.";
  }

  window.addEventListener("resize", () => renderScaffoldFrame(canvas, viewport, capabilities));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
