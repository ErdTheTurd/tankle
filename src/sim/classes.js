/** Original three-tier class tree. Names and silhouettes are Tankle's, not borrowed. */

function gun(p) {
  return {
    a: 0,
    off: 0,
    len: 36,
    wid: 15,
    delay: 0,
    recoil: 1,
    scatter: 0,
    bs: 1,
    bd: 1,
    bp: 1,
    size: 1,
    life: 1,
    trap: false,
    ...p,
  };
}

function fan(count, spread, extra) {
  const barrels = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1) - 0.5;
    barrels.push(gun({ a: t * spread, ...extra }));
  }
  return barrels;
}

/** @type {Record<string, object>} */
export const CLASSES = {};

function add(def) {
  CLASSES[def.id] = {
    drones: 0,
    droneDmg: 1,
    droneHp: 1,
    trapHold: 12,
    reload: 1,
    speed: 1,
    hp: 1,
    body: 1,
    fov: 1,
    size: 1,
    barrels: [],
    next: [],
    ...def,
  };
}

add({
  id: 'pebble',
  name: 'Pebble',
  blurb: 'One barrel and a steady hand.',
  tier: 0,
  next: ['twinbore', 'longshot', 'scatter', 'dronelet', 'hulk'],
  barrels: [gun({})],
});

add({
  id: 'twinbore',
  name: 'Twinbore',
  blurb: 'Two barrels, side by side.',
  tier: 1,
  next: ['quadline', 'rearguard'],
  reload: 1.08,
  barrels: [gun({ off: 0.62, len: 34, wid: 13 }), gun({ off: -0.62, len: 34, wid: 13 })],
});

add({
  id: 'quadline',
  name: 'Quadline',
  blurb: 'Four muzzles in a tight stack.',
  tier: 2,
  next: ['volley'],
  reload: 1.12,
  barrels: [
    gun({ off: 0.4, len: 34, wid: 12 }),
    gun({ off: -0.4, len: 34, wid: 12 }),
    gun({ off: 1.02, len: 30, wid: 11, delay: 0.48 }),
    gun({ off: -1.02, len: 30, wid: 11, delay: 0.48 }),
  ],
});

add({
  id: 'volley',
  name: 'Volley',
  blurb: 'A heavier four-gun salvo.',
  tier: 3,
  reload: 1.05,
  barrels: [
    gun({ off: 0.38, a: -0.05, len: 36, wid: 13, bd: 1.18, size: 1.08 }),
    gun({ off: -0.38, a: 0.05, len: 36, wid: 13, bd: 1.18, size: 1.08 }),
    gun({ off: 0.98, len: 32, wid: 12, delay: 0.46, bd: 1.05 }),
    gun({ off: -0.98, len: 32, wid: 12, delay: 0.46, bd: 1.05 }),
  ],
});

add({
  id: 'rearguard',
  name: 'Rearguard',
  blurb: 'Twin front, one barrel behind.',
  tier: 2,
  next: ['pinwheel'],
  barrels: [
    gun({ off: 0.58, len: 34, wid: 13 }),
    gun({ off: -0.58, len: 34, wid: 13 }),
    gun({ a: Math.PI, len: 32, wid: 13, delay: 0.5, recoil: 1.2 }),
  ],
});

add({
  id: 'pinwheel',
  name: 'Pinwheel',
  blurb: 'A barrel on every side.',
  tier: 3,
  reload: 1.12,
  barrels: [
    gun({ a: 0, len: 32, wid: 12 }),
    gun({ a: Math.PI / 2, len: 30, wid: 12, delay: 0.5 }),
    gun({ a: Math.PI, len: 30, wid: 12, delay: 0.5 }),
    gun({ a: -Math.PI / 2, len: 30, wid: 12, delay: 0.5 }),
  ],
});

add({
  id: 'longshot',
  name: 'Longshot',
  blurb: 'A long barrel and a patient shot.',
  tier: 1,
  next: ['spire', 'staccato'],
  reload: 0.64,
  speed: 0.96,
  fov: 1.22,
  barrels: [gun({ len: 64, wid: 12, bs: 1.62, bd: 1.48, bp: 1.38, life: 1.55, recoil: 1.4 })],
});

add({
  id: 'spire',
  name: 'Spire',
  blurb: 'Further, harder, slower.',
  tier: 2,
  next: ['needle'],
  reload: 0.5,
  speed: 0.94,
  fov: 1.36,
  barrels: [gun({ len: 78, wid: 11, bs: 1.88, bd: 1.72, bp: 1.75, life: 1.7, recoil: 1.65, size: 1.05 })],
});

add({
  id: 'needle',
  name: 'Needle',
  blurb: 'A thin shot that keeps going.',
  tier: 3,
  reload: 0.56,
  speed: 0.94,
  fov: 1.42,
  barrels: [gun({ len: 86, wid: 8, bs: 2.12, bd: 1.4, bp: 2.35, life: 1.8, recoil: 1.7, size: 0.7 })],
});

add({
  id: 'staccato',
  name: 'Staccato',
  blurb: 'Quicker shots, still from range.',
  tier: 2,
  next: ['hawkeye'],
  reload: 1.02,
  fov: 1.16,
  speed: 0.98,
  barrels: [gun({ len: 54, wid: 12, bs: 1.42, bd: 1.18, bp: 1.12, life: 1.32, recoil: 1.1 })],
});

add({
  id: 'hawkeye',
  name: 'Hawkeye',
  blurb: 'A sharp hit and a wide view.',
  tier: 3,
  reload: 0.8,
  fov: 1.3,
  speed: 0.97,
  barrels: [gun({ len: 60, wid: 13, bs: 1.5, bd: 1.78, bp: 1.48, life: 1.45, recoil: 1.45, size: 1.08 })],
});

add({
  id: 'scatter',
  name: 'Scatter',
  blurb: 'Three shots in a fan.',
  tier: 1,
  next: ['widefan', 'rasp'],
  reload: 0.96,
  barrels: fan(3, 0.86, { len: 32, wid: 13, bd: 0.78, bp: 0.88 }),
});

add({
  id: 'widefan',
  name: 'Widefan',
  blurb: 'Five barrels, a broad arc.',
  tier: 2,
  next: ['gale'],
  reload: 0.9,
  barrels: fan(5, 1.45, { len: 30, wid: 11, bd: 0.6, bp: 0.74, size: 0.9 }),
});

add({
  id: 'gale',
  name: 'Gale',
  blurb: 'A wide wash of small shots.',
  tier: 3,
  reload: 0.86,
  barrels: fan(7, 2.05, { len: 28, wid: 10, bd: 0.46, bp: 0.62, size: 0.78 }),
});

add({
  id: 'rasp',
  name: 'Rasp',
  blurb: 'A fast, noisy stream.',
  tier: 2,
  next: ['buzz'],
  reload: 2.6,
  barrels: [gun({ len: 40, wid: 14, bd: 0.52, bp: 0.68, size: 0.84, scatter: 0.14, life: 0.82 })],
});

add({
  id: 'buzz',
  name: 'Buzz',
  blurb: 'Holds the trigger and fills the air.',
  tier: 3,
  reload: 3.4,
  barrels: [gun({ len: 42, wid: 13, bd: 0.4, bp: 0.58, size: 0.76, scatter: 0.18, life: 0.72 })],
});

add({
  id: 'dronelet',
  name: 'Dronelet',
  blurb: 'A few drones that hunt for you.',
  tier: 1,
  next: ['colony', 'snare'],
  drones: 3,
  hp: 1.05,
  reload: 1,
});

add({
  id: 'colony',
  name: 'Colony',
  blurb: 'A cloud of drones.',
  tier: 2,
  next: ['brood'],
  drones: 6,
  droneDmg: 0.92,
  reload: 1.15,
  hp: 1.06,
});

add({
  id: 'brood',
  name: 'Brood',
  blurb: 'More drones, and tougher ones.',
  tier: 3,
  drones: 8,
  droneDmg: 1.05,
  droneHp: 1.28,
  reload: 1.22,
  hp: 1.1,
});

add({
  id: 'snare',
  name: 'Snare',
  blurb: 'Lays traps that wait.',
  tier: 2,
  next: ['bramble'],
  reload: 0.72,
  body: 1.12,
  trapHold: 12,
  barrels: [gun({ len: 28, wid: 18, bs: 0.52, bd: 1.35, bp: 1.7, size: 1.12, life: 0.4, trap: true, recoil: 0.35 })],
});

add({
  id: 'bramble',
  name: 'Bramble',
  blurb: 'A thicker hedge of traps.',
  tier: 3,
  reload: 0.88,
  body: 1.3,
  hp: 1.12,
  trapHold: 15,
  barrels: [
    gun({ a: -0.28, len: 26, wid: 16, trap: true, bs: 0.5, bd: 1.2, bp: 1.55, life: 0.42, recoil: 0.3, size: 1.05 }),
    gun({ a: 0.28, len: 26, wid: 16, trap: true, bs: 0.5, bd: 1.2, bp: 1.55, life: 0.42, recoil: 0.3, delay: 0.5, size: 1.05 }),
  ],
});

add({
  id: 'hulk',
  name: 'Hulk',
  blurb: 'No gun. A lot of hull.',
  tier: 1,
  next: ['jugger', 'skid'],
  hp: 1.5,
  body: 2.7,
  speed: 0.88,
  size: 1.2,
  fov: 0.96,
});

add({
  id: 'jugger',
  name: 'Jugger',
  blurb: 'Slower, and much harder to move.',
  tier: 2,
  next: ['monolith'],
  hp: 1.85,
  body: 3.4,
  speed: 0.8,
  size: 1.32,
  fov: 0.94,
});

add({
  id: 'monolith',
  name: 'Monolith',
  blurb: 'A walking wall.',
  tier: 3,
  hp: 2.25,
  body: 4.1,
  speed: 0.74,
  size: 1.46,
  fov: 0.92,
});

add({
  id: 'skid',
  name: 'Skid',
  blurb: 'A rammer that can actually catch you.',
  tier: 2,
  next: ['ramjet'],
  hp: 1.32,
  body: 2.15,
  speed: 1.14,
  size: 1.1,
});

add({
  id: 'ramjet',
  name: 'Ramjet',
  blurb: 'A rear blast shoves the hull forward.',
  tier: 3,
  reload: 1.45,
  hp: 1.28,
  body: 2.25,
  speed: 1.2,
  size: 1.08,
  barrels: [gun({ a: Math.PI, len: 26, wid: 14, bs: 0.75, bd: 0.42, bp: 0.5, recoil: 2.6, life: 0.55, size: 0.85 })],
});

export const CLASS_IDS = Object.keys(CLASSES);

export function classIndex(id) {
  const i = CLASS_IDS.indexOf(id);
  return i < 0 ? 0 : i;
}

export function classByIndex(i) {
  return CLASS_IDS[i] || 'pebble';
}

/** Tier the tank is allowed to own at this level (0 until 15). */
export function tierForLevel(level) {
  if (level >= 45) return 3;
  if (level >= 30) return 2;
  if (level >= 15) return 1;
  return 0;
}

export function pendingChoices(tank) {
  const cls = CLASSES[tank.cls];
  if (!cls) return [];
  if (cls.tier >= tierForLevel(tank.level)) return [];
  return cls.next;
}
