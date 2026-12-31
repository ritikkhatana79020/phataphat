// Draws what surface.js describes: street surfaces, kerbs, markings, decals, speed breakers and standing water.
import * as THREE from 'three';
import { ENV, Bag, HANDHELD, texture, speckle, rng } from './city3d.js';
import { ROAD, WALK } from './surface.js';
import { signalPlan } from './signals.js';
import { dividerPlan, HALF_W } from './divider.js';

const UP = [0, 1, 0], NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;
const REFLECT = `vec3 mirrorAt(vec2 off, float blur){ if(mirOn<.5) return haze2; vec2 uv=vM.xy/vM.w+off; float s=blur*(.7+.6*h21(gl_FragCoord.xy)); return (texture2D(mir,uv).rgb*2.+texture2D(mir,uv+vec2(s*.3,s)).rgb+texture2D(mir,uv-vec2(s*.3,s*.6)).rgb+texture2D(mir,uv+vec2(-s*.2,s*2.1)).rgb)/5.; }`;
const bind = s => { Object.assign(s.uniforms, { wet: ENV.wet, rain: ENV.rain, flood: ENV.flood, night: ENV.night, haze2: ENV.haze, tt: ENV.t, mir: ENV.mir, mirM: ENV.mirM, mirOn: ENV.mirOn });
  s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vW; varying vec4 vM; uniform mat4 mirM;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=transformed; vM=mirM*vec4(vW,1.);'); };
const HEAD = `varying vec3 vW; varying vec4 vM; uniform float wet, rain, night, tt, mirOn; uniform vec3 haze2; uniform sampler2D mir; uniform float flood;\n${NOISE}\n${REFLECT}\nvec2 ring(vec2 p,float k){vec2 i=floor(p),f=fract(p)-.5; float r=h21(i+k), a=fract(tt*1.3+r*7.), on=step(h21(i+k+floor(tt*1.3+r*7.)),.25+rain*.6); vec2 c=f-(vec2(h21(i+3.+k),h21(i+8.+k))-.5)*.5; float d=length(c); return c/max(d,.01)*sin((d-a*.42)*42.)*smoothstep(.09,0.,abs(d-a*.42))*(1.-a)*on;}\n`;

/** Tar and paving: broad patches of light and dark, and a wet sheen that mirrors the street. */
export function wettable(mat, { macro = .16, soak = 1 } = {}) {
  mat.onBeforeCompile = s => { bind(s);
    s.fragmentShader = s.fragmentShader.replace('void main() {', HEAD + 'void main() {').replace('#include <opaque_fragment>', `
      float broad = vn(vW.xz*.045)*.6 + vn(vW.xz*.21)*.4; outgoingLight *= 1. + (broad-.5)*${(macro * 2).toFixed(3)};
      if (wet > .01) { float pud = smoothstep(.62, .76, vn(vW.xz*.33)*.62+vn(vW.xz*1.1)*.28+vn(vW.xz*4.3)*.1 + wet*.1 + flood*.13)*${soak.toFixed(2)}; float damp = smoothstep(0., .5, wet - vn(vW.xz*.6)*.35);
        float fr = pow(1.-max(dot(normalize(normal), normalize(vViewPosition)), 0.), 4.); vec2 rip = vec2(0.); if (rain > .03) { float nearby = smoothstep(26., 9., length(vViewPosition)); rip = (ring(vW.xz*3.3, 1.) + ring(vW.zx*4.9, 6.))*(.004 + .013*pud)*nearby; } vec3 refl = mirrorAt((vec2(vn(vW.xz*7.),vn(vW.zx*7.+9.))-.5)*.02*(1.-pud*.8) + rip, mix(.035,.004,pud));
        outgoingLight = mix(outgoingLight, outgoingLight*mix(.66,.48,pud) + refl*mix(.05+fr*.42, .18+fr*.8, pud) + (abs(rip.x)+abs(rip.y))*(1.2+2.8*rain)*vec3(.8,.86,.9)*(1.-night*.75), damp); }
      #include <opaque_fragment>`); };
  mat.customProgramCacheKey = () => 'wet3' + macro + soak; return mat;
}
function poolMat() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: texture(4, 4, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); }) });
  mat.onBeforeCompile = s => { bind(s); s.vertexShader = s.vertexShader.replace('void main() {', 'attribute float lit; varying float vLit;\nvoid main() { vLit=lit;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', HEAD + `varying float vLit; \nvoid main() {`).replace('#include <opaque_fragment>', `
      float level=max(vLit,wet*1.02)+flood*.14, r=length(vMapUv*2.-1.)+(vn(vW.xz*1.7)-.5)*.34+(vn(vW.xz*6.)-.5)*.08; float shore=smoothstep(level,level-.16,r); if(shore<.01) discard;
      vec2 w=vec2(sin(vW.x*3.+tt*1.4+sin(vW.z*2.)),cos(vW.z*3.4-tt*1.1))*.0035; w+=(ring(vW.xz*3.1,0.)+ring(vW.xz*4.7,5.))*.016*rain;
      float fr=pow(1.-max(dot(normalize(vNormal),normalize(vViewPosition)),0.),3.); vec3 refl=mirrorAt(w,.0016); outgoingLight=mix(outgoingLight*vec3(.4,.37,.33),refl,.3+fr*.62); diffuseColor.a=shore*mix(.72,.95,shore);
      #include <opaque_fragment>`); };
  mat.customProgramCacheKey = () => 'pool2'; return mat;
}

// ---- painted textures ----
const grain = (x, w, h, n, tones, max, seed = n) => { const r = rng(seed); for (let i = 0; i < n; i++) { x.fillStyle = tones[i % tones.length]; const s = .5 + r() * max; x.fillRect(r() * w, r() * h, s, s); } };
const line = (x, r, a, b, wander, step) => { x.beginPath(); x.moveTo(a, b); let d = r() * 6.3; for (let i = 0; i < step; i++) { d += (r() - .5) * wander; a += Math.cos(d) * 9; b += Math.sin(d) * 9; x.lineTo(a, b); } x.stroke(); };
const SURF = {
  plain: (x, w, h) => { speckle(x, w, h, '#75747a', 60000, ['#6e6d73', '#7c7c82', '#69686e', '#838389'], 2.4); },
  fresh: (x, w, h) => { speckle(x, w, h, '#54545a', 60000, ['#4c4c52', '#5b5b62', '#48484e', '#65656c'], 2.3); },
  worn: (x, w, h) => { speckle(x, w, h, '#85817c', 60000, ['#7d7974', '#8f8a85', '#75716d', '#979189', '#6c6865'], 2.6); const r = rng(31); x.strokeStyle = 'rgba(45,42,42,.5)'; for (let i = 0; i < 13; i++) { x.lineWidth = 1.4 + r() * 2; line(x, r, r() * w, r() * h, 1.6, 40); } for (let i = 0; i < 7; i++) { x.fillStyle = 'rgba(60,57,58,.14)'; x.beginPath(); x.ellipse(r() * w, r() * h, 60 + r() * 120, 40 + r() * 80, r() * 3, 0, 7); x.fill(); } },
  concrete: (x, w, h) => { speckle(x, w, h, '#aaa69d', 9000, ['#a19d94', '#b5b1a8', '#96928a', '#bdb9b0'], 2); x.fillStyle = 'rgba(70,66,62,.05)'; for (let i = 0; i < h; i += 7) x.fillRect(0, i, w, 2); for (const c of [.28, .72]) { const g = x.createLinearGradient(w * (c - .13), 0, w * (c + .13), 0); g.addColorStop(0, 'rgba(60,56,54,0)'); g.addColorStop(.5, 'rgba(60,56,54,.2)'); g.addColorStop(1, 'rgba(60,56,54,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); } x.fillStyle = 'rgba(48,45,44,.75)'; x.fillRect(0, 0, w, 5); x.fillRect(0, h / 2, w, 4); x.fillRect(w / 2 - 2, 0, 4, h); },
  paver: (x, w, h) => { x.fillStyle = '#6f655d'; x.fillRect(0, 0, w, h); const r = rng(12), a = 32, b = 64; for (let j = -1; j < h / a + 1; j++) for (let i = -1; i < w / b + 1; i++) { const t = r(); x.fillStyle = t < .16 ? '#9c5f4c' : t < .3 ? '#8d8a80' : ['#a0968a', '#a99f92', '#958b80'][Math.floor(r() * 3)]; x.beginPath(); x.roundRect(i * b + (j % 2) * a + 2, j * a + 2, b - 4, a - 4, 4); x.fill(); } grain(x, w, h, 5000, ['rgba(50,40,30,.18)', 'rgba(255,250,240,.12)'], 2.4); },
};
const TILE = { fresh: 7, worn: 8, concrete: 0, paver: 2.6 };

/** Sixteen little pictures on one sheet: holes, cracks, patches, mud and so on. */
function decalSheet() {
  return texture(2048, 2048, X => {
    const cell = (n, fn) => { X.save(); X.translate(n % 4 * 512, Math.floor(n / 4) * 512); X.beginPath(); X.rect(0, 0, 512, 512); X.clip(); X.lineCap = X.lineJoin = 'round'; fn(X, rng(n * 7 + 3)); X.restore(); };
    const blob = (x, r, R, wob = .22, k = 26) => { x.beginPath(); const p = r() * 9; for (let i = 0; i <= k; i++) { const a = i / k * Math.PI * 2, q = R * (1 + wob * (.5 * Math.sin(a * 3 + p) + .3 * Math.sin(a * 5 + p * 2) + .35 * Math.sin(a * 9 + p * 3))); x.lineTo(256 + Math.cos(a) * q, 256 + Math.sin(a) * q); } x.closePath(); };
    const hole = (x, r) => { x.filter = 'blur(9px)'; x.fillStyle = 'rgba(50,45,42,.5)'; blob(x, r, 205); x.fill(); x.filter = 'none'; const s = r() * 9, B = (R, w = .24) => { const q = rng(Math.floor(s * 999)); blob(x, q, R, w); };
      x.fillStyle = '#a39c92'; B(182); x.fill(); x.fillStyle = '#5b5450'; B(170); x.fill(); x.save(); B(166); x.clip(); x.fillStyle = '#4a4340'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 420; i++) { const q = r(); x.fillStyle = ['#3a3432', '#6a625c', '#85796c', '#2d2928', '#9a8d7c'][i % 5]; x.beginPath(); x.arc(256 + (r() - .5) * 340, 256 + (r() - .5) * 340, 2 + q * q * 11, 0, 7); x.fill(); } const g = x.createRadialGradient(270, 275, 60, 256, 256, 185); g.addColorStop(0, 'rgba(120,102,80,.35)'); g.addColorStop(.6, 'rgba(20,16,15,.25)'); g.addColorStop(1, 'rgba(8,6,6,.85)'); x.fillStyle = g; x.fillRect(0, 0, 512, 512); x.restore(); for (let i = 0; i < 60; i++) { const a = r() * 6.3, d = 175 + r() * 60; x.fillStyle = i % 2 ? '#6b645f' : '#4e4946'; x.beginPath(); x.arc(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 1.5 + r() * 5, 0, 7); x.fill(); } };
    cell(0, hole); cell(1, hole);
    cell(2, (x, r) => { const p = Array.from({ length: 120 }, () => { const a = r() * 6.3, d = Math.sqrt(r()) * 215; return [256 + Math.cos(a) * d, 256 + Math.sin(a) * d]; }); for (const a of p) { const n = [...p].sort((q, b) => Math.hypot(q[0] - a[0], q[1] - a[1]) - Math.hypot(b[0] - a[0], b[1] - a[1])).slice(1, 4); for (const b of n) { if (r() < .22) continue; const out = Math.hypot(a[0] - 256, a[1] - 256) / 215; x.strokeStyle = `rgba(44,40,39,${(.62 - out * .42) * (.6 + r() * .4)})`; x.lineWidth = 1 + r() * r() * 3.4; x.beginPath(); x.moveTo(...a); for (let k = 1; k <= 4; k++) x.lineTo(a[0] + (b[0] - a[0]) * k / 4 + (k < 4 ? (r() - .5) * 13 : 0), a[1] + (b[1] - a[1]) * k / 4 + (k < 4 ? (r() - .5) * 13 : 0)); x.stroke(); } } });
    cell(3, (x, r) => { x.strokeStyle = 'rgba(36,32,32,.75)'; let a = 220 + r() * 70; const pts = []; for (let b = 10; b < 505; b += 14) { a += (r() - .5) * 30; pts.push([a, b]); } for (let i = 1; i < pts.length; i++) { x.lineWidth = 2 + r() * 5; x.beginPath(); x.moveTo(...pts[i - 1]); x.lineTo(...pts[i]); x.stroke(); if (r() < .2) { x.lineWidth = 2; line(x, r, ...pts[i], 1.2, 8); } } });
    cell(4, (x, r) => { x.beginPath(); for (const [a, b] of [[38, 34], [180, 42], [330, 30], [478, 40], [470, 200], [482, 350], [472, 476], [300, 470], [150, 480], [34, 470], [44, 300], [32, 160]]) x.lineTo(a + r() * 10, b + r() * 10); x.closePath(); x.fillStyle = 'rgba(66,64,68,.94)'; x.fill(); x.strokeStyle = 'rgba(28,27,30,.85)'; x.lineWidth = 9; x.stroke(); x.save(); x.clip(); grain(x, 512, 512, 5000, ['rgba(20,20,22,.4)', 'rgba(130,130,136,.28)'], 3); x.restore(); });
    cell(5, (x, r) => { for (const [R, c, f] of [[232, 'rgba(118,88,58,.35)', 16], [196, 'rgba(104,76,50,.9)', 6], [140, 'rgba(78,56,38,.8)', 9]]) { x.filter = `blur(${f}px)`; x.fillStyle = c; blob(x, r, R, .3); x.fill(); } x.filter = 'none'; x.strokeStyle = 'rgba(52,36,24,.5)'; x.lineWidth = 15; for (const a of [180, 300]) { x.setLineDash([16, 9]); x.beginPath(); x.moveTo(a, 60); x.bezierCurveTo(a + 30, 190, a - 24, 320, a + 14, 460); x.stroke(); } x.setLineDash([]); x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 2600; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * 245, s = 1 + r() * r() * 9; x.fillStyle = ['rgba(60,42,28,.55)', 'rgba(150,118,82,.4)', 'rgba(44,31,21,.5)', 'rgba(170,140,104,.3)'][i % 4]; x.beginPath(); x.ellipse(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, s, s * .6, r() * 3, 0, 7); x.fill(); } x.globalCompositeOperation = 'source-over'; for (let i = 0; i < 130; i++) { const a = r() * 6.3, d = 170 + r() * 80; x.fillStyle = i % 2 ? 'rgba(104,78,52,.8)' : 'rgba(70,50,34,.7)'; x.beginPath(); x.arc(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 1.5 + r() * 5, 0, 7); x.fill(); } });
    cell(6, (x, r) => { for (let i = 0; i < 150; i++) { const a = r() * 6.3, d = Math.pow(r(), .7) * 240; x.save(); x.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); x.rotate(r() * 6.3); x.fillStyle = ['#8a6a2c', '#a5842f', '#6d5526', '#7f8a37', '#5c6b2c', '#9c5a2a'][i % 6]; const s = 6 + r() * 9; x.beginPath(); x.ellipse(0, 0, s, s * .45, 0, 0, 7); x.fill(); x.strokeStyle = 'rgba(40,28,14,.4)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-s, 0); x.lineTo(s * 1.3, 0); x.stroke(); x.restore(); } });
    cell(7, x => { x.fillStyle = '#8f8a84'; x.fillRect(38, 38, 436, 436); x.fillStyle = '#4b4847'; x.beginPath(); x.arc(256, 256, 186, 0, 7); x.fill(); x.strokeStyle = '#2f2d2d'; x.lineWidth = 10; x.stroke(); x.save(); x.beginPath(); x.arc(256, 256, 170, 0, 7); x.clip(); x.strokeStyle = '#6a6664'; x.lineWidth = 8; for (let k = 90; k < 430; k += 34) { x.beginPath(); x.moveTo(60, k); x.lineTo(450, k); x.moveTo(k, 60); x.lineTo(k, 450); x.stroke(); } x.restore(); });
    cell(8, (x, r) => { blob(x, r, 226, .3); x.save(); x.clip(); x.fillStyle = '#7b6a57'; x.fillRect(0, 0, 512, 512); grain(x, 512, 512, 2500, ['#6a5a49', '#8f7d68', '#59493b'], 6); for (let i = 0; i < 30; i++) { x.save(); x.translate(r() * 512, r() * 512); x.rotate(r() * 6.3); x.fillStyle = ['#b7aa99', '#a58f7c', '#a8644c', '#9c9184'][i % 4]; x.beginPath(); const s = 18 + r() * 40; x.moveTo(-s, -s * .5); x.lineTo(s * .7, -s * .6); x.lineTo(s, s * .3); x.lineTo(-s * .3, s * .7); x.closePath(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 7; x.shadowOffsetY = 4; x.fill(); x.restore(); } x.restore(); });
    cell(9, (x, r) => { for (let i = 0; i < 24; i++) { x.save(); x.translate(50 + r() * 410, 50 + r() * 410); x.rotate(r() * 6.3); x.fillStyle = ['#efeae0', '#c9463a', '#3f78a8', '#e8c547', '#d9d4c8', '#4b8a55'][i % 6]; const s = 8 + r() * 15; x.beginPath(); x.moveTo(-s, -s * .4); x.lineTo(s * .8, -s * .6); x.lineTo(s, s * .4); x.lineTo(-s * .6, s * .5); x.fill(); x.restore(); } });
    cell(10, x => { for (const [a, w, o] of [[256, 150, .26], [250, 70, .3]]) { const g = x.createRadialGradient(256, 256, 0, 256, 256, 250); g.addColorStop(0, `rgba(22,20,24,${o})`); g.addColorStop(1, 'rgba(22,20,24,0)'); x.fillStyle = g; x.save(); x.translate(a, 256); x.scale(w / 256, 1); x.translate(-256, -256); x.fillRect(0, 0, 512, 512); x.restore(); } });
    cell(11, (x, r) => { x.fillStyle = '#8f887e'; x.fillRect(40, 40, 432, 432); x.fillStyle = '#6a5138'; x.fillRect(74, 74, 364, 364); x.save(); x.beginPath(); x.rect(74, 74, 364, 364); x.clip(); grain(x, 512, 512, 3000, ['#5a432d', '#7b6045', '#8c7050', '#4f6b30'], 7); x.restore(); });
    cell(12, (x, r) => { x.filter = 'blur(6px)'; x.fillStyle = 'rgba(196,166,120,.85)'; blob(x, r, 190, .35); x.fill(); x.filter = 'none'; for (let i = 0; i < 700; i++) { const a = r() * 6.3, d = r() * 245; x.fillStyle = ['#c9a875', '#b08c5a', '#dcc296'][i % 3]; x.fillRect(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 3, 3); } });
    cell(13, (x, r) => { for (let i = 0; i < 260; i++) { const a = r() * 6.3, d = Math.pow(r(), .8) * 235; x.strokeStyle = ['#5f7f35', '#7c9a45', '#4c6a2c', '#96a552'][i % 4]; x.lineWidth = 3; x.beginPath(); const p = 256 + Math.cos(a) * d, q = 256 + Math.sin(a) * d; x.moveTo(p, q); x.lineTo(p + (r() - .5) * 26, q + (r() - .5) * 26); x.stroke(); } });
    cell(14, x => { const g = x.createRadialGradient(256, 256, 10, 256, 256, 250); g.addColorStop(0, 'rgba(20,22,16,.5)'); g.addColorStop(.6, 'rgba(20,22,16,.24)'); g.addColorStop(1, 'rgba(20,22,16,0)'); x.fillStyle = g; x.fillRect(0, 0, 512, 512); });
    cell(15, (x, r) => { x.filter = 'blur(10px)'; for (let i = 0; i < 16; i++) { x.fillStyle = `rgba(${120 + r() * 40},${98 + r() * 30},${74 + r() * 20},.32)`; x.beginPath(); x.ellipse(120 + r() * 270, r() * 512, 40 + r() * 70, 50 + r() * 60, 0, 0, 7); x.fill(); } x.filter = 'none'; });
  });
}

const CH = 130, chunked = scene => { const m = new Map(); return { at(x, z) { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); return m.get(k) || m.set(k, new Bag()).get(k); }, done(mat, layer = 1, order = 0, far = 0) { mat.forceSinglePass = true; for (const b of m.values()) if (b.p.length) { const q = b.mesh(mat, false, true); if (far) q.userData.far = HANDHELD ? far : far * 1.8; q.layers.set(layer); q.renderOrder = order; scene.add(q); } } }; };

export function drawRoads(scene, city, nav, surf, rings) {
  const lights = signalPlan(nav, surf), div = dividerPlan(nav, surf, city);
  const std = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), r = rng(88), W = [1, 1, 1];
  // ---- each street wears its own surface ----
  const strips = Object.fromEntries(Object.keys(TILE).map(k => [k, chunked(scene)]));
  for (const e of nav.edges) {
    const I = surf.info[e.id]; if (!strips[I.style]) continue; const cut = n => nav.adj[n].length > 2 ? e.w * .5 + 1.2 : 0, s0 = cut(e.a), s1 = e.len - cut(e.b); if (s1 - s0 < 5) continue;
    const S = [s0]; for (const c of e.cum) if (c > s0 + .5 && c < s1 - .5) S.push(c); S.push(s1); const T = TILE[I.style], shade = I.style === 'worn' ? .88 + r() * .2 : .93 + r() * .12, col = [shade, shade, shade]; let prev;
    for (let i = 0; i < S.length; i++) for (const s of i && S[i] - S[i - 1] > 24 ? Array.from({ length: Math.floor((S[i] - S[i - 1]) / 20) }, (_, k) => S[i - 1] + 20 * (k + 1)).filter(q => q < S[i] - 3).concat(S[i]) : [S[i]]) {
      const a = nav.at(e, Math.max(0, s - .05)), b = nav.at(e, Math.min(e.len, s + .05)); let dx = a.dx + b.dx, dz = a.dz + b.dz; const l = Math.hypot(dx, dz) || 1, m = Math.min(1.5, 2 / l) * (e.w / 2 - .02); dx /= l; dz /= l; const L = [a.x + dz * m, ROAD + .004, a.z - dx * m], R = [a.x - dz * m, ROAD + .004, a.z + dx * m], u = T ? e.w / T : 1, v = s / (T || 9);
      if (prev) { const B = strips[I.style].at(a.x, a.z); B.tri(prev.L, prev.R, R, UP, [0, prev.v], [prev.u, prev.v], [u, v], col); B.tri(prev.L, R, L, UP, [0, prev.v], [u, v], [0, v], col); } prev = { L, R, u, v };
    }
  }
  for (const k in strips) strips[k].done(wettable(std({ map: texture(k === 'worn' || k === 'fresh' ? 1024 : 512, k === 'worn' || k === 'fresh' ? 1024 : 512, SURF[k], true), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide }), { macro: k === 'worn' ? .26 : .15, soak: k === 'worn' ? 1.15 : k === 'fresh' ? .75 : .95 }));

  // ---- kerbs: a painted face, a stone top, and grime where the road meets them ----
  const face = chunked(scene), top = chunked(scene), dirt = chunked(scene);
  for (const p of rings) for (let i = 0; i < p.length; i++) {
    const a = p[i], c = p[(i + 1) % p.length], l = a.distanceTo(c); if (l < .15) continue; const nx = (c.y - a.y) / l, nz = -(c.x - a.x) / l, mx = (a.x + c.x) / 2, mz = (a.y + c.y) / 2, n = surf.near(mx + nx * .3, mz + nz * .3), road = n.sd < 0;
    face.at(mx, mz).quad([c.x, -.1, c.y], [a.x, -.1, a.y], [a.x, WALK, a.y], [c.x, WALK, c.y], [nx, 0, nz], [0, 0, l / 1.8, 1], road && n.e?.rank <= 2 ? W : [.82, .8, .77]); if (!road) continue;
    const at = (P, o, y) => [P.x + nx * o, y, P.y + nz * o];
    top.at(mx, mz).quad(at(a, 0, WALK + .006), at(c, 0, WALK + .006), at(c, -.2, WALK + .006), at(a, -.2, WALK + .006), UP, [0, 0, l / 1.2, 1], W);
    dirt.at(mx, mz).quad(at(a, 0, ROAD + .012), at(c, 0, ROAD + .012), at(c, .85, ROAD + .012), at(a, .85, ROAD + .012), UP, [0, 0, l / 5, 1], W);
  }
  face.done(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: texture(256, 64, (x, w, h) => { const q = rng(6); x.fillStyle = '#d8b83c'; x.fillRect(0, 0, w / 2, h); x.fillStyle = '#35332f'; x.fillRect(w / 2, 0, w / 2, h); x.fillStyle = 'rgba(178,170,158,.92)'; for (let i = 0; i < 46; i++) { x.beginPath(); x.ellipse(q() * w, q() * h, 3 + q() * 17, 2 + q() * 9, q(), 0, 7); x.fill(); } const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(.35, 'rgba(70,58,46,0)'); g.addColorStop(1, 'rgba(60,49,40,.85)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }, true) }), 0, 0, 360);
  top.done(std({ map: texture(128, 32, (x, w, h) => { speckle(x, w, h, '#b9b2a6', 500, ['#a9a297', '#c7c0b4', '#8f897f'], 2); x.fillStyle = 'rgba(60,52,44,.6)'; x.fillRect(0, 0, 3, h); x.fillRect(0, 0, w, 2); }, true), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 1, 0, 260);
  dirt.done(std({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, map: texture(512, 64, (x, w, h) => { const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(92,76,58,.85)'); g.addColorStop(.3, 'rgba(104,88,68,.42)'); g.addColorStop(1, 'rgba(110,94,74,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); const q = rng(17); for (let i = 0; i < 260; i++) { const b = h - Math.pow(q(), 2) * h; x.fillStyle = ['rgba(70,56,42,.7)', 'rgba(150,130,98,.6)', 'rgba(94,106,52,.6)', 'rgba(210,204,190,.6)'][i % 4]; x.fillRect(q() * w, b, 1 + q() * 4, 1 + q() * 2.5); } }, true) }), 1, 0, 200);

  // ---- paint: worn, and missing where the road is newest or worst ----
  const paint = chunked(scene), bar = (x, z, dx, dz, len, wid, c = W, y = ROAD + .016) => { const hx = dx * len / 2, hz = dz * len / 2, sx = -dz * wid / 2, sz = dx * wid / 2, q = r(); paint.at(x, z).quad([x - hx + sx, y, z - hz + sz], [x + hx + sx, y, z + hz + sz], [x + hx - sx, y, z + hz - sz], [x - hx - sx, y, z - hz - sz], UP, [q, q * 3, q + len / 4, q * 3 + wid / 1.6], c); };
  for (const e of nav.edges) {
    const I = surf.info[e.id], dim = Math.max(.62, 1 - I.wear * .45), white = [.95 * dim, .94 * dim, .9 * dim], yellow = [.93 * dim, .72 * dim, .2 * dim], in0 = nav.adj[e.a].length > 2 ? e.w * .5 + 1 : 0, in1 = e.len - (nav.adj[e.b].length > 2 ? e.w * .5 + 1 : 0); if (e.rank > 2 && !(e.rank === 3 && I.style === 'fresh' && e.name)) continue;
    const solid = e.rank === 1 && I.busy > .7;
    for (let s = in0 + 3; s < in1 - 2; s += solid ? 3 : 6.5) { const a = nav.at(e, s); if (r() < I.wear * .32 || false) continue; if (solid && !e.one) bar(a.x, a.z, a.dx, a.dz, 3.05, .13, yellow); else bar(a.x, a.z, a.dx, a.dz, 2.6, .12, white); }
    if (e.rank <= 1) for (let s = in0 + 1.5; s < in1 - 1; s += 3) { const a = nav.at(e, s); for (const k of [1, -1]) if (r() > I.wear * .5) { if (k < 0 && e.one && e.far[Math.round(s / 2)] && e.far[Math.round(s / 2)] < 19) continue; const o = (e.w / 2 - .42) * k; bar(a.x + a.dz * o, a.z - a.dx * o, a.dx, a.dz, 3.02, .1, white); } }
    if (e.len > 34) for (const [s, node, d] of [[e.w * .5 + 3.5, e.a, -1], [e.len - e.w * .5 - 3.5, e.b, 1]]) if (nav.adj[node].length > 2 && !lights.get(node)?.arms.has(e.id) && r() < .6) { if (div.at(e.id, s - 1.6, s + 1.6)) continue; const a = nav.at(e, s); for (let k = -e.w / 2 + .7; k < e.w / 2 - .3; k += 1.05) if (r() > I.wear * .2) bar(a.x - a.dz * k, a.z + a.dx * k, a.dx, a.dz, 2.5, .5, white); const b = nav.at(e, s - d * 2.4), o = e.one ? 0 : e.w / 4 * d; if (!e.one || d > 0) bar(b.x + b.dz * o, b.z - b.dx * o, -b.dz, b.dx, e.one ? e.w - 1 : e.w / 2 - .5, .28, white); }
  }
  // a yellow line hugs each side of a divider, and closes in front of its nose where an opening gives it room
  for (const c of div.chains) { const P = c.pts, o = HALF_W + .2; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l; for (const k of [1, -1]) bar((ax + bx) / 2 + dz * o * k, (az + bz) / 2 - dx * o * k, dx, dz, l + .03, .1, [.84, .64, .18]); } }
  // every arm of a crossing with lights has a full zebra and a stop line
  for (const node of lights.values()) for (const { e, far, stop, zebra } of node.arms.values()) {
    const a = nav.at(e, far ? zebra : e.len - zebra), d = far ? -1 : 1, white = [.93, .92, .88]; for (let k = -e.w / 2 + .6; k < e.w / 2 - .3; k += .98) bar(a.x - a.dz * k, a.z + a.dx * k, a.dx, a.dz, 2.5, .5, white);
    const b = nav.at(e, far ? stop : e.len - stop), o = e.one ? 0 : e.w / 4 * d; if (!e.one || d > 0) bar(b.x + b.dz * o, b.z - b.dx * o, -b.dz, b.dx, e.one ? e.w - .9 : e.w / 2 - .4, .32, white); // nobody waits on the way out of a one-way half
  }
  paint.done(std({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, map: texture(256, 256, (x, w, h) => { x.fillStyle = 'rgba(255,255,255,.94)'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'destination-out'; const q = rng(3); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${.25 + q() * .75})`; const s = 1 + Math.pow(q(), 4) * 20; x.beginPath(); x.ellipse(q() * w, q() * h, s, s * (.3 + q() * .7), q() * 3, 0, 7); x.fill(); } }, true) }), 1, 0, 450);

  // ---- decals and breakers ----
  // tar patches never cover a crossing with lights, nor leave their bump behind
  const bars = [...lights.values()].flatMap(n => [...n.arms.values()].map(({ e, far, zebra }) => ({ ...nav.at(e, far ? zebra : e.len - zebra), half: e.w / 2 }))), covers = d => d.cell === 4 && bars.some(b => { const x = d.x - b.x, z = d.z - b.z; return Math.abs(x * b.dx + z * b.dz) < d.l / 2 + 2 && Math.abs(x * b.dz - z * b.dx) < b.half + d.w / 2; }), gone = surf.decals.filter(covers), same = f => f.t === 'patch' && gone.some(d => d.x === f.x && d.z === f.z);
  if (gone.length) for (const [k, l] of surf.grid) if (l.some(same)) surf.grid.set(k, l.filter(f => !same(f)));
  const dec = chunked(scene), marks = surf.decals.filter(d => !covers(d)), quad = (B, d, y) => { const c = Math.cos(d.turn), s = Math.sin(d.turn), ax = d.dx * c - d.dz * s, az = d.dx * s + d.dz * c, u = d.cell % 4 / 4, v = 1 - Math.floor(d.cell / 4) / 4, P = (i, j) => [d.x + ax * j * d.l / 2 + az * i * d.w / 2, y, d.z + az * j * d.l / 2 - ax * i * d.w / 2], e = .001; B.quad(P(1, -1), P(-1, -1), P(-1, 1), P(1, 1), UP, [u + e, v - .25 + e, u + .25 - e, v - e], W); };
  for (const m of surf.muds) marks.push({ cell: 5, ...m, w: m.rx * 2.5, l: m.rz * 2.5, turn: 0, y: 0 });
  for (const w of surf.works) { const a = nav.at(w.e, w.s0 - 2), o = w.side * (w.e.w / 2 - 1.6); marks.push({ cell: 12, x: a.x + a.dz * o, z: a.z - a.dx * o, dx: a.dx, dz: a.dz, w: 3, l: 5, turn: 0, y: 0 }); }
  for (const d of marks) quad(dec.at(d.x, d.z), d, d.y === 2 ? WALK + .012 : ROAD + (d.y ? .024 : .02));
  const sheet = decalSheet(); dec.done(std({ map: sheet, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }), 1, 1, 230);
  const hump = chunked(scene);
  for (const h of surf.humps) { const B = hump.at(h.x, h.z), N = 9, y = i => ROAD + .003 + h.h * Math.cos((i / N * 2 - 1) * Math.PI / 2) ** 2, P = (i, k) => { const u = (i / N * 2 - 1) * h.L; return [h.x + h.dx * u + h.dz * k * h.half, Math.abs(k) === 1 ? ROAD + .003 : y(i), h.z + h.dz * u - h.dx * k * h.half]; }, K = [-1, -.94, .94, 1], c = h.paint ? W : [.5, .5, .52]; for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = P(i, K[j]), b = P(i, K[j + 1]), d = P(i + 1, K[j + 1]), e = P(i + 1, K[j]), sl = (e[1] - a[1]) / (h.L * 2 / N), q = h.paint ? 0 : .5; B.tri(a, b, d, [-h.dx * sl, 1, -h.dz * sl], [K[j] * h.half / 2, i / N * .5 + q], [K[j + 1] * h.half / 2, i / N * .5 + q], [K[j + 1] * h.half / 2, (i + 1) / N * .5 + q], c); B.tri(a, d, e, [-h.dx * sl, 1, -h.dz * sl], [K[j] * h.half / 2, i / N * .5 + q], [K[j + 1] * h.half / 2, (i + 1) / N * .5 + q], [K[j] * h.half / 2, (i + 1) / N * .5 + q], c); } }
  hump.done(std({ side: THREE.DoubleSide, map: texture(128, 128, (x, w, h) => { speckle(x, w, h, '#5a5a5f', 1200, ['#4f4f54', '#68686d'], 2); x.fillStyle = 'rgba(232,190,62,.92)'; x.beginPath(); x.moveTo(0, h); x.lineTo(w * .5, h); x.lineTo(w * .75, h / 2); x.lineTo(w * .25, h / 2); x.fill(); grain(x, w, h, 500, ['rgba(70,70,74,.7)'], 3); }, true) }));
  const ramp = chunked(scene);
  for (const f of surf.ramps) { const B = ramp.at(f.x, f.z), tx = -f.nz, tz = f.nx, P = (q, w, y) => [f.x + f.nx * q + tx * w, y, f.z + f.nz * q + tz * w], g = [.8, .78, .74], y0 = ROAD + .006, y1 = WALK + .008; B.quad(P(-f.len, -f.half, y0), P(-f.len, f.half, y0), P(.05, f.half, y1), P(.05, -f.half, y1), [-f.nx * .2, .98, -f.nz * .2], [0, 0, 1, 1], g); for (const k of [1, -1]) B.tri(P(-f.len, f.half * k, y0), P(.05, f.half * k, y0), P(.05, f.half * k, y1), [tx * k, 0, tz * k], [0, 0], [1, 0], [1, 1], [.6, .58, .55]); }
  ramp.done(std({ side: THREE.DoubleSide, map: texture(128, 128, (x, w, h) => { speckle(x, w, h, '#c4beb4', 1500, ['#b3ada3', '#d1cbc1', '#9b958c'], 3); x.fillStyle = 'rgba(60,54,48,.35)'; for (let k = 10; k < h; k += 18) x.fillRect(0, k, w, 4); }, true) }), 1, 0, 300);

  // ---- standing water ----
  const pool = chunked(scene);
  for (const p of surf.pools) { const B = pool.at(p.x, p.z), P = (i, j) => [p.x + p.dx * j * p.rz * 1.12 + p.dz * i * p.rx * 1.12, ROAD + .03, p.z + p.dz * j * p.rz * 1.12 - p.dx * i * p.rx * 1.12]; B.lit = p.base; B.quad(P(1, -1), P(-1, -1), P(-1, 1), P(1, 1), UP, [-.06, -.06, 1.06, 1.06], [.62, .54, .43]); }
  pool.done(poolMat(), 1, 2);
  return { sheet, quad };
}

/** A small upside-down picture of the street, drawn only when the ground is wet enough to show it. */
export class Mirror {
  constructor(renderer, scene) { this.r = renderer; this.scene = scene; this.rt = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.cam = new THREE.PerspectiveCamera(); this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1); this.f = new THREE.Vector3(); this.u = new THREE.Vector3(); this.n = 0; ENV.mir.value = this.rt.texture; }
  update(cam, need, mine = true, y = ROAD + .02) {
    ENV.mirOn.value = need ? 1 : 0; if (!need || !mine) return; const c = this.cam; cam.updateMatrixWorld(); cam.getWorldDirection(this.f); this.u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z); c.up.set(this.u.x, -this.u.y, this.u.z); c.lookAt(c.position.x + this.f.x, c.position.y - this.f.y, c.position.z + this.f.z); c.fov = cam.fov; c.aspect = cam.aspect; c.near = .3; c.far = 230; c.updateProjectionMatrix(); c.updateMatrixWorld();
    ENV.mirM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); this.r.setRenderTarget(this.rt); this.r.clear(); this.r.render(this.scene, c); this.r.setRenderTarget(null);
  }
}
