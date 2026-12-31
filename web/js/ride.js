import * as THREE from 'three';
import { buildCity, HANDHELD, HAZE, SUN, glowMat } from './city3d.js';
import { makeScooter, BLUE } from './life.js';
import { Surface, WALK } from './surface.js';
import { Bike } from './bike.js';
import { Traffic } from './traffic.js';
import { People } from './people.js';
import { buildShops } from './shops.js';
import { Handover } from './handover.js';
import { Weather, Dust, WATER, GRIT } from './weather.js';
import { Mirror } from './roads.js';
import { Sounds } from './sound.js';
import { CityMap, fit } from './map2d.js';
import { smoothRoute, locate, STEP } from './guide.js';
import { Planes } from './planes.js';
import { MapView } from './mapview.js';
import { Police } from './police.js';
import { Wild } from './wild.js';
import { Events, crosses } from './events.js';
import { eventsAhead, queues, queuesAhead, arrival } from './ahead.js';
import { Festive } from './festive.js';
import { Nav } from '/shared/nav.js';
import { api, now as serverNow, live, loadCity, esc, rs, km, toast } from './api.js';
import { renderDash, paySlip } from './dash.js';
import { UPGRADES, PAINTS, STOCK, tune } from '/shared/garage.js';
import { RATES, nextMilestone } from '/shared/pricing.js';
import { SHIFT } from '/shared/shift.js';
import { FESTIVALS, festival, celebrate } from '/shared/festival.js';
import { drawCard, linkTo, dare } from './share.js';

const $ = id => document.getElementById(id), clamp = THREE.MathUtils.clamp;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

async function main() {
  const [city, cat, me, kit] = await Promise.all([loadCity(), api('catalog'), api('me'), api('garage'), document.fonts.load('800 40px Anek', 'फटाफट'), document.fonts.load('700 40px Anek', 'ABC')]);
  const nav = new Nav(city), map = new CityMap(city), surf = new Surface(nav, city), rider = new Bike(surf), P = rider.P;
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(HAZE, .00135);
  const cam = new THREE.PerspectiveCamera(58, 1, .3, 9000); cam.layers.enable(1);
  const hemi = new THREE.HemisphereLight('#dfe9ff', '#a98d6c', 1.75); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffdcae', 3.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 420 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; scene.add(sun, sun.target);
  const world = buildCity(scene, city, nav, cat.stores, surf), shops = buildShops(scene, city, cat.stores, world.solids), bike = makeScooter(), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, sfx = new Sounds(), weather = new Weather(scene, hemi, sun, { calm, sounds: sfx }), dust = new Dust(scene), mirror = new Mirror(renderer, scene), traffic = new Traffic(scene, nav, surf, world.solids), people = new People(scene, nav, surf, world.sites, traffic, world.solids), hand = new Handover({ scene, bike, shops, solids: world.solids, surf, sounds: sfx, P: rider.P }); hand.now = serverNow; hand.traffic = traffic;
  const police = new Police({ scene, sig: traffic.sig, nav, surf, solids: world.solids, sounds: sfx }), wild = new Wild({ scene, city, solids: world.solids, people, sounds: sfx, lines: world.lines, nav, surf }); police.say = m => say(m, false, 4200); traffic.law = (node, c, kind) => node === police.node && police.report(c, kind, false);
  const living = new Events({ scene, nav, surf, solids: world.solids, people, traffic, sfx, dust, world }), planes = new Planes({ scene, sounds: sfx }), dress = new Festive({ scene, nav, surf, world, people, div: traffic.div });
  scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.matrixAutoUpdate && !o.children.length && (o.castShadow || o.layers.mask === 2) && o.parent === scene) { o.updateMatrix(); o.updateMatrixWorld(true); o.matrixAutoUpdate = false; } }); // the city stands still
  scene.add(bike.root); Object.defineProperty(people, 'guests', { get: () => police.f.root.visible ? [...hand.guests, police.f] : hand.guests }); traffic.people = people; traffic.sounds = people.sounds = sfx; traffic.spray = (...a) => dust.spray(...a);

  // headlamp: a real light for walls and people, plus a soft pool on the road
  const lamp = new THREE.SpotLight('#fff0cc', 0, 70, .5, .7, 1.1); lamp.position.set(0, 1.15, -1); lamp.target.position.set(0, .2, -14); bike.root.add(lamp, lamp.target);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(6, 17).rotateX(-Math.PI / 2).translate(0, .07, -9), glowMat()); { const n = beam.geometry.attributes.position.count, c = new Float32Array(n * 3).fill(1); beam.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); } const BEAM = new THREE.Color('#b8a46c'); bike.root.add(beam);

  const sky = { night: false, rain: false }, day = weather.day; try { sky.rain = !!JSON.parse(localStorage.sky || '{}').rain; const h = +sessionStorage.day; if (h > 0 && h < 24) day.h = h; } catch {} // a visit begins late in the afternoon; reloading carries on from the same hour
  let T = tune(STOCK), G = { wallet: 0, levels: STOCK, paints: ['pearl'], paint: 'pearl' };
  function setSky() {
    weather.set({ rain: sky.rain }); lamp.distance = 45 + 22 * T.lamp; beam.scale.set(.8 + T.lamp * .2, 1, .8 + T.lamp * .22); localStorage.sky = JSON.stringify({ rain: sky.rain }); daylight(0);
  }
  /** The city's clock runs while you ride. Lamps and headlights come up with the dusk, and work after dark pays more. */
  let clockAt = 0;
  function daylight(dt) {
    day.step(dt); const k = day.lamps; for (const [m, c] of [[world.pools, null], [beam, BEAM], [traffic.glow, null]]) { m.visible = k > .01; c ? m.material.color.copy(c).multiplyScalar(k) : m.material.color.setScalar(k); } traffic.lights = k; lamp.intensity = 70 * T.lamp * k;
    if (sky.night !== day.dark) { sky.night = day.dark; skyButtons(); if (S.on) { sendPos(true).catch(() => {}); if (sky.night && !S.active) say(`It’s dark. Every delivery now pays ${rs(RATES.rider.night)} more`); } }
    if (S.on && (clockAt -= dt) < 0) { clockAt = 5; sessionStorage.day = day.h.toFixed(3); }
  }

  // the goal ring, its beam and the painted route
  const ring = new THREE.Group(); { const m = new THREE.MeshBasicMaterial({ color: '#d7f23a', transparent: true, opacity: .95, depthWrite: false }), a = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.7, 40).rotateX(-Math.PI / 2), m), b = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 60, 32, 1, true).translate(0, 30, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, vertexShader: 'varying float y; void main(){ y=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float y; void main(){ gl_FragColor=vec4(.84,.95,.23,.34*exp(-y*.16)+.05*(1.-y/60.)); }' })); a.position.y = .24; ring.add(a, b); ring.visible = false; scene.add(ring); }
  const ribbon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { t: { value: 0 }, from: { value: 0 }, show: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float t, from, show; void main(){ float a=u.y-from, w=abs(u.x-.5)*2., q=fract(u.y/4.5+w*.16-t), e=fwidth(u.y/4.5)+.01, c=smoothstep(0.,e,q)*(1.-smoothstep(.36,.36+e,q))*(1.-smoothstep(.8,.86,w)), side=smoothstep(.86,.9,w)*(1.-smoothstep(.96,1.,w)); if(a<0.) discard; gl_FragColor=vec4(.84,.95,.23,show*max(max(.16,c*.95),side*.55)*smoothstep(1.,8.,a)*(1.-smoothstep(170.,225.,a))); }' })); ribbon.frustumCulled = false; scene.add(ribbon);

  // ---- state ----
  const keys = {}, S = { on: false, paused: false, active: null, visit: null, offers: [], dash: null, condition: 100, route: null, busy: false, cam: 0, slip: null, readySaid: false };
  const road = () => nav.snap(P.x, P.z);
  const putAt = (x, z) => { const s = nav.snap(x, z), a = nav.at(s.edge, clamp(s.s, 5, Math.max(5, s.edge.len - 5))), o = Math.min(3, s.edge.w / 4); P.x = a.x + a.dz * o; P.z = a.z - a.dx * o; P.h = Math.atan2(a.dx, -a.dz); P.v = 0; rider.reset(); camInit = false; };
  let camInit = false;

  // ---- sound ----
  const sound = () => sfx.start(), beep = (...a) => sfx.beep(...a), horn = on => { if (on === !!S.horn) return; S.horn = on; $('horn').classList.toggle('on', on); if (!on) return sfx.hornOff(); sound(); { const c = Math.cos(P.h) * 14, s = Math.sin(P.h) * 14; sfx.hornOn(((world.clear(P.x, P.z, P.x + c, P.z + s) < 1) + (world.clear(P.x, P.z, P.x - c, P.z - s) < 1)) / 2); } S.hornAt = performance.now(); S.heard = 0; };
  // people and drivers hear it after a moment, and a long blast is noticed again now and then
  const heard = () => { if (!S.horn) return; const held = (performance.now() - S.hornAt) / 1000; if (held >= S.heard) { S.heard = held + 1.3; people.honked(P, held); living.honked(P); traffic.honked(P, held); if (held < .1) wild.startle(P.x, P.z, 26); } };

  let sayT; const say = (m, big = false, ms = 3600) => { const e = $('say'); e.textContent = m; e.hidden = false; e.classList.toggle('big', big); clearTimeout(sayT); sayT = setTimeout(() => e.hidden = true, ms); };

  // ---- server ----
  const goal = () => S.active && (S.active.state === 'accepted' ? S.active.store : S.active.drop);
  function setActive(o) {
    const was = S.active; S.active = o && ['accepted', 'picked_up'].includes(o.state) ? o : null; if (S.active && S.visit) { S.visit = null; S.route = null; }
    if (!was || !S.active || was.id !== S.active.id || was.state !== S.active.state) { S.route = null; S.readySaid = false; if (S.active) { const g = goal(); ring.position.set(g.stop[0], 0, g.stop[1]); } }
    if (S.active && was?.id !== S.active.id) S.condition = Number(sessionStorage['c' + S.active.id] ?? 100);
    ring.visible = !!S.active; hand.set(S.active); tickets();
  }
  // ---- the five-minute shift ----
  const left = () => S.shift ? S.shift.ends - (S.shift.pausedAt || serverNow()) : Infinity, mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const sync = q => { S.shift = { ...S.shift, ...q }; }, carrying = () => S.active?.state === 'picked_up';
  function purse() {
    const s = S.shift, d = S.dash, n = s ? s.n : d?.today.n ?? 0, m = nextMilestone(n), up = s && S.dare ? S.dare.total - s.total : null; $('money').textContent = rs(s ? s.total : d?.today.total ?? 0); $('count').textContent = `${n} ${n === 1 ? 'delivery' : 'deliveries'}${s ? '' : ' today'}`;
    $('next').textContent = up !== null ? up >= 0 ? `${rs(up + 1)} to beat ${S.dare.name}` : `You beat ${S.dare.name}!` : m ? `${m.left} more for +${rs(m.bonus)}` : ''; $('clock').hidden = !s; $('next').classList.toggle('dared', up !== null);
  }
  // pausing and resuming go to the server one after the other, in the order they happened
  let line = Promise.resolve(); const shiftDo = what => { const id = S.shift?.id; line = line.then(async () => { if (!S.shift || S.shift.id !== id) return; try { const r = await api('shift/' + what, {}); if (S.shift?.id === id) { sync(r.shift); S.holding = !!r.shift.pausedAt; } } catch (e) { if (e.status === 409) finish(); } }); };
  function hold(v) { const s = S.shift; if (!s || S.ending) return; if (v && !s.pausedAt && s.pauses > 0 && left() > 0) { s.pausedAt = serverNow(); shiftDo('pause'); } else if (!v && s.pausedAt) { s.ends += serverNow() - s.pausedAt; s.pausedAt = null; shiftDo('resume'); } }
  function ticking() {
    const s = S.shift; if (!s || S.ending) return; const l = left(), c = $('clock'), over = l <= 0; if (over && (!carrying() || l < -SHIFT.grace)) return finish(); const sec = Math.ceil(l / 1000); c.textContent = over ? '+' + mmss(SHIFT.grace + l) : mmss(l); c.classList.toggle('last', l < 30500); c.classList.toggle('held', !!s.pausedAt); if (s.pausedAt || s.sec === sec) return; s.sec = sec;
    if (sec === 30) { beep([[880, .12], [880, .12], [1175, .22]]); say('30 seconds left', true, 2600); } else if (sec <= 5 && sec > 0) beep([[988, .07]]); else if (sec === 0) { beep([[659, .14], [494, .3]]); say('Time! Finish this one for extra seconds', true, 4000); }
  }
  async function finish(now = false) {
    const s = S.shift; if (!s || S.ending) return; S.ending = true; for (const k in keys) keys[k] = false; horn(false);
    for (let i = 0; ; i++) { try { const r = await api('shift/finish', { id: s.id, now, reds: (S.reds || 0) - s.reds, spills: s.spills, falls: s.falls }); if (r.shift) { sync(r.shift); if (i > 4) now = true; await new Promise(k => setTimeout(k, 700)); if (carrying() && left() > -SHIFT.grace && !now) { S.ending = false; return; } continue; } S.result = r.result; break; } catch (e) { if (e.status === 404 || i > 6) { toast(e.message); S.ending = false; S.shift = null; return home(); } await new Promise(k => setTimeout(k, 1200)); } }
    S.shift = null; S.ending = false; S.on = false; S.slip = null; setActive(null); S.route = null; ribbon.visible = false; shut(); $('hud').hidden = true; $('nav').hidden = true; camInit = false; ended(S.result); refresh();
  }
  function ended(r) {
    const d = S.dare, beat = d && r.total > d.total; $('ehead').textContent = 'Shift over. You made'; $('etotal').textContent = rs(r.total); const b = $('ebest'); b.className = r.total && r.isBest ? 'best' : ''; b.textContent = beat ? `You beat ${d.name}’s ${rs(d.total)}!` : r.total && r.isBest ? 'New best!' : r.best ? `Your best is ${rs(r.best)}` : 'Deliver one order to get on the board'; if (d && !beat && r.total) b.textContent += `. ${rs(d.total - r.total + 1)} more beats ${d.name}`;
    $('etitle').textContent = r.title; $('estats').innerHTML = [[r.n === 1 ? 'Delivery' : 'Deliveries', r.n], ['Best tip', rs(r.tip)], ['Bag condition', r.condition === null ? '–' : r.condition + '%'], ...(r.rank ? [['Today’s rank', '#' + r.rank]] : [])].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(''); $('estats').style.gridTemplateColumns = r.rank ? 'repeat(2,1fr)' : ''; $('eshare').hidden = !r.total; $('oend').hidden = false; beep(r.isBest && r.total ? [[523, .1], [659, .1], [784, .1], [1047, .3]] : [[523, .12], [659, .2]]); $('eagain').focus();
  }
  function home() { $('oend').hidden = true; $('hud').hidden = true; S.on = false; $('title').hidden = false; camInit = false; skyButtons(); }
  /** One frame of the game at any size, for the share card. */
  function photo(w, h) {
    const p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, c = document.createElement('canvas'), things = [...people.list, ...people.beasts, ...traffic.cars.filter(q => !q.dead)];
    // stand where nothing blocks the view of the scooter
    const rate = z => { const ax = P.x + Math.sin(z) * 5, az = P.z - Math.cos(z) * 5; let k = world.clear(P.x, P.z, ax, az) * 4; for (const o of things) { const t = clamp(((o.x - P.x) * (ax - P.x) + (o.z - P.z) * (az - P.z)) / 25, .15, 1.1), d = Math.hypot(P.x + (ax - P.x) * t - o.x, P.z + (az - P.z) * t - o.z); if (d < 2.2) k -= 2.2 - d; } return k; }, z = [2.55, -2.55, 2.1, -2.1, .8, -.8].map(k => P.h + k).reduce((a, b) => rate(b) > rate(a) + .3 ? b : a); c.width = w; c.height = h; cam.position.set(P.x + Math.sin(z) * 5, P.y + 1.7, P.z - Math.cos(z) * 5); cam.lookAt(P.x, P.y + .95, P.z); cam.fov = 50; cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); c.getContext('2d').drawImage(renderer.domElement, 0, 0); cam.position.copy(p); cam.quaternion.copy(q); cam.fov = f; size(); return c;
  }
  async function share() {
    const r = S.result; show('oshare', true); if (S.card?.id !== r.id) { $('scard').removeAttribute('src'); try { const blob = await drawCard(r, $('name').value, photo); if (S.card) URL.revokeObjectURL(S.card.url); S.card = { id: r.id, blob, url: URL.createObjectURL(blob) }; } catch (e) { console.error(e); return toast('The picture did not come out. The link still works'); } } $('scard').src = $('ssave').href = S.card.url;
  }
  const copy = async () => { try { await navigator.clipboard.writeText(`${dare(S.result)} ${linkTo(S.result.id)}`); toast('Challenge copied. Paste it anywhere'); } catch { prompt('Copy this link', linkTo(S.result.id)); } };
  $('eshare').onclick = share; $('scopy').onclick = copy; $('ehome').onclick = home; $('eagain').onclick = () => begin(false);
  $('sgo').onclick = async () => { const r = S.result, body = { title: 'Phataphat', text: dare(r), url: linkTo(r.id) }, file = S.card?.id === r.id && new File([S.card.blob], 'phataphat-shift.jpg', { type: 'image/jpeg' }); if (!navigator.share) return copy(); try { await navigator.share(file && navigator.canShare?.({ files: [file] }) ? { files: [file], text: `${body.text} ${body.url}` } : body); } catch (e) { if (e.name !== 'AbortError') copy(); } };

  let loading = false, again = false;
  async function refresh() {
    if (loading) { again = true; return; } loading = true;
    try { const d = await api('rider'); const seen = new Set(S.offers.map(o => o.id)); S.dash = d; if (d.garage) fitOut(d.garage); { const shops = new Set(), other = d.offers.filter(o => !o.demo || !shops.has(o.store.id) && shops.add(o.store.id)); S.offers = [...other, ...d.offers.filter(o => !other.includes(o))].slice(0, 3); } if (S.on && !d.active && S.offers.some(o => !seen.has(o.id))) beep([[784, .1], [988, .14]]); setActive(d.active); if (d.shift && S.shift && d.shift.id === S.shift.id) sync(d.shift); purse(); if (!$('odash').hidden) renderDash($('dash'), d, { canAccept: true }); }
    catch (e) { toast(e.message); } finally { loading = false; if (again) { again = false; refresh(); } }
  }
  async function step(what, body = {}) {
    if (S.busy || !S.active) return; S.busy = true;
    try {
      await sendPos(true); const o = await api(`orders/${S.active.id}/${what}`, body);
      if (what === 'pickup') { beep([[523, .1], [659, .1], [784, .16]]); say(`Bag loaded. ${o.note ? o.customer + ' says: ' + o.note : 'Take it to ' + o.customer}`, false, 5500); setActive(o); }
      if (what === 'deliver') { beep([[659, .1], [784, .1], [988, .1], [1319, .3]]); say(`Delivered! ${rs(o.pay.total)} earned`, true, 5000); sessionStorage.removeItem('c' + o.id); S.slip = { o, until: performance.now() + 5000 }; setActive(null); if (left() <= 0) finish(); else refresh(); }
      if (what === 'release') { setActive(null); refresh(); }
    } catch (e) { if (e.status !== 425) { toast(e.message); if (e.status === 409 || e.status === 403) refresh(); await new Promise(r => setTimeout(r, 1500)); } } finally { S.busy = false; }
  }
  async function accept(id) { if (S.busy || S.active) return; S.busy = true; try { await sendPos(true); const o = await api(`orders/${id}/accept`, {}); beep([[660, .08], [880, .16]]); S.slip = null; setActive(o); say(`Collect from ${o.store.name}`); } catch (e) { toast(e.message); refresh(); } finally { S.busy = false; } }
  let last = [1e9, 0, 0], posBusy = false;
  async function sendPos(force) { const now = Date.now(); if (!S.on || (posBusy && !force)) return; if (!force && Math.hypot(P.x - last[0], P.z - last[1]) < .5 && now - last[2] < 4000) return; last = [P.x, P.z, now]; posBusy = true; try { await api('rider/pos', { x: +P.x.toFixed(1), z: +P.z.toFixed(1), h: +P.h.toFixed(2), v: +Math.abs(P.v).toFixed(1), sky }); } catch (e) { const b = e.data?.back; if (b) { P.x = b.x; P.z = b.z; P.v = 0; rider.reset(); S.route = null; camInit = false; say(e.message); } if (force) throw e; } finally { posBusy = false; } }
  setInterval(() => sendPos(), 450);

  // ---- order slips ----
  const count = o => o.items.reduce((s, i) => s + i.qty, 0);
  function tickets() {
    const el = $('tickets'), a = S.active;
    let h = '';
    if (S.slip) h = `<button class="job1" data-more><div class="row"><h3>${esc(S.slip.o.customer)} got it</h3><b class="pos">+${rs(S.slip.o.pay.total)}</b></div><div class="where">${S.slip.o.onTime ? 'On time' : 'A little late'}, tip ${rs(S.slip.o.pay.tip)}</div>${S.more ? `<div class="more">${paySlip(S.slip.o.pay)}</div>` : ''}</button>`;
    else if (a) h = `<button class="job1 ${a.demo ? '' : 'live'}" data-more aria-expanded="${!!S.more}" aria-label="Order details"><div class="row"><h3>${esc(a.state === 'accepted' ? a.store.name : a.customer)}</h3><b id="due"></b></div><div class="where"><span>${esc(a.state === 'accepted' ? a.store.street : a.drop.street)}</span><b id="eta"></b></div><div class="bagline"><svg viewBox="0 0 13 14" aria-hidden="true"><path d="M1 4h11l-1 10H2z"/><path d="M4 5V3.4a2.5 2.5 0 0 1 5 0V5" fill="none" stroke="#11183a" stroke-width="1.4"/></svg><div class="meter"><i id="condb" style="width:${S.condition}%"></i></div><span id="condn">${Math.round(S.condition)}%</span></div>${S.more ? `<div class="more"><b>${a.code}</b>, ${esc(a.state === 'accepted' ? 'collect at the counter' : a.drop.area)}${a.items.map(i => `<div>${i.qty} × ${esc(i.name)}</div>`).join('')}${a.state === 'picked_up' && a.note ? `<p class="mute">“${esc(a.note)}”</p>` : ''}</div>` : ''}</button>`;
    else h = S.offers.map((o, i) => `<button class="slip offer ${o.demo ? '' : 'live'}" data-id="${o.id}"><div class="row"><h3>${esc(o.store.name)}</h3><span class="fee">${rs(o.estimate.total)}</span></div><div>to ${esc(o.drop.street)}</div><div class="row"><span class="mute">${o.demo ? '' : 'Live customer, '}${km(o.pickupM)} + ${km(o.dist)}, ${count(o)} ${count(o) > 1 ? 'items' : 'item'}</span><b><kbd>${i + 1}</kbd></b></div>${o.expires ? `<div class="left"><i data-exp="${o.expires}"></i></div>` : ''}</button>`).join('') || '<div class="slip">Looking for orders near you…</div>';
    if (el.dataset.h !== h) { const sig = a ? a.id + a.state : S.slip ? 'slip' : S.offers.map(o => o.id).join(); el.innerHTML = h; el.dataset.h = h; if (el.dataset.sig === sig) for (const s of el.children) s.style.animation = 'none'; el.dataset.sig = sig; }
  }
  let foldT; $('tickets').onclick = e => { const b = e.target.closest('[data-id]'); if (b) return accept(b.dataset.id); if (!e.target.closest('[data-more]')) return; S.more = !S.more; if (S.slip) S.slip.until = performance.now() + (S.more ? 9000 : 2500); clearTimeout(foldT); if (S.more) foldT = setTimeout(() => { S.more = false; tickets(); }, 7000); tickets(); document.activeElement?.blur(); };

  // ---- controls ----
  const K = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hard' };
  const OVERS = ['oshare', 'odev', 'odash', 'ohelp', 'ogarage', 'oranks', 'omap'], shut = () => OVERS.forEach(o => { if (!$(o).hidden) show(o, false); });
  const show = (id, v) => { $(id).hidden = !v; if (id === 'omap') v ? atlas.show() : atlas.hide(); S.paused = OVERS.some(o => !$(o).hidden); if (id === 'ohelp' && v) hold(true); else if (!S.paused && !S.keep) hold(false); for (const k in keys) keys[k] = false; horn(false); if (S.paused) $(id).querySelector('[data-close]')?.focus(); else document.activeElement?.blur(); };
  const dash = v => { if (v && S.dash) renderDash($('dash'), S.dash, { canAccept: true }); show('odash', v); }, help = v => { skyButtons(); $('drop').hidden = S.active?.state !== 'accepted'; show('ohelp', v); const s = S.shift; $('off').textContent = s ? 'End shift' : 'End ride'; $('pausenote').textContent = !s ? 'Your scooter is parked. Delivery clocks keep running, because customers do.' : s.pausedAt ? `The shift clock has stopped. ${s.pauses - (S.holding ? 0 : 1) || 'No'} more ${s.pauses - (S.holding ? 0 : 1) === 1 ? 'pause' : 'pauses'} this shift.` : 'You have used your 3 pauses, so the shift clock is still running.'; };
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' && S.paused) return shut(); if (!S.on) return;
    if (e.code === 'Escape') return help(true);
    if (e.code === 'Tab' && (!S.paused || e.target === document.body)) { e.preventDefault(); const v = $('odash').hidden; shut(); return dash(v); }
    if (e.code === 'KeyP') return S.paused ? shut() : help(true);
    if (e.code === 'KeyM' && !e.repeat && (!S.paused || !$('omap').hidden)) { const v = $('omap').hidden; shut(); if (v) show('omap', true); return; }
    if (!$('omap').hidden && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) shut(); // start riding and the map folds away
    if (S.paused) return; if (e.code === 'KeyG') return garage(); if (e.code === 'KeyL') return ranks(); sound();
    if (K[e.code]) { keys[K[e.code]] = true; e.preventDefault(); return; } if (e.repeat) return;
    if (fork && e.code === 'KeyY' && fork.way) return $('forkgo').click(); if (fork && e.code === 'KeyN') return $('forkstay').click(); if (e.code === 'KeyH') horn(true); if (e.code === 'KeyC') { S.cam = (S.cam + 1) % 3; camInit = false; } if (e.code === 'KeyR') { putAt(P.x, P.z); say('Back on the road'); } if (e.code === 'KeyV') { sfx.setMute(!sfx.mute); say(sfx.mute ? 'Sound off' : 'Sound on'); }
    const n = /^Digit([123])$/.exec(e.code)?.[1]; if (n && !S.active && S.offers[n - 1]) { S.slip = null; accept(S.offers[n - 1].id); }
  });
  addEventListener('keyup', e => { if (e.code === 'KeyH') horn(false); if (K[e.code]) keys[K[e.code]] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; horn(false); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) return; horn(false); if (S.on && S.shift && !S.paused && S.shift.pauses > 0) help(true); });
  { const b = $('horn'); b.onpointerdown = e => { e.preventDefault(); if (e.pointerType !== 'mouse' || e.button === 0) { b.setPointerCapture(e.pointerId); if (S.on && !S.paused) horn(true); } }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => horn(false); b.oncontextmenu = e => e.preventDefault(); b.onclick = e => { if (e.detail === 0 && S.on && !S.paused) { horn(true); setTimeout(() => horn(false), 260); } }; }
  document.querySelectorAll('.pads button').forEach(b => { const s = v => e => { e.preventDefault(); sound(); keys[b.dataset.k] = v; }; b.onpointerdown = s(true); b.onpointerup = b.onpointerleave = b.onpointercancel = s(false); });
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = shut);
  $('mini').onclick = () => { if (S.on && !S.paused) show('omap', true); }; $('mini').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); $('mini').onclick(); } };
  $('bdash').onclick = () => { S.keep = true; shut(); S.keep = false; dash(true); }; $('bhelp').onclick = () => help(true); $('drop').onclick = () => { help(false); step('release'); }; $('dash').onclick = e => { const id = e.target.dataset.accept; if (id) accept(id).then(() => dash(false)); };
  let sure = 0; $('off').onclick = async () => { if (S.shift) { if (Date.now() - sure > 4000) { sure = Date.now(); $('off').textContent = 'Tap again to end'; setTimeout(() => { $('off').textContent = S.shift ? 'End shift' : 'End ride'; }, 4000); return; } sure = 0; return finish(true); } if (S.active) return toast('Finish or give back your order first'); shut(); home(); try { await api('rider/online', { online: false }); } catch {} };

  // ---- riding ----
  let bumpAt = 0, shake = 0, wasWet = 0, scold = 0;
  const spill = (amount, why) => { amount *= 1 - T.cushion; const now = performance.now(); if (now - bumpAt < 600 || amount < .8) return; bumpAt = now; if (S.active?.state === 'picked_up') { S.condition = Math.max(0, S.condition - amount); if (S.shift) S.shift.spills++; sessionStorage['c' + S.active.id] = S.condition; say(why); } };
  const jolt = k => { shake = Math.max(shake, Math.min(.5, k)); };
  function ride(dt) {
    const ox = P.x, oz = P.z, stop = S.paused; surf.wet = weather.wet;
    if (hand.act && keys.up && hand.cancel()) say('They will wait. Stop in the ring when you are ready'); rider.update(dt, stop || hand.locked ? { hard: true, want: 0 } : { up: keys.up, down: keys.down, hard: keys.hard, want: (keys.right ? 1 : 0) - (keys.left ? 1 : 0) }, T);
    for (const e of rider.events.splice(0)) {
      if (e.type === 'kerb') { jolt(.05 + e.power * (e.up ? .024 : .014)); sfx.thud(.15 + e.power * .07); if (e.up && e.power > 5) spill(e.power * .5, 'That kerb shook the bag'); }
      if (e.type === 'hole') { jolt(.04 + e.power * .02); sfx.thud(.1 + e.power * .07); if (rider.water > .01) { sfx.splash(.2); dust.spray(P.x, P.z, P.h, 6, .2, .08); } else dust.puff(P.x, .08, P.z, GRIT, 4, .6); }
      if (e.type === 'hump') { jolt(e.power * .018); if (e.power > 5) sfx.thud(e.power * .05); } if (e.type === 'ramp') jolt(.03);
      if (e.type === 'spill') spill(e.power, 'Rough road. Something spilled'); if (e.type === 'fall') { if (S.shift) S.shift.falls++; sfx.crash(1.2); jolt(.5); dust.puff(P.x, .1, P.z, weather.wet > .4 ? WATER : GRIT, 14, 1.2); say('You came off. Up you get'); }
    }
    const fast = Math.abs(P.v), struck = (hard, x, z, why, metal) => { if (hard < 1) return; jolt(hard * .045); metal ? sfx.crash(Math.min(1.2, hard * .11)) : sfx.thud(hard * .11); if (hard > 3) { spill(2 + hard * .9, why); dust.puff(x, .5, z, GRIT, Math.min(9, 2 + hard), .7); } };
    // walls
    const bx = P.x, bz = P.z; if (world.collide(P, .5) > .002) { const nx = P.x - bx, nz = P.z - bz, l = Math.hypot(nx, nz) || 1; struck(rider.bump(nx / l, nz / l), P.x, P.z, 'That hit shook the bag'); }
    // stalls, trees, parked bikes, barriers: feel for them at both ends of the scooter
    for (const o of [.62, -.45]) { const x = P.x + Math.sin(P.h) * o, z = P.z - Math.cos(P.h) * o, q = world.solids.hit(x, z, .3); if (!q) continue; if (q.s.light && fast > 2) { world.topple(q.s, P.h); P.v *= .82; struck(Math.min(4, fast * .4), x, z, q.s.kind === 'stumps' ? 'Bowled! You knocked their stumps over' : 'Mind the barricade', q.s.kind === 'barrier'); } else { P.x += q.nx * q.depth; P.z += q.nz * q.depth; struck(rider.bump(q.nx, q.nz, 0, 0, 1, .18), x, z, 'That hit shook the bag', q.s.kind === 'parked'); } }
    // the divider: a glancing touch rubs you along it, a square hit stops you
    for (const o of [.62, -.45]) { const x = P.x + Math.sin(P.h) * o, z = P.z - Math.cos(P.h) * o, q = world.divider.hit(x, z, .24); if (!q) continue; P.x += q.nx * q.depth; P.z += q.nz * q.depth; struck(rider.bump(q.nx, q.nz, 0, 0, 1, .12), x, z, 'You clipped the divider'); }
    // other vehicles push back according to their weight
    const t = traffic.hit(P, .42); if (t) { P.x += t.nx * t.depth; P.z += t.nz * t.depth; const hard = rider.bump(t.nx, t.nz, t.vx, t.vz, t.share, .3); if (hard > .8) { traffic.shove(t, hard); if (hard > 3) police.report(P, 'crash', true); struck(hard, P.x - t.nx * .4, P.z - t.nz * .4, 'You hit a vehicle', true); if (hard > 2 && Math.random() < .7) setTimeout(() => sfx.shout(t.c.x, t.c.z, false), 500); } }
    const c = people.closeCall; people.closeCall = null; if (c && fast > 1.5) { P.v *= .55; jolt(.08); if (performance.now() - scold > 2500) { scold = performance.now(); sfx.kids(c.p.x, c.p.z); sfx.shout(c.p.x, c.p.z, true); say('अरे, मुलं आहेत! Slow down, children are playing'); if (fast > 4) spill(4, 'Braked hard for a child'); if (fast > 6) police.report(P, 'crash', true); } }
    const b = people.bumped; people.bumped = null; if (b) { P.v *= b.power > 3 ? .5 : .75; rider.side -= (b.x * Math.cos(P.h) + b.z * Math.sin(P.h)) * .8; sfx.thud(.3); sfx.shout(b.p.x, b.p.z, b.power > 4); jolt(.12); if (b.power > 3) { spill(4 + b.power * .7, 'Careful! You bumped someone'); police.report(P, 'crash', true); } if (performance.now() - scold > 3000) { scold = performance.now(); say(b.power > 3 ? 'अरे! बघून चालव! Watch where you ride' : 'अरे, सांभाळून. Easy there'); } }
    for (const a of people.beasts) { const R = a.kind === 'cow' ? .95 : .4, dx = P.x - a.x, dz = P.z - a.z, d = Math.hypot(dx, dz); if (d < R + .35 && d > .01) { P.x += dx / d * (R + .35 - d); P.z += dz / d * (R + .35 - d); struck(rider.bump(dx / d, dz / d, 0, 0, a.kind === 'cow' ? .85 : .3, .1), P.x, P.z, a.kind === 'cow' ? 'The cow has right of way' : 'Mind the dog'); if (a.kind === 'dog') sfx.bark(a.x, a.z); } }
    // spray and grit from the tyres
    if (rider.water > .012 && fast > 1.5) { dust.spray(P.x + Math.sin(P.h) * .6, P.z - Math.cos(P.h) * .6, P.h, fast, .12, rider.water); if (wasWet < .012 && fast > 3) sfx.splash(Math.min(.35, fast * .03)); } else if (weather.wet > .45 && fast > 5) { if (Math.random() < .5) dust.add(P.x - Math.sin(P.h) * .8, .15, P.z + Math.cos(P.h) * .8, 0, .9, 0, .4, .08, .7, WATER, .16, 3); } else if ((rider.mud > .2 || rider.rough > .5 || rider.skid > .5) && fast > 3 && Math.random() < .4) dust.spray(P.x - Math.sin(P.h) * .7, P.z + Math.cos(P.h) * .7, P.h, fast, .2, 0); wasWet = rider.water;
    { const f = police.f, dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz); if (f.root.visible && d < .72 && d > .01) { P.x += dx / d * (.72 - d); P.z += dz / d * (.72 - d); struck(rider.bump(dx / d, dz / d, 0, 0, .5, .2), P.x, P.z, 'Mind the inspector'); police.report(P, 'crash', true); } }
    const s = P.road = road(); rules(dt, s); if (!world.onLand(P.x, P.z) || s.d > 120) { putAt(ox, oz); say('That’s the sea. Back on the road'); }
  }

  // ---- road rules: only real offences, and only where an inspector could see them ----
  let speeding = 0, onWalk = 0;
  function rules(dt, s) {
    const j = traffic.sig.watch(P, s); if (j) { S.reds = (S.reds || 0) + 1; if (j.node === police.node) police.report(P, 'red', true); } const n = police.node; if (!n) { speeding = onWalk = 0; return; } const d = Math.hypot(P.x - n.x, P.z - n.z);
    speeding = d < 32 && P.v > 13.2 ? speeding + dt : 0; if (speeding > .7 && police.report(P, 'fast', true)) speeding = -20; const g = surf.near(P.x, P.z); onWalk = d < 32 && g.sd > .5 && g.sd < g.wide && P.v > 3.5 ? onWalk + dt : 0; if (onWalk > .9 && police.report(P, 'walk', true)) onWalk = -20;
  }

  // ---- route guidance ----
  const onRoute = (R, e) => { if (!R.set) { R.set = new Set(); for (let k = 0; k < R.mid.length; k += 3) { const s = nav.snap(...R.mid[k], 1); if (s) R.set.add(s.edge.id); } } return R.set.has(e.id); };
  /** The next signal, shown on screen while you can still do something about it. */
  function lights() { const r = P.road, a = r && r.d < r.edge.w / 2 + 1 ? traffic.sig.ahead(r.edge, r.s, P.h) : null, on = !!a && a.d > -3 && a.d < 55, el = $('sig'); el.hidden = !on; if (!on) return; const l = traffic.sig.light(a.node, a.arm.group), left = Math.ceil(traffic.sig.left(a.node, a.arm.group)); el.dataset.l = l; el.lastElementChild.textContent = l === 2 ? 'Go' : l === 1 ? 'Slow down' : `Stop, ${left} s`; }
  // what the rider has chosen to go round, what they have been asked and told about, and the question on screen
  const dodge = new Set(), asked = new WeakMap(), met = new WeakSet(), told = new WeakSet(); let fork = null, jams = [], jamAt = 0;
  const target = () => S.active ? goal() : S.visit;
  function plan() {
    const g = target(); if (!g) { S.route = null; return; } const r = nav.route([P.x, P.z], g.stop, { h: P.h, back: P.v > 2 ? 90 : 25, dodge }); if (!r) return;
    const q = smoothRoute(r, surf, nav); S.route = { ...q, q: q.lane, i: 0, far: 0, stray: 0, at0: performance.now(), streets: new Set() }; ribbon.material.uniforms.show.value = 0; draw();
    const end = q.lane.at(-1); if (S.active && world.divider.hit(g.stop[0], g.stop[1], .6)) ring.position.set(end[0], 0, end[1]); // stop beside the divider, not on it
  }
  /** Seconds to go: the road that is left, and what is really on it just now. */
  const eta = left => { const R = S.route, r = P.road, a = r && traffic.sig.ahead(r.edge, r.s, P.h), red = a && a.d > 0 && a.d < 90 && traffic.sig.light(a.node, a.arm.group) === 0 ? Math.max(0, traffic.sig.left(a.node, a.arm.group) - a.d / 8) : 0; return arrival(left, { events: R?.ev, jams: R?.jams, rain: weather.rain, red }); }, about = s => s < 25 ? 'almost there' : s < 57 ? `about ${Math.round(s / 10) * 10} s` : `about ${Math.max(1, Math.round(s / 30) / 2)} min`.replace('.5', '½').replace(' 0½', ' ½');
  // a stray ball under the wheel, or a shout to look out
  living.struck = (b, k) => { sfx.thud(.18); jolt(.06); rider.side += k * Math.min(1.1, Math.abs(P.v) * .13); if (Math.abs(P.v) > 5) spill(1.5, 'Hit a cricket ball'); say('The ball got you. Hold it steady'); }; living.warn = (v, m) => { if (S.on) say(m, false, 2600); };
  // the customer hears about each thing that really holds you up. The server decides how much time that is worth
  const tell = (v, wait = 0) => { const o = S.active; if (!o || told.has(v)) return; told.add(v); api(`orders/${o.id}/held`, { why: v.kind, x: +v.x.toFixed(1), z: +v.z.toFixed(1) }).then(q => { if (S.active?.id === q.id && q.promiseAt > S.active.promiseAt) { S.active.promiseAt = q.promiseAt; S.active.held = q.held; setTimeout(() => say(`The customer knows. ${q.held.s} seconds added`), wait); } }, () => {}); };
  let stuck = 0, crawl = 0; const snag = dt => { if (!S.on || S.paused || !S.active || hand.act) { stuck = crawl = 0; return; } const slow = Math.abs(P.v) < 2.6, v = slow && living.list.find(v => v.toll && !told.has(v) && Math.hypot(v.x - P.x, v.z - P.z) < v.len + 16); stuck = v ? stuck + dt : Math.max(0, stuck - dt * .3); if (stuck > 6) { stuck = 0; tell(v); }
    crawl = slow && !v && S.route?.jams?.some(j => { const m = nav.at(j.e, (j.s0 + j.s1) / 2); return Math.hypot(m.x - P.x, m.z - P.z) < (j.s1 - j.s0) / 2 + 14; }) ? crawl + dt : Math.max(0, crawl - dt * .3); if (crawl > 12) { crawl = -30; tell({ kind: 'traffic', x: P.x, z: P.z }); } };
  // ---- what is ahead: the route stays as it is, and the rider decides ----
  const where = v => v.e.name?.replace(/ \(.*\)$/, '') || 'The next street', wayRound = v => { const g = target(); if (!g) return null; const r = nav.route([P.x, P.z], g.stop, { h: P.h, back: P.v > 2 ? 90 : 25, dodge: new Set([...dodge, v.block]) }); return r && !crosses(r.pts, v.x, v.z) ? r : null; };
  const setFork = q => { fork = q; const el = $('fork'); el.hidden = !q; if (!q) return; const m = q.way && Math.round((q.way.dist - (S.route.len - (S.from || 0))) / 10) * 10; $('forkhead').textContent = `${where(q.v)} is closed`; const tight = q.v.kind === 'works', gap = tight ? 'A scooter fits past at one kerb' : 'A stage fills the road'; if (!q.way && !tight) living.letPast(q.v); $('forkwhy').textContent = `${q.v.name}. ${gap}. ` + (!q.way ? tight ? 'There is no other way' : 'There is no other way, so the police will let you through' : m > 20 ? `Going round: ${km(m)} more` : 'Going round is about as long'); $('forkgo').hidden = !q.way; $('forkstay').firstChild.data = q.way ? 'Keep my route ' : 'Ride on '; };
  /** Take the way round something, if there is one. Only ever called because the rider asked for it. */
  const goRound = v => { const r = wayRound(v), was = S.route ? S.route.len - (S.from || 0) : 0; setFork(null); asked.set(v, true); if (!r) return say('There is no other way round'); dodge.add(v.block); plan(); const more = S.route.len - was, by = S.route.turns.find(t => t.street && t.street !== v.e.name)?.street; say(by ? `Going round by ${by}` : 'Going round'); if (v.full && more > 30) tell(v, 4000); };
  const goThrough = v => { dodge.delete(v.block); plan(); say(`Back to the usual route, past the ${v.name.toLowerCase()}`); };
  $('forkgo').onclick = () => { if (fork) goRound(fork.v); document.activeElement?.blur(); }; $('forkstay').onclick = () => { if (fork) { asked.set(fork.v, true); setFork(null); } document.activeElement?.blur(); };
  living.changed = (v, begun) => { if (begun) return; const mine = dodge.delete(v.block) || asked.has(v); if (fork?.v === v) setFork(null); if (mine && v.full && S.on && S.route && Math.hypot(v.x - P.x, v.z - P.z) < 300) say(`${v.e.name ? where(v) : 'That street'} is open again`); };
  /** A few times a second: what is on the way now, and does the rider need to hear about it? */
  function watch(now) {
    const R = S.route; if (now - jamAt > 900) { jamAt = now; jams = queues(traffic.cars); R.jams = null; } if (R.ev && R.jams && now - R.seen < 250) return; R.seen = now; R.ev = eventsAhead(R, living.list.filter(v => v.toll), S.from); R.jams ??= queuesAhead(R, jams, nav, R.ev);
    const q = R.ev.find(q => q.v.full); if (fork && fork.v !== q?.v) setFork(null);
    if (q) { if (q.d < 3) { if (fork) setFork(null); asked.set(q.v, true); } else if (!fork && !hand.act && !asked.has(q.v)) { setFork({ v: q.v, way: wayRound(q.v) }); beep([[740, .09], [587, .14]]); } }
    const p = R.ev.find(q => !q.v.full); if (p && p.d < 120 && !met.has(p.v) && !fork) { met.add(p.v); say(`${p.v.name} ahead on ${where(p.v).replace(/^The/, 'the')}. Ride through gently`, false, 4200); }
  }
  /** Lay the whole line on the road once. It then stays put; only where it starts to show moves with you. */
  function draw() {
    const { lane, at } = S.route, n = lane.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
    for (let k = 0; k < n; k++) { const a = lane[Math.max(0, k - 1)], b = lane[Math.min(n - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; [-.62, .62].forEach((w, s) => { const x = lane[k][0] + dz * w, z = lane[k][1] - dx * w; pos.set([x, .125, z], k * 6 + s * 3); uv.set([s, at[k]], k * 4 + s * 2); }); if (k) { const j = k * 2; idx.push(j - 2, j - 1, j, j - 1, j + 1, j); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); ribbon.geometry.dispose(); ribbon.geometry = g;
  }
  function guide() {
    ribbon.visible = !!S.route && !hand.act; const g = target(); $('nav').hidden = !g; lights(); if (!g) { S.route = null; if (fork) setFork(null); return; } if (!S.route) plan(); const R = S.route; if (!R) return; const now = performance.now(), { i, off } = locate(R, P.x, P.z, R.i); R.i = i; watch(now);
    // took another road, or going the wrong way along this one: work out the way again from here, without sending them straight back
    R.far = Math.max(R.far, R.at[i]); const street = P.road?.edge, away = off > 15 || off > 6 && street && P.road.d < street.w / 2 && Math.abs(P.v) > 1 && !onRoute(R, street), wrong = R.far - R.at[i] > 18; R.stray = away ? R.stray || now : wrong ? R.stray || now - 400 : 0; if (R.stray && now - R.stray > 550 && now - R.at0 > 900) { const q = R.ev?.find(q => q.v.full && q.d < 160); if (q && asked.has(q.v)) dodge.add(q.v.block); return plan(); } // turning off before a closed road is a choice too
    const u = ribbon.material.uniforms, a = R.lane[i], b = R.lane[Math.min(R.lane.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; S.from = R.at[i] + clamp(((P.x - a[0]) * (b[0] - a[0]) + (P.z - a[1]) * (b[1] - a[1])) / l, -STEP, STEP); if (R.at0 > now - 200) u.from.value = S.from;
    const left = Math.max(0, R.len - S.from), bear = (a, b) => Math.atan2(b[0] - a[0], -(b[1] - a[1])), visit = !S.active; if (visit && left < 14) { say(`You have reached ${g.name}`); S.visit = null; S.route = null; return; }
    const turn = R.turns.find(t => t.d > S.from + 2), ahead = R.lane[Math.min(R.lane.length - 1, i + 6)], face = wrap(bear([P.x, P.z], ahead) - P.h), back = Math.abs(face) > 2 && left > 14, name = visit ? g.name : S.active.state === 'accepted' ? g.name : S.active.customer;
    let main = `Straight on to ${name}`, dist = left, ang = clamp(face, -.5, .5);
    if (left < 16) main = Math.abs(P.v) > 2 ? 'Slow down, stop in the ring' : S.active.state === 'accepted' ? 'Your order is coming out' : 'Handing it over'; else if (back) { main = P.road && world.divider.at(P.road.edge.id, P.road.s - 6, P.road.s + 6) ? 'Turn around at the next gap' : 'Turn around'; ang = Math.PI; } else if (turn && turn.d - S.from < 260) { dist = turn.d - S.from; ang = turn.ang; const k = Math.abs(turn.ang); main = `${k < 1.05 ? 'Bear ' : k > 2.1 ? 'Sharp ' : ''}${turn.ang > 0 ? 'right' : 'left'}${turn.street ? (k < 1.05 ? ' onto ' : ' on ') + turn.street : ''}`; main = main[0].toUpperCase() + main.slice(1); }
    $('navto').textContent = main; $('navsub').textContent = `${visit ? 'On the way to' : S.active.state === 'accepted' ? 'Pick up from' : 'Deliver to'} ${name}, ${km(left)}${left > 40 ? ', ' + about(eta(left)) : ''}`; if ($('eta')) $('eta').textContent = left > 40 ? about(eta(left)) : ''; $('navd').textContent = left < 16 ? '' : km(dist); $('arrow').style.rotate = ang + 'rad';
    if (!visit && Math.hypot(g.stop[0] - P.x, g.stop[1] - P.z) < 7 && Math.abs(P.v) < 1.3 && !keys.up && !S.busy && !S.paused && !hand.act) {
      if (S.active.state === 'accepted') { const w = S.active.readyAt - serverNow(); if (w > 0) say(`Still packing, ${Math.ceil(w / 1000)} s`, false, 900); else hand.begin('pickup', () => step('pickup')); }
      else hand.begin('deliver', () => step('deliver', { condition: S.condition })); // only counts once the customer has it
    }
  }
  function hud() {
    ticking(); if (!S.on) return;
    $('kmh').textContent = Math.round(Math.abs(P.v) * 3.6); $('street').textContent = P.road?.edge.name || 'Side street';
    if (S.active) { const l = Math.round((S.active.promiseAt - serverNow()) / 1000), d = $('due'); if (d) { d.textContent = l >= 0 ? `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')}` : `${-l} s late`; d.className = l < 0 ? 'neg' : ''; } if ($('condn')) { $('condn').textContent = Math.round(S.condition) + '%'; $('condb').style.width = S.condition + '%'; $('condb').style.background = S.condition < 55 ? 'var(--red)' : S.condition < 85 ? '#e2a012' : ''; } }
    else for (const i of document.querySelectorAll('[data-exp]')) i.style.width = clamp((i.dataset.exp - serverNow()) / 1200, 0, 100) + '%';
    if (S.slip && performance.now() > S.slip.until) { S.slip = null; tickets(); }
    const c = $('mini'), f = fit(c), x = c.getContext('2d'), v = { ...f, x: P.x, z: P.z, s: f.w / 330, rot: -P.h, oy: f.h * .62 }; map.draw(x, v);
    if (S.route) map.line(x, v, S.route.mid.slice(S.route.i), BLUE, 5); map.slow(x, v, nav, living.list, jams); map.screen(x, v); for (const q of traffic.sig.at.values()) { const [a, b] = map.toScreen(v, [q.x, q.z]); if (a < 0 || b < 0 || a > f.w || b > f.h) continue; x.beginPath(); x.arc(a, b, 3.6, 0, 7); x.fillStyle = '#11183a'; x.fill(); x.lineWidth = 1.5; x.strokeStyle = '#fff'; x.stroke(); }
    for (const q of living.list) if (q.toll) map.trouble(x, v, [q.x, q.z], q.full ? 'shut' : q.kind);
    if (S.active) { const g = goal(), [px, py] = map.toScreen(v, g.stop), on = px > 14 && px < f.w - 14 && py > 30 && py < f.h - 4; if (on) map.pin(x, v, g.stop, S.active.state === 'accepted' ? 'shop' : 'home', '#c8321f', 10); else { map.screen(x, v); x.beginPath(); x.arc(clamp(px, 13, f.w - 13), clamp(py, 13, f.h - 13), 7, 0, 7); x.fillStyle = '#c8321f'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); } } else for (const o of S.offers) map.pin(x, v, o.store.stop, 'shop', BLUE, 9);
    map.rider(x, v, [P.x, P.z], P.h, 11);
    // the time in the city
    map.screen(x, v); { const s = day.text; x.font = '700 12px Anek'; x.textAlign = 'left'; x.textBaseline = 'middle'; const w = x.measureText(s).width + 12; x.beginPath(); x.roundRect(6, 6, w, 20, 6); x.fillStyle = '#fff'; x.fill(); x.fillStyle = '#11183a'; x.fillText(s, 12, 17); x.textBaseline = 'alphabetic'; }
    // two arrows in the corner: tap to open the big map
    map.screen(x, v); { const s = 24, a = f.w - s - 6, b = 6; x.beginPath(); x.roundRect(a, b, s, s, 7); x.fillStyle = '#11183a'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (const [p, q, d] of [[a + s - 6.5, b + 6.5, -1], [a + 6.5, b + s - 6.5, 1]]) { x.moveTo(p + d * 6, q); x.lineTo(p, q); x.lineTo(p, q - d * 6); x.moveTo(p, q); x.lineTo(p + d * 4.5, q - d * 4.5); } x.stroke(); }
  }

  // ---- camera ----
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3(); let ch = 0, ride0 = 0, tip = 0;
  function camera(dt, t) {
    ride0 = camInit ? ride0 + (P.y - ride0) * Math.min(1, dt * (S.cam === 2 ? 22 : 7)) : P.y; const V = [[5.1, 2.55, 1.15], [8.6, 4.6, 1], [-.45, 1.95, 1.55]][S.on && !S.look ? S.cam : 0]; ch = camInit ? ch + wrap(P.h - ch) * Math.min(1, dt * (S.cam === 2 ? 12 : 4.2)) : P.h; const h = S.on && !S.look ? ch : P.h + (S.look ? .7 + (t - S.lookAt) * .35 : .55 + Math.sin(t * .16) * .3);
    const D = V[0] * (S.on ? 1 + Math.max(0, P.v) * .012 : .92), fx = Math.sin(h), fz = -Math.cos(h); let ex = P.x - fx * D, ez = P.z - fz * D; const free = D > 0 ? world.clear(P.x, P.z, ex, ez) : 1; if (free < 1) { const k = Math.max(.25, free - .08); ex = P.x - fx * D * k; ez = P.z - fz * D * k; }
    const a = new THREE.Vector3(ex, ride0 + V[1] + (1 - free) * 1.6, ez), b = new THREE.Vector3(P.x + fx * 7, ride0 + V[2], P.z + fz * 7); if (!S.on || S.look) b.set(P.x, P.y + 1.15, P.z); if (S.look) { if (innerWidth <= 760) b.y -= 1.25; else { b.x -= fz * .9; b.z += fx * .9; } }
    if (hand.cam > .01 && S.on && !S.look) { hand.view(va, vb); if (world.clear(P.x, P.z, va.x, va.z) > .95) { const k = hand.cam * hand.cam * (3 - 2 * hand.cam); a.lerp(va, k); b.lerp(vb, k); } }
    if (!camInit) { eye.copy(a); look.copy(b); camInit = true; } else { eye.lerp(a, Math.min(1, dt * 11)); look.lerp(b, Math.min(1, dt * 13)); }
    cam.position.copy(eye); if (shake > .003) { cam.position.y += Math.sin(t * 70) * shake * .25; shake *= Math.pow(.02, dt); } cam.lookAt(look); if (!calm && S.on && !S.look) { tip += (rider.lean * (S.cam === 2 ? .5 : .13) - tip) * Math.min(1, dt * 8); cam.rotateZ(-tip); const g = rider.rough * Math.min(1, Math.abs(P.v) / 9) * (S.cam === 2 ? .009 : .0035) + rider.mud * .003; cam.rotateX(Math.sin(t * 47) * g + (S.cam === 2 ? rider.pose().dive * .35 : 0)); cam.rotateY(Math.sin(t * 39 + 1) * g * .6); } const fov = 57 + clamp(P.v, 0, 15) * .75; if (Math.abs(fov - cam.fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
  }
  let ratio = Math.min(devicePixelRatio || 1, HANDHELD ? 1.5 : 1.75);
  // most of the city never moves, so only things that can move, and are showing, have their places worked out
  scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false; const settle = () => { for (const o of scene.children) if (o.visible && o.matrixAutoUpdate) o.updateMatrixWorld(); };
  const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', size); size();

  const warm = living.props.names(); let talkers = [], close = [], crowd = 0, damp = true, prev = performance.now(), slow = 0, frames = 0, acc = 0, fails = 0, trial = null, settled = false;
  function frame(now) {
    const raw = (now - prev) / 1000, dt = Math.min(.05, raw), t = now / 1000; prev = now; frames++; acc += Math.min(raw, .25);
    if (acc > 2) { const fps = frames / acc; S.fps = fps;
      // Drop resolution only while that actually helps. Some displays are simply capped at 30.
      if (document.visibilityState === 'visible' && !settled) { if (trial) { if (fps < trial.fps * 1.12) { ratio = trial.ratio; settled = true; size(); } trial = null; } else if (fps < 42 && ratio > .8) { if (++slow >= 2) { trial = { fps, ratio }; ratio = Math.max(.8, ratio * .75); slow = 0; size(); } } else slow = 0; }
      frames = acc = 0; }
    if (S.on) { ride(dt); heard(); } snag(dt); daylight(S.on && !S.paused ? dt : 0); weather.update(dt, t, cam); dress.update(); living.update(dt, P, { on: S.on && !S.paused, goal: target()?.stop, avoid: [...(S.active ? [S.active.store.stop, S.active.drop.stop] : S.offers.map(o => o.store.stop)), ...(S.visit ? [S.visit.stop] : [])], route: S.route?.mid.slice(S.route.i), night: sky.night, rain: weather.rain }); if (warm.length && frames % 5 === 0) living.props.kind(warm.pop()); traffic.update(dt, P); people.gentle = !S.on || S.paused; people.update(dt, P, weather.rain); bike.root.position.set(P.x, P.y - .03, P.z); bike.root.rotation.y = -P.h; bike.update(dt, P.v, P.steer, rider.pose(), Math.max(rider.brk, rider.skid) * (Math.abs(P.v) > .2 ? 1 : 0));
    hand.update(S.paused ? 0 : dt, t); bike.limbs(); ring.visible = !!S.active && hand.cam < .25; if (ring.visible) ring.children[0].scale.setScalar(1 + Math.sin(t * 3) * .04); { const u = ribbon.material.uniforms; u.t.value = calm ? 0 : t * .55 % 1; if (S.route) { u.from.value += ((S.from ?? 0) - u.from.value) * Math.min(1, dt * 9); u.show.value = Math.min(1, u.show.value + dt * 2.2); } }
    police.update(S.paused && $('omap').hidden ? 0 : dt, P); wild.update(dt, P, { night: sky.night, rain: weather.rain, wet: weather.wet, busy: P.road ? surf.info[P.road.edge.id].busy : .5, dusk: day.dusk }); if (S.on && frames % 3 === 0) { guide(); hud(); } atlas.update(dt, t); camera(dt, t); planes.update(S.paused ? 0 : dt, P, cam, { on: S.on && !S.paused, rain: weather.rain, cloud: weather.cloud, night: day.look.dark, px: ratio }); world.update(t, cam, P.x, P.z);
    const g = 150 / 2048, sx = Math.round(P.x / g) * g, sz = Math.round(P.z / g) * g; sun.target.position.set(sx, 0, sz); sun.position.set(sx, 0, sz).addScaledVector(SUN, 210);
    if (frames % 20 === 0) { talkers = people.list.filter(p => p.state && Math.hypot(p.x - P.x, p.z - P.z) < 26 && ['talk', 'argue', 'shop', 'vendor'].includes(p.pose)); crowd = people.list.filter(p => Math.hypot(p.x - P.x, p.z - P.z) < 30).length; close = world.sites.filter(q => Math.abs(q.x - P.x) < 45 && Math.abs(q.z - P.z) < 45); damp = weather.wet > .04 || surf.pools.some(p => p.base && Math.abs(p.x - P.x) < 55 && Math.abs(p.z - P.z) < 55); }
    sfx.update(dt, { x: P.x, z: P.z, h: P.h, v: P.v, on: S.on && !S.paused, thr: rider.thr, rough: rider.rough, water: rider.water, wet: weather.wet, skid: rider.skid, rain: weather.rain, people: crowd, talkers, sites: close, busy: P.road ? surf.info[P.road.edge.id].busy : .5, night: sky.night, leafy: wild.leafy, sea: wild.sea, cars: traffic.cars, cows: people.beasts.filter(b => b.kind === 'cow') });
    for (const q of close) if (q.kind === 'chai' && Math.random() < dt * 3) dust.steam(q.x + Math.cos(q.face) * -.45, WALK + 1.25, q.z + Math.sin(q.face) * .45); if (weather.rain > .15) for (let i = 0; i < weather.rain * 3; i++) dust.drop(P.x + (Math.random() - .5) * 24 + Math.sin(P.h) * 8, P.z + (Math.random() - .5) * 24 - Math.cos(P.h) * 8); dust.update(dt, innerHeight * ratio, 1 - day.look.dark * .66);
    renderer.toneMappingExposure = day.look.expose + weather.flash * .12;
    settle(); cam.updateMatrixWorld(); const turn = frames % 2 === 0; renderer.shadowMap.needsUpdate = turn; mirror.update(cam, damp, !turn); renderer.render(scene, cam); // reflections and shadows take turns, one per frame
  }

  // ---- the big map ----
  const atlas = new MapView({ map, nav, city, stores: cat.stores, sig: traffic.sig, get: () => ({ P, route: S.route, active: S.active, goal: goal(), offers: S.active ? [] : S.offers, visit: S.visit, events: living.list.filter(v => v.toll), jams, dodge, ahead: S.route?.ev || [], still: calm }), act: { round: v => { show('omap', false); goRound(v); }, through: v => { show('omap', false); goThrough(v); }, guide: m => { S.visit = m ? { stop: m.stop, name: m.title } : null; S.route = null; if (m) { plan(); say(`Showing the way to ${m.title}`); show('omap', false); } }, accept: id => { show('omap', false); accept(id); } } });

  // ---- garage, leaderboard and weather ----
  function fitOut(g) { G = g; T = tune(g.levels); bike.dress(g.levels, PAINTS.find(p => p.id === g.paint).hex); setSky(); $('wallet').textContent = rs(g.wallet); }
  function drawGarage(peek) {
    $('gwallet').textContent = rs(G.wallet);
    $('gups').innerHTML = UPGRADES.map(u => { const l = G.levels[u.id], p = u.prices[l]; return `<div class="up"><div><h3>${u.name}</h3><p class="mute">${u.line}</p><div class="pips">${[0, 1, 2].map(i => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}<span>${l ? u.gains[l - 1] : u.stock}${p ? ' → <b>' + u.gains[l] + '</b>' : ''}</span></div></div>${p ? `<button class="btn ${G.wallet >= p ? 'go' : ''}" data-buy="${u.id}" ${G.wallet >= p ? '' : 'disabled'}>${rs(p)}</button>` : '<b>Maxed</b>'}</div>`; }).join('');
    $('gpaint').innerHTML = PAINTS.map(p => { const own = G.paints.includes(p.id); return `<button data-buy="${p.id}" data-hex="${p.hex}" aria-pressed="${G.paint === p.id}" ${own || G.wallet >= p.price ? '' : 'aria-disabled="true"'}><i style="background:${p.hex}"></i>${p.name}<small>${G.paint === p.id ? 'On now' : own ? 'Yours' : rs(p.price)}</small></button>`; }).join('');
  }
  async function garage() { S.keep = true; shut(); try { fitOut(await api('garage')); } catch (e) { S.keep = false; hold(false); return toast(e.message); } S.keep = false; drawGarage(); S.look = true; S.lookAt = performance.now() / 1000; camInit = false; for (const i of ['hud', 'title', 'oend']) $(i).style.visibility = 'hidden'; show('ogarage', true); }
  new MutationObserver(() => { if ($('ogarage').hidden && S.look) { S.look = false; camInit = false; for (const i of ['hud', 'title', 'oend']) $(i).style.visibility = ''; fitOut(G); } }).observe($('ogarage'), { attributes: true });
  $('ogarage').onclick = async e => { const b = e.target.closest('[data-buy]'); if (!b || b.disabled) return; if (b.getAttribute('aria-disabled')) { bike.dress(G.levels, b.dataset.hex); return toast('Just a preview. Earn a little more to keep it'); } b.disabled = true; try { const was = G.wallet; fitOut(await api('garage', { item: b.dataset.buy })); if (G.wallet < was) beep([[523, .08], [784, .08], [1047, .2]]); } catch (e) { toast(e.message); } drawGarage(); };
  let boards, span = 'today';
  function drawRanks() { const b = boards[span], m = b.me, a = b.ahead; $('rlead').textContent = !m ? `Ride a 5-minute shift to get on the board. ${a.name} is the first to catch, at ${rs(a.total)}.` : a ? `You’re number ${m.rank}. ${rs(a.total - m.total + 1)} more passes ${a.name}.` : 'You’re number 1. Everyone is chasing you.';
    $('rtabs').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.span === span)); $('rlist').innerHTML = b.top.map(r => `<li class="${r.me ? 'me' : ''}"><b>${r.rank}</b><span>${esc(r.name)}${r.me ? ' (you)' : ''}<small class="mute">${r.house ? 'House score to beat' : r.n + (r.n === 1 ? ' delivery' : ' deliveries')}</small></span><strong>${rs(r.total)}</strong></li>`).join(''); }
  async function ranks() { S.keep = true; shut(); try { boards = await api('ranks'); } catch (e) { S.keep = false; hold(false); return toast(e.message); } S.keep = false; drawRanks(); show('oranks', true); }
  $('rtabs').onclick = e => { if (e.target.dataset.span) { span = e.target.dataset.span; drawRanks(); } };
  function skyButtons() { document.querySelectorAll('[data-sky]').forEach(b => { const [k, v] = b.dataset.sky.split(':'); b.setAttribute('aria-pressed', sky[k] === (v === '1')); b.disabled = !!S.active; }); document.querySelectorAll('.skynote').forEach(n => { const x = (sky.night ? RATES.rider.night : 0) + (sky.rain ? RATES.rider.rain : 0); n.textContent = `It’s ${day.text}. ` + (S.active ? 'Finish this delivery to change the weather' : x ? `+${rs(x)} on every delivery${sky.rain ? ', and roads are slippery' : ''}` : 'Riding after dark or in the rain pays extra'); }); }
  document.addEventListener('click', e => { const b = e.target.closest('[data-sky]'); if (b && !b.disabled) { const [k, v] = b.dataset.sky.split(':'); sky[k] = v === '1'; setSky(); skyButtons(); if (S.on) sendPos(true).then(refresh, () => {}); } const o = e.target.closest('[data-open]')?.dataset.open; if (o === 'garage') garage(); if (o === 'ranks') ranks(); if (o === 'dev') { OVERS.forEach(id => $(id).hidden = true); show('odev', true); } });

  // ---- festivals ----
  const feast = choice => { localStorage.fest = choice; const id = celebrate(choice); if (id !== living.fest) for (const v of living.list.filter(v => v.kind === 'festival')) living.close(v); living.fest = id; dress.set(id); document.querySelectorAll('[data-fest]').forEach(e => { e.innerHTML = [['auto', `Surprise me${choice === 'auto' && id ? ': ' + festival(id).name : ''}`], ['none', 'Ordinary day'], ...FESTIVALS.map(f => [f.id, f.name])].map(([k, n]) => `<option value="${k}"${k === choice ? ' selected' : ''}>${n}</option>`).join(''); }); };
  document.querySelectorAll('[data-fest]').forEach(e => { e.onchange = () => feast(e.value); }); feast(['auto', 'none', ...FESTIVALS.map(f => f.id)].includes(localStorage.fest) ? localStorage.fest : 'auto');

  // ---- title ----
  let spot = city.marks.find(m => m.name === (localStorage.spot || 'Bandstand')) || city.marks[0]; const goTo = m => { spot = m; putAt(...(m.stop || m.at)); $('spots').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.textContent === m.name)); };
  $('spots').innerHTML = city.marks.map(m => `<button type="button">${m.name}</button>`).join(''); $('spots').onclick = e => { if (e.target.tagName === 'BUTTON') goTo(city.marks.find(m => m.name === e.target.textContent)); };
  goTo(spot); $('name').value = me.name;
  if (!me.name) $('name').value = 'Rider ' + Math.floor(1000 + Math.random() * 9000);
  { const id = /^[\w-]{8,24}$/.exec(new URLSearchParams(location.search).get('beat') || '')?.[0]; if (id) try { S.dare = await api('challenge/' + id); $('dare').textContent = `${S.dare.name} made ${rs(S.dare.total)} in 5 minutes. Can you beat that?`; $('dare').hidden = false; } catch {} }
  let starting = false;
  async function begin(free) {
    if (starting) return; starting = true; sound();
    try {
      await api('me', { name: $('name').value }); const at = { x: P.x, z: P.z, h: P.h, sky }, d = await api(free ? 'rider/online' : 'shift/start', { online: true, ...at }); localStorage.spot = spot.name; if (d.active?.pos) putAt(d.active.pos.x, d.active.pos.z); S.dash = d; S.slip = null; S.more = false; S.visit = null; S.result = null; S.shift = d.shift ? { ...d.shift, reds: S.reds || 0, spills: 0, falls: 0 } : null; S.holding = false; last = [P.x, P.z, 0];
      dodge.clear(); living.clear(); living.big = 5 + Math.random() * 7; living.small = 2 + Math.random() * 4; living.last = null; S.on = true; $('oend').hidden = $('title').hidden = true; $('hud').hidden = false; camInit = false; document.activeElement?.blur(); if (!S.live) S.live = live({ open: refresh, board: refresh, order: refresh }); purse(); refresh(); say(S.shift ? '5 minutes on the clock. Pick an order slip' : 'You’re online. Pick an order slip to begin', false, 6000); if (living.fest) setTimeout(() => { if (S.on && living.fest) say(festival(living.fest).hello, true, 3400); }, 6200);
    } catch (e) { toast(e.message); } finally { starting = false; }
  }
  $('startform').onsubmit = e => { e.preventDefault(); begin(e.submitter?.value === 'free'); };
  if (['localhost', '127.0.0.1'].includes(location.hostname)) window.ride = { P, S, sky, setSky, garage, ranks, keys, putAt, renderer, plan, rider, surf, traffic, people, weather, day, planes, world, scene, cam, mirror, nav, hand, shops, bike, police, wild, living, dress, feast, atlas, map, sfx, guide, target };   // for testing
  setSky(); skyButtons(); fitOut(kit); renderer.compile(scene, cam); $('load').remove(); $('title').hidden = false;
  renderer.setAnimationLoop(t => { try { frame(t); fails = 0; } catch (e) { console.error(e); if (++fails > 30) { renderer.setAnimationLoop(null); toast('The game stopped. Reload the page to carry on.'); } } });
}
main().catch(e => { console.error(e); const m = document.getElementById('loadmsg'); if (m) m.textContent = 'Could not open the city: ' + e.message + '. Reload to try again.'; });
