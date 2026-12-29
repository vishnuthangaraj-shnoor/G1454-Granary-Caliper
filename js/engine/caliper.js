/**
 * G1454 Granary Caliper — Vernier caliper station & exact-epsilon tolerance judge.
 * 10–60 mm range, 1.0 mm normal / 0.2 mm Shift step, drag/keys/wheel,
 * spring-smoothed readout, and 2.2s auto-eject jam clear on PINCHED.
 * Pure, DOM-free ES6+ module.
 */

import { CALIPER, JUDGE_OUTCOMES } from "../core/constants.js";
import { clamp, roundTo } from "../core/math.js";
import { testLineCrossing } from "./physics.js";

const KEY_INITIAL_DELAY_S = 0.16;
const KEY_REPEAT_INTERVAL_S = 0.065;

/**
 * Normalizes a caliper station definition into a live simulation object.
 *
 * @param {{
 *   id: string,
 *   label?: string,
 *   x: number,
 *   y: number,
 *   minMm?: number,
 *   maxMm?: number,
 *   initialMm?: number,
 *   toleranceMm?: number,
 *   sensorHeight?: number,
 *   sensorLine?: { x1: number, y1: number, x2: number, y2: number },
 *   mmPerPx?: number,
 * }} raw
 */
export function createCaliper(raw) {
  const minMm = clamp(raw.minMm ?? CALIPER.MIN_MM, CALIPER.MIN_MM, CALIPER.MAX_MM);
  const maxMm = clamp(raw.maxMm ?? CALIPER.MAX_MM, minMm + 1, CALIPER.MAX_MM);
  const initialMm = clamp(raw.initialMm ?? CALIPER.DEFAULT_MM, minMm, maxMm);
  const sensorHalfH = (raw.sensorHeight ?? 96) / 2;

  return {
    id: raw.id,
    label: raw.label ?? raw.id.toUpperCase(),
    x: raw.x,
    y: raw.y,
    minMm,
    maxMm,
    targetMm: initialMm,
    displayMm: initialMm,
    displayVel: 0,
    toleranceMm: raw.toleranceMm ?? 3.0,
    mmPerPx: raw.mmPerPx ?? 0.22,
    sensorLine: raw.sensorLine
      ? { ...raw.sensorLine }
      : {
          x1: raw.x,
          y1: raw.y - sensorHalfH,
          x2: raw.x,
          y2: raw.y + sensorHalfH,
        },
    locked: false,
    lockTimerS: 0,
    slowFactor: 1,
    jammed: false,
    jamTimerS: 0,
    jamPartId: null,
    dragActive: false,
    dragStartMm: initialMm,
    keyAxisPrev: 0,
    keyRepeatTimerS: 0,
    lastJudgment: null,
  };
}

function clampAndFormat(mm, caliper, snapStep = null) {
  const snapped = snapStep ? roundTo(mm, snapStep) : mm;
  const clamped = clamp(snapped, caliper.minMm, caliper.maxMm);
  return Number(clamped.toFixed(4));
}

/**
 * Sets a caliper's target jaw opening in mm.
 */
export function setCaliperMm(caliper, nextMm, options = {}) {
  if (!caliper) return { changed: false, blocked: "MISSING", value: 0 };
  if (caliper.locked) return { changed: false, blocked: "LOCKED", value: caliper.targetMm };

  const step = options.snap
    ? (options.fine ? CALIPER.FINE_STEP_MM : CALIPER.NORMAL_STEP_MM)
    : null;
  const target = clampAndFormat(nextMm, caliper, step);
  const changed = Math.abs(target - caliper.targetMm) > CALIPER.EPSILON;
  caliper.targetMm = target;
  return { changed, blocked: null, value: target };
}

/**
 * Adjusts a caliper by discrete steps (`1.0 mm` normal, `0.2 mm` with Shift).
 */
export function nudgeCaliper(caliper, steps, fine = false) {
  if (!caliper || steps === 0) return { changed: false, blocked: null, value: caliper?.targetMm ?? 0 };
  if (caliper.locked) return { changed: false, blocked: "LOCKED", value: caliper.targetMm };

  const baseStep = fine ? CALIPER.FINE_STEP_MM : CALIPER.NORMAL_STEP_MM;
  const delta = steps * baseStep * (caliper.slowFactor ?? 1);
  // Snap cleanly only at full speed; keep exact scaled value when EMP-slowed.
  const snap = (caliper.slowFactor ?? 1) === 1;
  return setCaliperMm(caliper, caliper.targetMm + delta, { snap, fine });
}

/**
 * Begins or updates a pointer drag on a caliper station.
 */
export function beginCaliperDrag(caliper) {
  if (!caliper || caliper.locked) return false;
  caliper.dragActive = true;
  caliper.dragStartMm = caliper.targetMm;
  return true;
}

export function applyCaliperDrag(caliper, totalDeltaPx, fine = false) {
  if (!caliper || !caliper.dragActive) {
    return { changed: false, blocked: caliper?.locked ? "LOCKED" : "INACTIVE", value: caliper?.targetMm ?? 0 };
  }
  if (caliper.locked) {
    return { changed: false, blocked: "LOCKED", value: caliper.targetMm };
  }

  const sensitivity = caliper.mmPerPx * (fine ? 0.25 : 1) * (caliper.slowFactor ?? 1);
  const rawMm = caliper.dragStartMm + totalDeltaPx * sensitivity;
  return setCaliperMm(caliper, rawMm, { snap: true, fine });
}

export function endCaliperDrag(caliper) {
  if (!caliper) return;
  caliper.dragActive = false;
}

/**
 * Applies mouse/trackpad wheel delta (`deltaY < 0` opens jaws, `deltaY > 0` closes).
 */
export function applyCaliperWheel(caliper, deltaY, fine = false) {
  if (!caliper || deltaY === 0) return { changed: false, blocked: null, value: caliper?.targetMm ?? 0 };
  const dir = deltaY < 0 ? 1 : -1;
  return nudgeCaliper(caliper, dir, fine);
}

/**
 * Processes continuous held keyboard jaw input (`-1 | 0 | 1`) with initial tap
 * responsiveness and controlled repeat cadence.
 */
export function updateCaliperKeyHold(caliper, axis, fine, dt) {
  if (!caliper) return { changed: false, blocked: null, value: 0 };

  if (axis === 0) {
    caliper.keyAxisPrev = 0;
    caliper.keyRepeatTimerS = 0;
    return { changed: false, blocked: null, value: caliper.targetMm };
  }

  if (axis !== caliper.keyAxisPrev) {
    caliper.keyAxisPrev = axis;
    caliper.keyRepeatTimerS = KEY_INITIAL_DELAY_S / Math.max(0.25, caliper.slowFactor ?? 1);
    return nudgeCaliper(caliper, axis, fine);
  }

  caliper.keyRepeatTimerS -= Math.max(0, dt);
  if (caliper.keyRepeatTimerS <= 0) {
    caliper.keyRepeatTimerS = KEY_REPEAT_INTERVAL_S / Math.max(0.25, caliper.slowFactor ?? 1);
    return nudgeCaliper(caliper, axis, fine);
  }

  return { changed: false, blocked: null, value: caliper.targetMm };
}

/**
 * Exact-epsilon tolerance judge for a part entering a caliper station.
 * - PERFECT: |caliperMm - partWidthMm| <= 0.35 * toleranceMm (+ eps)
 * - GOOD:    |caliperMm - partWidthMm| <= toleranceMm (+ eps)
 * - LOOSE:   caliperMm - partWidthMm >  toleranceMm (+ eps)
 * - PINCHED: caliperMm - partWidthMm < -toleranceMm (- eps)
 */
export function judgePartWidth(caliperMm, partWidthMm, toleranceMm) {
  const eps = CALIPER.EPSILON;
  const tol = Math.max(eps, toleranceMm);
  const perfectBand = tol * CALIPER.PERFECT_RATIO;
  const diff = caliperMm - partWidthMm;
  const absDiff = Math.abs(diff);

  let outcome = JUDGE_OUTCOMES.GOOD;
  if (absDiff <= perfectBand + eps) {
    outcome = JUDGE_OUTCOMES.PERFECT;
  } else if (absDiff <= tol + eps) {
    outcome = JUDGE_OUTCOMES.GOOD;
  } else if (diff > tol + eps) {
    outcome = JUDGE_OUTCOMES.LOOSE;
  } else {
    outcome = JUDGE_OUTCOMES.PINCHED;
  }

  return {
    outcome,
    diff: Number(diff.toFixed(4)),
    absDiff: Number(absDiff.toFixed(4)),
    toleranceMm: tol,
    perfectBand: Number(perfectBand.toFixed(4)),
    caliperMm,
    partWidthMm,
  };
}

/**
 * Clears an active jam (manual purge or 2.2s auto-eject).
 */
export function clearCaliperJam(caliper, part = null, ejectSpeed = 220) {
  if (!caliper || !caliper.jammed) return false;
  const ejectedId = caliper.jamPartId;
  caliper.jammed = false;
  caliper.jamTimerS = 0;
  caliper.jamPartId = null;

  if (part && (part.id === ejectedId || ejectedId === null)) {
    part.jammed = false;
    part.frozen = false;
    part.vx = Math.abs(part.vx) > 20 ? -Math.sign(part.vx) * ejectSpeed : -ejectSpeed * 0.7;
    part.vy = -120;
  }
  return true;
}

/**
 * Tests a part's swept path against the caliper sensor line and applies
 * tolerance judgment (plus bounce & 2.2s jam trigger on PINCHED).
 */
export function processPartAtCaliper(caliper, part, prevX, prevY, toleranceOverride = undefined) {
  if (!caliper || !part || part.active === false) return null;

  if (part.judgedCalipers && part.judgedCalipers.includes(caliper.id)) {
    return null;
  }

  const sl = caliper.sensorLine;
  const hit = testLineCrossing(prevX, prevY, part.x, part.y, sl.x1, sl.y1, sl.x2, sl.y2);
  if (!hit) return null;

  const tol = toleranceOverride ?? caliper.toleranceMm;
  const judgment = judgePartWidth(caliper.targetMm, part.widthMm, tol);
  caliper.lastJudgment = judgment;

  if (!Array.isArray(part.judgedCalipers)) {
    part.judgedCalipers = [];
  }
  part.judgedCalipers.push(caliper.id);

  if (judgment.outcome === JUDGE_OUTCOMES.PINCHED) {
    // Bounce back and trigger 2.2s auto-eject jam timer
    const bounceDir = prevX <= hit.x ? -1 : 1;
    part.x = hit.x + bounceDir * ((part.radius || 12) + 4);
    part.vx = bounceDir * Math.max(150, Math.abs(part.vx) * 0.55);
    part.vy = -110;
    part.jammed = true;

    caliper.jammed = true;
    caliper.jamTimerS = CALIPER.JAM_AUTO_EJECT_S;
    caliper.jamPartId = part.id;
  }

  return { hit, judgment, caliperId: caliper.id, partId: part.id };
}

/**
 * Advances spring-smoothed caliper readout, lock timer, and jam auto-eject timer.
 *
 * @returns {{ ejected: boolean, jamPartId: string | number | null, unlocked: boolean }}
 */
export function updateCaliper(caliper, dt) {
  const result = { ejected: false, jamPartId: null, unlocked: false };
  if (!caliper || dt <= 0) return result;

  // Critically-damped-feel spring toward targetMm
  const k = CALIPER.SPRING_STIFFNESS;
  const c = CALIPER.SPRING_DAMPING;
  const disp = caliper.displayMm - caliper.targetMm;
  const accel = -k * disp - c * caliper.displayVel;
  caliper.displayVel += accel * dt;
  caliper.displayMm += caliper.displayVel * dt;

  if (Math.abs(caliper.displayMm - caliper.targetMm) < 0.002 && Math.abs(caliper.displayVel) < 0.01) {
    caliper.displayMm = caliper.targetMm;
    caliper.displayVel = 0;
  }

  // EMP lock countdown
  if (caliper.locked && caliper.lockTimerS > 0) {
    caliper.lockTimerS = Math.max(0, caliper.lockTimerS - dt);
    if (caliper.lockTimerS === 0) {
      caliper.locked = false;
      result.unlocked = true;
    }
  }

  // 2.2s auto-eject jam countdown
  if (caliper.jammed && caliper.jamTimerS > 0) {
    caliper.jamTimerS = Math.max(0, caliper.jamTimerS - dt);
    if (caliper.jamTimerS === 0) {
      result.ejected = true;
      result.jamPartId = caliper.jamPartId;
      caliper.jammed = false;
      caliper.jamPartId = null;
    }
  }

  return result;
}
