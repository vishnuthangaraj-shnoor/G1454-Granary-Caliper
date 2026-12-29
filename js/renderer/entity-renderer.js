/**
 * G1454 Granary Caliper — Dynamic entity renderer (Canvas 2D).
 * Renders chutes with active chevrons, vernier calipers (mm scale, tenths strip,
 * sensor beam, drag handle, jam/lock indicators), spinning parts with upright
 * readable width labels & reject cracks, augers with patrol tracks & phase rings,
 * EMP tether arcs, and labeled bins with unique shape icons.
 */

import { AUGER_PATTERNS, AUGER_PHASES, CALIPER, EMP_STATES } from "../core/constants.js";
import { clamp } from "../core/math.js";
import {
  drawArrowChevron,
  drawBeveledPanel,
  drawHatchedBand,
  drawPillLabel,
  roundRectPath,
} from "./draw-utils.js";

const PHASE_COLORS = Object.freeze({
  [AUGER_PHASES.OPEN]: "#5fd694",
  [AUGER_PHASES.WARNING]: "#f0b84f",
  [AUGER_PHASES.CLOGGED]: "#ee6a5e",
  [AUGER_PHASES.CLEARING]: "#6ec4e8",
});

export function renderChutes(ctx, chutes, simTimeS = 0, reducedMotion = false) {
  if (!Array.isArray(chutes)) return;

  for (let i = 0; i < chutes.length; i++) {
    const seg = chutes[i];
    if (!seg) continue;

    const angle = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
    const len = seg.length ?? Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    const active = seg.active !== false;

    ctx.save();
    // Subtle drop shadow
    ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1 + 5);
    ctx.lineTo(seg.x2, seg.y2 + 5);
    ctx.stroke();

    // Trough body
    ctx.strokeStyle = active ? "#3d352a" : "#26231e";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    // Inner rail highlight
    ctx.strokeStyle = active ? "rgba(243, 216, 155, 0.55)" : "rgba(180, 165, 140, 0.2)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1 - 4);
    ctx.lineTo(seg.x2, seg.y2 - 4);
    ctx.stroke();

    // Active direction chevrons marching along chute tangent
    if (active && len >= 40) {
      const spacing = 46;
      const offset = reducedMotion ? 0 : ((simTimeS * 58) % spacing);
      for (let d = 18 + offset; d < len - 14; d += spacing) {
        const cx = seg.x1 + seg.tx * d;
        const cy = seg.y1 + seg.ty * d;
        drawArrowChevron(ctx, cx, cy, angle, 5.5, "rgba(243, 216, 155, 0.72)", 1.7);
      }
    }

    // End caps
    ctx.fillStyle = active ? "#d4a34b" : "#5e5446";
    ctx.beginPath();
    ctx.arc(seg.x1, seg.y1, 5, 0, Math.PI * 2);
    ctx.arc(seg.x2, seg.y2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function renderDiverters(ctx, diverters, switchMetaMap = null) {
  if (!Array.isArray(diverters)) return;

  for (let i = 0; i < diverters.length; i++) {
    const div = diverters[i];
    if (!div) continue;

    const meta = switchMetaMap?.get(div.id);
    const locked = Boolean(meta?.locked);
    const isLastUsed = Boolean(meta?.isLastUsed);
    const route = div.routes?.[div.activeIndex];
    const angle = route && typeof route.vx === "number"
      ? Math.atan2(route.vy, route.vx)
      : (div.activeIndex === 0 ? Math.PI * 0.75 : Math.PI * 0.25);

    ctx.save();
    // Base ring
    ctx.beginPath();
    ctx.arc(div.x, div.y, div.radius ?? 32, 0, Math.PI * 2);
    ctx.fillStyle = locked ? "rgba(48, 22, 62, 0.86)" : "rgba(30, 26, 20, 0.88)";
    ctx.fill();
    ctx.lineWidth = isLastUsed ? 3 : 2;
    ctx.strokeStyle = locked ? "#c77dff" : (isLastUsed ? "#f3d89b" : "rgba(212, 163, 75, 0.55)");
    ctx.stroke();

    // Active directional vane paddle
    ctx.save();
    ctx.translate(div.x, div.y);
    ctx.rotate(angle);
    roundRectPath(ctx, -8, -5, 34, 10, 4);
    ctx.fillStyle = locked ? "#c77dff" : "#d4a34b";
    ctx.fill();
    drawArrowChevron(ctx, 20, 0, 0, 6.5, "#1b1a17", 2.2);
    ctx.restore();

    // Center hub rivet
    ctx.beginPath();
    ctx.arc(div.x, div.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#f3d89b";
    ctx.fill();

    // Hotkey / lock badge
    const badgeText = locked
      ? `LOCK ${meta.lockTimerS.toFixed(1)}s`
      : (div.hotkey ? `[${div.hotkey}] ${div.label}` : div.label);
    drawPillLabel(ctx, badgeText, div.x, div.y - (div.radius ?? 32) - 14, {
      border: locked ? "#c77dff" : (isLastUsed ? "#f3d89b" : "rgba(212, 163, 75, 0.45)"),
      color: locked ? "#e2b8ff" : "#f4ecda",
    });
    ctx.restore();
  }
}

export function renderCalipers(ctx, calipers, activeStationIndex = 0, simTimeS = 0) {
  if (!Array.isArray(calipers)) return;

  for (let i = 0; i < calipers.length; i++) {
    const cal = calipers[i];
    if (!cal) continue;

    const isActive = i === activeStationIndex;
    const panelW = 148;
    const panelH = 86;
    const px = cal.x - panelW / 2;
    const py = cal.y - panelH / 2 - 22;

    ctx.save();

    // 1. Sensor beam along caliper crossing line
    const sl = cal.sensorLine;
    if (sl) {
      const pulse = 0.55 + 0.3 * Math.sin(simTimeS * 6);
      ctx.strokeStyle = cal.jammed
        ? `rgba(238, 106, 94, ${pulse})`
        : (cal.locked ? "rgba(199, 125, 255, 0.65)" : `rgba(110, 196, 232, ${isActive ? pulse : 0.32})`);
      ctx.lineWidth = isActive ? 4 : 2.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2, sl.y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. Caliper housing body
    drawBeveledPanel(ctx, px, py, panelW, panelH, {
      fill: cal.locked ? "rgba(38, 22, 50, 0.94)" : "rgba(28, 24, 18, 0.95)",
      stroke: cal.jammed
        ? "#ee6a5e"
        : (cal.locked ? "#c77dff" : (isActive ? "#f3d89b" : "rgba(212, 163, 75, 0.45)")),
      lineWidth: isActive ? 2.5 : 1.5,
      radius: 8,
    });

    // 3. Main mm scale bar (10–60 mm)
    const scaleX = px + 14;
    const scaleY = py + 38;
    const scaleW = panelW - 28;
    const span = Math.max(1, cal.maxMm - cal.minMm);
    const norm = clamp((cal.displayMm - cal.minMm) / span, 0, 1);

    ctx.fillStyle = "#17140f";
    ctx.fillRect(scaleX, scaleY, scaleW, 10);
    ctx.strokeStyle = "rgba(212, 163, 75, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(scaleX, scaleY, scaleW, 10);

    for (let mm = cal.minMm; mm <= cal.maxMm; mm += 5) {
      const tx = scaleX + ((mm - cal.minMm) / span) * scaleW;
      const major = mm % 10 === 0;
      ctx.strokeStyle = major ? "rgba(243, 216, 155, 0.85)" : "rgba(212, 163, 75, 0.4)";
      ctx.beginPath();
      ctx.moveTo(tx, scaleY);
      ctx.lineTo(tx, scaleY + (major ? 10 : 5));
      ctx.stroke();
    }

    // 4. Tenths vernier strip (shows fractional mm precision clearly)
    const tenths = cal.displayMm - Math.floor(cal.displayMm);
    const stripY = scaleY + 13;
    ctx.fillStyle = "rgba(18, 16, 12, 0.9)";
    ctx.fillRect(scaleX, stripY, scaleW, 10);
    const vernierW = 36;
    const vernierX = scaleX + clamp(norm * scaleW - vernierW / 2, 0, scaleW - vernierW);
    ctx.fillStyle = "#d4a34b";
    ctx.fillRect(vernierX, stripY, vernierW, 10);
    ctx.strokeStyle = "#1b1a17";
    for (let k = 0; k <= 5; k++) {
      const vx = vernierX + (k / 5) * vernierW;
      ctx.beginPath();
      ctx.moveTo(vx, stripY);
      ctx.lineTo(vx, stripY + 7);
      ctx.stroke();
    }
    // Fine marker pip shifted by tenths
    const pipX = vernierX + tenths * vernierW;
    ctx.fillStyle = "#6ec4e8";
    ctx.fillRect(pipX - 1, stripY - 2, 2, 14);

    // 5. Drag handle indicator
    const handleX = scaleX + norm * scaleW;
    roundRectPath(ctx, handleX - 8, scaleY - 6, 16, 18, 3);
    ctx.fillStyle = cal.dragActive ? "#f3d89b" : "#e6be6c";
    ctx.fill();
    ctx.strokeStyle = "#1b1a17";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Grip ridges
    ctx.beginPath();
    ctx.moveTo(handleX - 3, scaleY - 2);
    ctx.lineTo(handleX - 3, scaleY + 8);
    ctx.moveTo(handleX + 3, scaleY - 2);
    ctx.lineTo(handleX + 3, scaleY + 8);
    ctx.stroke();

    // 6. Readout & tolerance badge
    ctx.fillStyle = "#f4ecda";
    ctx.font = '700 16px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`${cal.displayMm.toFixed(1)}mm`, px + 12, py + 19);

    ctx.fillStyle = "#b0a287";
    ctx.font = '600 10px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = "right";
    ctx.fillText(`±${cal.toleranceMm.toFixed(1)}`, px + panelW - 12, py + 19);

    // Station label footer
    ctx.textAlign = "center";
    ctx.fillStyle = isActive ? "#f3d89b" : "#b0a287";
    ctx.fillText(`[${i + 1}] ${cal.label}`, cal.x, py + panelH - 10);

    // 7. Jam & EMP lock indicators
    if (cal.jammed) {
      drawPillLabel(ctx, `JAM ${cal.jamTimerS.toFixed(1)}s`, cal.x, py - 12, {
        bg: "rgba(92, 22, 18, 0.94)",
        border: "#ee6a5e",
        color: "#ffd6d1",
      });
    } else if (cal.locked) {
      drawPillLabel(ctx, `LOCKED ${cal.lockTimerS.toFixed(1)}s`, cal.x, py - 12, {
        bg: "rgba(44, 18, 62, 0.94)",
        border: "#c77dff",
        color: "#ebd0ff",
      });
    } else if (cal.slowFactor < 1) {
      drawPillLabel(ctx, "SLOWED", cal.x, py - 12, {
        bg: "rgba(46, 36, 16, 0.94)",
        border: "#f0b84f",
        color: "#ffe3a3",
      });
    }

    ctx.restore();
  }
}

export function renderParts(ctx, partPool) {
  if (!partPool) return;

  const drawOne = (p) => {
    const r = p.radius || 14;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Contamination hazard halo
    if (p.contaminated) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(199, 125, 255, 0.8)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Spinning grain body
    ctx.save();
    ctx.rotate(p.angle || 0);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = p.contaminated ? "#8b5c9e" : p.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.isReject ? "#ff9288" : p.accentColor;
    ctx.stroke();

    // Inner rotating crease / grain texture
    ctx.strokeStyle = "rgba(255, 245, 220, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, 0);
    ctx.lineTo(r * 0.65, 0);
    ctx.stroke();

    // Reject fissure cracks
    if (p.isReject) {
      ctx.strokeStyle = "#2b0d0a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.6);
      ctx.lineTo(-r * 0.1, -r * 0.1);
      ctx.lineTo(r * 0.25, r * 0.15);
      ctx.lineTo(r * 0.55, r * 0.65);
      ctx.moveTo(-r * 0.1, -r * 0.1);
      ctx.lineTo(r * 0.35, -r * 0.45);
      ctx.stroke();
    }
    ctx.restore();

    // Upright readable width label (never rotates upside down!)
    const text = Number.isInteger(p.widthMm) ? String(p.widthMm) : p.widthMm.toFixed(1);
    ctx.font = '700 10px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(15, 14, 11, 0.85)";
    ctx.fillRect(-16, -r - 15, 32, 13);
    ctx.fillStyle = p.isReject ? "#ffb3ab" : "#f4ecda";
    ctx.fillText(text, 0, -r - 3);

    ctx.restore();
  };

  if (typeof partPool.forEachActive === "function") {
    partPool.forEachActive(drawOne);
  } else if (Array.isArray(partPool)) {
    for (let i = 0; i < partPool.length; i++) {
      if (partPool[i]?.active !== false) drawOne(partPool[i]);
    }
  }
}

export function renderAugers(ctx, augers) {
  if (!Array.isArray(augers)) return;

  for (let i = 0; i < augers.length; i++) {
    const a = augers[i];
    if (!a) continue;
    const phaseColor = PHASE_COLORS[a.phase] ?? "#b0a287";

    ctx.save();
    // Patrol track line for patrol-cycling augers
    if (a.pattern === AUGER_PATTERNS.PATROL_CYCLING && Array.isArray(a.patrol) && a.patrol.length >= 2) {
      ctx.strokeStyle = "rgba(212, 163, 75, 0.32)";
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(a.patrol[0].x, a.patrol[0].y);
      for (let k = 1; k < a.patrol.length; k++) {
        ctx.lineTo(a.patrol[k].x, a.patrol[k].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(212, 163, 75, 0.55)";
      for (const wp of a.patrol) {
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Outer phase ring
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius + 7, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Progress arc
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * clamp(1 - (a.phaseProgress ?? 0), 0, 1);
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius + 7, startAngle, endAngle);
    ctx.strokeStyle = phaseColor;
    ctx.lineWidth = a.phase === AUGER_PHASES.CLOGGED ? 5 : 4;
    ctx.stroke();

    // Hopper drum body
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
    ctx.fillStyle = a.phase === AUGER_PHASES.CLOGGED ? "#3f1c18" : "#25211a";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = phaseColor;
    ctx.stroke();

    // Rotating screw vanes
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.spinAngle || 0);
    ctx.strokeStyle = a.phase === AUGER_PHASES.CLOGGED ? "#ff9288" : "rgba(243, 216, 155, 0.72)";
    ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, a.radius * 0.62, ang, ang + 0.9);
      ctx.stroke();
    }
    ctx.restore();

    // Center cap & phase label
    ctx.beginPath();
    ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = phaseColor;
    ctx.fill();

    if (a.pattern !== AUGER_PATTERNS.DORMANT) {
      drawPillLabel(ctx, a.phase, a.x, a.y + a.radius + 20, {
        border: phaseColor,
        color: phaseColor,
        height: 16,
      });
    } else {
      drawPillLabel(ctx, "DORMANT", a.x, a.y + a.radius + 20, {
        border: "rgba(180, 165, 140, 0.35)",
        color: "#b0a287",
        height: 16,
      });
    }
    ctx.restore();
  }
}

export function renderEmpTether(ctx, empSnapshot, switchPositions, simTimeS = 0) {
  if (!empSnapshot || !empSnapshot.enabled) return;
  const { state, targetSwitchId, secondarySwitchId } = empSnapshot;
  if (state !== EMP_STATES.TELEGRAPH && state !== EMP_STATES.DISCHARGING) return;

  const coilX = 640;
  const coilY = 74;

  // Overhead EMP coil node
  ctx.save();
  ctx.beginPath();
  ctx.arc(coilX, coilY, 14, 0, Math.PI * 2);
  ctx.fillStyle = state === EMP_STATES.DISCHARGING ? "#72d5ff" : "#3a2e14";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = state === EMP_STATES.DISCHARGING ? "#e6faff" : "#f0b84f";
  ctx.stroke();

  const drawArc = (targetId, color, jagged) => {
    const pos = targetId ? switchPositions?.get(targetId) : null;
    if (!pos) return;

    ctx.strokeStyle = color;
    ctx.lineWidth = jagged ? 3.5 : 2;
    if (!jagged) ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(coilX, coilY);

    const segs = jagged ? 8 : 2;
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const bx = coilX + (pos.x - coilX) * t;
      const by = coilY + (pos.y - coilY) * t;
      const jitter = jagged ? Math.sin(simTimeS * 90 + s * 4.3) * 14 : 0;
      ctx.lineTo(bx + jitter, by + jitter * 0.4);
    }
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  if (targetSwitchId) {
    drawArc(
      targetSwitchId,
      state === EMP_STATES.DISCHARGING ? "#72d5ff" : "rgba(240, 184, 79, 0.85)",
      state === EMP_STATES.DISCHARGING
    );
  }
  if (secondarySwitchId) {
    drawArc(secondarySwitchId, "rgba(199, 125, 255, 0.85)", state === EMP_STATES.DISCHARGING);
  }
  ctx.restore();
}

function drawBinIcon(ctx, icon, x, y, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  if (icon === "cross") {
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.stroke();
  } else if (icon === "triangle") {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.lineTo(x - r, y + r);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === "diamond") {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === "square") {
    ctx.strokeRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  } else if (icon === "hexagon") {
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3 - Math.PI / 6;
      const hx = x + Math.cos(ang) * r;
      const hy = y + Math.sin(ang) * r;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderBins(ctx, bins) {
  if (!Array.isArray(bins)) return;

  for (let i = 0; i < bins.length; i++) {
    const bin = bins[i];
    if (!bin) continue;

    ctx.save();
    drawBeveledPanel(ctx, bin.x, bin.y, bin.w, bin.h, {
      fill: bin.isReject ? "rgba(56, 22, 20, 0.9)" : "rgba(28, 25, 19, 0.9)",
      stroke: bin.color ?? (bin.isReject ? "#ee6a5e" : "#d4a34b"),
      lineWidth: 2,
      radius: 6,
    });

    // Rim hazard band
    drawHatchedBand(
      ctx,
      bin.x + 2,
      bin.y + 2,
      bin.w - 4,
      8,
      bin.isReject ? "#ee6a5e" : "#d4a34b",
      "#1c1914",
      8
    );

    const cx = bin.x + bin.w / 2;
    drawBinIcon(ctx, bin.icon ?? (bin.isReject ? "cross" : "circle"), cx, bin.y + 30, 9, bin.color ?? "#f3d89b");

    ctx.fillStyle = "#f4ecda";
    ctx.font = '700 12px ui-monospace, "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bin.label, cx, bin.y + bin.h - 18);

    if (bin.receivedCount > 0) {
      drawPillLabel(ctx, String(bin.receivedCount), bin.x + bin.w - 20, bin.y + 22, {
        height: 16,
        padX: 6,
        border: bin.color ?? "#d4a34b",
      });
    }
    ctx.restore();
  }
}

export function renderWorldEntities(ctx, world, options = {}) {
  const simTimeS = options.simTimeS ?? world.simTime ?? 0;
  const reducedMotion = Boolean(options.reducedMotion);
  const switchMetaMap = options.switchMetaMap ?? null;
  const switchPositions = options.switchPositions ?? null;

  renderChutes(ctx, world.chutes, simTimeS, reducedMotion);
  renderBins(ctx, world.bins);
  renderAugers(ctx, world.augers);
  renderDiverters(ctx, world.diverters, switchMetaMap);
  renderCalipers(ctx, world.calipers, world.activeStationIndex ?? 0, simTimeS);
  renderParts(ctx, options.partPool ?? world.pools?.parts);
  renderEmpTether(ctx, options.empSnapshot ?? world.emp, switchPositions, simTimeS);
}
