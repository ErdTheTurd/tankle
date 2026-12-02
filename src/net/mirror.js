import { CLASS_IDS } from '../sim/classes.js';
import { moveSpeed } from '../sim/stats.js';
import { predictMotion } from '../sim/world.js';
import { NET } from './config.js';
import { restoreWorld, EVENT_NAME } from './snapshot.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function wrap(d) {
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function stripRaw(raw, gone) {
  if (!raw) return;
  if (raw.k) raw.k = raw.k.filter((row) => !gone.has(row[22]));
  if (raw.dead) raw.dead = raw.dead.filter((sid) => !gone.has(sid));
  if (raw.ob) raw.ob = raw.ob.filter((row) => !gone.has(row[0]));
}

/**
 * Clients draw the newest snapshot's entity set and only interpolate positions.
 * Keeping ghosts from older frames is what makes tanks blink.
 */
export class Mirror {
  constructor(sid) {
    this.sid = sid;
    this.frames = [];
    this.pred = null;
    this.events = [];
    this.mode = 'ffa';
    this.teamScore = [0, 0];
    this.width = 12000;
    this.height = 12000;
    this.phase = 'lobby';
    this.obit = new Map();
    this.view = {
      tanks: [],
      bullets: [],
      shapes: [],
      drones: [],
      traps: [],
      orbs: [],
      mode: 'ffa',
      teamScore: [0, 0],
      width: 12000,
      height: 12000,
    };
  }

  hasFrame() {
    return this.frames.length > 0;
  }

  dropSids(sids) {
    if (!sids || !sids.length) return;
    const gone = new Set(sids);
    for (let f = 0; f < this.frames.length; f++) {
      const frame = this.frames[f];
      for (const [id, row] of frame.tanks) {
        if (gone.has(row[22])) frame.tanks.delete(id);
      }
      stripRaw(frame.raw, gone);
    }
    stripRaw(this.checkpoint, gone);
  }

  apply(msg, now) {
    if (!msg || msg.v !== 1) return;
    if (msg.w) this.width = msg.w;
    if (msg.hh) this.height = msg.hh;
    if (msg.mode) this.mode = msg.mode;
    this.teamScore = [msg.red | 0, msg.blue | 0];
    if (msg.phase) this.phase = msg.phase;
    const ob = msg.ob || [];
    for (let i = 0; i < ob.length; i++) {
      this.obit.set(ob[i][0], { killer: ob[i][1] || 'the field', tank: ob[i][2] || '' });
    }
    if (msg.full) this.checkpoint = msg;
    const tanks = new Map();
    const list = msg.k || [];
    for (let i = 0; i < list.length; i++) tanks.set(list[i][0], list[i]);
    const bullets = new Map();
    const bs = msg.b || [];
    for (let i = 0; i < bs.length; i++) bullets.set(bs[i][0], bs[i]);
    const shapes = new Map();
    const ss = msg.s || [];
    for (let i = 0; i < ss.length; i++) shapes.set(ss[i][0], ss[i]);
    const drones = new Map();
    const ds = msg.d || [];
    for (let i = 0; i < ds.length; i++) drones.set(ds[i][0], ds[i]);
    const traps = new Map();
    const ps = msg.p || [];
    for (let i = 0; i < ps.length; i++) traps.set(ps[i][0], ps[i]);
    const orbs = new Map();
    const os = msg.o || [];
    for (let i = 0; i < os.length; i++) orbs.set(os[i][0], os[i]);
    this.frames.push({ at: now, tanks, bullets, shapes, drones, traps, orbs, raw: msg });
    if (this.frames.length > 5) this.frames.shift();
    const ev = msg.ev || [];
    for (let i = 0; i < ev.length; i++) {
      this.events.push({ type: EVENT_NAME[ev[i][0]] || 'hit', x: ev[i][1], y: ev[i][2], a: ev[i][3], b: ev[i][4] });
    }
    if (this.events.length > 80) this.events.splice(0, this.events.length - 80);
    this.reconcile(tanks);
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  toWorld() {
    const raw = this.checkpoint || (this.frames.length ? this.frames[this.frames.length - 1].raw : null);
    if (!raw) return null;
    return restoreWorld(raw);
  }

  localRow(frame) {
    for (const row of frame.tanks.values()) if (row[22] === this.sid) return row;
    return null;
  }

  reconcile(tanks) {
    const row = this.localRow({ tanks });
    if (!row) {
      this.pred = null;
      return;
    }
    const tx = row[1] + row[3] * NET.snapLead;
    const ty = row[2] + row[4] * NET.snapLead;
    if (!this.pred || this.pred.id !== row[0]) {
      this.pred = { id: row[0], x: tx, y: ty, vx: row[3], vy: row[4], angle: row[5] };
      return;
    }
    const dx = tx - this.pred.x;
    const dy = ty - this.pred.y;
    if (dx * dx + dy * dy > NET.snapDist * NET.snapDist) {
      this.pred.x = tx;
      this.pred.y = ty;
      this.pred.vx = row[3];
      this.pred.vy = row[4];
    } else {
      this.pred.x += dx * 0.35;
      this.pred.y += dy * 0.35;
      this.pred.vx += (row[3] - this.pred.vx) * 0.35;
      this.pred.vy += (row[4] - this.pred.vy) * 0.35;
    }
  }

  build(now, dt, input) {
    if (!this.frames.length) return null;
    const latest = this.frames[this.frames.length - 1];
    const { a, b, f } = this.bracket(now - NET.interpMs);
    const view = this.view;
    view.mode = this.mode;
    view.teamScore = this.teamScore;
    view.width = this.width;
    view.height = this.height;
    view.tanks.length = 0;
    for (const row of latest.tanks.values()) {
      const id = row[0];
      const older = a.tanks.get(id);
      const newer = b.tanks.get(id) || row;
      const mine = row[22] === this.sid;
      let x;
      let y;
      let vx;
      let vy;
      let angle = newer[5];
      if (mine) {
        if (!this.pred) this.pred = { id, x: row[1], y: row[2], vx: row[3], vy: row[4], angle: row[5] };
        const speed = moveSpeed({ cls: classId(row[11]), stats: this.statBuf(row[14]) });
        predictMotion(this.pred, input.ax, input.ay, speed, dt, this.width, this.height);
        const aim = Math.atan2(input.aimY - this.pred.y, input.aimX - this.pred.x);
        if (input.autoSpin) this.pred.angle += 2.35 * dt;
        else this.pred.angle += wrap(aim - this.pred.angle) * Math.min(1, 26 * dt);
        x = this.pred.x;
        y = this.pred.y;
        vx = this.pred.vx;
        vy = this.pred.vy;
        angle = this.pred.angle;
      } else {
        x = older ? lerp(older[1], newer[1], f) : newer[1];
        y = older ? lerp(older[2], newer[2], f) : newer[2];
        vx = newer[3];
        vy = newer[4];
        angle = older ? newer[5] + wrap(older[5] - newer[5]) * (1 - f) : newer[5];
      }
      view.tanks.push({
        id,
        x,
        y,
        vx,
        vy,
        angle,
        hp: row[6],
        maxHp: row[7],
        level: row[8],
        xp: row[9],
        score: row[10],
        cls: classId(row[11]),
        team: row[12],
        bot: (row[13] & 1) === 1,
        protect: (row[15] | 0) / 10,
        color: row[16] | 0,
        kills: row[17] | 0,
        timeAlive: (row[18] | 0) / 10,
        points: row[19] | 0,
        r: row[21],
        sid: row[22],
        name: row[23],
        stats: unpackQuick(row[14]),
        alive: true,
        flash: 0,
      });
    }
    fill(view.bullets, latest.bullets, a.bullets, b.bullets, f, 1, (row, x, y) => ({
      id: row[0],
      x,
      y,
      vx: row[3],
      vy: row[4],
      r: row[5],
      color: row[10] | 0,
      alive: true,
    }));
    fill(view.shapes, latest.shapes, a.shapes, b.shapes, f, 2, (row, x, y) => ({
      id: row[0],
      form: formId(row[1]),
      x,
      y,
      rot: row[6],
      hp: row[7],
      maxHp: row[8],
      seed: row[9] | 0,
      nest: row[10] === 1,
      r: row[11],
      alive: true,
      flash: 0,
    }));
    fill(view.drones, latest.drones, a.drones, b.drones, f, 1, (row, x, y) => ({
      id: row[0],
      x,
      y,
      vx: row[3],
      vy: row[4],
      r: row[5],
      color: row[9] | 0,
      alive: true,
    }));
    fill(view.traps, latest.traps, a.traps, b.traps, f, 1, (row, x, y) => ({
      id: row[0],
      x,
      y,
      r: row[3],
      rot: row[10] || 0,
      color: row[8] | 0,
      alive: true,
    }));
    fill(view.orbs, latest.orbs, a.orbs, b.orbs, f, 1, (row, x, y) => ({
      id: row[0],
      x,
      y,
      r: row[5],
      alive: true,
    }));
    return view;
  }

  statBuf(n) {
    const s = this._stats || (this._stats = [0, 0, 0, 0, 0, 0, 0, 0]);
    s[0] = n & 7;
    s[1] = (n >> 3) & 7;
    s[2] = (n >> 6) & 7;
    s[3] = (n >> 9) & 7;
    s[4] = (n >> 12) & 7;
    s[5] = (n >> 15) & 7;
    s[6] = (n >> 18) & 7;
    s[7] = (n >> 21) & 7;
    return s;
  }

  bracket(rt) {
    const fr = this.frames;
    if (rt <= fr[0].at) return { a: fr[0], b: fr[0], f: 0 };
    for (let i = fr.length - 2; i >= 0; i--) {
      if (fr[i].at <= rt) {
        const span = fr[i + 1].at - fr[i].at || 1;
        return { a: fr[i], b: fr[i + 1], f: Math.max(0, Math.min(1, (rt - fr[i].at) / span)) };
      }
    }
    const last = fr[fr.length - 1];
    return { a: last, b: last, f: 0 };
  }
}

function classId(index) {
  return CLASS_IDS[index] || 'pebble';
}

const FORMS = ['square', 'triangle', 'pentagon', 'alpha', 'crag'];
function formId(i) {
  return FORMS[i] || 'square';
}

function unpackQuick(n) {
  return [
    n & 7,
    (n >> 3) & 7,
    (n >> 6) & 7,
    (n >> 9) & 7,
    (n >> 12) & 7,
    (n >> 15) & 7,
    (n >> 18) & 7,
    (n >> 21) & 7,
  ];
}

function fill(dest, latest, mapA, mapB, f, xi, make) {
  dest.length = 0;
  for (const row of latest.values()) {
    const id = row[0];
    const nb = mapB.get(id) || row;
    const na = mapA.get(id);
    const x = na ? lerp(na[xi], nb[xi], f) : nb[xi];
    const y = na ? lerp(na[xi + 1], nb[xi + 1], f) : nb[xi + 1];
    dest.push(make(row, x, y));
  }
}
