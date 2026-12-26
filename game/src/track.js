// The Lantern Bay circuit: a closed loop of segments with curves, hills, roadside
// scenery, item crates and boost pads. Built once, deterministically, from a plan.

import { SEG_LEN, RUMBLE, PALETTE } from './config.js';

const CURVE = { none: 0, easy: 2, medium: 4, hard: 6, hairpin: 8 };
const HILL = { none: 0, low: 20, medium: 40, high: 60 };

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [], karts: [], crates: [], pads: [],
    fog: 0, clip: 0, looped: false,
    color: Math.floor(n / RUMBLE) % 2 === 0 ? 'A' : 'B',
  });
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, curve * (n / enter), startY + (endY - startY) * easeInOut(n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, startY + (endY - startY) * easeInOut((enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, curve * (1 - n / leave), startY + (endY - startY) * easeInOut((enter + hold + n) / total));
  }
}

const easeInOut = (t) => t * t * (3 - 2 * t);

function addSprite(segments, index, kind, offset, scale = 1) {
  const seg = segments[((index % segments.length) + segments.length) % segments.length];
  seg.sprites.push({ kind, offset, scale });
}

// Deterministic pseudo-random so every load (and every screenshot) sees the same bay.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildCircuit() {
  const segments = [];
  // Start straight past the grandstand, then the bay opens up.
  addRoad(segments, 25, 25, 25, CURVE.none, HILL.none);
  addRoad(segments, 30, 30, 30, CURVE.easy, HILL.low);          // lantern sweep right
  addRoad(segments, 30, 30, 30, -CURVE.medium, HILL.medium);    // climb over the cove
  addRoad(segments, 25, 25, 25, CURVE.none, -HILL.low);         // downhill, item crates
  addRoad(segments, 35, 35, 35, CURVE.hard, HILL.none);         // lighthouse bend
  addRoad(segments, 20, 20, 20, -CURVE.easy, HILL.low);
  addRoad(segments, 40, 40, 40, -CURVE.hairpin, -HILL.medium);  // the hairpin above the harbour
  addRoad(segments, 25, 25, 25, CURVE.medium, HILL.high);       // ridge climb
  addRoad(segments, 30, 30, 30, -CURVE.medium, -HILL.high);     // plunge to the beach
  addRoad(segments, 25, 25, 25, CURVE.easy, HILL.none);         // beach straight, boost pads
  addRoad(segments, 35, 35, 35, CURVE.hard, HILL.low);          // final sweep home
  addRoad(segments, 20, 20, 20, -CURVE.easy, -HILL.low);

  // Flatten the loop back to the start height so the circuit closes seamlessly.
  const total = segments.length;
  const drift = lastY(segments) / total;
  let acc = 0;
  for (const seg of segments) {
    seg.p1.world.y -= acc;
    acc += drift;
    seg.p2.world.y -= acc;
  }
  segments[total - 1].p2.world.y = 0;

  decorate(segments);
  placePickups(segments);
  return { segments, trackLength: total * SEG_LEN, segmentCount: total };
}

function decorate(segments) {
  const rand = rng(20261223);
  const total = segments.length;
  for (let i = 0; i < total; i += 2) {
    const r = rand();
    if (r < 0.42) addSprite(segments, i, 'palm', -(1.35 + rand() * 1.5), 0.9 + rand() * 0.7);
    if (r > 0.55) addSprite(segments, i + 1, 'palm', 1.4 + rand() * 1.6, 0.9 + rand() * 0.7);
    if (i % 14 === 0) addSprite(segments, i, 'lantern', -1.25, 1);
    if (i % 14 === 7) addSprite(segments, i, 'lantern', 1.25, 1);
    if (rand() < 0.10) addSprite(segments, i, 'rock', (rand() < 0.5 ? -1 : 1) * (2.4 + rand() * 2), 0.7 + rand());
    if (rand() < 0.07) addSprite(segments, i, 'sign', rand() < 0.5 ? -1.35 : 1.35, 1);
  }
  // Grandstand and start gantry on the home straight, lighthouse on its bend.
  for (let i = 2; i < 26; i += 4) addSprite(segments, i, 'grandstand', 2.05, 1.15);
  for (let i = 2; i < 26; i += 4) addSprite(segments, i + 2, 'grandstand', -2.05, 1.15);
  addSprite(segments, 252, 'lighthouse', -3.4, 2.2);
  addSprite(segments, 470, 'lighthouse', 3.6, 1.6);
  for (let i = 0; i < total; i += 46) addSprite(segments, i + 20, 'banner', 0, 1);
}

// Item crates float in rows across the road; boost pads sit on the fast line.
function placePickups(segments) {
  const total = segments.length;
  const crateRows = [0.10, 0.24, 0.38, 0.52, 0.66, 0.80, 0.92];
  for (const f of crateRows) {
    const seg = segments[Math.floor(f * total) % total];
    for (const x of [-0.55, 0, 0.55]) seg.crates.push({ offset: x, taken: 0 });
  }
  const padSpots = [0.16, 0.31, 0.47, 0.60, 0.74, 0.86, 0.97];
  for (const f of padSpots) {
    const seg = segments[Math.floor(f * total) % total];
    seg.pads.push({ offset: f % 0.2 < 0.1 ? -0.4 : 0.4 });
    seg.pads.push({ offset: f % 0.2 < 0.1 ? 0.45 : -0.45 });
  }
}

export function findSegment(segments, z) {
  const n = segments.length;
  return segments[((Math.floor(z / SEG_LEN) % n) + n) % n];
}

export const SEGMENT_COLORS = {
  A: { road: PALETTE.roadA, grass: PALETTE.grassA, rumble: PALETTE.rumbleA, lane: PALETTE.lane },
  B: { road: PALETTE.roadB, grass: PALETTE.grassB, rumble: PALETTE.rumbleB, lane: null },
};
