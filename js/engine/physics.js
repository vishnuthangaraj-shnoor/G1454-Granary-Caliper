/**
 * G1454 Granary Caliper — Chute physics, swept circle-vs-segment collision,
 * line-crossing sensor tests, rolling motion, bounce-and-slide resolution,
 * and 3.0s stuck-part nudge watchdog. Pure, DOM-free ES6+ module.
 */

import { PHYSICS } from "../core/constants.js";
import { clamp, EPSILON, pointToSegmentClosest } from "../core/math.js";

/**
 * Normalizes a chute definition into a directed segment with cached unit vectors.
 *
 * @param {{
 *   id: string,
 *   x1: number,
 *   y1: number,
 *   x2: number,
 *   y2: number,
 *   friction?: number,
 *   restitution?: number,
 *   oneWay?: boolean,
 *   active?: boolean,
 *   boost?: number,
 *   normalSide?: 1 | -1,
 * }} raw
 */
export function createChuteSegment(raw) {
  const dx = raw.x2 - raw.x1;
  const dy = raw.y2 - raw.y1;
  const len = Math.hypot(dx, dy);
  const invLen = len > EPSILON ? 1 / len : 0;
  const tx = dx * invLen;
  const ty = dy * invLen;

  // Choose upward-facing normal (ny <= 0) by default for gravity chutes.
  let nx = -ty;
  let ny = tx;
  if (raw.normalSide === -1) {
    nx = -nx;
    ny = -ny;
  } else if (raw.normalSide === undefined && ny > 0) {
    nx = -nx;
    ny = -ny;
  }

  return {
    id: raw.id,
    x1: raw.x1,
    y1: raw.y1,
    x2: raw.x2,
    y2: raw.y2,
    dx,
    dy,
    length: len,
    tx,
    ty,
    nx,
    ny,
    friction: raw.friction ?? PHYSICS.DEFAULT_FRICTION,
    restitution: raw.restitution ?? PHYSICS.DEFAULT_RESTITUTION,
    oneWay: Boolean(raw.oneWay),
    active: raw.active !== false,
    boost: raw.boost ?? 0,
  };
}

function solveRayCircleToi(px, py, dx, dy, cx, cy, radius) {
  const fx = px - cx;
  const fy = py - cy;
  const a = dx * dx + dy * dy;
  if (a < EPSILON) return null;

  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  if (c <= 0) {
    // Already overlapping endpoint; check if moving further inside.
    return b < 0 ? 0 : null;
  }

  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t >= 0 && t <= 1) return t;
  return null;
}

/**
 * Exact continuous swept circle-vs-segment collision test (zero tunneling at any speed).
 *
 * @returns {null | {
 *   toi: number,
 *   cx: number,
 *   cy: number,
 *   contactX: number,
 *   contactY: number,
 *   nx: number,
 *   ny: number,
 *   segT: number,
 *   segment: object,
 * }}
 */
export function sweepCircleVsSegment(px, py, dx, dy, radius, segment) {
  if (!segment || segment.active === false || segment.length < EPSILON) {
    return null;
  }

  const a = { x: segment.x1, y: segment.y1 };
  const b = { x: segment.x2, y: segment.y2 };
  const { tx, ty, nx, ny, length } = segment;

  // 1. Check initial overlap at t = 0
  const closest0 = pointToSegmentClosest({ x: px, y: py }, a, b);
  if (closest0.dist < radius - PHYSICS.COLLISION_EPSILON) {
    let outNx = nx;
    let outNy = ny;
    if (closest0.dist > EPSILON) {
      outNx = (px - closest0.x) / closest0.dist;
      outNy = (py - closest0.y) / closest0.dist;
    }
    const approaching = dx * outNx + dy * outNy < 0;
    if (segment.oneWay) {
      const signed0 = (px - segment.x1) * nx + (py - segment.y1) * ny;
      if (signed0 < -radius * 0.25 || !approaching) return null;
    } else if (!approaching) {
      // Allow moving freely out of a deep overlap.
      return {
        toi: 0,
        cx: closest0.x + outNx * radius,
        cy: closest0.y + outNy * radius,
        contactX: closest0.x,
        contactY: closest0.y,
        nx: outNx,
        ny: outNy,
        segT: closest0.t,
        segment,
      };
    }

    return {
      toi: 0,
      cx: closest0.x + outNx * radius,
      cy: closest0.y + outNy * radius,
      contactX: closest0.x,
      contactY: closest0.y,
      nx: outNx,
      ny: outNy,
      segT: closest0.t,
      segment,
    };
  }

  let best = null;

  // 2. Test parallel offset faces (+normal and, unless one-way, -normal)
  const sides = segment.oneWay ? [1] : [1, -1];
  for (const side of sides) {
    const faceNx = nx * side;
    const faceNy = ny * side;
    const vn = dx * faceNx + dy * faceNy;
    if (vn >= -EPSILON) continue; // moving parallel or away from this face

    const dist0 = (px - segment.x1) * faceNx + (py - segment.y1) * faceNy;
    if (dist0 < radius - PHYSICS.COLLISION_EPSILON) continue;

    const toi = clamp((radius - dist0) / vn, 0, 1);
    const hitCx = px + dx * toi;
    const hitCy = py + dy * toi;
    const proj = (hitCx - segment.x1) * tx + (hitCy - segment.y1) * ty;
    if (proj >= 0 && proj <= length) {
      if (!best || toi < best.toi) {
        best = {
          toi,
          cx: hitCx,
          cy: hitCy,
          contactX: segment.x1 + tx * proj,
          contactY: segment.y1 + ty * proj,
          nx: faceNx,
          ny: faceNy,
          segT: proj / length,
          segment,
        };
      }
    }
  }

  // 3. Test segment endpoints as circles (prevents corner tunneling)
  const endpoints = [
    { x: segment.x1, y: segment.y1, segT: 0 },
    { x: segment.x2, y: segment.y2, segT: 1 },
  ];
  for (const ep of endpoints) {
    const toi = solveRayCircleToi(px, py, dx, dy, ep.x, ep.y, radius);
    if (toi === null) continue;
    if (best && toi >= best.toi) continue;

    const hitCx = px + dx * toi;
    const hitCy = py + dy * toi;
    const rx = hitCx - ep.x;
    const ry = hitCy - ep.y;
    const rLen = Math.hypot(rx, ry);
    const outNx = rLen > EPSILON ? rx / rLen : nx;
    const outNy = rLen > EPSILON ? ry / rLen : ny;

    if (segment.oneWay && outNx * nx + outNy * ny < -0.1) continue;

    best = {
      toi,
      cx: hitCx,
      cy: hitCy,
      contactX: ep.x,
      contactY: ep.y,
      nx: outNx,
      ny: outNy,
      segT: ep.segT,
      segment,
    };
  }

  return best;
}

/**
 * Exact swept line-crossing sensor test between movement (x0,y0)->(x1,y1)
 * and sensor segment (sx1,sy1)->(sx2,sy2). Zero tunneling at any speed.
 *
 * @returns {null | { hit: true, t: number, u: number, x: number, y: number, side: number }}
 */
export function testLineCrossing(x0, y0, x1, y1, sx1, sy1, sx2, sy2) {
  const rx = x1 - x0;
  const ry = y1 - y0;
  const sx = sx2 - sx1;
  const sy = sy2 - sy1;

  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < EPSILON) {
    return null;
  }

  const qpx = sx1 - x0;
  const qpy = sy1 - y0;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    // Normal pointing left of sensor vector (sx, sy)
    const snx = -sy;
    const sny = sx;
    const side = (rx * snx + ry * sny) >= 0 ? 1 : -1;
    return {
      hit: true,
      t,
      u,
      x: x0 + rx * t,
      y: y0 + ry * t,
      side,
    };
  }

  return null;
}

/**
 * Resolves bounce, surface friction, directed chute boost, and rolling angular velocity.
 */
export function resolveBounceAndSlide(part, hit, dt = 1 / 60) {
  const { nx, ny, segment } = hit;
  const tx = segment.tx;
  const ty = segment.ty;

  const vn = part.vx * nx + part.vy * ny;
  let vt = part.vx * tx + part.vy * ty;

  let newVn = vn;
  if (vn < 0) {
    const rest = clamp(segment.restitution ?? PHYSICS.DEFAULT_RESTITUTION, 0, 1);
    const bounceSpeed = -vn * rest;
    // Suppress tiny resting micro-bounces
    newVn = bounceSpeed < 42 ? 0 : bounceSpeed;
  }

  // Tangential friction proportional to step & normal impact
  const fric = clamp(segment.friction ?? PHYSICS.DEFAULT_FRICTION, 0, 1);
  const dampFactor = Math.max(0, 1 - fric * Math.min(1, dt * 8));
  vt *= dampFactor;

  if (segment.boost) {
    vt += segment.boost * dt;
  }

  part.vx = tx * vt + nx * newVn;
  part.vy = ty * vt + ny * newVn;

  // Update rolling spin from tangential surface speed
  const radius = Math.max(4, part.radius || 12);
  part.angularVel = vt / radius;
  part.grounded = true;
}

/**
 * Clamps velocity vector magnitude to PHYSICS.MAX_SPEED.
 */
export function clampPartSpeed(part, maxSpeed = PHYSICS.MAX_SPEED) {
  const speedSq = part.vx * part.vx + part.vy * part.vy;
  if (speedSq > maxSpeed * maxSpeed) {
    const scale = maxSpeed / Math.sqrt(speedSq);
    part.vx *= scale;
    part.vy *= scale;
  }
}

/**
 * 3.0s stuck-part watchdog. If a live part stays within STUCK_DIST_PX of its anchor
 * for >= STUCK_TIMEOUT_S, nudges it free along the chute or slightly upward.
 *
 * @returns {boolean} True when a nudge impulse was applied.
 */
export function updateStuckWatchdog(part, dt, chutes = []) {
  if (!part || part.frozen || part.jammed || part.active === false) {
    return false;
  }

  if (part.stuckAnchorX === undefined || part.stuckAnchorY === undefined) {
    part.stuckAnchorX = part.x;
    part.stuckAnchorY = part.y;
    part.stuckTimerS = 0;
  }

  const movedSq = (part.x - part.stuckAnchorX) ** 2 + (part.y - part.stuckAnchorY) ** 2;
  if (movedSq >= PHYSICS.STUCK_DIST_PX * PHYSICS.STUCK_DIST_PX) {
    part.stuckAnchorX = part.x;
    part.stuckAnchorY = part.y;
    part.stuckTimerS = 0;
    return false;
  }

  part.stuckTimerS = (part.stuckTimerS ?? 0) + Math.max(0, dt);
  if (part.stuckTimerS < PHYSICS.STUCK_TIMEOUT_S) {
    return false;
  }

  // Pick nudge direction from nearest active chute tangent, otherwise hop gently right/up.
  let dirX = 0.65;
  let dirY = -0.76;
  let bestDist = Infinity;
  for (const seg of chutes) {
    if (!seg || seg.active === false) continue;
    const c = pointToSegmentClosest(
      { x: part.x, y: part.y },
      { x: seg.x1, y: seg.y1 },
      { x: seg.x2, y: seg.y2 }
    );
    if (c.dist < bestDist) {
      bestDist = c.dist;
      dirX = seg.tx;
      dirY = seg.ty - 0.35;
    }
  }

  const len = Math.hypot(dirX, dirY) || 1;
  part.vx += (dirX / len) * PHYSICS.STUCK_NUDGE_IMPULSE;
  part.vy += (dirY / len) * PHYSICS.STUCK_NUDGE_IMPULSE;
  clampPartSpeed(part);

  part.stuckTimerS = 0;
  part.stuckAnchorX = part.x;
  part.stuckAnchorY = part.y;
  part.nudgeCount = (part.nudgeCount ?? 0) + 1;
  return true;
}

/**
 * Advances one part through gravity, air drag, swept chute collisions,
 * bounce/slide resolution, rolling rotation, and the 3.0s stuck watchdog.
 *
 * @param {object} part
 * @param {Array<object>} chutes
 * @param {number} dt
 * @param {{ gravity?: number, airDrag?: number, maxSpeed?: number, maxIters?: number }} [options]
 */
export function stepPartPhysics(part, chutes, dt, options = {}) {
  const prevX = part.x;
  const prevY = part.y;
  const gravity = options.gravity ?? PHYSICS.GRAVITY;
  const airDrag = options.airDrag ?? PHYSICS.AIR_DRAG;
  const maxSpeed = options.maxSpeed ?? PHYSICS.MAX_SPEED;
  const maxIters = options.maxIters ?? PHYSICS.SWEEP_MAX_ITERS;

  if (!part || part.active === false || part.frozen || dt <= 0) {
    return { prevX, prevY, x: part?.x ?? 0, y: part?.y ?? 0, collisions: [], nudged: false };
  }

  part.vy += gravity * dt;
  const dragFactor = Math.max(0, 1 - airDrag * dt);
  part.vx *= dragFactor;
  part.vy *= dragFactor;
  clampPartSpeed(part, maxSpeed);

  part.grounded = false;
  const collisions = [];
  let remaining = 1;

  for (let iter = 0; iter < maxIters && remaining > EPSILON; iter++) {
    const moveX = part.vx * dt * remaining;
    const moveY = part.vy * dt * remaining;

    let earliest = null;
    for (let i = 0; i < chutes.length; i++) {
      const seg = chutes[i];
      if (!seg || seg.active === false) continue;
      const hit = sweepCircleVsSegment(part.x, part.y, moveX, moveY, part.radius || 12, seg);
      if (hit && (!earliest || hit.toi < earliest.toi)) {
        earliest = hit;
      }
    }

    if (!earliest) {
      part.x += moveX;
      part.y += moveY;
      break;
    }

    part.x = earliest.cx + earliest.nx * PHYSICS.COLLISION_EPSILON;
    part.y = earliest.cy + earliest.ny * PHYSICS.COLLISION_EPSILON;
    resolveBounceAndSlide(part, earliest, dt * remaining);
    clampPartSpeed(part, maxSpeed);
    collisions.push(earliest);

    remaining *= Math.max(0, 1 - earliest.toi);
  }

  // Rolling rotation update
  part.angle = (part.angle ?? 0) + (part.angularVel ?? 0) * dt;
  if (!part.grounded) {
    part.angularVel = (part.angularVel ?? 0) * Math.max(0, 1 - 0.6 * dt);
  }

  const nudged = updateStuckWatchdog(part, dt, chutes);

  return { prevX, prevY, x: part.x, y: part.y, collisions, nudged };
}
