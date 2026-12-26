// Heads-up display and screens: position, lap, speedometer, item slot, live
// standings, a circuit minimap, countdown lights, title and results podium.

import { VIEW_W, VIEW_H, TOTAL_LAPS, ITEMS, clamp } from './config.js';
import { standings } from './kart-physics.js';
import { drawKart } from './render-karts.js';

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(24,14,48,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,63,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#fff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(20,10,40,0.55)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, state) {
  const p = state.player;
  const order = standings(state);
  const place = order.indexOf(p) + 1;

  // Position and lap, top left.
  panel(ctx, 22, 20, 232, 128);
  text(ctx, ORDINAL[place - 1], 42, 56, 52, place === 1 ? '#ffd23f' : '#fff');
  text(ctx, `of ${state.all.length}`, 150, 64, 20, '#cfc4ee');
  text(ctx, `LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 42, 98, 24, '#7be0ff');
  const lapClock = state.phase === 'race' ? state.raceTime - (state.lapStart || 0) : 0;
  text(ctx, `⏱ ${formatTime(Math.max(0, lapClock))}${state.bestLap ? `  BEST ${formatTime(state.bestLap)}` : ''}`,
    42, 128, 16, '#ffe9a3');

  // Race clock, top centre.
  panel(ctx, VIEW_W / 2 - 92, 20, 184, 52);
  text(ctx, formatTime(state.raceTime), VIEW_W / 2, 47, 30, '#fff', 'center');

  // Standings tower, right side.
  panel(ctx, VIEW_W - 196, 20, 174, 30 + state.all.length * 27);
  text(ctx, 'STANDINGS', VIEW_W - 178, 38, 15, '#ffd23f');
  order.forEach((kart, i) => {
    const y = 66 + i * 27;
    ctx.fillStyle = kart.racer.body;
    ctx.beginPath(); ctx.roundRect(VIEW_W - 178, y - 9, 18, 18, 4); ctx.fill();
    text(ctx, `${i + 1} ${kart.racer.name}`, VIEW_W - 150, y, 17,
      kart.isPlayer ? '#ffd23f' : '#e8e2ff');
  });

  drawMinimap(ctx, state, order);
  drawSpeedometer(ctx, state);
  drawItemSlot(ctx, state);

  if (state.message && state.time < state.messageUntil) {
    const a = clamp((state.messageUntil - state.time) / 0.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    text(ctx, state.message, VIEW_W / 2, 128, 40, state.messageColor || '#ffd23f', 'center', 900);
    ctx.restore();
  }
  if (p.drifting !== 0 && p.driftTier >= 0) {
    const colors = ['#35b6ff', '#ff8a00', '#c44dff'];
    text(ctx, 'DRIFT CHARGED — RELEASE!', VIEW_W / 2, VIEW_H - 150, 24, colors[p.driftTier], 'center', 900);
  }
  drawDriftBar(ctx, state);
  if (p.drafting) {
    text(ctx, '💨 SLIPSTREAM!', VIEW_W / 2, VIEW_H - 196, 26, '#7be0ff', 'center', 900);
  } else if (p.draftT > 0.25) {
    text(ctx, 'IN THE WAKE…', VIEW_W / 2, VIEW_H - 196, 20, 'rgba(190,240,255,0.9)', 'center', 800);
  }
}

// Drift charge meter: three tier notches, fills blue → orange → violet.
function drawDriftBar(ctx, state) {
  const p = state.player;
  if (p.drifting === 0 && p.driftCharge <= 0) return;
  const w = 300; const x = VIEW_W / 2 - w / 2; const y = VIEW_H - 112;
  panel(ctx, x - 12, y - 26, w + 24, 54, 0.5);
  text(ctx, 'DRIFT CHARGE', x, y - 14, 13, '#cfc4ee', 'left', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 14, 7); ctx.fill();
  const frac = clamp(p.driftCharge / 2.2, 0, 1);
  const colors = ['#35b6ff', '#ff8a00', '#c44dff'];
  ctx.fillStyle = colors[Math.max(0, p.driftTier)];
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(14, w * frac), 14, 7); ctx.fill();
  for (const notch of [0.6 / 2.2, 1.3 / 2.2]) {
    ctx.fillStyle = 'rgba(20,10,40,0.8)';
    ctx.fillRect(x + w * notch - 2, y - 3, 4, 20);
  }
}

function drawSpeedometer(ctx, state) {
  const kmh = Math.round((state.player.speed / (200 * 36)) * 162);
  const cx = VIEW_W - 118;
  const cy = VIEW_H - 104;
  ctx.save();
  ctx.fillStyle = 'rgba(24,14,48,0.55)';
  ctx.beginPath(); ctx.arc(cx, cy, 84, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,63,0.4)';
  ctx.lineWidth = 2; ctx.stroke();
  const frac = clamp(kmh / 210, 0, 1);
  ctx.strokeStyle = state.player.boostT > 0 ? '#ff8a00' : '#35b6ff';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, 66, Math.PI * 0.75, Math.PI * 0.75 + frac * Math.PI * 1.5);
  ctx.stroke();
  text(ctx, String(kmh), cx, cy - 8, 44, '#fff', 'center', 900);
  text(ctx, 'km/h', cx, cy + 26, 17, '#cfc4ee', 'center');
  ctx.restore();
}

function drawItemSlot(ctx, state) {
  const p = state.player;
  const x = 26;
  const y = VIEW_H - 138;
  panel(ctx, x, y, 118, 118, 0.6);
  if (p.item) {
    const item = ITEMS[p.item];
    const pulse = 1 + Math.sin(state.time * 6) * 0.05;
    ctx.save();
    ctx.translate(x + 59, y + 52);
    ctx.scale(pulse, pulse);
    ctx.font = '54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.icon, 0, 0);
    ctx.restore();
    text(ctx, item.label, x + 59, y + 96, 14, '#ffd23f', 'center', 900);
    text(ctx, '[SPACE] USE', x + 59, y + 112, 11, '#cfc4ee', 'center', 800);
  } else if (p.shield) {
    ctx.font = '50px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🫧', x + 59, y + 50);
    text(ctx, 'GUARDED', x + 59, y + 102, 14, '#7be0ff', 'center', 900);
  } else {
    text(ctx, 'ITEM', x + 59, y + 46, 20, '#8d7fc0', 'center', 900);
    text(ctx, 'grab a crate', x + 59, y + 78, 14, '#8d7fc0', 'center');
  }
}

// Circuit outline integrated from segment curves, dots for every kart.
export function buildMinimap(circuit) {
  const pts = [];
  let heading = -Math.PI / 2;
  let x = 0; let y = 0;
  for (const seg of circuit.segments) {
    heading += seg.curve * 0.0042;
    x += Math.cos(heading) * 4;
    y += Math.sin(heading) * 4;
    pts.push({ x, y });
  }
  const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const minY = Math.min(...ys); const maxY = Math.max(...ys);
  const scale = 150 / Math.max(maxX - minX, maxY - minY);
  return pts.map((p) => ({ x: (p.x - minX) * scale, y: (p.y - minY) * scale }));
}

function drawMinimap(ctx, state, order) {
  const pts = state.minimap;
  const ox = 34;
  const oy = VIEW_H - 330;
  panel(ctx, ox - 12, oy - 12, 178, 178, 0.45);
  ctx.strokeStyle = 'rgba(247,243,232,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(ox + p.x, oy + p.y); else ctx.lineTo(ox + p.x, oy + p.y); });
  ctx.closePath();
  ctx.stroke();
  const total = state.circuit.trackLength;
  for (const kart of [...order].reverse()) {
    const f = ((kart.z % total) + total) % total / total;
    const p = pts[Math.floor(f * pts.length) % pts.length];
    ctx.fillStyle = kart.racer.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffd23f' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1;
    ctx.beginPath();
    ctx.arc(ox + p.x, oy + p.y, kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

export function drawCountdown(ctx, state) {
  const t = state.countdown;
  const stage = t > 2 ? 3 : t > 1 ? 2 : t > 0 ? 1 : 0;
  panel(ctx, VIEW_W / 2 - 190, 104, 380, 150, 0.5);
  for (let i = 0; i < 3; i++) {
    const lit = stage > 0 && i < 4 - stage;
    ctx.fillStyle = stage === 0 ? '#2fbf71' : lit ? '#e63b2e' : 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 88 + i * 88, 152, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3; ctx.stroke();
  }
  text(ctx, stage === 0 ? 'GO!' : String(stage), VIEW_W / 2, 220, stage === 0 ? 64 : 40,
    stage === 0 ? '#2fbf71' : '#ffd23f', 'center', 900);
  // Rocket-start hint + controls strip along the bottom of the grid shot.
  const revving = state.revT > 0.05;
  const hint = stage === 0
    ? (state.revT >= 0.35 && state.revT <= 1.45 ? '🚀 ROCKET START!' : '')
    : revving ? '🔥 REVVING… HOLD IT…' : '🚀 HOLD ↑ / W ON “1” FOR A ROCKET START!';
  if (hint) {
    text(ctx, hint, VIEW_W / 2, 292, 22, revving ? '#ff8a00' : '#ffe9a3', 'center', 900);
  }
  panel(ctx, VIEW_W / 2 - 430, VIEW_H - 58, 860, 44, 0.62);
  text(ctx, 'WASD / ↑↓←→ drive    SHIFT drift    SPACE item    R restart    M mute',
    VIEW_W / 2, VIEW_H - 36, 21, '#fff', 'center', 800);
}

export function drawTitle(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(27,16,53,0.25)');
  grad.addColorStop(0.65, 'rgba(27,16,53,0.05)');
  grad.addColorStop(1, 'rgba(27,16,53,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  text(ctx, '🏮 LANTERN BAY 🏮', VIEW_W / 2, 118, 76, '#ffd23f', 'center', 900);
  text(ctx, 'KART GRAND PRIX', VIEW_W / 2, 182, 54, '#fff', 'center', 900);
  text(ctx, 'Eight karts · three laps · one sunset. Rocket-start, drift, slipstream, cross first.',
    VIEW_W / 2, 232, 23, '#ffe9a3', 'center', 600);

  panel(ctx, VIEW_W / 2 - 330, VIEW_H - 218, 660, 150, 0.62);
  text(ctx, '↑ / W  accelerate      ↓ / S  brake      ← →  steer', VIEW_W / 2, VIEW_H - 182, 23, '#fff', 'center', 700);
  text(ctx, 'SHIFT + steer  drift (charge blue → orange → violet, release to boost)', VIEW_W / 2, VIEW_H - 146, 21, '#7be0ff', 'center', 700);
  text(ctx, 'SPACE / E  use item      M  mute      R  restart', VIEW_W / 2, VIEW_H - 112, 21, '#fff', 'center', 700);
  const blink = 0.65 + 0.35 * Math.sin(state.time * 4);
  ctx.save(); ctx.globalAlpha = blink;
  text(ctx, 'PRESS ENTER TO RACE', VIEW_W / 2, VIEW_H - 74, 28, '#ffd23f', 'center', 900);
  ctx.restore();
}

export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(20,12,44,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const order = standings(state);
  const place = order.indexOf(state.player) + 1;
  text(ctx, place === 1 ? '🏆 YOU WIN THE LANTERN BAY GRAND PRIX!' : `FINISHED ${ORDINAL[place - 1]}`,
    VIEW_W / 2, 92, 40, place === 1 ? '#ffd23f' : '#fff', 'center', 900);

  // Podium with the top three karts.
  const podium = [
    { kart: order[1], x: VIEW_W / 2 - 240, h: 120, label: '2nd' },
    { kart: order[0], x: VIEW_W / 2, h: 175, label: '1st' },
    { kart: order[2], x: VIEW_W / 2 + 240, h: 88, label: '3rd' },
  ];
  for (const step of podium) {
    if (!step.kart) continue;
    const baseY = 520;
    ctx.fillStyle = step.label === '1st' ? '#ffd23f' : step.label === '2nd' ? '#cfd6e4' : '#e09a5a';
    ctx.beginPath();
    ctx.roundRect(step.x - 95, baseY - step.h, 190, step.h, 8);
    ctx.fill();
    text(ctx, step.label, step.x, baseY - step.h / 2, 40, '#2c1e4a', 'center', 900);
    drawKart(ctx, step.x, baseY - step.h - 6, step.label === '1st' ? 210 : 175, step.kart.racer,
      { bob: Math.sin(state.time * 5 + step.x) * 0.6, name: step.label === '1st' ? null : step.kart.racer.name });
  }

  // Race card: total time, best lap, drift count, top speed.
  const stats = state.stats || { drifts: 0, topKmh: 0 };
  panel(ctx, VIEW_W / 2 - 400, 532, 800, 42, 0.66);
  text(ctx,
    `⏱ TOTAL ${formatTime(state.player.finishTime || state.raceTime)}    🏁 BEST LAP ${state.bestLap ? formatTime(state.bestLap) : '—'}    🌀 DRIFTS ${stats.drifts}    🚀 TOP ${stats.topKmh} km/h`,
    VIEW_W / 2, 554, 21, '#ffe9a3', 'center', 900);

  panel(ctx, VIEW_W / 2 - 250, 584, 500, 104, 0.66);
  order.forEach((kart, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i % 4;
    const x = VIEW_W / 2 - 225 + col * 255;
    const y = 606 + row * 24;
    ctx.fillStyle = kart.racer.body;
    ctx.beginPath(); ctx.roundRect(x, y - 9, 18, 18, 4); ctx.fill();
    text(ctx, `${i + 1}. ${kart.racer.name}${kart.finishTime ? '  ' + formatTime(kart.finishTime) : ''}`,
      x + 28, y, 18, kart.isPlayer ? '#ffd23f' : '#e8e2ff');
  });
  text(ctx, '🏁 RACE AGAIN — PRESS ENTER', VIEW_W / 2, VIEW_H - 18, 22, '#ffd23f', 'center', 900);
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
