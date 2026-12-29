/**
 * G1454 Granary Caliper — Resettable simulation world state container.
 * Pure, DOM-free ES6+ module.
 */

import { EMP_STATES, SCORING } from "./constants.js";

function createDefaultStatus(quota = 0, integrity = SCORING.DEFAULT_INTEGRITY) {
  return {
    quota,
    sorted: 0,
    rejectedSaved: 0,
    lost: 0,
    contaminated: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
    multiplier: SCORING.MIN_MULTIPLIER,
    perfectCount: 0,
    goodCount: 0,
    looseCount: 0,
    pinchedCount: 0,
    integrity,
    maxIntegrity: integrity,
    accuracy: 1,
  };
}

function createDefaultEmp() {
  return {
    mode: EMP_STATES.DISABLED,
    timerS: 0,
    intervalS: 0,
    warnS: 0,
    lockS: 0,
    targetSwitchId: null,
    secondarySwitchId: null,
    lockedSwitches: {},
    overcharge: false,
  };
}

function createDefaultWave() {
  return {
    index: 0,
    spawnedInWave: 0,
    nextSpawnTimerS: 0,
    activeBanner: "",
    bannerTimerS: 0,
  };
}

function createDefaultShake() {
  return {
    x: 0,
    y: 0,
    magnitude: 0,
    timerS: 0,
  };
}

/**
 * Creates a clean, resettable simulation world state.
 */
export function createWorldState() {
  return {
    levelId: 0,
    seed: 0x1454,
    simTime: 0,
    realTime: 0,
    tick: 0,
    hitstopS: 0,
    countdownS: 0,
    elapsedS: 0,
    activeStationIndex: 0,
    lastUsedSwitchId: null,
    previousSwitchId: null,
    level: null,
    chutes: [],
    calipers: [],
    diverters: [],
    bins: [],
    augers: [],
    switches: [],
    status: createDefaultStatus(),
    emp: createDefaultEmp(),
    wave: createDefaultWave(),
    shake: createDefaultShake(),
    pools: {
      parts: [],
      particles: [],
      callouts: [],
    },
    flags: {
      paused: false,
      autoPaused: false,
      outcomeReason: "",
      firstGestureDone: false,
    },
  };
}

/**
 * Resets an existing world state in place so references stay valid across restarts.
 *
 * @param {ReturnType<typeof createWorldState>} world
 * @param {{ levelId?: number, seed?: number, quota?: number, integrity?: number, keepGestureFlag?: boolean }} [options]
 */
export function resetWorldState(world, options = {}) {
  const preserveGesture = options.keepGestureFlag ?? world.flags.firstGestureDone;

  world.levelId = options.levelId ?? 0;
  world.seed = options.seed ?? 0x1454;
  world.simTime = 0;
  world.realTime = 0;
  world.tick = 0;
  world.hitstopS = 0;
  world.countdownS = 0;
  world.elapsedS = 0;
  world.activeStationIndex = 0;
  world.lastUsedSwitchId = null;
  world.previousSwitchId = null;
  world.level = null;

  world.chutes.length = 0;
  world.calipers.length = 0;
  world.diverters.length = 0;
  world.bins.length = 0;
  world.augers.length = 0;
  world.switches.length = 0;

  world.status = createDefaultStatus(options.quota ?? 0, options.integrity ?? SCORING.DEFAULT_INTEGRITY);
  world.emp = createDefaultEmp();
  world.wave = createDefaultWave();
  world.shake = createDefaultShake();

  if (Array.isArray(world.pools.parts)) world.pools.parts.length = 0;
  if (Array.isArray(world.pools.particles)) world.pools.particles.length = 0;
  if (Array.isArray(world.pools.callouts)) world.pools.callouts.length = 0;

  world.flags.paused = false;
  world.flags.autoPaused = false;
  world.flags.outcomeReason = "";
  world.flags.firstGestureDone = Boolean(preserveGesture);

  return world;
}
