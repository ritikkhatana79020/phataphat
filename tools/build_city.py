"""Turns raw OpenStreetMap extracts (data/*.json) into public/city.json.

World units are metres. x = east, z = south, origin at ORIGIN. Numbers in the
output are decimetres (ints) to keep the file small. Map data © OpenStreetMap
contributors, ODbL.   Needs: pip install shapely
"""
import json, math, random, collections
from shapely.geometry import LineString, Polygon, Point, box, MultiPolygon
from shapely.ops import unary_union, polygonize
from shapely.strtree import STRtree
from shapely import affinity
from shapely.geometry.polygon import orient

random.seed(7)
LAT0, LON0 = 19.0560, 72.8295
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110650
P = lambda g: ((g['lon'] - LON0) * KX, (LAT0 - g['lat']) * KY)
W = {'trunk': 15, 'primary': 14, 'secondary': 12, 'tertiary': 9.5, 'residential': 7.5,
     'unclassified': 7.5, 'living_street': 6}
RANK = {'trunk': 0, 'primary': 0, 'secondary': 1, 'tertiary': 2, 'residential': 3, 'unclassified': 3, 'living_street': 4}
AREA = box(*P({'lon': 72.8165, 'lat': 19.0725}), *P({'lon': 72.8425, 'lat': 19.0398}))
WORLD = box(-2600, -3300, 2600, 3300)

els = json.load(open('data/osm-bandra.json'))['elements']
coast = json.load(open('data/osm-coast.json'))['elements']
name_of = lambda t: t.get('name:en') or t.get('name') or ''

# ---- land and sea: coastline ways keep land on their left -------------------
lines = [LineString([P(g) for g in e['geometry']]) for e in coast if e['tags'].get('natural') == 'coastline']
pieces = list(polygonize(unary_union([l.intersection(WORLD) for l in lines] + [WORLD.exterior])))
votes = [0] * len(pieces)
for l in lines:
    c = list(l.coords)
    for (ax, ay), (bx, by) in zip(c, c[1:]):
        n = math.hypot(bx - ax, by - ay)
        if n < 1: continue
        # y points south here, so "left" is (dy, -dx)
        nx, ny = (by - ay) / n, -(bx - ax) / n
        mx, my = (ax + bx) / 2, (ay + by) / 2
        for s in (1, -1):
            q = Point(mx + nx * 2 * s, my + ny * 2 * s)
            for i, p in enumerate(pieces):
                if p.contains(q): votes[i] += s * n
land = unary_union([p for p, v in zip(pieces, votes) if v > 0]).buffer(0)

# ---- road graph -------------------------------------------------------------
ways = [e for e in els if 'highway' in e.get('tags', {})]
use = collections.Counter(n for w in ways for n in w['nodes'])
pos, edges = {}, []
for w in ways:
    t = w['tags']; cls = t['highway'].replace('_link', '')
    width = W[cls] * (0.7 if t['highway'].endswith('_link') else 1)
    if t.get('oneway') == 'yes' and cls in ('primary', 'secondary', 'trunk'): width *= 0.75
    if t.get('bridge') == 'yes' and cls in ('primary', 'trunk'): continue
    run = []
    def flush():
        if len(run) > 1: edges.append([run[0][0], run[-1][0], [r[1] for r in run], width, RANK[cls], name_of(t)])
    for i, (n, g) in enumerate(zip(w['nodes'], w['geometry'])):
        p = P(g)
        if not AREA.contains(Point(p)):
            flush(); run = []; continue
        pos[n] = p; run.append((n, p))
        if len(run) > 1 and (use[n] > 1):
            flush(); run = [(n, p)]
    flush()
adj = collections.defaultdict(set)
for a, b, *_ in edges: adj[a].add(b); adj[b].add(a)
seen, best = set(), set()
for s in adj:
    if s in seen: continue
    comp, st = {s}, [s]
    while st:
        for m in adj[st.pop()]:
            if m not in comp: comp.add(m); st.append(m)
    seen |= comp
    if len(comp) > len(best): best = comp
edges = [e for e in edges if e[0] in best and e[0] != e[1]]
for e in edges:
    l = LineString(e[2]).simplify(0.35); e[2] = list(l.coords)
nid = {}
for e in edges:
    for k in (0, 1): nid.setdefault(e[k], len(nid))
npos = {v: pos[k] for k, v in nid.items()}

roads = unary_union([LineString(e[2]).buffer(e[3] / 2, quad_segs=4) for e in edges])
roads = roads.buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3)          # round the kerbs at junctions
walk_outer = unary_union([LineString(e[2]).buffer(e[3] / 2 + (2.6 if e[4] < 3 else 1.7), quad_segs=4) for e in edges])
walks = walk_outer.difference(roads)
land = unary_union([land, walk_outer.buffer(4)])

# ---- green, sand, water, rail -----------------------------------------------
def polys(pred):
    out = []
    for e in els:
        if e['type'] == 'way' and pred(e.get('tags', {})) and len(e['geometry']) > 3:
            p = Polygon([P(g) for g in e['geometry']]).buffer(0)
            if p.area > 40: out.append(p)
    return unary_union(out) if out else MultiPolygon()
parks = polys(lambda t: t.get('leisure') in ('park', 'garden', 'pitch')).intersection(land).difference(walk_outer)
ponds = polys(lambda t: t.get('natural') == 'water').intersection(land).difference(walk_outer)
sea = WORLD.difference(land)
shore = land.intersection(sea.buffer(24)).difference(walk_outer.buffer(1))
rail = [LineString([P(g) for g in e['geometry']]) for e in els if e.get('tags', {}).get('railway') == 'rail']
rail = [l.intersection(AREA) for l in rail]; rail = [l for l in rail if l.geom_type == 'LineString' and l.length > 20]
railzone = unary_union([l.buffer(5) for l in rail])

# ---- buildings --------------------------------------------------------------
block = unary_union([walk_outer.buffer(0.6), ponds, sea.buffer(3), railzone])
from shapely.prepared import prep
main_roads = prep(unary_union([LineString(e[2]).buffer(e[3] / 2 + 9) for e in edges if e[4] <= 2]))
out_b, shapes = [], []
def add(poly, levels=None):
    if poly.geom_type != 'Polygon':
        if poly.is_empty or not hasattr(poly, 'geoms'): return
        poly = max((g for g in poly.geoms if g.geom_type == 'Polygon'), key=lambda g: g.area, default=None)
        if poly is None: return
    poly = Polygon(poly.exterior).simplify(0.7)
    if poly.is_empty or poly.area < 18 or not poly.is_valid: return
    a, r = poly.area, random.random()
    if levels is None:
        levels = 1 + int(r * 2) if a < 60 else 2 + int(r * 3) if a < 140 else \
                 (8 + int(random.random() * 9) if r > .93 else 3 + int(r * 5)) if a < 700 else 3 + int(r * 6)
    shapes.append(poly)
    out_b.append((orient(poly), max(1, min(levels, 26)), int(main_roads.intersects(poly))))
bt = STRtree([block]) if block.geom_type == 'Polygon' else STRtree(list(block.geoms))
def carve(p):
    hits = [bt.geometries[i] for i in bt.query(p)]
    return p.difference(unary_union(hits)) if hits else p
for e in els:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'building' not in t or len(e['geometry']) < 4: continue
    p = Polygon([P(g) for g in e['geometry']]).buffer(0)
    if not AREA.buffer(40).contains(p): continue
    try: lv = int(float(t['building:levels']))
    except (KeyError, ValueError): lv = None
    add(carve(p), lv)
mapped = len(out_b)
# OSM has gaps in the side streets. Fill empty road frontage with plain houses.
grid = collections.defaultdict(list)
def cells(p):
    a, b, c, d = p.bounds
    return [(i, j) for i in range(int(a // 40), int(c // 40) + 1) for j in range(int(b // 40), int(d // 40) + 1)]
for s in shapes:
    for c in cells(s): grid[c].append(s)
no_fill = prep(unary_union([parks, shore, block]))
for e in edges:
    l = LineString(e[2])
    for side in (1, -1):
        d = 9
        while d < l.length - 9:
            fw, dp = random.uniform(9, 17), random.uniform(9, 15)
            a, b = l.interpolate(d - .5), l.interpolate(d + .5)
            ang = math.atan2(b.y - a.y, b.x - a.x)
            off = e[3] / 2 + (2.6 if e[4] < 3 else 1.7) + 1.4 + dp / 2
            c = l.interpolate(d)
            r = affinity.translate(affinity.rotate(box(-fw / 2, -dp / 2, fw / 2, dp / 2), ang, use_radians=True, origin=(0, 0)),
                                   c.x - math.sin(ang) * off * side, c.y + math.cos(ang) * off * side)
            rb = r.buffer(1.2)
            if not no_fill.intersects(r) and not any(s.intersects(rb) for k in cells(rb) for s in grid[k]):
                n = len(shapes); add(r)
                if len(shapes) > n:
                    for k in cells(shapes[-1]): grid[k].append(shapes[-1])
            d += fw + random.uniform(1.5, 5)

# ---- stores and doorsteps ---------------------------------------------------
lines_e = [LineString(e[2]) for e in edges]; etree = STRtree(lines_e)
def spot(p, maxd=45, named=True):
    best = None
    for i in etree.query(p.buffer(maxd)):
        if (named and not edges[i][5]) or lines_e[i].length < 24: continue
        d = lines_e[i].distance(p)
        if best is None or d < best[0]: best = (d, i)
    if not best: return None
    i = best[1]; l = lines_e[i]; s = min(max(l.project(p), 9), l.length - 9)
    a, b, c = l.interpolate(s - .5), l.interpolate(s + .5), l.interpolate(s)
    ang = math.atan2(b.y - a.y, b.x - a.x)
    side = 1 if (-(p.x - c.x) * math.sin(ang) + (p.y - c.y) * math.cos(ang)) >= 0 else -1
    o = edges[i][3] / 2 + 0.9
    return dict(stop=[round(c.x, 1), round(c.y, 1)], door=[round(c.x - math.sin(ang) * o * side, 1), round(c.y + math.cos(ang) * o * side, 1)],
                street=edges[i][5])
MARKS = [('Bandra station', 'वांद्रे स्थानक', 19.0544, 72.8398), ('Linking Road', 'लिंकिंग रोड', 19.0630, 72.8345),
         ('Carter Road', 'कार्टर रोड', 19.0650, 72.8232), ('Bandstand', 'बँडस्टँड', 19.0476, 72.8200),
         ('Mount Mary', 'माउंट मेरी', 19.0465, 72.8223), ('Hill Road', 'हिल रोड', 19.0545, 72.8300),
         ('Pali Hill', 'पाली हिल', 19.0660, 72.8275), ('Khar', 'खार', 19.0695, 72.8370), ('Bandra Fort', 'वांद्रे किल्ला', 19.0422, 72.8192)]
marks = []
for n, h, la, lo in MARKS:
    p = Point(P({'lat': la, 'lon': lo})); marks.append(dict(name=n, hi=h, at=[round(p.x, 1), round(p.y, 1)], **(spot(p, 200, False) or {})))
area_of = lambda x, y: min(marks, key=lambda m: math.hypot(m['at'][0] - x, m['at'][1] - y))['name']
cand = []
for e in els:
    if e['type'] == 'node':
        s = spot(Point(P(e)))
        if s: cand.append(s)
stores = [min(cand, key=lambda s: math.hypot(*s['stop']))]
while len(stores) < 14:   # farthest-point sampling spreads them over the map
    stores.append(max(cand, key=lambda s: min(math.dist(s['stop'], t['stop']) for t in stores)))
drops = []
order = list(range(len(shapes))); random.shuffle(order)
for i in order:
    s = spot(shapes[i].centroid, 30)
    if s and shapes[i].area > 90 and all(math.dist(s['stop'], d['stop']) > 55 for d in drops) and all(math.dist(s['stop'], t['stop']) > 60 for t in stores):
        drops.append(s)
    if len(drops) >= 160: break
for s in stores + drops: s['area'] = area_of(*s['stop'])

# ---- output -----------------------------------------------------------------
q = lambda c: [int(round(v * 10)) for p in c for v in p]
def tiled(geom, size=200):
    tiles = []
    a, b, c, d = geom.bounds
    parts = list(geom.geoms) if hasattr(geom, 'geoms') else [geom]
    tr = STRtree(parts)
    for i in range(int(a // size), int(c // size) + 1):
        for j in range(int(b // size), int(d // size) + 1):
            t = box(i * size, j * size, (i + 1) * size, (j + 1) * size)
            hit = [parts[k].intersection(t) for k in tr.query(t)]
            rings = []
            for h in hit:
                for g in (h.geoms if hasattr(h, 'geoms') else [h]):
                    if g.geom_type == 'Polygon' and g.area > .3:
                        g = g.simplify(.12); rings.append([q(list(r.coords)[:-1]) for r in [orient(g).exterior, *orient(g).interiors]])
            if rings: tiles.append(rings)
    return tiles
flat = lambda g: [[q(list(r.coords)[:-1]) for r in [p.exterior, *p.interiors]] for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 20]
names = sorted({e[5] for e in edges})
decks = [LineString([P(g) for g in e['geometry']]) for e in coast if e['tags'].get('highway') in ('motorway', 'motorway_link') and e['tags'].get('name', '').endswith('Sea Link')]
city = dict(
    bounds=[round(v) for v in AREA.bounds], names=names,
    nodes=q([npos[i] for i in range(len(npos))]),
    edges=[[nid[a], nid[b], int(w * 10), r, names.index(n), q(c)] for a, b, c, w, r, n in edges],
    land=flat(land.simplify(1)), parks=flat(parks.simplify(.5)), ponds=flat(ponds), shore=flat(shore.simplify(1)),
    roads=tiled(roads), walks=tiled(walks), rail=[q(l.simplify(.5).coords) for l in rail],
    buildings=[[l, s, q(list(p.exterior.coords)[:-1])] for p, l, s in out_b],
    link=[q(d.simplify(.5).coords) for d in decks], marks=marks, stores=stores, drops=drops)
json.dump(city, open('public/city.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('nodes', len(npos), 'edges', len(edges), 'km', round(sum(l.length for l in lines_e) / 1000, 1), 'buildings', mapped, '+', len(out_b) - mapped,
      'drops', len(drops), 'stores', [s['street'] for s in stores], 'bounds', city['bounds'])
print([(m['name'], m.get('street')) for m in marks]); print('land share', round(land.area / WORLD.area, 2), [round(v) for v in votes])
