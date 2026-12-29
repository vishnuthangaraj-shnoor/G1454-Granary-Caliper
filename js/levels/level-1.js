/**
 * G1454 Granary Caliper — Level 1: Millstone Calibration
 * 1 caliper, 1 diverter, 2 bins, +/-3.0 mm, quota 12, dormant auger preview, tutorials.
 */

export const LEVEL_1 = {
  id: 1,
  name: "Millstone Calibration",
  subtitle: "Dial the caliper jaws and route every kernel cleanly.",
  seed: "G1454-L1-MILLSTONE",
  quota: 12,
  integrity: 5,
  toleranceMm: 3.0,
  hasPurge: false,
  spawn: { x: 110, y: 150, vx: 135, vy: 0 },
  briefing: {
    objective: "Sort 12 kernels into the Small (10-35 mm) and Large (35-60 mm) bins.",
    tips: [
      "Use A/D, Arrow keys, drag, or mouse wheel to size the caliper jaws.",
      "Hold Shift for 0.2 mm precision micro-steps.",
      "Press Q to flip the diverter toward the matching bin.",
    ],
  },
  hints: [
    { atS: 0.5, text: "Match caliper mm to each kernel using A/D, drag, or wheel." },
    { atS: 7.5, text: "Press Q to flip the diverter gate toward the target bin." },
    { atS: 15.0, text: "Notice the dormant auger preview — it wakes up on Level 2!" },
  ],
  chutes: [
    { id: "l1-c-feed", x1: 80, y1: 185, x2: 430, y2: 260, friction: 0.06, restitution: 0.2 },
    { id: "l1-c-mid", x1: 430, y1: 260, x2: 660, y2: 380, friction: 0.06, restitution: 0.2 },
    { id: "l1-c-left", x1: 620, y1: 410, x2: 330, y2: 575, friction: 0.07, restitution: 0.18 },
    { id: "l1-c-right", x1: 690, y1: 410, x2: 950, y2: 575, friction: 0.07, restitution: 0.18 },
  ],
  calipers: [
    {
      id: "cal-1",
      label: "MILL-A",
      x: 430,
      y: 230,
      minMm: 10,
      maxMm: 60,
      initialMm: 28,
      toleranceMm: 3.0,
      sensorHeight: 96,
    },
  ],
  diverters: [
    {
      id: "div-1",
      label: "GATE Q",
      hotkey: "Q",
      x: 655,
      y: 392,
      radius: 34,
      initialIndex: 0,
      routes: [
        { id: "b-small", label: "10-35", vx: -220, vy: 120 },
        { id: "b-large", label: "35-60", vx: 220, vy: 120 },
      ],
    },
  ],
  bins: [
    {
      id: "bin-small",
      label: "10-35 mm",
      x: 190,
      y: 590,
      w: 270,
      h: 82,
      minMm: 10,
      maxMm: 35,
      isReject: false,
      icon: "triangle",
      color: "#8bd46a",
    },
    {
      id: "bin-large",
      label: "35-60 mm",
      x: 820,
      y: 590,
      w: 270,
      h: 82,
      minMm: 35,
      maxMm: 60,
      isReject: false,
      icon: "square",
      color: "#d4a34b",
    },
  ],
  augers: [
    {
      id: "aug-preview",
      label: "PREVIEW",
      pattern: "dormant",
      x: 865,
      y: 265,
      radius: 26,
    },
  ],
  emp: { enabled: false },
  reserveSize: 12,
  waves: [
    {
      count: 6,
      spawnIntervalS: 2.8,
      rejectChance: 0,
      minMm: 16,
      maxMm: 46,
      maxJumpMm: 10,
      banner: "WAVE 1 · CALIBRATE THE MILL",
    },
    {
      count: 6,
      spawnIntervalS: 2.35,
      rejectChance: 0,
      minMm: 12,
      maxMm: 56,
      maxJumpMm: 16,
      banner: "WAVE 2 · FULL SCALE RANGE",
    },
  ],
};
