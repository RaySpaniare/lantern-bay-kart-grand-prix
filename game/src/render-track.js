// Scene rendering: sunset sky with parallax mountains and sea, the projected
// road ribbon with rumble strips and lane paint, and roadside scenery sprites.

import { VIEW_W, VIEW_H, ROAD_W, LANES, CAM_H, CAM_DEPTH, PLAYER_Z, DRAW_DIST, SEG_LEN, PALETTE, clamp } from './config.js';
import { SEGMENT_COLORS } from './track.js';
import { shade } from './render-karts.js';

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

export function drawSky(ctx, skyOffset, hillOffset, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.62);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.45, PALETTE.skyMid);
  grad.addColorStop(0.78, PALETTE.skyLow);
  grad.addColorStop(1, PALETTE.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars fading in at the top of the dusk.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 173.3 - skyOffset * 12) % VIEW_W + VIEW_W) % VIEW_W;
    const sy = (i * 57.7) % (VIEW_H * 0.30);
    const tw = 0.5 + 0.5 * Math.sin(time * 2 + i);
    ctx.globalAlpha = 0.25 + 0.55 * tw * (1 - sy / (VIEW_H * 0.32));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // The low sun and its glitter path on the sea.
  const sunX = VIEW_W * 0.72 - skyOffset * 30;
  const sunY = VIEW_H * 0.40;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  glow.addColorStop(0, 'rgba(255,233,163,0.95)');
  glow.addColorStop(0.25, 'rgba(255,179,92,0.55)');
  glow.addColorStop(1, 'rgba(255,179,92,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 280, sunY - 280, 560, 560);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, Math.PI * 2); ctx.fill();

  drawMountainBand(ctx, hillOffset * 0.4, VIEW_H * 0.50, 90, PALETTE.mountainFar, 0.011, 7);
  drawMountainBand(ctx, hillOffset * 0.8, VIEW_H * 0.545, 64, PALETTE.mountainNear, 0.017, 13);

  // Sea strip on the horizon with moving sparkle.
  const seaY = VIEW_H * 0.545;
  const seaGrad = ctx.createLinearGradient(0, seaY, 0, VIEW_H * 0.62);
  seaGrad.addColorStop(0, PALETTE.seaLight);
  seaGrad.addColorStop(1, PALETTE.sea);
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, seaY, VIEW_W, VIEW_H * 0.62 - seaY);
  ctx.fillStyle = 'rgba(255,233,163,0.8)';
  for (let i = 0; i < 26; i++) {
    const gx = sunX + Math.sin(i * 12.9 + time * 1.7) * (14 + i * 3.2);
    ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(time * 2.4 + i * 2.1));
    ctx.fillRect(gx, seaY + 4 + i * 2.1, 16 + (i % 5) * 7, 2);
  }
  ctx.globalAlpha = 1;
}

function drawMountainBand(ctx, offset, baseY, amp, color, freq, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY + amp);
  for (let x = 0; x <= VIEW_W; x += 16) {
    const y = baseY - Math.abs(Math.sin((x + offset * 900) * freq + seed)) * amp
      - Math.sin((x + offset * 900) * freq * 2.7 + seed * 2) * amp * 0.3;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(VIEW_W, baseY + amp);
  ctx.closePath();
  ctx.fill();
}

function project(p, cameraX, cameraY, cameraZ, width, height) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_W * width) / 2);
}

// Render the road and everything on it, far to near. `sprites` and `karts` are
// drawn by callbacks so this file stays about the track itself.
export function renderWorld(ctx, state, drawSprite, drawKartAt, drawPickup) {
  const { segments, trackLength, position, playerX, speedPct, time } = state;
  const baseSegment = segments[Math.floor(position / SEG_LEN) % segments.length];
  const basePct = (position % SEG_LEN) / SEG_LEN;
  const playerSegment = segments[Math.floor((position + PLAYER_Z) / SEG_LEN) % segments.length];
  const playerPct = ((position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPct;
  const maxY = VIEW_H;

  let x = 0;
  let dx = -(baseSegment.curve * basePct);
  const visible = [];

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2) * 0.82;
    seg.clip = maxY;
    const camZ = position - (seg.looped ? trackLength : 0);
    project(seg.p1, playerX * ROAD_W - x, playerY + CAM_H, camZ, VIEW_W, VIEW_H);
    project(seg.p2, playerX * ROAD_W - x - dx, playerY + CAM_H, camZ, VIEW_W, VIEW_H);
    x += dx;
    dx += seg.curve;
    seg.p1.world.x = 0; seg.p2.world.x = 0;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      continue;
    }
    visible.push(seg);
  }

  // Paint far to near so nearer asphalt overlaps the horizon cleanly.
  let clipY = VIEW_H;
  for (let i = visible.length - 1; i >= 0; i--) {
    const seg = visible[i];
    seg.clip = clipY;
    renderSegment(ctx, seg);
    clipY = seg.p1.screen.y;
  }

  // Scenery, pickups and rival karts, also far to near.
  for (let i = visible.length - 1; i >= 0; i--) {
    const seg = visible[i];
    for (const spr of seg.sprites) drawSprite(ctx, seg, spr, time);
    for (const crate of seg.crates) if (!crate.taken) drawPickup(ctx, seg, crate, 'crate', time);
    for (const pad of seg.pads) drawPickup(ctx, seg, pad, 'pad', time);
    for (const kart of seg.karts) drawKartAt(ctx, seg, kart, time);
    if (seg.fog > 0.02) {
      ctx.fillStyle = `rgba(232,93,117,${(seg.fog * 0.30).toFixed(3)})`;
      const y1 = seg.p2.screen.y;
      ctx.fillRect(0, y1, VIEW_W, seg.p1.screen.y - y1 + 1);
    }
  }
  return { playerSegment, playerY, speedPct };
}

function renderSegment(ctx, seg) {
  const c = SEGMENT_COLORS[seg.color];
  const { p1, p2 } = seg;
  const r1 = p1.screen.w / 7;
  const r2 = p2.screen.w / 7;
  const l1 = p1.screen.w * 0.035;
  const l2 = p2.screen.w * 0.035;

  ctx.fillStyle = c.grass;
  ctx.fillRect(0, p2.screen.y, VIEW_W, p1.screen.y - p2.screen.y + 1);
  // Sandy shoulder between grass and rumble strip.
  polygon(ctx, p1.screen.x - p1.screen.w - r1 * 2.1, p1.screen.y, p1.screen.x - p1.screen.w, p1.screen.y,
    p2.screen.x - p2.screen.w, p2.screen.y, p2.screen.x - p2.screen.w - r2 * 2.1, p2.screen.y, PALETTE.sand);
  polygon(ctx, p1.screen.x + p1.screen.w + r1 * 2.1, p1.screen.y, p1.screen.x + p1.screen.w, p1.screen.y,
    p2.screen.x + p2.screen.w, p2.screen.y, p2.screen.x + p2.screen.w + r2 * 2.1, p2.screen.y, PALETTE.sand);
  polygon(ctx, p1.screen.x - p1.screen.w - r1, p1.screen.y, p1.screen.x - p1.screen.w, p1.screen.y,
    p2.screen.x - p2.screen.w, p2.screen.y, p2.screen.x - p2.screen.w - r2, p2.screen.y, c.rumble);
  polygon(ctx, p1.screen.x + p1.screen.w + r1, p1.screen.y, p1.screen.x + p1.screen.w, p1.screen.y,
    p2.screen.x + p2.screen.w, p2.screen.y, p2.screen.x + p2.screen.w + r2, p2.screen.y, c.rumble);
  polygon(ctx, p1.screen.x - p1.screen.w, p1.screen.y, p1.screen.x + p1.screen.w, p1.screen.y,
    p2.screen.x + p2.screen.w, p2.screen.y, p2.screen.x - p2.screen.w, p2.screen.y, c.road);

  if (c.lane) {
    const laneW1 = (p1.screen.w * 2) / LANES;
    const laneW2 = (p2.screen.w * 2) / LANES;
    let lx1 = p1.screen.x - p1.screen.w + laneW1;
    let lx2 = p2.screen.x - p2.screen.w + laneW2;
    for (let lane = 1; lane < LANES; lane++) {
      polygon(ctx, lx1 - l1 / 2, p1.screen.y, lx1 + l1 / 2, p1.screen.y,
        lx2 + l2 / 2, p2.screen.y, lx2 - l2 / 2, p2.screen.y, c.lane);
      lx1 += laneW1; lx2 += laneW2;
    }
  }

  // Chequered start/finish paint on the home segment.
  if (seg.index === 0 || seg.index === 1) {
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const fx1 = p1.screen.x - p1.screen.w + (2 * p1.screen.w * i) / cols;
      const fx2 = p2.screen.x - p2.screen.w + (2 * p2.screen.w * i) / cols;
      const fw1 = (2 * p1.screen.w) / cols;
      const fw2 = (2 * p2.screen.w) / cols;
      polygon(ctx, fx1, p1.screen.y, fx1 + fw1, p1.screen.y, fx2 + fw2, p2.screen.y, fx2, p2.screen.y,
        (i + seg.index) % 2 === 0 ? '#15151c' : '#f7f3e8');
    }
  }
}

// ---- Roadside scenery, all vector-drawn ------------------------------------

export function drawScenery(ctx, seg, spr, time) {
  const scale = seg.p1.screen.scale;
  const x = seg.p1.screen.x + (scale * spr.offset * ROAD_W * VIEW_W) / 2;
  const y = seg.p1.screen.y;
  const w = scale * 1250 * (VIEW_W / 2) * spr.scale;
  if (w < 2 || x < -w * 2 || x > VIEW_W + w * 2) return;
  ctx.save();
  if (spr.kind === 'palm') drawPalm(ctx, x, y, w);
  else if (spr.kind === 'lantern') drawLantern(ctx, x, y, w, time);
  else if (spr.kind === 'rock') drawRock(ctx, x, y, w);
  else if (spr.kind === 'sign') drawSign(ctx, x, y, w, spr.offset < 0 ? -1 : 1);
  else if (spr.kind === 'grandstand') drawGrandstand(ctx, x, y, w, time);
  else if (spr.kind === 'lighthouse') drawLighthouse(ctx, x, y, w, time);
  else if (spr.kind === 'banner') drawBanner(ctx, seg, time);
  ctx.restore();
}

function drawPalm(ctx, x, y, w) {
  const h = w * 1.5;
  ctx.strokeStyle = '#7a4a21';
  ctx.lineWidth = Math.max(1, w * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + w * 0.10, y - h * 0.55, x + w * 0.22, y - h);
  ctx.stroke();
  const tx = x + w * 0.22;
  const ty = y - h;
  ctx.strokeStyle = '#1e7d46';
  ctx.lineWidth = Math.max(1, w * 0.055);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.05 + i * 0.15);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * w * 0.5, ty - Math.sin(a) * w * 0.42,
      tx + Math.cos(a) * w * 0.78, ty - Math.sin(a) * w * 0.30 + w * 0.22);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a1f';
  ctx.beginPath(); ctx.arc(tx - w * 0.05, ty + w * 0.05, w * 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx + w * 0.07, ty + w * 0.06, w * 0.055, 0, Math.PI * 2); ctx.fill();
}

function drawLantern(ctx, x, y, w, time) {
  const h = w * 1.15;
  ctx.strokeStyle = '#2c1e4a';
  ctx.lineWidth = Math.max(1, w * 0.045);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke();
  const flicker = 0.85 + 0.15 * Math.sin(time * 7 + x);
  const glow = ctx.createRadialGradient(x, y - h, 1, x, y - h, w * 0.55);
  glow.addColorStop(0, `rgba(255,210,63,${0.75 * flicker})`);
  glow.addColorStop(1, 'rgba(255,210,63,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - h, w * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffdf7e';
  ctx.beginPath(); ctx.ellipse(x, y - h, w * 0.13, w * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c7432e';
  ctx.lineWidth = Math.max(1, w * 0.03);
  ctx.stroke();
  ctx.fillStyle = '#c7432e';
  ctx.fillRect(x - w * 0.07, y - h - w * 0.22, w * 0.14, w * 0.06);
  ctx.fillRect(x - w * 0.02, y - h + w * 0.18, w * 0.04, w * 0.16);
}

function drawRock(ctx, x, y, w) {
  ctx.fillStyle = '#6b5b7a';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.lineTo(x - w * 0.28, y - w * 0.42);
  ctx.lineTo(x + w * 0.05, y - w * 0.58);
  ctx.lineTo(x + w * 0.42, y - w * 0.30);
  ctx.lineTo(x + w * 0.5, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a76a3';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.28, y - w * 0.42);
  ctx.lineTo(x + w * 0.05, y - w * 0.58);
  ctx.lineTo(x + w * 0.1, y - w * 0.2);
  ctx.lineTo(x - w * 0.12, y - w * 0.15);
  ctx.closePath(); ctx.fill();
}

function drawSign(ctx, x, y, w, dir) {
  ctx.fillStyle = '#4a3566';
  ctx.fillRect(x - w * 0.03, y - w * 0.85, w * 0.06, w * 0.85);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(x - dir * w * 0.34, y - w * 1.12);
  ctx.lineTo(x + dir * w * 0.22, y - w * 1.12);
  ctx.lineTo(x + dir * w * 0.44, y - w * 0.94);
  ctx.lineTo(x + dir * w * 0.22, y - w * 0.76);
  ctx.lineTo(x - dir * w * 0.34, y - w * 0.76);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2c1e4a';
  ctx.lineWidth = Math.max(1, w * 0.04);
  ctx.beginPath();
  ctx.moveTo(x - dir * w * 0.18, y - w * 0.94);
  ctx.lineTo(x + dir * w * 0.16, y - w * 0.94);
  ctx.lineTo(x + dir * w * 0.02, y - w * 1.06);
  ctx.moveTo(x + dir * w * 0.16, y - w * 0.94);
  ctx.lineTo(x + dir * w * 0.02, y - w * 0.82);
  ctx.stroke();
}

function drawGrandstand(ctx, x, y, w, time) {
  const gw = w * 1.9;
  const gh = w * 0.95;
  ctx.fillStyle = '#3d2560';
  ctx.fillRect(x - gw / 2, y - gh, gw, gh);
  // Crowd: rows of coloured dots that bounce.
  const colors = ['#ffd23f', '#ff8fd6', '#7be0ff', '#f7f3e8', '#ff8a00', '#2fbf71'];
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 16; i++) {
      const cx = x - gw / 2 + (i + 0.5) * (gw / 16);
      const cy = y - gh + (row + 0.7) * (gh / 6) + Math.sin(time * 6 + i * 1.7 + row) * w * 0.012;
      ctx.fillStyle = colors[(i * 3 + row * 5) % colors.length];
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, w * 0.035), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Roof and bunting.
  ctx.fillStyle = '#e63b2e';
  ctx.beginPath();
  ctx.moveTo(x - gw * 0.58, y - gh);
  ctx.lineTo(x, y - gh - w * 0.34);
  ctx.lineTo(x + gw * 0.58, y - gh);
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 9; i++) {
    const bx = x - gw / 2 + (i + 0.5) * (gw / 9);
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(bx - gw / 22, y - gh + w * 0.02);
    ctx.lineTo(bx + gw / 22, y - gh + w * 0.02);
    ctx.lineTo(bx, y - gh + w * 0.16);
    ctx.closePath(); ctx.fill();
  }
}

function drawLighthouse(ctx, x, y, w, time) {
  const h = w * 1.7;
  for (let i = 0; i < 5; i++) {
    const bw = w * (0.34 - i * 0.035);
    ctx.fillStyle = i % 2 === 0 ? '#f7f3e8' : '#e63b2e';
    ctx.fillRect(x - bw / 2, y - (h / 5) * (i + 1), bw, h / 5 + 1);
  }
  ctx.fillStyle = '#2c1e4a';
  ctx.fillRect(x - w * 0.13, y - h - w * 0.16, w * 0.26, w * 0.18);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.18, y - h - w * 0.16);
  ctx.lineTo(x, y - h - w * 0.36);
  ctx.lineTo(x + w * 0.18, y - h - w * 0.16);
  ctx.closePath(); ctx.fill();
  const beam = 0.5 + 0.5 * Math.sin(time * 0.9);
  const grad = ctx.createRadialGradient(x, y - h - w * 0.07, 1, x, y - h - w * 0.07, w * 0.8);
  grad.addColorStop(0, `rgba(255,240,180,${0.55 + 0.35 * beam})`);
  grad.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y - h - w * 0.07, w * 0.8, 0, Math.PI * 2); ctx.fill();
}

function drawBanner(ctx, seg, time) {
  const scale = seg.p1.screen.scale;
  const roadHalf = seg.p1.screen.w;
  const x = seg.p1.screen.x;
  const y = seg.p1.screen.y;
  const poleH = scale * 2400 * (VIEW_H / 2);
  if (poleH < 8) return;
  ctx.strokeStyle = '#2c1e4a';
  ctx.lineWidth = Math.max(1.5, scale * 900);
  ctx.beginPath();
  ctx.moveTo(x - roadHalf * 1.18, y); ctx.lineTo(x - roadHalf * 1.18, y - poleH);
  ctx.moveTo(x + roadHalf * 1.18, y); ctx.lineTo(x + roadHalf * 1.18, y - poleH);
  ctx.stroke();
  // String of lanterns sagging across the road.
  const colors = ['#ffd23f', '#ff8fd6', '#7be0ff', '#ff8a00'];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const lx = x - roadHalf * 1.18 + t * roadHalf * 2.36;
    const ly = y - poleH + Math.sin(t * Math.PI) * poleH * 0.16 + Math.sin(time * 3 + i) * 1.5;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath(); ctx.ellipse(lx, ly, Math.max(1.5, scale * 260), Math.max(2, scale * 340), 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Item crates and boost pads painted on / floating over the asphalt.
export function drawPickup(ctx, seg, pickup, kind, time) {
  const scale = seg.p1.screen.scale;
  const x = seg.p1.screen.x + (scale * pickup.offset * ROAD_W * VIEW_W) / 2;
  const y = seg.p1.screen.y;
  if (kind === 'pad') {
    const w = scale * 600 * (VIEW_W / 2);
    const h = Math.max(2, scale * 150 * (VIEW_H / 2));
    const pulse = 0.65 + 0.35 * Math.sin(time * 8);
    ctx.fillStyle = `rgba(53,224,255,${0.75 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x, y - h * 2.2);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 4, y);
    ctx.lineTo(x, y - h * 1.2);
    ctx.lineTo(x - w / 4, y);
    ctx.closePath(); ctx.fill();
    return;
  }
  const s = clamp(scale * 720 * (VIEW_W / 2), 2, 150);
  const bobY = y - s * 1.15 + Math.sin(time * 3.2 + pickup.offset * 9) * s * 0.10;
  ctx.save();
  ctx.translate(x, bobY);
  ctx.rotate(Math.sin(time * 2.2 + pickup.offset * 7) * 0.14);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 1.15);
  glow.addColorStop(0, 'rgba(255,210,63,0.55)');
  glow.addColorStop(1, 'rgba(255,210,63,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, s * 1.15, 0, Math.PI * 2); ctx.fill();
  const box = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
  box.addColorStop(0, '#ffe9a3');
  box.addColorStop(0.5, '#ffb35c');
  box.addColorStop(1, '#e85d75');
  ctx.fillStyle = box;
  ctx.beginPath();
  ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.stroke();
  ctx.fillStyle = '#7b2d8b';
  ctx.font = `900 ${s * 0.72}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, s * 0.04);
  ctx.restore();
}

export { shade };
