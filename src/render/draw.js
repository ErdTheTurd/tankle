import { COLORS, NEST_R, PAL, STATS, WORLD_H, WORLD_W } from '../config.js';
import { CLASS_IDS, CLASSES } from '../sim/classes.js';
import { viewHeight, xpNeeded } from '../sim/stats.js';
import { barrelSprite, bodySprite, shade, shapeSprite } from './sprites.js';

const parts = [];
const texts = [];
const kicks = new Map();
let shake = 0;
let selfHp = -1;

function pushPart(p) {
  if (parts.length > 150) parts.shift();
  parts.push(p);
}

export function resetFx() {
  parts.length = 0;
  texts.length = 0;
  kicks.clear();
  shake = 0;
  selfHp = -1;
}

export function burst(x, y, color, n, speed, sides) {
  for (let i = 0; i < n && parts.length < 150; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.8);
    pushPart({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.35 + Math.random() * 0.28,
      max: 0.55,
      r: 4 + Math.random() * 5,
      color,
      sides: sides || 4,
      rot: Math.random() * 6,
    });
  }
}

function floatText(x, y, text, big) {
  texts.push({ x, y, text, life: big ? 1.15 : 0.8, max: big ? 1.15 : 0.8, big: !!big });
  if (texts.length > 24) texts.shift();
}

export function consumeEvents(events, reduce, selfId) {
  if (!events) return;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const type = e.type || e[0];
    const x = e.x != null ? e.x : e[1];
    const y = e.y != null ? e.y : e[2];
    const a = e.a != null ? e.a : e[3];
    const b = e.b != null ? e.b : e[4];
    if (type === 'xp' || type === 1) {
      if (!reduce) floatText(x, y, '+' + (a | 0), false);
    } else if (type === 'level' || type === 2) {
      floatText(x, y - 36, 'Level ' + a, true);
      if (b === selfId && !reduce) shake = Math.min(7, shake + 3);
    } else if (type === 'break' || type === 3) {
      if (!reduce) burst(x, y, '#e2b043', Math.min(8, a || 4), 140, 4);
    } else if (type === 'hit' || type === 4) {
      if (!reduce && Math.random() < 0.45) burst(x, y, '#f7f1e6', 2, 70, 3);
    } else if (type === 'die' || type === 5) {
      if (!reduce) burst(x, y, '#d15a49', 10, 180, 3);
      if (!reduce) shake = Math.min(8, shake + 4);
    } else if (type === 'class' || type === 6) {
      const id = CLASS_IDS[a] || '';
      floatText(x, y - 48, (CLASSES[id] && CLASSES[id].name) || 'New gun', true);
    } else if (type === 'bounty' || type === 7) {
      floatText(x, y - 60, 'Bounty', true);
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawSprite(ctx, img, x, y, diameter, rot) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(img, -diameter / 2, -diameter / 2, diameter, diameter);
  ctx.restore();
}

export function makeCamera(w, h) {
  return { x: WORLD_W / 2, y: WORLD_H / 2, scale: 1, w, h, angle: 0 };
}

export function updateCamera(cam, focus, dt, reduce) {
  const vh = focus ? viewHeight(focus) : 1120;
  const target = cam.h / vh;
  if (reduce) {
    cam.x = focus ? focus.x : cam.x;
    cam.y = focus ? focus.y : cam.y;
    cam.scale = target;
  } else {
    const k = 1 - Math.exp(-10 * dt);
    if (focus) {
      cam.x += (focus.x - cam.x) * k;
      cam.y += (focus.y - cam.y) * k;
    }
    cam.scale += (target - cam.scale) * k;
  }
  cam.angle = focus ? focus.angle : 0;
  if (shake > 0.15 && !reduce) {
    cam.x += (Math.random() - 0.5) * shake;
    cam.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-7 * dt);
  } else shake = 0;
}

function onScreen(cam, x, y, r) {
  const hw = cam.w / 2 / cam.scale + r + 40;
  const hh = cam.h / 2 / cam.scale + r + 40;
  return Math.abs(x - cam.x) < hw && Math.abs(y - cam.y) < hh;
}

function sxOf(cam, x) {
  return (x - cam.x) * cam.scale + cam.w / 2;
}
function syOf(cam, y) {
  return (y - cam.y) * cam.scale + cam.h / 2;
}

export function render(ctx, view, cam, dt, ui) {
  const w = cam.w;
  const h = cam.h;
  const reduce = ui.reduce;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = PAL.paper;
  ctx.fillRect(0, 0, w, h);
  drawGrid(ctx, cam);
  drawNest(ctx, cam, reduce);
  drawBorder(ctx, cam);

  const scale = cam.scale;
  if (view) {
    const shapes = view.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      if (!onScreen(cam, s.x, s.y, s.r)) continue;
      const img = shapeSprite(s.form, s.seed || 0);
      const d = s.r * (160 / 58) * scale;
      drawSprite(ctx, img, sxOf(cam, s.x), syOf(cam, s.y), d, s.rot || 0);
      if (s.flash > 0.01) flashDisc(ctx, sxOf(cam, s.x), syOf(cam, s.y), s.r * scale, s.flash);
      if (s.hp < s.maxHp * 0.995) bar(ctx, sxOf(cam, s.x), syOf(cam, s.y) + s.r * scale + 8, s.r * scale * 1.4, s.hp / s.maxHp);
      if (s.form === 'crag') tag(ctx, sxOf(cam, s.x), syOf(cam, s.y) + s.r * scale + 18, 'Crag', false);
    }

    const traps = view.traps || [];
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      if (!onScreen(cam, t.x, t.y, t.r)) continue;
      drawTrap(ctx, sxOf(cam, t.x), syOf(cam, t.y), t.r * scale, t.rot || 0, COLORS[t.color] || COLORS[0]);
    }

    const orbs = view.orbs || [];
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      if (!onScreen(cam, o.x, o.y, o.r)) continue;
      const img = shapeSprite('alpha', 1);
      drawSprite(ctx, img, sxOf(cam, o.x), syOf(cam, o.y), o.r * (160 / 58) * scale, 0);
    }

    const bullets = view.bullets;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!onScreen(cam, b.x, b.y, b.r + 20)) continue;
      const col = COLORS[b.color] || COLORS[0];
      const px = sxOf(cam, b.x);
      const py = syOf(cam, b.y);
      if (!reduce) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = Math.max(2, b.r * scale * 0.85);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - b.vx * 0.04 * scale, py - b.vy * 0.04 * scale);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const img = bodySprite(col, (b.id || 0) & 3, 0);
      drawSprite(ctx, img, px, py, b.r * (160 / 58) * scale, 0);
    }

    const drones = view.drones || [];
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      if (!onScreen(cam, d.x, d.y, d.r)) continue;
      drawDrone(ctx, sxOf(cam, d.x), syOf(cam, d.y), d.r * scale, Math.atan2(d.vy || 0, d.vx || 1), COLORS[d.color] || COLORS[0]);
    }

    const tanks = view.tanks;
    const leader = leaderOf(tanks);
    for (let i = 0; i < tanks.length; i++) {
      const t = tanks[i];
      if (!t.alive && t.alive != null) continue;
      if (!onScreen(cam, t.x, t.y, t.r + 30)) continue;
      drawTank(ctx, cam, t, scale, reduce, dt);
      const px = sxOf(cam, t.x);
      const py = syOf(cam, t.y);
      if (t.protect > 0) {
        ctx.save();
        ctx.strokeStyle = PAL.ink;
        ctx.lineWidth = 2;
        ctx.setLineDash(reduce ? [5, 5] : [6, 5]);
        ctx.beginPath();
        ctx.arc(px, py, t.r * scale + 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const hurt = t.hp < t.maxHp * 0.995 || t.id === ui.selfId;
      if (hurt) bar(ctx, px, py + t.r * scale + 10, Math.max(36, t.r * scale * 1.7), t.hp / Math.max(1, t.maxHp));
      tag(ctx, px, py - t.r * scale - 26, t.name, t.id === ui.selfId);
      if (leader && t.id === leader && t.score > 400) {
        ribbon(ctx, px, py - t.r * scale - 34);
      }
    }
  }

  stepFx(ctx, cam, dt, reduce);
  if (view && ui.self) noteSelf(ui.self, reduce);
  drawHud(ctx, view, cam, ui);
}

function noteSelf(self, reduce) {
  if (selfHp >= 0 && self.hp < selfHp - 4 && !reduce) shake = Math.min(8, shake + Math.min(5, (selfHp - self.hp) * 0.15));
  selfHp = self.hp;
}

function leaderOf(tanks) {
  let best = 0;
  let score = 0;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (t.score > score) {
      score = t.score;
      best = t.id;
    }
  }
  return score > 400 ? best : 0;
}

function drawTank(ctx, cam, t, scale, reduce, dt) {
  const cls = CLASSES[t.cls] || CLASSES.pebble;
  const col = COLORS[t.color] || COLORS[0];
  const px = sxOf(cam, t.x);
  const py = syOf(cam, t.y);
  let kick = kicks.get(t.id) || 0;
  if (!reduce) {
    kick *= Math.exp(-10 * dt);
    kicks.set(t.id, kick);
  } else kick = 0;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(t.angle || 0);
  const gun = barrelSprite(col);
  const barrels = cls.barrels || [];
  const rpx = t.r * scale;
  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    ctx.save();
    ctx.rotate(b.a || 0);
    const len = b.len * scale;
    const wid = Math.max(4, b.wid * scale * 0.85);
    const off = (b.off || 0) * rpx * 0.85;
    const back = kick * 10 * scale;
    ctx.drawImage(gun, rpx * 0.25 - back, off - wid / 2, len, wid);
    ctx.restore();
  }
  const body = bodySprite(col, (t.id || 1) & 3, 0);
  const d = t.r * (160 / 58) * scale;
  ctx.drawImage(body, -d / 2, -d / 2, d, d);
  ctx.restore();
  if (t.flash > 0.02) flashDisc(ctx, px, py, t.r * scale * 0.8, t.flash);
}

export function pokeKick(id, amount) {
  kicks.set(id, Math.min(1, (kicks.get(id) || 0) + amount));
}

function drawDrone(ctx, x, y, r, ang, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.strokeStyle = shade(color, 0.45);
  ctx.lineWidth = Math.max(2, r * 0.28);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 1.15, 0);
  ctx.lineTo(-r * 0.85, r * 0.72);
  ctx.lineTo(-r * 0.45, 0);
  ctx.lineTo(-r * 0.85, -r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTrap(ctx, x, y, r, rot, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.strokeStyle = shade(color, 0.5);
  ctx.lineWidth = Math.max(2.5, r * 0.18);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.86, r * 0.55);
  ctx.lineTo(-r * 0.78, r * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function flashDisc(ctx, x, y, r, flash) {
  ctx.save();
  ctx.globalAlpha = Math.min(0.55, flash * 4);
  ctx.fillStyle = PAL.panel;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, r * 0.72), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function bar(ctx, x, y, width, ratio) {
  const w = Math.max(28, width);
  const h = 6;
  ctx.fillStyle = PAL.hpTrack;
  ctx.fillRect(x - w / 2, y, w, h);
  ctx.fillStyle = PAL.hp;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), h);
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - w / 2 + 0.5, y + 0.5, w - 1, h - 1);
}

function tag(ctx, x, y, text, mine) {
  ctx.font = '600 14px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = Math.min(180, ctx.measureText(text).width + 12);
  ctx.fillStyle = mine ? '#fffaf1' : PAL.panel;
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2;
  roundRect(ctx, x - w / 2, y - 9, w, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PAL.ink;
  ctx.fillText(text, x, y + 1);
}

function ribbon(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = PAL.bounty;
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2;
  roundRect(ctx, -32, -9, 64, 18, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PAL.ink;
  ctx.font = '600 11px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOUNTY', 0, 1);
  ctx.restore();
}

function drawGrid(ctx, cam) {
  const step = 180;
  const left = cam.x - cam.w / 2 / cam.scale;
  const right = cam.x + cam.w / 2 / cam.scale;
  const top = cam.y - cam.h / 2 / cam.scale;
  const bot = cam.y + cam.h / 2 / cam.scale;
  const x0 = Math.floor(left / step) * step;
  const y0 = Math.floor(top / step) * step;
  ctx.beginPath();
  ctx.strokeStyle = PAL.grid;
  ctx.lineWidth = 1;
  for (let x = x0; x <= right; x += step) {
    const sx = sxOf(cam, x);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, cam.h);
  }
  for (let y = y0; y <= bot; y += step) {
    const sy = syOf(cam, y);
    ctx.moveTo(0, sy);
    ctx.lineTo(cam.w, sy);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.strokeStyle = PAL.gridBold;
  const big = step * 4;
  const bx0 = Math.floor(left / big) * big;
  const by0 = Math.floor(top / big) * big;
  for (let x = bx0; x <= right; x += big) {
    const sx = sxOf(cam, x);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, cam.h);
  }
  for (let y = by0; y <= bot; y += big) {
    const sy = syOf(cam, y);
    ctx.moveTo(0, sy);
    ctx.lineTo(cam.w, sy);
  }
  ctx.stroke();
}

function drawNest(ctx, cam) {
  const cx = sxOf(cam, WORLD_W / 2);
  const cy = syOf(cam, WORLD_H / 2);
  const rad = NEST_R * cam.scale;
  ctx.save();
  ctx.strokeStyle = PAL.nest;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (Math.abs(WORLD_W / 2 - cam.x) < NEST_R && Math.abs(WORLD_H / 2 - cam.y) < NEST_R) {
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText('NEST', cx, cy);
  }
}

function drawBorder(ctx, cam) {
  ctx.save();
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 8;
  ctx.strokeRect(sxOf(cam, 0), syOf(cam, 0), WORLD_W * cam.scale, WORLD_H * cam.scale);
  ctx.restore();
}

function stepFx(ctx, cam, dt, reduce) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) {
      parts.splice(i, 1);
      continue;
    }
    if (!reduce) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
    }
    const img = bodySprite(p.color, 1, p.sides);
    const k = p.life / p.max;
    drawSprite(ctx, img, sxOf(cam, p.x), syOf(cam, p.y), p.r * 2 * k * cam.scale * 1.2, p.rot);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    t.life -= dt;
    if (t.life <= 0) {
      texts.splice(i, 1);
      continue;
    }
    if (!reduce) t.y -= 28 * dt;
    const a = Math.min(1, t.life / (t.max * 0.3));
    ctx.globalAlpha = Math.max(0, a);
    ctx.font = t.big ? '700 28px Fredoka, sans-serif' : '600 16px Fredoka, sans-serif';
    ctx.strokeStyle = PAL.ink;
    ctx.fillStyle = t.big ? PAL.bounty : PAL.ink;
    ctx.lineWidth = 3;
    const x = sxOf(cam, t.x);
    const y = syOf(cam, t.y);
    if (!t.big) {
      ctx.strokeText(t.text, x, y);
      ctx.fillStyle = PAL.panel;
    }
    ctx.fillText(t.text, x, y);
    ctx.globalAlpha = 1;
  }
}

function hudLayout(w, h) {
  const short = h < 500;
  const phone = w < 720;
  const narrow = w < 980;
  const levelH = short ? 22 : 28;
  const toggleH = short ? 30 : 34;
  const levelY = h - levelH - (short ? 8 : 12);
  const toggleY = levelY - toggleH - 6;
  const rowH = short ? 22 : phone ? 30 : 32;
  const statsBottom = toggleY - 6;
  const statsTop = statsBottom - rowH * 8;
  const panelW = Math.min(short ? 228 : phone ? 250 : 360, w - 20);
  return { short, phone, narrow, levelH, levelY, toggleH, toggleY, rowH, statsTop, statsBottom, panelW };
}

function drawHud(ctx, view, cam, ui) {
  const buttons = ui.buttons;
  buttons.length = 0;
  const self = ui.self;
  const w = cam.w;
  const h = cam.h;
  const L = hudLayout(w, h);
  drawLeader(ctx, view, ui, w);
  drawMinimap(ctx, view, ui, L, w, h);
  drawLevel(ctx, self, L, w, buttons);
  if (self) drawStats(ctx, self, L, buttons, ui);
  drawToggles(ctx, ui, L, w, buttons);
  if (ui.touch || L.phone) {
    const b = { id: 'pause', x: 12, y: ui.lobby && L.narrow ? 58 : 12, w: 64, h: 34 };
    buttons.push(b);
    chip(ctx, b.x, b.y, b.w, b.h, 'Pause');
  }
}

function chip(ctx, x, y, w, h, label) {
  ctx.fillStyle = PAL.panel;
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PAL.ink;
  ctx.font = '600 14px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
}

function drawToggles(ctx, ui, L, w, buttons) {
  const y = L.toggleY;
  const x = Math.max(8, Math.min(w - 158, w / 2 - 78));
  const specs = [
    { id: 'auto', label: ui.autoFire ? 'AUTO ON' : 'AUTO', on: ui.autoFire },
    { id: 'spin', label: ui.autoSpin ? 'SPIN ON' : 'SPIN', on: ui.autoSpin },
  ];
  for (let i = 0; i < specs.length; i++) {
    const b = { id: specs[i].id, x: x + i * 82, y, w: 74, h: L.toggleH };
    buttons.push(b);
    ctx.fillStyle = specs[i].on ? PAL.bounty : PAL.panel;
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 2.5;
    roundRect(ctx, b.x, b.y, b.w, b.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.font = '600 13px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(specs[i].label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  }
}

function drawLevel(ctx, self, L, w, buttons) {
  const bw = Math.min(460, Math.max(180, w * 0.46));
  const bh = L.levelH;
  const x = Math.max(12, (w - bw) / 2);
  const y = L.levelY;
  ctx.fillStyle = PAL.panel;
  roundRect(ctx, x, y, bw, bh, 6);
  ctx.fill();
  if (self) {
    const need = xpNeeded(self.level);
    const ratio = self.level >= 45 ? 1 : Math.max(0, Math.min(1, self.xp / need));
    ctx.save();
    roundRect(ctx, x, y, bw, bh, 6);
    ctx.clip();
    ctx.fillStyle = PAL.xp;
    ctx.fillRect(x, y, bw * ratio, bh);
    ctx.restore();
  }
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, bw, bh, 6);
  ctx.stroke();
  ctx.font = L.short ? '600 14px Fredoka, sans-serif' : '600 16px Fredoka, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PAL.ink;
  const lv = self ? self.level : 1;
  const score = self ? self.score : 0;
  ctx.fillText('Lv ' + lv, x + 10, y + bh / 2 + 1);
  ctx.textAlign = 'right';
  ctx.fillText(withCommas(score | 0), x + bw - 10, y + bh / 2 + 1);
  if (self && self.points > 0) {
    ctx.textAlign = 'center';
    ctx.fillText(self.points + ' pt', x + bw / 2, y + bh / 2 + 1);
  }
  buttons.push({ id: 'level', x, y, w: bw, h: bh });
}

function drawStats(ctx, self, L, buttons, ui) {
  const rowH = L.rowH;
  const rows = 8;
  const panelW = L.panelW;
  const x = 10;
  const top = L.statsTop;
  const short = L.short;
  const phone = L.phone;
  if (L.narrow && !ui.statsOpen) {
    const label = self.points > 0 ? self.points + ' pts' : 'Stats';
    const tab = { id: 'stats-toggle', x: 10, y: L.toggleY, w: 92, h: L.toggleH };
    buttons.push(tab);
    chip(ctx, tab.x, tab.y, tab.w, tab.h, label);
    return;
  }
  if (L.narrow) {
    const tab = { id: 'stats-toggle', x: 10, y: top - 36, w: 72, h: 28 };
    buttons.push(tab);
    chip(ctx, tab.x, tab.y, tab.w, tab.h, 'Hide');
  }
  ctx.fillStyle = 'rgba(247,241,230,0.92)';
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, top - 8, panelW, rows * rowH + 12, 8);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < rows; i++) {
    const y = top + i * rowH;
    const label = short || panelW < 300 ? STATS[i].short : STATS[i].name;
    ctx.font = L.narrow ? '600 13px Fredoka, sans-serif' : '600 16px Fredoka, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PAL.ink;
    ctx.fillText(String(i + 1), x + 10, y + rowH / 2);
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText(label, x + 26, y + rowH / 2);
    const pipW = short ? 9 : 12;
    const pipGap = 3;
    const pipsX = x + panelW - 36 - 8 * (pipW + pipGap);
    const val = self.stats[i] | 0;
    for (let p = 0; p < 7; p++) {
      const px = pipsX + p * (pipW + pipGap);
      const py = y + (rowH - 10) / 2;
      ctx.fillStyle = p < val ? PAL.ink : PAL.panel;
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = 1.5;
      ctx.fillRect(px, py, pipW, 10);
      ctx.strokeRect(px + 0.5, py + 0.5, pipW - 1, 9);
    }
    ctx.fillStyle = PAL.ink;
    ctx.textAlign = 'right';
    ctx.fillText(String(val), x + panelW - 40, y + rowH / 2);
    const plus = { id: 'plus:' + i, x: x + panelW - 32, y: y + (rowH - 22) / 2, w: 22, h: 22 };
    if (phone || short) {
      plus.w = 26;
      plus.h = Math.min(rowH - 4, 28);
      plus.x = x + panelW - 34;
      plus.y = y + (rowH - plus.h) / 2;
    }
    buttons.push(plus);
    ctx.fillStyle = self.points > 0 && val < 7 ? PAL.xp : PAL.panel;
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 2;
    roundRect(ctx, plus.x, plus.y, plus.w, plus.h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(plus.x + plus.w / 2 - 5, plus.y + plus.h / 2 - 1.4, 10, 2.8);
    ctx.fillRect(plus.x + plus.w / 2 - 1.4, plus.y + plus.h / 2 - 5, 2.8, 10);
    buttons.push({ id: 'stat:' + i, x, y, w: panelW - 36, h: rowH });
  }
}

const board = [];

function drawLeader(ctx, view, ui, w) {
  const tanks = (view && view.tanks) || [];
  board.length = 0;
  for (let i = 0; i < tanks.length; i++) board.push(tanks[i]);
  board.sort((a, b) => b.score - a.score || a.id - b.id);
  const keep = w < 980 ? 4 : 7;
  if (ui.selfId && !board.slice(0, keep).some((t) => t.id === ui.selfId)) {
    const me = board.find((t) => t.id === ui.selfId);
    if (me) {
      const top = board.filter((t) => t.id !== ui.selfId).slice(0, keep);
      board.length = 0;
      for (let i = 0; i < top.length; i++) board.push(top[i]);
      board.push(me);
    }
  }
  const narrow = w < 980;
  const n = Math.min(narrow ? 5 : 8, board.length);
  const panelW = Math.min(narrow ? 168 : 250, w * 0.46);
  const x = w - panelW - 10;
  const y = ui.lobby && narrow ? 58 : 10;
  const rowH = narrow ? 16 : 23;
  const head = narrow ? 14 : 18;
  const height = head + 16 + n * rowH;
  ctx.fillStyle = 'rgba(247,241,230,0.92)';
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, panelW, height, 8);
  ctx.fill();
  ctx.stroke();
  ctx.font = narrow ? '700 13px Fredoka, sans-serif' : '700 17px Fredoka, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PAL.ink;
  ctx.fillText(view && view.mode === 'team' ? 'Teams' : 'Field', x + 10, y + head);
  if (view && view.mode === 'team') {
    ctx.font = narrow ? '600 11px Fredoka, sans-serif' : '600 13px Fredoka, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS[1];
    ctx.fillText(String((view.teamScore && view.teamScore[0]) | 0), x + panelW - (narrow ? 36 : 56), y + head);
    ctx.fillStyle = COLORS[0];
    ctx.fillText(String((view.teamScore && view.teamScore[1]) | 0), x + panelW - 8, y + head);
  }
  ctx.font = narrow ? '600 12px Fredoka, sans-serif' : '600 15px Fredoka, sans-serif';
  for (let i = 0; i < n; i++) {
    const t = board[i];
    const ry = y + head + 16 + i * rowH;
    if (t.id === ui.selfId) {
      ctx.fillStyle = '#e7d7b4';
      const mark = narrow ? 14 : 18;
      ctx.fillRect(x + 4, ry - mark / 2, panelW - 8, mark);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS[t.color] || PAL.ink;
    ctx.beginPath();
    ctx.arc(x + 16, ry, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.ink;
    ctx.fillText(trim(t.name, 16), x + 26, ry);
    ctx.textAlign = 'right';
    ctx.fillText(compactScore(t.score | 0), x + panelW - 10, ry);
  }
}

function drawMinimap(ctx, view, ui, L, w, h) {
  const portrait = h > w && w < 720;
  const size = portrait ? 92 : L.narrow ? 86 : L.short ? 100 : 150;
  const x = w - size - 10;
  const y = portrait ? (ui.lobby ? 200 : 164) : L.toggleY - size - 8;
  ctx.fillStyle = PAL.paperDeep;
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2.5;
  ctx.fillRect(x, y, size, size);
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  const nr = (NEST_R / WORLD_W) * size;
  ctx.strokeStyle = PAL.nest;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, nr, 0, Math.PI * 2);
  ctx.stroke();
  const tanks = (view && view.tanks) || [];
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    const px = x + (t.x / WORLD_W) * size;
    const py = y + (t.y / WORLD_H) * size;
    ctx.fillStyle = COLORS[t.color] || PAL.ink;
    ctx.beginPath();
    ctx.arc(px, py, t.id === ui.selfId ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    if (t.id === ui.selfId) {
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const shapes = (view && view.shapes) || [];
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (s.form !== 'crag') continue;
    ctx.fillStyle = '#6d548f';
    ctx.fillRect(x + (s.x / WORLD_W) * size - 3, y + (s.y / WORLD_H) * size - 3, 6, 6);
  }
}

function trim(name, n) {
  if (!name) return '';
  return name.length > n ? name.slice(0, n - 1) + '…' : name;
}

function withCommas(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function compactScore(n) {
  if (n >= 10000) return (n / 1000).toFixed(1) + 'k';
  return withCommas(n);
}

export function decorateTitle(ctx, w, h, pieces, reduce, time) {
  ctx.fillStyle = PAL.paper;
  ctx.fillRect(0, 0, w, h);
  const cam = { x: 1400, y: 1400, scale: Math.max(w, h) / 900, w, h };
  if (!reduce) {
    cam.x += Math.sin(time * 0.15) * 80;
    cam.y += Math.cos(time * 0.11) * 60;
  }
  drawGrid(ctx, cam);
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!reduce) {
      p.x += p.vx * 0.016;
      p.y += p.vy * 0.016;
      p.rot += p.spin * 0.016;
      if (p.x < 400 || p.x > 2400) p.vx *= -1;
      if (p.y < 400 || p.y > 2400) p.vy *= -1;
    }
    const img = shapeSprite(p.form, p.seed);
    const d = p.r * (160 / 58) * cam.scale;
    drawSprite(ctx, img, sxOf(cam, p.x), syOf(cam, p.y), d, p.rot);
  }
}
