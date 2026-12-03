const KEY_MOVE = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

function statIndex(e) {
  let n = -1;
  if (e.code && e.code.startsWith('Digit')) n = Number(e.code.slice(5));
  else if (e.code && e.code.startsWith('Numpad')) n = Number(e.code.slice(6));
  else if (e.key >= '1' && e.key <= '8') n = Number(e.key);
  if (n >= 1 && n <= 8) return n - 1;
  return -1;
}

export function createInput(canvas) {
  const keys = new Set();
  const pointers = new Map();
  let mx = innerWidth * 0.7;
  let my = innerHeight * 0.45;
  let mouse = false;
  let hudTest = () => false;
  let touchMode = false;
  const edges = { stat: -1, classId: '', respawn: false, start: false, pause: false };
  const toggles = { autoFire: false, autoSpin: false };
  const stick = {
    L: { on: false, ox: 0, oy: 0, dx: 0, dy: 0, id: -1 },
    R: { on: false, ox: 0, oy: 0, dx: 0, dy: 0, id: -1 },
  };
  const heldStatKeys = new Set();
  const statQueue = [];

  const root = document.getElementById('sticks');
  const knobL = document.querySelector('#stick-l .knob');
  const knobR = document.querySelector('#stick-r .knob');
  const baseL = document.getElementById('stick-l');
  const baseR = document.getElementById('stick-r');

  function showSticks(on) {
    if (!root) return;
    root.hidden = !on;
    document.body.classList.toggle('touching', on);
  }

  function placeStick(base, knob, s) {
    if (!base) return;
    base.style.left = s.ox - 54 + 'px';
    base.style.top = s.oy - 54 + 'px';
    if (knob) knob.style.transform = `translate(${s.dx}px, ${s.dy}px)`;
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const stat = statIndex(e);
    if (stat >= 0) {
      e.preventDefault();
      const id = e.code || e.key;
      if (e.repeat || heldStatKeys.has(id)) return;
      heldStatKeys.add(id);
      statQueue.push(stat);
      return;
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (KEY_MOVE[e.code] || e.code === 'Space') e.preventDefault();
    if (e.code === 'KeyE') toggles.autoFire = !toggles.autoFire;
    if (e.code === 'KeyC') toggles.autoSpin = !toggles.autoSpin;
    if (e.code === 'Escape') edges.pause = true;
    if (e.code === 'Enter') edges.respawn = true;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    const stat = statIndex(e);
    if (stat >= 0) heldStatKeys.delete(e.code || e.key);
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, e);
    if (e.pointerType === 'touch') {
      touchMode = true;
      showSticks(true);
      const which = e.clientX < innerWidth * 0.5 ? stick.L : stick.R;
      which.on = true;
      which.id = e.pointerId;
      which.ox = e.clientX;
      which.oy = e.clientY;
      which.dx = 0;
      which.dy = 0;
      placeStick(which === stick.L ? baseL : baseR, which === stick.L ? knobL : knobR, which);
    } else {
      mx = e.clientX;
      my = e.clientY;
      mouse = !hudTest(e.clientX, e.clientY);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') {
      mx = e.clientX;
      my = e.clientY;
      return;
    }
    for (const side of [stick.L, stick.R]) {
      if (!side.on || side.id !== e.pointerId) continue;
      let dx = e.clientX - side.ox;
      let dy = e.clientY - side.oy;
      const mag = Math.hypot(dx, dy) || 1;
      const max = 46;
      if (mag > max) {
        dx = (dx / mag) * max;
        dy = (dy / mag) * max;
      }
      side.dx = dx;
      side.dy = dy;
      placeStick(side === stick.L ? baseL : baseR, side === stick.L ? knobL : knobR, side);
    }
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (e.pointerType !== 'touch') {
      mouse = false;
      return;
    }
    for (const side of [stick.L, stick.R]) {
      if (side.id === e.pointerId) {
        side.on = false;
        side.dx = 0;
        side.dy = 0;
        side.id = -1;
        placeStick(side === stick.L ? baseL : baseR, side === stick.L ? knobL : knobR, side);
      }
    }
    if (!stick.L.on && !stick.R.on) showSticks(false);
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  window.addEventListener('blur', () => {
    keys.clear();
    heldStatKeys.clear();
    mouse = false;
  });

  function axes() {
    if (touchMode && stick.L.on) {
      return { ax: stick.L.dx / 46, ay: stick.L.dy / 46 };
    }
    let ax = 0;
    let ay = 0;
    for (const code of keys) {
      const m = KEY_MOVE[code];
      if (!m) continue;
      ax += m[0];
      ay += m[1];
    }
    return { ax, ay };
  }

  return {
    get touchMode() {
      return touchMode;
    },
    get autoFire() {
      return toggles.autoFire;
    },
    get autoSpin() {
      return toggles.autoSpin;
    },
    set autoFire(v) {
      toggles.autoFire = !!v;
    },
    set autoSpin(v) {
      toggles.autoSpin = !!v;
    },
    pointer() {
      return { x: mx, y: my };
    },
    /** World-space intent. `cam` is in CSS pixels. */
    sample(cam) {
      const { ax, ay } = axes();
      let aimX = cam.x;
      let aimY = cam.y;
      let shoot = false;
      if (touchMode && stick.R.on) {
        const mag = Math.hypot(stick.R.dx, stick.R.dy);
        if (mag > 6) {
          aimX = cam.x + (stick.R.dx / 46) * 400;
          aimY = cam.y + (stick.R.dy / 46) * 400;
        } else {
          aimX = cam.x + Math.cos(cam.angle || 0) * 200;
          aimY = cam.y + Math.sin(cam.angle || 0) * 200;
        }
        shoot = true;
      } else {
        aimX = cam.x + (mx - cam.w / 2) / cam.scale;
        aimY = cam.y + (my - cam.h / 2) / cam.scale;
        shoot = mouse || keys.has('Space');
      }
      return {
        ax,
        ay,
        aimX,
        aimY,
        shoot,
        autoFire: toggles.autoFire || (touchMode && stick.R.on),
        autoSpin: toggles.autoSpin,
      };
    },
    consume() {
      const stats = statQueue.slice();
      statQueue.length = 0;
      const out = {
        stat: stats.length ? stats[0] : edges.stat,
        stats,
        classId: edges.classId,
        respawn: edges.respawn,
        start: edges.start,
        pause: edges.pause,
      };
      edges.stat = -1;
      edges.classId = '';
      edges.respawn = false;
      edges.start = false;
      edges.pause = false;
      return out;
    },
    queueStat(i) {
      edges.stat = i;
    },
    queueClass(id) {
      edges.classId = id;
    },
    queueRespawn() {
      edges.respawn = true;
    },
    queueStart() {
      edges.start = true;
    },
    queuePause() {
      edges.pause = true;
    },
    setHudTest(fn) {
      hudTest = fn;
    },
    hit(buttons, x, y) {
      for (let i = buttons.length - 1; i >= 0; i--) {
        const b = buttons[i];
        if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) return b.id;
      }
      return '';
    },
  };
}
