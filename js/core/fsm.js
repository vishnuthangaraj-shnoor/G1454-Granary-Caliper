/**
 * G1454 Granary Caliper — Guarded Finite State Machine.
 * Flow: BOOT -> MENU -> LEVEL_SELECT -> BRIEFING -> COUNTDOWN -> PLAYING <-> PAUSED
 *       -> LEVEL_COMPLETE / LEVEL_FAILED -> CAMPAIGN_COMPLETE (+ ERROR_RECOVERY)
 * Pure, DOM-free ES6+ module.
 */

import { GAME_STATES } from "./constants.js";

const S = GAME_STATES;

export const DEFAULT_TRANSITIONS = Object.freeze({
  [S.BOOT]: Object.freeze([S.MENU, S.ERROR_RECOVERY]),
  [S.MENU]: Object.freeze([S.LEVEL_SELECT, S.BRIEFING, S.ERROR_RECOVERY]),
  [S.LEVEL_SELECT]: Object.freeze([S.MENU, S.BRIEFING, S.ERROR_RECOVERY]),
  [S.BRIEFING]: Object.freeze([S.COUNTDOWN, S.LEVEL_SELECT, S.MENU, S.ERROR_RECOVERY]),
  [S.COUNTDOWN]: Object.freeze([S.PLAYING, S.PAUSED, S.BRIEFING, S.LEVEL_SELECT, S.MENU, S.ERROR_RECOVERY]),
  [S.PLAYING]: Object.freeze([S.PAUSED, S.LEVEL_COMPLETE, S.LEVEL_FAILED, S.COUNTDOWN, S.ERROR_RECOVERY]),
  [S.PAUSED]: Object.freeze([S.PLAYING, S.COUNTDOWN, S.BRIEFING, S.LEVEL_SELECT, S.MENU, S.ERROR_RECOVERY]),
  [S.LEVEL_COMPLETE]: Object.freeze([S.BRIEFING, S.COUNTDOWN, S.LEVEL_SELECT, S.CAMPAIGN_COMPLETE, S.MENU, S.ERROR_RECOVERY]),
  [S.LEVEL_FAILED]: Object.freeze([S.COUNTDOWN, S.BRIEFING, S.LEVEL_SELECT, S.MENU, S.ERROR_RECOVERY]),
  [S.CAMPAIGN_COMPLETE]: Object.freeze([S.MENU, S.LEVEL_SELECT, S.BRIEFING, S.ERROR_RECOVERY]),
  [S.ERROR_RECOVERY]: Object.freeze([S.BOOT, S.MENU, S.LEVEL_SELECT]),
});

/**
 * Creates a guarded finite state machine.
 *
 * @param {{
 *   initialState?: string,
 *   transitions?: Record<string, readonly string[]>,
 *   onTransition?: (info: { from: string, to: string, reason: string, meta: unknown }) => void,
 *   onInvalidTransition?: (info: { from: string, to: string, reason: string }) => void,
 *   maxHistory?: number,
 * }} [options]
 */
export function createFsm(options = {}) {
  const transitions = options.transitions ?? DEFAULT_TRANSITIONS;
  const initialState = options.initialState ?? S.BOOT;
  const maxHistory = Math.max(8, options.maxHistory ?? 64);

  if (!Object.prototype.hasOwnProperty.call(transitions, initialState)) {
    throw new Error(`Invalid initial FSM state: "${initialState}".`);
  }

  let current = initialState;
  let previous = null;
  const history = [{ state: initialState, from: null, reason: "init" }];

  function canTransition(nextState) {
    const allowed = transitions[current];
    return Array.isArray(allowed) && allowed.includes(nextState);
  }

  function transition(nextState, reason = "", meta = undefined) {
    if (nextState === current) {
      return { ok: false, from: current, to: nextState, reason: "same-state" };
    }

    if (!canTransition(nextState)) {
      const info = { from: current, to: nextState, reason: reason || "disallowed" };
      if (typeof options.onInvalidTransition === "function") {
        options.onInvalidTransition(info);
      }
      return { ok: false, ...info };
    }

    const from = current;
    previous = from;
    current = nextState;

    history.push({ state: nextState, from, reason });
    if (history.length > maxHistory) {
      history.shift();
    }

    const payload = { from, to: nextState, reason, meta };
    if (typeof options.onTransition === "function") {
      options.onTransition(payload);
    }

    return { ok: true, ...payload };
  }

  function reset(targetState = initialState) {
    if (!Object.prototype.hasOwnProperty.call(transitions, targetState)) {
      throw new Error(`Invalid FSM reset state: "${targetState}".`);
    }
    previous = null;
    current = targetState;
    history.length = 0;
    history.push({ state: targetState, from: null, reason: "reset" });
    return current;
  }

  return {
    getState: () => current,
    getPreviousState: () => previous,
    getAllowedTransitions: () => (transitions[current] ? transitions[current].slice() : []),
    getHistory: (limit = history.length) => history.slice(Math.max(0, history.length - limit)),
    canTransition,
    transition,
    is: (state) => current === state,
    reset,
  };
}
