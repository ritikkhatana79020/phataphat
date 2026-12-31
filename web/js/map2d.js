// Flat map drawn from the same data as the 3D city. Used for tracking, the minimap and address picking.
export class CityMap {
  constructor(city) {
    const path = (rings, close = true) => { const p = new Path2D(); for (const r of rings) { for (let i = 0; i < r.length; i += 2) p[i ? 'lineTo' : 'moveTo'](r[i] / 10, r[i + 1] / 10); if (close) p.closePath(); } return p; };
    this.city = city; this.land = path(city.land.flat()); this.parks = path(city.parks.flat()); this.ponds = path(city.ponds.flat()); this.rail = path(city.rail, false); let houses; Object.defineProperty(this, 'houses', { get: () => houses ??= path(city.buildings.map(b => b[2])) }); // thousands of outlines, drawn only once somebody opens the big map
    this.link = path(city.link, false); this.roads = new Map();
    for (const e of city.edges) { const w = e[2] / 10, k = e[3] + ':' + w; if (!this.roads.has(k)) this.roads.set(k, { w, rank: e[3], list: [] }); this.roads.get(k).list.push(e[5]); }
    this.roads = [...this.roads.values()].sort((a, b) => b.rank - a.rank).map(r => ({ ...r, p: path(r.list, false) }));
  }
  /** view: {x, z, s (px per metre), rot, w, h, ox, oy, dpr} */
  draw(c, v, { houses = false, labels = false } = {}) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#a9cbdc'; c.fillRect(0, 0, v.w * v.dpr, v.h * v.dpr); this.enter(c, v);
    c.fillStyle = '#f3f4f8'; c.fill(this.land, 'evenodd'); c.fillStyle = '#c9e2b8'; c.fill(this.parks); c.fillStyle = '#a9cbdc'; c.fill(this.ponds);
    if (houses) { c.fillStyle = '#e0e4ee'; c.fill(this.houses); }
    c.lineJoin = c.lineCap = 'round'; c.strokeStyle = '#9aa3bb'; c.lineWidth = 3; c.stroke(this.rail); c.strokeStyle = '#fff'; c.lineWidth = Math.max(12, 2 / v.s); c.stroke(this.link);
    const min = 1.2 / v.s;
    for (const r of this.roads) { c.strokeStyle = '#b9c1d6'; c.lineWidth = Math.max(r.w, min) + 1.6 / v.s; c.stroke(r.p); }
    for (const r of this.roads) { c.strokeStyle = r.rank < 2 ? '#ffe9a8' : '#fff'; c.lineWidth = Math.max(r.w, min); c.stroke(r.p); }
    if (labels) for (const m of this.city.marks) this.text(c, v, m.at, m.name);
  }
  enter(c, v) { c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); c.translate(v.ox ?? v.w / 2, v.oy ?? v.h / 2); c.rotate(v.rot || 0); c.scale(v.s, v.s); c.translate(-v.x, -v.z); }
  toScreen(v, [x, z]) { const a = v.rot || 0, dx = (x - v.x) * v.s, dz = (z - v.z) * v.s; return [(v.ox ?? v.w / 2) + dx * Math.cos(a) - dz * Math.sin(a), (v.oy ?? v.h / 2) + dx * Math.sin(a) + dz * Math.cos(a)]; }
  toWorld(v, px, py) { return [(px - (v.ox ?? v.w / 2)) / v.s + v.x, (py - (v.oy ?? v.h / 2)) / v.s + v.z]; }
  line(c, v, pts, color = '#1c3fae', w = 5) { if (pts.length < 2) return; this.enter(c, v); c.lineJoin = c.lineCap = 'round'; c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.strokeStyle = '#fff'; c.lineWidth = (w + 4) / v.s; c.stroke(); c.strokeStyle = color; c.lineWidth = w / v.s; c.stroke(); }
  /** Streets where something is going on, or where traffic is standing: orange for slow, red for closed. */
  slow(c, v, nav, events, jams = []) {
    this.enter(c, v); c.lineCap = 'round'; c.lineJoin = 'round'; for (const [e, a, b, col] of [...jams.map(j => [j.e, j.s0, j.s1, '#f08a1c']), ...events.filter(q => q.toll).map(q => [q.e, q.s0 - 5, q.s1 + 5, q.full ? '#c8321f' : '#f08a1c'])]) { c.beginPath(); nav.slice(e, Math.max(0, a), Math.min(e.len, b)).forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.strokeStyle = col; c.lineWidth = 6 / v.s; c.stroke(); }
  }
  /** Something in the way: a red no-entry sign for a closed road; otherwise an orange diamond, with a line for a closed road, dots for a crowd, a star for a festival. */
  trouble(c, v, at, kind, r = 9) {
    this.screen(c, v); const [x, y] = this.toScreen(v, at); if (x < -r || y < -r || x > v.w + r || y > v.h + r) return; c.save(); c.translate(x, y); if (kind === 'shut') { c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = '#c8321f'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.fillStyle = '#fff'; c.fillRect(-r * .6, -r * .19, r * 1.2, r * .38); return c.restore(); } c.rotate(.785); c.beginPath(); c.roundRect(-r * .8, -r * .8, r * 1.6, r * 1.6, 3); c.fillStyle = '#f08a1c'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.rotate(-.785); c.fillStyle = '#11183a'; c.beginPath();
    if (kind === 'works') c.rect(-r * .55, -r * .16, r * 1.1, r * .32); else if (kind === 'festival') for (let i = 0; i < 10; i++) { const a = i * .628 - 1.571, q = i % 2 ? r * .25 : r * .6; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } else if (kind === 'market') { c.rect(-r * .55, -r * .4, r * 1.1, r * .3); c.rect(-r * .45, 0, r * .9, r * .42); } else if (kind === 'cricket') { c.arc(r * .3, r * .26, r * .22, 0, 7); c.moveTo(-r * .5, -r * .3); c.lineTo(-r * .24, -r * .5); c.lineTo(r * .12, r * .1); c.lineTo(-r * .14, r * .3); c.closePath(); } else if (kind === 'quarrel') { c.rect(-r * .13, -r * .6, r * .26, r * .7); c.rect(-r * .13, r * .28, r * .26, r * .26); } else for (const [a, b] of [[-.36, .15], [.36, .15], [0, -.32]]) { c.moveTo(a * r + r * .2, b * r); c.arc(a * r, b * r, r * .2, 0, 7); } c.fill(); c.restore();
  }
  screen(c, v) { c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); }
  text(c, v, at, s, size = 13) { this.screen(c, v); const [x, y] = this.toScreen(v, at); c.font = `650 ${size}px Anek`; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(243,244,248,.92)'; c.strokeText(s, x, y); c.fillStyle = '#3b4468'; c.fillText(s, x, y); }
  /** Square plate for a shop, round pin for a home. */
  pin(c, v, at, kind, color = '#1c3fae', r = 11) {
    this.screen(c, v); const [x, y] = this.toScreen(v, at); c.beginPath(); c.fillStyle = 'rgba(17,24,58,.25)'; c.ellipse(x, y + 1, r * .6, r * .28, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - r * .5, y - r * .95); c.lineTo(x + r * .5, y - r * .95); c.closePath(); c.fillStyle = color; c.fill(); c.beginPath(); kind === 'shop' ? c.roundRect(x - r, y - r * 2.7, r * 2, r * 2, 4) : c.arc(x, y - r * 1.75, r, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    const t = y - r * 1.7; c.fillStyle = '#fff'; c.beginPath(); if (kind === 'shop') { c.rect(x - r * .5, t - r * .05, r, r * .55); c.rect(x - r * .62, t - r * .5, r * 1.24, r * .32); } else { c.moveTo(x - r * .6, t); c.lineTo(x, t - r * .6); c.lineTo(x + r * .6, t); c.rect(x - r * .4, t, r * .8, r * .45); } c.fill();
  }
  rider(c, v, at, h, r = 13) { this.screen(c, v); const [x, y] = this.toScreen(v, at); c.save(); c.translate(x, y); c.rotate(h + (v.rot || 0)); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = '#11183a'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke(); c.beginPath(); c.moveTo(0, -r * .68); c.lineTo(r * .5, r * .48); c.lineTo(0, r * .2); c.lineTo(-r * .5, r * .48); c.closePath(); c.fillStyle = '#d7f23a'; c.fill(); c.restore(); }
}
export function fit(canvas) { const b = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(1, b.width), h = Math.max(1, b.height); if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); } return { w, h, dpr }; }
