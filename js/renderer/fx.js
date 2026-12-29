/**
 * G1454 Granary Caliper — Pooled particles (dust, spark, sludge, pulse),
 * anti-overlap floating status callouts, countdown display, and subtle
 * discharge / damage feedback respecting reduced motion.
 */

import { WORLD_HEIGHT, WORLD_WIDTH } from "../core/constants.js";
import { clamp } from "../core/math.js";
import { createRng } from "../core/rng.js";
import { drawPillLabel } from "./draw-utils.js";

export const CALLOUT_STYLES = Object.freeze({
  PERFECT: Object.freeze({ color: "#5fd694", border: "#5fd694", bg: "rgba(14, 34, 24, 0.92)", priority: 3 }),
  GOOD: Object.freeze({ color: "#8bd46a", border: "#8bd46a", bg: "rgba(20, 32, 16, 0.9)", priority: 2 }),
  LOOSE: Object.freeze({ color: "#f0b84f", border: "#f0b84f", bg: "rgba(38, 28, 12, 0.92)", priority: 2 }),
  PINCHED: Object.freeze({ color: "#ee6a5e", border: "#ee6a5e", bg: "rgba(46, 16, 14, 0.94)", priority: 3 }),
  LOCKED: Object.freeze({ color: "#c77dff", border: "#c77dff", bg: "rgba(34, 16, 48, 0.94)", priority: 3 }),
  GROUNDED: Object.freeze({ color: "#72d5ff", border: "#72d5ff", bg: "rgba(12, 28, 38, 0.92)", priority: 2 }),
  "REJECT SAVED": Object.freeze({ color: "#5fd694", border: "#d4a34b", bg: "rgba(16, 32, 22, 0.92)", priority: 3 }),
  CONTAMINATED: Object.freeze({ color: "#e5a3ff", border: "#ee6a5e", bg: "rgba(44, 16, 38, 0.94)", priority: 3 }),
  SURGE: Object.freeze({ color: "#72d5ff", border: "#f0b84f", bg: "rgba(18, 28, 42, 0.94)", priority: 4 }),
});

const PARTICLE_PRESETS = Object.freeze({
  dust: Object.freeze({ count: 7, speedMin: 20, speedMax: 75, sizeMin: 2.5, sizeMax: 5.5, lifeMin: 0.35, lifeMax: 0.7, gravity: -12, color: "#d8c398" }),
  spark: Object.freeze({ count: 10, speedMin: 90, speedMax: 230, sizeMin: 2, sizeMax: 3.8, lifeMin: 0.22, lifeMax: 0.48, gravity: 240, color: "#f3d89b" }),
  sludge: Object.freeze({ count: 8, speedMin: 50, speedMax: 150, sizeMin: 3.5, sizeMax: 6.5, lifeMin: 0.4, lifeMax: 0.75, gravity: 320, color: "#a46bbf" }),
  pulse: Object.freeze({ count: 1, speedMin: 0, speedMax: 0, sizeMin: 18, sizeMax: 18, lifeMin: 0.42, lifeMax: 0.42, gravity: 0, color: "#72d5ff" }),
});

const fxRng = createRng("fx-stream");

/**
 * Emits pooled dust, spark, sludge, or pulse particles.
 */
export function spawnParticleBurst(particlePool, kind, x, y, options = {}) {
  if (!particlePool) return 0;
  const preset = PARTICLE_PRESETS[kind] ?? PARTICLE_PRESETS.dust;
  const reducedMotion = Boolean(options.reducedMotion);
  const rawCount = options.count ?? preset.count;
  const count = kind === "pulse" ? 1 : (reducedMotion ? Math.min(2, rawCount) : rawCount);
  const color = options.color ?? preset.color;

  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const pt = particlePool.acquire();
    if (!pt) break;

    const angle = fxRng.float(0, Math.PI * 2);
    const speed = kind === "pulse"
      ? 0
      : fxRng.float(preset.speedMin, preset.speedMax) * (reducedMotion ? 0.35 : 1);

    pt.kind = kind;
    pt.x = x;
    pt.y = y;
    pt.vx = Math.cos(angle) * speed;
    pt.vy = Math.sin(angle) * speed - (kind === "spark" ? 45 : 0);
    pt.size = fxRng.float(preset.sizeMin, preset.sizeMax);
    pt.maxLife = fxRng.float(preset.lifeMin, preset.lifeMax);
    pt.life = pt.maxLife;
    pt.gravity = reducedMotion ? 0 : preset.gravity;
    pt.color = color;
    pt.alpha = 1;
    spawned++;
  }
  return spawned;
}

/**
 * Spawns a floating status callout with vertical anti-overlap stacking.
 */
export function spawnCallout(calloutPool, text, x, y, options = {}) {
  if (!calloutPool) return null;
  const slot = calloutPool.acquire();
  if (!slot) return null;

  const key = String(text ?? "").toUpperCase();
  const style = CALLOUT_STYLES[key] ?? {
    color: "#f4ecda",
    border: "rgba(212, 163, 75, 0.55)",
    bg: "rgba(15, 14, 11, 0.9)",
    priority: 1,
  };

  let targetX = clamp(x, 76, WORLD_WIDTH - 76);
  let targetY = clamp(y, 58, WORLD_HEIGHT - 58);

  // Anti-overlap: step upward whenever another active callout sits nearby.
  const minXDist = 96;
  const minYDist = 26;
  for (let pass = 0; pass < 6; pass++) {
    let collided = false;
    calloutPool.forEachActive((other) => {
      if (other === slot) return;
      if (Math.abs(other.x - targetX) < minXDist && Math.abs(other.y - targetY) < minYDist) {
        collided = true;
      }
    });
    if (!collided) break;
    targetY = Math.max(44, targetY - minYDist);
  }

  slot.text = key;
  slot.x = targetX;
  slot.y = targetY;
  slot.vy = options.reducedMotion ? -14 : -38;
  slot.color = options.color ?? style.color;
  slot.border = options.border ?? style.border;
  slot.bg = options.bg ?? style.bg;
  slot.maxLife = options.durationS ?? 0.95;
  slot.life = slot.maxLife;
  slot.priority = style.priority;
  return slot;
}

/**
 * Advances pooled particles and callouts and returns expired items to their pools.
 */
export function updateFx(particlePool, calloutPool, dt) {
  if (dt <= 0) return;

  if (particlePool) {
    particlePool.forEachActive((pt) => {
      pt.life -= dt;
      if (pt.life <= 0) {
        particlePool.release(pt);
        return;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.alpha = clamp(pt.life / pt.maxLife, 0, 1);
      if (pt.kind === "pulse") {
        pt.size += dt * 195;
      }
    });
  }

  if (calloutPool) {
    calloutPool.forEachActive((c) => {
      c.life -= dt;
      if (c.life <= 0) {
        calloutPool.release(c);
        return;
      }
      c.y += c.vy * dt;
      c.vy *= Math.max(0, 1 - 1.6 * dt);
    });
  }
}

/**
 * Renders pooled particles and floating anti-overlap callouts onto the Canvas 2D context.
 */
export function renderFx(ctx, particlePool, calloutPool) {
  if (particlePool) {
    particlePool.forEachActive((pt) => {
      ctx.save();
      ctx.globalAlpha = pt.alpha;

      if (pt.kind === "pulse") {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, 5 * pt.alpha);
        ctx.stroke();
      } else if (pt.kind === "spark") {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.2, pt.size * 0.75);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  if (calloutPool) {
    calloutPool.forEachActive((c) => {
      const alpha = clamp((c.life / c.maxLife) * 2.2, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPillLabel(ctx, c.text, c.x, c.y, {
        color: c.color,
        border: c.border,
        bg: c.bg,
        height: 20,
        padX: 10,
      });
      ctx.restore();
    });
  }
}

/**
 * Tracks subtle discharge/damage edge feedback and countdown digit state.
 */
export function createFeedbackFx(options = {}) {
  let reducedMotion = Boolean(options.reducedMotion);
  let empFlashS = 0;
  let empFlashMax = 0.42;
  let damageFlashS = 0;
  let damageFlashMax = 0.36;
  let countdownText = "";

  return {
    setReducedMotion(flag) {
      reducedMotion = Boolean(flag);
      if (reducedMotion) {
        empFlashS = 0;
        damageFlashS = 0;
      }
    },
    triggerDischarge(durS = 0.42) {
      if (reducedMotion) return;
      empFlashMax = Math.max(0.1, durS);
      empFlashS = empFlashMax;
    },
    triggerDamage(durS = 0.36) {
      if (reducedMotion) return;
      damageFlashMax = Math.max(0.1, durS);
      damageFlashS = damageFlashMax;
    },
    setCountdown(text = "") {
      countdownText = String(text ?? "");
    },
    update(dt) {
      if (dt <= 0) return;
      if (empFlashS > 0) empFlashS = Math.max(0, empFlashS - dt);
      if (damageFlashS > 0) damageFlashS = Math.max(0, damageFlashS - dt);
    },
    reset() {
      empFlashS = 0;
      damageFlashS = 0;
      countdownText = "";
    },
    renderScreenFeedback(ctx, width = WORLD_WIDTH, height = WORLD_HEIGHT) {
      if (!reducedMotion && empFlashS > 0) {
        const a = (empFlashS / empFlashMax) * 0.28;
        ctx.save();
        ctx.fillStyle = `rgba(114, 213, 255, ${a.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      if (!reducedMotion && damageFlashS > 0) {
        const a = (damageFlashS / damageFlashMax) * 0.26;
        ctx.save();
        ctx.fillStyle = `rgba(238, 106, 94, ${a.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      if (countdownText) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '800 96px ui-monospace, "Cascadia Mono", Consolas, monospace';
        ctx.fillStyle = "rgba(15, 14, 11, 0.5)";
        ctx.fillText(countdownText, width / 2 + 4, height / 2 + 6);
        ctx.fillStyle = "#f3d89b";
        ctx.fillText(countdownText, width / 2, height / 2);
        ctx.restore();
      }
    },
    getState: () => ({
      empFlashAlpha: empFlashS > 0 ? empFlashS / empFlashMax : 0,
      damageFlashAlpha: damageFlashS > 0 ? damageFlashS / damageFlashMax : 0,
      countdownText,
      reducedMotion,
    }),
  };
}
