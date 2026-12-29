/**
 * G1454 Granary Caliper — Application entry point.
 * Connects the global error boundary and session controller.
 */

import { installErrorBoundary } from "./core/error-boundary.js";
import { logger } from "./core/logger.js";
import { createSessionController } from "./game/session-controller.js";

function startApp() {
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("Missing #game-canvas element.");
  }

  const session = createSessionController(canvas);
  installErrorBoundary({
    logger,
    onFatalError: (err) => session.enterErrorRecovery(err),
  });

  window.addEventListener("pagehide", () => session.destroy(), { once: true });
  session.boot();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startApp, { once: true });
} else {
  startApp();
}
