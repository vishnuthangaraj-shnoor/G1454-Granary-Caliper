/**
 * G1454 Granary Caliper — Seeded deterministic PRNG (Mulberry32 + FNV-1a).
 * Pure, DOM-free ES6+ module.
 */

const UINT32_SCALE = 0x100000000;

/**
 * Converts a number or string seed into a non-zero unsigned 32-bit integer.
 *
 * @param {number | string} seed
 * @returns {number}
 */
export function hashSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) {
    const n = (seed | 0) >>> 0;
    return n === 0 ? 0x6d2b79f5 : n;
  }

  const text = String(seed ?? "G1454");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const result = h >>> 0;
  return result === 0 ? 0x6d2b79f5 : result;
}

/**
 * Creates a deterministic pseudo-random number generator with state save/restore.
 *
 * @param {number | string} [seed=0x1454]
 */
export function createRng(seed = 0x1454) {
  const initialSeed = hashSeed(seed);
  let state = initialSeed;

  function nextUint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  function next() {
    return nextUint32() / UINT32_SCALE;
  }

  function float(min = 0, max = 1) {
    return min + (max - min) * next();
  }

  function int(min, max) {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  function bool(probability = 0.5) {
    return next() < probability;
  }

  function pick(array) {
    if (!Array.isArray(array) || array.length === 0) return undefined;
    return array[Math.floor(next() * array.length)];
  }

  function shuffle(array) {
    const copy = array.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Weighted pick from entries shaped like `{ value, weight }`.
   *
   * @template T
   * @param {Array<{ value: T, weight: number }>} entries
   * @returns {T | undefined}
   */
  function weightedPick(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return undefined;
    let total = 0;
    for (const entry of entries) {
      if (entry && entry.weight > 0) total += entry.weight;
    }
    if (total <= 0) return undefined;

    let threshold = next() * total;
    for (const entry of entries) {
      if (!entry || entry.weight <= 0) continue;
      threshold -= entry.weight;
      if (threshold <= 0) return entry.value;
    }
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i] && entries[i].weight > 0) return entries[i].value;
    }
    return undefined;
  }

  function getState() {
    return state >>> 0;
  }

  function setState(nextState) {
    state = (nextState >>> 0);
  }

  function reset(newSeed = initialSeed) {
    state = hashSeed(newSeed);
  }

  function fork(salt = "fork") {
    return createRng(hashSeed(`${state}:${String(salt)}`));
  }

  return {
    seed: initialSeed,
    next,
    nextUint32,
    float,
    int,
    bool,
    pick,
    shuffle,
    weightedPick,
    getState,
    setState,
    reset,
    fork,
  };
}
