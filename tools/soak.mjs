/**
 * Headless soak: a farmer should reach the first class choice, bots should
 * level, and nothing in the arena should go NaN.
 */
import { createWorld, spawnHuman, spawnOpening, step, upgradeStat, upgradeClass, playerBySid } from '../src/sim/world.js';
import { pendingChoices } from '../src/sim/classes.js';
import { STEP } from '../src/config.js';

const world = createWorld('ffa');
spawnHuman(world, 'local', 'Soak', -1);
spawnOpening(world);
const inputs = new Map();
const input = { ax: 0, ay: 0, aimX: 0, aimY: 0, shoot: true, autoFire: true, autoSpin: false };
inputs.set('local', input);

const BUILD = [6, 5, 4, 3, 1, 7, 0, 2];
let spentCursor = 0;
let classPicked = false;
let nan = 0;
const logAt = new Set([15, 30, 45, 90, 180, 240, 300]);

for (let sec = 0; sec <= 320; sec++) {
  for (let i = 0; i < 60; i++) {
    const me = playerBySid(world, 'local');
    if (!me) break;
    let best = null;
    let bestD = 1e18;
    for (let s = 0; s < world.shapes.length; s++) {
      const sh = world.shapes[s];
      if (!sh.alive) continue;
      if (me.level < 13 && sh.form !== 'square' && sh.form !== 'triangle') continue;
      if (sh.form === 'alpha' || sh.form === 'crag') continue;
      const d = (sh.x - me.x) ** 2 + (sh.y - me.y) ** 2;
      if (d < bestD && d < 2800 * 2800) {
        bestD = d;
        best = sh;
      }
    }
    if (!me.alive) {
      break;
    }
    if (best) {
      const dx = best.x - me.x;
      const dy = best.y - me.y;
      const dist = Math.hypot(dx, dy) || 1;
      const gap = me.r + best.r + 110;
      let ax = dx - (dx / dist) * gap;
      let ay = dy - (dy / dist) * gap;
      if (me.hp < me.maxHp * 0.5) {
        ax = -dx;
        ay = -dy;
      }
      input.ax = ax;
      input.ay = ay;
      input.aimX = best.x;
      input.aimY = best.y;
      input.shoot = dist < 720 && me.hp > me.maxHp * 0.3;
    } else {
      input.ax = 0;
      input.ay = 0;
      input.shoot = false;
    }
    while (me.points > 0 && spentCursor < 80) {
      const stat = BUILD[spentCursor % BUILD.length];
      if (!upgradeStat(world, 'local', stat)) spentCursor++;
      else if (me.stats[stat] >= 7) spentCursor++;
      else break;
    }
    if (!classPicked && me.level >= 15) {
      const opts = pendingChoices(me);
      if (opts.length) {
        classPicked = upgradeClass(world, 'local', opts[0]);
      }
    }
    step(world, STEP, inputs);
    if (!Number.isFinite(me.x) || !Number.isFinite(me.y) || !Number.isFinite(me.hp)) nan++;
  }
  if (logAt.has(sec)) {
    const me = playerBySid(world, 'local');
    const bots = world.tanks.filter((t) => t.bot);
    const botLv = bots.reduce((m, t) => Math.max(m, t.level), 0);
    const avg = bots.reduce((m, t) => m + t.level, 0) / Math.max(1, bots.length);
    console.log(
      `t=${sec}s lv=${me?.level} xp=${me?.xp | 0} score=${me?.score | 0} hp=${me?.hp | 0}/${me?.maxHp | 0} ` +
        `cls=${me?.cls} bots=${bots.length} botMax=${botLv} botAvg=${avg.toFixed(1)} ` +
        `shapes=${world.shapes.length} bullets=${world.bullets.length} nan=${nan}`,
    );
  }
}

const me = playerBySid(world, 'local');
const bots = world.tanks.filter((t) => t.bot);
const errors = [];
if (!me || me.level < 15) errors.push(`player only reached level ${me?.level}`);
if (!classPicked) errors.push('never took a class');
if (nan) errors.push(`${nan} non-finite frames`);
if (bots.length < 8) errors.push(`only ${bots.length} bots`);
if (!bots.some((b) => b.level >= 8)) errors.push('no bot leveled into the mid band');
if (world.shapes.length < 1400) errors.push(`shape count low: ${world.shapes.length}`);
const hi = bots.filter((b) => b.level >= 12).length;
const lo = bots.filter((b) => b.level <= 6).length;
console.log(`spread low<=6:${lo} high>=12:${hi}`);
if (hi && lo) console.log('level spread ok');
else errors.push('bot levels collapsed to one band');
if (errors.length) {
  console.error('SOAK FAIL\n' + errors.join('\n'));
  process.exit(1);
}
console.log('SOAK OK', me.cls, 'level', me.level);
