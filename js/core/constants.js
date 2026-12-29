/**
 * G1454 Granary Caliper — Core constants, enums, and default key bindings.
 * Pure, DOM-free ES6+ module.
 */

function deepFreeze(obj) {
  if (obj === null || typeof obj !== "object" || Object.isFrozen(obj)) {
    return obj;
  }
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return Object.freeze(obj);
}

export const GAME_ID = "G1454";
export const GAME_TITLE = "Granary Caliper";

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const MAX_DPR = 2;

export const WORLD_BOUNDS = deepFreeze({
  minX: 0,
  minY: 0,
  maxX: WORLD_WIDTH,
  maxY: WORLD_HEIGHT,
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
});

export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;
export const MAX_FRAME_DT = 0.05;
export const MAX_SUBSTEPS = 5;
export const INPUT_BUFFER_MS = 120;

export const PHYSICS = deepFreeze({
  GRAVITY: 780,
  MAX_SPEED: 920,
  MIN_SPEED: 6,
  AIR_DRAG: 0.04,
  DEFAULT_FRICTION: 0.14,
  DEFAULT_RESTITUTION: 0.32,
  COLLISION_EPSILON: 1e-4,
  SWEEP_MAX_ITERS: 4,
  STUCK_TIMEOUT_S: 3.0,
  STUCK_DIST_PX: 8,
  STUCK_NUDGE_IMPULSE: 165,
});

export const CALIPER = deepFreeze({
  MIN_MM: 10,
  MAX_MM: 60,
  DEFAULT_MM: 30,
  NORMAL_STEP_MM: 1.0,
  FINE_STEP_MM: 0.2,
  EPSILON: 1e-6,
  PERFECT_RATIO: 0.35,
  JAM_AUTO_EJECT_S: 2.2,
  SPRING_STIFFNESS: 260,
  SPRING_DAMPING: 24,
});

export const POOL_LIMITS = deepFreeze({
  PARTS: 48,
  PARTICLES: 240,
  CALLOUTS: 24,
});

export const SCORING = deepFreeze({
  MIN_MULTIPLIER: 1,
  MAX_MULTIPLIER: 4,
  STREAK_PER_MULTIPLIER: 4,
  MAX_LEVELS: 5,
  DEFAULT_INTEGRITY: 5,
  BASE_POINTS: Object.freeze({
    PERFECT: 150,
    GOOD: 100,
    REJECT_SAVED: 120,
    LOOSE: 0,
    PINCHED: 0,
    CONTAMINATED: 0,
  }),
  GRADE_THRESHOLDS: Object.freeze({
    S: 0.95,
    A: 0.85,
    B: 0.72,
    C: 0.55,
    D: 0,
  }),
});

export const GAME_STATES = deepFreeze({
  BOOT: "BOOT",
  MENU: "MENU",
  LEVEL_SELECT: "LEVEL_SELECT",
  BRIEFING: "BRIEFING",
  COUNTDOWN: "COUNTDOWN",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
  LEVEL_FAILED: "LEVEL_FAILED",
  CAMPAIGN_COMPLETE: "CAMPAIGN_COMPLETE",
  ERROR_RECOVERY: "ERROR_RECOVERY",
});

export const JUDGE_OUTCOMES = deepFreeze({
  PERFECT: "PERFECT",
  GOOD: "GOOD",
  LOOSE: "LOOSE",
  PINCHED: "PINCHED",
});

export const AUGER_PATTERNS = deepFreeze({
  DORMANT: "dormant",
  CYCLING: "cycling",
  PATROL_CYCLING: "patrol-cycling",
  STATIC_GUARD: "static-guard",
});

export const AUGER_PHASES = deepFreeze({
  OPEN: "OPEN",
  WARNING: "WARNING",
  CLOGGED: "CLOGGED",
  CLEARING: "CLEARING",
});

export const EMP_STATES = deepFreeze({
  DISABLED: "DISABLED",
  CHARGING: "CHARGING",
  TELEGRAPH: "TELEGRAPH",
  DISCHARGING: "DISCHARGING",
  COOLDOWN: "COOLDOWN",
});

export const PART_ARCHETYPES = deepFreeze({
  WHEAT_KERNEL: "wheat-kernel",
  BARLEY_POD: "barley-pod",
  OAT_HUSK: "oat-husk",
  RYE_BEAD: "rye-bead",
  MILLET_CORE: "millet-core",
  CRACKED_REJECT: "cracked-reject",
});

export const LOG_LEVELS = deepFreeze({
  DEBUG: "DEBUG",
  INFO: "INFO",
  WARN: "WARN",
  ERROR: "ERROR",
});

export const DEFAULT_KEY_BINDINGS = deepFreeze({
  JAW_CLOSE: ["KeyA", "ArrowLeft"],
  JAW_OPEN: ["KeyD", "ArrowRight"],
  FINE_STEP: ["ShiftLeft", "ShiftRight"],
  STATION_NEXT: ["Tab"],
  STATION_1: ["Digit1"],
  STATION_2: ["Digit2"],
  DIVERTER_1: ["KeyQ"],
  DIVERTER_2: ["KeyE"],
  DIVERTER_ALT: ["KeyF"],
  PURGE: ["Space"],
  PAUSE: ["KeyP", "Escape"],
  RESTART: ["KeyR"],
  MUTE: ["KeyM"],
  DEBUG_TOGGLE: ["F3"],
});

/**
 * Checks a key-binding map for structural validity and cross-action conflicts.
 * Multiple codes inside the same action are allowed as intentional aliases.
 *
 * @param {Record<string, string[]>} bindings
 * @returns {{ valid: boolean, conflicts: Array<{ code: string, actions: string[] }>, errors: string[] }}
 */
export function validateKeyBindings(bindings) {
  const errors = [];
  const conflicts = [];

  if (!bindings || typeof bindings !== "object" || Array.isArray(bindings)) {
    return {
      valid: false,
      conflicts,
      errors: ["Key bindings must be a plain object mapping action names to key code arrays."],
    };
  }

  /** @type {Map<string, Set<string>>} */
  const codeToActions = new Map();

  for (const [action, codes] of Object.entries(bindings)) {
    if (!action || typeof action !== "string") {
      errors.push("Key binding action name must be a non-empty string.");
      continue;
    }
    if (!Array.isArray(codes) || codes.length === 0) {
      errors.push(`Action "${action}" must map to a non-empty array of key codes.`);
      continue;
    }

    const seenInAction = new Set();
    for (const code of codes) {
      if (typeof code !== "string" || code.trim().length === 0) {
        errors.push(`Action "${action}" contains an invalid key code.`);
        continue;
      }
      if (seenInAction.has(code)) {
        errors.push(`Action "${action}" lists duplicate key code "${code}".`);
        continue;
      }
      seenInAction.add(code);

      if (!codeToActions.has(code)) {
        codeToActions.set(code, new Set());
      }
      codeToActions.get(code).add(action);
    }
  }

  for (const [code, actions] of codeToActions.entries()) {
    if (actions.size > 1) {
      const list = Array.from(actions).sort();
      conflicts.push({ code, actions: list });
      errors.push(`Key "${code}" conflicts across actions: ${list.join(", ")}.`);
    }
  }

  return {
    valid: errors.length === 0 && conflicts.length === 0,
    conflicts,
    errors,
  };
}
