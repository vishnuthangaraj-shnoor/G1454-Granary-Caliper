/**
 * G1454 Granary Caliper — Pure math, vector, and geometry helpers.
 * Pure, DOM-free ES6+ module.
 */

import { CALIPER } from "./constants.js";

export const EPSILON = 1e-6;
export const TAU = Math.PI * 2;

export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function clamp(value, min, max) {
  if (value <= min) return min;
  if (value >= max) return max;
  return value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function inverseLerp(a, b, value) {
  const span = b - a;
  if (Math.abs(span) < EPSILON) return 0;
  return (value - a) / span;
}

export function remap(value, inMin, inMax, outMin, outMax) {
  return lerp(outMin, outMax, inverseLerp(inMin, inMax, value));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp(inverseLerp(edge0, edge1, x), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current, target, lambda, dt) {
  if (dt <= 0) return current;
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function approxEqual(a, b, eps = EPSILON) {
  return Math.abs(a - b) <= eps;
}

export function roundTo(value, step) {
  if (!isFiniteNumber(step) || step <= 0) return value;
  return Math.round(value / step) * step;
}

export function clampCaliperMm(mm) {
  return clamp(mm, CALIPER.MIN_MM, CALIPER.MAX_MM);
}

export function snapCaliperMm(mm, step = CALIPER.NORMAL_STEP_MM) {
  const clamped = clampCaliperMm(roundTo(mm, step));
  // Avoid binary float noise like 30.200000000000003
  return Number(clamped.toFixed(4));
}

export function vec2(x = 0, y = 0) {
  return { x, y };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v, s) {
  return { x: v.x * s, y: v.y * s };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

export function cross2(a, b) {
  return a.x * b.y - a.y * b.x;
}

export function lengthSq(v) {
  return v.x * v.x + v.y * v.y;
}

export function length(v) {
  return Math.hypot(v.x, v.y);
}

export function normalize(v) {
  const len = Math.hypot(v.x, v.y);
  if (len < EPSILON) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function perp(v) {
  return { x: -v.y, y: v.x };
}

export function distSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function reflect(v, normal) {
  const d = dot(v, normal);
  return {
    x: v.x - 2 * d * normal.x,
    y: v.y - 2 * d * normal.y,
  };
}

export function pointInRect(x, y, rect) {
  return (
    x >= rect.x &&
    x <= rect.x + rect.w &&
    y >= rect.y &&
    y <= rect.y + rect.h
  );
}

/**
 * Closest point on line segment AB to point P.
 *
 * @param {{ x: number, y: number }} p
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @returns {{ x: number, y: number, t: number, distSq: number, dist: number }}
 */
export function pointToSegmentClosest(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  const t = abLenSq < EPSILON
    ? 0
    : clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / abLenSq, 0, 1);

  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dSq = dx * dx + dy * dy;

  return { x: cx, y: cy, t, distSq: dSq, dist: Math.sqrt(dSq) };
}
