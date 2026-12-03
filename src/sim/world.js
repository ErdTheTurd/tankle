import {
  BOT_FILL,
  BOT_NAMES,
  BOT_PROTECT,
  COLORS,
  HUMAN_PROTECT,
  NEST_R,
  SHAPES,
  TEAM_BLUE,
  TEAM_RED,
  WORLD_H,
  WORLD_W,
} from '../config.js';
import { classIndex, CLASSES, pendingChoices as choicesOf } from './classes.js';
import { autoProgress, rollPersona, steer } from './ai.js';
import {
  assignClass,
  bodyDps,
  bulletDamage,
  bulletHp,
  bulletSpeed,
  droneDamage,
  droneHp,
  hardness,
  moveSpeed,
  regenRate,
  reloadInterval,
  retune,
  tryStat,
  xpNeeded,
} from './stats.js';

const QUOTA = [
  { key: 'square', kind: 'square', n: 1280, nest: false },
  { key: 'triangle', kind: 'triangle', n: 620, nest: false },
  { key: 'pentagon', kind: 'pentagon', n: 120, nest: false },
  { key: 'nest', kind: 'pentagon', n: 92, nest: true },
  { key: 'alpha', kind: 'alpha', n: 9, nest: true },
  { key: 'crag', kind: 'crag', n: 1, nest: true },
];

/** Mostly fresh tanks, a few mid ones, nobody already maxed. */
const OPENING_LEVELS = [1, 1, 1, 2, 2, 3, 4, 5, 7, 8, 11, 13, 16, 18];

export function createWorld(mode, opts) {
  const world = {
    mode: mode === 'team' ? 'team' : 'ffa',
    width: WORLD_W,
    height: WORLD_H,
    tick: 0,
    time: 0,
    nextId: 1,
    tanks: [],
    bullets: [],
    shapes: [],
    drones: [],
    traps: [],
    orbs: [],
    events: [],
    netEvents: [],
    pending: [],
    teams: new Map(),
    waiting: new Set(),
    obituaries: new Map(),
    obitList: [],
    revenge: new Map(),
    humanSlots: 1,
    teamScore: [0, 0],
    namesUsed: new Set(),
    bulletPool: [],
    dronePool: [],
    trapPool: [],
    orbPool: [],
    evPool: [],
    hash: createHash(220),
    query: [],
    maintainT: 0,
  };
  if (!opts || opts.seed !== false) seedShapes(world);
  return world;
}

/** Client-side movement prediction uses the same acceleration as the sim. */
export function predictMotion(ent, ax, ay, speed, dt, w, h) {
  accelerate(ent, ax, ay, speed, dt);
  clampWorld(ent, { width: w, height: h }, false);
}

export function blankTank(world, bot) {
  return makeTank(world, bot);
}

function createHash(cell) {
  return { cell, buckets: new Map(), used: [] };
}

function hashClear(h) {
  const used = h.used;
  for (let i = 0; i < used.length; i++) used[i].n = 0;
  used.length = 0;
}

function hashBucket(h, cx, cy) {
  const k = cx + cy * 4096;
  let b = h.buckets.get(k);
  if (!b) {
    b = { n: 0, items: [] };
    h.buckets.set(k, b);
  }
  if (b.n === 0) h.used.push(b);
  return b;
}

function hashInsert(h, o) {
  const cx = Math.floor(o.x / h.cell);
  const cy = Math.floor(o.y / h.cell);
  const b = hashBucket(h, cx, cy);
  b.items[b.n++] = o;
}

function hashQuery(h, x, y, r, out) {
  const c = h.cell;
  const x0 = Math.floor((x - r) / c);
  const x1 = Math.floor((x + r) / c);
  const y0 = Math.floor((y - r) / c);
  const y1 = Math.floor((y + r) / c);
  let n = 0;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const b = h.buckets.get(cx + cy * 4096);
      if (!b) continue;
      for (let i = 0; i < b.n; i++) out[n++] = b.items[i];
    }
  }
  out.length = n;
  return out;
}

function nid(world) {
  return world.nextId++;
}

function pushEvent(world, type, x, y, a, b) {
  if (world.events.length > 64) return;
  const e = world.evPool.pop() || { type: '', x: 0, y: 0, a: 0, b: 0 };
  e.type = type;
  e.x = x;
  e.y = y;
  e.a = a || 0;
  e.b = b || 0;
  world.events.push(e);
  if (world.shareEvents) {
    world.netEvents.push({ type: e.type, x: e.x, y: e.y, a: e.a, b: e.b });
  }
}

export function drainEvents(world) {
  const ev = world.events;
  for (let i = 0; i < ev.length; i++) world.evPool.push(ev[i]);
  ev.length = 0;
}

export function takeNetEvents(world) {
  const ev = world.netEvents;
  world.netEvents = [];
  return ev;
}

function blankInput() {
  return { ax: 0, ay: 0, shoot: false };
}

function makeTank(world, bot) {
  const tank = {
    id: nid(world),
    kind: 'tank',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 27,
    hp: 1,
    maxHp: 1,
    alive: true,
    angle: 0,
    aim: 0,
    cls: 'pebble',
    stats: [0, 0, 0, 0, 0, 0, 0, 0],
    points: 0,
    level: 1,
    xp: 0,
    score: 0,
    kills: 0,
    timeAlive: 0,
    team: -1,
    bot,
    persona: 'farm',
    name: 'Guest',
    sid: '',
    color: 2,
    protect: 0,
    regenDelay: 0,
    cool: 0,
    shot: 0,
    shooting: false,
    barrelFired: 0,
    autoFire: false,
    autoSpin: false,
    in: blankInput(),
    lastHit: 0,
    lastHitAt: -10,
    flash: 0,
    droneCd: 0,
    ai: {
      mode: 'farm',
      tx: 0,
      ty: 0,
      aimX: 0,
      aimY: 0,
      shoot: false,
      strafe: 1,
      strafeT: 1,
      dodgeT: 0,
      dx: 0,
      dy: 0,
      roamUntil: 0,
    },
    homeX: world.width * 0.5,
    homeY: world.height * 0.5,
  };
  retune(tank);
  tank.hp = tank.maxHp;
  return tank;
}

function tankById(world, id) {
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) if (list[i].id === id && list[i].alive) return list[i];
  return null;
}

export function playerBySid(world, sid) {
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t.bot && t.sid === sid && t.alive) return t;
  }
  return null;
}

export function leaderId(world) {
  let best = 0;
  let score = 0;
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t.alive) continue;
    if (t.score > score) {
      score = t.score;
      best = t.id;
    }
  }
  return score > 400 ? best : 0;
}

function pickName(world) {
  const pool = BOT_NAMES;
  for (let i = 0; i < pool.length; i++) {
    const n = pool[(Math.random() * pool.length) | 0];
    if (!world.namesUsed.has(n)) {
      world.namesUsed.add(n);
      return n;
    }
  }
  const n = pool[world.namesUsed.size % pool.length] + ' ' + (world.namesUsed.size % 9);
  world.namesUsed.add(n);
  return n;
}

function farPoint(world, nearNest, team, forHuman) {
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  let best = null;
  let bestScore = -1;
  let fallback = null;
  let fallbackScore = -1;
  for (let i = 0; i < 28; i++) {
    let x;
    let y;
    if (nearNest) {
      const a = Math.random() * Math.PI * 2;
      const d = 400 + Math.random() * (NEST_R * 0.55);
      x = cx + Math.cos(a) * d;
      y = cy + Math.sin(a) * d;
    } else if (team === TEAM_RED) {
      x = 500 + Math.random() * world.width * 0.28;
      y = 500 + Math.random() * (world.height - 1000);
    } else if (team === TEAM_BLUE) {
      x = world.width * 0.72 + Math.random() * (world.width * 0.24);
      y = 500 + Math.random() * (world.height - 1000);
    } else {
      x = 400 + Math.random() * (world.width - 800);
      y = 400 + Math.random() * (world.height - 800);
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < NEST_R * NEST_R) continue;
    }
    if (forHuman && (x < 1500 || y < 1500 || x > world.width - 1500 || y > world.height - 1500)) continue;
    let score = 0;
    let bad = false;
    const tanks = world.tanks;
    for (let k = 0; k < tanks.length; k++) {
      const t = tanks[k];
      if (!t.alive) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (!forHuman && d < 340) bad = true;
      if (forHuman && t.bot && d < (t.level >= 10 ? 2000 : 1300)) bad = true;
      if (!forHuman && !t.bot && d < 1600) bad = true;
      score += d * (t.level >= 15 ? 1.4 : 0.6);
    }
    if (bad) {
      if (score > fallbackScore) {
        fallbackScore = score;
        fallback = { x, y };
      }
      continue;
    }
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best || fallback || { x: world.width * 0.2, y: world.height * 0.2 };
}

export function spawnHuman(world, sid, name, team) {
  world.waiting.delete(sid);
  const existing = playerBySid(world, sid);
  if (existing) return existing;
  let assigned = team;
  if (world.mode === 'team') {
    if (world.teams.has(sid)) assigned = world.teams.get(sid);
    else assigned = balancedTeam(world);
    world.teams.set(sid, assigned);
  } else assigned = -1;
  const tank = makeTank(world, false);
  tank.sid = sid;
  tank.name = (name || 'Guest').slice(0, 16);
  tank.team = assigned;
  tank.color = assigned === TEAM_RED ? 1 : assigned === TEAM_BLUE ? 0 : (tank.id % (COLORS.length - 1)) + 1;
  if (assigned < 0) tank.color = 0;
  tank.protect = HUMAN_PROTECT;
  const p = farPoint(world, false, assigned, true);
  tank.x = p.x;
  tank.y = p.y;
  tank.homeX = p.x;
  tank.homeY = p.y;
  tank.aim = Math.random() * Math.PI * 2;
  tank.angle = tank.aim;
  world.tanks.push(tank);
  welcomePad(world, tank.x, tank.y);
  return tank;
}

function balancedTeam(world) {
  let red = 0;
  let blue = 0;
  for (const [sid, team] of world.teams) {
    if (world.waiting.has(sid) || playerBySid(world, sid)) {
      if (team === TEAM_RED) red++;
      else blue++;
    }
  }
  return red <= blue ? TEAM_RED : TEAM_BLUE;
}

export function removeHuman(world, sid) {
  world.waiting.delete(sid);
  world.teams.delete(sid);
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t.bot && t.sid === sid) despawnTank(world, t);
  }
}

export function respawnHuman(world, sid, name) {
  const vendetta = world.revenge.get(sid);
  world.revenge.delete(sid);
  world.obituaries.delete(sid);
  if (playerBySid(world, sid)) return playerBySid(world, sid);
  const team = world.teams.get(sid);
  const tank = spawnHuman(world, sid, name, team == null ? -1 : team);
  if (tank && vendetta) {
    tank.safeFrom = vendetta;
    tank.safeUntil = world.time + 45;
  }
  return tank;
}

function spawnBot(world, level) {
  const tank = makeTank(world, true);
  const base = pickName(world);
  tank.name = base + ' [BOT]';
  tank.persona = rollPersona();
  tank.level = Math.max(1, Math.min(45, level | 0));
  tank.points = tank.level - 1;
  tank.color = COLORS.length > 0 ? (tank.id + 3) % COLORS.length : 0;
  if (world.mode === 'team') {
    const reds = world.tanks.filter((t) => t.alive && t.team === TEAM_RED).length;
    const blues = world.tanks.filter((t) => t.alive && t.team === TEAM_BLUE).length;
    tank.team = reds <= blues ? TEAM_RED : TEAM_BLUE;
    tank.color = tank.team === TEAM_RED ? 1 : 0;
  }
  const nearNest = level >= 16;
  const p = farPoint(world, nearNest, tank.team, false);
  tank.x = p.x;
  tank.y = p.y;
  tank.homeX = nearNest ? world.width * 0.5 : p.x;
  tank.homeY = nearNest ? world.height * 0.5 : p.y;
  tank.protect = BOT_PROTECT;
  tank.aim = Math.random() * Math.PI * 2;
  tank.angle = tank.aim;
  world.tanks.push(tank);
  if (autoProgress(tank)) {
    /* minions don't exist yet */
  }
  tank.hp = tank.maxHp;
  return tank;
}

export function spawnOpening(world) {
  for (let i = 0; i < OPENING_LEVELS.length && i < BOT_FILL; i++) spawnBot(world, OPENING_LEVELS[i]);
}

function countBots(world) {
  let n = 0;
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) if (list[i].alive && list[i].bot) n++;
  return n;
}

export function syncBotCount(world) {
  const target = Math.max(0, BOT_FILL - (world.humanSlots | 0));
  let guard = 0;
  while (countBots(world) > target && guard++ < 20) {
    let worst = null;
    const list = world.tanks;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t.alive || !t.bot) continue;
      if (!worst || t.level < worst.level || (t.level === worst.level && t.score < worst.score)) worst = t;
    }
    if (!worst) break;
    despawnTank(world, worst);
  }
  guard = 0;
  while (countBots(world) < target && guard++ < 20) {
    const roll = Math.random();
    const level = roll < 0.62 ? 1 + ((Math.random() * 5) | 0) : roll < 0.88 ? 6 + ((Math.random() * 8) | 0) : 14 + ((Math.random() * 8) | 0);
    spawnBot(world, level);
  }
}

function despawnTank(world, tank) {
  tank.alive = false;
  tank.hp = 0;
  const base = tank.name.replace(/ \[BOT\]$/, '');
  world.namesUsed.delete(base);
  clearMinions(world, tank);
}

function clearMinions(world, tank) {
  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) if (drones[i].ownerId === tank.id) drones[i].alive = false;
  const traps = world.traps;
  for (let i = 0; i < traps.length; i++) if (traps[i].ownerId === tank.id) traps[i].alive = false;
}

export function upgradeStat(world, sid, index) {
  const t = playerBySid(world, sid);
  if (!t) return false;
  return tryStat(t, index | 0);
}

export function upgradeClass(world, sid, classId) {
  const t = playerBySid(world, sid);
  if (!t) return false;
  const options = choicesOf(t);
  if (!options.includes(classId)) return false;
  if (!assignClass(t, classId)) return false;
  clearMinions(world, t);
  pushEvent(world, 'class', t.x, t.y, classIndex(classId), t.id);
  return true;
}

function accelerate(ent, ax, ay, speed, dt) {
  let mag = Math.hypot(ax, ay);
  let nx = 0;
  let ny = 0;
  if (mag > 1e-4) {
    nx = ax / mag;
    ny = ay / mag;
    if (mag > 1) mag = 1;
  }
  const tx = nx * speed * mag;
  const ty = ny * speed * mag;
  const k = 1 - Math.exp(-20 * dt);
  ent.vx += (tx - ent.vx) * k;
  ent.vy += (ty - ent.vy) * k;
  ent.x += ent.vx * dt;
  ent.y += ent.vy * dt;
}

function clampWorld(ent, world, bounce) {
  const m = ent.r + 6;
  if (ent.x < m) {
    ent.x = m;
    ent.vx = bounce ? Math.abs(ent.vx) * 0.4 : 0;
  } else if (ent.x > world.width - m) {
    ent.x = world.width - m;
    ent.vx = bounce ? -Math.abs(ent.vx) * 0.4 : 0;
  }
  if (ent.y < m) {
    ent.y = m;
    ent.vy = bounce ? Math.abs(ent.vy) * 0.4 : 0;
  } else if (ent.y > world.height - m) {
    ent.y = world.height - m;
    ent.vy = bounce ? -Math.abs(ent.vy) * 0.4 : 0;
  }
}

function turnToward(tank, target, dt) {
  if (tank.autoSpin) {
    tank.angle += 2.35 * dt;
    return;
  }
  let d = target - tank.angle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const max = 26 * dt;
  if (Math.abs(d) <= max) tank.angle += d;
  else tank.angle += Math.sign(d) * max;
}

function applyHuman(tank, input) {
  if (!input) {
    tank.in.ax = 0;
    tank.in.ay = 0;
    tank.in.shoot = false;
    return;
  }
  tank.in.ax = input.ax || 0;
  tank.in.ay = input.ay || 0;
  tank.in.shoot = !!input.shoot;
  tank.autoFire = !!input.autoFire;
  tank.autoSpin = !!input.autoSpin;
  if (Number.isFinite(input.aimX) && Number.isFinite(input.aimY)) {
    const dx = input.aimX - tank.x;
    const dy = input.aimY - tank.y;
    if (dx * dx + dy * dy > 9) tank.aim = Math.atan2(dy, dx);
  }
}

function spawnBullet(world, tank, barrel) {
  const ang = tank.angle + barrel.a + (barrel.scatter ? (Math.random() - 0.5) * barrel.scatter : 0);
  const side = tank.angle + Math.PI / 2;
  const muzzle = tank.r + barrel.len * 0.72;
  const b = world.bulletPool.pop() || { hits: [], kind: 'bullet' };
  b.hits.length = 0;
  b.id = nid(world);
  b.kind = 'bullet';
  b.alive = true;
  b.ownerId = tank.id;
  b.team = tank.team;
  b.x = tank.x + Math.cos(ang) * muzzle + Math.cos(side) * barrel.off * tank.r * 0.85;
  b.y = tank.y + Math.sin(ang) * muzzle + Math.sin(side) * barrel.off * tank.r * 0.85;
  const sp = bulletSpeed(tank, barrel);
  b.vx = Math.cos(ang) * sp + tank.vx * 0.22;
  b.vy = Math.sin(ang) * sp + tank.vy * 0.22;
  b.r = 8.5 * barrel.size;
  b.dmg = bulletDamage(tank, barrel);
  b.hp = bulletHp(tank, barrel);
  b.maxHp = b.hp;
  b.life = 1.15 * barrel.life;
  b.color = tank.color;
  b.hard = 0;
  const rec = 78 * barrel.recoil;
  tank.vx -= Math.cos(tank.angle + barrel.a) * rec;
  tank.vy -= Math.sin(tank.angle + barrel.a) * rec;
  world.bullets.push(b);
  if (tank.bot) {
    if (tank.protect > 0) tank.protect = 0;
  } else if (tank.protect > 0 && aimedAtTank(world, tank)) {
    tank.protect = 0;
  }
  return b;
}

function aimedAtTank(world, tank) {
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const o = tanks[i];
    if (!o.alive || o.id === tank.id) continue;
    if (tank.team >= 0 && o.team === tank.team) continue;
    const dx = o.x - tank.x;
    const dy = o.y - tank.y;
    if (dx * dx + dy * dy > 1100 * 1100) continue;
    let diff = Math.atan2(dy, dx) - tank.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 0.5) return true;
  }
  return false;
}

function spawnTrapShot(world, tank, barrel) {
  const bullet = spawnBullet(world, tank, barrel);
  bullet.kind = 'trapshot';
  bullet.trapHold = (CLASSES[tank.cls] || CLASSES.pebble).trapHold || 12;
  bullet.settle = 0.38 * barrel.life;
  return bullet;
}

function updateGun(world, tank, dt) {
  const cls = CLASSES[tank.cls] || CLASSES.pebble;
  const firing = tank.alive && (tank.in.shoot || tank.autoFire);
  if (cls.drones) maintainDrones(world, tank, dt, firing);
  const barrels = cls.barrels;
  if (!barrels.length) return;
  tank.cool -= dt;
  if (firing && tank.cool <= 0) {
    tank.cool = reloadInterval(tank);
    tank.shot = 0;
    tank.shooting = true;
    tank.barrelFired = 0;
  }
  if (!tank.shooting) return;
  const interval = Math.max(0.05, reloadInterval(tank));
  tank.shot += dt / interval;
  for (let i = 0; i < barrels.length; i++) {
    const bit = 1 << i;
    if (tank.barrelFired & bit) continue;
    if (tank.shot + 1e-4 < barrels[i].delay) continue;
    tank.barrelFired |= bit;
    if (barrels[i].trap) spawnTrapShot(world, tank, barrels[i]);
    else spawnBullet(world, tank, barrels[i]);
  }
  if (tank.shot >= 1) tank.shooting = false;
}

function maintainDrones(world, tank, dt, firing) {
  const cls = CLASSES[tank.cls];
  const max = cls.drones | 0;
  let have = 0;
  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) if (drones[i].alive && drones[i].ownerId === tank.id) have++;
  tank.droneCd -= dt;
  if (firing && have < max && tank.droneCd <= 0) {
    const d = world.dronePool.pop() || { kind: 'drone', hits: [] };
    d.hits && (d.hits.length = 0);
    d.id = nid(world);
    d.kind = 'drone';
    d.alive = true;
    d.ownerId = tank.id;
    d.team = tank.team;
    d.color = tank.color;
    const a = Math.random() * Math.PI * 2;
    d.x = tank.x + Math.cos(a) * (tank.r + 36);
    d.y = tank.y + Math.sin(a) * (tank.r + 36);
    d.vx = 0;
    d.vy = 0;
    d.r = 13;
    d.dmg = droneDamage(tank);
    d.hp = droneHp(tank);
    d.maxHp = d.hp;
    d.orbit = a;
    d.index = have;
    d.flash = 0;
    world.drones.push(d);
    tank.droneCd = reloadInterval(tank) * 0.85;
    if (tank.protect > 0) tank.protect = 0;
  }
}

function moveDrones(world, dt) {
  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (!d.alive) continue;
    const owner = tankById(world, d.ownerId);
    if (!owner) {
      d.alive = false;
      continue;
    }
    d.orbit += dt * 1.4;
    let tx = owner.x + Math.cos(d.orbit + d.index) * (owner.r + 78);
    let ty = owner.y + Math.sin(d.orbit + d.index * 1.3) * (owner.r + 78);
    let best = null;
    let bestD = 780 * 780;
    const shapes = world.shapes;
    for (let s = 0; s < shapes.length; s++) {
      const sh = shapes[s];
      if (!sh.alive) continue;
      const dd = (sh.x - d.x) ** 2 + (sh.y - d.y) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = sh;
      }
    }
    const tanks = world.tanks;
    for (let t = 0; t < tanks.length; t++) {
      const o = tanks[t];
      if (!o.alive || o.id === owner.id || o.protect > 0) continue;
      if (owner.team >= 0 && owner.team === o.team) continue;
      if (o.level <= owner.level - 5 && o.id !== owner.lastHit) continue;
      const dd = (o.x - owner.x) ** 2 + (o.y - owner.y) ** 2;
      if (dd > 900 * 900) continue;
      const dd2 = (o.x - d.x) ** 2 + (o.y - d.y) ** 2;
      if (dd2 < bestD) {
        bestD = dd2;
        best = o;
      }
    }
    if (best) {
      tx = best.x;
      ty = best.y;
    }
    const od = (d.x - owner.x) ** 2 + (d.y - owner.y) ** 2;
    if (od > 1200 * 1200) {
      tx = owner.x;
      ty = owner.y;
    }
    accelerate(d, tx - d.x, ty - d.y, 310, dt);
    clampWorld(d, world, true);
  }
}

function refreshEconomy(world) {
  let humanScore = 0;
  let humanLevel = 1;
  const scores = [];
  let leader = null;
  let bounty = null;
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive) continue;
    if (!bounty || t.score > bounty.score) bounty = t;
    if (t.bot) {
      scores.push(t.score);
      if (!leader || t.score > leader.score) leader = t;
    } else {
      if (t.score > humanScore) humanScore = t.score;
      if (t.level > humanLevel) humanLevel = t.level;
    }
  }
  scores.sort((a, b) => a - b);
  const median = scores.length ? scores[scores.length >> 1] : 0;
  const byTime = 8 + Math.floor(world.time / 22);
  const bountyId = bounty && bounty.score > 400 ? bounty.id : 0;
  let humanTank = null;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive || t.bot) continue;
    if (!humanTank || t.score > humanTank.score) humanTank = t;
  }
  const hunters = [];
  const seekers = [];
  const consider = (list, target, limit) => {
    if (!target) return;
    const cands = [];
    for (let i = 0; i < tanks.length; i++) {
      const t = tanks[i];
      if (!t.alive || !t.bot || t.id === target.id) continue;
      if (target.team >= 0 && t.team === target.team) continue;
      if (target.level < 6 && t.level > target.level + 4) continue;
      if (t.level + 5 < target.level) continue;
      const persona = t.persona;
      const style = persona === 'farm' ? 2 : persona === 'snipe' ? 1 : 0;
      if (style === 2 && t.level < 10) continue;
      const dx = t.x - target.x;
      const dy = t.y - target.y;
      cands.push({ id: t.id, style, d: dx * dx + dy * dy });
    }
    cands.sort((a, b) => {
      const band = (d) => (d < 5000 * 5000 ? 0 : 1);
      return band(a.d) - band(b.d) || a.style - b.style || a.d - b.d;
    });
    for (let i = 0; i < cands.length && list.length < limit; i++) list.push(cands[i].id);
  };
  if (bountyId) consider(hunters, bounty, 1);
  if (humanTank && humanTank.id !== bountyId) {
    consider(seekers, humanTank, 1);
  }
  world.econ = {
    humanScore,
    median,
    humanLevel,
    leaderId: leader ? leader.id : 0,
    bountyId,
    hunters,
    seekerTarget: humanTank ? humanTank.id : 0,
    seekers,
    cap: Math.min(45, Math.max(byTime, humanLevel + 3, 12)),
  };
}

function award(world, tank, amount, x, y) {
  if (!tank || !tank.alive || amount <= 0) return;
  if (tank.bot) {
    const econ = world.econ || { humanScore: 0, median: 0, cap: 16 };
    const behind = econ.median > 200 && tank.score < econ.median * 0.7;
    let scale = behind ? 1 : 0.78;
    const humanCeil = Math.max(700, econ.humanScore * 1.15);
    const packCeil = Math.max(900, econ.median * 2.4);
    const ceiling = econ.median > 200 ? Math.min(humanCeil, packCeil) : humanCeil;
    if (tank.score > ceiling) scale *= Math.max(0.05, 1.12 - tank.score / ceiling);
    else if (tank.score > ceiling * 0.8) scale *= 0.42;
    if (tank.level >= econ.cap) scale *= 0.05;
    else if (tank.level >= econ.cap - 1) scale *= 0.35;
    amount = Math.max(1, Math.round(amount * scale));
  }
  tank.xp += amount;
  tank.score += amount;
  if (tank.team === TEAM_RED) world.teamScore[0] += amount;
  else if (tank.team === TEAM_BLUE) world.teamScore[1] += amount;
  pushEvent(world, 'xp', x, y, amount, tank.id);
  let leveled = false;
  const levelCap = tank.bot && world.econ ? world.econ.cap : 45;
  while (tank.level < 45 && tank.level < levelCap && tank.xp >= xpNeeded(tank.level)) {
    tank.xp -= xpNeeded(tank.level);
    tank.level += 1;
    tank.points += 1;
    leveled = true;
    pushEvent(world, 'level', tank.x, tank.y, tank.level, tank.id);
  }
  if (tank.bot && (leveled || tank.points > 0)) {
    if (autoProgress(tank)) clearMinions(world, tank);
  }
}

function damage(world, target, amount, attacker) {
  if (!target || !target.alive || amount <= 0) return;
  if (target.kind === 'tank' && target.protect > 0) return;
  const owner = attacker && (attacker.kind === 'tank' ? attacker : tankById(world, attacker.ownerId));
  if (target.kind === 'tank' && owner) {
    if (owner.id === target.id) return;
    if (owner.team >= 0 && owner.team === target.team) return;
  }
  target.hp -= amount;
  target.flash = 0.1;
  if (target.kind === 'tank') {
    if (owner) {
      target.lastHit = owner.id;
      target.lastHitAt = world.time;
      target.killerName = owner.name;
      target.killerCls = (CLASSES[owner.cls] && CLASSES[owner.cls].name) || 'Pebble';
    } else if (attacker && attacker.kind === 'shape') {
      target.killerName = 'a ' + attacker.form;
      target.killerCls = '';
    }
    target.regenDelay = 2.4;
  } else if (target.kind === 'shape' && owner) {
    target.lastHit = owner.id;
    target.lastHitAt = world.time;
  }
}

function resolveDeaths(world) {
  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) if (drones[i].alive && drones[i].hp <= 0) drones[i].alive = false;
  const traps = world.traps;
  for (let i = 0; i < traps.length; i++) if (traps[i].alive && traps[i].hp <= 0) traps[i].alive = false;

  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s.alive || s.hp > 0) continue;
    s.alive = false;
    const killer = tankById(world, s.lastHit);
    pushEvent(world, 'break', s.x, s.y, s.form === 'crag' ? 14 : s.form === 'alpha' ? 8 : 5, s.colorCode || 0);
    if (s.form === 'crag') {
      const bonus = Math.floor(SHAPES.crag.xp * 0.7);
      if (killer) award(world, killer, bonus, s.x, s.y);
      const rest = SHAPES.crag.xp - bonus;
      const n = 8;
      for (let k = 0; k < n; k++) {
        const orb = world.orbPool.pop() || { kind: 'orb' };
        const a = (k / n) * Math.PI * 2 + Math.random() * 0.2;
        orb.id = nid(world);
        orb.kind = 'orb';
        orb.alive = true;
        orb.x = s.x;
        orb.y = s.y;
        orb.vx = Math.cos(a) * (120 + Math.random() * 80);
        orb.vy = Math.sin(a) * (120 + Math.random() * 80);
        orb.r = 13;
        orb.xp = Math.floor(rest / n);
        orb.life = 16;
        orb.color = 4;
        world.orbs.push(orb);
      }
      queueShape(world, 'crag', true, 70);
    } else {
      if (killer) award(world, killer, SHAPES[s.form].xp, s.x, s.y);
      queueShape(world, s.form, !!s.nest, s.form === 'alpha' ? 8 : 2.4);
    }
  }

  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive || t.hp > 0) continue;
    t.alive = false;
    const killer = tankById(world, t.lastHit);
    if (killer && killer.id !== t.id) {
      killer.kills += 1;
      let xp = 90 + t.level * 28 + Math.floor(t.score * 0.18);
      const bounty = world._bounty === t.id;
      if (bounty) xp = Math.floor(xp * 1.4 + 180);
      award(world, killer, xp, t.x, t.y);
      if (bounty) pushEvent(world, 'bounty', t.x, t.y, 1, killer.id);
    }
    pushEvent(world, 'die', t.x, t.y, t.id, t.bot ? 1 : 0);
    if (!t.bot && t.sid) {
      if (killer && killer.bot) world.revenge.set(t.sid, killer.id);
      world.waiting.add(t.sid);
      const note = {
        sid: t.sid,
        killer: t.killerName || 'the field',
        tank: t.killerCls || '',
      };
      world.obituaries.set(t.sid, note);
      world.obitList.push(note);
      if (world.obitList.length > 12) world.obitList.shift();
    }
    clearMinions(world, t);
    if (t.bot) world.namesUsed.delete(t.name.replace(/ \[BOT\]$/, ''));
  }
}

function queueShape(world, kind, nest, delay) {
  world.pending.push({ kind, nest, at: world.time + delay });
}

function seedShapes(world) {
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  // Pastures: small clumps of squares and triangles outside the nest.
  for (let c = 0; c < 56; c++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = NEST_R + 360 + Math.random() * (world.width * 0.42 - NEST_R);
    const px = Math.max(220, Math.min(world.width - 220, cx + Math.cos(ang) * rad));
    const py = Math.max(220, Math.min(world.height - 220, cy + Math.sin(ang) * rad));
    const n = 6 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 24 + Math.random() * 150;
      spawnShape(world, i < n - 2 ? 'square' : 'triangle', false, {
        x: px + Math.cos(a) * d,
        y: py + Math.sin(a) * d,
      });
    }
  }
  const counts = tallyShapes(world);
  for (let q = 0; q < QUOTA.length; q++) {
    const spec = QUOTA[q];
    const have = counts[spec.key] || 0;
    for (let i = have; i < spec.n; i++) spawnShape(world, spec.kind, spec.nest);
  }
}

function welcomePad(world, x, y) {
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const d = 110 + (i % 4) * 55 + Math.random() * 36;
    spawnShape(world, i % 4 === 3 ? 'triangle' : 'square', false, {
      x: x + Math.cos(a) * d,
      y: y + Math.sin(a) * d,
    });
  }
}

function spawnShape(world, kind, nest, at) {
  const def = SHAPES[kind];
  if (!def) return;
  const p = at || placeShape(world, kind, nest);
  const s = {
    id: nid(world),
    kind: 'shape',
    form: kind,
    nest: !!nest,
    alive: true,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 0,
    r: def.r,
    hp: def.hp,
    maxHp: def.hp,
    rot: Math.random() * Math.PI,
    spin: (Math.random() < 0.5 ? -1 : 1) * def.spin * (0.6 + Math.random() * 0.8),
    driftT: Math.random() * 3,
    flash: 0,
    lastHit: 0,
    lastHitAt: -10,
    seed: (world.nextId + kind.length) % 4,
    body: def.body,
    hard: def.hard,
    colorCode: kind === 'square' ? 1 : kind === 'triangle' ? 2 : kind === 'crag' ? 4 : kind === 'alpha' ? 5 : 3,
  };
  const a = Math.random() * Math.PI * 2;
  const sp = kind === 'crag' ? 16 : 18 + Math.random() * 22;
  s.vx = Math.cos(a) * sp;
  s.vy = Math.sin(a) * sp;
  world.shapes.push(s);
}

function midRingPoint(world) {
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  const a = Math.random() * Math.PI * 2;
  const d = NEST_R * 1.12 + Math.random() * NEST_R * 1.55;
  return {
    x: Math.max(120, Math.min(world.width - 120, cx + Math.cos(a) * d)),
    y: Math.max(120, Math.min(world.height - 120, cy + Math.sin(a) * d)),
  };
}

function clearOfTank(world, tank, x, y) {
  const gap = tank.r + 48;
  x = Math.max(80, Math.min(world.width - 80, x));
  y = Math.max(80, Math.min(world.height - 80, y));
  const dx = x - tank.x;
  const dy = y - tank.y;
  if (dx * dx + dy * dy >= gap * gap) return { x, y };
  const ix = world.width * 0.5 - tank.x;
  const iy = world.height * 0.5 - tank.y;
  const inward = Math.hypot(ix, iy) || 1;
  return {
    x: Math.max(80, Math.min(world.width - 80, tank.x + (ix / inward) * gap)),
    y: Math.max(80, Math.min(world.height - 80, tank.y + (iy / inward) * gap)),
  };
}

function nearTankPoint(world) {
  const tanks = world.tanks;
  let n = 0;
  for (let i = 0; i < tanks.length; i++) if (tanks[i].alive) n++;
  if (!n) return null;
  let pick = (Math.random() * n) | 0;
  for (let i = 0; i < tanks.length; i++) {
    if (!tanks[i].alive) continue;
    if (pick === 0) {
      const a = Math.random() * Math.PI * 2;
      const d = 200 + Math.random() * 700;
      return clearOfTank(world, tanks[i], tanks[i].x + Math.cos(a) * d, tanks[i].y + Math.sin(a) * d);
    }
    pick--;
  }
  return null;
}

function placeShape(world, kind, nest) {
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  if (nest || kind === 'crag' || kind === 'alpha') {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * NEST_R * 0.92;
    return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d };
  }
  const roll = Math.random();
  const midBias = kind === 'pentagon' ? 0.72 : kind === 'triangle' ? 0.5 : 0.28;
  if (roll < midBias) return midRingPoint(world);
  if (roll < midBias + 0.4) {
    const near = nearTankPoint(world);
    if (near) return near;
  }
  for (let i = 0; i < 8; i++) {
    const x = 80 + Math.random() * (world.width - 160);
    const y = 80 + Math.random() * (world.height - 160);
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < (NEST_R * 0.85) ** 2) continue;
    return { x, y };
  }
  return midRingPoint(world);
}

function tallyShapes(world) {
  const counts = { square: 0, triangle: 0, pentagon: 0, nest: 0, alpha: 0, crag: 0 };
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s.alive) continue;
    if (s.form === 'pentagon' && s.nest) counts.nest++;
    else if (s.form === 'pentagon') counts.pentagon++;
    else counts[s.form]++;
  }
  return counts;
}

function maintainShapes(world) {
  const counts = tallyShapes(world);
  const pending = world.pending;
  for (let i = 0; i < pending.length; i++) {
    const p = pending[i];
    if (p.kind === 'pentagon' && p.nest) counts.nest++;
    else if (p.kind === 'pentagon') counts.pentagon++;
    else counts[p.kind]++;
  }
  for (let q = 0; q < QUOTA.length; q++) {
    const spec = QUOTA[q];
    while ((counts[spec.key] || 0) < spec.n) {
      const delay = spec.kind === 'crag' ? 70 : spec.kind === 'alpha' ? 8 : 2.4;
      queueShape(world, spec.kind, spec.nest, delay);
      counts[spec.key] = (counts[spec.key] || 0) + 1;
    }
  }
  reseedAroundTanks(world);
}

function reseedAroundTanks(world) {
  const tanks = [];
  const all = world.tanks;
  for (let i = 0; i < all.length; i++) if (all[i].alive) tanks.push(all[i]);
  if (!tanks.length) return;
  const shapes = world.shapes;
  let alive = 0;
  for (let s = 0; s < shapes.length; s++) if (shapes[s].alive) alive++;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    let n = 0;
    for (let s = 0; s < shapes.length; s++) {
      const sh = shapes[s];
      if (!sh.alive || sh.nest) continue;
      const dx = sh.x - t.x;
      const dy = sh.y - t.y;
      if (dx * dx + dy * dy < 900 * 900) n++;
    }
    if (n >= 10) continue;
    const pulls = n < 4 ? 4 : 2;
    for (let pull = 0; pull < pulls; pull++) {
      const roll = Math.random();
      const kind = roll < 0.5 ? 'square' : roll < 0.82 ? 'triangle' : 'pentagon';
      const a = Math.random() * Math.PI * 2;
      const d = 320 + Math.random() * 460;
      const spot = clearOfTank(world, t, t.x + Math.cos(a) * d, t.y + Math.sin(a) * d);
      const x = spot.x;
      const y = spot.y;
      if (alive > 2500) {
        let far = null;
        let farD = 0;
        for (let s = 0; s < shapes.length; s++) {
          const sh = shapes[s];
          if (!sh.alive || sh.nest || sh.form === 'alpha' || sh.form === 'crag') continue;
          let crowded = false;
          for (let k = 0; k < tanks.length; k++) {
            const ox = sh.x - tanks[k].x;
            const oy = sh.y - tanks[k].y;
            if (ox * ox + oy * oy < 900 * 900) {
              crowded = true;
              break;
            }
          }
          if (crowded) continue;
          const dx = sh.x - t.x;
          const dy = sh.y - t.y;
          const dd = dx * dx + dy * dy;
          if (dd > farD) {
            farD = dd;
            far = sh;
          }
        }
        if (!far || farD < 900 * 900) break;
        far.x = x;
        far.y = y;
        far.hp = far.maxHp;
      } else {
        spawnShape(world, kind, false, { x, y });
        alive++;
      }
    }
  }
}

function spawnDue(world) {
  const pending = world.pending;
  let w = 0;
  for (let i = 0; i < pending.length; i++) {
    const p = pending[i];
    if (p.at <= world.time) spawnShape(world, p.kind, p.nest);
    else pending[w++] = p;
  }
  pending.length = w;
}

function moveShapes(world, dt) {
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s.alive) continue;
    s.driftT -= dt;
    if (s.driftT <= 0) {
      const a = Math.random() * Math.PI * 2;
      const sp = s.form === 'crag' ? 14 + Math.random() * 10 : 16 + Math.random() * 26;
      s.vx = Math.cos(a) * sp;
      s.vy = Math.sin(a) * sp;
      s.driftT = 2.5 + Math.random() * 4;
    }
    if (s.nest) {
      const dx = s.x - cx;
      const dy = s.y - cy;
      const d = Math.hypot(dx, dy);
      if (d > NEST_R) {
        s.vx -= (dx / d) * 30 * dt;
        s.vy -= (dy / d) * 30 * dt;
      }
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.rot += s.spin * dt;
    clampWorld(s, world, true);
    if (s.flash > 0) s.flash -= dt;
  }
}

function separate(ax, ay, bx, by, ar, br) {
  let dx = bx - ax;
  let dy = by - ay;
  let d = Math.hypot(dx, dy);
  const min = ar + br;
  if (d >= min) return null;
  if (d < 1e-3) {
    const a = Math.random() * Math.PI * 2;
    dx = Math.cos(a);
    dy = Math.sin(a);
    d = 1;
  }
  return { nx: dx / d, ny: dy / d, pen: min - d };
}

function buildHash(world) {
  const h = world.hash;
  hashClear(h);
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) if (tanks[i].alive) hashInsert(h, tanks[i]);
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) if (shapes[i].alive) hashInsert(h, shapes[i]);
  const bullets = world.bullets;
  for (let i = 0; i < bullets.length; i++) if (bullets[i].alive) hashInsert(h, bullets[i]);
  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) if (drones[i].alive) hashInsert(h, drones[i]);
  const traps = world.traps;
  for (let i = 0; i < traps.length; i++) if (traps[i].alive && traps[i].settled) hashInsert(h, traps[i]);
  const orbs = world.orbs;
  for (let i = 0; i < orbs.length; i++) if (orbs[i].alive) hashInsert(h, orbs[i]);
}

function already(list, id) {
  for (let i = 0; i < list.length; i++) if (list[i] === id) return true;
  return false;
}

function remember(list, id) {
  if (list.length > 10) list.shift();
  list.push(id);
}

function collide(world, dt) {
  const h = world.hash;
  const out = world.query;
  const tanks = world.tanks;

  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive) continue;
    hashQuery(h, t.x, t.y, t.r + 160, out);
    for (let k = 0; k < out.length; k++) {
      const o = out[k];
      if (!o.alive || o === t) continue;
      if (o.kind === 'shape') {
        const sep = separate(t.x, t.y, o.x, o.y, t.r, o.r);
        if (!sep) continue;
        t.x -= sep.nx * sep.pen * 0.62;
        t.y -= sep.ny * sep.pen * 0.62;
        o.x += sep.nx * sep.pen * 0.38;
        o.y += sep.ny * sep.pen * 0.38;
        if (t.protect <= 0) {
          const depth = Math.min(1, sep.pen / Math.max(8, Math.min(t.r, o.r)));
          const touch = 0.25 + 0.75 * depth;
          damage(world, t, o.body * dt * touch, o);
          damage(world, o, bodyDps(t) * dt * touch, t);
        }
      } else if (o.kind === 'tank' && o.id > t.id) {
        const sep = separate(t.x, t.y, o.x, o.y, t.r, o.r);
        if (!sep) continue;
        t.x -= sep.nx * sep.pen * 0.5;
        t.y -= sep.ny * sep.pen * 0.5;
        o.x += sep.nx * sep.pen * 0.5;
        o.y += sep.ny * sep.pen * 0.5;
        const friendly = t.team >= 0 && t.team === o.team;
        if (!friendly && t.protect <= 0 && o.protect <= 0) {
          damage(world, t, bodyDps(o) * dt, o);
          damage(world, o, bodyDps(t) * dt, t);
        }
      } else if (o.kind === 'orb') {
        const sep = separate(t.x, t.y, o.x, o.y, t.r * 0.4, o.r);
        if (!sep) continue;
        award(world, t, o.xp, o.x, o.y);
        o.alive = false;
      }
    }
  }

  const bullets = world.bullets;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b.alive || b.kind === 'trapshot') continue;
    hashQuery(h, b.x, b.y, b.r + 80, out);
    for (let k = 0; k < out.length; k++) {
      const o = out[k];
      if (!o.alive || o === b) continue;
      if (o.kind !== 'tank' && o.kind !== 'shape' && o.kind !== 'bullet' && o.kind !== 'drone' && o.kind !== 'trap') continue;
      if (o.kind === 'trapshot') continue;
      if (o.ownerId && o.ownerId === b.ownerId) continue;
      if (o.kind === 'tank' && o.id === b.ownerId) continue;
      if (o.kind === 'tank' && o.protect > 0) continue;
      if ((o.kind === 'tank' || o.kind === 'drone' || o.kind === 'bullet' || o.kind === 'trap') && b.team >= 0 && o.team === b.team) continue;
      const sep = separate(b.x, b.y, o.x, o.y, b.r, o.r);
      if (!sep) continue;
      if (!b.hits) b.hits = [];
      if (already(b.hits, o.id)) continue;
      remember(b.hits, o.id);
      const resist = o.kind === 'shape' ? o.hard : o.kind === 'tank' ? hardness(o) : o.dmg || o.hard || 8;
      damage(world, o, b.dmg, b);
      b.hp -= resist;
      if (o.kind === 'tank' || o.kind === 'shape') {
        o.vx += sep.nx * Math.min(90, b.dmg * 3);
        o.vy += sep.ny * Math.min(90, b.dmg * 3);
        pushEvent(world, 'hit', o.x, o.y, o.kind === 'shape' ? 1 : 0, b.color);
      }
      if (b.hp <= 0) {
        b.alive = false;
        break;
      }
    }
  }

  const drones = world.drones;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (!d.alive) continue;
    hashQuery(h, d.x, d.y, d.r + 70, out);
    for (let k = 0; k < out.length; k++) {
      const o = out[k];
      if (!o.alive || o === d) continue;
      if (o.kind !== 'tank' && o.kind !== 'shape') continue;
      if (o.kind === 'tank' && (o.id === d.ownerId || o.protect > 0)) continue;
      if (o.kind === 'tank' && d.team >= 0 && o.team === d.team) continue;
      const sep = separate(d.x, d.y, o.x, o.y, d.r, o.r);
      if (!sep) continue;
      damage(world, o, d.dmg * dt * 2.2, d);
      damage(world, d, (o.kind === 'shape' ? o.hard : hardness(o) * 0.35) * dt, o.kind === 'tank' ? o : null);
      d.vx -= sep.nx * 90;
      d.vy -= sep.ny * 90;
      d.x -= sep.nx * sep.pen * 0.5;
      d.y -= sep.ny * sep.pen * 0.5;
    }
  }

  const traps = world.traps;
  for (let i = 0; i < traps.length; i++) {
    const trap = traps[i];
    if (!trap.alive || !trap.settled) continue;
    hashQuery(h, trap.x, trap.y, trap.r + 70, out);
    for (let k = 0; k < out.length; k++) {
      const o = out[k];
      if (!o.alive) continue;
      if (o.kind !== 'tank' && o.kind !== 'shape') continue;
      if (o.kind === 'tank' && (o.id === trap.ownerId || o.protect > 0)) continue;
      if (o.kind === 'tank' && trap.team >= 0 && o.team === trap.team) continue;
      const sep = separate(trap.x, trap.y, o.x, o.y, trap.r, o.r);
      if (!sep) continue;
      damage(world, o, trap.dmg * dt * 1.4, trap);
      trap.hp -= (o.kind === 'shape' ? o.hard : hardness(o)) * dt * 0.65;
      if ((world.tick + trap.id) % 8 === 0) pushEvent(world, 'hit', o.x, o.y, 1, trap.color);
      if (trap.hp <= 0) {
        trap.alive = false;
        break;
      }
    }
  }

  // Mild shape separation so the nest doesn't become one blob.
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s.alive) continue;
    if ((s.id + world.tick) % 2 !== 0) continue;
    hashQuery(h, s.x, s.y, s.r + 40, out);
    for (let k = 0; k < out.length; k++) {
      const o = out[k];
      if (o.kind !== 'shape' || !o.alive || o.id <= s.id) continue;
      const sep = separate(s.x, s.y, o.x, o.y, s.r * 0.92, o.r * 0.92);
      if (!sep) continue;
      s.x -= sep.nx * sep.pen * 0.25;
      s.y -= sep.ny * sep.pen * 0.25;
      o.x += sep.nx * sep.pen * 0.25;
      o.y += sep.ny * sep.pen * 0.25;
    }
  }
}

function compact(list, pool) {
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.alive) list[w++] = e;
    else if (pool) pool.push(e);
  }
  list.length = w;
}

function updateTrapShots(world, dt) {
  const bullets = world.bullets;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b.alive || b.kind !== 'trapshot') continue;
    b.life -= dt;
    b.settle -= dt;
    if (b.settle > 0) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    } else {
      const trap = world.trapPool.pop() || { kind: 'trap', hits: [] };
      if (trap.hits) trap.hits.length = 0;
      else trap.hits = [];
      trap.id = nid(world);
      trap.kind = 'trap';
      trap.alive = true;
      trap.settled = true;
      trap.ownerId = b.ownerId;
      trap.team = b.team;
      trap.x = b.x;
      trap.y = b.y;
      trap.vx = 0;
      trap.vy = 0;
      trap.r = b.r * 1.35;
      trap.dmg = b.dmg * 1.15;
      trap.hp = b.maxHp * 1.4;
      trap.maxHp = trap.hp;
      trap.life = b.trapHold || 12;
      trap.color = b.color;
      trap.rot = Math.random() * Math.PI;
      world.traps.push(trap);
      b.alive = false;
    }
    if (b.life <= 0 && b.alive) b.alive = false;
  }
  const traps = world.traps;
  let live = 0;
  for (let i = 0; i < traps.length; i++) {
    const t = traps[i];
    if (!t.alive) continue;
    t.life -= dt;
    t.rot += dt * 0.35;
    if (t.life <= 0) t.alive = false;
    else live++;
  }
  if (live > 160) {
    for (let i = 0; i < traps.length && live > 140; i++) {
      if (traps[i].alive && traps[i].life < 3) {
        traps[i].alive = false;
        live--;
      }
    }
  }
}

export function step(world, dt, inputs) {
  world.tick += 1;
  world.time += dt;
  if (!world.econ || (world.tick & 31) === 0) refreshEconomy(world);
  world._bounty = leaderId(world);

  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive) continue;
    if (t.bot) steer(world, t, dt);
    else applyHuman(t, inputs ? inputs.get(t.sid) : null);
    if (t.protect > 0) t.protect -= dt;
    t.timeAlive += dt;
    if (t.regenDelay > 0) t.regenDelay -= dt;
    else if (t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + regenRate(t) * dt);
    if (t.flash > 0) t.flash -= dt;
    accelerate(t, t.in.ax, t.in.ay, moveSpeed(t), dt);
    clampWorld(t, world, false);
    turnToward(t, t.aim, dt);
    updateGun(world, t, dt);
  }

  moveShapes(world, dt);
  moveDrones(world, dt);

  const bullets = world.bullets;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b.alive || b.kind === 'trapshot') continue;
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0 || b.x < -40 || b.y < -40 || b.x > world.width + 40 || b.y > world.height + 40) b.alive = false;
  }
  updateTrapShots(world, dt);

  const orbs = world.orbs;
  for (let i = 0; i < orbs.length; i++) {
    const o = orbs[i];
    if (!o.alive) continue;
    o.life -= dt;
    o.vx *= Math.exp(-1.6 * dt);
    o.vy *= Math.exp(-1.6 * dt);
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.life <= 0) o.alive = false;
  }

  buildHash(world);
  collide(world, dt);
  resolveDeaths(world);

  world.maintainT -= dt;
  if (world.maintainT <= 0) {
    world.maintainT = 0.5;
    maintainShapes(world);
    syncBotCount(world);
  }
  spawnDue(world);

  compact(world.tanks, null);
  compact(world.bullets, world.bulletPool);
  compact(world.shapes, null);
  compact(world.drones, world.dronePool);
  compact(world.traps, world.trapPool);
  compact(world.orbs, world.orbPool);

  // Dead tanks stay out. Shapes that died are removed; respawn comes from the queue.
  let sw = 0;
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) if (shapes[i].alive) shapes[sw++] = shapes[i];
  shapes.length = sw;
}

export function aliveHumans(world) {
  let n = 0;
  const list = world.tanks;
  for (let i = 0; i < list.length; i++) if (list[i].alive && !list[i].bot) n++;
  return n;
}
