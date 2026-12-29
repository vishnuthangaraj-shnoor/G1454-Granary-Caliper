/**
 * G1454 Granary Caliper — Entity and level schema validators.
 * Pure, DOM-free ES6+ module.
 */

import {
  AUGER_PATTERNS,
  CALIPER,
  EMP_STATES,
  PART_ARCHETYPES,
  WORLD_BOUNDS,
} from "./constants.js";
import { EPSILON, isFiniteNumber } from "./math.js";

const VALID_AUGER_PATTERNS = new Set(Object.values(AUGER_PATTERNS));
const VALID_EMP_MODES = new Set(Object.values(EMP_STATES));
const VALID_PART_ARCHETYPES = new Set(Object.values(PART_ARCHETYPES));

function makeResult() {
  return { valid: true, errors: [], warnings: [] };
}

function fail(res, message) {
  res.valid = false;
  res.errors.push(message);
}

function warn(res, message) {
  res.warnings.push(message);
}

function mergeInto(target, child) {
  if (!child.valid) target.valid = false;
  target.errors.push(...child.errors);
  target.warnings.push(...child.warnings);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isInWorldBounds(x, y, margin = 0) {
  return (
    isFiniteNumber(x) &&
    isFiniteNumber(y) &&
    x >= WORLD_BOUNDS.minX - margin &&
    x <= WORLD_BOUNDS.maxX + margin &&
    y >= WORLD_BOUNDS.minY - margin &&
    y <= WORLD_BOUNDS.maxY + margin
  );
}

export function validateChute(chute, index = 0) {
  const res = makeResult();
  const tag = `chute[${chute?.id ?? index}]`;

  if (!chute || typeof chute !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isNonEmptyString(chute.id)) fail(res, `${tag}.id must be a non-empty string.`);

  for (const key of ["x1", "y1", "x2", "y2"]) {
    if (!isFiniteNumber(chute[key])) fail(res, `${tag}.${key} must be a finite number.`);
  }

  if (res.valid) {
    if (!isInWorldBounds(chute.x1, chute.y1)) fail(res, `${tag} start is out of world bounds.`);
    if (!isInWorldBounds(chute.x2, chute.y2)) fail(res, `${tag} end is out of world bounds.`);
    const segLen = Math.hypot(chute.x2 - chute.x1, chute.y2 - chute.y1);
    if (segLen < 1) fail(res, `${tag} must have length >= 1 px.`);
  }

  if (chute.friction !== undefined && (!isFiniteNumber(chute.friction) || chute.friction < 0 || chute.friction > 1)) {
    fail(res, `${tag}.friction must be within [0, 1].`);
  }
  if (chute.restitution !== undefined && (!isFiniteNumber(chute.restitution) || chute.restitution < 0 || chute.restitution > 1)) {
    fail(res, `${tag}.restitution must be within [0, 1].`);
  }
  return res;
}

export function validateCaliper(caliper, index = 0) {
  const res = makeResult();
  const tag = `caliper[${caliper?.id ?? index}]`;

  if (!caliper || typeof caliper !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isNonEmptyString(caliper.id)) fail(res, `${tag}.id must be a non-empty string.`);
  if (!isInWorldBounds(caliper.x, caliper.y)) fail(res, `${tag} position must be finite and in world bounds.`);

  const minMm = caliper.minMm ?? CALIPER.MIN_MM;
  const maxMm = caliper.maxMm ?? CALIPER.MAX_MM;
  if (!isFiniteNumber(minMm) || !isFiniteNumber(maxMm) || minMm < CALIPER.MIN_MM || maxMm > CALIPER.MAX_MM || minMm >= maxMm) {
    fail(res, `${tag} mm range must satisfy ${CALIPER.MIN_MM} <= minMm < maxMm <= ${CALIPER.MAX_MM}.`);
  }

  const initialMm = caliper.initialMm ?? CALIPER.DEFAULT_MM;
  if (!isFiniteNumber(initialMm) || initialMm < minMm || initialMm > maxMm) {
    fail(res, `${tag}.initialMm must be within [${minMm}, ${maxMm}].`);
  }

  if (caliper.toleranceMm !== undefined && (!isFiniteNumber(caliper.toleranceMm) || caliper.toleranceMm <= 0)) {
    fail(res, `${tag}.toleranceMm must be > 0.`);
  }
  return res;
}

export function validateDiverter(diverter, index = 0) {
  const res = makeResult();
  const tag = `diverter[${diverter?.id ?? index}]`;

  if (!diverter || typeof diverter !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isNonEmptyString(diverter.id)) fail(res, `${tag}.id must be a non-empty string.`);
  if (!isInWorldBounds(diverter.x, diverter.y)) fail(res, `${tag} position must be finite and in world bounds.`);

  if (diverter.routes !== undefined) {
    if (!Array.isArray(diverter.routes) || diverter.routes.length < 2) {
      fail(res, `${tag}.routes must be an array with at least 2 routes.`);
    }
  }
  return res;
}

export function validateBin(bin, index = 0) {
  const res = makeResult();
  const tag = `bin[${bin?.id ?? index}]`;

  if (!bin || typeof bin !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isNonEmptyString(bin.id)) fail(res, `${tag}.id must be a non-empty string.`);

  for (const key of ["x", "y", "w", "h"]) {
    if (!isFiniteNumber(bin[key])) fail(res, `${tag}.${key} must be a finite number.`);
  }
  if (isFiniteNumber(bin.w) && bin.w <= 0) fail(res, `${tag}.w must be > 0.`);
  if (isFiniteNumber(bin.h) && bin.h <= 0) fail(res, `${tag}.h must be > 0.`);

  if (isFiniteNumber(bin.x) && isFiniteNumber(bin.y) && isFiniteNumber(bin.w) && isFiniteNumber(bin.h)) {
    if (!isInWorldBounds(bin.x, bin.y) || !isInWorldBounds(bin.x + bin.w, bin.y + bin.h)) {
      fail(res, `${tag} rectangle must stay inside world bounds.`);
    }
  }

  if (!bin.isReject) {
    if (!isFiniteNumber(bin.minMm) || !isFiniteNumber(bin.maxMm)) {
      fail(res, `${tag} non-reject bin must define finite minMm and maxMm.`);
    } else if (bin.minMm < CALIPER.MIN_MM || bin.maxMm > CALIPER.MAX_MM || bin.minMm >= bin.maxMm) {
      fail(res, `${tag} mm range must satisfy ${CALIPER.MIN_MM} <= minMm < maxMm <= ${CALIPER.MAX_MM}.`);
    }
  }
  return res;
}

export function validateAuger(auger, index = 0) {
  const res = makeResult();
  const tag = `auger[${auger?.id ?? index}]`;

  if (!auger || typeof auger !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isNonEmptyString(auger.id)) fail(res, `${tag}.id must be a non-empty string.`);
  if (!VALID_AUGER_PATTERNS.has(auger.pattern)) {
    fail(res, `${tag}.pattern "${auger.pattern}" is not a recognized auger pattern.`);
  }
  if (!isInWorldBounds(auger.x, auger.y)) {
    fail(res, `${tag} position must be finite and in world bounds.`);
  }
  if (!isFiniteNumber(auger.radius) || auger.radius <= 0) {
    fail(res, `${tag}.radius must be > 0.`);
  }

  for (const phaseKey of ["openS", "warnS", "clogS", "clearS"]) {
    if (auger[phaseKey] !== undefined && (!isFiniteNumber(auger[phaseKey]) || auger[phaseKey] < 0)) {
      fail(res, `${tag}.${phaseKey} must be a non-negative finite number.`);
    }
  }

  if (auger.pattern === AUGER_PATTERNS.PATROL_CYCLING) {
    if (!Array.isArray(auger.patrol) || auger.patrol.length < 2) {
      fail(res, `${tag}.patrol must define at least 2 waypoints for patrol-cycling.`);
    } else {
      for (let i = 0; i < auger.patrol.length; i++) {
        const pt = auger.patrol[i];
        if (!pt || !isInWorldBounds(pt.x, pt.y)) {
          fail(res, `${tag}.patrol[${i}] must be within world bounds.`);
        }
      }
    }
  }
  return res;
}

export function validateEmpConfig(emp) {
  const res = makeResult();
  if (emp === undefined || emp === null) return res;

  if (typeof emp !== "object") {
    fail(res, "emp config must be an object.");
    return res;
  }
  if (emp.mode !== undefined && !VALID_EMP_MODES.has(emp.mode)) {
    fail(res, `emp.mode "${emp.mode}" is not a valid EMP state.`);
  }

  const enabled = emp.enabled ?? (emp.mode !== undefined && emp.mode !== EMP_STATES.DISABLED);
  if (!enabled) return res;

  if (!isFiniteNumber(emp.intervalS) || emp.intervalS <= 0) {
    fail(res, "emp.intervalS must be > 0 when EMP is enabled.");
  }
  if (!isFiniteNumber(emp.warnS) || emp.warnS < 0) {
    fail(res, "emp.warnS must be >= 0 when EMP is enabled.");
  }
  if (!isFiniteNumber(emp.lockS) || emp.lockS < 0) {
    fail(res, "emp.lockS must be >= 0 when EMP is enabled.");
  }
  if (isFiniteNumber(emp.intervalS) && isFiniteNumber(emp.lockS) && emp.lockS >= emp.intervalS) {
    fail(res, `emp.lockS (${emp.lockS}) must be strictly shorter than emp.intervalS (${emp.intervalS}).`);
  }
  if (isFiniteNumber(emp.intervalS) && isFiniteNumber(emp.warnS) && emp.warnS >= emp.intervalS) {
    fail(res, `emp.warnS (${emp.warnS}) must be strictly shorter than emp.intervalS (${emp.intervalS}).`);
  }
  return res;
}

export function validatePart(part, index = 0) {
  const res = makeResult();
  const tag = `part[${part?.id ?? index}]`;

  if (!part || typeof part !== "object") {
    fail(res, `${tag} must be an object.`);
    return res;
  }
  if (!isFiniteNumber(part.x) || !isFiniteNumber(part.y)) fail(res, `${tag} position must be finite.`);
  if (!isFiniteNumber(part.vx) || !isFiniteNumber(part.vy)) fail(res, `${tag} velocity must be finite.`);
  if (!isFiniteNumber(part.radius) || part.radius <= 0) fail(res, `${tag}.radius must be > 0.`);
  if (!isFiniteNumber(part.widthMm) || part.widthMm < CALIPER.MIN_MM || part.widthMm > CALIPER.MAX_MM) {
    fail(res, `${tag}.widthMm must be within [${CALIPER.MIN_MM}, ${CALIPER.MAX_MM}].`);
  }
  if (part.archetype !== undefined && !VALID_PART_ARCHETYPES.has(part.archetype)) {
    fail(res, `${tag}.archetype "${part.archetype}" is not recognized.`);
  }
  return res;
}

function checkUniqueIds(list, label, seenIds, res) {
  if (!Array.isArray(list)) return;
  for (let i = 0; i < list.length; i++) {
    const id = list[i]?.id;
    if (!isNonEmptyString(id)) continue;
    if (seenIds.has(id)) {
      fail(res, `Duplicate entity id "${id}" found in ${label}[${i}].`);
    } else {
      seenIds.add(id);
    }
  }
}

function checkBinRangeCoverage(bins, res) {
  const ranges = bins
    .filter((b) => b && !b.isReject && isFiniteNumber(b.minMm) && isFiniteNumber(b.maxMm))
    .map((b) => [b.minMm, b.maxMm])
    .sort((a, b) => a[0] - b[0]);

  if (ranges.length === 0) {
    fail(res, "Level must define at least one non-reject tolerance bin.");
    return;
  }

  let covered = CALIPER.MIN_MM;
  for (const [minMm, maxMm] of ranges) {
    if (minMm > covered + EPSILON) {
      warn(res, `Bin width range gap detected between ${covered} mm and ${minMm} mm.`);
    }
    if (maxMm > covered) covered = maxMm;
  }
  if (covered < CALIPER.MAX_MM - EPSILON) {
    warn(res, `Bin width ranges stop at ${covered} mm (below ${CALIPER.MAX_MM} mm).`);
  }
}

export function validateLevel(level) {
  const res = makeResult();
  if (!level || typeof level !== "object") {
    fail(res, "Level definition must be an object.");
    return res;
  }

  if (!isFiniteNumber(level.id) || level.id < 1) fail(res, "level.id must be a positive number.");
  if (!isNonEmptyString(level.name)) fail(res, "level.name must be a non-empty string.");
  if (!isFiniteNumber(level.quota) || level.quota < 1) fail(res, "level.quota must be >= 1.");
  if (!isFiniteNumber(level.toleranceMm) || level.toleranceMm <= 0) {
    fail(res, "level.toleranceMm must be > 0.");
  }
  if (level.integrity !== undefined && (!isFiniteNumber(level.integrity) || level.integrity < 1)) {
    fail(res, "level.integrity must be >= 1.");
  }

  const seenIds = new Set();
  const collections = [
    ["chutes", level.chutes, validateChute, true],
    ["calipers", level.calipers, validateCaliper, true],
    ["diverters", level.diverters, validateDiverter, false],
    ["bins", level.bins, validateBin, true],
    ["augers", level.augers, validateAuger, false],
  ];

  for (const [name, list, validator, required] of collections) {
    if (!Array.isArray(list)) {
      if (required) fail(res, `level.${name} must be an array.`);
      continue;
    }
    if (required && list.length === 0) {
      fail(res, `level.${name} must not be empty.`);
    }
    checkUniqueIds(list, name, seenIds, res);
    for (let i = 0; i < list.length; i++) {
      mergeInto(res, validator(list[i], i));
    }
  }

  if (Array.isArray(level.bins) && level.bins.length > 0 && level.coverageCheck !== false) {
    checkBinRangeCoverage(level.bins, res);
  }

  mergeInto(res, validateEmpConfig(level.emp));

  if (level.waves !== undefined && (!Array.isArray(level.waves) || level.waves.length === 0)) {
    fail(res, "level.waves must be a non-empty array when provided.");
  }

  return res;
}
