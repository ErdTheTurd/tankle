import { STEP } from './config.js';
import { pendingChoices, CLASSES } from './sim/classes.js';
import {
  createWorld,
  drainEvents,
  playerBySid,
  removeHuman,
  respawnHuman,
  spawnHuman,
  spawnOpening,
  step,
  syncBotCount,
  takeNetEvents,
  upgradeClass,
  upgradeStat,
} from './sim/world.js';
import { createInput } from './input.js';
import { paintClass } from './render/sprites.js';
import { consumeEvents, decorateTitle, makeCamera, pokeKick, render, resetFx, updateCamera } from './render/draw.js';

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d', { alpha: false });
const q = new URLSearchParams(location.search);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduce) document.documentElement.classList.add('still');

const titleEl = document.getElementById('title');
const noticeEl = document.getElementById('notice');
const nickEl = document.getElementById('nick');
const lobbyEl = document.getElementById('lobby');
const lobbyText = document.getElementById('lobby-text');
const classEl = document.getElementById('classes');
const classGrid = document.getElementById('class-grid');
const deathEl = document.getElementById('death');
const pauseEl = document.getElementById('paused');
const noteEl = document.getElementById('net-note');

const buttons = [];
const input = createInput(canvas);
input.setHudTest((x, y) => input.hit(buttons, x, y));

let dpr = 1;
let cam = makeCamera(innerWidth, innerHeight);
let mode = 'ffa';
let link = 'online';
let fellBack = false;
let netMode = 'solo';
let screen = 'title';
let world = null;
let session = null;
let mirror = null;
let mySid = 'local';
let paused = false;
let last = performance.now();
let acc = 0;
let classSig = '';
let deathShown = false;
let statsOpen = false;
let statsLatch = 0;
let lastLife = { score: 0, level: 1, time: 0 };
let focusHold = null;
const deco = makeDeco();

function readStoredNick() {
  try {
    return localStorage.getItem('tankle:nick') || '';
  } catch {
    return '';
  }
}

nickEl.value = readStoredNick();
if (q.get('nick')) nickEl.value = q.get('nick').slice(0, 16);

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.max(1, innerWidth * dpr);
  canvas.height = Math.max(1, innerHeight * dpr);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cam.w = innerWidth;
  cam.h = innerHeight;
}
resize();
addEventListener('resize', resize);

function nick() {
  const raw = (nickEl.value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16);
  const name = raw || 'Guest';
  try {
    localStorage.setItem('tankle:nick', name);
  } catch {
    /* Private browsing can block storage; the name still applies to this run. */
  }
  return name;
}

function setMode(next) {
  mode = next;
  document.getElementById('mode-ffa').setAttribute('aria-pressed', next === 'ffa' ? 'true' : 'false');
  document.getElementById('mode-team').setAttribute('aria-pressed', next === 'team' ? 'true' : 'false');
}
document.getElementById('mode-ffa').onclick = () => setMode('ffa');
document.getElementById('mode-team').onclick = () => setMode('team');
if (q.get('mode') === 'team') setMode('team');

function readLink() {
  try {
    const saved = localStorage.getItem('tankle:link');
    if (saved === 'online' || saved === 'offline') return saved;
  } catch {
    /* Storage can be blocked. The toggle still works for this visit. */
  }
  return 'online';
}

function setLink(next, persist) {
  link = next === 'offline' ? 'offline' : 'online';
  document.getElementById('link-on').setAttribute('aria-pressed', link === 'online' ? 'true' : 'false');
  document.getElementById('link-off').setAttribute('aria-pressed', link === 'offline' ? 'true' : 'false');
  if (!persist) return;
  try {
    localStorage.setItem('tankle:link', link);
  } catch {
    /* The choice still applies to this visit. */
  }
}

setLink(q.has('solo') ? 'offline' : readLink(), false);
document.getElementById('link-on').onclick = () => setLink('online', true);
document.getElementById('link-off').onclick = () => setLink('offline', true);

function showNotice(text) {
  noticeEl.hidden = !text;
  noticeEl.textContent = text || '';
}

function startSolo(kind, name) {
  netMode = 'solo';
  mySid = 'local';
  session = null;
  mirror = null;
  world = createWorld(kind);
  spawnOpening(world);
  const tank = spawnHuman(world, 'local', name, -1);
  tank.homeX = tank.x;
  tank.homeY = tank.y;
  world.humanSlots = 1;
  syncBotCount(world);
  screen = 'play';
  paused = false;
  deathShown = false;
  classSig = '';
  titleEl.hidden = true;
  lobbyEl.hidden = true;
  deathEl.hidden = true;
  pauseEl.hidden = true;
  resetFx();
  cam.x = tank.x;
  cam.y = tank.y;
  if (q.has('debug')) expose();
}

async function startOnline(kind, name, stillWanted) {
  const roomForce = Number(q.get('room')) || 0;
  const { RoomSession } = await import('./net/session.js');
  const { Mirror } = await import('./net/mirror.js');
  const room = new RoomSession();
  const view = new Mirror(room.sid);
  room.onPresence = (info) => {
    if (session === room) onPresence(info);
  };
  room.onLobby = (msg) => {
    if (session === room) onLobby(msg);
  };
  room.onSnapshot = (msg, now) => {
    if (session === room && mirror) mirror.apply(msg, now);
  };
  await room.join(name, kind, roomForce);
  if (stillWanted && !stillWanted()) {
    try {
      await room.leave();
    } catch {
      /* already cancelled */
    }
    return false;
  }
  session = room;
  mirror = view;
  mySid = room.sid;
  if (room.isHost) ensureHost(true);
  else netMode = 'client';
  screen = 'play';
  paused = false;
  deathShown = false;
  classSig = '';
  titleEl.hidden = true;
  resetFx();
  if (q.has('debug')) expose();
  return true;
}

function ensureHost(fresh) {
  netMode = 'host';
  if (!world) {
    const restored = !fresh && mirror && mirror.hasFrame() ? mirror.toWorld() : null;
    if (restored) world = restored;
    else world = createWorld(mode);
    if (!restored) spawnOpening(world);
    world.shareEvents = true;
  }
  world.humanSlots = session.present.size || 1;
  for (const meta of session.present.values()) {
    if (world.waiting.has(meta.sid)) continue;
    if (!playerBySid(world, meta.sid)) spawnHuman(world, meta.sid, meta.name, -1);
  }
  syncBotCount(world);
  if (session.phase === 'unknown') session.beginLobby();
  const me = playerBySid(world, session.sid);
  if (me) {
    cam.x = me.x;
    cam.y = me.y;
  }
}

function onPresence({ left }) {
  if (mirror && left.length) mirror.dropSids(left);
  if (!session.tracked) return;
  if (!session.isHost) {
    // Lost the election, or never had it. Drop any private arena and follow snapshots.
    netMode = 'client';
    world = null;
    return;
  }
  const becoming = netMode !== 'host' || !world;
  if (!world) {
    const restored = mirror && mirror.hasFrame() ? mirror.toWorld() : null;
    world = restored || createWorld(mode);
    if (!restored) spawnOpening(world);
    world.shareEvents = true;
  }
  netMode = 'host';
  for (let i = 0; i < left.length; i++) removeHuman(world, left[i]);
  for (const meta of session.present.values()) {
    if (world.waiting.has(meta.sid)) continue;
    if (!playerBySid(world, meta.sid)) spawnHuman(world, meta.sid, meta.name, -1);
  }
  world.humanSlots = session.present.size;
  syncBotCount(world);
  if (session.phase === 'unknown') session.beginLobby();
  session.requestFull();
  const me = playerBySid(world, session.sid);
  if (becoming && me) {
    cam.x = me.x;
    cam.y = me.y;
  }
}

function onLobby(msg) {
  if (!msg) return;
  if (msg.phase === 'playing') {
    lobbyEl.hidden = true;
    return;
  }
  lobbyEl.hidden = false;
  paintLobby();
}

function paintLobby() {
  if (!session || session.phase !== 'lobby') {
    lobbyEl.hidden = true;
    return;
  }
  const secs = Math.ceil(session.lobbyLeft() / 1000);
  const who = mode === 'team' ? 'Red vs Blue' : 'Free for all';
  lobbyText.textContent = who + ' · ' + secs + 's';
}

const playBtn = document.getElementById('play');
const offlineBtn = document.getElementById('play-offline');
let joinGen = 0;

function setConnecting(on) {
  playBtn.disabled = on;
  playBtn.textContent = on ? 'Connecting…' : 'Roll out';
  playBtn.setAttribute('aria-busy', on ? 'true' : 'false');
  offlineBtn.hidden = !on;
}

async function abandonRoom() {
  const pending = session;
  session = null;
  mirror = null;
  if (pending) {
    try {
      await pending.leave();
    } catch {
      /* The room was already gone. */
    }
  }
  try {
    const { disconnectRealtime } = await import('./net/session.js');
    await disconnectRealtime();
  } catch {
    /* No client was opened. */
  }
}

playBtn.onclick = () => {
  const name = nick();
  if (link !== 'online') {
    fellBack = false;
    noteEl.hidden = true;
    showNotice('');
    startSolo(mode, name);
    return;
  }
  const gen = ++joinGen;
  setConnecting(true);
  const go = async () => {
    try {
      const ok = await startOnline(mode, name, () => gen === joinGen);
      if (gen !== joinGen || !ok) return;
      fellBack = false;
      noteEl.hidden = true;
      showNotice('');
    } catch (err) {
      if (gen !== joinGen) return;
      console.warn(err);
      await abandonRoom();
      fellBack = true;
      const msg = 'The live room didn’t connect. This match is offline.';
      showNotice(msg);
      noteEl.hidden = false;
      noteEl.textContent = msg;
      startSolo(mode, name);
    }
  };
  go().finally(() => {
    if (gen === joinGen) setConnecting(false);
  });
};

offlineBtn.onclick = () => {
  joinGen += 1;
  setConnecting(false);
  fellBack = false;
  noteEl.hidden = true;
  showNotice('');
  void abandonRoom();
  startSolo(mode, nick());
};

document.getElementById('start-now').onclick = () => {
  if (session) session.sendAction({ a: 'start' });
};
document.getElementById('again').onclick = () => input.queueRespawn();
document.getElementById('resume').onclick = () => {
  paused = false;
  pauseEl.hidden = true;
};
const statsBtn = document.getElementById('stats-toggle');
statsBtn.onclick = () => {
  statsOpen = !statsOpen;
  syncStatsButton(world ? playerBySid(world, mySid) : null);
  statsBtn.blur();
};
document.getElementById('leave').onclick = () => leaveToTitle();

function syncStatsButton(self) {
  const show = screen === 'play' && innerWidth < 980;
  statsBtn.hidden = !show;
  if (!show) return;
  if (statsOpen) {
    statsBtn.textContent = 'Hide';
    statsBtn.setAttribute('aria-label', 'Hide stat points');
    statsBtn.setAttribute('aria-expanded', 'true');
  } else if (self && self.points > 0) {
    statsBtn.textContent = self.points + (self.points === 1 ? ' pt' : ' pts');
    statsBtn.setAttribute('aria-label', 'Show stat points, ' + self.points + ' available');
    statsBtn.setAttribute('aria-expanded', 'false');
  } else {
    statsBtn.textContent = 'Stats';
    statsBtn.setAttribute('aria-label', 'Show stat points');
    statsBtn.setAttribute('aria-expanded', 'false');
  }
}

canvas.addEventListener(
  'pointerdown',
  (e) => {
    const id = input.hit(buttons, e.clientX, e.clientY);
    if (!id) return;
    e.stopPropagation();
    e.preventDefault();
    if (id.startsWith('plus:') || id.startsWith('stat:')) input.queueStat(Number(id.split(':')[1]));
    else if (id === 'auto') input.autoFire = !input.autoFire;
    else if (id === 'spin') input.autoSpin = !input.autoSpin;
    else if (id === 'pause') input.queuePause();
    else if (id === 'stats-toggle') statsOpen = !statsOpen;
  },
  true,
);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && session) leaveToTitle();
});
addEventListener('pagehide', () => {
  void session?.leave();
});

function leaveToTitle() {
  void session?.leave();
  session = null;
  mirror = null;
  world = null;
  netMode = 'solo';
  screen = 'title';
  paused = false;
  titleEl.hidden = false;
  noteEl.hidden = true;
  lobbyEl.hidden = true;
  deathEl.hidden = true;
  pauseEl.hidden = true;
  classEl.hidden = true;
  statsBtn.hidden = true;
  statsBtn.blur();
  resetFx();
}

function selfTank(view) {
  if (!view) return null;
  const tanks = view.tanks;
  for (let i = 0; i < tanks.length; i++) {
    const t = tanks[i];
    if (t.sid === mySid && t.alive !== false) return t;
  }
  return null;
}

function applyEdges(edges, self) {
  const options = self ? pendingChoices(self) : [];
  const stats = edges.stats && edges.stats.length ? edges.stats : (edges.stat >= 0 ? [edges.stat] : []);
  for (let i = 0; i < stats.length; i++) {
    const stat = stats[i];
    if (!classEl.hidden && options[stat]) {
      edges.classId = options[stat];
      continue;
    }
    if (netMode === 'solo' || netMode === 'host') {
      if (world) upgradeStat(world, mySid, stat);
    } else if (session) session.sendAction({ a: 'stat', i: stat });
  }
  if (netMode === 'solo' || netMode === 'host') {
    if (!world) return;
    if (edges.classId) upgradeClass(world, mySid, edges.classId);
    if (edges.respawn) {
      const tank = respawnHuman(world, mySid, nick());
      if (tank) {
        cam.x = tank.x;
        cam.y = tank.y;
        deathShown = false;
        deathEl.hidden = true;
        classSig = '';
      }
    }
  } else if (session) {
    if (edges.classId) session.sendAction({ a: 'class', id: edges.classId });
    if (edges.respawn) session.sendAction({ a: 'respawn' });
  }
}

function hostActions() {
  if (!session || !world) return;
  const acts = session.drainActions();
  for (let i = 0; i < acts.length; i++) {
    const act = acts[i];
    if (act.s === mySid) continue;
    if (act.a === 'stat') upgradeStat(world, act.s, act.i | 0);
    else if (act.a === 'class') upgradeClass(world, act.s, act.id);
    else if (act.a === 'respawn') {
      world.waiting.delete(act.s);
      respawnHuman(world, act.s, act.name || 'Guest');
    }
  }
}

function syncClass(self) {
  if (!self) {
    classEl.hidden = true;
    return;
  }
  const options = pendingChoices(self);
  const sig = options.join(',');
  if (!options.length) {
    classEl.hidden = true;
    classSig = '';
    return;
  }
  if (sig !== classSig) {
    classSig = sig;
    classGrid.textContent = '';
    for (let i = 0; i < options.length; i++) {
      const id = options[i];
      const cls = CLASSES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick';
      const cvs = document.createElement('canvas');
      cvs.width = 180;
      cvs.height = 100;
      paintClass(cvs, id);
      const name = document.createElement('b');
      name.textContent = cls.name;
      const blurb = document.createElement('span');
      blurb.textContent = cls.blurb;
      btn.append(cvs, name, blurb);
      btn.onclick = () => input.queueClass(id);
      classGrid.append(btn);
    }
    classEl.hidden = false;
  }
}

function syncDeath(self) {
  if (self) {
    lastLife = { score: self.score | 0, level: self.level | 0, time: self.timeAlive | 0 };
    focusHold = self;
    if (deathShown) {
      deathShown = false;
      deathEl.hidden = true;
    }
    return;
  }
  if (screen !== 'play' || deathShown) return;
  if (!focusHold) return;
  deathShown = true;
  document.getElementById('d-score').textContent = String(lastLife.score);
  document.getElementById('d-level').textContent = String(lastLife.level);
  document.getElementById('d-time').textContent = clock(lastLife.time);
  const ob = (world && world.obituaries && world.obituaries.get(mySid))
    || (mirror && mirror.obit && mirror.obit.get(mySid));
  const killerEl = document.getElementById('d-killer');
  if (ob && ob.killer) {
    killerEl.textContent = ob.tank ? 'Killed by ' + ob.killer + ' · ' + ob.tank : 'Killed by ' + ob.killer;
  } else {
    killerEl.textContent = 'Killed by the field';
  }
  deathEl.hidden = false;
  classEl.hidden = true;
}

function clock(t) {
  const s = Math.max(0, t | 0);
  const m = (s / 60) | 0;
  return m + ':' + String(s % 60).padStart(2, '0');
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (screen === 'title') {
    decorateTitle(ctx, cam.w, cam.h, deco, reduce, now / 1000);
    requestAnimationFrame(loop);
    return;
  }
  if (session) {
    if (session.isHost) netMode = 'host';
    else {
      netMode = 'client';
      world = null;
    }
  }

  const local = input.sample(cam);
  const edges = input.consume();
  let view = world;
  let self = null;
  if (edges.pause && netMode === 'solo' && !deathShown) {
    paused = !paused;
    pauseEl.hidden = !paused;
  }

  if (netMode === 'client') {
    session?.sendInput(local);
    view = mirror ? mirror.build(now, dt, local) : null;
    self = selfTank(view);
    applyEdges(edges, self);
    if (mirror) consumeEvents(mirror.drainEvents(), reduce, self && self.id);
  } else if (!paused) {
    self = world && playerBySid(world, mySid);
    applyEdges(edges, self);
    if (netMode === 'host' && session) {
      hostActions();
      const inputs = session.remoteInputs(now);
      inputs.set(mySid, local);
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        step(world, STEP, inputs);
        acc -= STEP;
        steps++;
        if (world.tick % 4 === 0) session.hostBeat(world, Date.now(), () => takeNetEvents(world));
      }
    } else {
      const inputs = new Map();
      inputs.set(mySid, local);
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        step(world, STEP, inputs);
        acc -= STEP;
        steps++;
      }
    }
    view = world;
    self = world && playerBySid(world, mySid);
    if (local.shoot) pokeKick(self && self.id, 0.55);
    consumeEvents(world.events, reduce, self && self.id);
    drainEvents(world);
  } else {
    self = world && playerBySid(world, mySid);
  }

  if (self) focusHold = self;
  if (self && cam.w < 980 && self.points > statsLatch) {
    statsOpen = true;
    statsLatch = self.points;
  }
  if (self && self.points === 0) statsLatch = 0;
  updateCamera(cam, self || focusHold, dt, reduce);
  render(ctx, view, cam, dt, {
    self,
    selfId: self && self.id,
    reduce,
    buttons,
    autoFire: input.autoFire,
    autoSpin: input.autoSpin,
    touch: input.touchMode || cam.w < 820,
    statsOpen,
    lobby: !lobbyEl.hidden,
    net: netHud(),
  });
  syncClass(self);
  syncDeath(self);
  syncStatsButton(self);
  if (session && session.phase === 'lobby') paintLobby();
  requestAnimationFrame(loop);
}

function makeDeco() {
  const forms = ['square', 'triangle', 'pentagon', 'square', 'triangle', 'alpha'];
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2;
    out.push({
      form: forms[i % forms.length],
      x: 800 + Math.random() * 1200,
      y: 800 + Math.random() * 1200,
      vx: Math.cos(a) * 40,
      vy: Math.sin(a) * 40,
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.8,
      seed: i % 4,
      r: forms[i % forms.length] === 'alpha' ? 70 : 36 + (i % 3) * 8,
    });
  }
  return out;
}

function netHud() {
  if (session && (netMode === 'host' || netMode === 'client')) {
    const n = Math.max(1, session.present.size);
    return { online: true, label: 'Online · ' + n };
  }
  return { online: false, label: 'Offline' };
}

function expose() {
  Object.defineProperty(window, '__tankle', {
    configurable: true,
    get() {
      const view = netMode === 'client' && mirror ? mirror.view : world;
      const tanks = (view && view.tanks) || [];
      return {
        world,
        view,
        player: tanks.find((t) => t.sid === mySid) || null,
        humans: tanks.filter((t) => t.sid && !t.bot).map((t) => t.name),
        mode: netMode,
        sid: mySid,
        phase: session ? session.phase : 'solo',
        fellBack,
        link,
        players: session ? session.present.size : 0,
        cam: { x: cam.x, y: cam.y, scale: cam.scale, w: cam.w, h: cam.h },
        host: !!(session && session.isHost),
        room: session ? session.roomIndex : 0,
        sent: session ? session.sent : 0,
        got: session ? session.got : 0,
        sendStatus: session ? session.lastSendStatus : '',
        frames: mirror ? mirror.frames.length : 0,
        snapHumans: mirror && mirror.frames.length
          ? [...mirror.frames[mirror.frames.length - 1].tanks.values()].filter((row) => row[22] && (row[13] & 1) === 0).map((row) => row[23])
          : [],
      };
    },
  });
}

requestAnimationFrame(loop);
