/**
 * G1454 Granary Caliper — Strict load-time level validator.
 * Checks bounds, unique IDs (entities + extra switches), FULL [10, 60] mm bin
 * width coverage, chute/auger validity, and EMP lock strictly shorter than interval.
 */

import { CALIPER, SCORING } from "../core/constants.js";
import { EPSILON, isFiniteNumber } from "../core/math.js";
import { validateLevel } from "../core/validators.js";

/**
 * Validates a level with strict campaign-grade invariants.
 *
 * @param {object} level
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateLevelStrict(level) {
  const base = validateLevel(level);
  const errors = [...base.errors];
  const warnings = [...base.warnings];

  if (!level || typeof level !== "object") {
    return { valid: false, errors, warnings };
  }

  // Enforce campaign level ID range (1..5)
  if (!Number.isInteger(level.id) || level.id < 1 || level.id > SCORING.MAX_LEVELS) {
    errors.push(`level.id must be an integer between 1 and ${SCORING.MAX_LEVELS}.`);
  }

  // Escalate any bin width coverage gaps into hard load-time errors
  if (Array.isArray(level.bins) && level.bins.length > 0 && level.coverageCheck !== false) {
    const ranges = level.bins
      .filter((b) => b && !b.isReject && isFiniteNumber(b.minMm) && isFiniteNumber(b.maxMm))
      .map((b) => [b.minMm, b.maxMm])
      .sort((a, b) => a[0] - b[0]);

    let covered = CALIPER.MIN_MM;
    for (const [minMm, maxMm] of ranges) {
      if (minMm > covered + EPSILON) {
        errors.push(`Bin width coverage gap between ${covered} mm and ${minMm} mm.`);
      }
      if (maxMm > covered) covered = maxMm;
    }
    if (covered < CALIPER.MAX_MM - EPSILON) {
      errors.push(`Bin width coverage stops at ${covered} mm (must reach ${CALIPER.MAX_MM} mm).`);
    }
  }

  // Check diverter & extra switch ID uniqueness
  const allIds = new Set();
  for (const group of [level.chutes, level.calipers, level.diverters, level.bins, level.augers, level.extraSwitches]) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (!item || typeof item.id !== "string") continue;
      if (allIds.has(item.id)) {
        const msg = `Strict check: duplicate id "${item.id}".`;
        if (!errors.includes(msg)) errors.push(msg);
      } else {
        allIds.add(item.id);
      }
    }
  }

  // Validate spawn coordinates if specified
  if (level.spawn) {
    if (!isFiniteNumber(level.spawn.x) || !isFiniteNumber(level.spawn.y)) {
      errors.push("level.spawn must provide finite x and y coordinates.");
    }
  }

  // Confirm EMP lockS < intervalS strictly (belt-and-suspenders check)
  if (level.emp && level.emp.enabled) {
    if (isFiniteNumber(level.emp.lockS) && isFiniteNumber(level.emp.intervalS) && level.emp.lockS >= level.emp.intervalS) {
      const msg = `Strict EMP check: lockS (${level.emp.lockS}) must be shorter than intervalS (${level.emp.intervalS}).`;
      if (!errors.includes(msg)) errors.push(msg);
    }
  }

  // Validate auger patrol cycle duration sanity
  if (Array.isArray(level.augers)) {
    for (const a of level.augers) {
      if (!a || a.pattern === "dormant" || a.pattern === "static-guard") continue;
      const total = (a.openS ?? 3.2) + (a.warnS ?? 1.2) + (a.clogS ?? 2.0) + (a.clearS ?? 0.8);
      if (total <= EPSILON) {
        errors.push(`auger[${a.id}] cycle duration must be > 0s.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function assertValidLevel(level) {
  const result = validateLevelStrict(level);
  if (!result.valid) {
    throw new Error(
      `Invalid level "${level?.name ?? level?.id ?? "unknown"}":\n- ${result.errors.join("\n- ")}`
    );
  }
  return result;
}
