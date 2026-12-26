// Lantern Bay Kart Grand Prix — game state machine and main loop.
// Title → rocket-start countdown → three-lap race (drift tiers, slipstream,
// position-weighted items) against seven rivals → podium and race card.
// A ?shot=cover|grid|item|finish query stages a deterministic scene for screenshots.

import {
  VIEW_W, VIEW_H, SEG_LEN, ROAD_W, PLAYER_Z, TOTAL_LAPS, MAX_SPEED, ITEMS, clamp,
} from './config.js';
import { RACERS } from './config.js';
import { buildCircuit, findSegment } from './track.js';
import { makeRacerState, updatePlayer, updateAI, useItem, standings, tickPickups } from './kart-physics.js';
import { drawSky, renderWorld, drawScenery, drawPickup } from './render-track.js';
import { drawKart } from './render-karts.js';
import { drawHud, drawCountdown, drawTitle, drawResults, buildMinimap } from './hud.js';
import { KartAudio } from './audio.js';
import { makeInput } from './input.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
if (shotMode) {
  let seed = 987654321;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

const audio = new KartAudio();
let state = null;

function newRace() {
  const circuit = buildCircuit();
  const all = RACERS.map((racer, i) => makeRacerState(racer, i, i === 0));
  // Player starts at the back of the grid: eight karts to carve through.
  const player = all[0];
  player.z = -7 * SEG_LEN * 3.4;
  player.x = 0.34;
  all.slice(1).forEach((kart, i) => { kart.z = -i * SEG_LEN * 3.4; kart.x = i % 2 === 0 ? -0.34 : 0.34; });
  return {
    circuit, all, player, rivals: all.slice(1),
    phase: 'title', time: 0, raceTime: 0, countdown: 3.6, countStage: 4,
    skyOffset: 0, hillOffset: 0, slicks: [], particles: [], skidMarks: [],
    message: '', messageUntil: 0, messageColor: '#ffd23f',
    minimap: buildMinimap(circuit), shake: 0, finishedAt: 0,
    revT: 0, lapStart: 0, bestLap: 0, lockTarget: null, lockUntil: 0,
    stats: { drifts: 0, itemsUsed: 0, topKmh: 0 },
  };
}

function say(msg, color = '#ffd23f', secs = 2.2) {
  state.message = msg;
  state.messageColor = color;
  state.messageUntil = state.time + secs;
}

const input = makeInput((action) => {
  audio.ensure();
  if (action === 'mute') { audio.muted = !audio.muted; say(audio.muted ? 'SOUND OFF' : 'SOUND ON', '#7be0ff', 1.2); }
  if (action === 'confirm') {
    if (state.phase === 'title') startCountdown();
    else if (state.phase === 'results') { state = newRace(); startCountdown(); }
  }
  if (action === 'restart' && state.phase !== 'title') { state = newRace(); startCountdown(); }
  if (action === 'item' && state.phase === 'race') {
    const events = [];
    useItem(state, state.player, events);
    handleEvents(events);
  }
});

function startCountdown() {
  state.phase = 'countdown';
  state.countdown = 3.6;
  state.countStage = 4;
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'pickup') { audio.pickup(); say(`${ITEMS[e.item].icon} ${ITEMS[e.item].label}!`, '#ffd23f', 1.8); }
    if (e.type === 'useItem' && e.kart.isPlayer) {
      audio.useItem(); state.stats.itemsUsed++;
      if (e.item === 'chili' || e.item === 'magnet') audio.boost();
    }
    if (e.type === 'pad') { audio.boost(); state.shake = Math.max(state.shake, 0.3); }
    if (e.type === 'slipstream') { audio.boost(); say('💨 SLIPSTREAM!', '#7be0ff', 1.2); }
    if (e.type === 'driftBoost') {
      audio.boost(); state.stats.drifts++;
      say('DRIFT BOOST!', ['#35b6ff', '#ff8a00', '#c44dff'][e.tier], 1.1);
    }
    if (e.type === 'bump') { audio.bump(); state.shake = Math.max(state.shake, 0.35); }
    if (e.type === 'spin') {
      if (e.kart.isPlayer) { audio.spin(); say('SPUN OUT!', '#ff3860', 1.6); state.shake = 0.7; }
      else if (e.by && e.by.isPlayer) {
        // Your ink found its mark: lock-on reticle + battle report.
        state.lockTarget = e.kart; state.lockUntil = state.time + 1.6;
        say(`🎯 HIT! ${e.kart.racer.name} SPUN OUT!`, '#ffd23f', 1.8);
      } else say(`${e.kart.racer.name} SPUN!`, '#7be0ff', 1.4);
    }
    if (e.type === 'shieldPop') {
      if (e.kart.isPlayer) { audio.shieldPop(); say('BUBBLE SAVED YOU!', '#7be0ff', 1.6); }
      else if (e.by && e.by.isPlayer) say(`${e.kart.racer.name}'S BUBBLE POPPED!`, '#7be0ff', 1.4);
    }
    if (e.type === 'driftSparks') { spawnDriftSparks(e.tier); spawnSkidMark(); }
    if (e.type === 'offroad' && Math.random() < 0.55) spawnDust();
  }
}

// Fading tyre marks where the drift scrubbed the asphalt (screen space).
function spawnSkidMark() {
  const p = state.player;
  state.skidMarks.push({
    x: VIEW_W / 2 + p.steerVis * 26 + p.drifting * 34 + (Math.random() - 0.5) * 150,
    y: VIEW_H - 58 + Math.random() * 16,
    w: 46 + Math.random() * 40, life: 1.4, maxLife: 1.4,
  });
  if (state.skidMarks.length > 90) state.skidMarks.splice(0, state.skidMarks.length - 90);
}

function spawnSmoke() {
  state.particles.push({
    x: VIEW_W / 2 + (Math.random() - 0.5) * 190, y: VIEW_H - 66,
    vx: (Math.random() - 0.5) * 70, vy: -60 - Math.random() * 90,
    life: 1.1, maxLife: 1.1, size: 14 + Math.random() * 18, color: 'rgba(40,36,48,0.55)',
  });
}

function spawnDriftSparks(tier) {
  const colors = ['#bfe9ff', '#35b6ff', '#ff8a00', '#c44dff'];
  for (let i = 0; i < 3; i++) {
    state.particles.push({
      x: VIEW_W / 2 + (Math.random() - 0.5) * 260, y: VIEW_H - 78 + Math.random() * 22,
      vx: (Math.random() - 0.5) * 260, vy: -40 - Math.random() * 130,
      life: 0.45, maxLife: 0.45, size: 3 + Math.random() * 4, color: colors[tier + 1],
    });
  }
}

function spawnDust() {
  state.particles.push({
    x: VIEW_W / 2 + (Math.random() - 0.5) * 300, y: VIEW_H - 70,
    vx: (Math.random() - 0.5) * 120, vy: -30 - Math.random() * 60,
    life: 0.7, maxLife: 0.7, size: 8 + Math.random() * 12, color: 'rgba(242,200,121,0.5)',
  });
}

function spawnConfetti() {
  const colors = ['#ffd23f', '#ff8fd6', '#7be0ff', '#2fbf71', '#ff8a00'];
  for (let i = 0; i < 6; i++) {
    state.particles.push({
      x: Math.random() * VIEW_W, y: -10,
      vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 160,
      life: 2.6, maxLife: 2.6, size: 5 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}

function update(dt) {
  state.time += dt;
  const p = state.player;
  const seg = findSegment(state.circuit.segments, p.z);
  state.skyOffset += seg.curve * (p.speed / MAX_SPEED) * dt * 0.55;
  state.hillOffset += seg.curve * (p.speed / MAX_SPEED) * dt * 1.1;
  state.shake = Math.max(0, state.shake - dt * 2.2);

  for (const part of state.particles) {
    part.x += part.vx * dt; part.y += part.vy * dt; part.life -= dt;
  }
  state.particles = state.particles.filter((part) => part.life > 0).slice(-220);
  for (const mark of state.skidMarks) { mark.life -= dt; mark.y += dt * 130; }
  state.skidMarks = state.skidMarks.filter((mark) => mark.life > 0);

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const stage = state.countdown > 2.6 ? 3 : state.countdown > 1.6 ? 2 : state.countdown > 0.6 ? 1 : 0;
    if (stage !== state.countStage) { state.countStage = stage; audio.countBeep(stage === 0); }
    // Rocket start: hold the throttle through the last beat for a launch
    // boost; hold it from the first light and you cook the tyres instead.
    if (input.up) { state.revT += dt; if (state.revT > 1.5 && Math.random() < 0.5) spawnSmoke(); }
    else state.revT = Math.max(0, state.revT - dt * 3);
    if (state.countdown <= 0.6 && state.phase === 'countdown') {
      state.phase = 'race';
      state.lapStart = 0;
      if (state.revT >= 0.35 && state.revT <= 1.45) {
        p.boostT = 1.6; p.boostGain = 0.34; p.speed = MAX_SPEED * 0.42;
        audio.boost(); state.shake = 0.4;
        say('🚀 ROCKET START!', '#2fbf71', 1.6);
      } else if (state.revT > 1.45) {
        p.burnoutT = 1.4; p.speed = MAX_SPEED * 0.06;
        for (let i = 0; i < 26; i++) spawnSmoke();
        say('💨 BURNOUT! TOO EAGER!', '#ff3860', 1.8);
      } else {
        say('GO!', '#2fbf71', 1.2);
      }
      // A couple of rivals nail their launch too, so the grid stays honest.
      for (const kart of state.rivals) {
        if (Math.random() < 0.35) { kart.boostT = 1.2; kart.boostGain = 0.3; kart.speed = MAX_SPEED * 0.3; }
      }
    }
    return;
  }
  if (state.phase !== 'race' && state.phase !== 'results') return;

  state.raceTime += dt;
  const events = [];
  if (state.phase === 'race') updatePlayer(state, dt, input, events);
  updateAI(state, dt, events);
  tickPickups(state, dt);
  handleEvents(events);

  state.stats.topKmh = Math.max(state.stats.topKmh, Math.round((p.speed / (200 * 36)) * 162));

  // Lap and finish bookkeeping for every kart.
  for (const kart of state.all) {
    const lapNow = Math.floor(kart.z / state.circuit.trackLength) + 1;
    if (lapNow > kart.lap) {
      kart.lap = lapNow;
      if (kart.isPlayer) {
        const lapTime = state.raceTime - state.lapStart;
        if (lapTime > 5 && (!state.bestLap || lapTime < state.bestLap)) state.bestLap = lapTime;
        state.lapStart = state.raceTime;
        if (lapNow <= TOTAL_LAPS) {
          audio.lap();
          say(lapNow === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${lapNow}`, '#7be0ff', 2);
        }
      }
    }
    if (!kart.finished && kart.z >= TOTAL_LAPS * state.circuit.trackLength) {
      kart.finished = true;
      kart.finishTime = state.raceTime;
      if (kart.isPlayer) {
        state.phase = 'results';
        state.finishedAt = state.time;
        audio.fanfare();
      }
    }
  }
  if (state.phase === 'results') spawnConfetti();
  audio.engine(p.speed / MAX_SPEED, p.boostT > 0);
}

function draw() {
  const p = state.player;
  ctx.save();
  // Camera leans into a drift — three to five degrees of roll sells the slide.
  if (p.drifting !== 0 && state.phase === 'race') {
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.rotate(-p.drifting * 0.055);
    ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
  }
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake * 14, (Math.random() - 0.5) * state.shake * 10);
  }
  drawSky(ctx, state.skyOffset, state.hillOffset, state.time);

  // Place rivals and ink slicks into their segments for the painter's pass.
  for (const seg of state.circuit.segments) seg.karts.length = 0;
  for (const kart of state.rivals) {
    findSegment(state.circuit.segments, kart.z).karts.push(kart);
  }
  const position = (((p.z - PLAYER_Z) % state.circuit.trackLength) + state.circuit.trackLength) % state.circuit.trackLength;
  renderWorld(ctx,
    {
      segments: state.circuit.segments, trackLength: state.circuit.trackLength,
      position, playerX: p.x, speedPct: p.speed / MAX_SPEED, time: state.time,
    },
    (c, seg, spr, t) => drawScenery(c, seg, spr, t),
    (c, seg, kart) => drawRival(c, seg, kart),
    (c, seg, pickup, kind, t) => drawPickup(c, seg, pickup, kind, t));
  drawSlicks(position);

  // The player's own kart, big in the chase view.
  const speedPct = p.speed / MAX_SPEED;
  const kartW = 308 + speedPct * 16;
  const kartX = VIEW_W / 2 + p.steerVis * 26 + (p.drifting ? p.drifting * 34 : 0);
  const kartY = VIEW_H - 52 + Math.sin(state.time * 22) * speedPct * 2.4;
  drawSkidMarks();
  drawKart(ctx, kartX, kartY, kartW, p.racer, {
    steer: p.steerVis, drift: p.drifting, boost: p.boostT > 0 ? state.time : 0,
    boostScale: p.boostGain >= 0.3 ? 1.55 : 1.15,
    spin: p.spinT > 0 ? 1.15 - p.spinT : 0, shield: p.shield,
    bob: state.phase === 'countdown' && input.up ? Math.sin(state.time * 30) * 0.5 : 0,
  });

  drawParticles();
  if (p.boostT > 0 || p.drafting) drawSpeedLines();
  if (p.drafting) drawWakeStreaks();
  ctx.restore();

  if (state.phase === 'title') { drawTitle(ctx, state); return; }
  if (state.phase === 'results') { drawResults(ctx, state); return; }
  drawHud(ctx, state);
  if (state.phase === 'countdown') drawCountdown(ctx, state);
}

function drawRival(c, seg, kart) {
  const scale = seg.p1.screen.scale;
  const pct = ((kart.z % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
  const destX = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct
    + (scale * kart.x * ROAD_W * VIEW_W) / 2;
  const destY = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
  const destW = scale * 760 * (VIEW_W / 2);
  if (destW < 6) return;
  drawKart(c, destX, destY, destW, kart.racer, {
    steer: kart.steerVis, drift: kart.drifting, boost: kart.boostT > 0 ? state.time : 0,
    spin: kart.spinT > 0 ? 1.15 - kart.spinT : 0, shield: kart.shield,
    name: destW > 90 ? kart.racer.name : null,
  });
  // Lock-on reticle on the rival your item just hit.
  if (state.lockTarget === kart && state.time < state.lockUntil) {
    const r = destW * 0.62;
    const cy = destY - destW * 0.42;
    c.save();
    c.strokeStyle = '#ff3860';
    c.lineWidth = Math.max(3, destW * 0.02);
    c.setLineDash([r * 0.42, r * 0.24]);
    c.lineDashOffset = -state.time * 90;
    c.beginPath(); c.arc(destX, cy, r, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      c.beginPath();
      c.moveTo(destX + dx * r * 1.12, cy + dy * r * 1.12);
      c.lineTo(destX + dx * r * 1.34, cy + dy * r * 1.34);
      c.stroke();
    }
    c.restore();
  }
}

function drawSkidMarks() {
  for (const mark of state.skidMarks) {
    ctx.save();
    ctx.globalAlpha = clamp(mark.life / mark.maxLife, 0, 1) * 0.5;
    ctx.fillStyle = '#14121c';
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, mark.w / 2, mark.w / 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Wind ribbons curling off the kart ahead while the slipstream tow is on.
function drawWakeStreaks() {
  ctx.save();
  ctx.strokeStyle = 'rgba(190,240,255,0.65)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const lane = Math.floor(i / 2);
    const prog = ((state.time * 1.7 + lane * 0.23) % 1);
    const x = VIEW_W / 2 + side * (120 + lane * 64 + prog * 190);
    const y = VIEW_H - 330 + prog * 250 + lane * 16;
    ctx.globalAlpha = 0.75 * (1 - prog);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + side * 26, y + 42, x + side * 58, y + 96);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSlicks(position) {
  for (const slick of state.slicks) {
    let rel = slick.z - state.player.z;
    if (rel < -SEG_LEN * 4 || rel > SEG_LEN * 90) continue;
    const seg = findSegment(state.circuit.segments, slick.z);
    const scale = seg.p1.screen.scale;
    const x = seg.p1.screen.x + (scale * slick.x * ROAD_W * VIEW_W) / 2;
    const y = seg.p1.screen.y;
    const w = clamp(scale * 900 * (VIEW_W / 2), 2, 240);
    ctx.fillStyle = 'rgba(24,16,64,0.82)';
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, w / 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(123,47,247,0.5)';
    ctx.beginPath();
    ctx.ellipse(x - w * 0.12, y - w * 0.02, w / 5, w / 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles() {
  for (const part of state.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(part.life / part.maxLife, 0, 1);
    ctx.fillStyle = part.color;
    ctx.beginPath();
    ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSpeedLines() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + state.time * 2;
    const r1 = 330 + ((i * 67 + state.time * 900) % 190);
    const x1 = VIEW_W / 2 + Math.cos(a) * r1 * 1.35;
    const y1 = VIEW_H / 2 + Math.sin(a) * r1 * 0.72;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(a) * 64, y1 + Math.sin(a) * 34);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- Screenshot staging -----------------------------------------------------
// Deterministic scenes for the four dossier screenshots: a cover-worthy drift
// chase, the rocket-start grid, an item hit, and the podium race card.
function stageShot(kind) {
  state = newRace();
  const p = state.player;
  const segs = state.circuit.segments;

  if (kind === 'grid') {
    // The GO! beat: lights green, grid launching, controls strip up.
    state.phase = 'countdown';
    state.countdown = 0;
    state.time = 4.2;
    state.revT = 0.8;
    state.rivals.forEach((kart, i) => { kart.boostT = i % 2 === 0 ? 1.2 : 0; kart.boostGain = 0.3; });
    return;
  }
  if (kind === 'finish') {
    state.phase = 'results';
    state.raceTime = 168.4;
    state.time = 30;
    state.bestLap = 54.2;
    state.stats = { drifts: 17, itemsUsed: 6, topKmh: 196 };
    state.all.forEach((kart, i) => {
      kart.z = TOTAL_LAPS * state.circuit.trackLength + (8 - i) * SEG_LEN * 6;
      kart.finished = true;
      kart.finishTime = 168.4 + i * 2.7;
    });
    // Player takes the win for the cover-worthy podium.
    p.finishTime = 168.4;
    state.rivals.forEach((kart, i) => { kart.finishTime = 171 + i * 2.7; });
    for (let i = 0; i < 130; i++) { spawnConfetti(); update(1 / 60); }
    state.phase = 'results';
    return;
  }

  state.phase = 'race';
  state.time = 52;

  if (kind === 'cover') {
    // Lap 2, lighthouse bend exit: 2nd place, violet-spark drift, leader in
    // reach, crate row and boost pad ahead, shielded rival in the mirror.
    state.raceTime = 74.6;
    state.lapStart = 56.8;
    state.bestLap = 55.9;
    const anchor = 372; // hard right-hander, crates at 388, banner overhead
    p.z = state.circuit.trackLength + anchor * SEG_LEN;
    p.lap = 2;
    p.x = 0.22;
    p.speed = MAX_SPEED * 1.04;
    p.drifting = 1;
    p.driftCharge = 2.3;
    p.driftTier = 2;
    p.boostT = 1.4;
    p.boostGain = 0.35;
    p.steerVis = 0.8;
    p.item = 'chili';
    p.drafting = true;
    p.draftT = 1.4;
    const [mira, kenji, poppy, otto, luna, bruno, sable] = state.rivals;
    mira.z = p.z + 1500; mira.x = -0.32; mira.drifting = 1; mira.shield = true; mira.steerVis = 0.7;
    mira.speed = MAX_SPEED * 0.99; mira.lap = 2;
    kenji.z = p.z - 620; kenji.x = -0.88; kenji.shield = true; kenji.steerVis = 0.4;
    kenji.speed = MAX_SPEED * 0.97; kenji.lap = 2;
    poppy.z = p.z - 1500; poppy.x = 0.55; poppy.lap = 2;
    otto.z = p.z - 2400; otto.x = -0.4; otto.lap = 2;
    luna.z = p.z - 3300; luna.x = 0.2; luna.lap = 2;
    bruno.z = p.z - 4300; bruno.x = -0.6; bruno.lap = 2;
    sable.z = p.z - 5300; sable.x = 0.45; sable.lap = 2;
    for (const kart of state.rivals) kart.speed = kart.speed || MAX_SPEED * kart.racer.skill;
    state.slicks.push({ z: p.z + SEG_LEN * 22, x: 0.62, owner: mira, dead: false, age: 1 });
    for (let i = 0; i < 60; i++) { spawnDriftSparks(2); spawnSkidMark(); }
    for (const mark of state.skidMarks) mark.life = 0.7 + Math.random() * 0.7;
    say('🌀 VIOLET SPARK DRIFT!', '#c44dff', 3);
    return;
  }

  // item: your ink slick just caught Poppy — reticle on, battle report up.
  state.raceTime = 112.3;
  state.lapStart = 57.1;
  state.bestLap = 55.4;
  const anchor = 788; // beach straight, crate row ahead at 816
  p.z = state.circuit.trackLength * 2 + anchor * SEG_LEN;
  p.lap = 3;
  p.x = -0.18;
  p.speed = MAX_SPEED * 0.98;
  p.steerVis = -0.3;
  p.item = 'bubble';
  const [mira, kenji, poppy, otto, luna, bruno, sable] = state.rivals;
  mira.z = p.z + 3400; mira.x = 0.3; mira.lap = 3;
  kenji.z = p.z + 2100; kenji.x = -0.55; kenji.shield = true; kenji.lap = 3;
  poppy.z = p.z + 1150; poppy.x = 0.28; poppy.spinT = 0.85; poppy.lap = 3;
  otto.z = p.z - 900; otto.x = 0.7; otto.lap = 3;
  luna.z = p.z - 2100; luna.x = -0.5; luna.lap = 3;
  bruno.z = p.z - 3200; bruno.x = 0.15; bruno.lap = 3;
  sable.z = p.z - 4400; sable.x = -0.35; sable.lap = 3;
  for (const kart of state.rivals) {
    kart.speed = MAX_SPEED * kart.racer.skill;
    kart.steerVis = kart.x * 0.5;
  }
  state.slicks.push({ z: poppy.z - SEG_LEN * 1.2, x: 0.28, owner: p, dead: false, age: 0.4 });
  state.lockTarget = poppy;
  state.lockUntil = state.time + 2;
  say('🎯 HIT! POPPY SPUN OUT!', '#ffd23f', 3);
}

state = newRace();
if (shotMode) {
  stageShot(shotMode);
  draw();
  document.title = `shot:${shotMode}:ready`;
} else {
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= 1 / 60) { update(1 / 60); acc -= 1 / 60; }
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export { standings };
