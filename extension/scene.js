// The living scene at the top of the popup: a sky that follows the real time of
// day, the sun or moon crossing it, and simulated water that rises as the next
// reminder gets closer. Everything is drawn on one canvas.

import { SCENE_SUNRISE as SUNRISE, SCENE_SUNSET as SUNSET } from './core.js';

const TAU = Math.PI * 2;
const COLUMNS = 72; // points along the water surface

// hour, sky top, sky horizon, water at the surface, water at the bottom. White
// text has to stay readable on all of them, so none of these go lighter.
const HOURS = [
  [0, '#050a24', '#132f60', '#0c4a6b', '#04202f'],
  [4.5, '#0a1036', '#26306a', '#104a6b', '#052433'],
  [6.3, '#35347a', '#b1566a', '#2a5f7d', '#0a3042'],
  [8.5, '#1f5796', '#3b77a4', '#0e6b8b', '#0a4256'],
  [12, '#0f529a', '#1f78aa', '#0b7090', '#084a60'],
  [16.5, '#17508f', '#37739c', '#0e6a88', '#094559'],
  [18.4, '#3a2b70', '#b45040', '#3a5a78', '#0c3044'],
  [20, '#131a4c', '#4b3a78', '#16506f', '#072a3b'],
  [21.5, '#070e2c', '#16356a', '#0c4a6b', '#04202f'],
  [24, '#050a24', '#132f60', '#0c4a6b', '#04202f'],
];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], t))).join(' ')})`;

function colours(hour) {
  const i = HOURS.findIndex(([h]) => h > hour) - 1;
  const [from, to] = [HOURS[i], HOURS[i + 1]];
  const t = (hour - from[0]) / (to[0] - from[0]);
  return [1, 2, 3, 4].map((k) => mix(from[k], to[k], t));
}

/** 0 by day, 1 by night, with a soft change around dawn and dusk. */
export const nightness = (hour) => (hour < 12 ? 1 - clamp((hour - 4.8) / 1.8) : clamp((hour - 18.6) / 1.8));

/** Where the moon is in its cycle: 0 new, 0.5 full. */
const moonPhase = (ms) => (((ms - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000 / 29.530588853) % 1 + 1) % 1;

// Fixed, repeatable scatter for stars and clouds.
const scatter = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const STARS = Array.from({ length: 70 }, (_, i) => ({ x: scatter(i), y: scatter(i + 99) * 0.75, r: 0.4 + scatter(i + 7) * 0.9, beat: 0.6 + scatter(i + 41) * 2 }));
const CLOUDS = [{ y: 0.3, s: 1, v: 5 }, { y: 0.17, s: 0.65, v: 3 }, { y: 0.44, s: 0.8, v: 7 }];

let lastLevel = 0; // so the water does not refill every time you come back

/** Run a scene on `canvas`. `calm` means reduced motion: a still picture, redrawn on set(). */
export function createScene(canvas, calm) {
  const g = canvas.getContext('2d');
  const height = new Float32Array(COLUMNS); // ripples, pixels above rest
  const speed = new Float32Array(COLUMNS);
  const drops = [];
  const bubbles = Array.from({ length: 9 }, (_, i) => ({ x: scatter(i + 3), y: scatter(i + 20), r: 1.2 + scatter(i) * 2.4 }));
  const shooting = [];
  let level = calm ? 0 : lastLevel;
  let rise = 0;
  let target = 0.2;
  let mood = 'normal';
  let hourNow = 12;
  let energy = 1;
  let lean = 0;
  let leanTo = 0;
  let time = 0;
  let rainbow = 0;
  let previous = 0;
  let w = 0;
  let hgt = 0;

  const column = (x) => clamp(Math.round((x / w) * (COLUMNS - 1)), 0, COLUMNS - 1);
  const swell = (x) =>
    (Math.sin(x * 0.024 + time * 1.5) * 3.4 + Math.sin(x * 0.051 - time * 2.1) * 1.7 + Math.sin(x * 0.011 + time * 0.8) * 2.2) * energy;
  function surface(x) {
    const at = clamp(x / w) * (COLUMNS - 1);
    const i = Math.min(COLUMNS - 2, Math.floor(at));
    return hgt * (1 - level) - lerp(height[i], height[i + 1], at - i) - swell(x) + (x / w - 0.5) * lean * 26;
  }

  function poke(x, power) {
    const c = column(x);
    for (let i = -3; i <= 3; i++) if (speed[c + i] !== undefined) speed[c + i] += power * (1 - Math.abs(i) / 4);
  }

  function splash(strength = 1, x = w * (0.35 + Math.random() * 0.3)) {
    if (calm) return;
    poke(x, -9 * strength);
    for (let i = 0; i < 16 * strength; i++) {
      drops.push({ x: x + (Math.random() - 0.5) * 24, y: surface(x) - 2, vx: (Math.random() - 0.5) * 170 * Math.sqrt(strength), vy: -90 - Math.random() * 170, r: 1.2 + Math.random() * 3 });
    }
  }

  function step(dt) {
    time += dt * (mood === 'paused' ? 0.35 : 1);
    energy = lerp(energy, mood === 'due' ? 1.7 : mood === 'paused' ? 0.35 : 1, dt * 2);
    lean = lerp(lean, leanTo, dt * 4);
    rise += ((target - level) * 26 - rise * 6) * dt; // a spring, so it overshoots a touch
    level += rise * dt;
    lastLevel = level;
    rainbow = Math.max(0, rainbow - dt / 4.5);

    for (let i = 0; i < COLUMNS; i++) {
      const left = height[Math.max(0, i - 1)];
      const right = height[Math.min(COLUMNS - 1, i + 1)];
      speed[i] += (left + right - 2 * height[i]) * 0.24 - height[i] * 0.012;
      speed[i] *= 0.975;
    }
    for (let i = 0; i < COLUMNS; i++) height[i] = clamp(height[i] + speed[i], -34, 34);

    for (const d of drops) {
      d.vy += 620 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.vy > 0 && d.y > surface(d.x)) {
        poke(d.x, -d.r * 0.42);
        d.gone = true;
      }
    }
    for (const b of bubbles) {
      b.y -= dt * (0.09 + b.r * 0.02) * energy;
      if (b.y < 0) Object.assign(b, { x: Math.random(), y: 1 + Math.random() * 0.4 });
    }
    for (const s of shooting) s.age += dt;
    // Now and then something happens on its own.
    if (Math.random() < dt / 14) shooting.push({ x: 0.25 + Math.random() * 0.6, y: Math.random() * 0.25, age: 0 });
    if (mood === 'due' && Math.random() < dt * 1.3) poke(Math.random() * w, -3.5);
    for (const list of [drops, shooting]) {
      for (let i = list.length - 1; i >= 0; i--) if (list[i].gone || list[i].age > 0.9) list.splice(i, 1);
    }
  }

  function drawOrb(hour, now, waterline) {
    const sun = hour >= SUNRISE && hour < SUNSET;
    const p = sun ? (hour - SUNRISE) / (SUNSET - SUNRISE) : ((hour - SUNSET + 24) % 24) / (24 - SUNSET + SUNRISE);
    const slim = hgt < 150;
    const r = slim ? 19 : 29;
    // It crosses the right-hand side, clear of the words on the left.
    const x = slim ? lerp(w - 74, w - 34, p) : lerp(w * 0.56, w * 0.9, p);
    const top = slim ? 66 : 84;
    const base = Math.min(waterline, hgt * 0.86) + r * 0.35;
    const y = lerp(base, Math.min(top, base), Math.sin(Math.PI * p) ** 0.6);
    const low = 1 - Math.sin(Math.PI * p); // 1 near the horizon
    const tint = sun ? mix('#ffd257', '#ff8f52', clamp(low * 1.25)) : 'rgb(214 226 255)';

    const breathe = 1 + Math.sin(time * 1.1) * 0.04;
    const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * (sun ? 4.4 : 3.2) * breathe);
    glow.addColorStop(0, tint.replace(')', ' / .5)'));
    glow.addColorStop(0.35, tint.replace(')', ' / .16)'));
    glow.addColorStop(1, tint.replace(')', ' / 0)'));
    g.fillStyle = glow;
    g.fillRect(0, 0, w, hgt);

    g.save();
    g.translate(x, y);
    if (sun) {
      const face = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
      face.addColorStop(0, '#fffbe6');
      face.addColorStop(1, tint);
      g.fillStyle = face;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
    } else {
      const phase = moonPhase(now);
      g.fillStyle = 'rgb(200 214 255 / .16)';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      if (phase > 0.5) g.scale(-1, 1);
      const k = Math.min(0.55, Math.cos(TAU * phase)); // never thinner than a crescent
      g.beginPath();
      g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
      g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
      g.fillStyle = '#f3f5ff';
      g.fill();
      g.clip();
      g.fillStyle = 'rgb(170 184 222 / .5)';
      for (const [cx, cy, cr] of [[0.45, -0.3, 0.2], [0.2, 0.35, 0.27], [-0.4, -0.1, 0.18], [0.62, 0.3, 0.12], [-0.3, 0.6, 0.14]]) {
        g.beginPath();
        g.arc(cx * r, cy * r, cr * r, 0, TAU);
        g.fill();
      }
    }
    g.restore();
    return { x, y, r, tint };
  }

  function drawSky(hour, night) {
    if (night > 0) {
      for (const s of STARS) {
        g.globalAlpha = night * (0.45 + 0.45 * Math.sin(time * s.beat + s.x * 40));
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(s.x * w, s.y * hgt, s.r, 0, TAU);
        g.fill();
      }
      g.lineCap = 'round';
      for (const s of shooting) {
        const go = s.age / 0.9;
        const x = s.x * w + go * 110;
        const y = s.y * hgt + go * 46;
        const trail = g.createLinearGradient(x, y, x - 46, y - 19);
        trail.addColorStop(0, '#fff');
        trail.addColorStop(1, 'transparent');
        g.globalAlpha = night * Math.sin(Math.PI * go);
        g.strokeStyle = trail;
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 46, y - 19);
        g.stroke();
      }
    }
    g.fillStyle = '#fff';
    for (const c of CLOUDS) {
      g.globalAlpha = lerp(0.13, 0.05, night);
      const span = w + 160;
      const x = ((c.y * 900 + time * c.v) % span) - 80;
      const y = c.y * hgt;
      g.beginPath();
      for (const [dx, dy, r] of [[-30, 3, 11], [-12, -4, 16], [9, -1, 13], [27, 4, 9]]) {
        g.moveTo(x + dx * c.s + r * c.s, y + dy * c.s);
        g.arc(x + dx * c.s, y + dy * c.s, r * c.s, 0, TAU);
      }
      g.fill();
    }
    if (rainbow > 0) {
      const colors = ['#ff6b6b', '#ffb155', '#ffe66b', '#6fe08c', '#63c1ff', '#b48cff'];
      const grow = clamp((1 - rainbow) * 3.2);
      g.lineWidth = 4.5;
      g.lineCap = 'butt';
      colors.forEach((color, i) => {
        g.globalAlpha = Math.min(1, rainbow * 2.5) * 0.7;
        g.strokeStyle = color;
        g.beginPath();
        g.arc(w * 0.55, hgt * 1.02, hgt * 0.86 - i * 4.4, Math.PI, Math.PI + Math.PI * grow);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  }

  /** Fill from the curve `top(x)` down to the bottom edge. */
  function body(top, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, hgt);
    for (let x = 0; x <= w; x += 5) g.lineTo(x, top(x));
    g.lineTo(w, top(w));
    g.lineTo(w, hgt);
    g.fill();
  }

  function drawBoat() {
    const slim = hgt < 150;
    const size = slim ? 0.72 : 1;
    const x = (slim ? w - 104 : w * 0.6) + Math.sin(time * 0.24) * (slim ? 5 : 16);
    const y = surface(x);
    const tilt = Math.atan2(surface(x + 9) - surface(x - 9), 18);
    g.save();
    g.translate(x, y + 3);
    g.rotate(tilt);
    g.scale(size, size);
    const part = (points, fill) => {
      g.fillStyle = fill;
      g.beginPath();
      points.forEach(([px, py]) => g.lineTo(px, py));
      g.fill();
    };
    part([[0, -22], [-10, -4], [0, -4]], '#ffffff'); // a folded paper boat
    part([[0, -22], [10, -4], [0, -4]], '#d5e3ee');
    part([[-19, -7], [0, -4], [0, 4], [-11, 4]], '#f4f9fc');
    part([[19, -7], [0, -4], [0, 4], [11, 4]], '#c3d5e3');
    g.restore();
  }

  function draw() {
    const now = Date.now();
    const hour = Number(canvas.dataset.hour ?? hourNow);
    const night = nightness(hour);
    const [skyTop, skyLow, waterTop, waterLow] = colours(hour);
    const waterline = hgt * (1 - level);

    const air = g.createLinearGradient(0, 0, 0, hgt * 0.85);
    air.addColorStop(0, skyTop);
    air.addColorStop(1, skyLow);
    g.fillStyle = air;
    g.fillRect(0, 0, w, hgt);
    drawSky(hour, night);
    const orb = drawOrb(hour, now, waterline);

    // Two far swells, then the simulated surface in front.
    const far = (x) => waterline - 13 + Math.sin(x * 0.019 - time * 0.7 + 2) * 5 * energy + lean * (x / w - 0.5) * 10;
    const middle = (x) => waterline - 6 + Math.sin(x * 0.028 + time * 0.95) * 4.5 * energy + lean * (x / w - 0.5) * 18;
    g.globalAlpha = 0.55;
    body(far, waterLow);
    g.globalAlpha = 0.8;
    body(middle, waterLow);
    g.globalAlpha = 1;
    drawBoat();

    const sea = g.createLinearGradient(0, waterline - 8, 0, hgt);
    sea.addColorStop(0, waterTop);
    sea.addColorStop(1, waterLow);
    body(surface, sea);

    // The light of the sun or moon, broken up on the water.
    g.fillStyle = orb.tint;
    for (let i = 0; i < 9; i++) {
      const y = surface(orb.x) + 5 + i * 6.5;
      if (y > hgt) break;
      const width = (orb.r * 1.5 - i * 2.4) * (0.65 + 0.35 * Math.sin(time * 2.3 + i * 1.7));
      g.globalAlpha = 0.34 * (1 - i / 9);
      g.beginPath();
      g.roundRect(orb.x - width / 2 + Math.sin(time * 1.4 + i) * 5, y, width, 2.2, 1.1);
      g.fill();
    }

    g.fillStyle = 'rgb(200 240 252)';
    for (const b of bubbles) {
      const top = surface(b.x * w);
      const y = top + b.y * (hgt - top);
      if (b.y > 1) continue;
      g.globalAlpha = 0.28 * Math.min(1, b.y * 6);
      g.beginPath();
      g.arc(b.x * w + Math.sin(time * 2 + b.r * 9) * 3, y, b.r, 0, TAU);
      g.fill();
    }

    g.globalAlpha = 0.5;
    g.strokeStyle = '#d9f5fd';
    g.lineWidth = 1.4;
    g.beginPath();
    for (let x = 0; x <= w; x += 5) g.lineTo(x, surface(x));
    g.stroke();

    g.globalAlpha = 0.92;
    g.fillStyle = '#c9f0fb';
    for (const p of drops) {
      g.beginPath();
      g.ellipse(p.x, p.y, p.r * 0.85, p.r * (1 + Math.min(0.7, Math.abs(p.vy) / 500)), Math.atan2(p.vx, -p.vy) * 0.6, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  function fit() {
    const ratio = window.devicePixelRatio || 1;
    w = canvas.clientWidth;
    hgt = canvas.clientHeight;
    const [cw, ch] = [Math.round(w * ratio), Math.round(hgt * ratio)];
    if (canvas.width !== cw || canvas.height !== ch) [canvas.width, canvas.height] = [cw, ch];
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function frame(ms) {
    if (!canvas.isConnected) return; // the view changed, so stop
    let dt = Math.min(0.05, (ms - previous) / 1000);
    previous = ms;
    fit();
    // Fixed steps keep the water the same on slow and fast screens.
    while (dt > 0) {
      step(1 / 60);
      dt -= 1 / 60;
    }
    draw();
    requestAnimationFrame(frame);
  }
  if (!calm) requestAnimationFrame((ms) => { previous = ms; frame(ms); });

  return {
    canvas,
    set(next) {
      if (next.mood === 'due' && mood !== 'due') requestAnimationFrame(() => splash(1.6));
      ({ level: target, mood, hour: hourNow } = next);
      if (calm) {
        level = target;
        fit();
        draw();
      }
    },
    splash,
    /** The pointer moving over the scene. */
    stroke(x, y, dx) {
      leanTo = x / w - 0.5;
      if (Math.abs(y - surface(x)) < 26) poke(x, clamp(Math.abs(dx) * 0.16, 0, 2.6));
    },
    leave() {
      leanTo = 0;
    },
    celebrate() {
      if (calm) return;
      splash(3, w * 0.5);
      rainbow = 1;
      for (let i = 0; i < 4; i++) shooting.push({ x: 0.1 + i * 0.2, y: Math.random() * 0.25, age: -i * 0.25 });
    },
  };
}
