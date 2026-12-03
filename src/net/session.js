import { createClient } from '../../vendor/supabase.js';
import { CHANNEL_PREFIX, JOIN_TIMEOUT_MS, LOBBY_MS, NET, ROOM_CAP, ROOM_POOL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config.js';
import { buildSnapshot } from './snapshot.js';

let client = null;

export async function disconnectRealtime() {
  if (!client) return;
  try {
    await client.removeAllChannels();
  } catch {
    /* already closed */
  }
  try {
    client.realtime.disconnect();
  } catch {
    /* already closed */
  }
}

function supabase() {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 60 } },
    });
  }
  return client;
}

function sidOf() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

function elect(present, incumbent) {
  if (incumbent && present.has(incumbent)) return incumbent;
  let best = null;
  for (const m of present.values()) {
    if (!best || m.joinedAt < best.joinedAt || (m.joinedAt === best.joinedAt && m.sid < best.sid)) best = m;
  }
  return best ? best.sid : '';
}

function roomChannel(mode, index) {
  const kind = mode === 'team' ? 'team' : 'ffa';
  return `${CHANNEL_PREFIX}room:${kind}:${index}`;
}

/**
 * One seat in a Tankle room. The oldest presence is host and runs the sim.
 * Everyone else ships inputs and renders snapshots. No tables, no auth.
 */
export class RoomSession {
  constructor() {
    this.sid = sidOf();
    this.joinedAt = Date.now();
    this.name = 'Guest';
    this.mode = 'ffa';
    this.roomIndex = 1;
    this.channel = null;
    this.tracked = false;
    this.present = new Map();
    this.hostSid = '';
    this.phase = 'unknown';
    this.startsAt = 0;
    this.dirs = new Map();
    this.actions = [];
    this.forceFull = true;
    this.lastFull = 0;
    this.lastSend = 0;
    this.lastLobby = 0;
    this.sent = 0;
    this.got = 0;
    this.lastSendStatus = '';
    this.onPresence = () => {};
    this.onLobby = () => {};
    this.onSnapshot = () => {};
  }

  get isHost() {
    return this.tracked && this.hostSid === this.sid;
  }

  lobbyLeft(now = Date.now()) {
    if (this.phase !== 'lobby' || !this.startsAt) return 0;
    return Math.max(0, this.startsAt - now);
  }

  async join(name, mode, roomForce) {
    this.name = name || 'Guest';
    this.mode = mode === 'team' ? 'team' : 'ffa';
    const deadline = Date.now() + JOIN_TIMEOUT_MS;
    const start = roomForce ? Math.max(1, Math.min(ROOM_POOL, roomForce | 0)) : 1;
    const end = roomForce ? start : ROOM_POOL;
    for (let index = start; index <= end; index++) {
      if (Date.now() > deadline) break;
      const ch = supabase().channel(roomChannel(this.mode, index), {
        config: { broadcast: { self: false, ack: false }, presence: { key: this.sid } },
      });
      const first = this.wire(ch);
      const ok = await subscribeWithin(ch, Math.max(600, deadline - Date.now()));
      if (!ok) {
        await supabase().removeChannel(ch);
        throw new Error('Realtime subscribe failed');
      }
      await Promise.race([first, wait(500)]);
      const occupied = Object.keys(ch.presenceState()).length;
      if (!roomForce && occupied >= ROOM_CAP) {
        await supabase().removeChannel(ch);
        continue;
      }
      const status = await ch.track({ sid: this.sid, name: this.name, joinedAt: this.joinedAt });
      if (status !== 'ok') {
        await supabase().removeChannel(ch);
        throw new Error('Presence track failed');
      }
      this.channel = ch;
      this.roomIndex = index;
      this.tracked = true;
      this.refresh();
      return;
    }
    throw new Error('No open room');
  }

  async leave() {
    const ch = this.channel;
    this.channel = null;
    this.tracked = false;
    this.present = new Map();
    this.hostSid = '';
    this.phase = 'unknown';
    if (!ch) return;
    try {
      await ch.untrack();
    } catch {
      /* already gone */
    }
    try {
      await supabase().removeChannel(ch);
    } catch {
      /* already gone */
    }
  }

  wire(ch) {
    const live = () => this.channel === ch;
    ch.on('broadcast', { event: 'snap' }, ({ payload }) => {
      if (live()) this.onSnap(payload);
    });
    ch.on('broadcast', { event: 'in' }, ({ payload }) => {
      if (live()) this.onInput(payload);
    });
    ch.on('broadcast', { event: 'act' }, ({ payload }) => {
      if (live()) this.onAction(payload);
    });
    ch.on('broadcast', { event: 'lobby' }, ({ payload }) => {
      if (live()) this.onLobbyMsg(payload);
    });
    let resolve = () => {};
    const first = new Promise((res) => {
      resolve = res;
    });
    ch.on('presence', { event: 'sync' }, () => {
      resolve();
      if (this.channel === ch && this.tracked) this.refresh();
    });
    return first;
  }

  refresh() {
    const ch = this.channel;
    if (!ch) return;
    const next = new Map();
    const state = ch.presenceState();
    for (const key of Object.keys(state)) {
      const m = state[key] && state[key][0];
      if (m && m.sid) next.set(m.sid, { sid: m.sid, name: m.name || 'Guest', joinedAt: m.joinedAt || 0 });
    }
    next.set(this.sid, { sid: this.sid, name: this.name, joinedAt: this.joinedAt });
    const joined = [];
    const left = [];
    for (const id of next.keys()) if (id !== this.sid && !this.present.has(id)) joined.push(id);
    for (const id of this.present.keys()) if (!next.has(id)) left.push(id);
    const prev = this.hostSid;
    this.present = next;
    this.hostSid = elect(next, prev);
    if (joined.length) this.forceFull = true;
    if (joined.length || left.length || prev !== this.hostSid) {
      this.onPresence({ joined, left, hostSid: this.hostSid, present: next });
    }
  }

  onSnap(msg) {
    this.got += 1;
    if (!msg || this.isHost) return;
    if (this.hostSid && msg.h !== this.hostSid) return;
    if (msg.phase === 'playing' && this.phase !== 'playing') {
      this.phase = 'playing';
      this.onLobby({ h: msg.h, phase: 'playing', startsAt: this.startsAt, mode: this.mode });
    }
    this.onSnapshot(msg, performance.now());
  }

  onInput(msg) {
    if (!this.isHost || !msg || typeof msg.s !== 'string' || !this.present.has(msg.s)) return;
    const ax = clamp(msg.ax);
    const ay = clamp(msg.ay);
    this.dirs.set(msg.s, {
      ax,
      ay,
      aimX: Number(msg.aimX) || 0,
      aimY: Number(msg.aimY) || 0,
      shoot: !!msg.shoot,
      autoFire: !!msg.autoFire,
      autoSpin: !!msg.autoSpin,
      at: performance.now(),
    });
  }

  onAction(msg) {
    if (!msg || typeof msg.s !== 'string' || !this.present.has(msg.s)) return;
    if (msg.a === 'start') {
      if (this.isHost) this.markPlaying();
      return;
    }
    if (!this.isHost) return;
    if (this.actions.length < 24) this.actions.push(msg);
  }

  sendInput(input) {
    if (!this.channel || this.isHost) return;
    const now = performance.now();
    if (now - this.lastSend < NET.inputMinMs) return;
    this.lastSend = now;
    void this.channel.send({
      type: 'broadcast',
      event: 'in',
      payload: {
        s: this.sid,
        ax: round(clamp(input.ax)),
        ay: round(clamp(input.ay)),
        aimX: round(input.aimX),
        aimY: round(input.aimY),
        shoot: input.shoot ? 1 : 0,
        autoFire: input.autoFire ? 1 : 0,
        autoSpin: input.autoSpin ? 1 : 0,
      },
    });
  }

  sendAction(partial) {
    if (!this.channel) return;
    const payload = { s: this.sid, name: this.name, ...partial };
    if (this.isHost) {
      this.onAction(payload);
      return;
    }
    void this.channel.send({ type: 'broadcast', event: 'act', payload });
  }

  drainActions() {
    const out = this.actions;
    this.actions = [];
    return out;
  }

  /** Host: remote intents plus a slot for the local player filled by the caller. */
  remoteInputs(now) {
    const map = new Map();
    for (const [sid, dir] of this.dirs) {
      if (now - dir.at > NET.inputStaleMs) continue;
      map.set(sid, dir);
    }
    return map;
  }

  beginLobby(startsAt = Date.now() + LOBBY_MS) {
    this.phase = 'lobby';
    this.startsAt = startsAt;
    this.broadcastLobby();
    this.onLobby(this.lobbyPayload());
  }

  markPlaying() {
    if (this.phase === 'playing') return;
    this.phase = 'playing';
    this.broadcastLobby();
    this.onLobby(this.lobbyPayload());
  }

  broadcastLobby() {
    if (!this.channel || !this.isHost || this.phase === 'unknown') return;
    this.lastLobby = performance.now();
    void this.channel.send({ type: 'broadcast', event: 'lobby', payload: this.lobbyPayload() }).then((status) => {
      this.sent += 1;
      this.lastSendStatus = status || '';
    });
  }

  lobbyPayload() {
    return { h: this.sid, phase: this.phase, startsAt: this.startsAt, mode: this.mode };
  }

  onLobbyMsg(msg) {
    this.got += 1;
    if (!msg || this.isHost) return;
    if (this.hostSid && msg.h && msg.h !== this.hostSid) return;
    if (msg.phase !== 'lobby' && msg.phase !== 'playing') return;
    const changed = this.phase !== msg.phase || this.startsAt !== msg.startsAt;
    this.phase = msg.phase;
    this.startsAt = msg.startsAt || this.startsAt;
    if (changed) this.onLobby(msg);
  }

  requestFull() {
    this.forceFull = true;
  }

  /** Host loop helper: rebroadcast lobby, maybe flip to playing, send a snapshot. */
  hostBeat(world, now, takeEvents) {
    if (!this.isHost) return;
    if (this.phase === 'lobby') {
      const wall = Date.now();
      if (this.present.size >= ROOM_CAP || (this.startsAt && wall >= this.startsAt)) this.markPlaying();
      else if (performance.now() - this.lastLobby > 1000) this.broadcastLobby();
    }
    const full = this.forceFull || performance.now() - this.lastFull >= NET.fullResyncMs;
    const events = takeEvents();
    const msg = buildSnapshot(world, {
      full,
      hostSid: this.sid,
      phase: this.phase === 'unknown' ? 'lobby' : this.phase,
      events,
    });
    if (full) {
      this.forceFull = false;
      this.lastFull = performance.now();
    }
    if (this.channel) {
      void this.channel.send({ type: 'broadcast', event: 'snap', payload: msg }).then((status) => {
        this.sent += 1;
        this.lastSendStatus = status || '';
      });
    }
  }
}

function clamp(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

function round(v) {
  return Math.round(v * 10) / 10;
}

function subscribeWithin(ch, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        resolve(true);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timer);
        resolve(false);
      }
    });
  });
}

function wait(ms) {
  return new Promise((res) => setTimeout(res, ms));
}
