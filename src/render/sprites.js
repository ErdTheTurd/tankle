import { CLASSES } from '../sim/classes.js';
import { SHAPE_COLOR } from '../config.js';

const cache = new Map();

export function shade(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const R = Math.round(r * (1 - t) + 42 * t);
  const G = Math.round(g * (1 - t) + 36 * t);
  const B = Math.round(b * (1 - t) + 30 * t);
  return '#' + ((1 << 24) | (R << 16) | (G << 8) | B).toString(16).slice(1);
}

function traceBlob(ctx, r, seed, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const wob = 1 + Math.sin(seed * 1.7 + i * 2.15) * 0.035 + Math.sin(seed * 0.6 + i * 4.7) * 0.016;
    pts.push([Math.cos(a) * r * wob, Math.sin(a) * r * wob]);
  }
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2;
    const my = (p[1] + q[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(p[0], p[1], mx, my);
  }
  ctx.closePath();
}

function tracePoly(ctx, sides, r, seed, rot) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2 - Math.PI / 2;
    const wob = 1 + Math.sin(seed * 2.1 + i * 1.7) * 0.045;
    const x = Math.cos(a) * r * wob;
    const y = Math.sin(a) * r * wob;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Cached body. `sides` 0 is a wobbly disc; otherwise a slightly crooked polygon. */
export function bodySprite(color, seed, sides) {
  const key = 'b|' + color + '|' + (seed & 3) + '|' + sides;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 160;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.translate(S / 2, S / 2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (sides <= 2) traceBlob(ctx, 58, seed & 3, 14);
  else tracePoly(ctx, sides, 58, seed & 3, 0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = shade(color, 0.42);
  ctx.stroke();
  cache.set(key, canvas);
  return canvas;
}

export function barrelSprite(color) {
  const key = 'gun|' + color;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(6, 10);
  ctx.lineTo(112, 8);
  ctx.quadraticCurveTo(122, 14, 118, 24);
  ctx.lineTo(114, 36);
  ctx.lineTo(8, 39);
  ctx.quadraticCurveTo(2, 28, 6, 10);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = shade(color, 0.48);
  ctx.stroke();
  cache.set(key, canvas);
  return canvas;
}

const FORM_SIDES = { square: 4, triangle: 3, pentagon: 5, alpha: 5, crag: 8 };

export function shapeSprite(form, seed) {
  return bodySprite(SHAPE_COLOR[form] || '#e2b043', seed, FORM_SIDES[form] || 4);
}

/** Small class portrait used on the upgrade cards. */
export function paintClass(canvas, id) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f7f1e6';
  ctx.fillRect(0, 0, w, h);
  const cls = CLASSES[id] || CLASSES.pebble;
  const color = cls.body >= 2 ? '#d15a49' : cls.drones ? '#3d8f8a' : cls.fov > 1.15 ? '#6d548f' : '#3c7fbe';
  const body = bodySprite(color, id.length, 0);
  const cx = w * 0.48;
  const cy = h * 0.56;
  const rad = Math.min(w, h) * 0.22;
  ctx.save();
  ctx.translate(cx, cy);
  const barrels = cls.barrels || [];
  const gun = barrelSprite(color);
  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    ctx.save();
    ctx.rotate(b.a || 0);
    const len = (b.len || 36) * (rad / 34);
    const wid = Math.max(6, (b.wid || 14) * (rad / 40));
    const off = (b.off || 0) * rad * 0.7;
    ctx.drawImage(gun, rad * 0.2, off - wid / 2, len, wid);
    ctx.restore();
  }
  if (cls.drones) {
    ctx.fillStyle = color;
    ctx.strokeStyle = shade(color, 0.45);
    ctx.lineWidth = 3;
    for (let i = 0; i < Math.min(cls.drones, 6); i++) {
      const a = (i / Math.min(cls.drones, 6)) * Math.PI * 2 - 0.6;
      const x = Math.cos(a) * rad * 1.35;
      const y = Math.sin(a) * rad * 1.15;
      ctx.beginPath();
      ctx.moveTo(x + 7, y);
      ctx.lineTo(x - 5, y - 5);
      ctx.lineTo(x - 5, y + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.drawImage(body, -rad * 1.35, -rad * 1.35, rad * 2.7, rad * 2.7);
  ctx.restore();
}
