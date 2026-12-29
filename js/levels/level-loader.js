/**
 * G1454 Granary Caliper — Atomic level loader.
 * Validates strictly before mutating state, then resets world, clears pools,
 * seeds RNG & spawner, hydrates entities/switches/EMP, rebuilds background cache,
 * and initializes the wave director.
 */

import { SCORING } from "../core/constants.js";
import { hashSeed } from "../core/rng.js";
import { resetWorldState } from "../core/world-state.js";
import { createAuger } from "../engine/augers.js";
import { createBin } from "../engine/bins-scoring.js";
import { createCaliper } from "../engine/caliper.js";
import { createChuteSegment } from "../engine/physics.js";
import { createDiverter, toggleDiverter, triggerPurge } from "../engine/switches.js";
import { assertValidLevel } from "./level-validator.js";
import { getLevel } from "./registry.js";

/**
 * Atomically loads a validated level into the live simulation subsystems.
 * If validation fails, throws BEFORE modifying world, pools, or cache.
 *
 * @param {number | object} levelOrId
 * @param {{
 *   world: object,
 *   pools?: object | null,
 *   switchRegistry?: object | null,
 *   spawner?: object | null,
 *   emp?: object | null,
 *   backgroundCache?: object | null,
 *   waveDirector?: object | null,
 *   rng?: object | null,
 *   dpr?: number,
 *   seedOverride?: number | string,
 * }} deps
 */
export function loadLevelAtomic(levelOrId, deps) {
  const level = typeof levelOrId === "number" ? getLevel(levelOrId) : levelOrId;
  if (!level) {
    throw new Error(`Level "${levelOrId}" not found in registry.`);
  }

  // Phase 1: Validate strictly BEFORE touching any live state (atomic guarantee!)
  assertValidLevel(level);

  const {
    world,
    pools = null,
    switchRegistry = null,
    spawner = null,
    emp = null,
    backgroundCache = null,
    waveDirector = null,
    rng = null,
    dpr = 1,
    seedOverride = undefined,
  } = deps;

  const seed = hashSeed(seedOverride ?? level.seed ?? `G1454-L${level.id}`);

  // Phase 2: Reset world & clear all pools
  resetWorldState(world, {
    levelId: level.id,
    seed,
    quota: level.quota,
    integrity: level.integrity ?? SCORING.DEFAULT_INTEGRITY,
  });
  world.level = level;

  if (pools && typeof pools.clearAll === "function") {
    pools.clearAll();
  }

  // Phase 3: Seed RNG
  if (rng && typeof rng.reset === "function") {
    rng.reset(seed);
  }

  // Phase 4: Hydrate entities
  world.chutes = level.chutes.map((c) => createChuteSegment(c));
  world.calipers = level.calipers.map((cal) =>
    createCaliper({ ...cal, toleranceMm: cal.toleranceMm ?? level.toleranceMm })
  );
  world.diverters = (level.diverters ?? []).map((d) => createDiverter(d));
  world.bins = level.bins.map((b) => createBin(b));
  world.augers = (level.augers ?? []).map((a) => createAuger(a));

  // Phase 5: Reset & populate unified switch registry
  if (switchRegistry) {
    switchRegistry.clear();
    for (const div of world.diverters) {
      switchRegistry.register({
        id: div.id,
        kind: "diverter",
        label: div.label,
        hotkey: div.hotkey,
        activeState: div.activeIndex,
        ref: div,
        onActivate: (sw) => {
          sw.activeState = toggleDiverter(div, world.simTime);
          return sw.activeState;
        },
      });
    }

    if (level.hasPurge) {
      switchRegistry.register({
        id: "purge-0",
        kind: "purge",
        label: "PURGE",
        hotkey: "Space",
        cooldownS: level.purgeCooldownS ?? 0.6,
        onActivate: () => triggerPurge(world.calipers, pools?.parts?.items ?? []),
      });
    }

    if (Array.isArray(level.extraSwitches)) {
      for (const extra of level.extraSwitches) {
        switchRegistry.register({
          id: extra.id,
          kind: extra.kind ?? "gate",
          label: extra.label ?? extra.id.toUpperCase(),
          hotkey: extra.hotkey ?? "F",
          cooldownS: extra.cooldownS ?? 0.25,
          activeState: extra.initialState ?? 0,
          onActivate: (sw) => {
            sw.activeState = sw.activeState ? 0 : 1;
            return sw.activeState;
          },
        });
      }
    }
  }

  // Phase 6: Configure EMP
  if (emp) {
    emp.configure(level.emp ?? { enabled: false });
  }

  // Phase 7: Configure deterministic spawner
  if (spawner) {
    spawner.configure({
      seed,
      spawnX: level.spawn?.x ?? 140,
      spawnY: level.spawn?.y ?? 120,
      spawnVx: level.spawn?.vx ?? 130,
      spawnVy: level.spawn?.vy ?? 0,
      waves: level.waves,
      reserveSize: level.reserveSize ?? 12,
    });
  }

  // Phase 8: Rebuild static offscreen background cache once for this level
  if (backgroundCache && typeof backgroundCache.ensure === "function") {
    backgroundCache.ensure(level, dpr);
  }

  // Phase 9: Initialize wave director & Wave 1 banner/overrides
  if (waveDirector) {
    waveDirector.configure(level.waves ?? []);
    if ((level.waves?.length ?? 0) > 0) {
      waveDirector.enterWave(0, { emp, calipers: world.calipers });
    }
  }

  return {
    level,
    seed,
    waveBanner: waveDirector?.getBanner() ?? "",
  };
}
