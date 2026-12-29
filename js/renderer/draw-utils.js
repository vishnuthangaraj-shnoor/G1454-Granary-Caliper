/**
 * G1454 Granary Caliper — Reusable Canvas 2D drawing helpers.
 * Pure procedural vector primitives (zero external assets).
 */

export function roundRectPath(ctx, x, y, w, h, r = 6) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function drawRivets(ctx, points, radius = 2, color = "rgba(243, 216, 155, 0.35)") {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawBeveledPanel(ctx, x, y, w, h, options = {}) {
  const r = options.radius ?? 6;
  const fill = options.fill ?? "#28241d";
  const stroke = options.stroke ?? "rgba(212, 163, 75, 0.35)";
  const lineWidth = options.lineWidth ?? 1.5;

  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();

  // Top inner bevel highlight
  ctx.strokeStyle = "rgba(255, 240, 200, 0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + r, y + 1);
  ctx.lineTo(x + w - r, y + 1);
  ctx.stroke();

  if (stroke && lineWidth > 0) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBeam(ctx, x1, y1, x2, y2, thickness = 14, options = {}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;

  const angle = Math.atan2(dy, dx);
  const color = options.color ?? "#322c24";
  const edge = options.edgeColor ?? "rgba(212, 163, 75, 0.22)";
  const rivets = options.rivets !== false;

  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(angle);

  ctx.fillStyle = color;
  ctx.fillRect(0, -thickness / 2, len, thickness);

  // Top highlight & bottom shadow flanges
  ctx.fillStyle = "rgba(255, 238, 198, 0.08)";
  ctx.fillRect(0, -thickness / 2, len, 2.5);
  ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
  ctx.fillRect(0, thickness / 2 - 2.5, len, 2.5);

  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(0, -thickness / 2, len, thickness);

  if (rivets && len >= 48) {
    ctx.fillStyle = "rgba(212, 163, 75, 0.24)";
    for (let x = 20; x < len - 16; x += 48) {
      ctx.beginPath();
      ctx.arc(x, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function drawSiloCylinder(ctx, x, y, w, h, options = {}) {
  const bodyDark = options.darkColor ?? "#1d1a15";
  const bodyMid = options.midColor ?? "#2c2720";
  const bodyLight = options.lightColor ?? "#3c352b";
  const hoopColor = options.hoopColor ?? "rgba(212, 163, 75, 0.16)";
  const domeH = Math.min(28, w * 0.22);

  ctx.save();

  // Horizontal cylinder gradient
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, bodyDark);
  grad.addColorStop(0.28, bodyLight);
  grad.addColorStop(0.62, bodyMid);
  grad.addColorStop(1, "#161410");

  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Conical domed cap
  ctx.beginPath();
  ctx.moveTo(x - 3, y);
  ctx.lineTo(x + w * 0.16, y - domeH);
  ctx.lineTo(x + w * 0.84, y - domeH);
  ctx.lineTo(x + w + 3, y);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = hoopColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Horizontal reinforcement hoops
  ctx.strokeStyle = hoopColor;
  ctx.lineWidth = 1.5;
  for (let hy = y + 44; hy < y + h - 18; hy += 56) {
    ctx.beginPath();
    ctx.moveTo(x, hy);
    ctx.lineTo(x + w, hy);
    ctx.stroke();
  }

  // Subtle vertical corrugation ribs
  ctx.strokeStyle = "rgba(0, 0, 0, 0.18)";
  ctx.lineWidth = 1;
  for (let rx = x + 14; rx < x + w - 10; rx += 18) {
    ctx.beginPath();
    ctx.moveTo(rx, y);
    ctx.lineTo(rx, y + h);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255, 240, 200, 0.08)";
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

export function drawHatchedBand(ctx, x, y, w, h, colorA = "#d4a34b", colorB = "#231d14", stripeW = 10) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = colorB;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = colorA;
  for (let sx = x - h; sx < x + w + h; sx += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + stripeW, y + h);
    ctx.lineTo(sx + stripeW + h, y);
    ctx.lineTo(sx + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawArrowChevron(ctx, x, y, angle, size = 8, color = "#f3d89b", lineWidth = 2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-size * 0.55, -size * 0.65);
  ctx.lineTo(size * 0.45, 0);
  ctx.lineTo(-size * 0.55, size * 0.65);
  ctx.stroke();
  ctx.restore();
}

export function drawPillLabel(ctx, text, x, y, options = {}) {
  const font = options.font ?? '700 11px ui-monospace, "Cascadia Mono", Consolas, monospace';
  const padX = options.padX ?? 8;
  const h = options.height ?? 20;
  const bg = options.bg ?? "rgba(15, 14, 11, 0.88)";
  const border = options.border ?? "rgba(212, 163, 75, 0.4)";
  const color = options.color ?? "#f4ecda";

  ctx.save();
  ctx.font = font;
  const tw = ctx.measureText(text).width;
  const w = tw + padX * 2;
  const left = x - w / 2;
  const top = y - h / 2;

  roundRectPath(ctx, left, top, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}
