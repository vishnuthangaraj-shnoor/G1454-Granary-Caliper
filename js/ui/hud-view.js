/**
 * G1454 Granary Caliper — Discrete-update HUD & overlay banner view.
 * Driven strictly by `uiStore.select(...)` slices so DOM nodes update only on real changes.
 */

import { EMP_STATES, GAME_STATES } from "../core/constants.js";
import { el } from "./dom-helpers.js";

function isHudVisible(screen) {
  return screen === GAME_STATES.COUNTDOWN || screen === GAME_STATES.PLAYING || screen === GAME_STATES.PAUSED;
}

export function createHudView(options = {}) {
  const {
    hudLayer = document.getElementById("hud-layer"),
    overlayLayer = document.getElementById("overlay-layer"),
    store,
    callbacks = {},
  } = options;

  if (!hudLayer || !store) {
    return { dispose() {} };
  }

  const unsubs = [];

  // --- Top HUD elements ---
  const levelVal = el("span", { className: "hud-pill-value", text: "1" });
  const waveVal = el("span", { className: "hud-pill-value", text: "1/1" });
  const quotaVal = el("span", { className: "hud-pill-value", text: "0/0" });
  const scoreVal = el("span", { className: "hud-pill-value", text: "0" });
  const multVal = el("span", { className: "hud-pill-value hud-multiplier", text: "×1" });
  const integrityBox = el("div", { className: "hud-integrity", "aria-label": "Integrity" });
  const empText = el("span", { text: "EMP" });
  const empRing = el("div", { className: "hud-emp-ring", hidden: true }, empText);

  const pauseBtn = el("button", {
    className: "hud-icon-btn",
    type: "button",
    "aria-label": "Pause game (P)",
    title: "Pause (P / Esc)",
    text: "II",
    onClick: () => callbacks.onPauseToggle?.(),
  });
  const restartBtn = el("button", {
    className: "hud-icon-btn",
    type: "button",
    "aria-label": "Restart level (R)",
    title: "Restart (R)",
    text: "↻",
    onClick: () => callbacks.onRestart?.(),
  });
  const muteBtn = el("button", {
    className: "hud-icon-btn",
    type: "button",
    "aria-label": "Toggle mute (M)",
    title: "Mute (M)",
    text: "♪",
    onClick: () => callbacks.onMuteToggle?.(),
  });

  const topBar = el(
    "header",
    { className: "hud-top", role: "region", "aria-label": "Game status HUD" },
    el(
      "div",
      { className: "hud-group" },
      el("div", { className: "hud-pill" }, el("span", { className: "hud-pill-label", text: "LVL" }), levelVal),
      el("div", { className: "hud-pill" }, el("span", { className: "hud-pill-label", text: "WV" }), waveVal),
      el("div", { className: "hud-pill" }, el("span", { className: "hud-pill-label", text: "QUOTA" }), quotaVal),
      el("div", { className: "hud-pill" }, el("span", { className: "hud-pill-label", text: "SCORE" }), scoreVal, multVal)
    ),
    el(
      "div",
      { className: "hud-group" },
      empRing,
      el("div", { className: "hud-pill" }, el("span", { className: "hud-pill-label", text: "INT" }), integrityBox),
      el("div", { className: "hud-actions" }, pauseBtn, restartBtn, muteBtn)
    )
  );

  // --- Bottom switch rack ---
  const switchRack = el("nav", { className: "switch-rack", "aria-label": "Switch rack" });
  const bottomBar = el("div", { className: "hud-bottom" }, switchRack);

  hudLayer.replaceChildren(topBar, bottomBar);
  hudLayer.setAttribute("aria-hidden", "true");
  topBar.hidden = true;
  bottomBar.hidden = true;

  // --- Overlay banner & countdown ---
  const bannerEl = el("div", { className: "overlay-banner anim-fade-in", hidden: true, role: "status" });
  const countdownDigit = el("div", { className: "countdown-digit" });
  const countdownWrap = el("div", { className: "overlay-countdown", hidden: true }, countdownDigit);
  if (overlayLayer) {
    overlayLayer.append(bannerEl, countdownWrap);
  }

  // --- Discrete store subscriptions ---
  unsubs.push(
    store.select(
      (s) => isHudVisible(s.screen),
      (visible) => {
        topBar.hidden = !visible;
        bottomBar.hidden = !visible;
        hudLayer.setAttribute("aria-hidden", visible ? "false" : "true");
      }
    ),
    store.select((s) => s.levelId, (v) => { levelVal.textContent = String(v); }),
    store.select(
      (s) => `${s.waveIndex}/${s.waveCount}`,
      (v) => { waveVal.textContent = v; }
    ),
    store.select(
      (s) => `${s.sorted}/${s.quota}`,
      (v) => { quotaVal.textContent = v; }
    ),
    store.select((s) => s.score, (v) => { scoreVal.textContent = String(v); }),
    store.select((s) => s.multiplier, (v) => { multVal.textContent = `×${v}`; }),
    store.select(
      (s) => `${s.integrity}/${s.maxIntegrity}`,
      () => {
        const { integrity, maxIntegrity } = store.getState();
        const pips = [];
        for (let i = 0; i < maxIntegrity; i++) {
          pips.push(el("span", { className: `hud-integrity-pip${i >= integrity ? " is-lost" : ""}` }));
        }
        integrityBox.replaceChildren(...pips);
      }
    ),
    store.select(
      (s) => `${s.empState}:${Math.round((s.empProgress || 0) * 100)}`,
      () => {
        const { empState, empProgress } = store.getState();
        const active = empState && empState !== EMP_STATES.DISABLED;
        empRing.hidden = !active;
        if (!active) return;
        const pct = Math.round((empProgress || 0) * 100);
        empRing.className = "hud-emp-ring";
        if (empState === EMP_STATES.TELEGRAPH) empRing.classList.add("is-telegraph", "anim-pulse-emp");
        if (empState === EMP_STATES.DISCHARGING) empRing.classList.add("is-discharging");
        empText.textContent = `EMP ${empState.slice(0, 4)} ${pct}%`;
      }
    ),
    store.select(
      (s) => s.muted,
      (muted) => {
        muteBtn.textContent = muted ? "×♪" : "♪";
        muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
        muteBtn.setAttribute("aria-label", muted ? "Unmute audio (M)" : "Mute audio (M)");
      }
    ),
    store.select(
      (s) => s.bannerText,
      (text) => {
        bannerEl.hidden = !text;
        bannerEl.textContent = text || "";
      }
    ),
    store.select(
      (s) => s.countdownValue,
      (val) => {
        if (!val) {
          countdownWrap.hidden = true;
          return;
        }
        countdownWrap.hidden = false;
        countdownDigit.textContent = String(val);
        countdownDigit.classList.remove("anim-countdown");
        void countdownDigit.offsetWidth;
        countdownDigit.classList.add("anim-countdown");
      }
    ),
    store.select(
      (s) => JSON.stringify(s.switches ?? []),
      () => {
        const list = store.getState().switches ?? [];
        const buttons = list.map((sw) => {
          const classes = ["switch-btn"];
          if (sw.isLastUsed) classes.push("is-last-used");
          if (sw.locked) classes.push("is-locked");

          const statusText = sw.locked
            ? `LOCK ${Number(sw.lockTimerS || 0).toFixed(1)}s`
            : (sw.isLastUsed ? "LAST USED" : (sw.slowFactor < 1 ? "SLOWED" : `[${sw.hotkey || "-"}]`));

          return el(
            "button",
            {
              className: classes.join(" "),
              type: "button",
              disabled: Boolean(sw.locked),
              "aria-label": `${sw.label}${sw.locked ? `, locked ${sw.lockTimerS}s` : ""}${sw.isLastUsed ? ", last used" : ""}`,
              onClick: () => callbacks.onSwitchClick?.(sw.id),
            },
            el("span", { className: "switch-tag", text: statusText }),
            el("strong", { text: sw.label })
          );
        });
        switchRack.replaceChildren(...buttons);
      }
    )
  );

  // Sync initial integrity pips
  const initState = store.getState();
  const initPips = [];
  for (let i = 0; i < initState.maxIntegrity; i++) {
    initPips.push(el("span", { className: `hud-integrity-pip${i >= initState.integrity ? " is-lost" : ""}` }));
  }
  integrityBox.replaceChildren(...initPips);

  return {
    dispose() {
      for (const unsub of unsubs) unsub();
      unsubs.length = 0;
      bannerEl.remove();
      countdownWrap.remove();
    },
  };
}
