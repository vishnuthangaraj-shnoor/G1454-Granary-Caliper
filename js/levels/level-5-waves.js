/**
 * G1454 Granary Caliper — Level 5: Sovereign Elevator (Waves)
 * Wave 3 triggers EMP overcharge slowing `previousSwitchId`.
 */

export const LEVEL_5_WAVES = [
  {
    count: 10,
    spawnIntervalS: 1.85,
    rejectChance: 0.16,
    minMm: 12,
    maxMm: 54,
    maxJumpMm: 18,
    banner: "WAVE 1 · SOVEREIGN ASCENT",
  },
  {
    count: 12,
    spawnIntervalS: 1.65,
    rejectChance: 0.22,
    minMm: 10,
    maxMm: 58,
    maxJumpMm: 22,
    banner: "WAVE 2 · TRIPLE AUGER RHYTHM",
  },
  {
    count: 14,
    spawnIntervalS: 1.48,
    rejectChance: 0.25,
    minMm: 10,
    maxMm: 60,
    maxJumpMm: 26,
    banner: "WAVE 3 · OVERCHARGE SURGE",
    overrides: {
      empOvercharge: true,
    },
  },
];
