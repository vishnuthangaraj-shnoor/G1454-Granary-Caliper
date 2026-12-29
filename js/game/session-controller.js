/**
 * G1454 Granary Caliper — Session controller connecting boot, FSM, loop,
 * input, viewport, simulation subsystems, audio, storage, renderer, HUD,
 * screens, and F3 diagnostic overlay.
 */

import { soundEngine } from "../audio/sound-engine.js";
import { GAME_STATES, JUDGE_OUTCOMES, WORLD_HEIGHT, WORLD_WIDTH } from "../core/constants.js";
import { downloadDiagnostics } from "../core/diagnostics.js";
import { createEventBus } from "../core/event-bus.js";
import { createFsm } from "../core/fsm.js";
import { createInputManager } from "../core/input.js";
import { logger } from "../core/logger.js";
import { createEngineLoop } from "../core/loop.js";
import { perf } from "../core/perf.js";
import { createRng } from "../core/rng.js";
import { saveStore } from "../core/storage.js";
import { createUiStore } from "../core/ui-store.js";
import { createViewport } from "../core/viewport.js";
import { createWorldState } from "../core/world-state.js";
import { resolvePartVsAuger, updateAuger } from "../engine/augers.js";
import { applyBinResult, computeGrade, findBinForPart } from "../engine/bins-scoring.js";
import {
  applyCaliperDrag,
  applyCaliperWheel,
  beginCaliperDrag,
  endCaliperDrag,
  processPartAtCaliper,
  updateCaliper,
  updateCaliperKeyHold,
} from "../engine/caliper.js";
import { createEmpSystem } from "../engine/emp.js";
import { stepPartPhysics } from "../engine/physics.js";
import { createEntityPools } from "../engine/pools.js";
import { createWaveSpawner } from "../engine/spawner.js";
import { createSwitchRegistry, routePartAtDiverter } from "../engine/switches.js";
import { registerCampaignLevels } from "../levels/campaign.js";
import { loadLevelAtomic } from "../levels/level-loader.js";
import { getLevel, listLevels } from "../levels/registry.js";
import { createWaveDirector } from "../levels/wave-director.js";
import { createBackgroundCache } from "../renderer/background-cache.js";
import { renderWorldEntities } from "../renderer/entity-renderer.js";
import { createFeedbackFx, renderFx, spawnCallout, spawnParticleBurst, updateFx } from "../renderer/fx.js";
import { createDebugOverlay, renderDebugHitboxes } from "../ui/debug-overlay.js";
import { createHudView } from "../ui/hud-view.js";
import { createScreensView } from "../ui/screens-view.js";

const COUNTDOWN_DURATION_S = 2.6;

export function createSessionController(canvas) {
  const ctx = canvas.getContext("2d");
  const bus = createEventBus({
    onError: (ev, err) => logger.error("BUS", `Listener error on "${ev}"`, { error: err }),
  });
  const uiStore = createUiStore();
  const world = createWorldState();
  const pools = createEntityPools();
  const rng = createRng("G1454-BOOT");
  const switchRegistry = createSwitchRegistry();
  const spawner = createWaveSpawner();
  const emp = createEmpSystem();
  const waveDirector = createWaveDirector();
  const bgCache = createBackgroundCache();
  const feedbackFx = createFeedbackFx();
  const viewport = createViewport(canvas, {
    onResize: (m) => {
      if (world.level) bgCache.ensure(world.level, m.dpr);
    },
  });

  const switchPositions = new Map();
  let lastCountdownDigit = 0;
  let activeHintIndex = 0;
  let hintBanner = "";
  let hintTimerS = 0;
  let lastHudSyncAt = 0;
  let draggingCaliper = null;
  let reducedMotion = false;

  const fsm = createFsm({
    initialState: GAME_STATES.BOOT,
    onTransition: ({ from, to, reason }) => {
      logger.info("FSM", `${from} -> ${to}${reason ? ` (${reason})` : ""}`);
      uiStore.set({ screen: to });
    },
    onInvalidTransition: ({ from, to, reason }) => {
      logger.warn("FSM", `Rejected ${from} -> ${to} (${reason})`);
    },
  });

  function applySettings(settings) {
    if (!settings) return;
    reducedMotion = Boolean(settings.reducedMotion);
    viewport.shake.setReducedMotion(reducedMotion);
    feedbackFx.setReducedMotion(reducedMotion);
    logger.setMinLevel(settings.logLevel);
    soundEngine.setVolumes({
      master: settings.masterVolume,
      sfx: settings.sfxVolume,
      ambience: settings.ambienceVolume,
      ui: settings.uiVolume,
    });
    soundEngine.setMuted(Boolean(settings.muted));
    uiStore.set({ muted: Boolean(settings.muted) });
  }

  function unlockAudioOnce() {
    if (world.flags.firstGestureDone) return;
    world.flags.firstGestureDone = true;
    soundEngine.unlock();
  }

  function rebuildSwitchPositionMap() {
    switchPositions.clear();
    for (const div of world.diverters) {
      switchPositions.set(div.id, { x: div.x, y: div.y });
    }
    const cal0 = world.calipers[0];
    if (switchRegistry.get("purge-0")) {
      switchPositions.set("purge-0", { x: cal0 ? cal0.x : 640, y: 548 });
    }
    if (switchRegistry.get("gate-alt")) {
      switchPositions.set("gate-alt", { x: 960, y: 400 });
    }
  }

  function buildSwitchMetaMap() {
    const snap = switchRegistry.getSnapshot();
    const map = new Map();
    for (const sw of snap.switches) map.set(sw.id, sw);
    return map;
  }

  function syncUi(force = false) {
    if (!force && world.realTime - lastHudSyncAt < 0.08) return;
    lastHudSyncAt = world.realTime;

    const empSnap = emp.getSnapshot();
    const swSnap = switchRegistry.getSnapshot();
    const waveProg = spawner.getProgress();
    const activeBanner = waveDirector.getBanner() || hintBanner;

    uiStore.set({
      levelId: world.levelId || 1,
      levelName: world.level?.name ?? "",
      waveIndex: waveProg.waveIndex + 1,
      waveCount: Math.max(1, waveProg.waveCount),
      quota: world.status.quota,
      sorted: world.status.sorted,
      score: world.status.score,
      multiplier: world.status.multiplier,
      streak: world.status.streak,
      accuracy: world.status.accuracy,
      integrity: world.status.integrity,
      maxIntegrity: world.status.maxIntegrity,
      empState: empSnap.state,
      empProgress: empSnap.progress,
      empTargetId: empSnap.targetSwitchId,
      bannerText: activeBanner,
      switches: swSnap.switches,
    });
  }

  function activateSwitch(switchId) {
    if (!fsm.is(GAME_STATES.PLAYING)) return;
    unlockAudioOnce();
    const res = switchRegistry.activate(switchId, world.simTime);
    if (!res.ok) {
      if (res.reason === "LOCKED") {
        soundEngine.play("empLockout");
        const pos = switchPositions.get(switchId) ?? { x: WORLD_WIDTH / 2, y: 500 };
        spawnCallout(pools.callouts, "LOCKED", pos.x, pos.y - 26, { reducedMotion });
      }
      return;
    }

    if (res.kind === "purge") {
      soundEngine.play("purge");
      const cal = world.calipers[world.activeStationIndex] ?? world.calipers[0];
      if (cal) spawnParticleBurst(pools.particles, "dust", cal.x, cal.y, { reducedMotion, count: 10 });
    } else {
      soundEngine.play("diverter");
      const pos = switchPositions.get(switchId);
      if (pos) spawnParticleBurst(pools.particles, "spark", pos.x, pos.y, { reducedMotion, count: 5 });
    }
    syncUi(true);
  }

  function loadAndStartLevel(levelId, enterState = GAME_STATES.COUNTDOWN) {
    const metrics = viewport.getMetrics();
    loadLevelAtomic(levelId, {
      world,
      pools,
      switchRegistry,
      spawner,
      emp,
      backgroundCache: bgCache,
      waveDirector,
      rng,
      dpr: metrics.dpr,
    });
    rebuildSwitchPositionMap();
    world.countdownS = COUNTDOWN_DURATION_S;
    lastCountdownDigit = 0;
    activeHintIndex = 0;
    hintBanner = "";
    hintTimerS = 0;
    feedbackFx.reset();
    viewport.shake.reset();
    uiStore.set({ activeModal: null, pausedReason: "", countdownValue: 0 });
    fsm.transition(enterState, `level-${levelId}`);
    if (enterState === GAME_STATES.COUNTDOWN) {
      loop.resume();
    }
    syncUi(true);
    logger.info("LEVEL", `Loaded level ${levelId}: ${world.level?.name}`);
  }

  function finishLevel(won) {
    const grade = computeGrade(world.status.accuracy);
    saveStore.recordLevelResult(world.levelId, {
      completed: won,
      score: world.status.score,
      grade,
      accuracy: world.status.accuracy,
      timeS: world.simTime,
      statsDelta: {
        totalSorted: world.status.sorted,
        totalPerfect: world.status.perfectCount,
        totalGood: world.status.goodCount,
        totalLoose: world.status.looseCount,
        totalPinched: world.status.pinchedCount,
        totalRejectSaved: world.status.rejectedSaved,
        totalContaminated: world.status.contaminated,
        totalPlayTimeS: world.simTime,
      },
    });
    soundEngine.stopAmbience();
    soundEngine.play(won ? "win" : "fail");
    loop.pause("results");
    syncUi(true);
    fsm.transition(won ? GAME_STATES.LEVEL_COMPLETE : GAME_STATES.LEVEL_FAILED, won ? "quota-met" : "integrity-lost");
  }

  function togglePause(reason = "user") {
    if (uiStore.getState().activeModal) {
      uiStore.set({ activeModal: null });
      return;
    }
    if (fsm.is(GAME_STATES.PLAYING) || fsm.is(GAME_STATES.COUNTDOWN)) {
      loop.pause(reason);
      soundEngine.suspend();
      uiStore.set({ pausedReason: reason === "user" ? "" : reason });
      fsm.transition(GAME_STATES.PAUSED, reason);
    } else if (fsm.is(GAME_STATES.PAUSED)) {
      uiStore.set({ pausedReason: "" });
      loop.resume();
      soundEngine.resume();
      fsm.transition(fsm.getPreviousState() === GAME_STATES.COUNTDOWN ? GAME_STATES.COUNTDOWN : GAME_STATES.PLAYING, "resume");
    }
  }

  function handleAction(action) {
    unlockAudioOnce();
    if (action === "DEBUG_TOGGLE") {
      const open = debugOverlay.toggle();
      uiStore.set({ debugOpen: open });
      return;
    }
    if (action === "MUTE") {
      const muted = soundEngine.toggleMute();
      saveStore.updateSettings({ muted });
      uiStore.set({ muted });
      return;
    }
    if (action === "PAUSE") {
      togglePause("user");
      return;
    }
    if (action === "RESTART" && (fsm.is(GAME_STATES.PLAYING) || fsm.is(GAME_STATES.PAUSED) || fsm.is(GAME_STATES.LEVEL_FAILED) || fsm.is(GAME_STATES.LEVEL_COMPLETE))) {
      loadAndStartLevel(world.levelId || 1, GAME_STATES.COUNTDOWN);
      return;
    }

    if (!fsm.is(GAME_STATES.PLAYING)) return;

    if (action === "STATION_NEXT" && world.calipers.length > 1) {
      world.activeStationIndex = (world.activeStationIndex + 1) % world.calipers.length;
      soundEngine.play("uiClick");
    } else if (action === "STATION_1" && world.calipers[0]) {
      world.activeStationIndex = 0;
      soundEngine.play("uiClick");
    } else if (action === "STATION_2" && world.calipers[1]) {
      world.activeStationIndex = 1;
      soundEngine.play("uiClick");
    } else if (action === "DIVERTER_1") {
      activateSwitch("div-1");
    } else if (action === "DIVERTER_2") {
      activateSwitch("div-2");
    } else if (action === "DIVERTER_ALT") {
      activateSwitch("gate-alt");
    } else if (action === "PURGE") {
      activateSwitch("purge-0");
    }
  }

  const input = createInputManager({
    element: canvas,
    toWorld: (cx, cy) => viewport.clientToWorld(cx, cy),
    onAction: handleAction,
    onDragStart: (ptr) => {
      unlockAudioOnce();
      if (!fsm.is(GAME_STATES.PLAYING)) return;
      for (let i = 0; i < world.calipers.length; i++) {
        const cal = world.calipers[i];
        if (Math.abs(ptr.x - cal.x) <= 84 && Math.abs(ptr.y - (cal.y - 20)) <= 60) {
          world.activeStationIndex = i;
          draggingCaliper = cal;
          beginCaliperDrag(cal);
          break;
        }
      }
    },
    onDragMove: (ptr) => {
      if (!draggingCaliper || !fsm.is(GAME_STATES.PLAYING)) return;
      const res = applyCaliperDrag(draggingCaliper, ptr.totalDx, ptr.shiftKey);
      if (res.changed) soundEngine.play("ratchet", { fine: ptr.shiftKey });
    },
    onDragEnd: () => {
      if (draggingCaliper) {
        endCaliperDrag(draggingCaliper);
        draggingCaliper = null;
      }
    },
    onWheel: ({ deltaY, fine }) => {
      unlockAudioOnce();
      if (!fsm.is(GAME_STATES.PLAYING)) return;
      const activeCal = world.calipers[world.activeStationIndex];
      if (!activeCal) return;
      const res = applyCaliperWheel(activeCal, deltaY, fine);
      if (res.changed) soundEngine.play("ratchet", { fine });
    },
  });

  function updateHints(dt) {
    if (!saveStore.get().settings.showHints) return;
    if (hintTimerS > 0) {
      hintTimerS = Math.max(0, hintTimerS - dt);
      if (hintTimerS === 0) hintBanner = "";
    }
    const hints = world.level?.hints ?? [];
    while (activeHintIndex < hints.length && world.simTime >= hints[activeHintIndex].atS) {
      hintBanner = hints[activeHintIndex].text;
      hintTimerS = 4.2;
      activeHintIndex++;
    }
  }

  function stepSimulation(dt) {
    world.realTime += dt;
    waveDirector.update(dt);
    feedbackFx.update(dt);
    viewport.shake.update(dt);
    updateFx(pools.particles, pools.callouts, dt);

    if (fsm.is(GAME_STATES.COUNTDOWN)) {
      world.countdownS -= dt;
      const digit = world.countdownS > 0.4 ? Math.ceil(world.countdownS - 0.3) : 0;
      const label = world.countdownS <= 0.4 ? "GO" : String(Math.min(3, Math.max(1, digit)));
      if (label !== String(lastCountdownDigit)) {
        lastCountdownDigit = label;
        uiStore.set({ countdownValue: label });
        feedbackFx.setCountdown("");
        soundEngine.play("countdown", { go: label === "GO" });
      }
      if (world.countdownS <= 0) {
        uiStore.set({ countdownValue: 0 });
        soundEngine.startAmbience();
        fsm.transition(GAME_STATES.PLAYING, "countdown-done");
      }
      syncUi(false);
      return;
    }

    if (!fsm.is(GAME_STATES.PLAYING)) {
      return;
    }

    world.simTime += dt;
    world.tick++;
    updateHints(dt);

    // Active caliper keyboard hold
    const activeCal = world.calipers[world.activeStationIndex];
    if (activeCal) {
      const axis = input.getJawAxis();
      const fine = input.isFineStepHeld();
      const res = updateCaliperKeyHold(activeCal, axis, fine, dt);
      if (res.changed) soundEngine.play("ratchet", { fine });
    }

    // Update calipers & auto-eject
    for (const cal of world.calipers) {
      const ev = updateCaliper(cal, dt);
      if (ev.ejected) {
        soundEngine.play("purge");
        pools.parts.forEachActive((p) => {
          if (p.id === ev.jamPartId) {
            p.jammed = false;
            p.vx = -180;
            p.vy = -120;
          }
        });
      }
    }

    // Update switch registry & augers
    switchRegistry.update(dt);
    for (const a of world.augers) {
      const phaseEv = updateAuger(a, world.simTime, dt);
      if (phaseEv.phaseChanged && phaseEv.phase === "WARNING") {
        soundEngine.play("augerAlert");
      }
    }

    // Update EMP pulse system
    const empEvents = emp.update(dt, switchRegistry);
    for (const e of empEvents) {
      if (e.type === "TELEGRAPH_START") {
        soundEngine.play("empWhine");
      } else if (e.type === "LOCKED") {
        soundEngine.play("empZap");
        feedbackFx.triggerDischarge(0.42);
        viewport.shake.addShake(4, 0.22);
        const pos = switchPositions.get(e.targetSwitchId) ?? { x: WORLD_WIDTH / 2, y: 400 };
        spawnParticleBurst(pools.particles, "pulse", pos.x, pos.y, { reducedMotion });
        spawnCallout(pools.callouts, "LOCKED", pos.x, pos.y - 26, { reducedMotion });
      } else if (e.type === "GROUNDED") {
        soundEngine.play("grounded");
        spawnParticleBurst(pools.particles, "pulse", 640, 110, { reducedMotion });
        spawnCallout(pools.callouts, "GROUNDED", 640, 115, { reducedMotion });
      } else if (e.type === "OVERCHARGE_SLOW") {
        spawnCallout(pools.callouts, "SURGE", 640, 145, { reducedMotion });
      }
    }

    // Spawn next fairly spaced part (or reserve deck part)
    const spawned = spawner.update(dt, pools.parts, world.status);
    if (spawned?.waveChanged) {
      waveDirector.enterWave(spawned.waveIndex, { emp, calipers: world.calipers });
      if (spawned.banner) spawnCallout(pools.callouts, "SURGE", 640, 96, { reducedMotion });
    }

    // Step active parts
    pools.parts.forEachActive((part) => {
      part.ageS += dt;
      if (part.augerCooldownS > 0) part.augerCooldownS = Math.max(0, part.augerCooldownS - dt);

      const phys = stepPartPhysics(part, world.chutes, dt);

      // Caliper sensor judgments
      for (const cal of world.calipers) {
        const res = processPartAtCaliper(cal, part, phys.prevX, phys.prevY);
        if (!res) continue;
        const outcome = res.judgment.outcome;
        part.lastJudgmentOutcome = outcome;

        if (outcome === JUDGE_OUTCOMES.PERFECT) {
          soundEngine.play("clink", { perfect: true });
          spawnParticleBurst(pools.particles, "spark", res.hit.x, res.hit.y, { reducedMotion, color: "#5fd694" });
          spawnCallout(pools.callouts, "PERFECT", res.hit.x, res.hit.y - 26, { reducedMotion });
        } else if (outcome === JUDGE_OUTCOMES.GOOD) {
          soundEngine.play("clink", { perfect: false });
          spawnCallout(pools.callouts, "GOOD", res.hit.x, res.hit.y - 26, { reducedMotion });
        } else if (outcome === JUDGE_OUTCOMES.LOOSE) {
          spawnCallout(pools.callouts, "LOOSE", res.hit.x, res.hit.y - 26, { reducedMotion });
        } else if (outcome === JUDGE_OUTCOMES.PINCHED) {
          soundEngine.play("pinch");
          loop.triggerHitstop(0.045);
          viewport.shake.addShake(4.5, 0.2);
          spawnParticleBurst(pools.particles, "spark", res.hit.x, res.hit.y, { reducedMotion, color: "#ee6a5e" });
          spawnCallout(pools.callouts, "PINCHED", res.hit.x, res.hit.y - 30, { reducedMotion });
        }
      }

      // Diverter routing
      for (const div of world.diverters) {
        routePartAtDiverter(div, part);
      }

      // Auger hazards (CLOGGED only, cooldown protected)
      for (const a of world.augers) {
        const hit = resolvePartVsAuger(a, part);
        if (hit) {
          soundEngine.play("pinch");
          spawnParticleBurst(pools.particles, "sludge", a.x, a.y, { reducedMotion });
          if (hit.firstContamination) {
            spawnCallout(pools.callouts, "CONTAMINATED", a.x, a.y - a.radius - 20, { reducedMotion });
          }
        }
      }

      // Bin entry & scoring
      const bin = findBinForPart(part, world.bins);
      if (bin) {
        const outcome = applyBinResult(world.status, bin, part, part.lastJudgmentOutcome ?? JUDGE_OUTCOMES.GOOD);
        if (outcome.correct) {
          soundEngine.play("binChime", { multiplier: outcome.multiplier, reject: bin.isReject });
          spawnParticleBurst(pools.particles, "dust", part.x, part.y, { reducedMotion, color: bin.color });
          if (outcome.event === "REJECT_SAVED") {
            spawnCallout(pools.callouts, "REJECT SAVED", bin.x + bin.w / 2, bin.y - 18, { reducedMotion });
          }
        } else {
          feedbackFx.triggerDamage(0.32);
          viewport.shake.addShake(outcome.integrityLost ? 5 : 2, 0.18);
          if (outcome.event === "CONTAMINATED") {
            spawnCallout(pools.callouts, "CONTAMINATED", bin.x + bin.w / 2, bin.y - 18, { reducedMotion });
          }
        }
        pools.parts.release(part);
        syncUi(true);
        return;
      }

      // Out-of-bounds cleanup
      if (part.y > WORLD_HEIGHT + 80 || part.x < -100 || part.x > WORLD_WIDTH + 100) {
        world.status.lost++;
        world.status.integrity = Math.max(0, world.status.integrity - 1);
        world.status.streak = 0;
        world.status.multiplier = 1;
        feedbackFx.triggerDamage(0.28);
        pools.parts.release(part);
        syncUi(true);
      }
    });

    // Win / Loss arbiter
    if (world.status.sorted >= world.status.quota) {
      finishLevel(true);
      return;
    }
    if (world.status.integrity <= 0) {
      finishLevel(false);
      return;
    }

    syncUi(false);
  }

  function renderFrame() {
    if (!ctx) return;
    const metrics = viewport.getMetrics();
    viewport.clearLetterbox(ctx, "#0f0e0b");
    viewport.applyTransform(ctx, { includeShake: true });

    if (world.level) bgCache.ensure(world.level, metrics.dpr);
    bgCache.draw(ctx, WORLD_WIDTH, WORLD_HEIGHT);

    if (world.level) {
      renderWorldEntities(ctx, world, {
        partPool: pools.parts,
        simTimeS: world.simTime,
        reducedMotion,
        switchMetaMap: buildSwitchMetaMap(),
        switchPositions,
        empSnapshot: emp.getSnapshot(),
      });
      renderFx(ctx, pools.particles, pools.callouts);
      if (debugOverlay.isHitboxView()) {
        renderDebugHitboxes(ctx, world, pools.parts);
      }
    }

    viewport.restoreTransform(ctx);
    feedbackFx.renderScreenFeedback(ctx, WORLD_WIDTH, WORLD_HEIGHT);
  }

  const loop = createEngineLoop({
    perf,
    autoPause: true,
    onFixedUpdate: stepSimulation,
    onRender: renderFrame,
    onAutoPause: (reason) => {
      if (fsm.is(GAME_STATES.PLAYING) || fsm.is(GAME_STATES.COUNTDOWN)) {
        soundEngine.suspend();
        uiStore.set({ pausedReason: reason });
        fsm.transition(GAME_STATES.PAUSED, reason);
      }
    },
  });

  const hudView = createHudView({
    store: uiStore,
    callbacks: {
      onPauseToggle: () => togglePause("user"),
      onRestart: () => {
        if (world.levelId) loadAndStartLevel(world.levelId, GAME_STATES.COUNTDOWN);
      },
      onMuteToggle: () => handleAction("MUTE"),
      onSwitchClick: (id) => activateSwitch(id),
    },
  });

  const screensView = createScreensView({
    store: uiStore,
    getLevels: listLevels,
    getSave: () => saveStore.get(),
    callbacks: {
      onSelectLevel: (id) => {
        soundEngine.play("uiClick");
        const lvl = getLevel(id) ?? getLevel(1);
        if (!lvl) return;
        uiStore.set({ levelId: lvl.id, activeModal: null });
        fsm.transition(GAME_STATES.BRIEFING, `brief-${lvl.id}`);
      },
      onStartLevel: (id) => {
        unlockAudioOnce();
        soundEngine.play("uiClick");
        loadAndStartLevel(id, GAME_STATES.COUNTDOWN);
      },
      onOpenLevelSelect: () => {
        soundEngine.play("uiClick");
        uiStore.set({ activeModal: null });
        fsm.transition(GAME_STATES.LEVEL_SELECT, "level-select");
      },
      onGoMenu: () => {
        soundEngine.play("uiClick");
        soundEngine.stopAmbience();
        loop.pause("menu");
        uiStore.set({ activeModal: null });
        fsm.transition(GAME_STATES.MENU, "menu");
      },
      onResume: () => togglePause("user"),
      onRestart: () => {
        soundEngine.play("uiClick");
        loadAndStartLevel(world.levelId || 1, GAME_STATES.COUNTDOWN);
      },
      onFinishCampaign: () => {
        soundEngine.play("win");
        fsm.transition(GAME_STATES.CAMPAIGN_COMPLETE, "campaign-complete");
      },
      onOpenModal: (name) => {
        soundEngine.play("uiClick");
        uiStore.set({ activeModal: name });
      },
      onCloseModal: () => {
        soundEngine.play("uiClick");
        uiStore.set({ activeModal: null });
      },
      onUpdateSettings: (patch) => {
        const next = saveStore.updateSettings(patch);
        applySettings(next.settings);
      },
      onResetProgress: () => {
        saveStore.resetProgress();
        screensView.refresh();
      },
      onExportDiagnostics: () => {
        downloadDiagnostics({ logger, perf, state: getDebugSnapshot(), includeHistory: true });
      },
    },
  });

  function getDebugSnapshot() {
    return {
      fsmState: fsm.getState(),
      levelId: world.levelId,
      simTime: Number(world.simTime.toFixed(2)),
      lastUsedSwitchId: switchRegistry.getLastUsedSwitchId(),
      previousSwitchId: switchRegistry.getPreviousSwitchId(),
      emp: emp.getSnapshot(),
      pools: pools.getStats(),
      status: { ...world.status },
    };
  }

  const debugOverlay = createDebugOverlay({
    logger,
    perf,
    getSnapshot: getDebugSnapshot,
  });

  function handleWindowResize() {
    viewport.resize();
  }

  function enterErrorRecovery(err) {
    loop.pause("error");
    soundEngine.stopAmbience();
    uiStore.set({ lastError: { message: err?.message ?? "Unknown error" }, activeModal: null });
    fsm.transition(GAME_STATES.ERROR_RECOVERY, "fatal-error");
  }

  function boot() {
    registerCampaignLevels();
    const save = saveStore.get();
    applySettings(save.settings);
    viewport.resize();
    bgCache.ensure(getLevel(1), viewport.getMetrics().dpr);
    input.attach(canvas);
    window.addEventListener("resize", handleWindowResize);
    loop.start();
    loop.pause("menu");
    fsm.transition(GAME_STATES.MENU, "boot-complete");
    logger.info("BOOT", "Granary Caliper ready (5 levels registered).");
  }

  function destroy() {
    input.detach();
    window.removeEventListener("resize", handleWindowResize);
    hudView.dispose();
    screensView.dispose();
    debugOverlay.dispose();
    loop.destroy();
    soundEngine.destroy();
    bgCache.destroy();
    bus.clear();
  }

  return {
    boot,
    destroy,
    enterErrorRecovery,
    getFsm: () => fsm,
    getDebugSnapshot,
  };
}
