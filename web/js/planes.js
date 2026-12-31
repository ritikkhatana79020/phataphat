// Planes over the city: some climbing out over the sea, some coming down to land, a few straight overhead, and far-off ones that are only a trail.
// All real sizes, speeds and heights, so they look as small and as slow as planes do from a street. The airlines are invented.
import * as THREE from 'three';
import { merge, tint, ENV } from './city3d.js';
const R = Math.random, { clamp, smoothstep } = THREE.MathUtils, pick = a => a[Math.floor(R() * a.length)], D2 = Math.PI / 180, WHITE = '#f1f3f5', GREY = '#aeb5bd', DARK = '#2c3540';
/** len and span in metres; r: body radius; high: wings on top, with propellers. */
const KINDS = { jet: { len: 38, span: 35, r: 2, wing: 6.4, pods: [5.8], v: 82 }, wide: { len: 63, span: 60, r: 3, wing: 11, pods: [9.6], v: 88 }, prop: { len: 27, span: 27, r: 1.4, wing: 2.7, pods: [4.2], v: 66, high: true } };
const LIVERY = ['#c8262f', '#1f4fa8', '#e07a1c', '#0f7d72', '#5b2c86', '#d9a514', '#17305c', '#b81f62'];
/** The ways planes leave and join the airport to the north-east, as compass headings. */
const WAYS = { out: [270, 262, 285, 235, 310], in: [90, 82, 105, 60], over: [320, 140, 250, 70, 200], high: [15, 165, 195, 340, 120, 300] };
const slab = (pts, d) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); };
/** Two shapes for each kind: the white and grey airframe, and the parts in the airline's colour. Nose towards -z. */
function build(K) {
  const { len: L, span, r, wing: c, high } = K, h = span / 2, main = [], paint = [], sweep = high ? .2 : h * .5, wy = high ? r * .85 : -r * .5, wz = -L * .06, put = (l, g, col) => l.push(tint(g, col));
  put(main, new THREE.CylinderGeometry(r, r, L * .56, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, -L * .06), WHITE); put(main, new THREE.SphereGeometry(r, 12, 8, 0, 6.3, 0, Math.PI / 2).scale(1, L * .16 / r, 1).rotateX(-Math.PI / 2).translate(0, 0, -L * .34), WHITE); put(main, new THREE.CylinderGeometry(r, r * .14, L * .28, 12).rotateX(-Math.PI / 2).translate(0, 0, L * .36), WHITE); put(main, new THREE.SphereGeometry(r * .8, 8, 6).scale(1, .5, 1.1).translate(0, r * .42, -L * .41), DARK);
  for (const k of [-1, 1]) {
    const W = slab([[0, 0], [h, sweep], [h, sweep + c * .28], [h * .36, c * (high ? .95 : .86) + sweep * .12], [0, c]], .32).rotateX(Math.PI / 2).rotateZ(high ? 0 : .085).scale(k, 1, 1).translate(0, wy, wz); put(main, W, GREY);
    if (!high) put(paint, slab([[0, 0], [1.6, 1.7], [2.2, 1.7], [1.5, 0]], .16).rotateY(-Math.PI / 2).translate(k * h, wy + h * .085, wz + sweep + c * .02), '#ffffff');
    const t = h * .37; put(main, slab([[0, 0], [t, t * .55], [t, t * .55 + c * .22], [0, c * .52]], .2).rotateX(Math.PI / 2).scale(k, 1, 1).translate(0, high ? L * .235 : r * .35, L * (high ? .43 : .39)), GREY);
    for (const x of K.pods) { const pz = wz + sweep * x / h - (high ? 1 : c * .22), py = wy + (high ? -.35 : -r * .62); put(paint, new THREE.CylinderGeometry(r * .46, r * .38, r * 2.1, 10).rotateX(-Math.PI / 2).translate(k * x, py, pz), '#ffffff'); put(main, new THREE.CircleGeometry(r * .4, 10).rotateY(Math.PI).translate(k * x, py, pz - r * 1.06), DARK); if (high) put(main, new THREE.RingGeometry(.1, 2, 12).translate(k * x, py, pz - r * 1.12), '#8f979f'); }
    put(main, new THREE.PlaneGeometry(L * .6, r * .17).rotateY(k * Math.PI / 2).translate(k * r * 1.005, r * .2, -L * .06), '#5a6673');
  }
  put(paint, slab([[0, 0], [L * .1, L * .19], [L * .155, L * .19], [L * .13, 0]], .3).rotateY(-Math.PI / 2).translate(.15, r * .6, L * .36), '#ffffff'); return [merge(main), merge(paint)];
}
/** Lights: red on the left wing, green on the right, white behind, flashing white at the tips and red below, landing lights in front. kind 0 steady, 1 strobe, 2 beacon, 3 landing. */
function lamps(K) {
  const h = K.span / 2, y = K.high ? K.r : h * .06, z = -K.len * .06 + (K.high ? .5 : h * .5), l = [[-h, y, z, 1, .1, .06, 0], [h, y, z, .1, 1, .3, 0], [0, 0, K.len / 2, 1, 1, .95, 0], [-h, y, z + 1, 1, 1, 1, 1], [h, y, z + 1, 1, 1, 1, 1], [0, -K.r, 0, 1, .08, .04, 2], [-2.5, -K.r, -6, 1, .95, .8, 3], [2.5, -K.r, -6, 1, .95, .8, 3]], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap(q => q.slice(0, 3)), 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(l.flatMap(q => q.slice(3)), 4)); return g;
}

export class Planes {
  constructor({ scene, sounds }) {
    this.sounds = sounds; this.next = 9 + R() * 16; this.sky = 25 + R() * 60; this.last = {}; this.t = 0; this.crafts = [];
    for (const kind of ['jet', 'jet', 'wide', 'prop']) {
      const K = KINDS[kind], root = new THREE.Group(), [a, b] = build(K), skin = o => new THREE.MeshLambertMaterial({ transparent: true, side: THREE.DoubleSide, fog: false, vertexColors: true, ...o }), m = [new THREE.Mesh(a, skin()), new THREE.Mesh(b, skin())];
      const lights = new THREE.Points(lamps(K), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, a: { value: 1 }, land: { value: 0 }, px: { value: 1 }, night: ENV.night }, vertexShader: 'attribute vec4 tone; uniform float t, land, px, night, a; varying vec4 c; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); float d=-v.z, k=tone.w, f=fract(t/1.25), on=k<.5?.85:k<1.5?2.*max(step(f,.045),step(abs(f-.14),.022)):k<2.5?1.3*smoothstep(.12,0.,abs(fract(t/1.6+.4)-.5)):land*1.6*smoothstep(-.1,.9,normalize(mat3(modelViewMatrix)*vec3(0.,0.,-1.)).z); c=vec4(tone.rgb,min(1.,on)*a*mix(.3,1.,night)); gl_Position=projectionMatrix*v; gl_PointSize=px*clamp((k<.5?2.6:k<2.5?4.6:7.)*(.7+500./d)*mix(.7,1.,night),1.5,16.); }', fragmentShader: 'varying vec4 c; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(c.rgb,c.a*(1.-smoothstep(.15,1.,r))); }' }));
      root.add(...m, lights); root.rotation.order = 'YXZ'; root.visible = false; for (const o of root.children) { o.layers.set(1); o.frustumCulled = false; o.renderOrder = -.5; } lights.renderOrder = -.4; scene.add(root); this.crafts.push({ kind, K, root, m, lights, on: false, pos: new THREE.Vector3() });
    }
    // a high one is a speck pulling a white line, pink at sunset, that widens and fades behind it
    const g = new THREE.PlaneGeometry(1, 1, 1, 24); this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { head: { value: new THREE.Vector3() }, way: { value: new THREE.Vector3() }, len: { value: 900 }, a: { value: 0 }, lit: ENV.lit }, vertexShader: 'uniform vec3 head, way; uniform float len; varying vec2 u; void main(){ u=vec2(uv.x*2.-1.,1.-uv.y); vec3 p=head-way*len*u.y, s=normalize(cross(way,p-cameraPosition)); p+=s*u.x*(4.5+u.y*24.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'uniform vec3 lit; uniform float a; varying vec2 u; void main(){ float e=1.-u.x*u.x; gl_FragColor=vec4(mix(lit,vec3(1.),.3),a*e*smoothstep(0.,.03,u.y)*pow(1.-u.y,1.4)); \n#include <colorspace_fragment>\n}' })); this.trail.frustumCulled = false; this.trail.layers.set(1); this.trail.renderOrder = -.6; this.trail.visible = false; scene.add(this.trail); this.far = null;
  }
  /** Which way this time? Never the same way twice running, and never quite the same line. */
  way(kind) { const l = WAYS[kind].filter(w => w !== this.last[kind]), w = this.last[kind] = pick(l); return (w + (R() - .5) * 16) * D2; }
  launch(P, kind = pick(['out', 'out', 'in', 'in', 'over'])) {
    const c = pick(this.crafts.filter(c => !c.on)); if (!c) return null; const K = c.K, h = this.way(kind), a = kind === 'over' ? R() * 6.28 : P.h + (R() - .5) * 1.5, d = kind === 'over' ? 60 + R() * 320 : 620 + R() * 620, back = 5200, near = { out: 330 + R() * 230, in: 270 + R() * 160, over: 430 + R() * 220 }[kind];
    Object.assign(c, { on: true, way: kind, h, v: K.v * (kind === 'in' ? .9 : 1.12) * (.95 + R() * .1), climb: kind === 'out' ? 5 + R() * 3 : kind === 'in' ? -3.4 : R() * 2 - .5, turn: 0, bank: 0, want: 0, t: 0, was: 1e9, turnAt: kind === 'out' ? 58 + R() * 25 : kind === 'over' ? 70 + R() * 30 : 1e9, side: R() < .5 ? -1 : 1 });
    c.pos.set(P.x + Math.sin(a) * d - Math.sin(h) * back, 0, P.z - Math.cos(a) * d + Math.cos(h) * back); c.pos.y = Math.max(kind === 'out' ? 150 : 260, near - c.climb * back / c.v); c.m[1].material.color.set(this.paint = pick(LIVERY.filter(p => p !== this.paint))); return c;
  }
  /** Far and very high: worked out at its true distance, drawn close enough to fit inside the sky. */
  high(P) { const h = this.way('high'), a = P.h + (R() - .5) * 1.7, D = 26000 + R() * 16000, x = Math.sin(a) * D, z = -Math.cos(a) * D, b = 9000 + R() * 5000; this.far = { h, x: x - Math.sin(h) * b, z: z + Math.cos(h) * b, y: 9600 + R() * 2200, v: 225 + R() * 25, t: 0, long: 85 + R() * 50, len: 5000 + R() * 9000 }; }
  update(dt, P, cam, w) {
    this.t += dt; const wet = w.rain, clear = 1 - smoothstep(wet, .15, .7); if (w.on) { if ((this.next -= dt) < 0) { this.next = 48 + R() * 75; if (wet < .75) this.launch(P); } if ((this.sky -= dt) < 0) { this.sky = 110 + R() * 150; if (w.cloud < .7 && !this.far) this.high(P); } }
    let best = null, loud = 0; for (const c of this.crafts) {
      if (!c.on) continue; c.t += dt; const p = c.pos; if (c.t > c.turnAt) c.want = c.t < c.turnAt + 24 ? c.side * 17 * D2 : 0; c.bank += clamp(c.want - c.bank, -dt * .07, dt * .07); c.h += 9.81 * Math.tan(c.bank) / c.v * dt; p.x += Math.sin(c.h) * c.v * dt; p.z -= Math.cos(c.h) * c.v * dt; p.y = Math.max(140, p.y + c.climb * dt);
      const d = p.distanceTo(cam.position), r = c.root; if (d > 5600 && d > c.was) { c.on = r.visible = false; continue; } c.was = d; const a = (1 - smoothstep(d, 1900 - wet * 900, 5100 - w.cloud * 900 - wet * 2600)) * (1 - wet * .35); r.visible = a > .01;
      r.position.copy(p); r.rotation.set(Math.atan2(c.climb, c.v) + (c.way === 'in' ? .055 : .035), -c.h, -c.bank); for (const m of c.m) m.material.opacity = a * (1 - w.night * .25); const u = c.lights.material.uniforms; u.t.value = this.t + c.side; u.a.value = Math.min(1, a * 1.6); u.land.value = c.way === 'in' ? 1 : c.way === 'out' ? .4 : 0; u.px.value = w.px;
      // what you hear left the plane a while ago, from where it was then
      const lag = d / 343, sx = p.x - Math.sin(c.h) * c.v * lag, sz = p.z + Math.cos(c.h) * c.v * lag, ex = sx - P.x, ez = sz - P.z, D = Math.hypot(ex, ez, p.y), v = (c.kind === 'wide' ? 1.25 : c.kind === 'prop' ? .7 : 1) * (c.way === 'out' ? 1.15 : .8) / (1 + (D / 620) ** 1.9); if (v > loud) { loud = v; const away = (ex * Math.sin(c.h) - ez * Math.cos(c.h)) / D; best = { pan: (ex * Math.cos(P.h) + ez * Math.sin(P.h)) / D, near: clamp(1 - D / 3000, 0, 1), dop: 343 / (343 + away * c.v), prop: c.kind === 'prop' }; }
    }
    this.sounds.jet(loud, best); const f = this.far; this.trail.visible = !!f; if (f) {
      f.t += dt; f.x += Math.sin(f.h) * f.v * dt; f.z -= Math.cos(f.h) * f.v * dt; const D = Math.hypot(f.x, f.y, f.z), k = 3600 / D, u = this.trail.material.uniforms; u.head.value.set(cam.position.x + f.x * k, f.y * k, cam.position.z + f.z * k); u.way.value.set(Math.sin(f.h), 0, -Math.cos(f.h)); u.len.value = Math.min(f.len, f.t * f.v + f.len * .6) * k; u.a.value = smoothstep(f.t, 0, 14) * (1 - smoothstep(f.t, f.long, f.long + 25)) * (1 - w.cloud * .8) * clear * (.8 - w.night * .68); if (f.t > f.long + 26) this.far = null;
    }
  }
}
