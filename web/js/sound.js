// The city's sound: real street recordings (web/audio, credits there) cut into single sounds and long backgrounds, placed around
// the rider, plus wind, tyres, rain and knocks made from filtered noise. Nothing is played as a plain loop you could notice.
import { HANDHELD } from './city3d.js';
const R = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, AUDIO = '/web/audio/', LOUD = 1.65;
/** What each kind of vehicle runs on: recording, its speed standing still and moving, loudness, and how bright it is. */
const RUN = { auto: ['auto_idle', 1, 1.5, .56, 6000], bike: ['run_bike', .8, 1.45, .4, 5000], scoot: ['eng_idle', 1.02, 1.9, .3, 4200], bus: ['run_bus', .72, 1.12, .75, 2600], van: ['run_bus', .95, 1.4, .5, 2300], suv: ['run_bus', 1.25, 1.75, .26, 1300], car: ['run_bus', 1.35, 1.9, .2, 1100], taxi: ['run_bus', 1.3, 1.8, .24, 1300] };
/** An auto's four gears: the speed (m/s) at which each runs out of breath. */
const GEARS = [2.6, 5.2, 8.4, 13];
/** Long sounds that belong to one place, an event or a festival, each fetched only when it is first near enough to hear. */
export const PLACES = { dhol: 1, tasha: 1, holi: .9, rally: 1, machines: .8 };
export class Sounds {
  constructor() { this.mute = localStorage.mute === '1'; this.ear = { x: 0, z: 0, h: 0 }; this.count = 0; this.call = 5; this.chat = 1; this.moo = 9; this.far = 4; this.brake = 0; this.last = {}; this.beds = {}; this.runs = []; this.rev = 34; this.spots = new Map(); }
  start() {
    if (this.ac) return this.ac.resume(); try { this.ac = new AudioContext(); } catch { return; } const a = this.ac; this.out = a.createGain(); this.out.gain.value = this.mute ? 0 : LOUD; const lim = a.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 10; lim.attack.value = .004; lim.release.value = .16; this.out.connect(lim).connect(a.destination);
    const b = this.noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    const loop = (type, f, q, to = this.out) => { const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(to); s.start(0, R()); return { g: g.gain, f: fl.frequency }; };
    this.tyre = loop('bandpass', 500, .6); this.rainy = loop('highpass', 1500, .3); this.wash = loop('bandpass', 1100, .5); this.wind = loop('lowpass', 380, .3); this.skid = loop('bandpass', 1900, 5); this.leaves = loop('bandpass', 2600, .5); this.surf = loop('lowpass', 520, .3);
    { const p = a.createStereoPanner(); p.connect(this.out); this.plane = { pan: p.pan, low: loop('lowpass', 170, .5, p), mid: loop('bandpass', 420, .6, p), high: loop('bandpass', 1500, 2.5, p) }; }
    // crickets: one long loop of overlapping chirps, with a different rhythm in each ear
    const cb = a.createBuffer(2, a.sampleRate * 7, a.sampleRate); for (const ch of [0, 1]) { const c = cb.getChannelData(ch), rate = a.sampleRate; for (const [f, every, v] of ch ? [[4350, .78, .5], [3900, 1.17, .3]] : [[4180, .875, .5], [4620, 1.4, .25]]) for (let s = ch * .2; s < 6.6; s += every) for (let k = 0; k < 3; k++) for (let i = 0, n = rate * .045; i < n; i++) c[Math.floor((s + k * .062) * rate) + i] += Math.sin(i / rate * 6.283 * f) * Math.sin(i / n * Math.PI) * v; }
    const cs = a.createBufferSource(), cg = a.createGain(); cs.buffer = cb; cs.loop = true; cg.gain.value = 0; cs.connect(cg).connect(this.out); cs.start(); this.cricket = cg.gain;
    document.addEventListener('visibilitychange', () => document.hidden ? a.suspend() : a.resume()); this.load();
  }
  async load() {
    try {
      const [map, data] = await Promise.all([fetch(AUDIO + 'bits.json').then(r => r.json()), fetch(AUDIO + 'bits.mp3').then(r => r.arrayBuffer())]), buf = await this.ac.decodeAudioData(data); this.map = map; this.bits = buf;
      const E = name => { const s = this.ac.createBufferSource(), g = this.ac.createGain(); s.buffer = this.seamless(name); s.loop = true; g.gain.value = 0; s.connect(g).connect(this.out); s.start(0, R()); return { g: g.gain, r: s.playbackRate }; }; this.eng = { idle: E('eng_idle'), mid: E('eng_mid'), rev: E('eng_rev') };
    } catch { setTimeout(() => this.load(), 8000); } // a bad connection: the ride goes on, and we try again
  }
  /** Bangs, bells, drills, cheers and children: a second file, fetched the first time any of them could be heard. */
  async extra() { if (this.more || !this.ac) return; this.more = true; try { const [map, data] = await Promise.all([fetch(AUDIO + 'more.json').then(r => r.json()), fetch(AUDIO + 'more.mp3').then(r => r.arrayBuffer())]); this.bits2 = await this.ac.decodeAudioData(data); this.map2 = map; } catch { setTimeout(() => { this.more = false; }, 8000); } }
  /** An engine note that runs on without a click: the end is blended into the start where the two line up best. */
  seamless(name) {
    const memo = this.loops ??= {}; if (memo[name]) return memo[name]; const rate = this.bits.sampleRate, [t, l] = this.map[name][0], x = this.bits.getChannelData(0).subarray(Math.floor((t + .03) * rate), Math.floor((t + l - .03) * rate)), f = Math.floor(Math.min(.3, l * .16) * rate); let n = x.length - f, best = -1e9;
    for (let k = x.length - f - Math.floor(.05 * rate); k < x.length - f; k += 8) { let c = 0; for (let i = 0; i < f; i += 9) c += x[i] * x[k + i]; if (c > best) { best = c; n = k; } }
    const b = this.ac.createBuffer(1, n, rate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = i < f ? x[i] * Math.sqrt(i / f) + x[n + i] * Math.sqrt(1 - i / f) : x[i]; return memo[name] = b;
  }
  /** Play one of a family of recorded sounds, never the same one twice running, each time a touch higher or lower. */
  clip(out, name, { rate = 1, vary = .06, vol = 1, at = 0, pick = null, from = 0, len = null } = {}) {
    const own = this.map?.[name], l = own || this.map2?.[name]; if (!l) this.extra(); if (!l || this.mute) return null; let i = pick ?? Math.floor(R() * l.length); if (pick === null && l.length > 1 && i === this.last[name]) i = (i + 1 + Math.floor(R() * (l.length - 1))) % l.length; this.last[name] = i; const a = this.ac, s = a.createBufferSource(), g = a.createGain(), [t, d] = l[i], k = rate * (1 - vary + R() * vary * 2), T = a.currentTime + at, D = Math.min(d - from, len ?? d) + .04;
    s.buffer = own ? this.bits : this.bits2; s.playbackRate.value = k; g.gain.setValueAtTime(from ? 0 : vol, T); if (from) g.gain.linearRampToValueAtTime(vol, T + .08); if (len) { g.gain.setValueAtTime(vol, T + D / k - .1); g.gain.linearRampToValueAtTime(0, T + D / k); } s.connect(g).connect(out || this.out); this.count++; s.onended = () => this.count--; s.start(T, t - .01 + from, D); return D / k;
  }
  setMute(m) { if (m) this.hornOff(); this.mute = m; localStorage.mute = m ? '1' : '0'; if (this.out) this.out.gain.value = m ? 0 : LOUD; }
  place(x, z, vol, reach = 45) { const dx = x - this.ear.x, dz = z - this.ear.z, d = Math.hypot(dx, dz), v = vol / (1 + (d / 9) ** 1.6); if (this.ac?.state !== 'running' || this.mute || d > reach * 1.6 || v < .001 || this.count > 14) return null; const g = this.ac.createGain(), p = this.ac.createStereoPanner(); g.gain.value = v; p.pan.value = d > 1 ? Math.max(-.85, Math.min(.85, (dx * Math.cos(this.ear.h) + dz * Math.sin(this.ear.h)) / d)) : 0; g.connect(p); if (d > 8) { const air = this.ac.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = Math.max(900, 15000 / (1 + d / 14)); p.connect(air).connect(this.out); } else p.connect(this.out); return g; } // far things are duller as well as quieter
  tone(out, type, f0, f1, t0, len, vol = 1, stopAt) { const a = this.ac, o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.setValueAtTime(vol, t + len * .8); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g).connect(out || this.out); this.count++; o.onended = () => this.count--; o.start(t); o.stop(t + len + .02); }
  beep(list, type = 'triangle', vol = .12) { if (!this.ac || this.mute) return; let t = 0; for (const [f, d] of list) { this.tone(null, type, f, f, t, d, vol); t += d * .7; } }
  burst(out, type, f, q, len, vol, t0 = 0) { if (!this.ac || this.mute) return; const a = this.ac, s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + t0; s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(fl).connect(g).connect(out || this.out); s.start(t, R() * 1.5); s.stop(t + len); }
  /** Someone else's horn. The small ones like to tap, the big ones lean on it. */
  horn(kind, x, z, soft = 1) { const g = this.place(x, z, .34 * soft, 75); if (!g) return; const f = kind === 'bus' || kind === 'van' && R() < .4 ? 'horn_bus' : kind === 'auto' ? 'horn_auto' : kind === 'bike' || kind === 'scoot' ? 'horn_bike' : 'horn_car', rate = kind === 'scoot' ? 1.1 : kind === 'van' ? .9 : 1; const d = this.clip(g, f, { rate, vary: .07 }); if (d && d < .5 && R() < .45) this.clip(g, f, { rate, vary: .01, pick: this.last[f], at: d + .06 + R() * .12 }); }
  /** Your own horn: a real motorcycle horn, sounding from the moment you press until you let go. The note sags a hair as it is held and
   *  chokes off when released, and buildings close by throw it back. Two presses are never quite the same. */
  hornOn(walls = .5) {
    if (!this.ac || this.mute || this.honking || !this.bits) return; const a = this.ac, t = a.currentTime, s = a.createBufferSource(), g = a.createGain(), tone = a.createBiquadFilter(), [at, l] = this.map.horn_mine[0], k = .985 + R() * .03;
    if (!this.held) { const rate = this.bits.sampleRate, x = this.bits.getChannelData(0), z0 = Math.floor((at - .03) * rate); let p = z0; while (p < z0 + rate * .12 && Math.abs(x[p]) < .12) p++; const n = Math.floor((l - .12) * rate), f = Math.floor(.05 * rate), A = Math.floor(.5 * rate), b = a.createBuffer(1, n, rate), d = b.getChannelData(0); d.set(x.subarray(p, p + n)); let off = 0, best = -1e9; for (let q = 0; q < 200; q++) { let c = 0; for (let i = 0; i < f; i += 2) c += x[p + n - f + i] * x[p + A - f + q + i]; if (c > best) { best = c; off = q; } } for (let i = 0; i < f; i++) { const u = i / f; d[n - f + i] = x[p + n - f + i] * Math.sqrt(1 - u) + x[p + A - f + off + i] * Math.sqrt(u); } this.held = b; this.heldAt = (A + off) / rate; }
    s.buffer = this.held; s.loop = true; s.loopStart = this.heldAt; s.loopEnd = this.held.duration; s.playbackRate.setValueAtTime(k * 1.012, t); s.playbackRate.setTargetAtTime(k, t, .12); s.playbackRate.setTargetAtTime(k * .992, t + .6, .8); tone.type = 'highshelf'; tone.frequency.value = 2200; tone.gain.value = (R() - .5) * 3; g.gain.setValueAtTime(.36, t); s.connect(tone).connect(g).connect(this.out);
    for (const [time, vol, cut, side] of [[.055, .2, 2600, -.7], [.13, .13, 1500, .7]]) { const e = a.createDelay(.3), w = a.createGain(), f = a.createBiquadFilter(), p = a.createStereoPanner(); e.delayTime.value = time * (.9 + R() * .3); w.gain.value = vol * (.25 + walls); f.type = 'lowpass'; f.frequency.value = cut; p.pan.value = side; g.connect(f).connect(e).connect(w).connect(p).connect(this.out); }
    s.start(t); this.honking = { g, s, t, k };
  }
  hornOff() { const q = this.honking; if (!q) return; this.honking = null; const t = Math.max(this.ac.currentTime, q.t + .09); q.g.gain.cancelScheduledValues(t); q.g.gain.setValueAtTime(.36, t); q.g.gain.setTargetAtTime(0, t, .012); q.s.playbackRate.cancelScheduledValues(t); q.s.playbackRate.setValueAtTime(q.k * .99, t); q.s.playbackRate.linearRampToValueAtTime(q.k * .93, t + .06); q.s.stop(t + .1); setTimeout(() => q.g.disconnect(), 700); }
  bell(x, z) { const g = this.place(x, z, .12, 25); if (g) for (let i = 0; i < 4; i++) this.tone(g, 'sine', 2300, 2280, i * .09, .16, .35); }
  /** Each dog has its own pitch, and more than one thing to say. */
  bark(x, z, who = 0, how = 'two') {
    const g = this.place(x, z, .5, 70); if (!g) return; const rate = [1, 1.16, .84, 1.08, .93, 1.24, .88, 1.12, 1.03][who % 9]; if (how === 'yap' || R() < .15) { this.clip(g, 'yap', { rate, vary: .03 }); return; }
    let t = 0; for (let i = 0, n = how === 'one' ? 1 : how === 'howl' ? 4 + Math.floor(R() * 4) : 2 + Math.floor(R() * 2); i < n; i++) t += (this.clip(g, 'bark', { rate, vary: .035, at: t, vol: .75 + R() * .25 }) || .3) + (how === 'howl' ? .25 + R() * .9 : .05 + R() * .35);
  }
  low(x, z, who = 0) { const g = this.place(x, z, .42, 60); if (g) this.clip(g, 'moo', { rate: who % 2 ? .9 : 1, vary: .05 }); }
  /** Birds and night creatures, each with its own call, varied a little every time. */
  bird(kind, x, z) {
    const own = { sparrow: ['sparrow', 1, .24], bulbul: ['song', .96, .34], mynah: ['song', .84, .34], koel: ['koel', 1, .3], crow: ['crow', .88, .3], parrot: ['parrot', 1, .3] }[kind];
    if (own) { const g = this.place(x, z, own[2], 60); if (!g) return; let t = 0; const n = kind === 'koel' ? 2 + Math.floor(R() * 4) : kind === 'sparrow' ? 1 + Math.floor(R() * 4) : kind === 'crow' && R() < .3 ? 2 : 1; for (let i = 0; i < n; i++) t += (this.clip(g, own[0], { rate: own[1] * (1 + i * .03), vary: kind === 'koel' ? .015 : .08, vol: .7 + R() * .3, at: t }) || 0) + (kind === 'sparrow' ? .06 + R() * .4 : .35 + R() * .5); return; }
    const V = { owl: .13, frog: .12 }[kind]; if (!V) return; const g = this.place(x, z, V * 1.5, 60); if (!g) return; const k = .93 + R() * .14, T = (f0, f1, t, l, v = .6, type = 'sine') => this.tone(g, type, f0 * k, f1 * k, t, l, v); let t = 0;
    if (kind === 'owl') for (const [f, at, l] of [[410, 0, .3], [385, .55, .22], [395, .85, .45]]) T(f, f * .93, at, l, .6);
    if (kind === 'frog') for (let i = 0, n = 3 + Math.floor(R() * 5); i < n; i++) { for (let j = 0; j < 4; j++) this.burst(g, 'bandpass', 620 + j * 40, 7, .04, .9, t + j * .035); t += .34 + R() * .2; }
  }
flap(x, z, n = 3) { const g = this.place(x, z, .3 + Math.min(.3, n * .03), 32); if (g) { this.clip(g, 'wings', { rate: n < 3 ? 1.25 : 1, vary: .08 }); if (n > 6) this.clip(g, 'wings', { rate: 1.1, vary: .1, at: .12 }); } }
  /** Pigeons talking to themselves: low, round, bubbling notes. */
  coo(x, z) { const g = this.place(x, z, .16, 26); if (!g) return; const k = .92 + R() * .16; let t = 0; for (const [f, l, v] of [[300, .16, .4], [335, .3, .7], [290, .42, .55]]) { this.tone(g, 'sine', f * k * .94, f * k, t, l, v); t += l + .05; } }
  shout(x, z, hot) { const g = this.place(x, z, hot ? .6 : .42, 60); if (g) { const d = this.clip(g, 'shout', { vary: .1 }); if (hot && d && R() < .5) this.clip(g, 'shout', { vary: .1, at: d + .15 + R() * .4 }); } }
  /** Vendors calling out what they have. */
  hawk(x, z) { const g = this.place(x, z, .4, 55); if (g) this.clip(g, 'vendor', { vary: .07 }); }
  /** A few words of somebody else's conversation, from a different place in it each time. */
  murmur(x, z) { const g = this.place(x, z, .3, 24); if (g) { const from = R() * .8; this.clip(g, 'talk', { vary: .1, from, len: .8 + R() * 1.4 }); } }
  boom(x, z, vol = .5) { const g = this.place(x, z, vol, 220); if (g) this.clip(g, 'boom', { vary: .12 }); }
  crackle(x, z) { const g = this.place(x, z, .42, 90); if (g) { let t = 0; for (let i = 0, n = 14 + R() * 22; i < n; i++) { this.burst(g, 'bandpass', 1500 + R() * 2600, .7, .05 + R() * .05, .5 + R() * .5, t); t += .03 + R() * .09; } } }
  cheer(x, z, vol = .4) { const g = this.place(x, z, vol, 80); if (g) this.clip(g, 'cheer', { vary: .08 }); }
  drill(x, z) { const g = this.place(x, z, .5, 75); if (g) this.clip(g, 'drill', { vary: .05 }); }
  kids(x, z) { const g = this.place(x, z, .45, 45); if (g) this.clip(g, 'kids', { vary: .07 }); }
  chime(x, z, vol = .22) { const g = this.place(x, z, vol, 60); if (g) this.clip(g, 'bell', { vary: .03 }); }
  crack(x, z) { const g = this.place(x, z, .5, 45); if (g) { this.burst(g, 'bandpass', 1350, 3.5, .06, .9); this.tone(g, 'sine', 620, 480, 0, .05, .5); } }
  /** A place that goes on sounding, a band or a loudspeaker or a road roller. Say where it is each frame; it fades out when you stop.
   *  Overlapping stretches from random points of a long recording, so it never comes round again the same way. */
  spot(name, x, z, vol = 1, reach = 90) {
    if (this.ac?.state !== 'running') return; const a = this.ac, t = a.currentTime, d = Math.hypot(x - this.ear.x, z - this.ear.z); let q = this.spots.get(name); if (!q) { if (d > reach * 1.35) return; q = { g: a.createGain(), f: a.createBiquadFilter(), p: a.createStereoPanner(), next: 0 }; q.g.gain.value = 0; q.f.type = 'lowpass'; q.f.connect(q.g).connect(q.p).connect(this.out); this.spots.set(name, q); const L = this.long ??= {}; (L[name] ??= fetch(AUDIO + name + '.mp3').then(r => r.arrayBuffer()).then(b => a.decodeAudioData(b))).then(b => { q.buf = b; }).catch(() => { delete L[name]; this.spots.delete(name); }); }
    q.seen = t; const near = 1 / (1 + (d / 17) ** 1.7) * Math.max(0, Math.min(1, (reach * 1.35 - d) / 25)); q.g.gain.setTargetAtTime(vol * near * 1.25, t, .12); q.f.frequency.setTargetAtTime(Math.max(420, 14000 / (1 + d / 11)), t, .15); q.p.pan.setTargetAtTime(d > 2 ? clamp(((x - this.ear.x) * Math.cos(this.ear.h) + (z - this.ear.z) * Math.sin(this.ear.h)) / d, -.85, .85) * Math.min(1, d / 9) : 0, t, .1);
    if (!q.buf || t < q.next - .3) return; const F = .9, L = Math.min(q.buf.duration - .5, 8 + R() * 7), s = a.createBufferSource(), g = a.createGain(), at = Math.max(t, q.next), from = R() * (q.buf.duration - L - .1), k = .98 + R() * .04, D = L / k; s.buffer = q.buf; s.playbackRate.value = k; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + F); g.gain.setValueAtTime(1, at + D - F); g.gain.linearRampToValueAtTime(0, at + D); s.connect(g).connect(q.f); s.start(at, from, L); q.next = at + D - F; (q.src ??= []).push(s); if (q.src.length > 3) q.src.shift();
  }
  quietSpots() { if (!this.spots.size) return; const t = this.ac.currentTime; for (const [k, q] of this.spots) if (t - q.seen > .4) { q.g.gain.setTargetAtTime(0, t, .5); if (t - q.seen > 3.5) { for (const s of q.src || []) { try { s.stop(); } catch {} } q.p.disconnect(); this.spots.delete(k); } } }
  thud(k) { if (!this.ac || this.mute) return; this.tone(null, 'sine', 95, 38, 0, .16, Math.min(.34, .06 + k * .2)); this.burst(null, 'lowpass', 420, .4, .13, Math.min(.4, .08 + k * .25)); this.burst(null, 'bandpass', 2600, 3, .06, Math.min(.12, k * .06), .02); }
  crash(k) { if (!this.ac || this.mute) return; this.thud(k); this.burst(null, 'bandpass', 1500, .8, .3, Math.min(.5, .15 + k * .2)); this.burst(null, 'highpass', 3000, .5, .2, .15 * k, .05); }
  whistle(x, z) { const g = this.place(x, z, .4, 80); if (g) { const d = this.clip(g, 'whistle', { vary: .02 }); if (d && d < .6) this.clip(g, 'whistle', { pick: 2, vary: .02, at: d + .12 }); } }
  /** Someone with authority: two or three words, lower than the street. */
  command(x, z) { const g = this.place(x, z, .6, 65); if (g) { const d = this.clip(g, 'shout', { rate: .88, vary: .03 }); if (d && R() < .6) this.clip(g, 'shout', { rate: .88, vary: .03, at: d + .12 }); } }
  /** The delivery box lid, and a paper bag being handled. */
  lid(x, z) { const g = this.place(x, z, .5, 20); if (g) { this.burst(g, 'lowpass', 300, .6, .11, .7); this.burst(g, 'bandpass', 1700, 2, .04, .2, .01); } }
  rustle(x, z) { const g = this.place(x, z, .3, 15); if (g) for (let i = 0; i < 7; i++) this.burst(g, 'highpass', 2600 + R() * 1800, .4, .07 + R() * .06, .1 + R() * .12, i * .06 + R() * .04); }
  splash(k) { this.burst(null, 'bandpass', 900, .5, .45, Math.min(.4, k)); this.burst(null, 'highpass', 2600, .4, .3, Math.min(.2, k * .5), .06); }
  /** Close thunder cracks and then rolls; far thunder only rolls, lower, softer and longer. */
  thunder(km = 2) {
    if (!this.ac || this.mute) return; const a = this.ac, near = Math.max(0, 1 - km / 2.2), loud = .5 / (1 + km * .42), g = a.createGain(), lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160 + near * 1500; g.gain.value = loud; lp.connect(g).connect(this.out); if (near > .1) for (let i = 0; i < 4; i++) this.burst(lp, 'highpass', 700, .3, .12 + R() * .2, near * (.9 - i * .15), i * .06 + R() * .05);
    let t = near > .1 ? .12 : 0; const n = 6 + Math.floor(R() * 4 + km); for (let i = 0; i < n; i++) { const s = a.createBufferSource(), f = a.createBiquadFilter(), v = a.createGain(), at = a.currentTime + t, len = .9 + R() * 1, top = (.55 + R() * .6) * (1 - i / n * .75); s.buffer = this.noise; s.playbackRate.value = .5 + R() * .3; f.type = 'lowpass'; f.frequency.value = 70 + R() * 90 + near * 80; f.Q.value = .8; v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(top * 1.6, at + .08 + R() * .22 + km * .03); v.gain.linearRampToValueAtTime(0, at + len); s.connect(f).connect(v).connect(lp); s.start(at, R() * .4); s.stop(at + len); t += .22 + R() * .5; }
  }

  /** Long recordings of real streets, played in overlapping stretches from random places, so there is no loop to notice. */
  bed(name, vol) {
    const a = this.ac, t = a.currentTime, b = this.beds[name] ??= { g: null, next: 0, vol: 0, buf: null }; b.vol = vol; if (!b.g) { if (vol < .006) return; b.g = a.createGain(); b.g.gain.value = 0; b.g.connect(this.out); fetch(AUDIO + name + '.mp3').then(r => r.arrayBuffer()).then(d => a.decodeAudioData(d)).then(d => { b.buf = d; }).catch(() => { setTimeout(() => { delete this.beds[name]; }, 8000); }); }
    b.g.gain.setTargetAtTime(vol, t, 1.4); if (!b.buf || vol < .006 || t < b.next - .3) return; const F = 2.6, L = Math.min(b.buf.duration - 1, 9 + R() * 8), s = a.createBufferSource(), g = a.createGain(), p = a.createStereoPanner(), at = Math.max(t, b.next), up = new Float32Array(16).map((_, i) => Math.sin(i / 15 * Math.PI / 2)); let from = R() * (b.buf.duration - L - .2); if (b.from !== undefined && Math.abs(from - b.from) < 4) from = (from + b.buf.duration * .4) % Math.max(.1, b.buf.duration - L - .2); b.from = from;
    s.buffer = b.buf; s.playbackRate.value = .97 + R() * .06; p.pan.value = (R() - .5) * .7; const D = L / s.playbackRate.value; g.gain.value = 0; g.gain.setValueCurveAtTime(up, at + .02, F); g.gain.setValueCurveAtTime(up.slice().reverse(), at + D - F, F - .02); s.connect(g).connect(p).connect(b.g); s.start(at, from, L); b.next = at + D - F;
  }
  /** The vehicles nearest to you each have an engine you can hear come up, pass and go. */
  passing(dt, w) {
    if (!this.bits) return; const a = this.ac, t = a.currentTime, most = HANDHELD ? 4 : 6; if ((this.pick = (this.pick || 0) - dt) < 0) {
      this.pick = .25; const near = (w.cars || []).filter(c => !c.dead && RUN[c.kind]).map(c => [Math.hypot(c.x - w.x, c.z - w.z) / (.5 + RUN[c.kind][3]), c]).filter(q => q[0] < 42).sort((p, q) => p[0] - q[0]).slice(0, most).map(q => q[1]);
      this.runs = this.runs.filter(q => { if (near.includes(q.c) && q.born === q.c.born) return true; q.g.gain.setTargetAtTime(0, t, .18); q.s.stop(t + 1.1); for (const e of q.ext || []) e.s.stop(t + 1.1); return false; });
      for (const c of near) if (this.runs.length < most && !this.runs.some(q => q.c === c)) { const K = RUN[c.kind], s = a.createBufferSource(), g = a.createGain(), p = a.createStereoPanner(), f = a.createBiquadFilter(); s.buffer = this.seamless(K[0]); s.loop = true; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = K[4]; s.connect(f).connect(g).connect(p).connect(this.out); s.start(0, R() * s.buffer.duration); const q = { c, born: c.born, s, g, p, f, K, d: null, tone: .94 + (c.id * 37 % 13) / 100 }; if (c.kind === 'auto') this.three(q); this.runs.push(q); }
    }
    for (const q of this.runs) {
      const { c, K } = q, dx = c.x - w.x, dz = c.z - w.z, d = Math.hypot(dx, dz), away = q.d === null ? 0 : clamp((d - q.d) / Math.max(dt, .004), -30, 30); q.away = (q.away || 0) + (away - (q.away || 0)) * Math.min(1, dt * 6); q.d = d; const go = clamp(c.v / 11, 0, 1), pull = clamp(c.acc / 2.2, 0, 1), rate = (K[1] + (K[2] - K[1]) * Math.pow(go, .7) + pull * .14) * q.tone * (343 / (343 + q.away * 1.3));
      if (q.ext) this.gears(q, dt, t, 343 / (343 + q.away * 1.3)); else q.s.playbackRate.setTargetAtTime(rate, t, .12); q.g.gain.setTargetAtTime(this.mute ? 0 : K[3] * (.3 + go * .4 + pull * .3) / (1 + (d / 6.5) ** 1.7), t, .1); q.p.pan.setTargetAtTime(d > 1 ? clamp((dx * Math.cos(w.h) + dz * Math.sin(w.h)) / d, -.9, .9) * .9 : 0, t, .08); q.f.frequency.setTargetAtTime(K[4] / (1 + d / 40), t, .1);
      if (c.acc < -3 && c.v > 1.5 && c.v < 7 && t > this.brake && d < 26 && !['bike', 'scoot'].includes(c.kind)) { this.brake = t + 5 + R() * 9; if (R() < .55) { const g = this.place(c.x, c.z, .055, 30); if (g) this.clip(g, 'squeal', { rate: c.kind === 'bus' ? .62 : .8, vary: .08 }); } }
    }
  }

  /** An auto-rickshaw is three recordings of real ones, not one speeded up: the slow put-put of standing, the pull of setting off and the
   *  full-throated drone under load, with the bodywork buzzing along on top. */
  three(q) {
    const a = this.ac, L = (name, v) => { const s = a.createBufferSource(), g = a.createGain(); s.buffer = this.seamless(name); s.loop = true; g.gain.value = v; s.connect(g).connect(q.f); s.start(0, R() * s.buffer.duration); return { s, g: g.gain, r: s.playbackRate }; };
    q.s.disconnect(); const g = a.createGain(); q.s.connect(g).connect(q.f); q.idle = { g: g.gain, r: q.s.playbackRate }; q.pull = L('auto_pull', 0); q.load = L('auto_load', 0);
    const n = a.createBufferSource(), f = a.createBiquadFilter(), b = a.createGain(), am = a.createOscillator(), dep = a.createGain(); n.buffer = this.noise; n.loop = true; f.type = 'bandpass'; f.frequency.value = 2300 + R() * 900; f.Q.value = 5; b.gain.value = 0; am.type = 'sawtooth'; dep.gain.value = 0; am.connect(dep).connect(b.gain); n.connect(f).connect(b).connect(q.f); n.start(0, R()); am.start(); q.buzz = { g: b.gain, d: dep.gain, r: am.frequency }; q.ext = [q.pull, q.load, { s: n }, { s: am }]; q.gear = 0; q.rpm = 0; q.shift = 0;
  }
  /** Beats a second: about 8 standing, 15 pulling, 21 flat out. It climbs through each gear, drops at the change and burbles when let go. */
  gears(q, dt, t, dop) {
    const { c } = q, v = c.v, top = GEARS[q.gear]; q.shift = Math.max(0, q.shift - dt); if (!q.shift) { if (v > top * .96 && q.gear < 3) { q.gear++; q.shift = .32; } else if (q.gear && v < GEARS[q.gear - 1] * .62) { q.gear--; q.shift = .22; } }
    const thr = q.shift > 0 ? 0 : clamp(c.acc / 1.5 + (v > 2 ? .35 : 0), 0, 1), want = Math.max(8.4 + thr * 3, Math.min(23, 9 + v / GEARS[q.gear] * 12)) - (q.shift > 0 ? 3 : 0); q.rpm += (want - (q.rpm || want)) * Math.min(1, dt * (want > q.rpm ? 5 : 3.2)) + (q.rpm ? 0 : want); const h = (q.rpm + Math.sin(t * 7 + c.id) * .25) * q.tone * dop, set = (p, x, k = .06) => p.setTargetAtTime(x, t, k);
    const a = clamp((h - 9.5) / 3.5, 0, 1), b = clamp((h - 15.5) / 4, 0, 1) * (.45 + thr * .55); set(q.idle.r, clamp(h / 8.4, .85, 1.55)); set(q.pull.r, clamp(h / 15.2, .68, 1.4)); set(q.load.r, clamp(h / 20, .75, 1.25)); set(q.idle.g, Math.cos(a * 1.57)); set(q.pull.g, Math.sin(a * 1.57) * Math.cos(b * 1.2)); set(q.load.g, Math.sin(b * 1.57) * .85); const rat = .012 + (v < .5 ? .02 : 0) + Math.min(.03, Math.abs(c.vy || 0) * .05); set(q.buzz.g, rat); set(q.buzz.d, rat); set(q.buzz.r, Math.max(4, h));
  }

  /** A plane somewhere above: a low rumble that swells and drifts in the wind, a little hiss when it is close, falling in pitch as it goes. */
  jet(loud, q) {
    const J = this.plane; if (!J || this.ac.state !== 'running') return; const t = this.ac.currentTime, set = (p, v, k = .5) => p.setTargetAtTime(v, t, k), v = this.mute || loud < .004 ? 0 : loud * (.82 + .18 * Math.sin(t * .9) * Math.sin(t * .37 + 1)); set(J.low.g, v * .62); set(J.mid.g, v * v * .3); set(J.high.g, v * v * v * .07);
    if (q) { set(J.pan, clamp(q.pan, -.7, .7)); set(J.low.f, (120 + q.near * 170) * q.dop); set(J.mid.f, (q.prop ? 230 : 380 + q.near * 160) * q.dop); set(J.high.f, 1500 * q.dop); }
  }

  update(dt, w) {
    if (this.ac?.state !== 'running') return; const t = this.ac.currentTime, set = (p, v, k = .09) => p.setTargetAtTime(v, t, k), v = Math.abs(w.v), on = w.on; this.ear.x = w.x; this.ear.z = w.z; this.ear.h = w.h;
    // your scooter: it picks up quickly when you open it, holds its note at speed and burbles down when you let go
    const want = on ? 36 + v * 2.9 + w.thr * (17 - v * .5) : 34; this.rev += (want - this.rev) * Math.min(1, dt * (want > this.rev ? 3.4 : 2.1)); const f = this.rev + Math.sin(t * 5.3) * .5 + Math.sin(t * 13.1) * .3; if (this.eng) { const E = this.eng, high = ease((f - 44) / 18), loud = on ? .085 + v * .0035 + w.thr * .05 : 0; set(E.idle.r, clamp(f / 38, .85, 1.75), .05); set(E.rev.r, clamp(f / 74, .6, 1.5), .05); set(E.mid.r, clamp(f / 81, .55, 1.4), .05); set(E.idle.g, loud * Math.cos(high * 1.57)); set(E.rev.g, loud * Math.sin(high * 1.57) * (1 - w.thr * .35)); set(E.mid.g, loud * high * w.thr * .6); }
    set(this.tyre.g, on ? Math.min(.08, v * (.0018 + w.rough * .006)) : 0); set(this.tyre.f, 260 + v * 38 * (1 - w.rough * .4)); set(this.wind.g, on ? Math.min(.14, v * v * .00062) : 0, .3); set(this.wind.f, 260 + v * 32, .3); set(this.wash.g, on ? Math.min(.16, v * (w.water * .16 + w.wet * .0028)) : 0); set(this.skid.g, on && w.skid > .3 && v > 2 ? .045 * w.skid * (1 - w.wet * .7) : 0); set(this.rainy.g, w.rain * .02 + w.rain * w.rain * .055, .5); set(this.rainy.f, 2300 - w.rain * 1100, .5);
    const gust = .6 + .4 * Math.sin(t * .37) * Math.sin(t * .131 + 1); set(this.leaves.g, (w.leafy || 0) * (.007 + w.rain * .012) * gust, .8); set(this.surf.g, (w.sea || 0) * .11 * (.55 + .45 * Math.sin(t * .62) ** 3), .7); set(this.cricket, w.night ? (.004 + (w.leafy || 0) * .012) * Math.max(0, 1 - w.rain * 1.6) * (1 - w.busy * .45) : 0, 1.5);
    this.passing(dt, w); this.quietSpots();
    // the city around you, by what is really here: main road or lane, market or empty street, morning birds or a wet night
    if ((this.mix = (this.mix || 0) - dt) < 0) { this.mix = .4; const dim = w.night ? .6 : 1, dry = 1 - w.rain * .7, stalls = Math.min(1, (w.sites || []).filter(s => s.vendor && Math.hypot(s.x - w.x, s.z - w.z) < 42).length / 4), folk = Math.min(1, (w.people || 0) / 16), busy = w.busy || 0;
      this.bed('traffic', (.08 + busy * .34) * dim * (1 - w.rain * .35)); this.bed('lane', Math.max(0, .75 - busy) * .34 * dim); this.bed('street', folk * .24 * dim * dry); this.bed('market', stalls * folk * .22 * dim * dry); this.bed('bazaar', stalls * busy * .15 * dim * dry); this.bed('rain', w.rain * .4); this.bed('birds', w.night ? 0 : (.035 + (w.leafy || 0) * .2) * (1 - w.rain) * (1.1 - busy * .6)); this.bed('quiet', w.night ? .2 * (1.2 - busy) : 0); }
    if ((this.call -= dt) < 0) { this.call = (w.night ? 15 : 7) + R() * R() * 26; const s = w.sites?.filter(s => s.vendor && Math.hypot(s.x - w.x, s.z - w.z) < 45); if (s?.length && w.rain < .6) { const q = s[Math.floor(R() * s.length)]; this.hawk(q.x, q.z); } }
    if ((this.chat -= dt) < 0) { this.chat = .9 + R() * 3; const p = w.talkers?.[Math.floor(R() * w.talkers.length)]; if (p) this.murmur(p.x, p.z); }
    if ((this.moo -= dt) < 0) { this.moo = 11 + R() * 34; const c = (w.cows || []).filter(c => Math.hypot(c.x - w.x, c.z - w.z) < 45); if (c.length) { const q = c[Math.floor(R() * c.length)]; this.low(q.x, q.z, q.i); } }
    // somebody is always honking a street or two away
    if ((this.far -= dt) < 0) { this.far = (w.night ? 9 : 3.5) + R() * R() * 22 / (.4 + (w.busy || 0)); const b = R() * 6.28, d = 55 + R() * 50; this.horn(['auto', 'car', 'bike', 'auto', 'bus', 'scoot', 'taxi'][Math.floor(R() * 7)], w.x + Math.cos(b) * d, w.z + Math.sin(b) * d, 1.5); }
  }
}
