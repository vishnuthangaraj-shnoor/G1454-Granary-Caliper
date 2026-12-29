/**
 * G1454 Granary Caliper — Unified input manager.
 * Handles keyboard, pointer drag, and wheel input with a 120ms action buffer,
 * key-repeat suppression, and focus-loss reset.
 */

import {
  DEFAULT_KEY_BINDINGS,
  INPUT_BUFFER_MS,
  validateKeyBindings,
} from "./constants.js";

const CONTINUOUS_ACTIONS = new Set(["JAW_CLOSE", "JAW_OPEN", "FINE_STEP"]);
const PREVENT_DEFAULT_CODES = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Space",
  "Tab",
  "F3",
]);

function defaultNowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function isEditableTarget(target) {
  if (!target || typeof target !== "object") return false;
  if (target.isContentEditable) return true;
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function buildCodeMap(bindings) {
  const map = new Map();
  for (const [action, codes] of Object.entries(bindings)) {
    if (!Array.isArray(codes)) continue;
    for (const code of codes) {
      map.set(code, action);
    }
  }
  return map;
}

/**
 * Creates a unified keyboard / pointer / wheel input manager.
 *
 * @param {{
 *   bindings?: Record<string, string[]>,
 *   bufferMs?: number,
 *   element?: EventTarget | null,
 *   toWorld?: ((clientX: number, clientY: number) => { x: number, y: number }) | null,
 *   onAction?: ((action: string, meta?: object) => void) | null,
 *   onDragStart?: ((pointer: object) => void) | null,
 *   onDragMove?: ((pointer: object) => void) | null,
 *   onDragEnd?: ((pointer: object) => void) | null,
 *   onWheel?: ((wheel: { deltaY: number, fine: boolean }) => void) | null,
 *   onReset?: ((reason: string) => void) | null,
 *   now?: () => number,
 *   targetWindow?: EventTarget | null,
 *   targetDocument?: Document | EventTarget | null,
 * }} [options]
 */
export function createInputManager(options = {}) {
  const bindings = options.bindings ?? DEFAULT_KEY_BINDINGS;
  const check = validateKeyBindings(bindings);
  if (!check.valid) {
    throw new Error(`Invalid key bindings: ${check.errors.join(" ")}`);
  }

  const bufferMs = Math.max(0, options.bufferMs ?? INPUT_BUFFER_MS);
  const codeToAction = buildCodeMap(bindings);
  const now = options.now ?? defaultNowMs;
  const toWorld = typeof options.toWorld === "function"
    ? options.toWorld
    : (clientX, clientY) => ({ x: clientX, y: clientY });

  const win = options.targetWindow !== undefined
    ? options.targetWindow
    : (typeof window !== "undefined" ? window : null);
  const doc = options.targetDocument !== undefined
    ? options.targetDocument
    : (typeof document !== "undefined" ? document : null);
  let element = options.element ?? null;

  /** @type {Set<string>} */
  const heldCodes = new Set();
  /** @type {Array<{ action: string, queuedAtMs: number, meta: object | null }>} */
  const actionBuffer = [];

  const pointer = {
    active: false,
    pointerId: null,
    button: 0,
    startX: 0,
    startY: 0,
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    totalDx: 0,
    totalDy: 0,
    shiftKey: false,
  };

  let wheelAccumY = 0;
  let wheelFine = false;
  let attached = false;

  function pruneExpired(tMs = now()) {
    if (actionBuffer.length === 0) return;
    let write = 0;
    for (let i = 0; i < actionBuffer.length; i++) {
      const entry = actionBuffer[i];
      if (tMs - entry.queuedAtMs <= bufferMs) {
        actionBuffer[write++] = entry;
      }
    }
    actionBuffer.length = write;
  }

  function queueAction(action, meta = null) {
    const tMs = now();
    pruneExpired(tMs);
    actionBuffer.push({ action, queuedAtMs: tMs, meta });
    if (actionBuffer.length > 32) {
      actionBuffer.shift();
    }
    if (typeof options.onAction === "function") {
      options.onAction(action, meta ?? undefined);
    }
  }

  function consumeAction(action) {
    const tMs = now();
    pruneExpired(tMs);
    for (let i = 0; i < actionBuffer.length; i++) {
      if (actionBuffer[i].action === action) {
        const [entry] = actionBuffer.splice(i, 1);
        return entry;
      }
    }
    return null;
  }

  function hasBuffered(action) {
    pruneExpired(now());
    return actionBuffer.some((entry) => entry.action === action);
  }

  function drainActions() {
    pruneExpired(now());
    if (actionBuffer.length === 0) return [];
    const copy = actionBuffer.slice();
    actionBuffer.length = 0;
    return copy;
  }

  function isActionHeld(action) {
    const codes = bindings[action];
    if (!Array.isArray(codes)) return false;
    for (const code of codes) {
      if (heldCodes.has(code)) return true;
    }
    return false;
  }

  function getJawAxis() {
    const close = isActionHeld("JAW_CLOSE") ? 1 : 0;
    const open = isActionHeld("JAW_OPEN") ? 1 : 0;
    return open - close;
  }

  function isFineStepHeld() {
    return isActionHeld("FINE_STEP");
  }

  function consumeWheel() {
    const rawDelta = wheelAccumY;
    const fine = wheelFine || isFineStepHeld();
    wheelAccumY = 0;
    wheelFine = false;
    return { deltaY: rawDelta, fine };
  }

  function handleKeyDown(event) {
    const code = event?.code;
    if (!code) return;

    const action = codeToAction.get(code);
    if (!action) return;

    if (isEditableTarget(event.target) && code !== "Escape" && code !== "F3") {
      return;
    }

    if (PREVENT_DEFAULT_CODES.has(code) && typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    const alreadyHeld = heldCodes.has(code);
    heldCodes.add(code);

    if (CONTINUOUS_ACTIONS.has(action)) {
      return;
    }

    // Strict repeat suppression for one-shot actions
    if (event.repeat || alreadyHeld) {
      return;
    }

    queueAction(action, {
      code,
      shiftKey: Boolean(event.shiftKey),
      source: "keyboard",
    });
  }

  function handleKeyUp(event) {
    const code = event?.code;
    if (!code) return;
    heldCodes.delete(code);
  }

  function updatePointerCoords(event) {
    const pt = toWorld(event.clientX ?? 0, event.clientY ?? 0);
    pointer.dx = pt.x - pointer.x;
    pointer.dy = pt.y - pointer.y;
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.totalDx = pt.x - pointer.startX;
    pointer.totalDy = pt.y - pointer.startY;
    pointer.shiftKey = Boolean(event.shiftKey);
  }

  function handlePointerDown(event) {
    if (pointer.active) return;
    if (typeof event.button === "number" && event.button !== 0) return;

    const pt = toWorld(event.clientX ?? 0, event.clientY ?? 0);
    pointer.active = true;
    pointer.pointerId = event.pointerId ?? 0;
    pointer.button = event.button ?? 0;
    pointer.startX = pt.x;
    pointer.startY = pt.y;
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.dx = 0;
    pointer.dy = 0;
    pointer.totalDx = 0;
    pointer.totalDy = 0;
    pointer.shiftKey = Boolean(event.shiftKey);

    if (element && typeof element.setPointerCapture === "function" && event.pointerId !== undefined) {
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failure on synthetic or detached pointers.
      }
    }

    if (typeof options.onDragStart === "function") {
      options.onDragStart({ ...pointer });
    }
  }

  function handlePointerMove(event) {
    if (!pointer.active) return;
    if (event.pointerId !== undefined && pointer.pointerId !== event.pointerId) return;
    updatePointerCoords(event);
    if (typeof options.onDragMove === "function") {
      options.onDragMove({ ...pointer });
    }
  }

  function endDrag(event, cancelled = false) {
    if (!pointer.active) return;
    if (event && event.pointerId !== undefined && pointer.pointerId !== event.pointerId) return;

    if (event && !cancelled) {
      updatePointerCoords(event);
    }

    const snap = { ...pointer, cancelled };
    const id = pointer.pointerId;
    pointer.active = false;
    pointer.pointerId = null;
    pointer.dx = 0;
    pointer.dy = 0;

    if (element && typeof element.releasePointerCapture === "function" && id !== null) {
      try {
        element.releasePointerCapture(id);
      } catch {
        // Safe to ignore.
      }
    }

    if (typeof options.onDragEnd === "function") {
      options.onDragEnd(snap);
    }
  }

  function handlePointerUp(event) {
    endDrag(event, false);
  }

  function handlePointerCancel(event) {
    endDrag(event, true);
  }

  function handleWheel(event) {
    const rawY = Number(event?.deltaY) || 0;
    if (rawY === 0) return;

    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    wheelAccumY += rawY;
    wheelFine = wheelFine || Boolean(event.shiftKey);

    if (typeof options.onWheel === "function") {
      options.onWheel({ deltaY: rawY, fine: Boolean(event.shiftKey) || isFineStepHeld() });
    }
  }

  function resetState(reason = "manual") {
    heldCodes.clear();
    actionBuffer.length = 0;
    wheelAccumY = 0;
    wheelFine = false;
    if (pointer.active) {
      endDrag(null, true);
    }
    if (typeof options.onReset === "function") {
      options.onReset(reason);
    }
  }

  function handleBlur() {
    resetState("blur");
  }

  function handleVisibilityChange() {
    const hidden = doc && "hidden" in doc ? Boolean(doc.hidden) : false;
    if (hidden) {
      resetState("visibility");
    }
  }

  function attach(nextElement = element) {
    if (attached) detach();
    element = nextElement ?? null;

    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("keydown", handleKeyDown);
      win.addEventListener("keyup", handleKeyUp);
      win.addEventListener("blur", handleBlur);
    }
    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", handleVisibilityChange);
    }
    if (element && typeof element.addEventListener === "function") {
      element.addEventListener("pointerdown", handlePointerDown);
      element.addEventListener("pointermove", handlePointerMove);
      element.addEventListener("pointerup", handlePointerUp);
      element.addEventListener("pointercancel", handlePointerCancel);
      element.addEventListener("wheel", handleWheel, { passive: false });
    }

    attached = true;
  }

  function detach() {
    if (!attached) return;

    if (win && typeof win.removeEventListener === "function") {
      win.removeEventListener("keydown", handleKeyDown);
      win.removeEventListener("keyup", handleKeyUp);
      win.removeEventListener("blur", handleBlur);
    }
    if (doc && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (element && typeof element.removeEventListener === "function") {
      element.removeEventListener("pointerdown", handlePointerDown);
      element.removeEventListener("pointermove", handlePointerMove);
      element.removeEventListener("pointerup", handlePointerUp);
      element.removeEventListener("pointercancel", handlePointerCancel);
      element.removeEventListener("wheel", handleWheel);
    }

    attached = false;
    resetState("detach");
  }

  return {
    attach,
    detach,
    resetState,
    queueAction,
    consumeAction,
    hasBuffered,
    drainActions,
    isActionHeld,
    getJawAxis,
    isFineStepHeld,
    consumeWheel,
    getPointer: () => ({ ...pointer }),
    isAttached: () => attached,
  };
}
