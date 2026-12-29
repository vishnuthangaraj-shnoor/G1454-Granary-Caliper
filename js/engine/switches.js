/**
 * G1454 Granary Caliper — Unified switch registry, instant-routing diverter vanes,
 * and purge-0 jam release vent.
 * Pure, DOM-free ES6+ module.
 */

import { clearCaliperJam } from "./caliper.js";

export const DEFAULT_SWITCH_DEBOUNCE_S = 0.09;

/**
 * Creates a unified switch registry tracking `lastUsedSwitchId` and
 * `previousSwitchId` with debouncing and no self-duplication.
 */
export function createSwitchRegistry(options = {}) {
  const debounceS = Math.max(0, options.debounceS ?? DEFAULT_SWITCH_DEBOUNCE_S);
  /** @type {Map<string, object>} */
  const switches = new Map();
  let lastUsedSwitchId = null;
  let previousSwitchId = null;

  function register(entry) {
    if (!entry || typeof entry.id !== "string" || entry.id.length === 0) {
      throw new TypeError("Switch entry must have a non-empty string id.");
    }
    const record = {
      id: entry.id,
      kind: entry.kind ?? "diverter",
      label: entry.label ?? entry.id.toUpperCase(),
      hotkey: entry.hotkey ?? "",
      cooldownS: Math.max(0, entry.cooldownS ?? 0),
      cooldownTimerS: 0,
      locked: false,
      lockTimerS: 0,
      slowFactor: 1,
      slowTimerS: 0,
      lastActivatedAtS: -Infinity,
      useCount: 0,
      activeState: entry.activeState ?? 0,
      onActivate: typeof entry.onActivate === "function" ? entry.onActivate : null,
      ref: entry.ref ?? null,
    };
    switches.set(record.id, record);
    return record;
  }

  function get(id) {
    return switches.get(id) ?? null;
  }

  function list() {
    return Array.from(switches.values());
  }

  function recordUsage(id) {
    // Strictly prevent self-duplication: previousSwitchId stays distinct from lastUsedSwitchId.
    if (lastUsedSwitchId !== id) {
      previousSwitchId = lastUsedSwitchId;
      lastUsedSwitchId = id;
    }
  }

  function activate(id, simTimeS = 0, payload = undefined) {
    const sw = switches.get(id);
    if (!sw) return { ok: false, reason: "MISSING", id };
    if (sw.locked) {
      return { ok: false, reason: "LOCKED", id, lockRemainingS: sw.lockTimerS };
    }
    if (sw.cooldownTimerS > 0) {
      return { ok: false, reason: "COOLDOWN", id, cooldownRemainingS: sw.cooldownTimerS };
    }
    if (simTimeS - sw.lastActivatedAtS < debounceS) {
      return { ok: false, reason: "DEBOUNCED", id };
    }

    sw.lastActivatedAtS = simTimeS;
    sw.cooldownTimerS = sw.cooldownS;
    sw.useCount++;
    recordUsage(id);

    let result = null;
    if (sw.onActivate) {
      result = sw.onActivate(sw, payload);
    }

    return {
      ok: true,
      id,
      kind: sw.kind,
      activeState: sw.activeState,
      lastUsedSwitchId,
      previousSwitchId,
      result,
    };
  }

  function lockSwitch(id, durationS) {
    const sw = switches.get(id);
    if (!sw) return false;
    const dur = Math.max(0, Number(durationS) || 0);
    if (dur <= 0) return false;
    sw.locked = true;
    sw.lockTimerS = Math.max(sw.lockTimerS, dur);
    return true;
  }

  function slowSwitch(id, factor = 0.5, durationS = 3.0) {
    const sw = switches.get(id);
    if (!sw) return false;
    sw.slowFactor = Math.max(0.2, Math.min(1, factor));
    sw.slowTimerS = Math.max(sw.slowTimerS, Math.max(0, durationS));
    return true;
  }

  function unlockAll() {
    for (const sw of switches.values()) {
      sw.locked = false;
      sw.lockTimerS = 0;
      sw.slowFactor = 1;
      sw.slowTimerS = 0;
    }
  }

  function update(dt) {
    const unlocked = [];
    if (dt <= 0) return unlocked;

    for (const sw of switches.values()) {
      if (sw.cooldownTimerS > 0) {
        sw.cooldownTimerS = Math.max(0, sw.cooldownTimerS - dt);
      }
      if (sw.locked && sw.lockTimerS > 0) {
        sw.lockTimerS = Math.max(0, sw.lockTimerS - dt);
        if (sw.lockTimerS === 0) {
          sw.locked = false;
          unlocked.push(sw.id);
        }
      }
      if (sw.slowTimerS > 0) {
        sw.slowTimerS = Math.max(0, sw.slowTimerS - dt);
        if (sw.slowTimerS === 0) {
          sw.slowFactor = 1;
        }
      }
    }
    return unlocked;
  }

  function resetHistory() {
    lastUsedSwitchId = null;
    previousSwitchId = null;
    for (const sw of switches.values()) {
      sw.cooldownTimerS = 0;
      sw.locked = false;
      sw.lockTimerS = 0;
      sw.slowFactor = 1;
      sw.slowTimerS = 0;
      sw.lastActivatedAtS = -Infinity;
      sw.useCount = 0;
    }
  }

  function clear() {
    switches.clear();
    lastUsedSwitchId = null;
    previousSwitchId = null;
  }

  function getSnapshot() {
    return {
      lastUsedSwitchId,
      previousSwitchId,
      switches: Array.from(switches.values()).map((sw) => ({
        id: sw.id,
        kind: sw.kind,
        label: sw.label,
        hotkey: sw.hotkey,
        locked: sw.locked,
        lockTimerS: Number(sw.lockTimerS.toFixed(2)),
        slowFactor: sw.slowFactor,
        cooldownTimerS: Number(sw.cooldownTimerS.toFixed(2)),
        activeState: sw.activeState,
        isLastUsed: sw.id === lastUsedSwitchId,
        isPrevious: sw.id === previousSwitchId,
      })),
    };
  }

  return {
    register,
    get,
    list,
    activate,
    lockSwitch,
    slowSwitch,
    unlockAll,
    update,
    resetHistory,
    clear,
    getLastUsedSwitchId: () => lastUsedSwitchId,
    getPreviousSwitchId: () => previousSwitchId,
    getSnapshot,
  };
}

/**
 * Creates an instant-routing diverter vane.
 */
export function createDiverter(raw) {
  const routes = Array.isArray(raw.routes) && raw.routes.length >= 2
    ? raw.routes.map((r) => (typeof r === "string" ? { id: r, label: r.toUpperCase() } : { ...r }))
    : [
        { id: "left", label: "LEFT", vx: -220, vy: 120 },
        { id: "right", label: "RIGHT", vx: 220, vy: 120 },
      ];

  return {
    id: raw.id,
    label: raw.label ?? raw.id.toUpperCase(),
    hotkey: raw.hotkey ?? "",
    x: raw.x,
    y: raw.y,
    radius: raw.radius ?? 34,
    routes,
    activeIndex: Math.max(0, Math.min(routes.length - 1, raw.initialIndex ?? 0)),
    lastFlipAtS: -Infinity,
  };
}

export function toggleDiverter(diverter, simTimeS = 0) {
  if (!diverter || diverter.routes.length < 2) return 0;
  diverter.activeIndex = (diverter.activeIndex + 1) % diverter.routes.length;
  diverter.lastFlipAtS = simTimeS;
  return diverter.activeIndex;
}

/**
 * Instantly routes a part entering the diverter vane zone along the active route vector.
 */
export function routePartAtDiverter(diverter, part) {
  if (!diverter || !part || part.active === false) return null;
  if (part.routedDiverters && part.routedDiverters.includes(diverter.id)) return null;

  const dx = part.x - diverter.x;
  const dy = part.y - diverter.y;
  const hitR = diverter.radius + (part.radius || 12) * 0.5;
  if (dx * dx + dy * dy > hitR * hitR) return null;

  const route = diverter.routes[diverter.activeIndex];
  if (!route) return null;

  if (typeof route.vx === "number" && typeof route.vy === "number") {
    part.vx = route.vx;
    part.vy = route.vy;
  } else if (typeof route.angleRad === "number") {
    const speed = Math.max(220, Math.hypot(part.vx, part.vy));
    part.vx = Math.cos(route.angleRad) * speed;
    part.vy = Math.sin(route.angleRad) * speed;
  }

  if (!Array.isArray(part.routedDiverters)) {
    part.routedDiverters = [];
  }
  part.routedDiverters.push(diverter.id);
  part.lastRouteId = route.id ?? null;

  return { diverterId: diverter.id, routeIndex: diverter.activeIndex, route };
}

/**
 * Releases any jammed calipers and unfreezes matching parts via the `purge-0` vent.
 */
export function triggerPurge(calipers, parts = []) {
  const clearedIds = [];
  for (const cal of calipers) {
    if (!cal || !cal.jammed) continue;
    const part = parts.find((p) => p && p.id === cal.jamPartId) ?? null;
    if (clearCaliperJam(cal, part)) {
      clearedIds.push(cal.id);
    }
  }
  return { clearedCount: clearedIds.length, clearedCaliperIds: clearedIds };
}
