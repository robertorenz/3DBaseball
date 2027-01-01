// Shared constants: field geometry, teams, difficulty levels, pitch types.
// Units are feet and seconds. Home plate is the origin, +x is toward first
// base, and center field is toward -z.

export const MPH = 1.46667;          // ft/s per mph
export const GRAVITY = 32.174;
export const PLATE_Z = -0.7;         // plane where pitches are judged
export const MOUND_Z = -60.5;
export const WALL_H = 10;

const D = 90 / Math.SQRT2;
// Index 0 and 4 are both home so a runner's progress can go 0..4.
export const BASES = [
  { x: 0, z: 0 }, { x: D, z: -D }, { x: 0, z: -2 * D }, { x: -D, z: -D }, { x: 0, z: 0 },
];

export const ZONE = { left: -0.83, right: 0.83, bottom: 1.6, top: 3.5 };
export const inZone = (x, y) =>
  Math.abs(x) <= 0.83 + 0.1 && y >= ZONE.bottom - 0.1 && y <= ZONE.top + 0.1;

// Distance from home to the wall, by angle away from dead center (degrees).
const FOUL_WALL = [[45, 330], [47, 296], [50, 238], [54, 182], [60, 136], [70, 98], [85, 74], [110, 62], [140, 58], [180, 57]];
export function wallDist(deg) {
  const a = Math.abs(deg);
  if (a <= 45) return 330 + 70 * Math.cos((2 * a * Math.PI) / 180);
  for (let i = 1; i < FOUL_WALL.length; i++) {
    const [a1, r1] = FOUL_WALL[i], [a0, r0] = FOUL_WALL[i - 1];
    if (a <= a1) {
      const k = (a - a0) / (a1 - a0);
      return 1 / (1 / r0 + (1 / r1 - 1 / r0) * k); // interpolate 1/r: straight-ish walls
    }
  }
  return 57;
}
export const angleOf = (x, z) => (Math.atan2(x, -z) * 180) / Math.PI;
export const wallHeight = (deg) => (Math.abs(deg) <= 45 ? WALL_H : Math.abs(deg) > 120 ? 28 : 4.5);
export const isFair = (x, z) => z <= 0 && Math.abs(x) <= -z + 0.25;

export const POSITIONS = {
  P: { x: 0, z: -56 }, C: { x: 0, z: 4.6 },
  '1B': { x: 57, z: -88 }, '2B': { x: 36, z: -141 }, SS: { x: -36, z: -141 }, '3B': { x: -59, z: -92 },
  LF: { x: -126, z: -262 }, CF: { x: 0, z: -314 }, RF: { x: 126, z: -262 },
};
export const POS_NAMES = {
  P: 'pitcher', C: 'catcher', '1B': 'first base', '2B': 'second base', SS: 'shortstop', '3B': 'third base',
  LF: 'left field', CF: 'center field', RF: 'right field', DH: 'designated hitter',
};

// mph is relative to the pitcher's fastball; dx is arm-side break and dy is
// lift compared with a spinless ball, both in feet at the plate.
export const PITCHES = {
  fastball: { name: 'Fastball', dv: 0, dx: 0.45, dy: 1.35, control: 1 },
  sinker: { name: 'Sinker', dv: -2, dx: 1.25, dy: 0.45, control: 1.05 },
  slider: { name: 'Slider', dv: -8, dx: -0.75, dy: 0.2, control: 1.15 },
  curve: { name: 'Curveball', dv: -15, dx: -0.8, dy: -1.0, control: 1.3 },
  change: { name: 'Changeup', dv: -10, dx: 1.05, dy: 0.5, control: 1.1 },
};
export const PITCH_KEYS = Object.keys(PITCHES);

// flow: how fast a pitch travels in real time (1 = real speed).
// window: seconds early or late that still makes contact.
// arc: draws the path of a fly ball once it is hit.
// The cpu* numbers scale the computer's hitting and pitching errors.
export const LEVELS = {
  rookie: { name: 'Rookie', note: 'Slow pitches, with the path of every fly ball', flow: 0.5, window: 0.15, cursor: 1.35, marker: 0.15, arc: true, cpuBat: 1.24, cpuPitch: 1.2, cpuField: 0.94 },
  pro: { name: 'Pro', note: 'Faster pitches, late marker', flow: 0.64, window: 0.115, cursor: 1.12, marker: 0.5, cpuBat: 1.13, cpuPitch: 1.12, cpuField: 1 },
  allstar: { name: 'All-Star', note: 'Near real speed, no marker', flow: 0.8, window: 0.088, cursor: 1, marker: 9, cpuBat: 1.04, cpuPitch: 1.04, cpuField: 1.03 },
};

export const TEAMS = [
  { id: 'gulls', city: 'Harbor City', name: 'Gulls', abbr: 'HAR', main: '#17395c', trim: '#7fbcd9', seed: 11, kit: { pin: 1, bill: 'main', sleeve: '#7fbcd9' } },
  { id: 'forgers', city: 'Iron Valley', name: 'Forgers', abbr: 'IRV', main: '#a8242c', trim: '#2c3136', seed: 23, kit: { raglan: 1, bill: 'trim', block: 1 } },
  { id: 'rangers', city: 'Redwood', name: 'Rangers', abbr: 'RED', main: '#1d5a41', trim: '#e2b33c', seed: 37, kit: { piping: 1, stripe: 1, bill: 'trim' } },
  { id: 'runners', city: 'Mesa', name: 'Roadrunners', abbr: 'MES', main: '#cf5a1b', trim: '#1b5f68', seed: 41, kit: { stripe: 1, bill: 'trim' } },
  { id: 'captains', city: 'Lakeshore', name: 'Captains', abbr: 'LAK', main: '#1c55a8', trim: '#d8343a', seed: 59, kit: { piping: 1, bill: 'trim', rim: '#f4f1e6' } },
  { id: 'bison', city: 'Prairie', name: 'Bison', abbr: 'PRA', main: '#57381f', trim: '#e9c98b', seed: 67, kit: { pin: 1, raglan: 1, bill: 'main', sleeve: '#e9c98b' } },
];

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (rng) =>
  Math.sqrt(-2 * Math.log(1 - rng() * 0.999999)) * Math.cos(2 * Math.PI * rng());
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;

const FIRST = 'ABCDEFGHIJKLMNORSTVW';
const LAST = ['Alvarez', 'Whitaker', 'Okafor', 'Tanaka', 'Brennan', 'Castillo', 'Dubois', 'Ferreira', 'Grady', 'Holloway', 'Ibarra', 'Jennings', 'Kowalski', 'Lindqvist', 'Marsh', 'Navarro', 'Oduya', 'Pruitt', 'Quintero', 'Rosario', 'Sandoval', 'Thibault', 'Underhill', 'Vasquez', 'Weller', 'Yoon', 'Zamora', 'Ashby', 'Beltran', 'Crowder', 'Delgado', 'Eastman', 'Fontaine', 'Guerrero', 'Hatcher', 'Ishikawa', 'Joyner', 'Keane', 'Lockhart', 'Moreau', 'Nettles', 'Ortega', 'Pike', 'Radcliffe', 'Salcedo', 'Tovar', 'Urbina', 'Vance', 'Winslow', 'Yates', 'Barros', 'Cobb', 'Dorsey', 'Escobar', 'Finch', 'Gaines', 'Hobbs', 'Irvin', 'Jarvis', 'Kemp', 'Lugo', 'Mercer', 'Nakamura', 'Osborne', 'Polk', 'Reyes', 'Stroud', 'Tavares', 'Vidal', 'Wynn', 'Acosta', 'Boone', 'Cruz', 'Drummond', 'Ellis', 'Fuentes', 'Garrett', 'Hidalgo'];
const SKIN = ['#e2b090', '#cc9468', '#b0774c', '#8c5a3a', '#6b442e', '#d8a27c'];


// Typical height in inches by position, before the player's own ratings.
const TALL = { P: 75, C: 72, '1B': 75.5, '2B': 69.5, SS: 71.5, '3B': 73.5, LF: 73.5, CF: 71.5, RF: 74, DH: 75 };
const DARK = ['#17110d', '#1d1510', '#2a1b12'], FAIR = ['#2a1b12', '#4a2f1b', '#6d4526', '#94683a', '#6e3a1e', '#1d1510'];
const pickOf = (rng, list) => list[Math.floor(rng() * list.length)];
const FACES = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [8, 9, 10, 11], [12, 13, 14, 15], [12, 13, 14, 15], [0, 2, 3, 4, 8]]; // which faces go with which skin, in the order of SKIN
const mixOf = (rng, l) => { const a = Math.floor(rng() * l.length), b = (a + 1 + Math.floor(rng() * (l.length - 1))) % l.length, k = 0.55 + rng() * 0.35; return [[l[a], k], [l[b], 1 - k]]; };
// Size and looks. Ratings decide the build: power adds height and weight, speed
// takes weight off. Uses its own random numbers so rosters stay the same.
export function physique(p, rng) {
  const power = p.power ?? 0.5, big = (power - 0.5) * 2, slow = (0.5 - p.speed) * 2, arm = p.pos === 'P';
  const ht = Math.round(clamp(TALL[p.pos] + big * 1.4 + (arm ? 0 : slow * 0.8) + gauss(rng) * (arm ? 2.1 : 1.5), 66, 80));
  const mass = clamp(25.4 + (arm ? 0 : big * 2.8 + slow * 3) + (p.pos === 'C' ? 1.6 : 0) + gauss(rng) * (arm ? 3 : 1.9), 21.8, 36);
  const soft = clamp((mass - 25.4) / 9 + (arm ? 0.08 : slow * 0.2) + gauss(rng) * 0.2, 0, 1);
  const dark = SKIN.slice(2, 5).includes(p.skin), r = rng(), h = rng();
  return {
    ht, wt: Math.round((mass * ht * ht) / 703 / 5) * 5, soft,
    look: {
      hair: r < 0.62 ? 'short' : r < 0.8 ? 'full' : r < 0.93 ? (dark ? 'locs' : 'long') : 'bald', hairColor: pickOf(rng, dark ? DARK : FAIR),
      beard: h < 0.24 ? 'full' : h < 0.4 ? 'goatee' : h < 0.5 ? 'mustache' : null, stubble: rng() * (h < 0.5 ? 0.6 : 0.9),
      socks: rng() < 0.42, sleeves: rng() < 0.36, band: rng() < 0.3, black: rng() < 0.28, gloves: pickOf(rng, ['main', 'main', '#ece8dc', '#1b1d20', null]), bat: pickOf(rng, ['ash', 'maple', 'black', 'half']), shoe: pickOf(rng, ['main', 'main', '#1b1d20', '#ece9df']), mitt: pickOf(rng, ['#8a4b22', '#a5642e', '#5b3118', '#2a2320', '#b98146']),
      iris: pickOf(rng, dark ? ['#4a2a16', '#3a2012', '#5c3a1c'] : ['#4a2a16', '#6b4a26', '#4f6b3c', '#3f6f95', '#5d7f8f']), lid: 0.74 + rng() * 0.18, guard: rng() < 0.45,
      faces: mixOf(rng, FACES[SKIN.indexOf(p.skin)] || FACES[0]), // two of the sculpted faces, blended
    },
  };
}
export const feet = (p) => `${Math.floor(p.ht / 12)}'${p.ht % 12}"`;

// Builds a fixed roster from the team's seed: nine hitters and four pitchers.
export function makeRoster(team) {
  const rng = makeRng(team.seed * 7919);
  const pool = LAST.slice(), nums = new Set();
  const person = () => {
    const last = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    let num; do num = 1 + Math.floor(rng() * 58); while (nums.has(num));
    nums.add(num);
    return { name: `${FIRST[Math.floor(rng() * FIRST.length)]}. ${last}`, last, num, skin: SKIN[Math.floor(rng() * SKIN.length)] };
  };
  const r = (lo, hi) => lo + (hi - lo) * rng();
  // Order: [position, contact, power, speed] tendencies for a sensible lineup.
  const order = [['CF', .72, .35, .9], ['2B', .75, .35, .7], ['RF', .68, .75, .6], ['1B', .6, .92, .3], ['3B', .6, .72, .45], ['DH', .55, .8, .3], ['LF', .58, .55, .6], ['SS', .55, .3, .8], ['C', .48, .45, .2]];
  const lineup = order.map(([pos, c, p, s]) => ({
    ...person(), pos, bats: rng() < 0.36 ? 'L' : 'R', throws: 'R',
    contact: clamp(c + r(-.14, .14), .2, .98), power: clamp(p + r(-.15, .15), .1, 1),
    speed: clamp(s + r(-.12, .12), .05, 1), glove: r(.4, .95), arm: r(.4, .95),
    st: { ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, k: 0, r: 0, sb: 0, cs: 0 },
  }));
  const pitchers = ['Starter', 'Reliever', 'Reliever', 'Closer'].map((role, i) => ({
    ...person(), pos: 'P', role, throws: rng() < 0.3 ? 'L' : 'R', bats: 'R',
    velo: 92 + r(0, 5) + (i === 3 ? 2 : 0), control: r(.45, .85), stuff: r(.4, .9),
    stamina: i === 0 ? 85 + r(0, 20) : 28 + r(0, 14), speed: .3, glove: .6, arm: .7,
    pitches: 0, used: i === 0, st: { k: 0, bb: 0, h: 0, er: 0, outs: 0 },
  }));
  for (const p of [...lineup, ...pitchers]) Object.assign(p, physique(p, makeRng(team.seed * 104729 + p.num * 613)));
  return { lineup, pitchers };
}
