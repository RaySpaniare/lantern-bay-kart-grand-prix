// Lantern Bay Kart Grand Prix — shared constants, the eight racers and the item table.
// Everything visual is drawn in code; there are no image, font or sound files to load.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const SEG_LEN = 200;          // world units per track segment
export const RUMBLE = 3;             // segments per red/white rumble stripe
export const ROAD_W = 2100;          // half-width of the asphalt in world units
export const LANES = 3;
export const DRAW_DIST = 170;        // segments rendered ahead of the camera
export const CAM_H = 1150;           // camera height above the road
export const CAM_DEPTH = 0.84;       // 1 / tan(fov/2), tuned for a wide chase view
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const CENTRIFUGAL = 0.31;     // how hard curves push a kart outward
export const TOTAL_LAPS = 3;

export const MAX_SPEED = SEG_LEN * 36;       // world units per second at full throttle
export const BOOST_SPEED = SEG_LEN * 47;     // chili turbo / boost pad ceiling
export const ACCEL = MAX_SPEED / 3.6;
export const BRAKE = -MAX_SPEED / 1.1;
export const DECEL = -MAX_SPEED / 6;
export const OFFROAD_DECEL = -MAX_SPEED / 1.4;
export const OFFROAD_LIMIT = MAX_SPEED / 3.2;

// The grid: you plus seven rivals, each with its own kart colours and driving temper.
export const RACERS = [
  { name: 'YOU',    body: '#e63b2e', trim: '#ffd23f', suit: '#2743a6', skill: 1.00, temper: 0.0 },
  { name: 'MIRA',   body: '#7b2ff7', trim: '#ff8fd6', suit: '#2b1055', skill: 0.985, temper: 0.7 },
  { name: 'KENJI',  body: '#0e9bb5', trim: '#e8fbff', suit: '#083b4c', skill: 0.975, temper: 0.4 },
  { name: 'POPPY',  body: '#ff8a00', trim: '#fff3d6', suit: '#7a2d00', skill: 0.965, temper: 0.9 },
  { name: 'OTTO',   body: '#2fbf71', trim: '#eaffea', suit: '#14532d', skill: 0.955, temper: 0.3 },
  { name: 'LUNA',   body: '#f2f2f2', trim: '#3b3b98', suit: '#23235f', skill: 0.945, temper: 0.5 },
  { name: 'BRUNO',  body: '#8a4b1f', trim: '#ffd9a0', suit: '#3d1e08', skill: 0.935, temper: 0.8 },
  { name: 'SABLE',  body: '#23232b', trim: '#ff3860', suit: '#101014', skill: 0.925, temper: 0.6 },
];

// Items you pick up from the floating lantern crates. All names and art are original.
export const ITEMS = {
  chili:  { label: 'CHILI TURBO', icon: '🌶', blurb: 'A burst of pepper fire: top speed way up for two seconds.' },
  bubble: { label: 'BUBBLE GUARD', icon: '🫧', blurb: 'A soap bubble that eats one spin-out, then pops.' },
  ink:    { label: 'INK SLICK', icon: '🖋', blurb: 'Drop an ink puddle behind you; rivals who touch it spin once.' },
  magnet: { label: 'COMEBACK MAGNET', icon: '🧲', blurb: 'Trailing racers get a long pull toward the pack.' },
};

// Sunset palette for the bay: sky bands, sea, sand, grass and asphalt alternates.
export const PALETTE = {
  skyTop: '#2b1055', skyMid: '#7b2d8b', skyLow: '#e85d75', horizon: '#ffb35c',
  sun: '#ffe9a3', sea: '#1d6f8e', seaLight: '#39b5c9', sand: '#f2c879',
  grassA: '#3f9e4d', grassB: '#358a41', roadA: '#4a4a55', roadB: '#43434e',
  rumbleA: '#e63b2e', rumbleB: '#f7f3e8', lane: '#f7f3e8',
  mountainFar: '#5b3a7a', mountainNear: '#3d2560', lantern: '#ffd23f',
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const overlap = (x1, w1, x2, w2, pct = 1) => {
  const half = (pct / 2) * (w1 + w2);
  return x1 - x2 < half && x2 - x1 < half;
};
