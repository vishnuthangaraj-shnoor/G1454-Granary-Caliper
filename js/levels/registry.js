/**
 * G1454 Granary Caliper — 5-level campaign registry.
 * Stores deep-frozen copies so gameplay never mutates authored level data.
 */

import { SCORING } from "../core/constants.js";
import { validateLevelStrict } from "./level-validator.js";

function deepCloneFreeze(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map(deepCloneFreeze));
  }
  const copy = {};
  for (const key of Object.keys(value)) {
    copy[key] = deepCloneFreeze(value[key]);
  }
  return Object.freeze(copy);
}

/** @type {Map<number, Readonly<object>>} */
const levels = new Map();

export function registerLevel(level, { validate = true } = {}) {
  if (!level || typeof level !== "object") {
    throw new TypeError("Level must be an object.");
  }
  if (!Number.isInteger(level.id) || level.id < 1 || level.id > SCORING.MAX_LEVELS) {
    throw new RangeError(`Level id must be an integer in 1..${SCORING.MAX_LEVELS}, got ${level.id}.`);
  }
  if (validate) {
    const check = validateLevelStrict(level);
    if (!check.valid) {
      throw new Error(`Level ${level.id} failed strict validation:\n- ${check.errors.join("\n- ")}`);
    }
  }
  const frozen = deepCloneFreeze(level);
  levels.set(level.id, frozen);
  return frozen;
}

export function getLevel(id) {
  return levels.get(Number(id)) ?? null;
}

export function hasLevel(id) {
  return levels.has(Number(id));
}

export function listLevels() {
  return Array.from(levels.values()).sort((a, b) => a.id - b.id);
}

export function validateAllRegisteredLevels() {
  const results = [];
  let allValid = true;
  for (const lvl of listLevels()) {
    const check = validateLevelStrict(lvl);
    if (!check.valid) allValid = false;
    results.push({ id: lvl.id, name: lvl.name, ...check });
  }
  return { valid: allValid, count: results.length, results };
}

export function clearLevelRegistry() {
  levels.clear();
}
