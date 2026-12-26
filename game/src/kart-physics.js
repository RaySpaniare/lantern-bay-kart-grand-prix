// Driving model: arcade throttle/brake, drift with three charge tiers, off-road
// drag, kart-to-kart bumps, and rival AI with lane choice, mistakes and a gentle
// rubber band so the pack stays a race instead of a parade.

import {
  SEG_LEN, CENTRIFUGAL, MAX_SPEED, BOOST_SPEED, ACCEL, BRAKE, DECEL,
  OFFROAD_DECEL, OFFROAD_LIMIT, clamp, overlap,
} from './config.js';
import { findSegment } from './track.js';

export const DRIFT_TIERS = [
  { charge: 0.6, boost: 0.8, gain: 0.15, color: '#35b6ff', name: 'BLUE SPARK' },
  { charge: 1.3, boost: 1.3, gain: 0.25, color: '#ff8a00', name: 'ORANGE SPARK' },
  { charge: 2.2, boost: 1.8, gain: 0.35, color: '#c44dff', name: 'VIOLET SPARK' },
];

export function makeRacerState(racer, gridSlot, isPlayer) {
  return {
    racer, isPlayer,
    z: -gridSlot * SEG_LEN * 2.2,                 // staggered grid behind the line
    x: (gridSlot % 2 === 0 ? -0.42 : 0.42),
    speed: 0, steerVis: 0,
    lap: 1, finished: false, finishTime: 0,
    item: null, shield: false, boostT: 0, boostGain: 0, spinT: 0,
    drifting: 0, driftCharge: 0, driftTier: -1,
    draftT: 0, drafting: false, burnoutT: 0,
    laneTarget: 0, thinkT: Math.random() * 0.3, mistakeT: 0, itemT: 0,
    rubber: 1, wobble: Math.random() * Math.PI * 2,
  };
}

function topSpeed(kart) {
  let base = kart.isPlayer ? MAX_SPEED : MAX_SPEED * kart.racer.skill * kart.rubber;
  if (kart.drafting) base *= 1.09; // slipstream tow: a free slice of top speed
  return kart.boostT > 0 ? base * (1 + kart.boostGain) + (BOOST_SPEED - MAX_SPEED) * 0.4 : base;
}

export function updatePlayer(state, dt, input, events) {
  const p = state.player;
  const seg = findSegment(state.circuit.segments, p.z);
  const speedPct = p.speed / MAX_SPEED;
  const dx = dt * 2.1 * Math.min(1, speedPct + 0.25);

  if (p.spinT > 0) {
    p.spinT -= dt;
    p.speed = Math.max(0, p.speed + BRAKE * 0.55 * dt);
  } else {
    const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.steerVis += (steer - p.steerVis) * Math.min(1, dt * 10);

    // Drift: hold Shift while steering at speed; charge tiers, release to boost.
    const wantDrift = input.drift && steer !== 0 && p.speed > MAX_SPEED * 0.42;
    if (wantDrift && p.drifting === 0) { p.drifting = steer; p.driftCharge = 0; }
    if (p.drifting !== 0) {
      if (!input.drift || p.speed < MAX_SPEED * 0.30) {
        const tier = DRIFT_TIERS[p.driftTier];
        if (tier) {
          p.boostT = Math.max(p.boostT, tier.boost);
          p.boostGain = tier.gain;
          events.push({ type: 'driftBoost', tier: p.driftTier });
        }
        p.drifting = 0; p.driftCharge = 0; p.driftTier = -1;
      } else {
        p.driftCharge += dt;
        p.driftTier = DRIFT_TIERS.reduce((acc, t, i) => (p.driftCharge >= t.charge ? i : acc), -1);
        p.x += p.drifting * dx * 1.45;
        if (steer !== 0 && steer !== p.drifting) p.x += steer * dx * 0.55; // counter-steer correction
        events.push({ type: 'driftSparks', tier: p.driftTier });
      }
    } else if (steer !== 0) {
      p.x += steer * dx;
    }
    p.x -= dx * speedPct * seg.curve * CENTRIFUGAL * (p.drifting ? 0.55 : 1);

    if (input.up) p.speed += ACCEL * (p.drafting ? 1.35 : 1) * (p.burnoutT > 0 ? 0.35 : 1) * dt;
    else if (input.down) p.speed += BRAKE * dt;
    else p.speed += DECEL * dt;
  }

  // Slipstream: sit in a rival's wake for ~1.2s and the tow kicks in —
  // wind streaks, a higher ceiling, and a slingshot past them.
  const inWake = p.speed > MAX_SPEED * 0.55 && state.rivals.some((kart) => {
    const dz = kart.z - p.z;
    return dz > SEG_LEN * 2.5 && dz < SEG_LEN * 13 && Math.abs(kart.x - p.x) < 0.38;
  });
  if (inWake) {
    p.draftT += dt;
    if (p.draftT >= 1.2 && !p.drafting) {
      p.drafting = true;
      events.push({ type: 'slipstream' });
    }
  } else {
    p.draftT = Math.max(0, p.draftT - dt * 2);
    if (p.draftT < 0.4) p.drafting = false;
  }
  if (p.burnoutT > 0) p.burnoutT -= dt;

  applyLimits(state, p, dt, events);
  p.z += p.speed * dt;
  collectPickups(state, p, events);
}

export function updateAI(state, dt, events) {
  const player = state.player;
  for (const kart of state.rivals) {
    if (kart.finished) { kart.speed = Math.max(MAX_SPEED * 0.4, kart.speed - DECEL * dt); kart.z += kart.speed * dt; continue; }
    const seg = findSegment(state.circuit.segments, kart.z);
    const ahead = findSegment(state.circuit.segments, kart.z + SEG_LEN * 14);

    // Rubber band by time gap to the player, smoothed, never a teleport.
    const gapSec = (player.z - kart.z) / MAX_SPEED;
    const target = gapSec > 5 ? 1.06 : gapSec > 2 ? 1.03 : gapSec < -5 ? 0.94 : gapSec < -2 ? 0.97 : 1;
    kart.rubber += (target - kart.rubber) * Math.min(1, dt / 2);

    // Think a few times a second: pick a lane, dodge ink, line up an overtake.
    kart.thinkT -= dt;
    if (kart.thinkT <= 0) {
      kart.thinkT = 0.15 + Math.random() * 0.2;
      let lane = clamp(-ahead.curve * 0.09, -0.62, 0.62);
      for (const other of state.all) {
        if (other === kart) continue;
        const dz = other.z - kart.z;
        if (dz > 0 && dz < SEG_LEN * 7 && Math.abs(other.x - kart.x) < 0.45) {
          lane = clamp(other.x + (kart.x <= other.x ? -0.62 : 0.62), -0.75, 0.75);
        }
      }
      for (const slick of state.slicks) {
        const dz = slick.z - kart.z;
        if (dz > 0 && dz < SEG_LEN * 6 && Math.abs(slick.x - kart.x) < 0.4 && Math.random() > kart.racer.temper * 0.4) {
          lane = clamp(slick.x + (kart.x <= slick.x ? -0.7 : 0.7), -0.8, 0.8);
        }
      }
      kart.laneTarget = lane + Math.sin(state.time * 0.7 + kart.wobble) * 0.08;
      if (Math.random() < 0.012 * kart.racer.temper) kart.mistakeT = 0.7; // a human moment
    }

    if (kart.spinT > 0) {
      kart.spinT -= dt;
      kart.speed = Math.max(0, kart.speed + BRAKE * 0.55 * dt);
    } else {
      const curveSlow = 1 - clamp(Math.abs(ahead.curve) * 0.016, 0, 0.16) * (2 - kart.racer.skill);
      const want = topSpeed(kart) * curveSlow * (kart.mistakeT > 0 ? 0.82 : 1);
      kart.mistakeT = Math.max(0, kart.mistakeT - dt);
      kart.speed += clamp(want - kart.speed, BRAKE * dt, ACCEL * 0.92 * dt);
      const steerRate = 1.5 * dt * Math.min(1, kart.speed / MAX_SPEED + 0.2);
      kart.x += clamp(kart.laneTarget - kart.x, -steerRate, steerRate);
      kart.steerVis = clamp((kart.laneTarget - kart.x) * 2, -1, 1);
      kart.drifting = Math.abs(ahead.curve) >= 6 && kart.speed > MAX_SPEED * 0.55 ? Math.sign(ahead.curve) : 0;
    }

    applyLimits(state, kart, dt, events);
    kart.z += kart.speed * dt;
    collectPickups(state, kart, events);

    // Rivals use what they pick up, after a beat.
    if (kart.item) {
      kart.itemT -= dt;
      if (kart.itemT <= 0) useItem(state, kart, events);
    }
  }
}

function applyLimits(state, kart, dt, events) {
  kart.boostT = Math.max(0, kart.boostT - dt);
  const offroad = Math.abs(kart.x) > 1;
  if (offroad && kart.speed > OFFROAD_LIMIT) {
    kart.speed += OFFROAD_DECEL * dt;
    if (kart.isPlayer) events.push({ type: 'offroad' });
  }
  kart.x = clamp(kart.x, -2.3, 2.3);
  kart.speed = clamp(kart.speed, 0, topSpeed(kart) * 1.02);

  // Bump other karts: lose a slice of speed, keep control, get pushed aside.
  for (const other of state.all) {
    if (other === kart) continue;
    const dz = other.z - kart.z;
    if (dz > 0 && dz < SEG_LEN * 1.1 && overlap(kart.x, 0.62, other.x, 0.62, 0.9)) {
      if (kart.speed > other.speed) {
        kart.speed = other.speed + (kart.speed - other.speed) * 0.84;
        kart.x += (kart.x <= other.x ? -1 : 1) * dt * 1.6;
        if (kart.isPlayer || other.isPlayer) events.push({ type: 'bump' });
      }
    }
  }
  // Ink slicks spin you exactly once, unless the bubble eats it.
  for (const slick of state.slicks) {
    if (slick.owner === kart || slick.dead) continue;
    if (Math.abs(slick.z - kart.z) < SEG_LEN * 0.8 && Math.abs(slick.x - kart.x) < 0.42 && kart.spinT <= 0) {
      slick.dead = true;
      hitKart(state, kart, events, slick.owner);
    }
  }
}

export function hitKart(state, kart, events, by = null) {
  if (kart.shield) {
    kart.shield = false;
    events.push({ type: 'shieldPop', kart, by });
    return;
  }
  kart.spinT = 1.15;
  kart.drifting = 0;
  kart.driftCharge = 0;
  events.push({ type: 'spin', kart, by });
}

function collectPickups(state, kart, events) {
  const seg = findSegment(state.circuit.segments, kart.z);
  for (const crate of seg.crates) {
    if (!crate.taken && Math.abs(crate.offset - kart.x) < 0.42 && !kart.item) {
      crate.taken = 6; // respawns after six seconds
      kart.item = rollItem(state, kart);
      kart.itemT = 1.2 + Math.random() * 2.4;
      if (kart.isPlayer) events.push({ type: 'pickup', item: kart.item });
    }
  }
  for (const pad of seg.pads) {
    if (Math.abs(pad.offset - kart.x) < 0.45 && kart.boostT < 0.5) {
      kart.boostT = 1.1;
      kart.boostGain = 0.28;
      if (kart.isPlayer) events.push({ type: 'pad' });
    }
  }
}

// Position-weighted item roll: the leader draws defence and traps, the
// midfield draws speed and mischief, the tail draws a way back into the race.
export function rollItem(state, kart) {
  const place = standings(state).indexOf(kart) + 1;
  const r = Math.random();
  if (place === 1) return r < 0.45 ? 'bubble' : r < 0.85 ? 'ink' : 'chili';
  if (place === 2) return r < 0.4 ? 'ink' : r < 0.7 ? 'chili' : 'bubble';
  if (place <= 5) return r < 0.42 ? 'chili' : r < 0.72 ? 'ink' : 'bubble';
  if (place <= 7) return r < 0.5 ? 'magnet' : r < 0.85 ? 'chili' : 'bubble';
  return r < 0.6 ? 'magnet' : r < 0.9 ? 'chili' : 'bubble';
}

export function useItem(state, kart, events) {
  const item = kart.item;
  if (!item) return;
  kart.item = null;
  if (item === 'chili') { kart.boostT = 2.0; kart.boostGain = 0.34; }
  if (item === 'magnet') { kart.boostT = 3.2; kart.boostGain = 0.30; }
  if (item === 'bubble') kart.shield = true;
  if (item === 'ink') state.slicks.push({ z: kart.z - SEG_LEN * 1.6, x: kart.x, owner: kart, dead: false, age: 0 });
  events.push({ type: 'useItem', kart, item });
}

export function standings(state) {
  return [...state.all].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
}

export function tickPickups(state, dt) {
  for (const seg of state.circuit.segments) {
    for (const crate of seg.crates) if (crate.taken > 0) crate.taken = Math.max(0, crate.taken - dt);
  }
  for (const slick of state.slicks) slick.age += dt;
  state.slicks = state.slicks.filter((s) => !s.dead && s.age < 25);
}
