/**
 * G1454 Granary Caliper — Global error boundary with deduplication.
 * Captures uncaught errors & rejected promises, logs them, and invokes
 * safe recovery without alert spam.
 */

export function installErrorBoundary(options = {}) {
  const {
    logger = null,
    onFatalError = null,
    targetWindow = typeof window !== "undefined" ? window : null,
    dedupeWindowMs = 2000,
  } = options;

  let lastSig = "";
  let lastAtMs = 0;
  let installed = false;

  function report(source, errorLike) {
    const err = errorLike instanceof Error
      ? errorLike
      : new Error(typeof errorLike === "string" ? errorLike : (errorLike?.message ?? "Unknown error"));
    const sig = `${source}:${err.name}:${err.message}`;
    const now = Date.now();
    if (sig === lastSig && now - lastAtMs < dedupeWindowMs) {
      return false;
    }
    lastSig = sig;
    lastAtMs = now;

    logger?.error?.("FAULT", `${source}: ${err.message}`, { error: err });
    if (typeof onFatalError === "function") {
      try {
        onFatalError(err, source);
      } catch {
        // Never allow recovery handler to throw recursively.
      }
    }
    return true;
  }

  function handleWindowError(event) {
    const err = event?.error ?? new Error(event?.message || "Uncaught script error");
    report("error", err);
  }

  function handleRejection(event) {
    report("unhandledrejection", event?.reason ?? new Error("Unhandled promise rejection"));
  }

  function install() {
    if (installed || !targetWindow || typeof targetWindow.addEventListener !== "function") return;
    targetWindow.addEventListener("error", handleWindowError);
    targetWindow.addEventListener("unhandledrejection", handleRejection);
    installed = true;
  }

  function uninstall() {
    if (!installed || !targetWindow || typeof targetWindow.removeEventListener !== "function") return;
    targetWindow.removeEventListener("error", handleWindowError);
    targetWindow.removeEventListener("unhandledrejection", handleRejection);
    installed = false;
  }

  install();

  return {
    report,
    uninstall,
    isInstalled: () => installed,
  };
}
