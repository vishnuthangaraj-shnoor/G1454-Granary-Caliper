/**
 * G1454 Granary Caliper — Wave director for banners and wave overrides
 * (e.g., Level 5 Wave 3 EMP overcharge slowing previousSwitchId).
 * Pure, DOM-free ES6+ module.
 */

export function createWaveDirector() {
  let waves = [];
  let currentWaveIndex = -1;
  let bannerText = "";
  let bannerTimerS = 0;
  let activeOverrides = {};

  function configure(nextWaves = []) {
    waves = Array.isArray(nextWaves) ? nextWaves.map((w) => ({ ...w })) : [];
    currentWaveIndex = -1;
    bannerText = "";
    bannerTimerS = 0;
    activeOverrides = {};
  }

  function showBanner(text, durationS = 2.8) {
    bannerText = String(text ?? "");
    bannerTimerS = bannerText ? Math.max(0.2, durationS) : 0;
  }

  /**
   * Activates a wave index, displays its banner, and applies wave overrides
   * (such as `empOvercharge: true` or `toleranceMm` overrides).
   */
  function enterWave(waveIndex, context = {}) {
    if (waveIndex < 0 || waveIndex >= waves.length) return null;
    if (waveIndex === currentWaveIndex) return null;

    currentWaveIndex = waveIndex;
    const wave = waves[waveIndex];
    const banner = wave.banner ?? `WAVE ${waveIndex + 1}`;
    showBanner(banner, wave.bannerDurationS ?? 2.8);

    activeOverrides = { ...(wave.overrides ?? {}) };

    if (activeOverrides.empOvercharge !== undefined && context.emp) {
      context.emp.setOvercharge(Boolean(activeOverrides.empOvercharge));
    }
    if (typeof activeOverrides.toleranceMm === "number" && Array.isArray(context.calipers)) {
      for (const cal of context.calipers) {
        if (cal) cal.toleranceMm = activeOverrides.toleranceMm;
      }
    }

    return { waveIndex, banner, overrides: { ...activeOverrides } };
  }

  function update(dt) {
    if (bannerTimerS > 0 && dt > 0) {
      bannerTimerS = Math.max(0, bannerTimerS - dt);
      if (bannerTimerS === 0) {
        bannerText = "";
      }
    }
  }

  function reset() {
    currentWaveIndex = -1;
    bannerText = "";
    bannerTimerS = 0;
    activeOverrides = {};
  }

  return {
    configure,
    enterWave,
    showBanner,
    update,
    reset,
    getBanner: () => (bannerTimerS > 0 ? bannerText : ""),
    getActiveOverrides: () => ({ ...activeOverrides }),
    getCurrentWaveIndex: () => Math.max(0, currentWaveIndex),
    getWaveCount: () => waves.length,
  };
}
