/**
 * G1454 Granary Caliper — Periodic EMP pulse & switch locking system.
 * States: DISABLED | CHARGING | TELEGRAPH | DISCHARGING | COOLDOWN
 * Telegraphs and locks `lastUsedSwitchId` with live-retargeting, safe grounding
 * when no switch was used, and optional overcharge slowing `previousSwitchId`.
 * Pure, DOM-free ES6+ module.
 */

import { EMP_STATES } from "../core/constants.js";
import { clamp } from "../core/math.js";

const DEFAULT_DISCHARGE_S = 0.35;
const DEFAULT_COOLDOWN_S = 1.2;
const DEFAULT_OVERCHARGE_SLOW_FACTOR = 0.5;
const DEFAULT_OVERCHARGE_SLOW_S = 3.0;

/**
 * Creates a periodic EMP controller driven solely by simulation `dt` (pause-safe).
 *
 * @param {{
 *   enabled?: boolean,
 *   intervalS?: number,
 *   warnS?: number,
 *   lockS?: number,
 *   dischargeS?: number,
 *   cooldownS?: number,
 *   overcharge?: boolean,
 *   overchargeSlowFactor?: number,
 *   overchargeSlowS?: number,
 * }} [config]
 */
export function createEmpSystem(config = {}) {
  let enabled = false;
  let intervalS = 14;
  let warnS = 2.5;
  let lockS = 3.0;
  let dischargeS = DEFAULT_DISCHARGE_S;
  let cooldownS = DEFAULT_COOLDOWN_S;
  let chargeS = 9.95;
  let overcharge = false;
  let overchargeSlowFactor = DEFAULT_OVERCHARGE_SLOW_FACTOR;
  let overchargeSlowS = DEFAULT_OVERCHARGE_SLOW_S;

  let state = EMP_STATES.DISABLED;
  let timerS = 0;
  let targetSwitchId = null;
  let secondarySwitchId = null;
  let groundedCount = 0;
  let dischargeCount = 0;

  function recomputeDurations() {
    const tail = warnS + dischargeS + cooldownS;
    chargeS = Math.max(0.5, intervalS - tail);
  }

  function configure(nextConfig = {}) {
    enabled = Boolean(nextConfig.enabled);
    intervalS = Math.max(1.5, Number(nextConfig.intervalS) || 14);
    warnS = clamp(Number(nextConfig.warnS) || 2.5, 0.25, intervalS - 0.5);
    lockS = clamp(Number(nextConfig.lockS) || 3.0, 0, Math.max(0, intervalS - 0.01));
    dischargeS = Math.max(0.1, Number(nextConfig.dischargeS) || DEFAULT_DISCHARGE_S);
    cooldownS = Math.max(0.1, Number(nextConfig.cooldownS) || DEFAULT_COOLDOWN_S);
    overcharge = Boolean(nextConfig.overcharge);
    overchargeSlowFactor = clamp(Number(nextConfig.overchargeSlowFactor) || DEFAULT_OVERCHARGE_SLOW_FACTOR, 0.2, 1);
    overchargeSlowS = Math.max(0.5, Number(nextConfig.overchargeSlowS) || DEFAULT_OVERCHARGE_SLOW_S);
    recomputeDurations();
    reset();
  }

  function setOvercharge(flag) {
    overcharge = Boolean(flag);
  }

  function reset() {
    timerS = 0;
    targetSwitchId = null;
    secondarySwitchId = null;
    state = enabled ? EMP_STATES.CHARGING : EMP_STATES.DISABLED;
  }

  function syncTargets(switchRegistry) {
    if (!switchRegistry) {
      targetSwitchId = null;
      secondarySwitchId = null;
      return;
    }
    targetSwitchId = switchRegistry.getLastUsedSwitchId();
    const prev = switchRegistry.getPreviousSwitchId();
    secondarySwitchId = (overcharge && prev && prev !== targetSwitchId) ? prev : null;
  }

  /**
   * Advances the EMP system by `dt` seconds.
   *
   * @param {number} dt
   * @param {ReturnType<typeof import("./switches.js").createSwitchRegistry> | null} switchRegistry
   * @returns {Array<{ type: string, targetSwitchId?: string | null, secondarySwitchId?: string | null, lockS?: number, slowFactor?: number, retargeted?: boolean }>}
   */
  function update(dt, switchRegistry = null) {
    const events = [];
    if (!enabled || state === EMP_STATES.DISABLED || dt <= 0) {
      return events;
    }

    timerS += dt;

    if (state === EMP_STATES.CHARGING) {
      if (timerS >= chargeS) {
        timerS -= chargeS;
        state = EMP_STATES.TELEGRAPH;
        syncTargets(switchRegistry);
        events.push({ type: "TELEGRAPH_START", targetSwitchId, secondarySwitchId });
      }
      return events;
    }

    if (state === EMP_STATES.TELEGRAPH) {
      // Live-retarget if player baits a different switch during telegraph!
      const prevTarget = targetSwitchId;
      syncTargets(switchRegistry);
      if (targetSwitchId !== prevTarget) {
        events.push({
          type: "RETARGET",
          targetSwitchId,
          secondarySwitchId,
          retargeted: true,
        });
      }

      if (timerS >= warnS) {
        timerS -= warnS;
        state = EMP_STATES.DISCHARGING;
        dischargeCount++;

        if (targetSwitchId && switchRegistry) {
          switchRegistry.lockSwitch(targetSwitchId, lockS);
          events.push({
            type: "LOCKED",
            targetSwitchId,
            lockS,
          });
          if (overcharge && secondarySwitchId && secondarySwitchId !== targetSwitchId) {
            switchRegistry.slowSwitch(secondarySwitchId, overchargeSlowFactor, overchargeSlowS);
            events.push({
              type: "OVERCHARGE_SLOW",
              secondarySwitchId,
              slowFactor: overchargeSlowFactor,
              durationS: overchargeSlowS,
            });
          }
        } else {
          groundedCount++;
          events.push({ type: "GROUNDED", targetSwitchId: null });
        }
      }
      return events;
    }

    if (state === EMP_STATES.DISCHARGING) {
      if (timerS >= dischargeS) {
        timerS -= dischargeS;
        state = EMP_STATES.COOLDOWN;
        events.push({ type: "COOLDOWN_START" });
      }
      return events;
    }

    if (state === EMP_STATES.COOLDOWN) {
      if (timerS >= cooldownS) {
        timerS -= cooldownS;
        state = EMP_STATES.CHARGING;
        targetSwitchId = null;
        secondarySwitchId = null;
        events.push({ type: "CHARGE_START" });
      }
    }

    return events;
  }

  function getProgress() {
    if (state === EMP_STATES.DISABLED) return 0;
    if (state === EMP_STATES.CHARGING) return clamp(timerS / chargeS, 0, 1);
    if (state === EMP_STATES.TELEGRAPH) return clamp(timerS / warnS, 0, 1);
    if (state === EMP_STATES.DISCHARGING) return clamp(timerS / dischargeS, 0, 1);
    if (state === EMP_STATES.COOLDOWN) return clamp(timerS / cooldownS, 0, 1);
    return 0;
  }

  function getSnapshot() {
    return {
      enabled,
      state,
      progress: Number(getProgress().toFixed(4)),
      timerS: Number(timerS.toFixed(3)),
      intervalS,
      warnS,
      lockS,
      overcharge,
      targetSwitchId,
      secondarySwitchId,
      dischargeCount,
      groundedCount,
    };
  }

  configure(config);

  return {
    configure,
    setOvercharge,
    reset,
    update,
    getSnapshot,
    getState: () => state,
  };
}
