/**
 * G1454 Granary Caliper — 6 part archetypes, fair-spaced deterministic wave
 * spawner, and reserve part deck ensuring levels stay winnable while integrity remains.
 * Pure, DOM-free ES6+ module.
 */

import { CALIPER, PART_ARCHETYPES } from "../core/constants.js";
import { clamp, snapCaliperMm } from "../core/math.js";
import { createRng } from "../core/rng.js";

export const ARCHETYPE_CATALOG = Object.freeze({
  [PART_ARCHETYPES.WHEAT_KERNEL]: Object.freeze({
    id: PART_ARCHETYPES.WHEAT_KERNEL,
    label: "Wheat Kernel",
    radius: 13,
    minMm: 14,
    maxMm: 28,
    color: "#e6be6c",
    accentColor: "#8a5d1b",
    isReject: false,
  }),
  [PART_ARCHETYPES.BARLEY_POD]: Object.freeze({
    id: PART_ARCHETYPES.BARLEY_POD,
    label: "Barley Pod",
    radius: 15,
    minMm: 22,
    maxMm: 38,
    color: "#d49a4a",
    accentColor: "#6e4618",
    isReject: false,
  }),
  [PART_ARCHETYPES.OAT_HUSK]: Object.freeze({
    id: PART_ARCHETYPES.OAT_HUSK,
    label: "Oat Husk",
    radius: 12,
    minMm: 12,
    maxMm: 24,
    color: "#f0dfa8",
    accentColor: "#9c7c3e",
    isReject: false,
  }),
  [PART_ARCHETYPES.RYE_BEAD]: Object.freeze({
    id: PART_ARCHETYPES.RYE_BEAD,
    label: "Rye Bead",
    radius: 14,
    minMm: 30,
    maxMm: 48,
    color: "#b87a42",
    accentColor: "#573215",
    isReject: false,
  }),
  [PART_ARCHETYPES.MILLET_CORE]: Object.freeze({
    id: PART_ARCHETYPES.MILLET_CORE,
    label: "Millet Core",
    radius: 16,
    minMm: 40,
    maxMm: 56,
    color: "#f3c766",
    accentColor: "#7a5216",
    isReject: false,
  }),
  [PART_ARCHETYPES.CRACKED_REJECT]: Object.freeze({
    id: PART_ARCHETYPES.CRACKED_REJECT,
    label: "Cracked Reject",
    radius: 14,
    minMm: 14,
    maxMm: 54,
    color: "#a85c52",
    accentColor: "#3a1b17",
    isReject: true,
  }),
});

export const CLEAN_ARCHETYPE_IDS = Object.freeze([
  PART_ARCHETYPES.WHEAT_KERNEL,
  PART_ARCHETYPES.BARLEY_POD,
  PART_ARCHETYPES.OAT_HUSK,
  PART_ARCHETYPES.RYE_BEAD,
  PART_ARCHETYPES.MILLET_CORE,
]);

export const MIN_FAIR_SPAWN_GAP_S = 1.15;

function chooseArchetypeForWidth(rng, widthMm, isReject) {
  if (isReject) return ARCHETYPE_CATALOG[PART_ARCHETYPES.CRACKED_REJECT];

  const matching = CLEAN_ARCHETYPE_IDS
    .map((id) => ARCHETYPE_CATALOG[id])
    .filter((a) => widthMm >= a.minMm && widthMm <= a.maxMm);

  if (matching.length > 0) return rng.pick(matching);
  return ARCHETYPE_CATALOG[PART_ARCHETYPES.BARLEY_POD];
}

function generateSpec(rng, opts, prevWidthMm) {
  const minMm = clamp(opts.minMm ?? CALIPER.MIN_MM + 2, CALIPER.MIN_MM, CALIPER.MAX_MM - 2);
  const maxMm = clamp(opts.maxMm ?? CALIPER.MAX_MM - 2, minMm + 2, CALIPER.MAX_MM);
  const isReject = opts.isReject === true;

  let widthMm;
  if (prevWidthMm !== null && typeof opts.maxJumpMm === "number" && opts.maxJumpMm > 0) {
    const lo = Math.max(minMm, prevWidthMm - opts.maxJumpMm);
    const hi = Math.min(maxMm, prevWidthMm + opts.maxJumpMm);
    widthMm = rng.float(lo, hi);
  } else {
    widthMm = rng.float(minMm, maxMm);
  }

  // Round to 0.2 mm precision step so caliper fine-stepping always hits exact targets.
  widthMm = snapCaliperMm(widthMm, CALIPER.FINE_STEP_MM);
  const archetype = chooseArchetypeForWidth(rng, widthMm, isReject);

  return {
    archetype: archetype.id,
    isReject,
    widthMm,
    radius: archetype.radius,
    color: archetype.color,
    accentColor: archetype.accentColor,
    fromReserve: Boolean(opts.fromReserve),
  };
}

/**
 * Builds a deterministic fair-spaced wave spawner with a self-replenishing reserve deck.
 *
 * @param {{
 *   seed?: number | string,
 *   spawnX?: number,
 *   spawnY?: number,
 *   spawnVx?: number,
 *   spawnVy?: number,
 *   waves?: Array<{
 *     count: number,
 *     spawnIntervalS?: number,
 *     rejectChance?: number,
 *     minMm?: number,
 *     maxMm?: number,
 *     maxJumpMm?: number,
 *     banner?: string,
 *   }>,
 *   reserveSize?: number,
 * }} [options]
 */
export function createWaveSpawner(options = {}) {
  let rng = createRng(options.seed ?? 0x1454);
  let spawnX = options.spawnX ?? 140;
  let spawnY = options.spawnY ?? 120;
  let spawnVx = options.spawnVx ?? 120;
  let spawnVy = options.spawnVy ?? 0;

  let waves = [];
  let waveIndex = 0;
  let spawnedInWave = 0;
  let totalSpawned = 0;
  let reserveSpawned = 0;
  let timerS = 0;
  let partSeq = 0;
  let lastWidthMm = null;
  let reserveDeck = [];
  let reserveSize = Math.max(6, Math.floor(options.reserveSize ?? 12));

  function buildReserveDeck(count, baseOpts = {}) {
    const deck = [];
    const rejectCount = baseOpts.rejectChance > 0 ? Math.max(1, Math.round(count * baseOpts.rejectChance * 0.6)) : 0;
    const flags = [];
    for (let i = 0; i < count; i++) flags.push(i < rejectCount);
    const shuffledFlags = rng.shuffle(flags);

    for (let i = 0; i < count; i++) {
      const spec = generateSpec(
        rng,
        {
          minMm: baseOpts.minMm ?? 14,
          maxMm: baseOpts.maxMm ?? 54,
          maxJumpMm: baseOpts.maxJumpMm ?? 18,
          isReject: shuffledFlags[i],
          fromReserve: true,
        },
        lastWidthMm
      );
      lastWidthMm = spec.widthMm;
      deck.push(spec);
    }
    return deck;
  }

  function configure(nextOptions = {}) {
    rng = createRng(nextOptions.seed ?? options.seed ?? 0x1454);
    spawnX = nextOptions.spawnX ?? spawnX;
    spawnY = nextOptions.spawnY ?? spawnY;
    spawnVx = nextOptions.spawnVx ?? spawnVx;
    spawnVy = nextOptions.spawnVy ?? spawnVy;
    reserveSize = Math.max(6, Math.floor(nextOptions.reserveSize ?? reserveSize));

    const inputWaves = Array.isArray(nextOptions.waves) && nextOptions.waves.length > 0
      ? nextOptions.waves
      : [{ count: 12, spawnIntervalS: 2.0, rejectChance: 0, minMm: 16, maxMm: 52, maxJumpMm: 16 }];

    waves = inputWaves.map((w) => ({
      ...w,
      count: Math.max(1, Math.floor(w.count || 1)),
      spawnIntervalS: Math.max(MIN_FAIR_SPAWN_GAP_S, w.spawnIntervalS ?? 2.0),
      rejectChance: clamp(w.rejectChance ?? 0, 0, 0.45),
    }));

    waveIndex = 0;
    spawnedInWave = 0;
    totalSpawned = 0;
    reserveSpawned = 0;
    timerS = 0.4; // brief initial lead-in before first part drops
    partSeq = 0;
    lastWidthMm = null;

    const lastWave = waves[waves.length - 1];
    reserveDeck = buildReserveDeck(reserveSize, lastWave);
  }

  function popNextSpec() {
    if (waveIndex < waves.length) {
      const wave = waves[waveIndex];
      const isReject = wave.rejectChance > 0 && rng.bool(wave.rejectChance);
      const spec = generateSpec(
        rng,
        {
          minMm: wave.minMm,
          maxMm: wave.maxMm,
          maxJumpMm: wave.maxJumpMm,
          isReject,
          fromReserve: false,
        },
        lastWidthMm
      );
      lastWidthMm = spec.widthMm;
      spawnedInWave++;
      if (spawnedInWave >= wave.count) {
        waveIndex++;
        spawnedInWave = 0;
      }
      return { spec, wave, waveChanged: spawnedInWave === 0 };
    }

    // Reserve part deck keeps level winnable while integrity remains!
    if (reserveDeck.length === 0) {
      const refWave = waves[waves.length - 1];
      reserveDeck = buildReserveDeck(reserveSize, refWave);
    }
    const spec = reserveDeck.shift();
    reserveSpawned++;
    return { spec, wave: waves[waves.length - 1], waveChanged: false };
  }

  function spawnNext(partPool) {
    const slot = partPool.acquire();
    if (!slot) return null;

    const { spec, wave, waveChanged } = popNextSpec();
    slot.id = `part-${++partSeq}`;
    slot.archetype = spec.archetype;
    slot.isReject = spec.isReject;
    slot.widthMm = spec.widthMm;
    slot.radius = spec.radius;
    slot.color = spec.color;
    slot.accentColor = spec.accentColor;
    slot.fromReserve = spec.fromReserve;
    slot.x = spawnX;
    slot.y = spawnY;
    slot.vx = spawnVx;
    slot.vy = spawnVy;
    slot.stuckAnchorX = spawnX;
    slot.stuckAnchorY = spawnY;
    totalSpawned++;

    return {
      part: slot,
      waveIndex: Math.min(waveIndex, Math.max(0, waves.length - 1)),
      waveChanged,
      banner: waveChanged && waveIndex < waves.length ? (waves[waveIndex].banner ?? "") : "",
      fromReserve: spec.fromReserve,
      nextIntervalS: wave?.spawnIntervalS ?? 2.0,
    };
  }

  /**
   * Advances spawn timer and spawns fairly spaced parts while quota remains unmet
   * and integrity > 0.
   */
  function update(dt, partPool, status) {
    if (dt <= 0 || !partPool) return null;
    if (status && (status.integrity <= 0 || status.sorted >= status.quota)) {
      return null;
    }

    timerS -= dt;
    if (timerS > 0) return null;

    const spawned = spawnNext(partPool);
    if (!spawned) {
      // Pool saturated; retry shortly without dropping the deck item.
      timerS = 0.25;
      return null;
    }

    timerS = Math.max(MIN_FAIR_SPAWN_GAP_S, spawned.nextIntervalS);
    return spawned;
  }

  function getProgress() {
    return {
      waveIndex: Math.min(waveIndex, Math.max(0, waves.length - 1)),
      waveCount: waves.length,
      inReserve: waveIndex >= waves.length,
      reserveRemaining: reserveDeck.length,
      totalSpawned,
      reserveSpawned,
    };
  }

  configure(options);

  return {
    configure,
    spawnNext,
    update,
    getProgress,
    getArchetypeCount: () => Object.keys(ARCHETYPE_CATALOG).length,
  };
}
