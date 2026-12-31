// Builds the 3D city from public/city.json: ground, streets, buildings, shopfronts, trees, sea and sky.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, WALK } from './surface.js';
import { drawRoads, wettable } from './roads.js';
import { dressStreets } from './street.js';
import { dividerPlan, drawDividers } from './divider.js';
export { rng };

const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push(new THREE.Vector2(a[i] / 10, a[i + 1] / 10)); return o; };
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
export const texture = (w, h, draw, repeat) => {
  const t = new THREE.CanvasTexture(canvas(w, h, draw)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};
export const HAZE = new THREE.Color('#e9cdb0');
/** Where the light that casts shadows comes from: the sun, or the moon after dark. */
export const SUN = new THREE.Vector3(-.62, .5, .42).normalize();

/** Shared by every shader that cares about the time of day or the weather. */
export const ENV = { night: { value: 0 }, rain: { value: 0 }, wet: { value: 0 }, cloud: { value: 0 }, gust: { value: 1 }, mir: { value: null }, mirM: { value: new THREE.Matrix4() }, mirOn: { value: 0 }, top: { value: new THREE.Color('#6b99c2') }, ...Object.fromEntries(['mid', 'warm', 'lit', 'shade', 'gold'].map(k => [k, { value: new THREE.Color() }])), disc: { value: new THREE.Vector3(0, 1, 0) }, moon: { value: new THREE.Vector3(0, 1, 0) }, seed: { value: new THREE.Vector2(Math.random() * 60, Math.random() * 60) }, haze: { value: HAZE }, sun: { value: SUN }, t: { value: 0 }, flood: { value: 0 }, flash: { value: 0 }, bolt: { value: 0 }, flashAt: { value: new THREE.Vector3(1, .3, 0) } };
/** Soft round light, for lamp pools and headlight beams. */
export const glowMat = () => new THREE.MeshBasicMaterial({ map: texture(128, 128, (x, w) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#777'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, w, w); }), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, forceSinglePass: true, fog: false, side: THREE.DoubleSide });
/** Windows and shopfronts that light up after dark. */
function lights(mat, shop) {
  mat.onBeforeCompile = s => { s.uniforms.night = ENV.night; s.vertexShader = s.vertexShader.replace('void main() {', 'attribute float lit; varying float vLit;\nvoid main() { vLit = lit;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float night; varying float vLit;\nvoid main() {').replace('#include <emissivemap_fragment>', shop
      ? 'totalEmissiveRadiance += min(1., night * 1.5) * step(.5, vMapUv.y) * step(.3, vLit) * sampledDiffuseColor.rgb * vec3(1.5, 1.2, .8);'
      : `float room = fract(sin(floor(vMapUv.y) * 12.99 + vLit * 78.2) * 43758.5); float glass = 1. - smoothstep(.1, .34, dot(sampledDiffuseColor.rgb, vec3(.33)));
         totalEmissiveRadiance += min(1., night * 1.3) * step(.52, room) * smoothstep(0., .05, night - .12 - (room - .52) * 1.5) * glass * mix(vec3(1., .62, .26), vec3(.75, .88, 1.), step(.9, room)) * (.55 + room * .5);`); };
  mat.customProgramCacheKey = () => 'lights' + shop; return mat;
}
/** Collects quads and triangles into one mesh. Plain number arrays that double when full: this runs for every wall in the city, so it decides how long loading takes. */
export class Bag {
  k = 0; room = 0; lit = 0; P = null; N = null; U = null; C = null; L = null;
  get p() { return { length: this.k * 3 }; }
  grow() { const n = this.room ? this.room * 2 : 96, up = (a, w) => { const b = new Float32Array(n * w); if (a) b.set(a); return b; }; this.P = up(this.P, 3); this.N = up(this.N, 3); this.U = up(this.U, 2); this.C = up(this.C, 3); this.L = up(this.L, 1); this.room = n; }
  vert(a, n, u, v, c) { if (this.k === this.room) this.grow(); const k = this.k++, i = k * 3, { P, N, U, C } = this; P[i] = a[0]; P[i + 1] = a[1]; P[i + 2] = a[2]; N[i] = n[0]; N[i + 1] = n[1]; N[i + 2] = n[2]; U[k * 2] = u; U[k * 2 + 1] = v; C[i] = c[0]; C[i + 1] = c[1]; C[i + 2] = c[2]; this.L[k] = this.lit; }
  tri(a, b, c, n, ua, ub, uc, col) { this.vert(a, n, ua[0], ua[1], col); this.vert(b, n, ub[0], ub[1], col); this.vert(c, n, uc[0], uc[1], col); }
  quad(a, b, c, d, n, uv, col) { const u0 = uv[0], v0 = uv[1], u1 = uv[2], v1 = uv[3]; this.vert(a, n, u0, v0, col); this.vert(b, n, u1, v0, col); this.vert(c, n, u1, v1, col); this.vert(a, n, u0, v0, col); this.vert(c, n, u1, v1, col); this.vert(d, n, u0, v1, col); }
  mesh(mat, cast, receive = true) {
    const g = new THREE.BufferGeometry(), k = this.k, put = (name, a, w) => g.setAttribute(name, new THREE.BufferAttribute(a ? a.slice(0, k * w) : new Float32Array(0), w));
    put('position', this.P, 3); put('normal', this.N, 3); put('uv', this.U, 2); put('color', this.C, 3); put('lit', this.L, 1); this.P = this.N = this.U = this.C = this.L = null; this.room = 0;
    const m = new THREE.Mesh(g, mat); m.castShadow = !!cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; return m;
  }
}
const WHITE = [1, 1, 1], UP = [0, 1, 0];
/** Flat polygons (with holes) at height y, textured in world space. */
export function flat(bag, rings, y, scale, col = WHITE) {
  const [outer, ...holes] = rings.map(pts); if (outer.length < 3) return;
  const all = [outer, ...holes].flat();
  for (let [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    a = all[a]; b = all[b]; c = all[c]; if (!a || !b || !c) continue;
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) [b, c] = [c, b];
    const v = p => [p.x, y, p.y], t = p => [p.x * scale, p.y * scale];
    bag.tri(v(a), v(b), v(c), UP, t(a), t(b), t(c), col);
  }
}
export function speckle(x, w, h, base, n, tones, max = 3) {
  x.fillStyle = base; x.fillRect(0, 0, w, h); const r = rng(n);
  for (let i = 0; i < n; i++) { x.fillStyle = tones[i % tones.length]; const s = .6 + r() * max; x.fillRect(r() * w, r() * h, s, s); }
}

// ---- painted wall textures ----------------------------------------------------
const COLS = 8, CW = 256;
function facade(x) {
  const r = rng(11);
  for (let i = 0; i < COLS; i++) {
    x.save(); x.beginPath(); x.rect(i * CW, 0, CW, 256); x.clip(); x.translate(i * CW, 0);
    x.fillStyle = '#f3efe8'; x.fillRect(0, 0, CW, 256);
    for (let k = 0; k < 26; k++) { x.fillStyle = `rgba(70,60,50,${r() * .05})`; x.fillRect(r() * 256, r() * 256, 4 + r() * 26, 20 + r() * 120); }
    x.fillStyle = 'rgba(60,50,40,.28)'; x.fillRect(0, 250, CW, 6); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(0, 0, CW, 5);
    const win = (a, b, w, h, panes = 2) => {
      x.fillStyle = 'rgba(40,30,30,.35)'; x.fillRect(a - 10, b - 12, w + 20, 12 + h);          // shade under the ledge
      x.fillStyle = '#fffdf8'; x.fillRect(a - 14, b - 18, w + 28, 10); x.fillRect(a - 5, b - 5, w + 10, h + 10);
      const g = x.createLinearGradient(a, b, a + w, b + h); g.addColorStop(0, '#31475a'); g.addColorStop(.5, '#7f97a3'); g.addColorStop(1, '#26333f'); x.fillStyle = g; x.fillRect(a, b, w, h);
      x.fillStyle = ['#d8b98a', '#b9c7c0', '#c98d7d', '#e8e0cc'][Math.floor(r() * 4)]; x.globalAlpha = .55; x.fillRect(a, b, w * .3, h); x.globalAlpha = 1;
      x.fillStyle = '#e9e4da'; for (let k = 1; k < panes; k++) x.fillRect(a + w * k / panes - 2, b, 5, h); x.fillRect(a - 9, b + h + 3, w + 18, 7);
    };
    const bars = (a, b, w, h) => { x.strokeStyle = '#4a4744'; x.lineWidth = 2.5; for (let k = 0; k <= w; k += 13) { x.beginPath(); x.moveTo(a + k, b); x.lineTo(a + k, b + h); x.stroke(); } x.strokeRect(a, b, w, h); };
    const balcony = laundry => {
      x.fillStyle = '#6e645d'; x.fillRect(18, 34, 220, 206); x.fillStyle = '#39434a'; x.fillRect(120, 60, 92, 180); x.fillStyle = '#aebdc2'; x.fillRect(126, 66, 38, 170); x.fillStyle = '#8c5f3e'; x.fillRect(40, 62, 56, 178);
      if (laundry) { x.strokeStyle = '#d8d2c4'; x.lineWidth = 2; x.beginPath(); x.moveTo(20, 84); x.quadraticCurveTo(128, 98, 236, 84); x.stroke(); const shirt = (a, c) => { x.fillStyle = c; x.beginPath(); for (const [i, j] of [[8, 88], [36, 88], [48, 104], [39, 110], [36, 104], [36, 138], [8, 138], [8, 104], [5, 110], [-4, 104]]) x.lineTo(a + i, j); x.fill(); }; shirt(34, '#c8785f'); shirt(170, '#dfe4e2'); x.fillStyle = '#7fa3b0'; x.fillRect(102, 91, 40, 44); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(102, 124, 40, 5); }
      x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(18, 34, 220, 26); x.fillStyle = '#fbf7ef'; x.fillRect(10, 160, 236, 10); x.fillRect(10, 236, 236, 14); x.fillStyle = '#5a5550'; for (let k = 18; k < 240; k += 14) x.fillRect(k, 168, 4, 70);
    };
    const pipe = a => { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(a + 7, 0, 6, 256); x.fillStyle = '#c9c0b2'; x.fillRect(a, 0, 8, 256); };
    if (i === 0) { pipe(60); pipe(84); win(150, 90, 46, 60, 1); }
    if (i === 1) win(58, 70, 140, 116, 3);
    if (i === 2) { win(62, 78, 132, 108); bars(50, 66, 156, 132); for (let k = 0; k < 7; k++) { x.fillStyle = ['#3f7d3a', '#5c9a45', '#2f6432'][k % 3]; x.beginPath(); x.arc(62 + k * 22, 188, 13, 0, 7); x.fill(); } }
    if (i === 3) balcony(false);
    if (i === 4) balcony(true);
    if (i === 5) { win(36, 72, 104, 112); x.fillStyle = '#ddd9cf'; x.fillRect(166, 122, 66, 46); x.fillStyle = '#8b8881'; x.beginPath(); x.arc(192, 145, 17, 0, 7); x.fill(); x.fillStyle = '#4b4a47'; for (let k = 0; k < 5; k++) x.fillRect(214, 128 + k * 8, 14, 3); }
    if (i === 6) { win(24, 60, 208, 140, 4); }
    if (i === 7) { win(40, 84, 66, 96); win(150, 84, 66, 96); }
    x.restore();
  }
}
const SIGNS = [['लक्ष्मी टेलर्स', 'LAXMI TAILORS', '#9e1b32', '#ffe9a8'], ['', 'MOBILE POINT', '#0c5fa8', '#fff'], ['किराणा', 'NEW KIRANA', '#1e7a46', '#fff'], ['', 'SHUTTER', '', ''], ['सलून', 'STAR SALON', '#5b2a86', '#ffe14d'], ['', 'BOOK DEPOT', '#c7681c', '#fff'], ['', 'SHUTTER', '', ''], ['स्टील', 'STEEL CENTRE', '#27323f', '#dfe8ee']];
function shops(x) {
  const r = rng(5), F = '"Anek", sans-serif';
  SIGNS.forEach(([hi, en, bg, fg], i) => {
    x.save(); x.beginPath(); x.rect(i * CW, 0, CW, 256); x.clip(); x.translate(i * CW, 0);
    x.fillStyle = '#b9ada0'; x.fillRect(0, 0, CW, 256);
    if (en === 'SHUTTER') {
      x.fillStyle = i === 3 ? '#5f7f8f' : '#8d8a83'; x.fillRect(12, 26, 232, 222); for (let k = 30; k < 246; k += 10) { x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(12, k, 232, 3); x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(12, k + 4, 232, 2); }
      x.fillStyle = 'rgba(120,60,20,.18)'; for (let k = 0; k < 12; k++) x.fillRect(20 + r() * 200, 120, 6 + r() * 20, 128);
    } else {
      const g = x.createLinearGradient(0, 80, 0, 250); g.addColorStop(0, '#ffe2a6'); g.addColorStop(.4, '#a87946'); g.addColorStop(1, '#38281d'); x.fillStyle = g; x.fillRect(12, 76, 232, 172);
      const C = ['#d1495b', '#edae49', '#00798c', '#66a182', '#f1ede2', '#2e4057', '#e07a3f'];
      for (let row = 0; row < 4; row++) { x.fillStyle = '#4d3524'; x.fillRect(16, 112 + row * 28, 224, 4); for (let k = 18; k < 232;) { const w = 8 + r() * 14, h = 10 + r() * 13; x.fillStyle = C[Math.floor(r() * C.length)]; x.fillRect(k, 112 + row * 28 - h, w, h); k += w + 2; } }
      x.fillStyle = '#7b5636'; x.fillRect(12, 208, 150, 42); x.fillStyle = '#d9c8ad'; x.fillRect(8, 202, 158, 9);
      x.fillStyle = bg; x.fillRect(4, 8, 248, 62); x.strokeStyle = fg; x.lineWidth = 2; x.strokeRect(9, 13, 238, 52); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
      if (hi) { x.font = `700 28px ${F}`; x.fillText(hi, 128, 30, 224); x.font = `600 17px ${F}`; x.fillText(en, 128, 53, 224); } else { x.font = `700 32px ${F}`; x.fillText(en, 128, 42, 224); }
    }
    x.restore();
    // second row: plain ground floors for the side streets
    x.save(); x.beginPath(); x.rect(i * CW, 256, CW, 256); x.clip(); x.translate(i * CW, 256);
    x.fillStyle = '#efe9df'; x.fillRect(0, 0, CW, 256); x.fillStyle = '#a89c8f'; x.fillRect(0, 214, CW, 42); for (let k = 0; k < 14; k++) { x.fillStyle = `rgba(60,50,40,${r() * .09})`; x.fillRect(r() * 256, 60 + r() * 90, 6 + r() * 30, 120); }
    if (i % 4 === 0) { x.fillStyle = '#4c4038'; x.fillRect(66, 52, 124, 204); x.fillStyle = ['#7a3e23', '#2f5d62'][i >> 2]; x.fillRect(76, 60, 104, 196); x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 3; x.strokeRect(88, 74, 34, 80); x.strokeRect(134, 74, 34, 80); }
    if (i % 4 === 1) { x.fillStyle = '#332f2d'; x.fillRect(14, 40, 228, 216); x.fillStyle = '#8f8578'; x.fillRect(118, 40, 20, 216); }
    if (i % 4 === 2) { x.fillStyle = '#e4ded3'; x.fillRect(44, 66, 168, 110); x.fillStyle = '#3c4d59'; x.fillRect(52, 74, 152, 94); x.strokeStyle = '#4a4744'; x.lineWidth = 3; for (let k = 52; k < 206; k += 14) { x.beginPath(); x.moveTo(k, 70); x.lineTo(k, 172); x.stroke(); } }
    x.restore();
  });
}
const PAINT = ['#f1e3cb', '#e9d2b0', '#dfc9bd', '#cfd9d2', '#f0d9a6', '#d9b8a2', '#c9d3dc', '#efe9df', '#e3b98c', '#d7dfc4', '#e8c4b5', '#bfcdd0'].map(c => new THREE.Color(c));

// ---- plants -------------------------------------------------------------------
const paint = (g, fn) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color(); for (let i = 0; i < p.count; i++) { fn(k, p.getX(i), p.getY(i), p.getZ(i), i); k.toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
export const tint = (g, hex) => { const c = new THREE.Color(hex); return paint(g, k => k.copy(c)); };
export const merge = list => mergeGeometries(list);
/** Draws only the copies near the camera. items: {x,z,ry,s,y} */
/** Phones and tablets: same city, but small road details stop a little nearer. */
export const HANDHELD = typeof matchMedia === 'function' && (matchMedia('(pointer:coarse)').matches || innerWidth <= 760);
let nth = 0;
/** Many copies of one thing. Only those close by and in (or nearly in) view are sent to the graphics chip. */
export class Near {
  constructor(scene, geo, mat, items, max, radius, cast = true) {
    this.r = radius; this.max = max; this.grid = new Map(); this.step = 17 + nth++ * 3.7 % 13; // they refresh at different moments, so no single frame does it all
    for (const i of items) { const k = Math.floor(i.x / 60) + ',' + Math.floor(i.z / 60); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(i); }
    this.mesh = new THREE.InstancedMesh(geo, mat, max); this.mesh.frustumCulled = false; this.mesh.castShadow = cast; this.mesh.receiveShadow = true; this.mesh.count = 0; scene.add(this.mesh);
    this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ'; this.at = [1e9, 1e9]; this.tinted = items.some(i => i.c); if (this.tinted) this.mesh.setColorAt(0, new THREE.Color());
    this.all = new Float32Array(max * 16); this.hues = this.tinted ? new Float32Array(max * 3) : null; this.n = 0; this.seen = [1e9, 1e9, 0, 0];
  }
  redraw() { const [x, z] = this.at; this.at = [1e9, 1e9]; this.update(x, z, this.eye); }
  /** eye: { x, z, dx, dz, half } – where the camera is, which way it looks, and half its angle of view. */
  update(x, z, eye) {
    this.eye = eye; let fresh = false;
    if (Math.hypot(x - this.at[0], z - this.at[1]) >= this.step) {
      this.at = [x, z]; fresh = true; const c = Math.ceil(this.r / 60), gx = Math.floor(x / 60), gz = Math.floor(z / 60), hit = [];
      for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) for (const t of this.grid.get(gx + i + ',' + (gz + j)) || []) { const d = Math.hypot(t.x - x, t.z - z); if (d < this.r) hit.push([d, t]); }
      hit.sort((a, b) => a[0] - b[0]); const n = this.n = Math.min(this.max, hit.length);
      for (let i = 0; i < n; i++) { const t = hit[i][1]; this.o.position.set(t.x, t.y || 0, t.z); this.o.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0); const s = t.s || 1; this.o.scale.set(s, t.sy || s, s); if (this.tinted) (t.c || PLAIN).toArray(this.hues, i * 3); this.o.updateMatrix(); this.o.matrix.toArray(this.all, i * 16); }
    }
    const v = this.seen; if (!fresh && eye && Math.hypot(eye.x - v[0], eye.z - v[1]) < 6 && eye.dx * v[2] + eye.dz * v[3] > .992 && eye.half === v[4]) return;
    const A = this.all, to = this.mesh.instanceMatrix, hue = this.mesh.instanceColor; let k = 0; if (eye) this.seen = [eye.x, eye.z, eye.dx, eye.dz, eye.half];
    for (let i = 0; i < this.n; i++) {
      // whatever is near enough to throw a shadow into view stays, even behind you
      if (eye) { const dx = A[i * 16 + 12] - eye.x, dz = A[i * 16 + 14] - eye.z, d = Math.hypot(dx, dz); if (d > 50 && Math.acos(Math.max(-1, Math.min(1, (dx * eye.dx + dz * eye.dz) / d))) > eye.half + .22 + 9 / d) continue; }
      for (let q = 0; q < 16; q++) to.array[k * 16 + q] = A[i * 16 + q]; if (hue) for (let q = 0; q < 3; q++) hue.array[k * 3 + q] = this.hues[i * 3 + q]; k++;
    }
    this.mesh.count = k; for (const [a, w] of [[to, 16], [hue, 3]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, k * w); a.needsUpdate = k > 0; }
  }
}
const PLAIN = new THREE.Color('#fff');

export function buildCity(scene, city, nav, stores, surf) {
  const r = rng(3), near = [], anim = [];
  const std = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });

  // ground layers
  const layer = (polys, y, scale, mat, tiled, lay = 0) => { const one = tiled ? null : new Bag(); if (tiled) for (let i = 0; i < polys.length; i += 3) { const b = new Bag(); for (const p of polys.slice(i, i + 3)) for (const q of p) flat(b, q, y, scale); if (b.p.length) { const m = b.mesh(mat); m.layers.set(lay); scene.add(m); } } else for (const p of polys) flat(one, p, y, scale); if (one?.p.length) scene.add(one.mesh(mat)); };
  const soil = texture(256, 256, (x, w, h) => speckle(x, w, h, '#b9a07f', 3000, ['#ae9472', '#c7b08f', '#a58c6c', '#9a9a68']), true);
  const grass = texture(256, 256, (x, w, h) => speckle(x, w, h, '#7d9a4c', 5000, ['#6d8c42', '#8daa57', '#99ae5f', '#5f7d3b']), true);
  const rock = texture(256, 256, (x, w, h) => { speckle(x, w, h, '#a48c72', 1800, ['#8b745e', '#bfa88a', '#6f6053'], 9); }, true);
  const tar = texture(512, 512, (x, w, h) => speckle(x, w, h, '#6c6b70', 15000, ['#626167', '#76767c', '#5b5a60', '#807f85'], 2.2), true);
  const pave = texture(512, 512, (x, w, h) => { // four sorts of tile laid by four different contractors
    const q = rng(41), sets = [['#b9ac9b', '#c4b8a7', '#aca08f'], ['#a8644c', '#b5705a', '#9a5a45'], ['#b9ac9b', '#c9bfae', '#a59987'], ['#9c988f', '#a8a49b', '#8f8b82']]; x.fillStyle = '#7d7162'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const k = (Math.floor(i / 8) + Math.floor(j / 8) * 2 + (q() < .06 ? 1 : 0)) % 4, c = sets[k], g = q() < .03 ? 3 : 1.5; x.fillStyle = q() < .03 ? '#6f6455' : c[Math.floor(q() * 3)]; x.fillRect(i * 32 + g, j * 32 + g, 32 - g * 2, 32 - g * 2); if (k === 3) { x.fillStyle = 'rgba(60,55,48,.25)'; for (let d = 6; d < 30; d += 8) x.fillRect(i * 32 + 3, j * 32 + d, 26, 2); } if (q() < .07) { x.strokeStyle = 'rgba(40,32,26,.6)'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(i * 32 + q() * 32, j * 32); x.lineTo(i * 32 + q() * 32, j * 32 + 32); x.stroke(); } }
    for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${i % 5 ? '60,48,36' : '150,40,26'},${.05 + q() * .1})`; x.beginPath(); x.ellipse(q() * w, q() * h, 8 + q() * 46, 6 + q() * 30, q() * 3, 0, 7); x.fill(); } for (let i = 0; i < 2600; i++) { x.fillStyle = i % 2 ? 'rgba(50,40,32,.2)' : 'rgba(255,248,236,.14)'; x.fillRect(q() * w, q() * h, 1.6, 1.6); }
  }, true);
  layer(city.land, -.12, .12, std({ map: soil }));
  layer(city.shore, -.05, .09, std({ map: rock }));
  layer(city.parks, 0, .15, std({ map: grass }));
  layer(city.ponds, .03, 1, std({ color: '#5f8a86' }));
  layer(city.roads, .03, .13, wettable(std({ map: tar })), true, 1);
  layer(city.walks, WALK, .19, wettable(std({ map: pave }), { macro: .2, soak: .55 }), true, 1);
  const divider = dividerPlan(nav, surf, city), art = drawRoads(scene, city, nav, surf, city.walks.flatMap(t => t.flatMap(poly => poly.map(pts))));
  for (const l of city.rail) { const p = pts(l), b = new Bag(); for (let i = 1; i < p.length; i++) { const a = p[i - 1], c = p[i], d = a.distanceTo(c), nx = -(c.y - a.y) / d, nz = (c.x - a.x) / d; for (const [o, w, y, col] of [[0, 3.2, .02, [.42, .37, .33]], [-.75, .16, .16, [.7, .68, .66]], [.75, .16, .16, [.7, .68, .66]]]) { const q = (P, k) => [P.x + nx * (o + k * w / 2), y, P.y + nz * (o + k * w / 2)]; b.quad(q(a, 1), q(c, 1), q(c, -1), q(a, -1), UP, [0, 0, 1, 1], col); } } scene.add(b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))); }

  // buildings, in chunks so the ones behind you are skipped
  const facadeT = texture(COLS * CW, 256, facade); facadeT.wrapT = THREE.RepeatWrapping;
  const shopT = texture(COLS * CW, 512, shops);
  const mats = [lights(std({ map: facadeT }), false), lights(std({ map: shopT }), true), std()], chunks = new Map(), walls = new Map(), tanks = [];
  const addWall = (a, b) => { const x0 = Math.floor(Math.min(a.x, b.x) / 12), x1 = Math.floor(Math.max(a.x, b.x) / 12), z0 = Math.floor(Math.min(a.y, b.y) / 12), z1 = Math.floor(Math.max(a.y, b.y) / 12); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + ',' + j; (walls.get(k) || walls.set(k, []).get(k)).push([a.x, a.y, b.x, b.y]); } };
  const inset = 2 / (COLS * CW);
  for (const [levels, shop, ring] of city.buildings) {
    const p = pts(ring), k = Math.floor(p[0].x / 160) + ',' + Math.floor(p[0].y / 160);
    const [F, G, T] = chunks.get(k) || chunks.set(k, [new Bag(), new Bag(), new Bag()]).get(k);
    const c = PAINT[Math.floor(r() * PAINT.length)].clone().multiplyScalar(.86 + r() * .14), col = c.toArray(), trim = c.clone().lerp(new THREE.Color('#fff'), .45).toArray(), awn = new THREE.Color(['#b5402f', '#2c6e8f', '#d99b2b', '#3c7a4b', '#e6dfd0'][Math.floor(r() * 5)]);
    const g = 3.5, top = g + (levels - 1) * 3.1, main = Math.floor(r() * 8), alt = Math.floor(r() * 8);
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], l = a.distanceTo(b); if (l < .3) return; addWall(a, b);
      const n = [(b.y - a.y) / l, 0, -(b.x - a.x) / l], at = (s, y, o = 0) => [b.x + (a.x - b.x) * s + n[0] * o, y, b.y + (a.y - b.y) * s + n[2] * o];
      const m = Math.max(1, Math.round(l / 3.7));
      for (let q = 0; q < m; q++) {
        const s0 = q / m, s1 = (q + 1) / m, tiny = l / m < 2, v = tiny ? 0 : q === 0 || q === m - 1 || r() < .5 ? main : alt;
        F.lit = r(); G.lit = r();
        if (levels > 1) F.quad(at(s0, g), at(s1, g), at(s1, top), at(s0, top), n, [v / COLS + inset, 0, tiny ? v / COLS + .02 : (v + 1) / COLS - inset, levels - 1], col);
        const sv = Math.floor(r() * 8), row = shop && !tiny ? .5 : 0;
        G.quad(at(s0, 0), at(s1, 0), at(s1, g), at(s0, g), n, [sv / COLS + inset, row + .002, tiny ? sv / COLS + .02 : (sv + 1) / COLS - inset, row + .498], shop && !tiny ? WHITE : col);
        if (shop && !tiny && r() < .6) { const y1 = 2.55, y0 = 2.15, o = 1.05, L = l, sl = [n[0] * .35, .93, n[2] * .35], ac = awn.toArray(); T.quad(at(s0, y0, o), at(s1, y0, o), at(s1, y1, .02), at(s0, y1, .02), sl, [0, 0, 1, 1], ac); T.quad(at(s0, y0 - .22, o), at(s1, y0 - .22, o), at(s1, y0, o), at(s0, y0, o), n, [0, 0, 1, 1], [1, .97, .9]); }
      }
      // floor slab above the shops, and the parapet
      for (const [y, h, o] of [[g - .12, .24, .28], [top, .85, .1]]) { T.quad(at(0, y, o), at(1, y, o), at(1, y + h, o), at(0, y + h, o), n, [0, 0, 1, 1], trim); T.quad(at(0, y + h, o), at(1, y + h, o), at(1, y + h, -.12), at(0, y + h, -.12), UP, [0, 0, 1, 1], trim); }
      T.quad(at(1, top, -.12), at(0, top, -.12), at(0, top + .85, -.12), at(1, top + .85, -.12), n.map(v => -v), [0, 0, 1, 1], trim);
    });
    flat(T, [ring], top + .04, 1, [.62, .57, .52]);
    const cx = p.reduce((s, q) => s + q.x, 0) / p.length, cz = p.reduce((s, q) => s + q.y, 0) / p.length;
    if (r() < .7) for (let q = 0; q < 1 + r() * 2; q++) tanks.push({ x: cx + q * 1.7, z: cz + r(), y: top, s: .8 + r() * .5 });
  }
  for (const c of chunks.values()) c.forEach((b, i) => b.p.length && scene.add(b.mesh(mats[i], true)));
  near.push(new Near(scene, merge([tint(new THREE.CylinderGeometry(.7, .75, 1.3, 12).translate(0, 1.35, 0), '#23262a'), tint(new THREE.CylinderGeometry(.3, .7, .28, 12).translate(0, 2.1, 0), '#2d3035'), tint(new THREE.BoxGeometry(1.5, .7, 1.5).translate(0, .35, 0), '#a89d8f')]), std(), tanks, 500, 420));

  // trees, stalls, lamps, parked vehicles, roadworks
  const street = dressStreets(scene, city, nav, stores, surf, art), { pools } = street; near.push(...street.near, ...drawDividers(scene, divider));

  // the sea and the cable-stayed bridge
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: ENV,
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform float t, night, rain; uniform vec3 sun, haze, mid, gold;
      void main(){ vec3 v=normalize(cameraPosition-w); float d=length(cameraPosition-w), f=1./(1.+d*.004);
        vec2 g=vec2(cos(w.x*.35+t)+.6*cos(w.x*.9+w.z*.7-t*1.6)+.4*cos(w.z*1.7+t*2.), sin(w.z*.42-t*.9)+.6*sin(w.z*1.1-w.x*.6+t*1.3)+.4*sin(w.x*1.9-t*2.2))*.07*f;
        vec3 n=normalize(vec3(g.x,1.,g.y)); float fr=pow(1.-max(dot(n,v),0.),4.); vec3 h=normalize(sun+v);
        vec3 c=mix(mix(vec3(.13,.33,.36),vec3(.02,.05,.1),max(night,rain*.45)),mix(haze,mid,.45),fr*.85)+gold*(pow(max(dot(n,h),0.),140.)*1.1+pow(max(dot(n,h),0.),24.)*.16)*(1.-rain);
        gl_FragColor=vec4(mix(c,haze,1.-exp(-d*.00045)),1.);
        #include <colorspace_fragment>
      }` }));
  water.position.y = -1.3; scene.add(water); 
  {
    const b = new Bag(), grey = [.83, .8, .76], dark = [.6, .58, .56];
    const box = (x, y, z, w, h, d) => { for (const [n, q] of [[[1, 0, 0], [[w, -h, d], [w, -h, -d], [w, h, -d], [w, h, d]]], [[-1, 0, 0], [[-w, -h, -d], [-w, -h, d], [-w, h, d], [-w, h, -d]]], [[0, 0, 1], [[-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d]]], [[0, 0, -1], [[w, -h, -d], [-w, -h, -d], [-w, h, -d], [w, h, -d]]], [UP, [[-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d]]]]) b.quad(...q.map(v => [x + v[0], y + v[1], z + v[2]]), n, [0, 0, 1, 1], grey); };
    const line = [];
    for (const l of city.link) { const p = pts(l); for (let i = 1; i < p.length; i++) { const a = p[i - 1], c = p[i], d = a.distanceTo(c), nx = -(c.y - a.y) / d * 5, nz = (c.x - a.x) / d * 5, y = 11; for (const [y0, col] of [[y, [.5, .5, .52]]]) b.quad([a.x + nx, y0, a.y + nz], [c.x + nx, y0, c.y + nz], [c.x - nx, y0, c.y - nz], [a.x - nx, y0, a.y - nz], UP, [0, 0, 1, 1], col); for (const k of [1, -1]) b.quad([a.x + nx * k, y - 2.2, a.y + nz * k], [c.x + nx * k, y - 2.2, c.y + nz * k], [c.x + nx * k, y + 1, c.y + nz * k], [a.x + nx * k, y + 1, a.y + nz * k], [nx * k / 5, 0, nz * k / 5], [0, 0, 1, 1], k > 0 ? grey : dark); for (let s = 25; s < d; s += 50) box(a.x + (c.x - a.x) * s / d, 4, a.y + (c.y - a.y) * s / d, 1.4, 6, 1.4); } }
    // twin towers with fanned cables, placed on the long straight over the bay
    const long = city.link.map(pts).filter(p => p.length > 1).sort((a, c) => c[0].distanceTo(c.at(-1)) - a[0].distanceTo(a.at(-1)))[0], A = long[0].y < long.at(-1).y ? long[0] : long.at(-1), B = A === long[0] ? long.at(-1) : long[0], D = B.clone().sub(A).normalize(), M = A.clone().addScaledVector(D, 640);
    for (const o of [-9, 17]) { const cx = M.x - D.y * o, cz = M.y + D.x * o; for (const lean of [-1, 1]) for (let y = 0; y < 124; y += 4) { const f = 9 * (1 - y / 124); box(cx + lean * f * .9, y, cz + f * .2, 1.5, 2.1, 2.4); } for (let i = 1; i <= 17; i++) for (const s of [-1, 1]) { const q = i * 13 * s; line.push(cx, 118 - (17 - i) * 2.8, cz, cx + D.x * q, 12, cz + D.y * q); } }
    const m = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), false, false); m.frustumCulled = false; scene.add(m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#fff3e2' })));
  }
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: ENV,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 haze, mid, top, warm, lit, shade, gold, disc, moon, flashAt; uniform vec2 seed; uniform float t, night, rain, cloud, flash, bolt;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      const mat2 R=mat2(1.6,1.2,-1.2,1.6); float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=R*p;a*=.5;}return s*1.03;} float fs(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*n(p);p=R*p;a*=.5;}return s*1.14;}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(mix(haze,mid,smoothstep(0.,.17,y)),top,smoothstep(.08,.56,y)); float s=max(dot(v,disc),0.), up=smoothstep(-.05,.03,disc.y), late=smoothstep(.72,1.,night); float over=max(rain,cloud*.85), dry=1.-over*.9;
        float side=max(dot(normalize(v.xz+1e-5),normalize(disc.xz)),0.); c+=(warm*(pow(s,7.)*.8+side*side*side*exp(-y*6.)*.75)+gold*(smoothstep(.99955,.9998,s)*1.2+pow(s,350.)*.8+pow(s,40.)*.22)*up)*dry; float m=max(dot(v,moon),0.); c+=vec3(.8,.87,1.)*(smoothstep(.9994,.9996,m)+pow(m,90.)*.16)*late*dry;
        vec2 g=vec2(atan(v.z,v.x)*150.,v.y*190.); float st=h(floor(g)+.5); c+=vec3(.9,.93,1.)*step(.988,st)*fract(st*771.)*smoothstep(.3,.05,length(fract(g)-.5))*late*dry*smoothstep(.04,.25,y);
        // clouds: folded noise for billows, a second look towards the sun for light and shade, and torn low cloud racing under it when it rains
        vec2 p=v.xz/(y+.17)*1.25+seed; vec2 w=vec2(fs(p*.8+t*.004),fs(p*.8+11.3-t*.003)); vec2 q0=p+w*1.15+vec2(t*.007,t*.003); float q=fb(q0), ql=fs(q0+normalize(disc.xz)*.2);
        float lo=mix(.55,.12,over), k=smoothstep(lo,lo+mix(.2,.34,over),q)*smoothstep(.0,mix(.2,.07,over),y); float edge=clamp((q-ql)*2.6+.5,0.,1.), belly=smoothstep(.34,.74,q);
        vec3 fair=mix(shade,lit*1.06,clamp(edge*.75+.35-belly*.3,0.,1.))+(lit*pow(s,5.)*.22+warm*pow(s,3.)*.5)*(1.-belly*.6), dull=haze*mix(1.12,.62,clamp(belly*.85+(.5-edge)*.5,0.,1.))*mix(1.,.86,rain); vec3 day=mix(fair,dull,smoothstep(.45,.95,over));
        vec3 dark=haze*mix(1.25,.55,belly)+vec3(.05,.034,.022)*smoothstep(.45,0.,y)*(1.-belly*.6)+vec3(.05,.06,.09)*edge*(1.-over); c=mix(c,mix(day,dark,late),k*mix(.85,.97,over));
        if(rain>.05){ float z=fs(p*1.9+vec2(t*.05,t*.021)); c=mix(c,haze*mix(.7,.5,night*.4),smoothstep(.5,.85,z)*rain*.55*smoothstep(.03,.2,y)); c=mix(c,haze*.96,smoothstep(.24,.0,y)*rain*.8*(.75+.25*n(vec2(atan(v.z,v.x)*9.,t*.05)))); }
        if(flash>.003){ float a=max(dot(v,flashAt),0.); vec3 L=vec3(.72,.78,1.); c+=L*flash*(pow(a,10.)*.72+pow(a,2.)*.16+.035)*(.3+1.1*smoothstep(.25,.7,ql))*(.45+k*.55);
          if(bolt>.01){ vec2 f=normalize(flashAt.xz), u=normalize(v.xz+1e-5); float x=u.x*f.y-u.y*f.x, sd=flashAt.x*37.; float path=(n(vec2(v.y*17.,sd))-.5)*.13+(n(vec2(v.y*70.,sd+3.))-.5)*.03, fk=path+max(0.,.17-v.y)*(.5*n(vec2(v.y*40.,sd+9.))+.35); if(dot(u,f)>0.&&v.y>-.02&&v.y<.34){ float b=.0011/(abs(x-path)+.0011)+step(v.y,.17)*.0005/(abs(x-fk)+.0007); c+=vec3(.86,.9,1.)*bolt*b*1.5*smoothstep(.34,.26,v.y); } } }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky); anim.push((t, cam) => { sky.position.copy(cam.position); ENV.t.value = t; });

  const land = city.land.map(p => p.map(pts));
  const look = new THREE.Vector3(), fine = scene.children.filter(m => m.userData.far); let turn = 0; for (const m of fine) m.geometry.computeBoundingSphere();
  return {
    pools: pools.mesh, divider, near, lines: street.lines, solids: street.solids, sites: street.sites, topple: street.topple,
    update(t, cam, x, z) {
      cam.getWorldDirection(look); const l = Math.hypot(look.x, look.z) || 1, eye = { x: cam.position.x, z: cam.position.z, dx: look.x / l, dz: look.z / l, half: Math.min(3.2, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) / Math.max(.2, l)) };
      for (const n of near) n.update(x, z, eye);
      // grime, cracks and kerb stones too far off to make out are skipped, a few pieces checked each frame
      for (let i = turn++ % 8; i < fine.length; i += 8) { const m = fine[i], c = m.geometry.boundingSphere; m.visible = Math.hypot(c.center.x - eye.x, c.center.z - eye.z) - c.radius < m.userData.far; }
      for (const a of anim) a(t, cam);
    },
    onLand: (x, z) => land.some(([o, ...h]) => inside(o, x, z) && !h.some(q => inside(q, x, z))),
    /** Push a circle out of any wall it touches. Returns how far it was pushed. */
    collide(p, rad) { let hit = 0; const gx = Math.floor(p.x / 12), gz = Math.floor(p.z / 12); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, az, bx, bz] of walls.get(gx + i + ',' + (gz + j)) || []) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1))), ex = p.x - ax - dx * t, ez = p.z - az - dz * t, d = Math.hypot(ex, ez); if (d < rad && d > 1e-4) { p.x += ex / d * (rad - d); p.z += ez / d * (rad - d); hit = Math.max(hit, rad - d); } } return hit; },
    /** How much of the line from a to b is free of walls, 0 to 1. */
    clear(ax, az, bx, bz) { let best = 1; const seen = new Set(), n = Math.ceil(Math.hypot(bx - ax, bz - az) / 6); for (let i = 0; i <= n; i++) { const k = Math.floor((ax + (bx - ax) * i / n) / 12) + ',' + Math.floor((az + (bz - az) * i / n) / 12); if (seen.has(k)) continue; seen.add(k); for (const [cx, cz, dx, dz] of walls.get(k) || []) { const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, q = rx * sz - rz * sx; if (Math.abs(q) < 1e-9) continue; const t = ((cx - ax) * sz - (cz - az) * sx) / q, u = ((cx - ax) * rz - (cz - az) * rx) / q; if (t > 0 && t < best && u >= 0 && u <= 1) best = t; } } return best; },
  };
}
export function inside(p, x, z) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > z) !== (p[j].y > z) && x < (p[j].x - p[i].x) * (z - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c; return c; }
