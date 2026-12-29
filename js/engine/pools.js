/**
 * G1454 Granary Caliper — Pre-allocated GC-free object pools
 * (48 parts, 240 particles, 24 callouts). Pure, DOM-free ES6+ module.
 */

import { POOL_LIMITS } from "../core/constants.js";

/**
 * Creates a fixed-capacity object pool with zero runtime allocations on acquire/release.
 *
 * @template T
 * @param {number} capacity
 * @param {(index: number) => T} factory
 * @param {(item: T) => void} resetFn
 */
export function createObjectPool(capacity, factory, resetFn) {
  const cap = Math.max(1, Math.floor(capacity));
  /** @type {T[]} */
  const items = new Array(cap);
  for (let i = 0; i < cap; i++) {
    const obj = factory(i);
    obj.active = false;
    items[i] = obj;
  }

  let cursor = 0;
  let activeCount = 0;
  let peakActive = 0;
  let overflowCount = 0;

  function acquire() {
    for (let offset = 0; offset < cap; offset++) {
      const idx = (cursor + offset) % cap;
      const slot = items[idx];
      if (!slot.active) {
        cursor = (idx + 1) % cap;
        resetFn(slot);
        slot.active = true;
        activeCount++;
        if (activeCount > peakActive) peakActive = activeCount;
        return slot;
      }
    }
    overflowCount++;
    return null;
  }

  function release(item) {
    if (!item || !item.active) return false;
    item.active = false;
    activeCount = Math.max(0, activeCount - 1);
    return true;
  }

  function forEachActive(callback) {
    for (let i = 0; i < cap; i++) {
      const slot = items[i];
      if (slot.active) callback(slot, i);
    }
  }

  function clear() {
    for (let i = 0; i < cap; i++) {
      const slot = items[i];
      if (slot.active) {
        slot.active = false;
      }
    }
    activeCount = 0;
    cursor = 0;
  }

  function getStats() {
    return {
      capacity: cap,
      active: activeCount,
      free: cap - activeCount,
      peak: peakActive,
      overflows: overflowCount,
    };
  }

  return {
    items,
    capacity: cap,
    acquire,
    release,
    forEachActive,
    clear,
    getStats,
    get activeCount() { return activeCount; },
  };
}

function makePartSlot(index) {
  return {
    slotIndex: index,
    id: "",
    active: false,
    archetype: "wheat-kernel",
    isReject: false,
    contaminated: false,
    widthMm: 30,
    radius: 14,
    color: "#e6be6c",
    accentColor: "#8a5d1b",
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVel: 0,
    grounded: false,
    frozen: false,
    jammed: false,
    stuckAnchorX: undefined,
    stuckAnchorY: undefined,
    stuckTimerS: 0,
    nudgeCount: 0,
    ageS: 0,
    augerCooldownS: 0,
    lastJudgmentOutcome: null,
    lastRouteId: null,
    judgedCalipers: [],
    routedDiverters: [],
    fromReserve: false,
  };
}

function resetPartSlot(p) {
  p.id = "";
  p.archetype = "wheat-kernel";
  p.isReject = false;
  p.contaminated = false;
  p.widthMm = 30;
  p.radius = 14;
  p.color = "#e6be6c";
  p.accentColor = "#8a5d1b";
  p.x = 0;
  p.y = 0;
  p.vx = 0;
  p.vy = 0;
  p.angle = 0;
  p.angularVel = 0;
  p.grounded = false;
  p.frozen = false;
  p.jammed = false;
  p.stuckAnchorX = undefined;
  p.stuckAnchorY = undefined;
  p.stuckTimerS = 0;
  p.nudgeCount = 0;
  p.ageS = 0;
  p.augerCooldownS = 0;
  p.lastJudgmentOutcome = null;
  p.lastRouteId = null;
  p.judgedCalipers.length = 0;
  p.routedDiverters.length = 0;
  p.fromReserve = false;
}

function makeParticleSlot() {
  return {
    active: false,
    kind: "dust",
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 3,
    life: 0,
    maxLife: 0.5,
    gravity: 0,
    color: "#f3d89b",
    alpha: 1,
  };
}

function resetParticleSlot(pt) {
  pt.kind = "dust";
  pt.x = 0;
  pt.y = 0;
  pt.vx = 0;
  pt.vy = 0;
  pt.size = 3;
  pt.life = 0;
  pt.maxLife = 0.5;
  pt.gravity = 0;
  pt.color = "#f3d89b";
  pt.alpha = 1;
}

function makeCalloutSlot() {
  return {
    active: false,
    text: "",
    x: 0,
    y: 0,
    vy: -42,
    color: "#f4ecda",
    life: 0,
    maxLife: 0.9,
    priority: 1,
  };
}

function resetCalloutSlot(c) {
  c.text = "";
  c.x = 0;
  c.y = 0;
  c.vy = -42;
  c.color = "#f4ecda";
  c.life = 0;
  c.maxLife = 0.9;
  c.priority = 1;
}

export function createPartPool(capacity = POOL_LIMITS.PARTS) {
  return createObjectPool(capacity, makePartSlot, resetPartSlot);
}

export function createParticlePool(capacity = POOL_LIMITS.PARTICLES) {
  return createObjectPool(capacity, makeParticleSlot, resetParticleSlot);
}

export function createCalloutPool(capacity = POOL_LIMITS.CALLOUTS) {
  return createObjectPool(capacity, makeCalloutSlot, resetCalloutSlot);
}

export function createEntityPools() {
  const parts = createPartPool();
  const particles = createParticlePool();
  const callouts = createCalloutPool();

  return {
    parts,
    particles,
    callouts,
    clearAll() {
      parts.clear();
      particles.clear();
      callouts.clear();
    },
    getStats() {
      return {
        parts: parts.getStats(),
        particles: particles.getStats(),
        callouts: callouts.getStats(),
      };
    },
  };
}
