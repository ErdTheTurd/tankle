import { CLASSES } from './classes.js';
import { MAX_LEVEL, STAT_CAP } from '../config.js';

export function xpNeeded(level) {
  if (level >= MAX_LEVEL) return Infinity;
  // Levels 3 through 8 stay gentle. The later climb still takes a few minutes.
  if (level <= 2) return 200 + level * 70;
  if (level <= 5) return Math.round(260 + level * 42);
  if (level <= 8) return Math.round((260 + level * 42) * 1.7);
  return Math.round((700 + level * 140) * 1.72);
}

export function maxHealth(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return (64 + tank.stats[1] * 26) * c.hp;
}

export function moveSpeed(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return 248 * c.speed * (1 + tank.stats[7] * 0.085);
}

export function reloadInterval(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return 0.45 / (c.reload * (1 + tank.stats[6] * 0.16));
}

export function bodyDps(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return (16 + tank.stats[2] * 11) * c.body;
}

export function bulletSpeed(tank, barrel) {
  return 640 * barrel.bs * (1 + tank.stats[3] * 0.12);
}

export function bulletDamage(tank, barrel) {
  return 7 * barrel.bd * (1 + tank.stats[5] * 0.28);
}

export function bulletHp(tank, barrel) {
  return 14 * barrel.bp * (1 + tank.stats[4] * 0.52);
}

export function hardness(tank) {
  return 8 + tank.stats[2] * 3;
}

/** Health per second after the post-hit delay. */
export function regenRate(tank) {
  const s = tank.stats[0];
  const max = tank.maxHp || maxHealth(tank);
  if (s <= 0) return max * 0.02;
  return max * (0.028 + s * 0.024) + s * 0.8;
}

export function viewHeight(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return 940 * c.fov;
}

export function droneDamage(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return 8 * c.droneDmg * (1 + tank.stats[5] * 0.35);
}

export function droneHp(tank) {
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  return 18 * c.droneHp * (1 + tank.stats[4] * 0.32);
}

export function retune(tank) {
  const prevMax = tank.maxHp > 0 ? tank.maxHp : maxHealth(tank);
  const prevHp = tank.hp > 0 ? tank.hp : prevMax;
  const c = CLASSES[tank.cls] || CLASSES.pebble;
  tank.maxHp = maxHealth(tank);
  const ratio = prevMax > 0 ? prevHp / prevMax : 1;
  tank.hp = Math.min(tank.maxHp, Math.max(1, ratio * tank.maxHp));
  tank.r = 27 * c.size;
}

export function assignClass(tank, id) {
  if (!CLASSES[id] || tank.cls === id) return false;
  tank.cls = id;
  tank.barrelFired = 0;
  tank.shooting = false;
  tank.shot = 0;
  tank.droneCd = 0.15;
  retune(tank);
  return true;
}

export function tryStat(tank, index) {
  if (index < 0 || index > 7) return false;
  if (tank.points <= 0 || tank.stats[index] >= STAT_CAP) return false;
  tank.stats[index] += 1;
  tank.points -= 1;
  retune(tank);
  return true;
}
