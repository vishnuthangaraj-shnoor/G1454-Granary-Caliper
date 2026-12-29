/**
 * G1454 Granary Caliper — Tolerance & REJECT bins, streak multipliers (x1-x4),
 * accuracy math, and S-D grading. Pure, DOM-free ES6+ module.
 */

import { CALIPER, JUDGE_OUTCOMES, SCORING } from "../core/constants.js";
import { clamp, pointInRect } from "../core/math.js";

/**
 * Normalizes a bin definition.
 */
export function createBin(raw) {
  return {
    id: raw.id,
    label: raw.label ?? (raw.isReject ? "REJECT" : `${raw.minMm}-${raw.maxMm}mm`),
    x: raw.x,
    y: raw.y,
    w: raw.w,
    h: raw.h,
    minMm: raw.isReject ? null : raw.minMm,
    maxMm: raw.isReject ? null : raw.maxMm,
    isReject: Boolean(raw.isReject),
    icon: raw.icon ?? (raw.isReject ? "cross" : "grain"),
    color: raw.color ?? (raw.isReject ? "#ee6a5e" : "#d4a34b"),
    receivedCount: 0,
  };
}

/**
 * Returns the first bin containing the part center (or whose area was swept).
 */
export function findBinForPart(part, bins) {
  if (!part || !Array.isArray(bins)) return null;
  for (let i = 0; i < bins.length; i++) {
    const bin = bins[i];
    if (pointInRect(part.x, part.y, bin)) {
      return bin;
    }
  }
  return null;
}

/**
 * Checks whether a part matches a bin's tolerance / reject rule.
 */
export function doesPartMatchBin(part, bin) {
  if (!part || !bin) return false;
  if (part.contaminated) return bin.isReject;
  if (part.isReject) return bin.isReject;
  if (bin.isReject) return false;

  const eps = CALIPER.EPSILON;
  return part.widthMm >= bin.minMm - eps && part.widthMm <= bin.maxMm + eps;
}

/**
 * Streak multiplier strictly clamped to [x1, x4].
 */
export function computeMultiplier(streak) {
  const s = Math.max(0, Math.floor(streak || 0));
  return clamp(
    SCORING.MIN_MULTIPLIER + Math.floor(s / SCORING.STREAK_PER_MULTIPLIER),
    SCORING.MIN_MULTIPLIER,
    SCORING.MAX_MULTIPLIER
  );
}

/**
 * Accuracy ratio in [0, 1]. Returns 1.0 before any scored delivery.
 */
export function computeAccuracy(status) {
  if (!status) return 1;
  const successes = (status.perfectCount || 0) + (status.goodCount || 0) + (status.rejectedSaved || 0);
  const failures = (status.looseCount || 0) + (status.pinchedCount || 0) + (status.contaminated || 0) + (status.lost || 0);
  const total = successes + failures;
  if (total <= 0) return 1;
  return Number(clamp(successes / total, 0, 1).toFixed(4));
}

/**
 * Computes S-D campaign grade from accuracy ratio.
 */
export function computeGrade(accuracy) {
  const acc = clamp(Number(accuracy) || 0, 0, 1);
  const T = SCORING.GRADE_THRESHOLDS;
  if (acc >= T.S) return "S";
  if (acc >= T.A) return "A";
  if (acc >= T.B) return "B";
  if (acc >= T.C) return "C";
  return "D";
}

/**
 * Applies a bin delivery to the simulation status block and returns the outcome event.
 *
 * @param {object} status
 * @param {object} bin
 * @param {object} part
 * @param {string} [judgmentOutcome=JUDGE_OUTCOMES.GOOD]
 */
export function applyBinResult(status, bin, part, judgmentOutcome = JUDGE_OUTCOMES.GOOD) {
  bin.receivedCount = (bin.receivedCount ?? 0) + 1;

  // Reject or contaminated part routed safely into REJECT bin
  if ((part.isReject || part.contaminated) && bin.isReject) {
    status.rejectedSaved++;
    status.sorted++;
    status.streak++;
    if (status.streak > status.maxStreak) status.maxStreak = status.streak;
    status.multiplier = computeMultiplier(status.streak);
    const points = SCORING.BASE_POINTS.REJECT_SAVED * status.multiplier;
    status.score += points;
    status.accuracy = computeAccuracy(status);
    return {
      event: "REJECT_SAVED",
      points,
      correct: true,
      integrityLost: 0,
      multiplier: status.multiplier,
      grade: computeGrade(status.accuracy),
    };
  }

  // Contaminated / reject part slipped into a clean tolerance bin
  if ((part.isReject || part.contaminated) && !bin.isReject) {
    status.contaminated++;
    status.streak = 0;
    status.multiplier = SCORING.MIN_MULTIPLIER;
    status.integrity = Math.max(0, status.integrity - 1);
    status.accuracy = computeAccuracy(status);
    return {
      event: "CONTAMINATED",
      points: 0,
      correct: false,
      integrityLost: 1,
      multiplier: status.multiplier,
      grade: computeGrade(status.accuracy),
    };
  }

  // Clean part routed to the right tolerance bin
  if (doesPartMatchBin(part, bin)) {
    const isPerfect = judgmentOutcome === JUDGE_OUTCOMES.PERFECT;
    const isLoose = judgmentOutcome === JUDGE_OUTCOMES.LOOSE;

    if (isLoose) {
      status.looseCount++;
      status.streak = 0;
      status.multiplier = SCORING.MIN_MULTIPLIER;
      status.accuracy = computeAccuracy(status);
      return {
        event: "LOOSE",
        points: 0,
        correct: false,
        integrityLost: 0,
        multiplier: status.multiplier,
        grade: computeGrade(status.accuracy),
      };
    }

    if (isPerfect) status.perfectCount++;
    else status.goodCount++;

    status.sorted++;
    status.streak++;
    if (status.streak > status.maxStreak) status.maxStreak = status.streak;
    status.multiplier = computeMultiplier(status.streak);
    const base = isPerfect ? SCORING.BASE_POINTS.PERFECT : SCORING.BASE_POINTS.GOOD;
    const points = base * status.multiplier;
    status.score += points;
    status.accuracy = computeAccuracy(status);

    return {
      event: isPerfect ? JUDGE_OUTCOMES.PERFECT : JUDGE_OUTCOMES.GOOD,
      points,
      correct: true,
      integrityLost: 0,
      multiplier: status.multiplier,
      grade: computeGrade(status.accuracy),
    };
  }

  // Clean part misrouted to wrong bin or wrongly sent to REJECT
  status.lost++;
  status.streak = 0;
  status.multiplier = SCORING.MIN_MULTIPLIER;
  status.integrity = Math.max(0, status.integrity - 1);
  status.accuracy = computeAccuracy(status);
  return {
    event: "MISROUTED",
    points: 0,
    correct: false,
    integrityLost: 1,
    multiplier: status.multiplier,
    grade: computeGrade(status.accuracy),
  };
}
