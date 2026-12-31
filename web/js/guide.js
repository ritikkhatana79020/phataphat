// Turns a route on the street graph into something you can ride: a smooth line in your own lane, and the turns along it.
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), hyp = Math.hypot;
export const STEP = 1.5, LANE = 1.55;

/** The same line with a point every STEP metres. */
function even(pts) {
  const q = [pts[0].slice()]; let left = STEP;
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hyp(bx - ax, bz - az); while (left <= l) { q.push([ax + (bx - ax) * left / l, az + (bz - az) * left / l]); left += STEP; } left -= l; }
  const end = pts.at(-1); if (q.length > 1 && hyp(end[0] - q.at(-1)[0], end[1] - q.at(-1)[1]) < STEP * .5) q.pop(); q.push(end.slice()); return q;
}
const relax = (q, n) => { for (; n > 0; n--) { const o = q.map(p => p.slice()); for (let i = 1; i < q.length - 1; i++) for (const k of [0, 1]) q[i][k] = (o[i - 1][k] + o[i][k] * 2 + o[i + 1][k]) / 4; } return q; };

/** lane: the line to paint. at: metres along it at each point. turns: the junctions where you leave the road you are on. */
export function smoothRoute(route, surf, nav) {
  // corners are rounded first, then the line moves over to the left lane, then anything that strays towards a kerb is eased back
  const mid = relax(even(route.pts), 14), n = mid.length, pt = i => mid[Math.max(0, Math.min(n - 1, i))], dir = (i, j) => Math.atan2(pt(j)[0] - pt(i)[0], -(pt(j)[1] - pt(i)[1]));
  // corners tighter than a scooter can turn are opened out
  for (let k = 0; k < 40; k++) { const hot = new Set(); for (let i = 2; i < n - 2; i++) if (Math.abs(wrap(dir(i, i + 2) - dir(i - 2, i))) > .95) for (let j = i - 5; j <= i + 5; j++) if (j > 0 && j < n - 1) hot.add(j); if (!hot.size) break; const o = mid.map(p => p.slice()); for (const i of hot) for (const q of [0, 1]) mid[i][q] = (o[i - 1][q] + o[i][q] * 2 + o[i + 1][q]) / 4; }
  // how far left to keep: less on the inside of a hairpin, where a full lane's worth would tie the line in a knot
  const room = mid.map((p, i) => { const e = surf.near(p[0], p[1]).e, bend = -wrap(dir(i, i + 2) - dir(i - 2, i)) / (STEP * 2); return Math.min(LANE, (e ? e.w : 7) * .24, bend > .05 ? .42 / bend : 9); }), least = room.map((_, i) => Math.min(...room.slice(Math.max(0, i - 3), i + 4))), keep = least.map((_, i) => { const l = least.slice(Math.max(0, i - 3), i + 4); return l.reduce((s, v) => s + v, 0) / l.length; });
  const lane = mid.map((p, i) => { const a = pt(i - 1), b = pt(i + 1), l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + (b[1] - a[1]) / l * keep[i], p[1] - (b[0] - a[0]) / l * keep[i]]; });
  relax(lane, 6);
  // never over a divider: the line keeps to its own side, however tight the bend
  const div = nav?.dividers; if (div) for (let k = 0; k < 3; k++) { let moved = 0; lane.forEach((p, i) => { const q = div.hit(p[0], p[1], .85); if (!q) return; const a = pt(i - 1), b = pt(i + 1), l = hyp(b[0] - a[0], b[1] - a[1]) || 1, lx = (b[1] - a[1]) / l, lz = -(b[0] - a[0]) / l, own = q.nx * lx + q.nz * lz >= 0, m = own ? q.depth : 2.3 - q.depth; p[0] += (own ? q.nx : -q.nx) * m; p[1] += (own ? q.nz : -q.nz) * m; moved++; }); if (!moved) break; relax(lane, 2); }
  for (let k = 0; k < 4; k++) { let moved = 0; for (const p of lane) { const sd = surf.near(p[0], p[1]).sd; if (sd < -1) continue; const gx = surf.near(p[0] + .25, p[1]).sd - surf.near(p[0] - .25, p[1]).sd, gz = surf.near(p[0], p[1] + .25).sd - surf.near(p[0], p[1] - .25).sd, g = hyp(gx, gz); if (g < .05) continue; const m = Math.min(1.2, sd + 1.1); p[0] -= gx / g * m; p[1] -= gz / g * m; moved++; } if (!moved) break; relax(lane, 2); }
  const at = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + hyp(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]));
  return { mid, lane, at, len: at.at(-1), turns: turns(route, mid, at, nav) };
}

/** A bend is only an instruction if there was a choice of roads there. */
function turns(route, mid, at, nav) {
  const out = []; if (!nav || !route.nodes) return out; const J = Math.round(11 / STEP), bear = (i, j) => Math.atan2(mid[j][0] - mid[i][0], -(mid[j][1] - mid[i][1])); let from = 0;
  for (const id of route.nodes) {
    if (nav.adj[id].filter(([, e]) => nav.edges[e].rank < 4).length < 3) continue; const [x, z] = nav.nodes[id]; let k = from, best = 1e9; for (let i = from; i < Math.min(mid.length, from + 700); i++) { const d = hyp(mid[i][0] - x, mid[i][1] - z); if (d < best) { best = d; k = i; } else if (d > best + 60) break; }
    from = k; const a = Math.max(0, k - J), b = Math.min(mid.length - 1, k + J); if (k - a < 3 || b - k < 3) continue; const ang = wrap(bear(Math.max(b - 3, k), b) - bear(a, Math.min(a + 3, k))); if (Math.abs(ang) < .62) continue;
    const s = nav.snap(...mid[Math.min(mid.length - 1, b + 2)], 2), last = out.at(-1), t = { i: k, d: at[k], ang, node: id, street: s?.edge.name || '' };
    if (last && t.d - last.d < 16 && Math.sign(last.ang) === Math.sign(ang)) { if (Math.abs(ang) > Math.abs(last.ang)) Object.assign(last, { ang }); last.street = t.street; } else out.push(t);
  }
  return out;
}

/** Where on the route is this point? Looks a little way back and further ahead of the last known place, so a route that crosses itself is not confused. */
export function locate(R, x, z, from = 0) {
  let best = 1e9, i = from; for (let k = Math.max(0, from - 12); k < Math.min(R.lane.length, from + 60); k++) { const d = hyp(R.lane[k][0] - x, R.lane[k][1] - z); if (d < best) { best = d; i = k; } } return { i, off: best };
}
