import { CLASSES, pendingChoices } from './classes.js';
import { SHAPES } from '../config.js';
import { assignClass, tryStat } from './stats.js';

/**
 * Stat order per class. Points dump into the first stat until it caps, then the next.
 * 0 regen, 1 max hp, 2 body, 3 bullet speed, 4 pen, 5 bullet damage, 6 reload, 7 move.
 */
const BUILD = {
  pebble: [6, 5, 4, 3, 1, 7, 0, 2],
  twinbore: [6, 4, 5, 3, 1, 7, 0, 2],
  quadline: [6, 4, 5, 3, 1, 7, 0, 2],
  volley: [5, 6, 4, 3, 1, 7, 0, 2],
  rearguard: [6, 4, 5, 7, 1, 3, 0, 2],
  pinwheel: [6, 4, 5, 1, 7, 3, 0, 2],
  longshot: [5, 3, 4, 1, 7, 0, 6, 2],
  spire: [5, 3, 4, 1, 0, 7, 6, 2],
  needle: [4, 3, 5, 1, 7, 0, 6, 2],
  staccato: [6, 5, 3, 4, 1, 7, 0, 2],
  hawkeye: [5, 4, 3, 1, 6, 7, 0, 2],
  scatter: [6, 4, 5, 3, 1, 7, 2, 0],
  widefan: [4, 6, 5, 3, 1, 7, 0, 2],
  gale: [4, 6, 3, 5, 1, 7, 0, 2],
  rasp: [6, 3, 4, 5, 1, 7, 0, 2],
  buzz: [6, 3, 4, 1, 7, 5, 0, 2],
  dronelet: [1, 5, 6, 0, 7, 4, 2, 3],
  colony: [1, 5, 0, 6, 7, 4, 2, 3],
  brood: [1, 5, 0, 7, 6, 2, 4, 3],
  snare: [1, 4, 5, 2, 0, 7, 6, 3],
  bramble: [2, 1, 4, 5, 0, 7, 6, 3],
  hulk: [2, 1, 0, 7],
  jugger: [2, 1, 0, 7],
  monolith: [2, 1, 0, 7],
  skid: [2, 7, 1, 0],
  ramjet: [7, 2, 1, 6, 0, 5],
};

const PERSONAS = ['farm', 'hunt', 'snipe', 'ram', 'swarm'];

export function rollPersona() {
  return PERSONAS[(Math.random() * PERSONAS.length) | 0];
}

function optionScore(persona, id) {
  const c = CLASSES[id];
  if (persona === 'ram') return c.body * 4 + c.speed;
  if (persona === 'snipe') return c.fov * 5 + (c.barrels[0] ? c.barrels[0].bs : 0);
  if (persona === 'swarm') {
    return c.drones * 2 + (c.barrels.some((b) => b.trap) ? 4 : 0);
  }
  if (persona === 'farm') return c.reload + c.barrels.length * 0.35;
  return (c.barrels[0] ? c.barrels[0].bd : 0) + c.reload * 0.25 + (c.body > 2 ? -0.5 : 0.4);
}

export function pickClassId(tank) {
  const options = pendingChoices(tank);
  if (!options.length) return null;
  if (Math.random() < 0.22) return options[(Math.random() * options.length) | 0];
  let best = options[0];
  let score = -1e9;
  for (let i = 0; i < options.length; i++) {
    const s = optionScore(tank.persona, options[i]);
    if (s > score) {
      score = s;
      best = options[i];
    }
  }
  return best;
}

/** Spend points and take class upgrades. Returns true when the class changed. */
export function autoProgress(tank) {
  let changed = false;
  for (let n = 0; n < 4; n++) {
    const id = pickClassId(tank);
    if (!id) break;
    if (assignClass(tank, id)) changed = true;
  }
  const order = BUILD[tank.cls] || BUILD.pebble;
  let guard = 0;
  while (tank.points > 0 && guard++ < 50) {
    let spent = false;
    for (let i = 0; i < order.length; i++) {
      if (tryStat(tank, order[i])) {
        spent = true;
        break;
      }
    }
    if (!spent) break;
  }
  return changed;
}

function findTank(world, id) {
  if (!id) return null;
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) if (tanks[i].id === id && tanks[i].alive) return tanks[i];
  return null;
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function sameSide(a, b) {
  return a.team >= 0 && a.team === b.team;
}

function styleOf(bot) {
  if (bot.persona === 'farm') return 'farmer';
  if (bot.persona === 'snipe') return 'cautious';
  return 'aggressive';
}

/** About half a desktop view. A tank inside this is on the bot's screen. */
const SCREEN = 980;

function nursery(bot) {
  return bot.level <= 4 && dist2(bot.x, bot.y, bot.homeX, bot.homeY) < 1100 * 1100;
}

function engageRange(bot) {
  const style = styleOf(bot);
  if (style === 'aggressive') return SCREEN;
  if (style === 'cautious') return 860;
  return nursery(bot) ? 280 : 460;
}

function canChase(world, bot, other) {
  if (!other.alive || other.id === bot.id || sameSide(bot, other)) return false;
  if (!other.bot && other.safeFrom === bot.id && world.time < (other.safeUntil || 0)) return false;
  if (!retaliating(world, bot, other)) {
    if (other.level < 6 && bot.level > other.level + 4) return false;
    if (bot.level + 5 < other.level) return false;
  }
  return true;
}

function worthFighting(world, bot, other) {
  if (!other.alive || other.id === bot.id || other.protect > 0) return false;
  if (sameSide(bot, other)) return false;
  if (!other.bot && other.safeFrom === bot.id && world.time < (other.safeUntil || 0)) return false;
  if (retaliating(world, bot, other)) return true;
  // A much stronger bot leaves a new tank alone unless that tank just shot it.
  if (other.level < 6 && bot.level > other.level + 4) return false;
  if (bot.level + 5 < other.level) return false;
  return true;
}
function retaliating(world, bot, other) {
  if (other.id !== bot.lastHit || world.time - bot.lastHitAt > 4) return false;
  return true;
}

function wantsShape(bot, shape) {
  if (!shape.alive) return false;
  if (shape.form === 'crag' && (bot.level < 26 || bot.hp < bot.maxHp * 0.55)) return false;
  if (shape.form === 'alpha' && bot.level < 10) return false;
  return true;
}

/**
 * Plans a short intent: where to go, where to look, whether to fire.
 * Dodge is handled every tick in `steer`.
 */
export function plan(world, bot) {
  const ai = bot.ai;
  const cls = CLASSES[bot.cls];
  const ram = cls.body >= 2 && cls.barrels.length <= 1 && (cls.barrels[0]?.a === Math.PI || cls.barrels.length === 0);
  const sniper = cls.fov >= 1.15;
  const style = styleOf(bot);
  const fightR = engageRange(bot);
  const econ = world.econ;
  const hunter = !!(econ && econ.hunters && econ.hunters.indexOf(bot.id) >= 0);
  const seeking = !!(econ && econ.seekers && econ.seekers.indexOf(bot.id) >= 0 && !hunter);
  const focusId = hunter && econ && econ.bountyId ? econ.bountyId : seeking ? econ.seekerTarget : 0;
  let threat = null;
  let threatD = 1e18;
  const tanks = world.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const o = tanks[i];
    if (!worthFighting(world, bot, o)) continue;
    const d = dist2(bot.x, bot.y, o.x, o.y);
    if (focusId && o.id !== focusId && !retaliating(world, bot, o) && d > 280 * 280) continue;
    if (d < threatD && d <= fightR * fightR) {
      threatD = d;
      threat = o;
    }
  }
  const resting = ai.restUntil && world.time < ai.restUntil;
  if (resting && !(threat && threatD <= 420 * 420)) {
    threat = null;
  }

  if (world.time > (ai.errAt || 0)) {
    const wobble = style === 'farmer' ? 0.18 : style === 'cautious' ? 0.12 : 0.07;
    ai.aimErr = (Math.random() - 0.5) * wobble;
    ai.errAt = world.time + 0.45 + Math.random() * 0.3;
  }

  const hurtLine = ram ? 0.24 : style === 'cautious' ? 0.5 : style === 'farmer' ? 0.32 : 0.36;
  let cooled = false;
  const still = (inRange) => {
    if (!inRange || cooled) return !cooled;
    if (!ai.fightStart) ai.fightStart = world.time;
    if (world.time - ai.fightStart > 8) {
      ai.fightStart = 0;
      ai.restUntil = world.time + 14;
      cooled = true;
      return false;
    }
    return true;
  };
  if (threat && threatD <= fightR * fightR && bot.hp < bot.maxHp * hurtLine) {
    ai.mode = 'flee';
    ai.tx = bot.x + (bot.x - threat.x) * 1.2;
    ai.ty = bot.y + (bot.y - threat.y) * 1.2;
    aimAt(bot, threat, ram);
    ai.shoot = !ram && threatD < fightR * fightR && otherReady(world, bot, threat) && openingVolley(ai, threat, world);
    if (still(true)) return;
  }

  if (threat && threatD <= fightR * fightR) {
    ai.mode = 'hunt';
    const d = Math.sqrt(threatD) || 1;
    const hold = ram ? bot.r * 0.2 : style === 'cautious' ? 620 : sniper ? 560 : cls.drones ? 420 : 340;
    const nx = (threat.x - bot.x) / d;
    const ny = (threat.y - bot.y) / d;
    const strafe = ai.strafe > 0 ? 1 : -1;
    const side = style === 'cautious' ? 220 : 140;
    ai.tx = threat.x - nx * hold + -ny * strafe * side;
    ai.ty = threat.y - ny * hold + nx * strafe * side;
    aimAt(bot, threat, ram);
    ai.shoot = otherReady(world, bot, threat) && openingVolley(ai, threat, world);
    if (still(true)) return;
  }

  if (threat && style === 'aggressive') {
    ai.mode = 'hunt';
    ai.tx = threat.x;
    ai.ty = threat.y;
    aimAt(bot, threat, ram);
    ai.shoot = false;
    if (still(false)) return;
  }

  const bounty = findTank(world, world.econ && world.econ.bountyId);
  const quarry = (hunter && bounty) || (seeking ? findTank(world, world.econ.seekerTarget) : null);
  if (quarry && quarry.id !== bot.id && canChase(world, bot, quarry)) {
    ai.mode = 'hunt';
    const d = Math.sqrt(dist2(bot.x, bot.y, quarry.x, quarry.y)) || 1;
    if (style === 'cautious' && d < 900) {
      const nx = (quarry.x - bot.x) / d;
      const ny = (quarry.y - bot.y) / d;
      const strafe = ai.strafe > 0 ? 1 : -1;
      ai.tx = quarry.x - nx * 640 + -ny * strafe * 200;
      ai.ty = quarry.y - ny * 640 + nx * strafe * 200;
    } else {
      ai.tx = quarry.x;
      ai.ty = quarry.y;
    }
    aimAt(bot, quarry, ram);
    ai.shoot = d < fightR && otherReady(world, bot, quarry) && openingVolley(ai, quarry, world);
    if (bot.hp < bot.maxHp * hurtLine) {
      ai.tx = bot.x + (bot.x - quarry.x);
      ai.ty = bot.y + (bot.y - quarry.y);
      ai.mode = 'flee';
    }
    if (!resting && !cooled && still(d < fightR)) return;
  }

  ai.fightStart = 0;
  let best = null;
  let bestScore = -1e18;
  const shapes = world.shapes;
  const homeBias = bot.level >= 22 ? 1 : 0;
  const cx = world.width * 0.5;
  const cy = world.height * 0.5;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!wantsShape(bot, s)) continue;
    const d2 = dist2(bot.x, bot.y, s.x, s.y);
    if (d2 > 2200 * 2200) continue;
    const def = SHAPES[s.form];
    let score = (def.xp * 80) / (Math.sqrt(d2) + 40) - s.hp * 0.02;
    if (homeBias && s.nest) score += 1.4;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }

  if (!best) {
    ai.mode = 'roam';
    if (world.time > ai.roamUntil) {
      const ang = Math.random() * Math.PI * 2;
      const rad = bot.level >= 22 ? 900 : 1600 + Math.random() * 1800;
      const ox = bot.level >= 22 ? cx : bot.homeX;
      const oy = bot.level >= 22 ? cy : bot.homeY;
      ai.tx = ox + Math.cos(ang) * rad;
      ai.ty = oy + Math.sin(ang) * rad;
      ai.roamUntil = world.time + 2.5 + Math.random() * 2;
    }
    ai.aimX = ai.tx;
    ai.aimY = ai.ty;
    ai.shoot = false;
    return;
  }

  ai.mode = 'farm';
  const dx = best.x - bot.x;
  const dy = best.y - bot.y;
  const d = Math.hypot(dx, dy) || 1;
  const gap = ram ? 0 : bot.r + best.r + (sniper ? 280 : 90);
  ai.tx = best.x - (dx / d) * gap;
  ai.ty = best.y - (dy / d) * gap;
  ai.aimX = best.x;
  ai.aimY = best.y;
  ai.shoot = d < (sniper ? 1100 : 640);
}

function otherReady(world, bot, other) {
  if (!other.bot && other.timeAlive < 20) return false;
  return worthFighting(world, bot, other);
}

function openingVolley(ai, target, world) {
  if (ai.volleyId !== target.id) {
    ai.volleyId = target.id;
    ai.windup = world.time + 0.4;
  }
  return world.time >= ai.windup;
}

function aimAt(bot, target, ram) {
  const ai = bot.ai;
  const lead = ram ? 0 : 0.28;
  const ax = target.x + target.vx * lead - bot.x;
  const ay = target.y + target.vy * lead - bot.y;
  const ang = Math.atan2(ay, ax) + (ai.aimErr || 0);
  const dist = Math.hypot(ax, ay) || 1;
  ai.aimX = bot.x + Math.cos(ang) * dist;
  ai.aimY = bot.y + Math.sin(ang) * dist;
}

function bulletThreat(world, bot) {
  const bullets = world.bullets;
  let best = null;
  let bestT = 0.42;
  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (!b.alive || b.ownerId === bot.id) continue;
    if (bot.team >= 0 && b.team === bot.team) continue;
    const dx = b.x - bot.x;
    const dy = b.y - bot.y;
    if (dx * dx + dy * dy > 380 * 380) continue;
    const vx = b.vx - bot.vx;
    const vy = b.vy - bot.vy;
    const vv = vx * vx + vy * vy;
    if (vv < 40) continue;
    const t = -(dx * vx + dy * vy) / vv;
    if (t < 0 || t > bestT) continue;
    const cx = dx + vx * t;
    const cy = dy + vy * t;
    if (cx * cx + cy * cy > (bot.r + b.r + 18) * (bot.r + b.r + 18)) continue;
    bestT = t;
    best = b;
  }
  return best;
}

/** Applies the current plan, plus an immediate dodge when a shot will land. */
export function steer(world, bot, dt) {
  const ai = bot.ai;
  if ((world.tick + bot.id) % 5 === 0) plan(world, bot);
  if (ai.strafeT > 0) ai.strafeT -= dt;
  else {
    ai.strafe = -ai.strafe || 1;
    ai.strafeT = 0.8 + Math.random() * 0.8;
  }

  const shot = bulletThreat(world, bot);
  if (shot && ai.mode !== 'flee' && (world.tick + bot.id) % 3 !== 0) {
    const px = -shot.vy;
    const py = shot.vx;
    const pl = Math.hypot(px, py) || 1;
    const sign = ai.strafe > 0 ? 1 : -1;
    ai.dodgeT = 0.22;
    ai.dx = (px / pl) * sign;
    ai.dy = (py / pl) * sign;
  }

  let ax;
  let ay;
  if (ai.dodgeT > 0) {
    ai.dodgeT -= dt;
    ax = ai.dx;
    ay = ai.dy;
  } else {
    ax = ai.tx - bot.x;
    ay = ai.ty - bot.y;
    const homeDx = bot.x - bot.homeX;
    const homeDy = bot.y - bot.homeY;
    const leash = bot.level >= 16 ? 2200 : bot.level >= 10 ? 1400 : 900;
    const hd = Math.hypot(homeDx, homeDy);
    if (hd > leash && ai.mode !== 'hunt') {
      ax -= homeDx * 0.8;
      ay -= homeDy * 0.8;
    }
  }

  bot.in.ax = ax;
  bot.in.ay = ay;
  const adx = ai.aimX - bot.x;
  const ady = ai.aimY - bot.y;
  if (adx * adx + ady * ady > 16) bot.aim = Math.atan2(ady, adx);
  const align = Math.abs(wrap(bot.aim - bot.angle));
  const cls = CLASSES[bot.cls];
  const loose = cls.barrels.length >= 3 || cls.reload >= 2 ? 0.7 : 0.28;
  const ram = cls.body >= 2 && cls.drones === 0 && cls.barrels.every((b) => b.a === Math.PI || cls.barrels.length === 0);
  bot.in.shoot = !!ai.shoot && (ram || cls.drones > 0 || align < loose || ai.mode === 'flee');
  bot.autoFire = false;
  bot.autoSpin = false;
}

function wrap(d) {
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
