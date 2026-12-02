import { COLORS, SHAPES } from '../config.js';
import { classByIndex, classIndex } from '../sim/classes.js';
import { blankTank, createWorld } from '../sim/world.js';
import { retune } from '../sim/stats.js';

const FORMS = ['square', 'triangle', 'pentagon', 'alpha', 'crag'];
const PERSONAS = ['farm', 'hunt', 'snipe', 'ram', 'swarm'];
const q = (n) => Math.round(n * 10) / 10;

const EV = { xp: 1, level: 2, break: 3, hit: 4, die: 5, class: 6, bounty: 7 };

function packStats(stats) {
  let n = 0;
  for (let i = 0; i < 8; i++) n |= (stats[i] & 7) << (i * 3);
  return n;
}

function unpackStats(n) {
  const s = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 8; i++) s[i] = (n >> (i * 3)) & 7;
  return s;
}

function flagsOf(t) {
  let f = 0;
  if (t.bot) f |= 1;
  if (t.autoFire) f |= 2;
  if (t.autoSpin) f |= 4;
  return f;
}

function near(x, y, centers, r2) {
  if (!centers.length) return true;
  for (let i = 0; i < centers.length; i++) {
    const c = centers[i];
    const dx = x - c.x;
    const dy = y - c.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

export function buildSnapshot(world, opts) {
  const centers = [];
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (t.alive && !t.bot) centers.push(t);
  }
  if (!centers.length) centers.push({ x: world.width / 2, y: world.height / 2 });
  const r2 = opts.full ? 1e14 : 1900 * 1900;
  const k = [];
  let maxId = 1;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (!t.alive) continue;
    maxId = Math.max(maxId, t.id);
    k.push([
      t.id,
      q(t.x),
      q(t.y),
      q(t.vx),
      q(t.vy),
      q(t.angle),
      q(t.hp),
      q(t.maxHp),
      t.level | 0,
      t.xp | 0,
      t.score | 0,
      classIndex(t.cls),
      t.team | 0,
      flagsOf(t),
      packStats(t.stats),
      Math.round(t.protect * 10),
      t.color | 0,
      t.kills | 0,
      Math.round(t.timeAlive * 10),
      t.points | 0,
      PERSONAS.indexOf(t.persona) < 0 ? 0 : PERSONAS.indexOf(t.persona),
      q(t.r),
      t.sid || '',
      t.name || '',
    ]);
  }
  const s = [];
  const shapes = world.shapes;
  for (let i = 0; i < shapes.length; i++) {
    const sh = shapes[i];
    if (!sh.alive) continue;
    if (sh.form !== 'crag' && !near(sh.x, sh.y, centers, r2)) continue;
    maxId = Math.max(maxId, sh.id);
    s.push([
      sh.id,
      Math.max(0, FORMS.indexOf(sh.form)),
      q(sh.x),
      q(sh.y),
      q(sh.vx),
      q(sh.vy),
      q(sh.rot),
      q(sh.hp),
      q(sh.maxHp),
      sh.seed | 0,
      sh.nest ? 1 : 0,
      q(sh.r),
    ]);
  }
  const pushMover = (list, out, extra) => {
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      if (!near(e.x, e.y, centers, r2)) continue;
      maxId = Math.max(maxId, e.id);
      out.push(extra(e));
    }
  };
  const b = [];
  pushMover(world.bullets, b, (e) => [
    e.id,
    q(e.x),
    q(e.y),
    q(e.vx),
    q(e.vy),
    q(e.r),
    q(e.dmg || 0),
    q(e.hp || 0),
    e.ownerId | 0,
    Math.round((e.life || 0) * 10),
    e.color | 0,
    e.team | 0,
    e.kind === 'trapshot' ? 1 : 0,
  ]);
  const d = [];
  pushMover(world.drones, d, (e) => [
    e.id,
    q(e.x),
    q(e.y),
    q(e.vx),
    q(e.vy),
    q(e.r),
    q(e.hp),
    q(e.maxHp || e.hp),
    e.ownerId | 0,
    e.color | 0,
    e.team | 0,
  ]);
  const p = [];
  pushMover(world.traps, p, (e) => [
    e.id,
    q(e.x),
    q(e.y),
    q(e.r),
    q(e.hp),
    q(e.maxHp || e.hp),
    Math.round((e.life || 0) * 10),
    e.ownerId | 0,
    e.color | 0,
    e.team | 0,
    q(e.rot || 0),
  ]);
  const o = [];
  const orbs = world.orbs;
  for (let i = 0; i < orbs.length; i++) {
    const e = orbs[i];
    if (!e.alive) continue;
    maxId = Math.max(maxId, e.id);
    o.push([e.id, q(e.x), q(e.y), q(e.vx), q(e.vy), q(e.r), e.xp | 0, Math.round(e.life * 10)]);
  }
  const ev = [];
  const raw = opts.events || [];
  for (let i = 0; i < raw.length && ev.length < 40; i++) {
    const e = raw[i];
    ev.push([EV[e.type] || 0, q(e.x), q(e.y), e.a | 0, e.b | 0]);
  }
  const dead = [];
  if (world.waiting) for (const sid of world.waiting) dead.push(sid);
  const ob = [];
  const notes = world.obitList || [];
  for (let i = 0; i < notes.length; i++) ob.push([notes[i].sid, notes[i].killer, notes[i].tank]);
  return {
    v: 1,
    t: world.tick,
    h: opts.hostSid,
    w: world.width,
    hh: world.height,
    full: opts.full ? 1 : 0,
    phase: opts.phase,
    mode: world.mode,
    red: world.teamScore[0] | 0,
    blue: world.teamScore[1] | 0,
    k,
    s,
    b,
    d,
    p,
    o,
    ev,
    dead,
    ob,
    nextId: Math.max(world.nextId, maxId + 1),
  };
}

export function restoreWorld(msg) {
  const world = createWorld(msg.mode === 'team' ? 'team' : 'ffa', { seed: false });
  world.width = msg.w || world.width;
  world.height = msg.hh || world.height;
  world.tick = msg.t | 0;
  world.time = (msg.t | 0) / 60;
  world.teamScore[0] = msg.red | 0;
  world.teamScore[1] = msg.blue | 0;
  world.nextId = msg.nextId || 1;
  const tanks = msg.k || [];
  for (let i = 0; i < tanks.length; i++) {
    const row = tanks[i];
    const t = blankTank(world, (row[13] & 1) === 1);
    t.id = row[0];
    t.x = row[1];
    t.y = row[2];
    t.vx = row[3];
    t.vy = row[4];
    t.angle = row[5];
    t.aim = row[5];
    t.hp = row[6];
    t.maxHp = row[7];
    t.level = row[8];
    t.xp = row[9];
    t.score = row[10];
    t.cls = classByIndex(row[11]);
    t.team = row[12];
    t.bot = (row[13] & 1) === 1;
    t.autoFire = (row[13] & 2) === 2;
    t.autoSpin = (row[13] & 4) === 4;
    t.stats = unpackStats(row[14] | 0);
    t.protect = (row[15] | 0) / 10;
    t.color = row[16] % COLORS.length;
    t.kills = row[17] | 0;
    t.timeAlive = (row[18] | 0) / 10;
    t.points = row[19] | 0;
    t.persona = PERSONAS[row[20]] || 'farm';
    t.r = row[21] || t.r;
    t.sid = row[22] || '';
    t.name = row[23] || (t.bot ? 'Marrow [BOT]' : 'Guest');
    t.homeX = t.x;
    t.homeY = t.y;
    retune(t);
    t.hp = row[6];
    t.maxHp = row[7];
    t.r = row[21] || t.r;
    if (t.bot) world.namesUsed.add(t.name.replace(/ \[BOT\]$/, ''));
    if (!t.bot && t.sid && t.team >= 0) world.teams.set(t.sid, t.team);
    world.tanks.push(t);
    world.nextId = Math.max(world.nextId, t.id + 1);
  }
  const shapes = msg.s || [];
  for (let i = 0; i < shapes.length; i++) {
    const row = shapes[i];
    const form = FORMS[row[1]] || 'square';
    world.shapes.push({
      id: row[0],
      kind: 'shape',
      form,
      x: row[2],
      y: row[3],
      vx: row[4],
      vy: row[5],
      rot: row[6],
      hp: row[7],
      maxHp: row[8],
      seed: row[9] | 0,
      nest: row[10] === 1,
      r: row[11],
      alive: true,
      spin: (SHAPES[form] && SHAPES[form].spin) || 0.2,
      driftT: 1,
      flash: 0,
      lastHit: 0,
      lastHitAt: -10,
      body: (SHAPES[form] && SHAPES[form].body) || 12,
      hard: (SHAPES[form] && SHAPES[form].hard) || 8,
      colorCode: 1,
    });
    world.nextId = Math.max(world.nextId, row[0] + 1);
  }
  const bullets = msg.b || [];
  for (let i = 0; i < bullets.length; i++) {
    const row = bullets[i];
    world.bullets.push({
      id: row[0],
      kind: row[12] === 1 ? 'trapshot' : 'bullet',
      alive: true,
      x: row[1],
      y: row[2],
      vx: row[3],
      vy: row[4],
      r: row[5],
      dmg: row[6],
      hp: row[7],
      maxHp: row[7],
      ownerId: row[8],
      life: (row[9] | 0) / 10,
      color: row[10] | 0,
      team: row[11] | 0,
      hits: [],
      settle: row[12] === 1 ? 0.2 : 0,
      trapHold: 12,
    });
    world.nextId = Math.max(world.nextId, row[0] + 1);
  }
  const drones = msg.d || [];
  for (let i = 0; i < drones.length; i++) {
    const row = drones[i];
    world.drones.push({
      id: row[0],
      kind: 'drone',
      alive: true,
      x: row[1],
      y: row[2],
      vx: row[3],
      vy: row[4],
      r: row[5],
      hp: row[6],
      maxHp: row[7],
      ownerId: row[8],
      color: row[9] | 0,
      team: row[10] | 0,
      dmg: 8,
      orbit: Math.random() * 6,
      index: i % 4,
      hits: [],
      flash: 0,
    });
    world.nextId = Math.max(world.nextId, row[0] + 1);
  }
  const traps = msg.p || [];
  for (let i = 0; i < traps.length; i++) {
    const row = traps[i];
    world.traps.push({
      id: row[0],
      kind: 'trap',
      alive: true,
      settled: true,
      x: row[1],
      y: row[2],
      r: row[3],
      hp: row[4],
      maxHp: row[5],
      life: (row[6] | 0) / 10,
      ownerId: row[7],
      color: row[8] | 0,
      team: row[9] | 0,
      rot: row[10] || 0,
      dmg: 10,
      hits: [],
    });
    world.nextId = Math.max(world.nextId, row[0] + 1);
  }
  const orbs = msg.o || [];
  for (let i = 0; i < orbs.length; i++) {
    const row = orbs[i];
    world.orbs.push({
      id: row[0],
      kind: 'orb',
      alive: true,
      x: row[1],
      y: row[2],
      vx: row[3],
      vy: row[4],
      r: row[5],
      xp: row[6] | 0,
      life: (row[7] | 0) / 10,
      color: 4,
    });
    world.nextId = Math.max(world.nextId, row[0] + 1);
  }
  const dead = msg.dead || [];
  for (let i = 0; i < dead.length; i++) world.waiting.add(dead[i]);
  const ob = msg.ob || [];
  for (let i = 0; i < ob.length; i++) {
    const note = { sid: ob[i][0], killer: ob[i][1] || 'the field', tank: ob[i][2] || '' };
    world.obituaries.set(note.sid, note);
    world.obitList.push(note);
  }
  world.maintainT = 0;
  return world;
}

export const EVENT_NAME = ['', 'xp', 'level', 'break', 'hit', 'die', 'class', 'bounty'];
