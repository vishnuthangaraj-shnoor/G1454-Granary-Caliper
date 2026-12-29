/**
 * G1454 Granary Caliper — Discrete UI state store.
 * Notifies subscribers only when tracked values actually change.
 * Pure, DOM-free ES6+ module.
 */

import { EMP_STATES, GAME_STATES, SCORING } from "./constants.js";

export function createInitialUiState() {
  return {
    screen: GAME_STATES.BOOT,
    levelId: 1,
    levelName: "",
    waveIndex: 1,
    waveCount: 1,
    quota: 0,
    sorted: 0,
    score: 0,
    multiplier: SCORING.MIN_MULTIPLIER,
    streak: 0,
    accuracy: 1,
    integrity: SCORING.DEFAULT_INTEGRITY,
    maxIntegrity: SCORING.DEFAULT_INTEGRITY,
    empState: EMP_STATES.DISABLED,
    empProgress: 0,
    empTargetId: null,
    countdownValue: 0,
    muted: false,
    debugOpen: false,
    bannerText: "",
    pausedReason: "",
    lastError: null,
    activeModal: null,
    switches: [],
  };
}

/**
 * Creates a discrete UI store with shallow diffing and slice selectors.
 *
 * @param {object} [initial]
 */
export function createUiStore(initial = createInitialUiState()) {
  let state = { ...initial };
  /** @type {Set<(nextState: object, changedKeys: string[]) => void>} */
  const listeners = new Set();

  function getState() {
    return state;
  }

  /**
   * Updates one or more fields and notifies listeners only if at least one value changed.
   *
   * @param {object | ((current: object) => object)} patchOrUpdater
   * @returns {string[]} Keys whose values changed.
   */
  function set(patchOrUpdater) {
    const patch = typeof patchOrUpdater === "function" ? patchOrUpdater(state) : patchOrUpdater;
    if (!patch || typeof patch !== "object") return [];

    const changedKeys = [];
    let next = state;

    for (const key of Object.keys(patch)) {
      const nextVal = patch[key];
      if (!Object.is(state[key], nextVal)) {
        if (next === state) next = { ...state };
        next[key] = nextVal;
        changedKeys.push(key);
      }
    }

    if (changedKeys.length === 0) return [];
    state = next;

    for (const listener of Array.from(listeners)) {
      try {
        listener(state, changedKeys);
      } catch {
        // Keep UI updates isolated from listener faults.
      }
    }
    return changedKeys;
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /**
   * Subscribes to a derived slice and fires only when the selected value changes.
   *
   * @template T
   * @param {(s: object) => T} selector
   * @param {(value: T, prevValue: T) => void} listener
   * @param {(a: T, b: T) => boolean} [equals=Object.is]
   */
  function select(selector, listener, equals = Object.is) {
    let prev = selector(state);
    return subscribe((nextState) => {
      const nextVal = selector(nextState);
      if (!equals(prev, nextVal)) {
        const oldVal = prev;
        prev = nextVal;
        listener(nextVal, oldVal);
      }
    });
  }

  function reset(nextInitial = createInitialUiState()) {
    const keys = new Set([...Object.keys(state), ...Object.keys(nextInitial)]);
    const patch = {};
    for (const key of keys) {
      patch[key] = nextInitial[key];
    }
    return set(patch);
  }

  return {
    getState,
    set,
    subscribe,
    select,
    reset,
    get listenerCount() {
      return listeners.size;
    },
  };
}

export const uiStore = createUiStore();
