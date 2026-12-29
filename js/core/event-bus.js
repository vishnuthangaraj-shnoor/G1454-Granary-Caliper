/**
 * G1454 Granary Caliper — Scoped pub/sub event bus with error isolation.
 * Pure, DOM-free ES6+ module.
 */

/**
 * Creates a pub/sub event bus supporting scoped subscriptions for leak-free cleanup.
 *
 * @param {{ onError?: (event: string, error: unknown) => void }} [options]
 */
export function createEventBus(options = {}) {
  const onError = typeof options.onError === "function" ? options.onError : null;

  /** @type {Map<string, Set<{ fn: Function, once: boolean, scopeId: symbol | null }>>} */
  const channels = new Map();
  let nextScopeCounter = 0;

  function ensureChannel(event) {
    let set = channels.get(event);
    if (!set) {
      set = new Set();
      channels.set(event, set);
    }
    return set;
  }

  function addListener(event, handler, once = false, scopeId = null) {
    if (typeof event !== "string" || event.length === 0) {
      throw new TypeError("Event name must be a non-empty string.");
    }
    if (typeof handler !== "function") {
      throw new TypeError(`Listener for "${event}" must be a function.`);
    }

    const set = ensureChannel(event);
    const entry = { fn: handler, once, scopeId };
    set.add(entry);

    return () => {
      const current = channels.get(event);
      if (!current) return;
      current.delete(entry);
      if (current.size === 0) channels.delete(event);
    };
  }

  function on(event, handler) {
    return addListener(event, handler, false, null);
  }

  function once(event, handler) {
    return addListener(event, handler, true, null);
  }

  function off(event, handler) {
    const set = channels.get(event);
    if (!set) return false;

    let removed = false;
    for (const entry of Array.from(set)) {
      if (entry.fn === handler) {
        set.delete(entry);
        removed = true;
      }
    }
    if (set.size === 0) channels.delete(event);
    return removed;
  }

  function emit(event, payload = undefined) {
    const set = channels.get(event);
    if (!set || set.size === 0) return 0;

    // Snapshot so listeners can safely unsubscribe or subscribe during emit.
    const snapshot = Array.from(set);
    let invoked = 0;

    for (const entry of snapshot) {
      if (!set.has(entry)) continue;
      if (entry.once) {
        set.delete(entry);
      }
      try {
        entry.fn(payload, event);
        invoked++;
      } catch (error) {
        if (onError) onError(event, error);
      }
    }

    if (set.size === 0) channels.delete(event);
    return invoked;
  }

  function removeScope(scopeId) {
    let removed = 0;
    for (const [event, set] of Array.from(channels.entries())) {
      for (const entry of Array.from(set)) {
        if (entry.scopeId === scopeId) {
          set.delete(entry);
          removed++;
        }
      }
      if (set.size === 0) channels.delete(event);
    }
    return removed;
  }

  /**
   * Creates a namespaced scope whose listeners can all be disposed at once.
   *
   * @param {string} [namespace=""]
   */
  function scope(namespace = "") {
    const prefix = namespace ? `${namespace}:` : "";
    const scopeId = Symbol(`bus-scope-${++nextScopeCounter}`);
    let disposed = false;

    function resolve(event) {
      return prefix ? `${prefix}${event}` : event;
    }

    return {
      namespace,
      on(event, handler) {
        if (disposed) return () => {};
        return addListener(resolve(event), handler, false, scopeId);
      },
      once(event, handler) {
        if (disposed) return () => {};
        return addListener(resolve(event), handler, true, scopeId);
      },
      off(event, handler) {
        return off(resolve(event), handler);
      },
      emit(event, payload = undefined) {
        return emit(resolve(event), payload);
      },
      dispose() {
        if (disposed) return 0;
        disposed = true;
        return removeScope(scopeId);
      },
      get isDisposed() {
        return disposed;
      },
    };
  }

  function listenerCount(event) {
    if (event !== undefined) {
      return channels.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const set of channels.values()) total += set.size;
    return total;
  }

  function eventNames() {
    return Array.from(channels.keys());
  }

  function clear(event) {
    if (event !== undefined) {
      channels.delete(event);
    } else {
      channels.clear();
    }
  }

  return {
    on,
    once,
    off,
    emit,
    scope,
    listenerCount,
    eventNames,
    clear,
  };
}

export const eventBus = createEventBus();
