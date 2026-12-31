// The city's clock, and what the light looks like at each hour of it. Everything about day and night follows from here.
import * as THREE from 'three';
const { lerp, smoothstep, clamp } = THREE.MathUtils, C = h => new THREE.Color(h);
/** Sunrise and sunset, in hours. Lamps come on a little after sunset. */
export const RISE = 6.3, SET = 18.5;
/** Minutes that pass in the city for each second you ride. The dead of night and the middle of the day go by faster. */
export const pace = h => .75 * (1 + 1.5 * (h > 12 ? smoothstep(h, 21, 22) : 1 - smoothstep(h, 4, 5)) + smoothstep(h, 7.8, 8.8) * (1 - smoothstep(h, 14.6, 15.6)));

/* Each hour's look. haze: the horizon (and the air in the distance); mid: the band above it; top: overhead; each clear, overcast, in a storm.
   warm: glow around the sun; lit and shade: the two sides of a cloud; sun: colour and strength of direct light (the moon after dark);
   air and floor: light from the sky and off the ground; dark: 0 by day, 1 at night. */
const K = (h, haze, mid, top, warm, lit, shade, sun, power, air, floor, soft, fog, dark, expose = 1.12) => ({ h, haze: haze.map(C), mid: C(mid), top: top.map(C), warm: C(warm), lit: C(lit), shade: C(shade), sun: C(sun), power, air: C(air), floor: C(floor), soft, fog, dark, expose });
const NIGHT = h => K(h, ['#1a2340', '#1c2234', '#161b28'], '#111935', ['#070b1d', '#0b0f1c', '#0c1018'], '#000000', '#2c3558', '#141a30', '#9db6ff', 1.5, '#6f86c9', '#2b2a3c', 2.3, .0021, 1);
const KEYS = [
  NIGHT(4.9),
  K(5.6, ['#7a5f7c', '#4d4c62', '#33364a'], '#474a7c', ['#1c2852', '#262d45', '#1d2233'], '#3a1810', '#8f6684', '#33345c', '#ffb089', 0, '#8488c4', '#4a4252', 2.1, .0021, .72, 1.18),
  K(6.15, ['#f0a68e', '#a08f98', '#6f7280'], '#c795ab', ['#5671a8', '#6d7690', '#50586a'], '#6b3216', '#ffb9a0', '#85688f', '#ffb27c', .25, '#cdb2c8', '#86705f', 2, .002, .28, 1.16),
  K(6.9, ['#f8cfa2', '#bdb3ad', '#92979c'], '#e2c3b8', ['#6d98c8', '#8595a3', '#69747c'], '#5a3a1c', '#ffe3c4', '#a994a4', '#ffcb92', 2.5, '#ecdcd6', '#a0835f', 1.8, .0019, 0),
  K(8.6, ['#d9dcd6', '#c6c8c6', '#a2a8ab'], '#a9c6d6', ['#5b95cb', '#8b9dab', '#6f7b83'], '#2c2114', '#fffaf0', '#b9bcc4', '#fff0d8', 3.3, '#dfecff', '#a98d6c', 1.8, .0014, 0),
  K(14.6, ['#d9dcd6', '#c6c8c6', '#a2a8ab'], '#a5c5d9', ['#4f8dc8', '#8b9dab', '#6f7b83'], '#2c2114', '#fffaf0', '#b9bcc4', '#fff0d8', 3.4, '#dfecff', '#a98d6c', 1.8, .00135, 0),
  K(16.4, ['#e9d3b6', '#c3bfb8', '#a0a6a9'], '#b9c2c4', ['#6398c6', '#8b9aa5', '#6f7980'], '#46301a', '#fff4e2', '#b8aeb6', '#ffe0b4', 3.3, '#e2e6f4', '#a98d6c', 1.78, .00135, 0),
  K(17.5, ['#f6c88f', '#c6b3a2', '#9a9a9c'], '#e6bfa9', ['#6d92c2', '#8c909f', '#6c727c'], '#6e4118', '#ffe0b0', '#b795a2', '#ffc076', 3.1, '#f2dccf', '#ae875f', 1.8, .0015, 0),
  K(18.1, ['#ffa873', '#c79a90', '#8d868e'], '#f29f9f', ['#7682bd', '#8a8199', '#646676'], '#946414', '#ffc694', '#a2688f', '#ff9850', 2.3, '#f6c4bd', '#ad7a5c', 1.92, .0017, .14, 1.15),
  K(18.5, ['#ff8d72', '#bd838c', '#7d7684'], '#ef7f9f', ['#6a68b0', '#796f91', '#575769'], '#9c6010', '#ffae88', '#7f4c8a', '#ff7844', .85, '#ecb8bc', '#9a6c5c', 2.05, .00175, .36, 1.2),
  K(18.72, ['#f97f88', '#a87587', '#6a6679'], '#d670a4', ['#5355a0', '#665f86', '#494a5e'], '#84440c', '#ff9a8a', '#643f84', '#ff7844', 0, '#d79cc2', '#7f5f68', 2.15, .0018, .52, 1.24),
  K(19, ['#b85f86', '#6f5470', '#44455a'], '#7d5095', ['#2f3778', '#3c3c5e', '#2c3044'], '#2c0f16', '#c06a98', '#443a72', '#9db6ff', 0, '#a18bcb', '#51485c', 2.2, .0019, .74, 1.22),
  K(19.35, ['#4f3f69', '#353650', '#23273a'], '#2f3263', ['#121a42', '#191e34', '#141827'], '#080306', '#57457a', '#20244a', '#9db6ff', .7, '#7b85cb', '#34304a', 2.28, .002, .92, 1.16),
  NIGHT(19.9), NIGHT(28.9),
];
/** Sunsets are never quite the same: some lean rose, some peach, some violet, some a deep orange. */
const MOODS = [['#ff6f98', '#e0609c'], ['#ffae7c', '#ffb0a0'], ['#c06cc8', '#9a5cc0'], ['#ff8040', '#ff8a66'], ['#ff7f86', '#c876c0']].map(l => l.map(C));

const at = (az, up, out) => { const c = Math.cos(up); return out.set(Math.sin(az) * c, Math.sin(up), -Math.cos(az) * c); }, RAD = Math.PI / 180;
export class Day {
  constructor(h = 16.2 + Math.random() * .4) { this.h = h; this.n = 0; this.roll(); this.look = K(0, ['#000', '#000', '#000'], '#000', ['#000', '#000', '#000'], '#000', '#000', '#000', '#000', 0, '#000', '#000', 0, 0, 0); this.sun = new THREE.Vector3(); this.moon = new THREE.Vector3(); this.light = new THREE.Vector3(); this.see(); }
  /** A new day: which way will its sunset lean, and where did the clouds come from? */
  roll() { const i = Math.floor(Math.random() * MOODS.length); this.mood = i === this.mood ? (i + 1) % MOODS.length : i; this.lean = .14 + Math.random() * .24; }
  step(dt) { const was = this.h; this.h += pace(this.h) * dt / 60; if (was < 12 && this.h >= 12) this.roll(); if (this.h >= 24) { this.h -= 24; this.n++; } this.see(); }
  get dark() { return this.look.dark > .62; }
  /** 0 to 1: how far the street lamps have come up. */
  get lamps() { return smoothstep(this.look.dark, .3, .5); }
  get dusk() { return this.h > 17.1 && this.h < 18.9; }
  get text() { const m = Math.floor(this.h * 60 / 5) * 5, h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; }
  see() {
    const h = this.h < 4.9 ? this.h + 24 : this.h, i = KEYS.findIndex((k, n) => h < KEYS[n + 1].h), a = KEYS[i], b = KEYS[i + 1], t = (h - a.h) / (b.h - a.h), L = this.look; // from one hour's look to the next
    for (const k in a) if (k === 'h') continue; else if (Array.isArray(a[k])) a[k].forEach((c, n) => L[k][n].lerpColors(c, b[k][n], t)); else if (a[k].isColor) L[k].lerpColors(a[k], b[k], t); else L[k] = lerp(a[k], b[k], t);
    const glow = smoothstep(this.h, 17.3, 18.3) * (1 - smoothstep(this.h, 18.7, 19.4)) * this.lean, [low, high] = MOODS[this.mood]; if (glow > 0) { L.haze[0].lerp(low, glow); L.mid.lerp(high, glow); L.lit.lerp(low, glow * .6); L.shade.lerp(high, glow * .25); L.air.lerp(high, glow * .3); }
    // the sun goes over by the south and into the sea; the moon comes up behind you as it leaves
    const d = (this.h - RISE) / (SET - RISE); at((112 + d * 134) * RAD, Math.sin(clamp(d, -.3, 1.3) * Math.PI) * 60 * RAD, this.sun); const e = clamp(((this.h < 12 ? this.h + 24 : this.h) - SET) / (24 + RISE - SET), 0, 1); at((95 + e * 150) * RAD, (24 + Math.sin(e * Math.PI) * 32) * RAD, this.moon);
    // one light casts the shadows. It passes from sun to moon (and back) in the minutes when neither gives any
    const night = this.h > 18.86 || this.h < 5.6; if (night) this.light.copy(this.moon); else at((112 + d * 134) * RAD, Math.max(Math.sin(clamp(d, 0, 1) * Math.PI) * 60, 9) * RAD, this.light); return L;
  }
}
