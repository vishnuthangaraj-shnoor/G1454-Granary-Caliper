/**
 * G1454 Granary Caliper — Discrete-update Screens & Modals view.
 * Covers: Title Menu, 5-Level Select, Briefing, Pause, Results,
 * Campaign Complete, Settings, Credits, and Error Recovery with
 * keyboard navigation and ARIA announcements.
 */

import { GAME_STATES } from "../core/constants.js";
import { announce, el, focusFirstInteractive } from "./dom-helpers.js";

export function createScreensView(options = {}) {
  const {
    screenLayer = document.getElementById("screen-layer"),
    store,
    getLevels = () => [],
    getSave = () => null,
    callbacks = {},
  } = options;

  if (!screenLayer || !store) {
    return { dispose() {}, refresh() {} };
  }

  const unsubs = [];

  function wrapPanel(panelNode, ariaLabel) {
    return el(
      "div",
      { className: "screen-backdrop anim-fade-in", role: "dialog", "aria-modal": "true", "aria-label": ariaLabel },
      panelNode
    );
  }

  function renderMenu() {
    const save = getSave();
    const nextLvl = save?.unlockedLevel ?? 1;
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "G1454 · Precision Grain Sorter" }),
          el("h1", { className: "panel-title", text: "Granary Caliper" }),
          el("p", { className: "panel-subtitle", text: "Calibrate jaws, bait EMP locks, dodge augers across 5 terraced elevators." })
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: nextLvl > 1 ? `Continue (Level ${nextLvl})` : "Start Campaign", onClick: () => callbacks.onSelectLevel?.(nextLvl) }),
          el("button", { className: "btn", type: "button", text: "Level Select", onClick: () => callbacks.onOpenLevelSelect?.() }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Settings", onClick: () => callbacks.onOpenModal?.("settings") }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Credits", onClick: () => callbacks.onOpenModal?.("credits") })
        ),
        el(
          "p",
          { className: "panel-subtitle", style: "text-align:center;font-size:0.8em;" },
          el("span", { className: "keycap", text: "A/D" }), " Jaws · ",
          el("span", { className: "keycap", text: "Shift" }), " 0.2mm · ",
          el("span", { className: "keycap", text: "Q/E/F" }), " Gates · ",
          el("span", { className: "keycap", text: "Space" }), " Purge · ",
          el("span", { className: "keycap", text: "F3" }), " Debug"
        )
      ),
      "Title Menu"
    );
  }

  function renderLevelSelect() {
    const levels = getLevels();
    const save = getSave();
    const unlocked = save?.unlockedLevel ?? 1;

    const cards = levels.map((lvl) => {
      const rec = save?.levels?.[String(lvl.id)];
      const isLocked = lvl.id > unlocked;
      const meta = rec?.bestGrade
        ? `${rec.bestGrade} · ${rec.bestScore} pts`
        : (isLocked ? "LOCKED" : `Quota ${lvl.quota}`);
      return el(
        "button",
        {
          className: `level-card${isLocked ? " is-locked" : ""}`,
          type: "button",
          disabled: isLocked,
          "aria-label": `Level ${lvl.id} ${lvl.name}${isLocked ? " (locked)" : ""}`,
          onClick: () => callbacks.onSelectLevel?.(lvl.id),
        },
        el("span", { className: "level-card-num", text: `LVL ${lvl.id}` }),
        el("span", { className: "level-card-title", text: lvl.name }),
        el("span", { className: "level-card-meta", text: meta })
      );
    });

    return wrapPanel(
      el(
        "section",
        { className: "panel panel-wide anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "5-Level Campaign" }),
          el("h2", { className: "panel-title", text: "Select Elevator" })
        ),
        el("div", { className: "level-grid" }, cards),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-ghost", type: "button", text: "Back to Menu", onClick: () => callbacks.onGoMenu?.() })
        )
      ),
      "Level Select"
    );
  }

  function renderBriefing() {
    const { levelId } = store.getState();
    const lvl = getLevels().find((l) => l.id === levelId) ?? getLevels()[0];
    if (!lvl) return renderMenu();

    const tips = (lvl.briefing?.tips ?? []).map((t) => el("li", { text: `• ${t}` }));
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: `Level ${lvl.id} · ±${lvl.toleranceMm.toFixed(1)} mm · Quota ${lvl.quota}` }),
          el("h2", { className: "panel-title", text: lvl.name }),
          el("p", { className: "panel-subtitle", text: lvl.briefing?.objective ?? lvl.subtitle })
        ),
        el("ul", { className: "panel-body" }, tips),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: "Start Level", onClick: () => callbacks.onStartLevel?.(lvl.id) }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Level Select", onClick: () => callbacks.onOpenLevelSelect?.() })
        )
      ),
      `Level ${lvl.id} Briefing`
    );
  }

  function renderPause() {
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "Paused" }),
          el("h2", { className: "panel-title", text: "Shift Suspended" }),
          store.getState().pausedReason
            ? el("p", { className: "panel-subtitle", text: `Auto-paused (${store.getState().pausedReason})` })
            : null
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: "Resume", onClick: () => callbacks.onResume?.() }),
          el("button", { className: "btn", type: "button", text: "Restart", onClick: () => callbacks.onRestart?.() }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Settings", onClick: () => callbacks.onOpenModal?.("settings") }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Level Select", onClick: () => callbacks.onOpenLevelSelect?.() }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Menu", onClick: () => callbacks.onGoMenu?.() })
        )
      ),
      "Pause Menu"
    );
  }

  function renderResults(won) {
    const s = store.getState();
    const accPct = `${Math.round((s.accuracy ?? 1) * 100)}%`;
    const hasNext = won && s.levelId < 5;
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: won ? `Level ${s.levelId} Complete` : `Level ${s.levelId} Failed` }),
          el("h2", { className: "panel-title", text: won ? `Quota Cleared` : "Line Integrity Lost" }),
          el("p", { className: "panel-subtitle", text: `Score ${s.score} · Accuracy ${accPct} · Sorted ${s.sorted}/${s.quota}` })
        ),
        el(
          "div",
          { className: "panel-actions" },
          hasNext
            ? el("button", { className: "btn btn-primary", type: "button", text: `Next Level (${s.levelId + 1})`, onClick: () => callbacks.onSelectLevel?.(s.levelId + 1) })
            : (won ? el("button", { className: "btn btn-primary", type: "button", text: "Finish Campaign", onClick: () => callbacks.onFinishCampaign?.() }) : null),
          el("button", { className: won ? "btn" : "btn btn-primary", type: "button", text: "Retry Level", onClick: () => callbacks.onRestart?.() }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Level Select", onClick: () => callbacks.onOpenLevelSelect?.() })
        )
      ),
      won ? "Level Complete" : "Level Failed"
    );
  }

  function renderCampaignComplete() {
    const save = getSave();
    const stats = save?.stats ?? {};
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "All 5 Elevators Calibrated" }),
          el("h2", { className: "panel-title", text: "Campaign Complete" }),
          el("p", { className: "panel-subtitle", text: `Total Sorted: ${stats.totalSorted ?? 0} · Completions: ${stats.totalCompletions ?? 0}` })
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: "Level Select", onClick: () => callbacks.onOpenLevelSelect?.() }),
          el("button", { className: "btn btn-ghost", type: "button", text: "Main Menu", onClick: () => callbacks.onGoMenu?.() })
        )
      ),
      "Campaign Complete"
    );
  }

  function renderSettingsModal() {
    const settings = getSave()?.settings ?? {};
    const makeSlider = (label, key) => {
      const input = el("input", {
        type: "range",
        min: "0",
        max: "1",
        step: "0.05",
        value: String(settings[key] ?? 0.8),
        "aria-label": label,
        onInput: (e) => callbacks.onUpdateSettings?.({ [key]: Number(e.target.value) }),
      });
      return el("div", { className: "setting-row" }, el("label", { text: label }), input);
    };

    const makeToggle = (label, key) => {
      const box = el("input", {
        type: "checkbox",
        checked: Boolean(settings[key]),
        "aria-label": label,
        onChange: (e) => callbacks.onUpdateSettings?.({ [key]: Boolean(e.target.checked) }),
      });
      return el("div", { className: "setting-row" }, el("label", { text: label }), box);
    };

    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "Preferences" }),
          el("h2", { className: "panel-title", text: "Settings" })
        ),
        el(
          "div",
          { className: "panel-body" },
          makeSlider("Master Volume", "masterVolume"),
          makeSlider("SFX Volume", "sfxVolume"),
          makeSlider("Ambience Volume", "ambienceVolume"),
          makeToggle("Mute All Audio", "muted"),
          makeToggle("Reduced Motion", "reducedMotion"),
          makeToggle("Show Hints", "showHints")
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-danger", type: "button", text: "Reset Progress (Keep Settings)", onClick: () => callbacks.onResetProgress?.() }),
          el("button", { className: "btn btn-primary", type: "button", text: "Done", onClick: () => callbacks.onCloseModal?.() })
        )
      ),
      "Settings"
    );
  }

  function renderCreditsModal() {
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "G1454" }),
          el("h2", { className: "panel-title", text: "Credits" })
        ),
        el(
          "div",
          { className: "panel-body", style: "text-align:center;" },
          el("p", { text: "Granary Caliper — built strictly with pure HTML5, CSS3, vanilla ES6+ modules, Canvas 2D, Web Audio API, and localStorage." }),
          el("p", { className: "panel-subtitle", text: "Zero frameworks, zero build tools, zero external assets." })
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: "Close", onClick: () => callbacks.onCloseModal?.() })
        )
      ),
      "Credits"
    );
  }

  function renderErrorRecovery() {
    const err = store.getState().lastError;
    return wrapPanel(
      el(
        "section",
        { className: "panel anim-slide-up" },
        el(
          "header",
          { className: "panel-header" },
          el("span", { className: "panel-eyebrow", text: "Recovery Mode" }),
          el("h2", { className: "panel-title", text: "Unexpected Fault" }),
          el("p", { className: "panel-subtitle", text: err?.message ?? "The simulation encountered an error and paused safely." })
        ),
        el(
          "div",
          { className: "panel-actions" },
          el("button", { className: "btn btn-primary", type: "button", text: "Return to Menu", onClick: () => callbacks.onGoMenu?.() }),
          el("button", { className: "btn", type: "button", text: "Export Diagnostics", onClick: () => callbacks.onExportDiagnostics?.() }),
          el("button", { className: "btn btn-danger", type: "button", text: "Reset Progress", onClick: () => callbacks.onResetProgress?.() })
        )
      ),
      "Error Recovery"
    );
  }

  function render() {
    const { screen, activeModal } = store.getState();

    let node = null;
    if (activeModal === "settings") node = renderSettingsModal();
    else if (activeModal === "credits") node = renderCreditsModal();
    else if (screen === GAME_STATES.MENU) node = renderMenu();
    else if (screen === GAME_STATES.LEVEL_SELECT) node = renderLevelSelect();
    else if (screen === GAME_STATES.BRIEFING) node = renderBriefing();
    else if (screen === GAME_STATES.PAUSED) node = renderPause();
    else if (screen === GAME_STATES.LEVEL_COMPLETE) node = renderResults(true);
    else if (screen === GAME_STATES.LEVEL_FAILED) node = renderResults(false);
    else if (screen === GAME_STATES.CAMPAIGN_COMPLETE) node = renderCampaignComplete();
    else if (screen === GAME_STATES.ERROR_RECOVERY) node = renderErrorRecovery();

    if (node) {
      screenLayer.replaceChildren(node);
      focusFirstInteractive(node);
      announce(activeModal ? `${activeModal} dialog opened` : `Screen changed to ${screen.replace(/_/g, " ")}`);
    } else {
      screenLayer.replaceChildren();
    }
  }

  unsubs.push(
    store.select(
      (s) => `${s.screen}|${s.activeModal ?? ""}|${s.levelId}|${s.lastError?.message ?? ""}`,
      render
    )
  );

  render();

  return {
    refresh: render,
    dispose() {
      for (const unsub of unsubs) unsub();
      unsubs.length = 0;
    },
  };
}
