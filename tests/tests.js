/**
 * G1454 Granary Caliper — Zero-dependency ES module test suite.
 * Runs in both browsers (`tests/test-runner.html`) and Node.js.
 */

import {
  AUGER_PATTERNS,
  AUGER_PHASES,
  CALIPER,
  DEFAULT_KEY_BINDINGS,
  EMP_STATES,
  FIXED_DT,
  GAME_STATES,
  JUDGE_OUTCOMES,
  PHYSICS,
  validateKeyBindings,
} from "../js/core/constants.js";
import { createEventBus } from "../js/core/event-bus.js";
import { createFsm } from "../js/core/fsm.js";
import { createLogger, safeClone } from "../js/core/logger.js";
import { approxEqual, clamp, lerp, pointToSegmentClosest, snapCaliperMm } from "../js/core/math.js";
import { createRng } from "../js/core/rng.js";
import { createMemoryStorage, createSaveStore, sanitizeSave } from "../js/core/storage.js";
import { createWorldState } from "../js/core/world-state.js";
import { createAuger, resolvePartVsAuger, updateAuger } from "../js/engine/augers.js";
import { applyBinResult, computeGrade, computeMultiplier, doesPartMatchBin } from "../js/engine/bins-scoring.js";
import { judgePartWidth, createCaliper, processPartAtCaliper, updateCaliper } from "../js/engine/caliper.js";
import { createEmpSystem } from "../js/engine/emp.js";
import { createChuteSegment, stepPartPhysics, sweepCircleVsSegment, testLineCrossing } from "../js/engine/physics.js";
import { createEntityPools } from "../js/engine/pools.js";
import { createWaveSpawner } from "../js/engine/spawner.js";
import { createSwitchRegistry } from "../js/engine/switches.js";
import { registerCampaignLevels } from "../js/levels/campaign.js";
import { loadLevelAtomic } from "../js/levels/level-loader.js";
import { clearLevelRegistry, getLevel, validateAllRegisteredLevels } from "../js/levels/registry.js";
import { createWaveDirector } from "../js/levels/wave-director.js";

function assert(cond, message = "Assertion failed") {
  if (!cond) throw new Error(message);
}

function assertEq(actual, expected, message = "") {
  if (!Object.is(actual, expected)) {
    throw new Error(`${message ? message + ": " : ""}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export async function runAllTests() {
  const start = (typeof performance !== "undefined" ? performance.now() : Date.now());
  const tests = [];

  async function test(name, fn) {
    try {
      await fn();
      tests.push({ name, ok: true });
    } catch (err) {
      tests.push({ name, ok: false, error: err?.message ?? String(err) });
    }
  }

  await test("Constants & default key-binding conflict check", () => {
    assertEq(validateKeyBindings(DEFAULT_KEY_BINDINGS).valid, true);
    assertEq(validateKeyBindings({ A: ["KeyX"], B: ["KeyX"] }).valid, false);
    assertEq(FIXED_DT, 1 / 60);
    assertEq(CALIPER.MIN_MM, 10);
    assertEq(CALIPER.MAX_MM, 60);
  });

  await test("Math helpers & seeded deterministic RNG", () => {
    assertEq(clamp(99, 10, 60), 60);
    assertEq(snapCaliperMm(30.24, 0.2), 30.2);
    assert(approxEqual(lerp(0, 10, 0.5), 5));
    assertEq(pointToSegmentClosest({ x: 5, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 }).dist, 4);

    const r1 = createRng("G1454-SEED");
    const r2 = createRng("G1454-SEED");
    const seq1 = [r1.next(), r1.int(1, 50), r1.float(10, 60)];
    const snap = r1.getState();
    const after = r1.next();
    assertEq(JSON.stringify(seq1), JSON.stringify([r2.next(), r2.int(1, 50), r2.float(10, 60)]));
    r1.setState(snap);
    assertEq(r1.next(), after);
  });

  await test("Logger 5000-entry ring buffer, throttling & circular-safe metadata", () => {
    const log = createLogger();
    for (let i = 1; i <= 5050; i++) log.info("TEST", `msg-${i}`);
    const st = log.getStats();
    assertEq(st.size, 5000);
    assertEq(st.dropped, 50);
    assertEq(log.getEntries()[0].seq, 51);

    const cyclic = { label: "ok" };
    cyclic.self = cyclic;
    assertEq(safeClone(cyclic).self, "[Circular]");

    const tl = createLogger({ capacity: 32 });
    assert(tl.warn("EMP", "spam", undefined, { throttleMs: 5000 }) !== null);
    assertEq(tl.warn("EMP", "spam", undefined, { throttleMs: 5000 }), null);
    assertEq(tl.getStats().suppressed, 1);
  });

  await test("Guarded FSM full campaign flow & invalid transition guard", () => {
    const fsm = createFsm();
    assertEq(fsm.transition(GAME_STATES.PLAYING).ok, false);
    for (const s of [
      GAME_STATES.MENU,
      GAME_STATES.LEVEL_SELECT,
      GAME_STATES.BRIEFING,
      GAME_STATES.COUNTDOWN,
      GAME_STATES.PLAYING,
      GAME_STATES.PAUSED,
      GAME_STATES.PLAYING,
      GAME_STATES.LEVEL_COMPLETE,
      GAME_STATES.CAMPAIGN_COMPLETE,
    ]) {
      assertEq(fsm.transition(s).ok, true, `transition to ${s}`);
    }
    assertEq(fsm.transition(GAME_STATES.ERROR_RECOVERY).ok, true);
    assertEq(fsm.transition(GAME_STATES.MENU).ok, true);
  });

  await test("Storage clamping, migration, fallback & settings-preserving reset", () => {
    const bad = sanitizeSave({ unlockedLevel: 99, settings: { masterVolume: 5, muted: true } });
    assertEq(bad.unlockedLevel, 5);
    assertEq(bad.settings.masterVolume, 1);

    const mem = createMemoryStorage();
    mem.setItem("t_save", JSON.stringify({ version: 0, u: 3 }));
    const store = createSaveStore({
      key: "t_save",
      storage: mem,
      migrations: { 0: (d) => ({ unlockedLevel: d.u }) },
    });
    assertEq(store.get().unlockedLevel, 3);
    store.updateSettings({ muted: true });
    store.recordLevelResult(1, { completed: true, score: 500, grade: "A", accuracy: 0.9, timeS: 30 });
    store.resetProgress();
    assertEq(store.get().unlockedLevel, 1);
    assertEq(store.get().levels["1"].bestScore, 0);
    assertEq(store.get().settings.muted, true);

    const broken = createSaveStore({
      storage: {
        getItem() { throw new Error("nope"); },
        setItem() { throw new Error("nope"); },
        removeItem() { throw new Error("nope"); },
      },
    });
    assertEq(broken.isUsingMemoryFallback(), true);
  });

  await test("Swept collision & line-crossing sensor (no tunneling at max speed)", () => {
    const floor = createChuteSegment({ id: "f", x1: 0, y1: 400, x2: 800, y2: 400, restitution: 0.35 });
    const hit = sweepCircleVsSegment(400, 350, 0, 300, 12, floor);
    assert(hit !== null && hit.cy <= 388.01);

    const p = { x: 400, y: 382, vx: 0, vy: PHYSICS.MAX_SPEED, radius: 10, angle: 0, angularVel: 0 };
    stepPartPhysics(p, [floor], FIXED_DT);
    assert(p.y <= 390, `tunneled y=${p.y}`);

    const cross = testLineCrossing(100, 100, 900, 100, 500, 50, 500, 200);
    assert(cross !== null && Math.abs(cross.x - 500) < 1e-6);
  });

  await test("Caliper exact-epsilon boundaries, spring readout & 2.2s jam eject", () => {
    assertEq(judgePartWidth(30.7, 30.0, 2.0).outcome, JUDGE_OUTCOMES.PERFECT);
    assertEq(judgePartWidth(32.0, 30.0, 2.0).outcome, JUDGE_OUTCOMES.GOOD);
    assertEq(judgePartWidth(32.01, 30.0, 2.0).outcome, JUDGE_OUTCOMES.LOOSE);
    assertEq(judgePartWidth(27.99, 30.0, 2.0).outcome, JUDGE_OUTCOMES.PINCHED);
    assertEq(judgePartWidth(10.1 + 0.2, 10.0, 0.3).outcome, JUDGE_OUTCOMES.GOOD);

    const cal = createCaliper({ id: "c", x: 500, y: 300, initialMm: 18, toleranceMm: 1.5 });
    const part = { id: "p", x: 520, y: 300, vx: 200, vy: 0, radius: 12, widthMm: 35 };
    const ev = processPartAtCaliper(cal, part, 480, 300);
    assertEq(ev.judgment.outcome, JUDGE_OUTCOMES.PINCHED);
    assertEq(cal.jammed, true);

    let ejected = false;
    for (let i = 0; i < Math.ceil(2.3 / FIXED_DT); i++) {
      if (updateCaliper(cal, FIXED_DT).ejected) ejected = true;
    }
    assertEq(ejected, true);
  });

  await test("Switch registry debounce/no-self-dup & EMP retarget/ground/overcharge", () => {
    const reg = createSwitchRegistry({ debounceS: 0.1 });
    reg.register({ id: "div-1", kind: "diverter" });
    reg.register({ id: "purge-0", kind: "purge" });

    const emp = createEmpSystem({ enabled: true, intervalS: 6, warnS: 2, lockS: 2.5, dischargeS: 0.5, cooldownS: 1 });
    // Grounding when no switch used
    emp.update(2.6, reg);
    assertEq(emp.update(2.0, reg)[0].type, "GROUNDED");
    emp.reset();

    // No self-duplication
    reg.activate("div-1", 1.0);
    reg.activate("div-1", 1.2);
    assertEq(reg.getPreviousSwitchId(), null);

    // Live retarget + overcharge slowing previous switch
    emp.setOvercharge(true);
    emp.update(2.6, reg); // telegraph div-1
    reg.activate("purge-0", 2.0);
    const evs = emp.update(0.1, reg);
    assertEq(evs[0].type, "RETARGET");
    assertEq(evs[0].targetSwitchId, "purge-0");
    const dis = emp.update(2.1, reg);
    assert(dis.some((e) => e.type === "LOCKED" && e.targetSwitchId === "purge-0"));
    assert(dis.some((e) => e.type === "OVERCHARGE_SLOW" && e.secondarySwitchId === "div-1"));
  });

  await test("Auger patterns, cycles & per-part cooldown", () => {
    const a = createAuger({ id: "a", pattern: AUGER_PATTERNS.CYCLING, x: 200, y: 200, radius: 28, openS: 1, warnS: 1, clogS: 1, clearS: 1 });
    const part = { id: "p", x: 205, y: 200, vx: 0, vy: 0, radius: 10, augerCooldownS: 0, contaminated: false };
    updateAuger(a, 1.5);
    assertEq(a.phase, AUGER_PHASES.WARNING);
    assertEq(resolvePartVsAuger(a, part), null);
    updateAuger(a, 2.5);
    assertEq(a.phase, AUGER_PHASES.CLOGGED);
    assert(resolvePartVsAuger(a, part) !== null);
    part.x = 205; part.y = 200;
    assertEq(resolvePartVsAuger(a, part), null); // blocked by cooldown
  });

  await test("Scoring, x1-x4 multipliers & S-D grading", () => {
    assertEq(computeMultiplier(0), 1);
    assertEq(computeMultiplier(4), 2);
    assertEq(computeMultiplier(12), 4);
    assertEq(computeMultiplier(50), 4);
    assertEq(computeGrade(0.96), "S");
    assertEq(computeGrade(0.86), "A");
    assertEq(computeGrade(0.75), "B");
    assertEq(computeGrade(0.58), "C");
    assertEq(computeGrade(0.2), "D");
  });

  await test("All 5 campaign levels pass strict load-time validation", () => {
    clearLevelRegistry();
    const list = registerCampaignLevels();
    assertEq(list.length, 5);
    const report = validateAllRegisteredLevels();
    assertEq(report.valid, true, JSON.stringify(report.results.filter((r) => !r.valid)));
  });

  await test("10x restart leak check (world, pools, listeners)", () => {
    clearLevelRegistry();
    registerCampaignLevels();
    const bus = createEventBus();
    const world = createWorldState();
    const pools = createEntityPools();
    const switchRegistry = createSwitchRegistry();
    const spawner = createWaveSpawner();
    const emp = createEmpSystem();
    const waveDirector = createWaveDirector();
    const bg = { ensure() {} };

    let activeScope = null;
    for (let i = 0; i < 10; i++) {
      if (activeScope) activeScope.dispose();
      activeScope = bus.scope("session");
      activeScope.on("tick", () => {});
      activeScope.on("score", () => {});

      loadLevelAtomic((i % 5) + 1, { world, pools, switchRegistry, spawner, emp, backgroundCache: bg, waveDirector });
      // Dirty pools & switch history before next restart
      pools.parts.acquire();
      pools.particles.acquire();
      pools.callouts.acquire();
      switchRegistry.activate("div-1", 5.0);
    }

    loadLevelAtomic(1, { world, pools, switchRegistry, spawner, emp, backgroundCache: bg, waveDirector });
    activeScope.dispose();
    assertEq(pools.parts.activeCount, 0);
    assertEq(pools.particles.activeCount, 0);
    assertEq(pools.callouts.activeCount, 0);
    assertEq(switchRegistry.getLastUsedSwitchId(), null);
    assertEq(bus.listenerCount(), 0);
  });

  await test("Headless solvability check for all 5 levels", () => {
    clearLevelRegistry();
    registerCampaignLevels();
    for (let id = 1; id <= 5; id++) {
      const level = getLevel(id);
      const world = createWorldState();
      const pools = createEntityPools();
      const spawner = createWaveSpawner();
      loadLevelAtomic(level, { world, pools, spawner });

      // Simulate ideal player calibrating every part and routing to its matching bin
      let safety = 0;
      while (world.status.sorted < world.status.quota && safety < 200) {
        safety++;
        const spawned = spawner.spawnNext(pools.parts);
        assert(spawned !== null, `L${id} spawner failed`);
        const p = spawned.part;
        const bin = world.bins.find((b) => doesPartMatchBin(p, b));
        assert(bin !== undefined, `L${id} part width ${p.widthMm}mm (reject=${p.isReject}) has no valid bin`);
        const result = applyBinResult(world.status, bin, p, JUDGE_OUTCOMES.PERFECT);
        assertEq(result.correct, true, `L${id} ideal delivery failed`);
        pools.parts.release(p);
      }
      assert(world.status.sorted >= world.status.quota, `L${id} failed to reach quota`);
      assert(world.status.integrity > 0, `L${id} lost integrity`);
    }
  });

  const passed = tests.filter((t) => t.ok).length;
  const failed = tests.length - passed;
  const end = (typeof performance !== "undefined" ? performance.now() : Date.now());

  return {
    total: tests.length,
    passed,
    failed,
    durationMs: Number((end - start).toFixed(1)),
    tests,
  };
}
