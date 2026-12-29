/**
 * G1454 Granary Caliper — Deterministic screw-auger hopper hazards.
 * Patterns: dormant | cycling | patrol-cycling | static-guard
 * Phases:   OPEN -> WARNING -> CLOGGED -> CLEARING
 * Deflects/contaminates parts ONLY during CLOGGED with per-part hit cooldown.
 * Pure, DOM-free ES6+ module.
 */

import { AUGER_PATTERNS, AUGER_PHASES } from "../core/constants.js";
import { clamp, EPSILON, lerp } from "../core/math.js";

export const DEFAULT_AUGER_HIT_COOLDOWN_S = 0.65;

/**
 * Normalizes an auger hazard definition into a deterministic simulation entity.
 *
 * @param {{
 *   id: string,
 *   pattern?: string,
 *   x: number,
 *   y: number,
 *   radius?: number,
 *   openS?: number,
 *   warnS?: number,
 *   clogS?: number,
 *   clearS?: number,
 *   phaseOffsetS?: number,
 *   patrol?: Array<{ x: number, y: number }>,
 *   patrolSpeed?: number,
 *   patrolOffset?: number,
 *   deflectSpeed?: number,
 *   hitCooldownS?: number,
 *   contaminate?: boolean,
 * }} raw
 */
export function createAuger(raw) {
  const pattern = raw.pattern ?? AUGER_PATTERNS.CYCLING;
  const openS = Math.max(0, raw.openS ?? 3.2);
  const warnS = Math.max(0, raw.warnS ?? 1.2);
  const clogS = Math.max(0, raw.clogS ?? 2.0);
  const clearS = Math.max(0, raw.clearS ?? 0.8);

  return {
    id: raw.id,
    label: raw.label ?? raw.id.toUpperCase(),
    pattern,
    baseX: raw.x,
    baseY: raw.y,
    x: raw.x,
    y: raw.y,
    radius: raw.radius ?? 28,
    openS,
    warnS,
    clogS,
    clearS,
    phaseOffsetS: raw.phaseOffsetS ?? 0,
    patrol: Array.isArray(raw.patrol) ? raw.patrol.map((pt) => ({ x: pt.x, y: pt.y })) : [],
    patrolSpeed: Math.max(10, raw.patrolSpeed ?? 65),
    patrolOffset: raw.patrolOffset ?? 0,
    deflectSpeed: raw.deflectSpeed ?? 260,
    hitCooldownS: Math.max(0.1, raw.hitCooldownS ?? DEFAULT_AUGER_HIT_COOLDOWN_S),
    contaminate: raw.contaminate !== false,
    phase: pattern === AUGER_PATTERNS.STATIC_GUARD ? AUGER_PHASES.CLOGGED : AUGER_PHASES.OPEN,
    phaseProgress: 0,
    timeToNextS: 0,
    spinAngle: 0,
    hitCount: 0,
  };
}

/**
 * Pure deterministic phase resolver driven solely by simulation time.
 */
export function computeAugerPhase(auger, simTimeS) {
  if (auger.pattern === AUGER_PATTERNS.DORMANT) {
    return { phase: AUGER_PHASES.OPEN, phaseProgress: 0, timeToNextS: Infinity };
  }
  if (auger.pattern === AUGER_PATTERNS.STATIC_GUARD) {
    return { phase: AUGER_PHASES.CLOGGED, phaseProgress: 1, timeToNextS: Infinity };
  }

  const total = auger.openS + auger.warnS + auger.clogS + auger.clearS;
  if (total <= EPSILON) {
    return { phase: AUGER_PHASES.OPEN, phaseProgress: 0, timeToNextS: 0 };
  }

  let t = (simTimeS + auger.phaseOffsetS) % total;
  if (t < 0) t += total;

  if (t < auger.openS) {
    return {
      phase: AUGER_PHASES.OPEN,
      phaseProgress: auger.openS > 0 ? t / auger.openS : 1,
      timeToNextS: auger.openS - t,
    };
  }
  t -= auger.openS;

  if (t < auger.warnS) {
    return {
      phase: AUGER_PHASES.WARNING,
      phaseProgress: auger.warnS > 0 ? t / auger.warnS : 1,
      timeToNextS: auger.warnS - t,
    };
  }
  t -= auger.warnS;

  if (t < auger.clogS) {
    return {
      phase: AUGER_PHASES.CLOGGED,
      phaseProgress: auger.clogS > 0 ? t / auger.clogS : 1,
      timeToNextS: auger.clogS - t,
    };
  }
  t -= auger.clogS;

  return {
    phase: AUGER_PHASES.CLEARING,
    phaseProgress: auger.clearS > 0 ? t / auger.clearS : 1,
    timeToNextS: Math.max(0, auger.clearS - t),
  };
}

function computePatrolPosition(auger, simTimeS) {
  if (auger.pattern !== AUGER_PATTERNS.PATROL_CYCLING || auger.patrol.length < 2) {
    return { x: auger.baseX, y: auger.baseY };
  }

  const pts = auger.patrol;
  const segLens = [];
  let pathLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(l);
    pathLen += l;
  }
  if (pathLen <= EPSILON) {
    return { x: pts[0].x, y: pts[0].y };
  }

  // Smooth ping-pong along polyline from simulation time (pause-safe).
  const cycleDist = pathLen * 2;
  let dist = (simTimeS * auger.patrolSpeed + auger.patrolOffset) % cycleDist;
  if (dist < 0) dist += cycleDist;
  if (dist > pathLen) dist = cycleDist - dist;

  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const sl = segLens[i];
    if (dist <= acc + sl || i === segLens.length - 1) {
      const f = sl > EPSILON ? clamp((dist - acc) / sl, 0, 1) : 0;
      return {
        x: lerp(pts[i].x, pts[i + 1].x, f),
        y: lerp(pts[i].y, pts[i + 1].y, f),
      };
    }
    acc += sl;
  }

  return { x: pts[0].x, y: pts[0].y };
}

/**
 * Updates an auger's deterministic phase, patrol position, and screw spin angle.
 */
export function updateAuger(auger, simTimeS, dt = 0) {
  const prevPhase = auger.phase;
  const info = computeAugerPhase(auger, simTimeS);
  auger.phase = info.phase;
  auger.phaseProgress = info.phaseProgress;
  auger.timeToNextS = info.timeToNextS;

  const pos = computePatrolPosition(auger, simTimeS);
  auger.x = pos.x;
  auger.y = pos.y;

  // Spin speed communicates phase clearly at a glance
  let spinRate = 0;
  if (auger.phase === AUGER_PHASES.OPEN && auger.pattern !== AUGER_PATTERNS.DORMANT) spinRate = 2.0;
  else if (auger.phase === AUGER_PHASES.WARNING) spinRate = 5.5;
  else if (auger.phase === AUGER_PHASES.CLOGGED) spinRate = 0.6;
  else if (auger.phase === AUGER_PHASES.CLEARING) spinRate = -4.2;
  auger.spinAngle += spinRate * Math.max(0, dt);

  return { phaseChanged: auger.phase !== prevPhase, prevPhase, phase: auger.phase };
}

/**
 * Tests a part against a CLOGGED auger hazard.
 * Deflects & contaminates only during CLOGGED and respects per-part hit cooldown.
 */
export function resolvePartVsAuger(auger, part) {
  if (!auger || !part || part.active === false) return null;
  if (auger.phase !== AUGER_PHASES.CLOGGED) return null;
  if ((part.augerCooldownS ?? 0) > 0) return null;

  const dx = part.x - auger.x;
  const dy = part.y - auger.y;
  const minDist = auger.radius + (part.radius || 12);
  const distSq = dx * dx + dy * dy;
  if (distSq > minDist * minDist) return null;

  const dist = Math.sqrt(distSq);
  const nx = dist > EPSILON ? dx / dist : 0;
  const ny = dist > EPSILON ? dy / dist : -1;

  // Push outside hazard radius and apply deflection velocity
  part.x = auger.x + nx * (minDist + 2);
  part.y = auger.y + ny * (minDist + 2);
  part.vx = nx * auger.deflectSpeed;
  part.vy = Math.min(-110, ny * auger.deflectSpeed);
  part.augerCooldownS = auger.hitCooldownS;

  const firstContamination = auger.contaminate && !part.contaminated;
  if (auger.contaminate) {
    part.contaminated = true;
  }

  auger.hitCount++;
  return {
    augerId: auger.id,
    partId: part.id,
    nx,
    ny,
    firstContamination,
    contaminated: Boolean(part.contaminated),
  };
}
