/**
 * G1454 Granary Caliper — Hidden F3 diagnostic overlay.
 * Includes hitbox/tolerance canvas view, live state inspector,
 * filtered log console, and JSON diagnostic export.
 */

import { downloadDiagnostics } from "../core/diagnostics.js";
import { el } from "./dom-helpers.js";

/**
 * Draws physics hitboxes, sensor lines, tolerance bands, and velocity vectors.
 */
export function renderDebugHitboxes(ctx, world, partPool) {
  if (!ctx || !world) return;
  ctx.save();
  ctx.lineWidth = 1.25;

  // Chute segments & upward normals
  for (const seg of world.chutes ?? []) {
    ctx.strokeStyle = "rgba(95, 214, 148, 0.7)";
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    const mx = (seg.x1 + seg.x2) / 2;
    const my = (seg.y1 + seg.y2) / 2;
    ctx.strokeStyle = "rgba(110, 196, 232, 0.75)";
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + seg.nx * 18, my + seg.ny * 18);
    ctx.stroke();
  }

  // Caliper sensor lines + tolerance readout
  for (const cal of world.calipers ?? []) {
    const sl = cal.sensorLine;
    if (sl) {
      ctx.strokeStyle = "#72d5ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2, sl.y2);
      ctx.stroke();
      ctx.lineWidth = 1.25;
    }
    ctx.fillStyle = "#72d5ff";
    ctx.font = '700 10px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `±${cal.toleranceMm}mm (perf ±${(cal.toleranceMm * 0.35).toFixed(2)})`,
      cal.x - 52,
      cal.y + 52
    );
  }

  // Diverter trigger circles
  for (const div of world.diverters ?? []) {
    ctx.strokeStyle = "rgba(243, 216, 155, 0.75)";
    ctx.beginPath();
    ctx.arc(div.x, div.y, div.radius ?? 32, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Auger radii
  for (const a of world.augers ?? []) {
    ctx.strokeStyle = a.phase === "CLOGGED" ? "#ee6a5e" : "#f0b84f";
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Bin rects
  for (const b of world.bins ?? []) {
    ctx.strokeStyle = b.isReject ? "rgba(238, 106, 94, 0.85)" : "rgba(212, 163, 75, 0.65)";
    ctx.strokeRect(b.x, b.y, b.w, b.h);
  }

  // Active part circles + velocity vectors
  const drawPart = (p) => {
    ctx.strokeStyle = p.contaminated ? "#c77dff" : "#f3d89b";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 160, 80, 0.85)";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.vx * 0.12, p.y + p.vy * 0.12);
    ctx.stroke();
  };
  if (partPool && typeof partPool.forEachActive === "function") {
    partPool.forEachActive(drawPart);
  }
  ctx.restore();
}

export function createDebugOverlay(options = {}) {
  const {
    debugLayer = document.getElementById("debug-layer"),
    logger,
    perf,
    getSnapshot = () => ({}),
  } = options;

  let open = false;
  let hitboxView = false;
  let levelFilter = "";
  let searchFilter = "";
  let refreshTimer = null;

  if (!debugLayer) {
    return {
      isOpen: () => false,
      isHitboxView: () => false,
      toggle() { return false; },
      setOpen() {},
      refresh() {},
      dispose() {},
    };
  }

  const fpsVal = el("span", { className: "debug-metric-value", text: "0" });
  const frameVal = el("span", { className: "debug-metric-value", text: "0ms" });
  const poolVal = el("span", { className: "debug-metric-value", text: "0/0/0" });
  const fsmVal = el("span", { className: "debug-metric-value", text: "-" });
  const empVal = el("span", { className: "debug-metric-value", text: "OFF" });
  const switchVal = el("span", { className: "debug-metric-value", text: "-" });

  const hitboxBtn = el("button", {
    className: "btn",
    type: "button",
    style: "min-height:1.8em;padding:0.15em 0.6em;font-size:0.9em;",
    text: "Hitboxes: OFF",
    onClick: () => {
      hitboxView = !hitboxView;
      hitboxBtn.textContent = `Hitboxes: ${hitboxView ? "ON" : "OFF"}`;
    },
  });

  const levelSelect = el(
    "select",
    {
      className: "debug-select",
      "aria-label": "Filter log level",
      onChange: (e) => {
        levelFilter = e.target.value;
        renderLogs();
      },
    },
    el("option", { value: "", text: "ALL" }),
    el("option", { value: "DEBUG", text: "DEBUG" }),
    el("option", { value: "INFO", text: "INFO" }),
    el("option", { value: "WARN", text: "WARN" }),
    el("option", { value: "ERROR", text: "ERROR" })
  );

  const searchInput = el("input", {
    className: "debug-input",
    type: "search",
    placeholder: "Filter logs...",
    "aria-label": "Search logs",
    onInput: (e) => {
      searchFilter = e.target.value;
      renderLogs();
    },
  });

  const exportBtn = el("button", {
    className: "btn btn-primary",
    type: "button",
    style: "min-height:1.8em;padding:0.15em 0.6em;font-size:0.9em;",
    text: "Export JSON",
    onClick: () => {
      downloadDiagnostics({
        logger,
        perf,
        state: getSnapshot(),
        includeHistory: true,
      });
    },
  });

  const clearBtn = el("button", {
    className: "btn btn-ghost",
    type: "button",
    style: "min-height:1.8em;padding:0.15em 0.6em;font-size:0.9em;",
    text: "Clear",
    onClick: () => {
      logger?.clear?.();
      renderLogs();
    },
  });

  const closeBtn = el("button", {
    className: "btn btn-ghost",
    type: "button",
    style: "min-height:1.8em;padding:0.15em 0.55em;font-size:0.9em;",
    text: "×",
    "aria-label": "Close debug overlay",
    onClick: () => setOpen(false),
  });

  const logsBox = el("div", { className: "debug-logs", role: "log", "aria-live": "off" });

  const drawer = el(
    "aside",
    { className: "debug-drawer", "aria-label": "Diagnostic overlay" },
    el(
      "div",
      { className: "debug-header" },
      el("span", { className: "debug-title", text: "G1454 Diagnostics (F3)" }),
      el("div", { className: "debug-controls" }, hitboxBtn, exportBtn, closeBtn)
    ),
    el(
      "div",
      { className: "debug-metrics" },
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "FPS" }), fpsVal),
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "FRAME/U/R" }), frameVal),
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "POOLS P/FX/C" }), poolVal),
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "STATE" }), fsmVal),
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "EMP" }), empVal),
      el("div", { className: "debug-metric" }, el("span", { className: "debug-metric-label", text: "LAST SW" }), switchVal)
    ),
    el("div", { className: "debug-controls" }, levelSelect, searchInput, clearBtn),
    logsBox
  );

  debugLayer.replaceChildren(drawer);
  debugLayer.hidden = true;

  function renderLogs() {
    if (!logger) return;
    const entries = logger.getEntries({
      level: levelFilter || undefined,
      search: searchFilter || undefined,
      limit: 80,
    });
    const rows = entries.slice().reverse().map((e) =>
      el(
        "div",
        { className: `debug-log-row level-${e.level}` },
        el("span", { text: e.level }),
        el("span", { text: `[${e.category}]` }),
        el("span", { text: e.message })
      )
    );
    logsBox.replaceChildren(...rows);
  }

  function refresh() {
    if (!open) return;
    const p = perf?.getSummary?.() ?? {};
    const snap = getSnapshot() ?? {};
    fpsVal.textContent = String(p.fps ?? 0);
    frameVal.textContent = `${(p.avgFrameMs ?? 0).toFixed(1)}/${(p.avgUpdateMs ?? 0).toFixed(1)}/${(p.avgRenderMs ?? 0).toFixed(1)}`;
    const ps = snap.pools;
    poolVal.textContent = ps
      ? `${ps.parts.active}/${ps.particles.active}/${ps.callouts.active}`
      : "0/0/0";
    fsmVal.textContent = String(snap.fsmState ?? "-");
    empVal.textContent = snap.emp?.enabled ? `${snap.emp.state} (${snap.emp.targetSwitchId ?? "GND"})` : "OFF";
    switchVal.textContent = String(snap.lastUsedSwitchId ?? "-");
    renderLogs();
  }

  function setOpen(nextOpen) {
    open = Boolean(nextOpen);
    debugLayer.hidden = !open;
    if (open) {
      refresh();
      if (!refreshTimer) {
        refreshTimer = setInterval(refresh, 250);
      }
    } else if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  function toggle() {
    setOpen(!open);
    return open;
  }

  function dispose() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  return {
    isOpen: () => open,
    isHitboxView: () => open && hitboxView,
    toggle,
    setOpen,
    refresh,
    dispose,
  };
}
