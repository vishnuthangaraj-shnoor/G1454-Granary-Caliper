/**
 * G1454 Granary Caliper — Procedural Web Audio API synthesizer & ambience.
 * Buses: master, sfx, ambience, ui -> DynamicsCompressor limiter -> destination.
 * Lazy unlock on first gesture, pause suspend, and silent fallback.
 */

import { clamp } from "../core/math.js";

/**
 * Creates a procedural Web Audio engine with graceful silent fallback.
 *
 * @param {{
 *   AudioContextCtor?: typeof AudioContext | null,
 *   masterVolume?: number,
 *   sfxVolume?: number,
 *   ambienceVolume?: number,
 *   uiVolume?: number,
 *   muted?: boolean,
 * }} [options]
 */
export function createSoundEngine(options = {}) {
  const AudioCtxCtor = options.AudioContextCtor !== undefined
    ? options.AudioContextCtor
    : (typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext || null) : null);

  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let ambienceGain = null;
  let uiGain = null;
  let limiter = null;
  let noiseBuffer = null;

  let ambienceSource = null;
  let ambienceActive = false;
  let unlocked = false;
  let silentFallback = !AudioCtxCtor;
  let muted = Boolean(options.muted);

  const volumes = {
    master: clamp(options.masterVolume ?? 0.8, 0, 1),
    sfx: clamp(options.sfxVolume ?? 0.9, 0, 1),
    ambience: clamp(options.ambienceVolume ?? 0.35, 0, 1),
    ui: clamp(options.uiVolume ?? 0.7, 0, 1),
  };

  function applyGains() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const targetMaster = muted ? 0 : volumes.master;
    masterGain.gain.setTargetAtTime(targetMaster, now, 0.015);
    sfxGain.gain.setTargetAtTime(volumes.sfx, now, 0.015);
    ambienceGain.gain.setTargetAtTime(volumes.ambience, now, 0.04);
    uiGain.gain.setTargetAtTime(volumes.ui, now, 0.015);
  }

  function buildNoiseBuffer(audioCtx) {
    const length = Math.max(1024, Math.floor(audioCtx.sampleRate * 1.5));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x1454cafe;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  function ensureContext() {
    if (silentFallback) return null;
    if (ctx) return ctx;

    try {
      ctx = new AudioCtxCtor();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      ambienceGain = ctx.createGain();
      uiGain = ctx.createGain();

      // Output limiter protects ears against overlapping chimes & EMP bursts
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.14;

      sfxGain.connect(masterGain);
      ambienceGain.connect(masterGain);
      uiGain.connect(masterGain);
      masterGain.connect(limiter);
      limiter.connect(ctx.destination);

      noiseBuffer = buildNoiseBuffer(ctx);
      applyGains();
      return ctx;
    } catch {
      silentFallback = true;
      ctx = null;
      return null;
    }
  }

  function unlock() {
    const audioCtx = ensureContext();
    if (!audioCtx) return false;
    try {
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        audioCtx.resume().catch(() => {});
      }
      unlocked = true;
      return true;
    } catch {
      silentFallback = true;
      return false;
    }
  }

  function suspend() {
    if (!ctx || typeof ctx.suspend !== "function") return false;
    try {
      if (ctx.state === "running") {
        ctx.suspend().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  function resume() {
    if (!ctx || !unlocked || typeof ctx.resume !== "function") return false;
    try {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  function setVolumes(next = {}) {
    if (next.master !== undefined) volumes.master = clamp(Number(next.master) || 0, 0, 1);
    if (next.sfx !== undefined) volumes.sfx = clamp(Number(next.sfx) || 0, 0, 1);
    if (next.ambience !== undefined) volumes.ambience = clamp(Number(next.ambience) || 0, 0, 1);
    if (next.ui !== undefined) volumes.ui = clamp(Number(next.ui) || 0, 0, 1);
    applyGains();
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    applyGains();
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  // --- Synthesis helpers ---

  function playTone(bus, freqStart, freqEnd, durS, type = "sine", peakGain = 0.25, delayS = 0) {
    if (!ctx || !unlocked || muted) return false;
    const t0 = ctx.currentTime + Math.max(0, delayS);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + durS);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.012, durS * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durS);

    osc.connect(g);
    g.connect(bus);
    osc.start(t0);
    osc.stop(t0 + durS + 0.02);
    return true;
  }

  function playNoise(bus, durS, filterType, freqStart, freqEnd, peakGain = 0.2, q = 1.2) {
    if (!ctx || !unlocked || muted || !noiseBuffer) return false;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(60, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), t0 + durS);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durS);

    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    src.start(t0);
    src.stop(t0 + durS + 0.03);
    return true;
  }

  function startAmbience() {
    if (!ctx || !unlocked || ambienceActive || !noiseBuffer) return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 185;
      filter.Q.value = 0.7;

      const localGain = ctx.createGain();
      localGain.gain.value = 0.16;

      src.connect(filter);
      filter.connect(localGain);
      localGain.connect(ambienceGain);
      src.start();

      ambienceSource = src;
      ambienceActive = true;
      return true;
    } catch {
      return false;
    }
  }

  function stopAmbience() {
    if (!ambienceSource) return false;
    try {
      ambienceSource.stop();
      ambienceSource.disconnect();
    } catch {
      // Ignore already-stopped source errors.
    }
    ambienceSource = null;
    ambienceActive = false;
    return true;
  }

  const cues = {
    ratchet: (opts = {}) => {
      const base = opts.fine ? 1480 : 980;
      return playTone(sfxGain, base, base * 0.55, 0.035, "triangle", 0.14);
    },
    clink: (opts = {}) => {
      const pitch = opts.perfect ? 1320 : 1040;
      playTone(sfxGain, pitch, pitch * 1.01, 0.16, "sine", 0.22);
      return playTone(sfxGain, pitch * 1.5, pitch * 1.48, 0.11, "triangle", 0.1, 0.01);
    },
    pinch: () => {
      playTone(sfxGain, 165, 58, 0.19, "sawtooth", 0.28);
      return playNoise(sfxGain, 0.14, "lowpass", 520, 140, 0.25);
    },
    diverter: () => {
      playTone(sfxGain, 260, 120, 0.065, "square", 0.15);
      return playTone(sfxGain, 520, 340, 0.04, "triangle", 0.1, 0.012);
    },
    purge: () => playNoise(sfxGain, 0.34, "bandpass", 2200, 620, 0.26, 2.0),
    augerAlert: () => {
      playTone(sfxGain, 540, 540, 0.09, "square", 0.14);
      return playTone(sfxGain, 420, 420, 0.1, "square", 0.14, 0.11);
    },
    empWhine: () => playTone(sfxGain, 280, 1450, 0.42, "sawtooth", 0.11),
    empZap: () => {
      playTone(sfxGain, 1200, 110, 0.24, "sawtooth", 0.22);
      return playNoise(sfxGain, 0.2, "highpass", 1800, 480, 0.22);
    },
    empLockout: () => {
      playTone(sfxGain, 240, 130, 0.22, "square", 0.16);
      return playTone(sfxGain, 180, 95, 0.22, "square", 0.14, 0.12);
    },
    grounded: () => {
      playTone(sfxGain, 440, 660, 0.18, "sine", 0.18);
      return playTone(sfxGain, 880, 880, 0.16, "sine", 0.1, 0.06);
    },
    binChime: (opts = {}) => {
      const mul = clamp(opts.multiplier ?? 1, 1, 4);
      const base = opts.reject ? 620 : (480 + (mul - 1) * 70);
      playTone(sfxGain, base, base, 0.2, "sine", 0.2);
      return playTone(sfxGain, base * 1.25, base * 1.25, 0.22, "triangle", 0.12, 0.06);
    },
    win: () => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => playTone(uiGain, n, n, 0.26, "triangle", 0.2, idx * 0.09));
      return true;
    },
    fail: () => {
      const notes = [330, 293.66, 220];
      notes.forEach((n, idx) => playTone(uiGain, n, n * 0.94, 0.28, "sawtooth", 0.14, idx * 0.12));
      return true;
    },
    uiClick: () => playTone(uiGain, 760, 520, 0.045, "triangle", 0.14),
    countdown: (opts = {}) => {
      const freq = opts.go ? 880 : 440;
      return playTone(uiGain, freq, freq, opts.go ? 0.24 : 0.12, "sine", 0.2);
    },
  };

  function play(cueName, cueOptions = {}) {
    if (silentFallback || !unlocked || muted) return false;
    const fn = cues[cueName];
    if (typeof fn !== "function") return false;
    try {
      return Boolean(fn(cueOptions));
    } catch {
      return false;
    }
  }

  function destroy() {
    stopAmbience();
    if (ctx && typeof ctx.close === "function") {
      try {
        ctx.close().catch(() => {});
      } catch {
        // Ignore close errors during teardown.
      }
    }
    ctx = null;
    masterGain = null;
    sfxGain = null;
    ambienceGain = null;
    uiGain = null;
    limiter = null;
    noiseBuffer = null;
    unlocked = false;
  }

  return {
    unlock,
    suspend,
    resume,
    setVolumes,
    setMuted,
    toggleMute,
    startAmbience,
    stopAmbience,
    play,
    destroy,
    getState: () => ({
      unlocked,
      muted,
      silentFallback,
      ambienceActive,
      contextState: ctx?.state ?? "none",
      volumes: { ...volumes },
    }),
    getCueNames: () => Object.keys(cues),
  };
}

export const soundEngine = createSoundEngine();
