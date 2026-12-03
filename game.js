/* Zwijnaarde GTA — top-down open-world spel in de browser
 * Kaart: OpenStreetMap (c) OpenStreetMap-bijdragers, ODbL. Zie map-data.js.
 * Coördinaten: meter, x = oost, y = zuid, oorsprong 50.9999 N / 3.71175 E.
 */
(function () {
'use strict';

// ======================= helpers =======================
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const hypot = Math.hypot;
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function mulberry(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(20261203);
const rand = (a, b) => a + (b - a) * Math.random();
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
function closestOnSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = clamp(t, 0, 1);
  return { x: ax + dx * t, y: ay + dy * t, t };
}
function polyArea(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; }
function centroid(p) { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; }
function pointInPoly(x, y, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function bboxOf(p) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of p) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; }
function segIntersect(a, b, c, d) {
  const r1 = b[0] - a[0], r2 = b[1] - a[1], s1 = d[0] - c[0], s2 = d[1] - c[1];
  const den = r1 * s2 - r2 * s1; if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s2 - (c[1] - a[1]) * s1) / den, u = ((c[0] - a[0]) * r2 - (c[1] - a[1]) * r1) / den;
  if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) return null;
  return { t, u, x: a[0] + r1 * t, y: a[1] + r2 * t };
}

// ======================= kaartdata parsen =======================
const ROAD_STYLE = {
  motorway:      { w: 11,  c: '#56575e', cas: '#2d2e33', casW: 2,   ai: false, ped: false },
  secondary:     { w: 10,  c: '#46474d', cas: '#bdb7aa', casW: 3.5, ai: true, lim: 14, mark: true, ped: true },
  tertiary:      { w: 9,   c: '#46474d', cas: '#bdb7aa', casW: 3.5, ai: true, lim: 13, mark: true, ped: true },
  unclassified:  { w: 6.5, c: '#4b4c52', cas: '#a9a395', casW: 1.5, ai: true, lim: 12, ped: true },
  residential:   { w: 7,   c: '#4b4c52', cas: '#bdb7aa', casW: 3,   ai: true, lim: 10, ped: true },
  living_street: { w: 5,   c: '#6d6660', cas: '#bdb7aa', casW: 2,   ai: true, lim: 6,  ped: true },
  service:       { w: 4,   c: '#55565b', ai: false, ped: true },
  track:         { w: 3,   c: '#9b8a62', ai: false, ped: true },
  pedestrian:    { w: 5,   c: '#a39d94', ai: false, ped: true },
  cycleway:      { w: 2.2, c: '#a85b48', ai: false, ped: true },
  path:          { w: 1.6, c: '#cdbb92', ai: false, ped: true },
  footway:       { w: 1.8, c: '#d6cdbb', ai: false, ped: true },
};
const AREA_STYLE = {
  forest: '#2f5a2d', park: '#4d8a3a', grass: '#5c9744', meadow: '#7aa655', grassland: '#7aa655',
  farmland: '#b7ad70', farmyard: '#a39878', cemetery: '#5f8752', pitch: '#3f8f4a', parking: '#77767a',
  scrub: '#5f7f3e', wetland: '#58876a', sand: '#d8c690', village_green: '#64a050', sports_centre: '#86977a',
  construction: '#a08a6a', swimming_pool: '#4fa3d8', platform: '#8d8a86', pedestrian: '#a39d94',
};
const roads = [], buildings = [], areas = [], waters = [], rails = [], rivers = [];
(function parse() {
  const RE = /^([^|#:]+(?::[^|#:]+)?)(?:\|([^#:]*))?(#)?:(.*)$/;
  for (const line of window.MAP_DATA.split('\n')) {
    const m = RE.exec(line.trim()); if (!m) continue;
    const key = m[1], name = m[2] || '', closed = !!m[3];
    const n = m[4].split(',').map(Number); const pts = [];
    let x = n[0], y = n[1]; pts.push([x, y]);
    for (let i = 2; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; pts.push([x, y]); }
    const [kind, sub] = key.split(':');
    if (key === 'b') buildings.push({ pts, name });
    else if (key === 'w') waters.push({ pts });
    else if (kind === 'ww') rivers.push({ pts });
    else if (kind === 'r' && sub === 'tram') rails.push({ pts });
    else if (kind === 'r' && sub === 'platform') areas.push({ pts, type: 'platform', name });
    else if (kind === 'a') areas.push({ pts, type: sub, name });
    else if (kind === 'h') {
      if (sub === 'pedestrian' && closed) { areas.push({ pts, type: 'pedestrian', name }); continue; }
      const st = ROAD_STYLE[sub]; if (!st) continue;
      if (closed) pts.push([pts[0][0], pts[0][1]]);
      roads.push({ pts, type: sub, name, st });
    }
  }
})();

// Wereldgrenzen (rond de gebouwen + marge)
const WORLD = { x0: -640, y0: -1110, x1: 780, y1: 820 };

// ======================= gebouwen voorbereiden =======================
const ROOF_COLORS = ['#8c4a3c', '#7a3f35', '#9a5a44', '#5d5f66', '#6b6e74', '#a0674f', '#7d5146', '#585a60', '#93503f'];
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = clamp(Math.round(r * f), 0, 255); g = clamp(Math.round(g * f), 0, 255); b = clamp(Math.round(b * f), 0, 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
const WALL_BASE = ['#b9a58f', '#a8745e', '#c8bca8', '#9c6a55', '#b3a89a'];
for (const b of buildings) {
  b.area = Math.abs(polyArea(b.pts));
  b.c = centroid(b.pts);
  b.bb = bboxOf(b.pts);
  const r = rnd();
  b.h = b.area > 900 ? 8 + r * 4 : b.area > 250 ? 6.5 + r * 3 : 4.5 + r * 3;
  if (b.name === 'Sint-Niklaaskerk') b.h = 16;
  if (b.name === 'Sporthal Hekers') b.h = 10;
  if (b.name === 'Kiosk' || b.name === 'Hondeleekapel') b.h = 4;
  b.roof = b.name === 'Sint-Niklaaskerk' ? '#4b4d55' : ROOF_COLORS[(rnd() * ROOF_COLORS.length) | 0];
  const wall = WALL_BASE[(rnd() * WALL_BASE.length) | 0];
  const ccw = polyArea(b.pts) > 0; // y-omlaag: positieve oppervlakte = met de klok mee op scherm
  b.edges = [];
  for (let i = 0; i < b.pts.length; i++) {
    const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length];
    let nx = q[1] - p[1], ny = -(q[0] - p[0]); const L = hypot(nx, ny) || 1; nx /= L; ny /= L;
    if (!ccw) { nx = -nx; ny = -ny; }
    // licht van linksboven (noordwest)
    const lit = 0.72 + 0.28 * clamp(-(nx * -0.6 + ny * -0.8) * -1, -1, 1);
    b.edges.push({ x1: p[0], y1: p[1], x2: q[0], y2: q[1], nx, ny, col: shade(wall, lit) });
  }
  // controle: normaal moet naar buiten wijzen
  const e0 = b.edges[0], mx = (e0.x1 + e0.x2) / 2 + e0.nx * 0.05, my = (e0.y1 + e0.y2) / 2 + e0.ny * 0.05;
  if (pointInPoly(mx, my, b.pts)) for (const e of b.edges) { e.nx = -e.nx; e.ny = -e.ny; }
  b.path = new Path2D(); b.pts.forEach((p, i) => (i ? b.path.lineTo(p[0], p[1]) : b.path.moveTo(p[0], p[1]))); b.path.closePath();
}

// ======================= ruimtelijke grids =======================
const GRID = 16;
const edgeGrid = new Map();
const gk = (i, j) => (i + 10000) * 20000 + (j + 10000);
for (const b of buildings) for (const e of b.edges) {
  const i0 = Math.floor(Math.min(e.x1, e.x2) / GRID), i1 = Math.floor(Math.max(e.x1, e.x2) / GRID);
  const j0 = Math.floor(Math.min(e.y1, e.y2) / GRID), j1 = Math.floor(Math.max(e.y1, e.y2) / GRID);
  e.stamp = 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = gk(i, j); let a = edgeGrid.get(k); if (!a) edgeGrid.set(k, (a = [])); a.push(e); }
}
let stampCounter = 1;
function forEdges(x, y, r, cb) {
  const s = ++stampCounter;
  const i0 = Math.floor((x - r) / GRID), i1 = Math.floor((x + r) / GRID), j0 = Math.floor((y - r) / GRID), j1 = Math.floor((y + r) / GRID);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = edgeGrid.get(gk(i, j)); if (!a) continue;
    for (const e of a) { if (e.stamp === s) continue; e.stamp = s; cb(e); }
  }
}
// cirkel uit gebouwen duwen; geeft laatste normaal terug
function collideCircle(o, r) {
  let hit = null;
  for (let it = 0; it < 2; it++) {
    forEdges(o.x, o.y, r + 0.5, (e) => {
      const c = closestOnSeg(o.x, o.y, e.x1, e.y1, e.x2, e.y2);
      const dx = o.x - c.x, dy = o.y - c.y, d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        let d = Math.sqrt(d2), nx, ny;
        if (d < 1e-4) { nx = e.nx; ny = e.ny; d = 0; } else { nx = dx / d; ny = dy / d; }
        o.x += nx * (r - d); o.y += ny * (r - d); hit = { nx, ny };
      }
    });
  }
  return hit;
}
function insideBuilding(x, y) {
  for (const b of buildings) { const bb = b.bb; if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) continue; if (pointInPoly(x, y, b.pts)) return b; }
  return null;
}

// ======================= bomen in bossen/parken =======================
const trees = []; const treeGrid = new Map(); const TG = 40;
for (const a of areas) {
  const dens = a.type === 'forest' ? 1 / 55 : a.type === 'park' ? 1 / 260 : a.type === 'scrub' ? 1 / 150 : a.type === 'cemetery' ? 1 / 400 : 0;
  if (!dens) continue;
  const bb = bboxOf(a.pts), A = Math.abs(polyArea(a.pts)); const n = Math.min(1500, Math.round(A * dens));
  let tries = 0, made = 0;
  while (made < n && tries < n * 4) {
    tries++;
    const x = lerp(bb[0], bb[2], rnd()), y = lerp(bb[1], bb[3], rnd());
    if (!pointInPoly(x, y, a.pts)) continue;
    let onRoad = false;
    for (const r of roads) { if (r.st.w < 3) continue; for (let i = 0; i < r.pts.length - 1 && !onRoad; i++) { const c = closestOnSeg(x, y, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]); if (hypot(c.x - x, c.y - y) < r.st.w / 2 + 2) onRoad = true; } if (onRoad) break; }
    if (onRoad) continue;
    made++;
    const t = { x, y, r: 2 + rnd() * 2.6, c: shade(a.type === 'forest' ? '#2c6a2a' : '#3f7d33', 0.85 + rnd() * 0.35) };
    trees.push(t); const k = gk(Math.floor(x / TG), Math.floor(y / TG)); let arr = treeGrid.get(k); if (!arr) treeGrid.set(k, (arr = [])); arr.push(t);
  }
}

// ======================= wegennet (graaf) =======================
function buildGraph(lines, snapDist) {
  const L = lines.map((l) => ({ pts: l.pts.map((p) => [p[0], p[1]]), w: l.w, lim: l.lim || 8 }));
  // 1) T-kruispunten: eindpunten op andere wegen vastklikken
  const ins = L.map(() => []);
  for (let i = 0; i < L.length; i++) {
    const P = L[i].pts;
    for (const ei of [0, P.length - 1]) {
      const p = P[ei]; let best = null, bd = snapDist;
      for (let j = 0; j < L.length; j++) {
        if (j === i) continue; const Q = L[j].pts;
        for (let k = 0; k < Q.length - 1; k++) {
          const c = closestOnSeg(p[0], p[1], Q[k][0], Q[k][1], Q[k + 1][0], Q[k + 1][1]);
          const d = hypot(c.x - p[0], c.y - p[1]); if (d < bd) { bd = d; best = { j, k, t: c.t, x: c.x, y: c.y }; }
        }
      }
      if (best) { p[0] = best.x; p[1] = best.y; ins[best.j].push(best); }
    }
  }
  // 2) X-kruisingen zonder gedeeld punt
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const A = L[i].pts, B = L[j].pts;
    for (let a = 0; a < A.length - 1; a++) for (let b = 0; b < B.length - 1; b++) {
      const r = segIntersect(A[a], A[a + 1], B[b], B[b + 1]);
      if (r) { ins[i].push({ k: a, t: r.t, x: r.x, y: r.y }); ins[j].push({ k: b, t: r.u, x: r.x, y: r.y }); }
    }
  }
  for (let j = 0; j < L.length; j++) {
    ins[j].sort((a, b) => b.k - a.k || b.t - a.t);
    for (const s of ins[j]) if (s.t > 0.001 && s.t < 0.999) L[j].pts.splice(s.k + 1, 0, [s.x, s.y]);
  }
  // 3) knooppunten samenvoegen
  const nodes = [], ng = new Map(), M = 2.0;
  function nid(x, y) {
    const i = Math.floor(x / M), j = Math.floor(y / M);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const a = ng.get(gk(i + di, j + dj)); if (!a) continue;
      for (const id of a) if (hypot(nodes[id].x - x, nodes[id].y - y) < M) return id;
    }
    const id = nodes.length; nodes.push({ x, y, n: [] });
    const k = gk(i, j); let a = ng.get(k); if (!a) ng.set(k, (a = [])); a.push(id); return id;
  }
  for (const l of L) {
    let prev = -1;
    for (const p of l.pts) {
      const id = nid(p[0], p[1]);
      if (prev >= 0 && prev !== id && !nodes[prev].n.some((e) => e.to === id)) {
        nodes[prev].n.push({ to: id, w: l.w, lim: l.lim }); nodes[id].n.push({ to: prev, w: l.w, lim: l.lim });
      }
      prev = id;
    }
  }
  // grootste samenhangende component behouden
  const comp = new Array(nodes.length).fill(-1); let bestC = -1, bestN = 0, cc = 0;
  for (let s = 0; s < nodes.length; s++) {
    if (comp[s] >= 0 || !nodes[s].n.length) continue;
    const st = [s]; comp[s] = cc; let cnt = 0;
    while (st.length) { const u = st.pop(); cnt++; for (const e of nodes[u].n) if (comp[e.to] < 0) { comp[e.to] = cc; st.push(e.to); } }
    if (cnt > bestN) { bestN = cnt; bestC = cc; } cc++;
  }
  nodes.forEach((n, i) => (n.ok = comp[i] === bestC));
  const grid = new Map(), NG = 30;
  nodes.forEach((n, i) => { if (!n.ok) return; const k = gk(Math.floor(n.x / NG), Math.floor(n.y / NG)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); });
  function nearest(x, y, maxR = 400) {
    let best = -1, bd = Infinity;
    for (let r = 0; r * NG <= maxR; r++) {
      const i0 = Math.floor(x / NG), j0 = Math.floor(y / NG);
      for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
        const a = grid.get(gk(i, j)); if (!a) continue;
        for (const id of a) { const d = hypot(nodes[id].x - x, nodes[id].y - y); if (d < bd) { bd = d; best = id; } }
      }
      if (best >= 0 && bd < (r + 0.5) * NG) break;
    }
    return best;
  }
  const okIds = nodes.map((n, i) => (n.ok ? i : -1)).filter((i) => i >= 0);
  return { nodes, nearest, okIds };
}
const carGraph = buildGraph(roads.filter((r) => r.st.ai).map((r) => ({ pts: r.pts, w: r.st.w, lim: r.st.lim })), 10);
const pedGraph = buildGraph(roads.filter((r) => r.st.ped).map((r) => ({ pts: r.pts, w: r.st.cas ? r.st.w : 0 })), 6);

function astar(G, s, t) {
  if (s < 0 || t < 0) return null; if (s === t) return [s];
  const N = G.nodes, g = new Map([[s, 0]]), from = new Map(), open = new Set([s]), f = new Map([[s, 0]]);
  const h = (i) => hypot(N[i].x - N[t].x, N[i].y - N[t].y);
  let guard = 0;
  while (open.size && guard++ < 5000) {
    let u = -1, bf = Infinity; for (const i of open) { const v = f.get(i); if (v < bf) { bf = v; u = i; } }
    if (u === t) { const path = [t]; let c = t; while (from.has(c)) { c = from.get(c); path.push(c); } return path.reverse(); }
    open.delete(u);
    for (const e of N[u].n) {
      const ng2 = g.get(u) + hypot(N[e.to].x - N[u].x, N[e.to].y - N[u].y);
      if (ng2 < (g.has(e.to) ? g.get(e.to) : Infinity)) { from.set(e.to, u); g.set(e.to, ng2); f.set(e.to, ng2 + h(e.to)); open.add(e.to); }
    }
  }
  return null;
}

// ======================= plaatsen (echte locaties) =======================
function snapToRoad(x, y, filterName) {
  let best = null, bd = Infinity;
  for (const r of roads) {
    if (!r.st.ai) continue; if (filterName && r.name !== filterName) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const c = closestOnSeg(x, y, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
      const d = hypot(c.x - x, c.y - y);
      if (d < bd) { bd = d; best = { x: c.x, y: c.y, a: Math.atan2(r.pts[i + 1][1] - r.pts[i][1], r.pts[i + 1][0] - r.pts[i][0]), road: r }; }
    }
  }
  return best;
}
// ======================= zaken & plaatsen =======================
// Posities: OpenStreetMap-knoop of -adrespunt (zie README). Pictogrammen zijn generiek, geen echte logo's.
const POI_DEF = [
  // sleutel, naam, x, y, pictogram, kleur, adres, buiten (geen gebouw)
  ['school', 'Sint-Vincentiusschool', 59.5, -442, '🎒', '#2e86de', 'Hutsepotstraat 27'],
  ['qustomdot', 'QustomDot', -144, -936, '✨', '#6c5ce7', 'Technologiepark-Zwijnaarde 66'],
  ['dorpsfriet', 'Dorpsfriet', 213, -312, '🍟', '#e1a100', 'Dorpsstraat 36'],
  ['friethuisje', "'t Friethuisje", -132, 416, '🍟', '#d35400', 'Zandvoordestraat 123'],
  ['devreese', 'Dakwerken Jürgen Devreese', -223, 423, '🔨', '#8e3b2f', 'Zandvoordestraat 170'],
  ['melac', 'Nieuwe Melac', 267, -155, '🎭', '#8e44ad', 'Dorpsstraat'],
  ['kringmelac', 'Kring Melac', 253, -180, '🍺', '#b9770e', 'Dorpsstraat 31-33'],
  ['kerk', 'Sint-Niklaaskerk', 322, -111, '⛪', '#5d6d7e', 'Dorpsstraat 10'],
  ['kapel', 'Hondeleekapel', 221, 214, '⛪', '#5d6d7e', 'Zandvoordestraat / Hondelee'],
  ['vc', 'VC Zwijnaarde', 382, 374, '⚽', '#1e8449', 'Hondelee'],
  ['sporthal', 'Sporthal Hekers', -59, -330, '🏀', '#ca6f1e', 'Ter Linden 29-31'],
  ['bib', 'Bibliotheek Zwijnaarde', 68, -231, '📚', '#2874a6', 'Heerweg-Zuid 22'],
  ['joc', 'JOC Variant', -202, 147, '🎸', '#6c3483', 'Heerweg-Zuid 124'],
  ['chalaise', 'Chalaise', 218, -329, '🎭', '#7d3c98', 'Prelaatsdreef 1'],
  ['carrefour', 'Carrefour Market', -97, 128, '🛒', '#1f618d', 'Heerweg-Zuid 133'],
  ['topizza', 'Top Pizza', 197, -298, '🍕', '#c0392b', 'Dorpsstraat 49'],
  ['tzwijntje', 'Broodjeszaak Tzwijntje', 220, -296, '🥪', '#a04000', 'Dorpsstraat 34'],
  ['keurslager', 'Keurslager Luc & Marleen', 290, 18, '🥩', '#922b21', 'Zandvoordestraat 6'],
  ['goudenhoofd', 'Het Gouden Hoofd', 326, -79, '🍺', '#b7950b', 'Dorpsstraat 6'],
  ['lodos', 'Lodos', 210, -349, '🍽️', '#a93226', 'Heerweg-Noord 2'],
  ['hunghing', 'Hung Hing', 22, -53, '🥢', '#b03a2e', 'Heerweg-Zuid 95'],
  ['zabthai', 'Le Zab Thai', 148, -359, '🌶️', '#cb4335', 'Hutsepotstraat 3'],
  ['table10', 'Table 10', 583, -79, '🍽️', '#34495e', 'Joachim Schayckstraat 6'],
  ['apotheek', 'Apotheek Ellen Cogge', -144, 120, '⚕️', '#1e8449', 'Heerweg-Zuid 135'],
  ['lorein', 'Dokter P. Lorein', -265, -297, '🩺', '#2471a3', ''],
  ['huisarts', 'Huisartsenpraktijk Zwijnaarde', -269, -91, '🩺', '#2471a3', 'Laurierstraat 81'],
  ['tandarts', 'Tandarts Van Steenkiste', 283, -25, '🦷', '#5dade2', ''],
  ['thas', 'Dierenartspraktijk Thas', 156, -292, '🐾', '#117a65', 'Heerweg-Zuid 9'],
  ['vdk', 'VDK', 81, -144, '💶', '#1a5276', 'Heerweg-Zuid 63'],
  ['crelan', 'Crelan', 313, -80, '💶', '#196f3d', 'Dorpsstraat'],
  ['kbc', 'KBC', 154, -332, '💶', '#154360', ''],
  ['q8', 'Q8 Easy', 555, -367, '⛽', '#2e4053', ''],
  ['dehaeck', 'Juwelier Dehaeck', 287, -205, '💍', '#7d6608', 'Dorpsstraat 28'],
  ['vlerick', 'Schoenmaker Vlerick', -450, 248, '👞', '#6e2c00', 'Eedstraat 27'],
  ['torcq', 'Torcq - De Wilde & Partners', 219, -395, '📄', '#2c3e50', 'Heerweg-Noord 10A'],
  ['apotheeke', "B&B d'Apotheeke", 183, -320, '🛏️', '#7b7d7d', 'Heerweg-Zuid 1'],
  ['ceulebroeck', 'Ann Van Ceulebroeck', 288, -51, '🕊️', '#566573', 'Dorpsstraat 3'],
  ['heijse', 'Advocaat Rika Heijse', 311, -27, '⚖️', '#4a235a', ''],
  ['hauman', 'Optiek Hauman', -81, 52, '👓', '#21618c', 'Heerweg-Zuid 113'],
  ['dsm', 'DSM Decoratie', 100, 278, '🎨', '#af601a', 'Zandvoordestraat 75A'],
  ['gentebrasil', 'GenteBrasil', -100, 32, '🛍️', '#239b56', 'Heerweg-Zuid 84'],
  ['sunlife', 'Sun-Life', -516, 167, '☀️', '#d68910', 'Eedstraat 41'],
  ['vgtc', 'Vlaams GebarentaalCentrum', 206, -282, '🤟', '#1f618d', 'Dorpsstraat 43A'],
  ['haarfijn', 'Haarfijn', 167, -373, '✂️', '#a569bd', ''],
  ['bloemen', 'Bloemen Van den Bossche', 182, 199, '💐', '#c2185b', ''],
  ['lichten', 'Praktijk Lichten', -217, 471, '💬', '#5b2c6f', 'Zandvoordestraat 137'],
  ['zilvermolen', 'WZC De Zilvermolen', -287, 123, '🏥', '#2e86c1', ''],
  ['zonnetuin', 'Zonnetuin', -1, -403, '🌻', '#d4ac0d', 'Hutsepotstraat 31'],
  ['dienstencentrum', 'Dienstencentrum Zwijnaarde', -21, -443, '🏛️', '#5d6d7e', 'Hutsepotstraat 29'],
  ['kiosk', 'Kiosk (dorpsplein)', 328, -51, '🎺', '#196f3d', 'Dorpsplein'],
  ['halte', 'Bushalte Zandvoordestraat', -308, 284, '🚏', '#f1c40f', '', true],
  ['tram', 'Tramhalte Bibliotheek', 70, -185, '🚋', '#f1c40f', '', true],
  ['buurtpark', 'Buurtpark Hekers', -361, -272, '🌳', '#1e8449', '', true],
];
const POIS = {}; const groundPois = [];
for (const [key, name, x, y, icon, col, addr, outside] of POI_DEF) {
  let b = null;
  if (!outside) {
    b = insideBuilding(x, y);
    if (!b) { let bd = 18; for (const q of buildings) { const d = hypot(q.c[0] - x, q.c[1] - y); if (d < bd) { bd = d; b = q; } } }
  }
  const p = { key, name, x, y, icon, col, addr, b, at: snapToRoad(x, y) };
  if (b) (b.signs || (b.signs = [])).push(p); else groundPois.push(p);
  POIS[key] = p;
}
const START = snapToRoad(141, 250, 'Zandvoordestraat');

const STATIONS = [
  { name: 'Studio Brussel', url: 'https://icecast.vrtcdn.be/stubru-high.mp3' },
  { name: 'Radio 1', url: 'https://icecast.vrtcdn.be/radio1-high.mp3' },
  { name: 'MNM', url: 'https://icecast.vrtcdn.be/mnm-high.mp3' },
  { name: 'Radio Zwijnaarde (chiptune)', chip: true },
  { name: 'Radio uit' },
];
let station = 0, radioMuted = false, radioPlaying = null;
const radioEl = new Audio(); radioEl.preload = 'none';
radioEl.addEventListener('error', () => { if (radioPlaying) message('Stream van ' + STATIONS[station].name + ' is niet bereikbaar.', 2.5); });
function radioSync() {
  const st = STATIONS[station], inCar = !!player.car && started;
  Snd.setChip && Snd.setChip(!!st.chip && inCar);
  const want = inCar && st.url ? st.url : null;
  if (want === radioPlaying) return;
  radioPlaying = want;
  if (want) { radioEl.src = want; radioEl.volume = 0.5; radioEl.muted = radioMuted; radioEl.play().catch(() => {}); }
  else { radioEl.pause(); radioEl.removeAttribute('src'); radioEl.load(); }
}
const Snd = window.ZSound || { init() {}, update() {}, sfx: new Proxy({}, { get: () => () => {} }), toggleMute() {}, toggleRadio() {} };
// ======================= canvas & invoer =======================
const cv = document.getElementById('game'); const ctx = cv.getContext('2d');
let VW = 0, VH = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 2); VW = window.innerWidth; VH = window.innerHeight; cv.width = VW * DPR; cv.height = VH * DPR; cv.style.width = VW + 'px'; cv.style.height = VH + 'px'; }
window.addEventListener('resize', resize); resize();
const keys = new Set(); const pressed = new Set();
window.addEventListener('keydown', (e) => { if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); });
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
const K = (...c) => c.some((x) => keys.has(x));
const P = (...c) => c.some((x) => pressed.has(x));

// touch-besturing
const touch = { active: false, jx: 0, jy: 0, id: null, ox: 0, oy: 0, btn: new Set() };
const isTouch = 'ontouchstart' in window;
function touchButtons() { const s = Math.min(VW, VH); const r = s * 0.075; return [{ k: 'E', x: VW - r * 1.4, y: VH - r * 3.8, r, label: 'E' }, { k: 'HB', x: VW - r * 3.6, y: VH - r * 1.5, r, label: 'REM' }, { k: 'GAS', x: VW - r * 1.4, y: VH - r * 1.5, r, label: 'GAS' }]; }
function handleTouches(e) {
  e.preventDefault(); touch.btn.clear(); let joy = false;
  for (const t of e.touches) {
    const x = t.clientX, y = t.clientY; let onBtn = false;
    for (const b of touchButtons()) if (hypot(x - b.x, y - b.y) < b.r * 1.15) { touch.btn.add(b.k); onBtn = true; }
    if (onBtn) continue;
    if (x < VW * 0.5) {
      joy = true;
      if (touch.id !== t.identifier) { touch.id = t.identifier; touch.ox = x; touch.oy = y; }
      const R = Math.min(VW, VH) * 0.12; touch.jx = clamp((x - touch.ox) / R, -1, 1); touch.jy = clamp((y - touch.oy) / R, -1, 1);
    }
  }
  if (!joy) { touch.id = null; touch.jx = touch.jy = 0; }
  touch.active = true;
  if (touch.btn.has('E') && !touch.prevE) pressed.add('KeyE'); touch.prevE = touch.btn.has('E');
}
['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((ev) => cv.addEventListener(ev, handleTouches, { passive: false }));

// ======================= spelobjecten =======================
const CAR_COLORS = ['#c0392b', '#2e86c1', '#f1c40f', '#ecf0f1', '#27ae60', '#8e44ad', '#34495e', '#d35400', '#16a085', '#7f8c8d', '#1c1c1c', '#a93226'];
const cars = []; const peds = []; const particles = []; const skids = [];
function makeCar(x, y, a, opt = {}) {
  if (opt.bus) { const c = makeCar(x, y, a, { color: '#f4f6f6' }); c.bus = true; c.len = 9.5; c.wid = 2.5; c.rad = 1.25; c.label = 'CM-bus'; return c; }
  const c = { rad: 0.98, tone: 0.85 + Math.random() * 0.35, gear: 0, rpm: 0.15, x, y, a, vx: 0, vy: 0, steer: 0, hp: 100, color: opt.color || pick(CAR_COLORS), police: !!opt.police, mode: opt.mode || 'parked', driver: opt.driver || null, ai: null, brake: false, siren: 0, burn: 0, len: 4.4, wid: 1.9, id: Math.random() };
  cars.push(c); return c;
}
const player = { hp: 100, hitT: 99, x: 0, y: 0, a: 0, vx: 0, vy: 0, car: null, down: 0, walk: 0, money: 0, wanted: 0, wantedHeat: 0, lastSeen: 0, bustT: 0 };

function spawnPlayer() {
  for (const c of cars.slice()) if (c.mode === 'player') c.mode = 'parked';
  player.car = null; player.down = 0;
  const s = START; const rx = -Math.sin(s.a), ry = Math.cos(s.a);
  // geparkeerde auto rechts op de rijbaan, speler naast het bestuurdersportier
  player.x = s.x + rx * 0.1; player.y = s.y + ry * 0.1; player.a = s.a + Math.PI / 2;
  const c = makeCar(s.x + rx * 2.3, s.y + ry * 2.3, s.a, { color: '#e67e22' });
  c.mode = 'parked';
}

// ---- autofysica ----
let playerSkid = false;
function spawnParkedBus() {
  const s = snapToRoad(POIS.dienstencentrum.x, POIS.dienstencentrum.y);
  const bx = s.x - Math.sin(s.a) * 2.6, by = s.y + Math.cos(s.a) * 2.6;
  for (let i = cars.length - 1; i >= 0; i--) if (hypot(cars[i].x - bx, cars[i].y - by) < 7 && cars[i] !== player.car) cars.splice(i, 1);
  const b = makeCar(bx, by, s.a, { bus: true }); b.mode = 'parked'; return b;
}
function carPhysics(c, thr, steerIn, hb, dt) {
  let fx = Math.cos(c.a), fy = Math.sin(c.a), rx = -fy, ry = fx;
  let s = c.vx * fx + c.vy * fy, l = c.vx * rx + c.vy * ry;
  const broken = c.hp <= 0; if (broken) { thr = 0; hb = true; }
  const MAX = c.bus ? 17 : c.police ? 28 : 25;
  c.brake = false;
  if (thr > 0) s += (s < -0.3 ? 16 : 9 * (1 - 0.6 * s / MAX)) * thr * dt;
  else if (thr < 0) { if (s > 0.3) { s -= 16 * -thr * dt; c.brake = true; } else s = Math.max(-7, s - 5 * -thr * dt); }
  else s -= Math.sign(s) * Math.min(Math.abs(s), (0.9 + Math.abs(s) * 0.12) * dt);
  if (hb) { s -= Math.sign(s) * Math.min(Math.abs(s), 5 * dt); c.brake = true; }
  s = Math.min(s, MAX);
  l *= Math.exp(-(hb ? 1.1 : 8.5) * dt);
  const maxSt = 0.62 / (1 + Math.abs(s) / 13);
  c.steer = lerp(c.steer, steerIn * maxSt, clamp(dt * 10, 0, 1));
  let w = (s / (c.bus ? 5.5 : 2.7)) * Math.tan(c.steer); if (hb) w *= 1.35;
  c.a += w * dt;
  fx = Math.cos(c.a); fy = Math.sin(c.a); rx = -fy; ry = fx;
  c.vx = fx * s + rx * l; c.vy = fy * s + ry * l;
  if (Math.abs(l) > 3.2 && Math.abs(s) > 4) { addSkid(c); if (c === player.car) playerSkid = true; }
  const sub = 2;
  for (let k = 0; k < sub; k++) {
    c.x += c.vx * dt / sub; c.y += c.vy * dt / sub;
    carVsBuildings(c);
  }
  c.x = clamp(c.x, WORLD.x0, WORLD.x1); c.y = clamp(c.y, WORLD.y0, WORLD.y1);
}
function carCircles(c) { const fx = Math.cos(c.a), fy = Math.sin(c.a); if (c.bus) return [3.5, 1.2, -1.2, -3.5].map((k) => [c.x + fx * k, c.y + fy * k]); return [[c.x + fx * 1.25, c.y + fy * 1.25], [c.x - fx * 1.25, c.y - fy * 1.25]]; }
function carVsBuildings(c) {
  for (const [cx, cy] of carCircles(c)) {
    const o = { x: cx, y: cy }; const hit = collideCircle(o, c.rad);
    if (hit) {
      c.x += o.x - cx; c.y += o.y - cy;
      const vn = c.vx * hit.nx + c.vy * hit.ny;
      if (vn < 0) { c.vx -= 1.25 * vn * hit.nx; c.vy -= 1.25 * vn * hit.ny; c.vx *= 0.8; c.vy *= 0.8; impact(c, -vn); }
    }
  }
}
function impact(c, v) {
  if (v > 6) {
    c.hp -= (v - 6) * 3; if (distToCam(c.x, c.y) < 70) Snd.sfx.crash(v);
    if (c === player.car) { shake = Math.min(1, shake + v / 25); }
    for (let i = 0; i < 4; i++) particles.push({ x: c.x, y: c.y, vx: rand(-3, 3), vy: rand(-3, 3), t: 0.4, max: 0.4, kind: 'spark' });
    if (c.hp <= 0 && !c.burn && !c.burnt) { c.hp = 0; c.burn = 30; if (c === player.car) message('Je auto staat in brand! Stap uit (E) en loop weg, hij ontploft binnen 30 s!', 4); }
  }
}
function addSkid(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a), rx = -fy, ry = fx;
  for (const sgn of [-1, 1]) skids.push({ x: c.x - fx * 1.4 + rx * 0.8 * sgn, y: c.y - fy * 1.4 + ry * 0.8 * sgn, t: 25 });
  if (skids.length > 1600) skids.splice(0, skids.length - 1600);
}

// ---- AI-verkeer (volgt het echte stratennet, rechts rijden) ----
function initTraffic(c, fromId, toId) {
  c.mode = 'traffic'; c.driver = true;
  c.ai = { a: fromId, b: toId, s: 0, v: 6, lane: 1.9 };
  const A = carGraph.nodes[fromId], B = carGraph.nodes[toId]; c.a = Math.atan2(B.y - A.y, B.x - A.x);
}
function trafficUpdate(c, dt) {
  const G = carGraph.nodes, ai = c.ai; let A = G[ai.a], B = G[ai.b];
  let len = hypot(B.x - A.x, B.y - A.y) || 0.01;
  const e = A.n.find((x) => x.to === ai.b); const lim = e ? e.lim : 10;
  // obstakels vooruit
  const fx = Math.cos(c.a), fy = Math.sin(c.a); let blocked = Infinity;
  const check = (ox, oy, rad) => { const dx = ox - c.x, dy = oy - c.y; const f = dx * fx + dy * fy; const lat = Math.abs(-dx * fy + dy * fx); if (f > 0 && f < 14 && lat < rad) blocked = Math.min(blocked, f); };
  for (const o of cars) if (o !== c) check(o.x, o.y, o.bus || c.bus ? 2.6 : 2.0);
  if (!player.car) check(player.x, player.y, 1.6);
  for (const p of peds) if (!p.down) check(p.x, p.y, 1.4);
  // bocht vooruit
  const rem = len - ai.s; let turnSlow = lim;
  if (rem < 15 && ai.next !== undefined) { const N = G[ai.next]; const a2 = Math.atan2(N.y - B.y, N.x - B.x); const ang = Math.abs(angDiff(Math.atan2(B.y - A.y, B.x - A.x), a2)); turnSlow = lerp(lim, 4.5, clamp(ang / 1.4, 0, 1)); }
  let target = Math.min(c.bus ? 8 : lim, turnSlow); const gap = c.bus ? 8.5 : 5.5; if (blocked < 14) target = Math.min(target, Math.max(0, (blocked - gap) * 1.2));
  ai.v += clamp(target - ai.v, -9 * dt, 4 * dt); c.brake = target < ai.v - 0.5;
  if (ai.next === undefined) ai.next = chooseNext(ai.a, ai.b);
  ai.s += ai.v * dt;
  while (ai.s >= len) {
    ai.s -= len; ai.a = ai.b; ai.b = ai.next; ai.next = chooseNext(ai.a, ai.b);
    A = G[ai.a]; B = G[ai.b]; len = hypot(B.x - A.x, B.y - A.y) || 0.01;
  }
  const t = ai.s / len, dirA = Math.atan2(B.y - A.y, B.x - A.x);
  const px = lerp(A.x, B.x, t) - Math.sin(dirA) * ai.lane, py = lerp(A.y, B.y, t) + Math.cos(dirA) * ai.lane;
  const ox = c.x, oy = c.y; c.x = lerp(c.x, px, clamp(dt * 8, 0, 1)); c.y = lerp(c.y, py, clamp(dt * 8, 0, 1));
  c.a += angDiff(c.a, dirA) * clamp(dt * 5, 0, 1);
  c.vx = (c.x - ox) / dt; c.vy = (c.y - oy) / dt;
}
function chooseNext(a, b) {
  const opts = carGraph.nodes[b].n.filter((e) => e.to !== a && carGraph.nodes[e.to].ok);
  if (!opts.length) return a; // doodlopend: keren
  return pick(opts).to;
}

// ---- politie ----
function policeUpdate(c, dt) {
  c.siren += dt;
  const tx = player.car ? player.car.x : player.x, ty = player.car ? player.car.y : player.y;
  const d = hypot(tx - c.x, ty - c.y);
  if (!c.copsOut && d < 22 && hypot(c.vx, c.vy) < 5 && peds.filter((p) => p.cop).length < 6) { copsExit(c); return; }
  const ai = c.ai || (c.ai = { path: null, t: 0, stuck: 0, rev: 0, idx: 0 });
  ai.t -= dt;
  if (ai.t <= 0) { ai.t = 1.2; ai.path = astar(carGraph, carGraph.nearest(c.x, c.y), carGraph.nearest(tx, ty)); ai.idx = 0; }
  let gx = tx, gy = ty;
  if (d > 40 && ai.path && ai.path.length > 1) {
    while (ai.idx < ai.path.length - 1) { const n = carGraph.nodes[ai.path[ai.idx]]; if (hypot(n.x - c.x, n.y - c.y) < 9) ai.idx++; else break; }
    const n = carGraph.nodes[ai.path[ai.idx]]; gx = n.x; gy = n.y;
  }
  const want = Math.atan2(gy - c.y, gx - c.x); let da = angDiff(c.a, want);
  const sp = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
  if (ai.rev > 0) { ai.rev -= dt; carPhysics(c, -1, -Math.sign(da), false, dt); return; }
  if (Math.abs(sp) < 1.2 && d > 8) { ai.stuck += dt; if (ai.stuck > 1.5) { ai.stuck = 0; ai.rev = 1.2; } } else ai.stuck = 0;
  let thr = d < 7 ? -0.6 : Math.abs(da) > 1.6 ? 0.4 : 1;
  if (d < 20) thr = Math.min(thr, 0.6);
  carPhysics(c, thr, clamp(da * 2, -1, 1), Math.abs(da) > 1.2 && sp > 10, dt);
}

// ---- voetgangers ----
const PED_SHIRTS = ['#3867d6', '#eb3b5a', '#20bf6b', '#f7b731', '#8854d0', '#4b6584', '#fa8231', '#0fb9b1', '#ffffff', '#2d3436'];
function makePed(fromId, toId) {
  const p = { x: 0, y: 0, a: 0, mode: 'walk', ai: { a: fromId, b: toId, s: 0, side: Math.random() < 0.5 ? -1 : 1, v: rand(1.1, 1.7) }, shirt: pick(PED_SHIRTS), down: 0, vx: 0, vy: 0, walk: Math.random() * 10, flee: 0 };
  const A = pedGraph.nodes[fromId]; p.x = A.x; p.y = A.y; peds.push(p); return p;
}
function pedUpdate(p, dt) {
  if (p.cop) return copUpdate(p, dt);
  if (p.down > 0) {
    p.down -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt);
    collideCircle(p, 0.35);
    if (p.down <= 0) { p.down = 0; if (!p.ai) { p.mode = 'flee'; p.flee = 5; p.fa = Math.random() * TAU; } else { p.flee = 6; p.mode = 'walk'; } }
    return;
  }
  if (p.mode === 'flee') { // weglopen van een punt
    p.flee -= dt; const ang = p.fa; p.x += Math.cos(ang) * 4 * dt; p.y += Math.sin(ang) * 4 * dt; p.a = ang; p.walk += dt * 10; collideCircle(p, 0.35);
    if (p.flee <= 0) p.dead = true; return;
  }
  const G = pedGraph.nodes, ai = p.ai; let A = G[ai.a], B = G[ai.b];
  let len = hypot(B.x - A.x, B.y - A.y) || 0.01;
  const sp = ai.v * (p.flee > 0 ? 2.4 : 1); if (p.flee > 0) p.flee -= dt;
  ai.s += sp * dt;
  while (ai.s >= len) {
    ai.s -= len; const opts = B.n.filter((e) => e.to !== ai.a && G[e.to].ok);
    const nb = opts.length ? pick(opts).to : ai.a; ai.a = ai.b; ai.b = nb; A = G[ai.a]; B = G[ai.b]; len = hypot(B.x - A.x, B.y - A.y) || 0.01;
  }
  const e = A.n.find((x) => x.to === ai.b); const off = e && e.w ? e.w / 2 + 1.3 : 0.2;
  const dir = Math.atan2(B.y - A.y, B.x - A.x), t = ai.s / len;
  const tx = lerp(A.x, B.x, t) - Math.sin(dir) * off * ai.side, ty = lerp(A.y, B.y, t) + Math.cos(dir) * off * ai.side;
  p.x = lerp(p.x, tx, clamp(dt * 3, 0, 1)); p.y = lerp(p.y, ty, clamp(dt * 3, 0, 1)); p.a += angDiff(p.a, dir) * clamp(dt * 6, 0, 1); p.walk += dt * sp * 4;
  // aanstormende auto ontwijken
  for (const c of cars) {
    const v = hypot(c.vx, c.vy); if (v < 7) continue;
    const dx = p.x - c.x, dy = p.y - c.y; const f = (dx * c.vx + dy * c.vy) / v; const lat = (dx * -c.vy + dy * c.vx) / v;
    if (f > 0 && f < 10 && Math.abs(lat) < 2 && !p.dodged) { p.dodged = true; if (Math.random() < 0.55) { const s = lat >= 0 ? 1 : -1; p.x += (-c.vy / v) * 2.6 * s; p.y += (c.vx / v) * 2.6 * s; collideCircle(p, 0.35); } }
  }
  if (p.dodged && Math.random() < dt) p.dodged = false;
}
function knockPed(p, c) {
  Snd.sfx.hit(); p.down = 3.5; p.vx = c.vx * 0.6 + rand(-2, 2); p.vy = c.vy * 0.6 + rand(-2, 2);
  for (let i = 0; i < 6; i++) particles.push({ x: p.x, y: p.y, vx: rand(-3, 3), vy: rand(-3, 3), t: 0.6, max: 0.6, kind: 'star' });
  if (c === player.car) { addWanted(1, 'Voetganger aangereden!'); player.money = Math.max(0, player.money - 50); }
}

// ======================= wanted / berichten =======================
let msgText = '', msgT = 0, bigText = '', bigT = 0, bigCol = '#fff';
function message(t, d = 3) { msgText = t; msgT = d; }
function big(t, col = '#fff', d = 2.5) { bigText = t; bigT = d; bigCol = col; }
let wantedCooldown = 0;
function addWanted(n, why) {
  if (wantedCooldown > 0) return; wantedCooldown = 2;
  player.wanted = clamp(player.wanted + n, 0, 5); player.lastSeen = 0; Snd.sfx.wanted();
  if (why) message(why + '  ' + '★'.repeat(player.wanted), 2.5);
}

// ======================= voetbal (A-terrein VC Zwijnaarde, uit OSM) =======================
const PITCH = [[342, 357], [357, 302], [453, 328], [438, 383]];
const PITCH_C = [397.5, 342.5];
const GOALS = [[PITCH[0], PITCH[1]], [PITCH[2], PITCH[3]]].map(([a, b]) => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, L = hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let nx = -uy, ny = ux;
  if ((PITCH_C[0] - mx) * nx + (PITCH_C[1] - my) * ny > 0) { nx = -nx; ny = -ny; } // naar buiten
  return { x: mx, y: my, ux, uy, nx, ny };
});
const ball = { x: PITCH_C[0], y: PITCH_C[1], vx: 0, vy: 0, r: 0.7, reset: 0, spin: 0 };
let goalsScored = 0;
function ballUpdate(dt) {
  if (ball.reset > 0) { ball.reset -= dt; if (ball.reset <= 0) { ball.x = PITCH_C[0]; ball.y = PITCH_C[1]; ball.vx = ball.vy = 0; } return; }
  // trappen te voet
  if (!player.car && player.down <= 0) {
    const dx = ball.x - player.x, dy = ball.y - player.y, d = hypot(dx, dy);
    if (d < ball.r + 0.45 && d > 1e-3) { const sp = Math.max(9, hypot(player.vx, player.vy) * 2.2); ball.vx = dx / d * sp; ball.vy = dy / d * sp; ball.x = player.x + dx / d * (ball.r + 0.5); ball.y = player.y + dy / d * (ball.r + 0.5); Snd.sfx.kick(); }
  }
  // auto's
  for (const c of cars) for (const [cx, cy] of carCircles(c)) {
    const dx = ball.x - cx, dy = ball.y - cy, d = hypot(dx, dy), R = ball.r + c.rad;
    if (d < R && d > 1e-3) {
      const nx = dx / d, ny = dy / d; ball.x = cx + nx * R; ball.y = cy + ny * R;
      const rv = (c.vx - ball.vx) * nx + (c.vy - ball.vy) * ny;
      if (rv > 0) { ball.vx += nx * (rv * 1.6 + 1.5); ball.vy += ny * (rv * 1.6 + 1.5); if (c === player.car && rv > 2) Snd.sfx.kick(); }
    }
  }
  ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.spin += hypot(ball.vx, ball.vy) * dt;
  const f = Math.exp(-0.9 * dt); ball.vx *= f; ball.vy *= f;
  const hit = collideCircle(ball, ball.r); if (hit) { const vn = ball.vx * hit.nx + ball.vy * hit.ny; if (vn < 0) { ball.vx -= 1.7 * vn * hit.nx; ball.vy -= 1.7 * vn * hit.ny; } }
  for (const g of GOALS) {
    const dx = ball.x - g.x, dy = ball.y - g.y, along = dx * g.ux + dy * g.uy, out = dx * g.nx + dy * g.ny;
    if (Math.abs(along) < 3.66 && out > 0.2 && out < 3) {
      goalsScored++; ball.reset = 2.5; ball.vx = ball.vy = 0;
      big('GOAL!!!', '#7CFC00', 2.5); Snd.sfx.goal(); player.money += 50; return;
    }
  }
  if (hypot(ball.x - PITCH_C[0], ball.y - PITCH_C[1]) > 250) { ball.x = PITCH_C[0]; ball.y = PITCH_C[1]; ball.vx = ball.vy = 0; }
}

// ======================= spuiterij (P+R Hekers) & vernielzucht-frenzy (fictief) =======================
const GARAGE = { x: -118, y: -352, cost: 100, busy: 0, cool: 0 };
const FRENZY = { x: 372, y: 207, active: false, t: 0, need: 20, got: 0, cool: 0, props: [] };
const REPAINT = ['#c0392b', '#2e86c1', '#f1c40f', '#ecf0f1', '#27ae60', '#8e44ad', '#34495e', '#d35400', '#16a085', '#1c1c1c', '#e84393', '#00cec9'];
function garageUpdate(dt) {
  GARAGE.cool -= dt; const c = player.car;
  if (GARAGE.busy > 0) {
    GARAGE.busy -= dt; if (c) { c.vx *= 0.7; c.vy *= 0.7; }
    if (Math.random() < dt * 40) particles.push({ x: GARAGE.x + rand(-3, 3), y: GARAGE.y + rand(-3, 3), vx: rand(-2, 2), vy: rand(-2, 2), t: 0.9, max: 0.9, kind: 'paint', col: pick(REPAINT) });
    if (GARAGE.busy <= 0 && c) {
      let col; do { col = pick(REPAINT); } while (col === c.color);
      c.color = col; c.hp = 100; c.burn = 0; c.police = false;
      const had = player.wanted; player.wanted = 0; player.lastSeen = 0; player.bustT = 0; GARAGE.cool = 6;
      big('NIEUWE KLEUR!', col === '#1c1c1c' ? '#ffffff' : col, 2.5);
      message(had ? 'De politie herkent je auto niet meer: sterren weg!' : 'Auto gespoten en hersteld.', 3); Snd.sfx.cash();
    }
    return;
  }
  if (!c || GARAGE.cool > 0) return;
  if (hypot(c.x - GARAGE.x, c.y - GARAGE.y) < 6 && hypot(c.vx, c.vy) < 4) {
    if (player.money < GARAGE.cost) { message('Spuiten kost € ' + GARAGE.cost + ', je hebt te weinig geld.', 2.5); GARAGE.cool = 4; return; }
    player.money -= GARAGE.cost; GARAGE.busy = 2.4; Snd.sfx.spray(); message('Even geduld… je auto wordt gespoten (€ ' + GARAGE.cost + ')', 2.4);
  }
}
function startFrenzy() {
  FRENZY.active = true; FRENZY.t = 75; FRENZY.got = 0; FRENZY.props = []; let guard = 0;
  while (FRENZY.props.length < 34 && guard++ < 3000) {
    const id = pick(carGraph.okIds), N = carGraph.nodes[id], d = hypot(N.x - player.x, N.y - player.y);
    if (d < 25 || d > 260 || !N.n.length) continue;
    const M = carGraph.nodes[pick(N.n).to], t = Math.random(), x0 = lerp(N.x, M.x, t), y0 = lerp(N.y, M.y, t);
    const dir = Math.atan2(M.y - N.y, M.x - N.x), side = (Math.random() < 0.5 ? -1 : 1) * rand(0, 2.5);
    const x = x0 - Math.sin(dir) * side, y = y0 + Math.cos(dir) * side;
    if (FRENZY.props.some((p) => hypot(p.x - x, p.y - y) < 12) || insideBuilding(x, y)) continue;
    FRENZY.props.push({ x, y, r: 0.6, type: pick(['cone', 'cone', 'bin', 'bin', 'sign']), hit: false, ht: 0, a: Math.random() * TAU, vx: 0, vy: 0 });
  }
  big('VERNIELZUCHT-FRENZY!', '#ff9f1a', 3);
  message('Ram ' + FRENZY.need + ' verkeerspionnen, vuilnisbakken en borden omver binnen 75 s!', 4); Snd.sfx.frenzy();
}
function frenzyUpdate(dt) {
  FRENZY.cool -= dt;
  if (!FRENZY.active) { if (FRENZY.cool <= 0 && hypot(player.x - FRENZY.x, player.y - FRENZY.y) < 4) startFrenzy(); return; }
  FRENZY.t -= dt;
  for (const p of FRENZY.props) {
    if (p.hit) { p.ht += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-2.5 * dt); p.vy *= Math.exp(-2.5 * dt); p.a += dt * 6 * Math.min(1, hypot(p.vx, p.vy) / 4); continue; }
    let hit = false, hv = null; const pc = player.car;
    if (pc && hypot(pc.vx, pc.vy) > 2.5) for (const [cx, cy] of carCircles(pc)) if (hypot(cx - p.x, cy - p.y) < pc.rad + p.r) { hit = true; hv = pc; }
    if (!pc && hypot(player.x - p.x, player.y - p.y) < 0.45 + p.r) { hit = true; hv = player; }
    if (hit) {
      p.hit = true; p.vx = hv.vx * 0.7 + rand(-3, 3); p.vy = hv.vy * 0.7 + rand(-3, 3); FRENZY.got++; Snd.sfx.smash();
      for (let i = 0; i < 6; i++) particles.push({ x: p.x, y: p.y, vx: rand(-5, 5), vy: rand(-5, 5), t: 0.6, max: 0.6, kind: 'paint', col: p.type === 'cone' ? '#ff7f11' : p.type === 'bin' ? '#2e7d32' : '#d32f2f' });
    }
  }
  if (FRENZY.got >= FRENZY.need) {
    const reward = 1000 + Math.round(Math.max(0, FRENZY.t)) * 20; player.money += reward;
    FRENZY.active = false; FRENZY.cool = 30; FRENZY.props = [];
    big('FRENZY VOLTOOID! + € ' + reward, '#7CFC00', 3); Snd.sfx.success(); setTimeout(() => Snd.sfx.cash(), 500);
  } else if (FRENZY.t <= 0) {
    FRENZY.active = false; FRENZY.cool = 30; FRENZY.props = []; big('FRENZY MISLUKT', '#ff5555', 2.5); Snd.sfx.fail();
  }
}
function drawGarageFrenzy(c) {
  // spuiterij: betonnen plaat met gele strepen en een overkapping
  c.save(); c.translate(GARAGE.x, GARAGE.y);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-6.5, -5.2, 14, 11);
  c.fillStyle = '#5b6066'; c.fillRect(-7, -5.5, 14, 11);
  c.strokeStyle = '#ffd400'; c.lineWidth = 0.5; c.setLineDash([1.2, 1.2]); c.strokeRect(-6.5, -5, 13, 10); c.setLineDash([]);
  const on = GARAGE.busy > 0;
  c.fillStyle = on ? 'rgba(255,255,255,0.35)' : 'rgba(0,184,148,0.25)'; c.fillRect(-5.5, -4, 11, 8);
  c.font = '3px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🎨', 0, -0.6);
  c.font = 'bold 1.5px "Arial Black", Arial, sans-serif'; c.lineWidth = 0.35; c.strokeStyle = '#000'; c.strokeText('SPUITERIJ € ' + GARAGE.cost, 0, 2.4); c.fillStyle = '#fff'; c.fillText('SPUITERIJ € ' + GARAGE.cost, 0, 2.4);
  c.restore();
  // frenzy-pickup
  if (!FRENZY.active && FRENZY.cool <= 0) {
    const pr = 2.2 + Math.sin(time * 6) * 0.4;
    c.save(); c.translate(FRENZY.x, FRENZY.y);
    c.fillStyle = 'rgba(255,60,0,0.25)'; c.beginPath(); c.arc(0, 0, pr + 1.5, 0, TAU); c.fill();
    c.fillStyle = '#ff3b00'; c.beginPath(); c.arc(0, 0, pr, 0, TAU); c.fill(); c.strokeStyle = '#ffd400'; c.lineWidth = 0.3; c.stroke();
    c.font = '2.4px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('💥', 0, 0.1);
    c.font = 'bold 1.4px "Arial Black", Arial, sans-serif'; c.lineWidth = 0.35; c.strokeStyle = '#000'; c.strokeText('FRENZY', 0, pr + 1.6); c.fillStyle = '#ffd400'; c.fillText('FRENZY', 0, pr + 1.6);
    c.restore();
  }
  // props
  for (const p of FRENZY.props) {
    if (p.hit && p.ht > 3) continue;
    c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalAlpha = p.hit ? Math.max(0, 1 - p.ht / 3) : 1;
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.arc(0.2, 0.25, 0.65, 0, TAU); c.fill();
    if (p.type === 'cone') { c.fillStyle = '#ff7f11'; c.beginPath(); c.arc(0, 0, 0.6, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.15; c.beginPath(); c.arc(0, 0, 0.35, 0, TAU); c.stroke(); }
    else if (p.type === 'bin') { c.fillStyle = '#2e7d32'; roundRect(c, -0.55, -0.55, 1.1, 1.1, 0.2); c.fill(); c.fillStyle = '#1b5e20'; c.fillRect(-0.55, -0.1, 1.1, 0.2); }
    else { c.fillStyle = '#d32f2f'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; c.lineTo(Math.cos(a) * 0.6, Math.sin(a) * 0.6); } c.closePath(); c.fill(); c.fillStyle = '#fff'; c.fillRect(-0.35, -0.08, 0.7, 0.16); }
    if (!p.hit && FRENZY.active) { c.globalAlpha = 0.5 + 0.5 * Math.sin(time * 8); c.strokeStyle = '#ffd400'; c.lineWidth = 0.12; c.beginPath(); c.arc(0, 0, 1.0, 0, TAU); c.stroke(); }
    c.restore();
  }
}

// ======================= missies =======================
// Stappen: [plaats, tekst]  of  ['@bus', tekst] (stap in de CM-bus)  of  ['@goals', tekst, aantal]
const MISSIONS = [
  { t: 'Eerste schooldag', s: [['school', 'Breng de boekentas naar de Sint-Vincentiusschool (Hutsepotstraat 27)']] },
  { t: 'Vrijdagavond friet', s: [['dorpsfriet', 'Haal 12 pakjes friet bij Dorpsfriet (Dorpsstraat 36)'], ['vc', 'Breng ze nog warm naar de kantine van VC Zwijnaarde']] },
  { t: 'Lek in het kerkdak', s: [['devreese', 'Haal de ladder op bij Dakwerken Jürgen Devreese (Zandvoordestraat 170)'], ['kerk', 'Vlug naar de Sint-Niklaaskerk, het regent binnen!']] },
  { t: 'Vergadering in de Melac', s: [["friethuisje", "Haal frietjes bij 't Friethuisje (Zandvoordestraat 123)"], ['melac', 'De vergadering in de Nieuwe Melac begint zo!']] },
  { t: 'Barbecue in het JOC', s: [['keurslager', 'Haal de worsten bij Keurslager Luc & Marleen'], ['joc', 'Breng ze naar JOC Variant, de barbecue is al aan']] },
  { t: 'Bloemen voor de kapel', s: [['bloemen', 'Haal een boeket bij Bloemen Van den Bossche'], ['kapel', 'Zet het in de Hondeleekapel']] },
  { t: 'Pizza na de match', s: [['topizza', 'Haal 8 pizza\'s bij Top Pizza (Dorpsstraat 49)'], ['sporthal', 'De basketploeg wacht in Sporthal Hekers']] },
  { t: 'Broodjes voor de juffen', s: [['tzwijntje', 'Haal broodjes bij Broodjeszaak Tzwijntje'], ['school', 'Lever ze af in de Sint-Vincentiusschool']] },
  { t: 'Dringende medicatie', s: [['apotheek', 'Haal de medicatie bij Apotheek Ellen Cogge'], ['zilvermolen', 'Breng ze naar WZC De Zilvermolen']] },
  { t: 'Weggelopen hond', s: [['buurtpark', 'Er loopt een hond los in Buurtpark Hekers. Ga hem halen'], ['thas', 'Breng hem naar Dierenartspraktijk Thas']] },
  { t: 'Feest in de Kring', s: [['carrefour', 'Haal chips en drank bij de Carrefour Market'], ['kringmelac', 'Breng alles naar Kring Melac']] },
  { t: 'Concert op de kiosk', s: [['goudenhoofd', 'Laad de bakken drank in bij Het Gouden Hoofd'], ['kiosk', 'De fanfare speelt op de kiosk en heeft dorst']] },
  { t: 'Bril vergeten', s: [['hauman', 'Haal de nieuwe bril op bij Optiek Hauman'], ['bib', 'Breng hem naar de bibliotheek, oma kan niet lezen']] },
  { t: 'Afhaalchinees', s: [['hunghing', 'Haal de bestelling bij Hung Hing'], ['chalaise', 'Breng ze naar Chalaise']] },
  { t: 'Pittige curry', s: [['zabthai', 'Haal curry bij Le Zab Thai'], ['zonnetuin', 'Breng ze naar de Zonnetuin']] },
  { t: 'Kebab voor de ploeg', s: [['lodos', 'Haal schotels bij Lodos'], ['vc', 'Breng ze naar VC Zwijnaarde']] },
  { t: 'Lege tank', s: [['q8', 'Vul een jerrycan bij Q8 Easy'], ['halte', 'Een auto staat zonder benzine aan de bushalte Zandvoordestraat']] },
  { t: 'Verf voor Jürgen', s: [['dsm', 'Haal de verfpotten bij DSM Decoratie'], ['devreese', 'Breng ze naar Dakwerken Jürgen Devreese']] },
  { t: 'Trouwringen!', s: [['dehaeck', 'De ringen liggen nog bij Juwelier Dehaeck!'], ['kerk', 'Het bruidspaar wacht in de Sint-Niklaaskerk']] },
  { t: 'Schoenen voor de fanfare', s: [['vlerick', 'Haal de gelapte schoenen bij Schoenmaker Vlerick'], ['kiosk', 'Breng ze naar de kiosk op het dorpsplein']] },
  { t: 'Chef aan huis', s: [['table10', 'Pik de chef op bij Table 10'], ['goudenhoofd', 'Breng hem naar Het Gouden Hoofd']] },
  { t: 'Snoep uit Brazilië', s: [['gentebrasil', 'Haal snoepjes bij GenteBrasil'], ['school', 'Trakteer de klas in de Sint-Vincentiusschool']] },
  { t: 'Boeken terugbrengen', s: [['dienstencentrum', 'Haal de boeken op in het Dienstencentrum'], ['bib', 'Breng ze terug naar de bibliotheek']] },
  { t: 'Dienst met de CM-bus', bus: true, s: [['@bus', 'Stap in de CM-bus'], ['tram', 'Rij met de CM-bus naar de tramhalte Bibliotheek'], ['halte', 'Volgende halte: bushalte Zandvoordestraat'], ['kiosk', 'Eindhalte: de kiosk op het dorpsplein']] },
  { t: 'Voetbaltraining', s: [['vc', 'Ga naar VC Zwijnaarde'], ['@goals', 'Scoor 2 goals op het A-terrein (duw de bal met je auto of trap hem te voet)', 2]] },
];
const QD_MISSION = { t: 'Quantum-koerier', fragile: true, bonus: 2, s: [['qustomdot', 'Haal bij QustomDot (Technologiepark 66) een koffer quantumdots op voor de wetenschapsles'], ['school', 'Breng de quantumdots naar de Sint-Vincentiusschool. Voorzichtig: bij een harde klap breken ze!']] };
MISSIONS.push(QD_MISSION);
const mission = { order: [], oi: 0, qd: null, m: null, step: 0, t: 0, active: false, wait: 7, done: 0, goals0: 0 };
(function () { const rest = MISSIONS.slice(1).filter((m) => m !== QD_MISSION).sort(() => Math.random() - 0.5); mission.order = [MISSIONS[0], QD_MISSION, ...rest]; })();
function busCar() { let best = null, bd = Infinity; for (const c of cars) if (c.bus) { const d = hypot(c.x - player.x, c.y - player.y); if (d < bd) { bd = d; best = c; } } return best; }
function missionTarget() {
  if (!mission.active) return null; const st = mission.m.s[mission.step];
  if (st[0] === '@bus') { const b = busCar(); return b ? { x: b.x, y: b.y, name: 'CM-bus' } : null; }
  if (st[0] === '@goals') return { x: ball.x, y: ball.y, name: 'de bal', r: 3 };
  const p = POIS[st[0]]; return { x: p.at.x, y: p.at.y, name: p.name };
}
function stepTime() {
  const st = mission.m.s[mission.step]; if (st[0] === '@goals') return 120; if (st[0] === '@bus') return 90;
  const t = missionTarget(); const d = t ? hypot(t.x - player.x, t.y - player.y) : 300;
  return Math.round(25 + d / (mission.m.bus ? 5 : 6.3));
}
function startMission() {
  mission.m = mission.order[mission.oi % mission.order.length]; mission.step = 0; mission.active = true;
  if (mission.m.bus) { const b = busCar(); if (!b || hypot(b.x - player.x, b.y - player.y) > 250) spawnParkedBus(); }
  mission.t = stepTime(); mission.goals0 = goalsScored;
  big(mission.m.t.toUpperCase(), '#ffd400', 2.5); message(mission.m.s[0][1], 6); Snd.sfx.pickup();
}
function missionUpdate(dt) {
  if (!mission.active) { mission.wait -= dt; if (mission.wait <= 0) startMission(); return; }
  mission.t -= dt;
  // breekbare lading (quantumdots): een klap van meer dan 12 schadepunten = kapot
  if (mission.m.fragile && mission.step >= 1) {
    const pc = player.car;
    if (pc) { if (!mission.qd || mission.qd.car !== pc) mission.qd = { car: pc, hp: pc.hp }; else if (pc.hp < mission.qd.hp - 12) {
      mission.active = false; mission.wait = 4; mission.qd = null; big('KAPOT!', '#ff5555', 2.5); message('De quantumdots zijn gebroken. Probeer opnieuw.', 3); Snd.sfx.fail(); return; } }
    if (Math.random() < dt * 25) { const h = (time * 140 + Math.random() * 120) % 360; particles.push({ x: player.x + rand(-1.5, 1.5), y: player.y + rand(-1.5, 1.5), vx: rand(-1, 1), vy: rand(-1, 1), t: 1, max: 1, kind: 'paint', col: `hsl(${h},100%,60%)` }); }
  }
  const st = mission.m.s[mission.step]; let ok = false;
  if (st[0] === '@bus') ok = !!(player.car && player.car.bus);
  else if (st[0] === '@goals') ok = goalsScored - mission.goals0 >= st[2];
  else {
    const t = missionTarget(); ok = hypot(t.x - player.x, t.y - player.y) < 12;
    if (ok && mission.m.bus && !(player.car && player.car.bus)) { ok = false; if (Math.random() < dt) message('Je moet met de CM-bus komen!', 2); }
    if (ok && player.car && hypot(player.car.vx, player.car.vy) > 9) { ok = false; if (Math.random() < dt * 2) message('Rem af om te stoppen!', 1.5); }
  }
  if (ok) {
    mission.step++;
    if (mission.step >= mission.m.s.length) {
      const reward = (300 + Math.round(Math.max(0, mission.t) * 10)) * (mission.m.bonus || 1); mission.qd = null;
      player.money += reward; mission.done++; mission.active = false; mission.wait = 4; mission.oi++;
      big('GELUKT!  + € ' + reward, '#7CFC00', 3); message(mission.m.t + ' voltooid.', 3); Snd.sfx.success(); setTimeout(() => Snd.sfx.cash(), 500);
    } else {
      mission.t = stepTime(); mission.goals0 = goalsScored; message(mission.m.s[mission.step][1], 6); Snd.sfx.pickup();
      if (mission.m.fragile) setTimeout(() => message('Wist je dat? Kleine quantumdots geven blauw licht, grotere rood: de kleur hangt af van hun grootte.', 5), 6500);
    }
  } else if (mission.t <= 0) {
    mission.active = false; mission.wait = 4; big('TE LAAT!', '#ff5555', 2.5); message('Opnieuw proberen…', 3); Snd.sfx.fail();
  }
}

// ======================= spawnen =======================
const camera = { x: 0, y: 0, z: 7 };
let shake = 0;
function distToCam(x, y) { return hypot(x - camera.x, y - camera.y); }
function spawnTraffic() {
  const want = 16; let n = cars.filter((c) => c.mode === 'traffic').length; let guard = 0;
  while (n < want && guard++ < 30) {
    const id = pick(carGraph.okIds); const N = carGraph.nodes[id]; const d = distToCam(N.x, N.y);
    if (d < 110 || d > 260) continue; const nb = N.n.filter((e) => carGraph.nodes[e.to].ok); if (!nb.length) continue;
    const c = makeCar(N.x, N.y, 0, { bus: !cars.some((q) => q.bus) }); initTraffic(c, id, pick(nb).to); if (c.bus) c.ai.lane = 2.2; n++;
  }
}
function spawnPeds() {
  const want = 38; let n = peds.length; let guard = 0;
  while (n < want && guard++ < 40) {
    const id = pick(pedGraph.okIds); const N = pedGraph.nodes[id]; const d = distToCam(N.x, N.y);
    if (d < 70 || d > 180) continue; const nb = N.n.filter((e) => pedGraph.nodes[e.to].ok); if (!nb.length) continue;
    makePed(id, pick(nb).to); n++;
  }
}
function spawnPolice() {
  const want = Math.min(4, player.wanted); const have = cars.filter((c) => c.police && distToCam(c.x, c.y) < 300).length;
  if (have >= want) return;
  for (let g = 0; g < 30; g++) {
    const id = pick(carGraph.okIds); const N = carGraph.nodes[id]; const d = distToCam(N.x, N.y);
    if (d < 120 || d > 230) continue;
    const c = makeCar(N.x, N.y, Math.atan2(camera.y - N.y, camera.x - N.x), { police: true, color: '#f4f6f7' }); c.mode = 'police'; c.driver = true; return;
  }
}

// ======================= update =======================
let over = false, overT = 0, overReason = '';
let paused = false, showMap = false, showHelp = true, started = false, time = 0, helpTouched = false;
function update(dt) {
  time += dt; wantedCooldown -= dt;
  if (started && showHelp && time > 25 && !helpTouched) showHelp = false;
  if (P('KeyP', 'Escape')) paused = !paused;
  if (P('KeyM')) showMap = !showMap;
  if (P('KeyH')) { showHelp = !showHelp; helpTouched = true; }
  if (P('KeyN')) { radioMuted = !!Snd.toggleMute(); radioEl.muted = radioMuted; message(radioMuted ? 'Geluid uit' : 'Geluid aan', 1.5); }
  if (P('KeyR')) { station = (station + 1) % STATIONS.length; message('📻 ' + STATIONS[station].name, 2); }
  if (over) { overT += dt; if (overT > 1.5 && P('Enter', 'Space', 'KeyE')) location.reload(); pressed.clear(); return; }
  if (paused || !started) { pressed.clear(); return; }
  player.hitT += dt; if (player.hitT > 5) player.hp = Math.min(100, player.hp + 4 * dt);

  // ---- invoer ----
  let up = K('ArrowUp', 'KeyW') ? 1 : 0, dn = K('ArrowDown', 'KeyS') ? 1 : 0, lf = K('ArrowLeft', 'KeyA') ? 1 : 0, rt = K('ArrowRight', 'KeyD') ? 1 : 0;
  let hb = K('Space');
  let tjx = 0, tjy = 0;
  if (touch.active) { tjx = touch.jx; tjy = touch.jy; if (touch.btn.has('GAS')) up = 1; if (touch.btn.has('HB')) hb = true; }

  // ---- in/uit auto ----
  if (P('KeyE', 'KeyF', 'Enter')) {
    if (player.car) exitCar();
    else if (player.down <= 0) {
      let best = null, bd = 4.2;
      for (const c of cars) { const d = hypot(c.x - player.x, c.y - player.y); if (d < bd && c.hp > 0) { bd = d; best = c; } }
      if (best) enterCar(best); else message('Geen auto in de buurt.', 1.5);
    }
  }

  // ---- speler ----
  if (player.car) {
    const c = player.car;
    let thr = up - dn, st = rt - lf;
    if (touch.active && (tjx || tjy)) { st = clamp(tjx * 1.3, -1, 1); if (!touch.btn.has('GAS')) thr = -tjy; }
    carPhysics(c, thr, st, hb, dt);
    player.x = c.x; player.y = c.y;
  } else {
    if (player.down > 0) { player.down -= dt; player.x += player.vx * dt; player.y += player.vy * dt; player.vx *= Math.exp(-4 * dt); player.vy *= Math.exp(-4 * dt); }
    else {
      let mx = rt - lf, my = dn - up; if (touch.active && (tjx || tjy)) { mx = tjx; my = tjy; }
      const m = hypot(mx, my);
      if (m > 0.1) { const sp = K('ShiftLeft', 'ShiftRight') || m > 0.9 && touch.active ? 7 : 4.2; player.vx = mx / Math.max(1, m) * sp; player.vy = my / Math.max(1, m) * sp; player.a = Math.atan2(my, mx); player.walk += dt * sp * 3; }
      else { player.vx = 0; player.vy = 0; }
      player.x += player.vx * dt; player.y += player.vy * dt;
    }
    collideCircle(player, 0.4);
    player.x = clamp(player.x, WORLD.x0, WORLD.x1); player.y = clamp(player.y, WORLD.y0, WORLD.y1);
  }

  // ---- andere auto's ----
  for (const c of cars) {
    if (c === player.car) continue;
    if (c.mode === 'traffic') trafficUpdate(c, dt);
    else if (c.mode === 'police') policeUpdate(c, dt);
    else if (c.mode === 'parked' || c.mode === 'loose') { if (hypot(c.vx, c.vy) > 0.05) carPhysics(c, 0, 0, true, dt); }
    if (c.burn > 0) { if (Math.random() < dt * 25) particles.push({ x: c.x + rand(-1, 1), y: c.y + rand(-1, 1), vx: rand(-1, 1), vy: rand(-1, 1) - 1, t: 1, max: 1, kind: 'fire' }); }
    else if (c.hp < 35 && Math.random() < dt * 8) particles.push({ x: c.x + Math.cos(c.a) * 1.8, y: c.y + Math.sin(c.a) * 1.8, vx: rand(-.5, .5), vy: rand(-.5, .5), t: 1.6, max: 1.6, kind: 'smoke' });
  }
  for (const c of cars.slice()) if (c.burn > 0) { c.burn -= dt; if (c.burn <= 0) explode(c); }
  if (over) return;
  if (player.car && player.car.burn > 0 && Math.random() < dt * 25) particles.push({ x: player.car.x + rand(-1, 1), y: player.car.y + rand(-1, 1), vx: rand(-1, 1), vy: -1, t: 1, max: 1, kind: 'fire' });

  // ---- auto-auto botsingen ----
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if (Math.abs(a.x - b.x) > 6 || Math.abs(a.y - b.y) > 6) continue;
    for (const pa of carCircles(a)) for (const pb of carCircles(b)) {
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], d = hypot(dx, dy);
      const RR = a.rad + b.rad;
      if (d < RR && d > 1e-4) {
        const nx = dx / d, ny = dy / d, ov = RR - d;
        const kin = (c) => c.mode === 'traffic';
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        // verkeer wordt 'los' na een stevige klap
        if (rv < -3) { for (const c of [a, b]) if (kin(c)) { c.mode = 'loose'; c.ai = null; } }
        const ma = kin(a) ? 0 : 1, mb = kin(b) ? 0 : 1, ms = ma + mb || 1;
        a.x -= nx * ov * ma / ms; a.y -= ny * ov * ma / ms; b.x += nx * ov * mb / ms; b.y += ny * ov * mb / ms;
        if (rv < 0) {
          const imp = -rv * 0.8;
          if (ma) { a.vx -= nx * imp * (mb ? 0.5 : 1); a.vy -= ny * imp * (mb ? 0.5 : 1); }
          if (mb) { b.vx += nx * imp * (ma ? 0.5 : 1); b.vy += ny * imp * (ma ? 0.5 : 1); }
          impact(a, -rv * 0.7); impact(b, -rv * 0.7);
          if ((a === player.car && b.police) || (b === player.car && a.police)) { if (-rv > 5) addWanted(1, 'Politiewagen geramd!'); }
        }
      }
    }
  }

  // ---- voetgangers ----
  for (const p of peds) pedUpdate(p, dt);
  for (const c of cars) {
    const v = hypot(c.vx, c.vy); if (v < 3) continue;
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    for (const p of peds) {
      if (p.down > 0) continue; const dx = p.x - c.x, dy = p.y - c.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) continue;
      const lx = dx * fx + dy * fy, ly = -dx * fy + dy * fx;
      if (Math.abs(lx) < 2.5 && Math.abs(ly) < 1.25) knockPed(p, c);
    }
    if (!player.car && player.down <= 0 && c.mode !== 'player') {
      const dx = player.x - c.x, dy = player.y - c.y, lx = dx * fx + dy * fy, ly = -dx * fy + dy * fx;
      if (Math.abs(lx) < 2.5 && Math.abs(ly) < 1.25 && v > 5) { gameOver('Je werd omvergereden.'); return; }
      if (Math.abs(lx) < 2.5 && Math.abs(ly) < 1.25) { player.down = 1.6; player.vx = c.vx * 0.5; player.vy = c.vy * 0.5; shake = 0.6; message('Au! Aangereden.', 1.5); }
    }
  }
  // voetgangers duwen tegen speler te voet
  if (!player.car) for (const p of peds) { if (p.down) continue; const dx = p.x - player.x, dy = p.y - player.y, d = hypot(dx, dy); if (d < 0.8 && d > 1e-3) { p.x += dx / d * (0.8 - d); p.y += dy / d * (0.8 - d); } }

  // ---- wanted & politie ----
  if (player.wanted > 0) {
    let near = false; for (const c of cars) if (c.mode === 'police' && hypot(c.x - player.x, c.y - player.y) < 90) near = true;
    if (near) player.lastSeen = 0; else player.lastSeen += dt;
    if (player.lastSeen > 18) { player.wanted--; player.lastSeen = 0; message(player.wanted ? 'Politie verliest je spoor…' : 'Je bent de politie kwijt!', 2.5); }
    spawnPolice();
    // opgepakt?
    let close = false; const mySp = player.car ? hypot(player.car.vx, player.car.vy) : hypot(player.vx, player.vy);
    for (const c of cars) if (c.mode === 'police' && hypot(c.x - player.x, c.y - player.y) < 5.5) close = true;
    if (!player.car) for (const q of peds) if (q.cop && !q.down && hypot(q.x - player.x, q.y - player.y) < 2.2) close = true;
    if (close && mySp < 1.5) player.bustT += dt; else player.bustT = Math.max(0, player.bustT - dt);
    if (player.bustT > 1.6) busted();
  } else {
    for (const c of cars) if (c.mode === 'police') { c.mode = 'traffic'; const id = carGraph.nearest(c.x, c.y); const nb = carGraph.nodes[id].n; if (nb.length) initTraffic(c, id, nb[0].to); else c.mode = 'parked'; }
  }

  // ---- opruimen & bijspawnen ----
  for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i]; if (c === player.car) continue; const d = distToCam(c.x, c.y); if ((d > 320 && c.mode !== 'parked' || d > 600) && !(c.bus && mission.active && mission.m.bus)) cars.splice(i, 1); }
  for (let i = peds.length - 1; i >= 0; i--) { const p = peds[i]; if (p.dead || distToCam(p.x, p.y) > 230) peds.splice(i, 1); }
  spawnTraffic(); spawnPeds();

  // ---- deeltjes ----
  for (let i = particles.length - 1; i >= 0; i--) { const q = particles[i]; q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.t <= 0) particles.splice(i, 1); }
  for (let i = shots.length - 1; i >= 0; i--) if ((shots[i].t -= dt) <= 0) shots.splice(i, 1);
  for (let i = blasts.length - 1; i >= 0; i--) if ((blasts[i].t -= dt) <= 0) blasts.splice(i, 1);
  for (const s of skids) s.t -= dt; while (skids.length && skids[0].t <= 0) skids.shift();

  radioSync();
  ballUpdate(dt);
  garageUpdate(dt); frenzyUpdate(dt);
  missionUpdate(dt);
  // geluid
  { const pc = player.car; let sir = 0; for (const c of cars) if (c.mode === 'police') sir = Math.max(sir, 1 - hypot(c.x - player.x, c.y - player.y) / 160);
    const thrIn = pc ? (K('ArrowUp', 'KeyW') || touch.btn.has('GAS') || (touch.active && touch.jy < -0.3) ? 1 : 0) : 0;
    if (pc) { // versnellingsbak: toerental per versnelling
      const GT = pc.bus ? [5, 9.5, 13.5, 17.5] : [7, 12.5, 18, 23.5, 29]; pc.gear = Math.min(pc.gear || 0, GT.length - 1);
      const sp = Math.abs(pc.vx * Math.cos(pc.a) + pc.vy * Math.sin(pc.a));
      if (sp > GT[pc.gear] * 0.96 && pc.gear < GT.length - 1) pc.gear++; else if (pc.gear > 0 && sp < GT[pc.gear - 1] * 0.6) pc.gear--;
      const tgt = Math.max(sp / GT[pc.gear], thrIn ? (sp < 1 ? 0.55 : 0.3) : 0.15);
      pc.rpm = lerp(pc.rpm || 0.15, Math.min(1.04, tgt), clamp(dt * 7, 0, 1)); }
    let oth = null, od = 45; for (const c of cars) { if (c === pc) continue; const d = hypot(c.x - player.x, c.y - player.y), v = hypot(c.vx, c.vy); if (d < od && v > 1) { od = d; oth = { d, speed: v, bus: !!c.bus }; } }
    Snd.update({ inCar: !!pc, bus: !!(pc && pc.bus), speed: pc ? hypot(pc.vx, pc.vy) : 0, throttle: thrIn, rpm: pc ? pc.rpm : 0, gear: pc ? pc.gear : 0, tone: pc ? pc.tone : 1, other: oth, skid: playerSkid, siren: clamp(sir, 0, 1), horn: !!pc && K('KeyQ'), t: time });
    playerSkid = false;
    if (pc && K('KeyQ')) for (const p of peds) if (!p.down && p.ai && hypot(p.x - pc.x, p.y - pc.y) < 12 && Math.random() < dt * 3) p.flee = 3; }
  updateStreetName(dt);

  // ---- camera ----
  const sp = player.car ? hypot(player.car.vx, player.car.vy) : 0;
  const tvx = player.car ? player.car.vx : player.vx, tvy = player.car ? player.car.vy : player.vy;
  const tx = player.x + tvx * 0.7, ty = player.y + tvy * 0.7;
  camera.x = lerp(camera.x, tx, clamp(dt * 4, 0, 1)); camera.y = lerp(camera.y, ty, clamp(dt * 4, 0, 1));
  const baseZ = (Math.min(VW, VH) / 820) * (player.car ? lerp(7.5, 4.2, clamp(sp / 24, 0, 1)) : 9.5);
  camera.z = lerp(camera.z, baseZ, clamp(dt * 1.6, 0, 1));
  shake = Math.max(0, shake - dt * 2);
  pressed.clear();
}
function enterCar(c) {
  if (c.mode === 'traffic' || c.mode === 'police' || (c.mode === 'loose' && c.driver)) {
    // bestuurder stapt uit en loopt weg
    const p = { x: c.x - Math.sin(c.a) * -2, y: c.y + Math.cos(c.a) * -2, a: 0, mode: 'flee', fa: Math.atan2(c.y - player.y, c.x - player.x) + rand(-0.5, 0.5), flee: 6, shirt: c.police ? '#1f3a93' : pick(PED_SHIRTS), down: 0, vx: 0, vy: 0, walk: 0, ai: null };
    peds.push(p);
    let copNear = c.police; for (const o of cars) if (o.mode === 'police' && hypot(o.x - c.x, o.y - c.y) < 70) copNear = true;
    if (copNear) addWanted(1, 'Autodiefstal gezien door de politie!'); else message('Auto gekaapt!', 1.5);
  }
  c.mode = 'player'; c.driver = true; c.ai = null; player.car = c; Snd.sfx.door();
  if (c.bus) message('Je rijdt met de CM-bus!', 2);
}
function exitCar() {
  const c = player.car; const sp = hypot(c.vx, c.vy);
  if (sp > 6) { message('Rij eerst trager om uit te stappen.', 1.5); return; }
  c.mode = 'parked'; c.driver = null; player.car = null; Snd.sfx.door();
  const lx = Math.sin(c.a), ly = -Math.cos(c.a); // linkerkant (bestuurderskant)
  for (const s of [1, -1]) {
    const x = c.x + lx * 1.9 * s, y = c.y + ly * 1.9 * s;
    if (!insideBuilding(x, y)) { player.x = x; player.y = y; break; }
  }
  player.vx = player.vy = 0;
}
// ======================= game over, explosies, schietende politie =======================
const shots = [], blasts = [];
function gameOver(reason) {
  if (over) return; over = true; overT = 0; overReason = reason; shake = 1; Snd.sfx.gameover();
  radioEl.pause();
}
cv.addEventListener('click', () => { if (over && overT > 1.5) location.reload(); });
cv.addEventListener('touchend', () => { if (over && overT > 1.5) location.reload(); });
function explode(c) {
  c.burn = 0; c.burnt = true; c.hp = 0; c.vx *= 0.2; c.vy *= 0.2; Snd.sfx.explosion();
  if (distToCam(c.x, c.y) < 120) shake = 1;
  blasts.push({ x: c.x, y: c.y, t: 0.8 });
  for (let i = 0; i < 45; i++) { const a = Math.random() * TAU, v = rand(3, 14); particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rand(0.5, 1.4), max: 1.4, kind: i % 3 ? 'fire' : 'smoke' }); }
  for (const p of peds) if (!p.down && hypot(p.x - c.x, p.y - c.y) < 7) { p.down = 3.5; const a = Math.atan2(p.y - c.y, p.x - c.x); p.vx = Math.cos(a) * 9; p.vy = Math.sin(a) * 9; }
  for (const o of cars) if (o !== c && hypot(o.x - c.x, o.y - c.y) < 7) { const a = Math.atan2(o.y - c.y, o.x - c.x); o.vx += Math.cos(a) * 6; o.vy += Math.sin(a) * 6; if (o.mode === 'traffic') { o.mode = 'loose'; o.ai = null; } o.hp -= 45; if (o.hp <= 0 && !o.burn && !o.burnt) { o.hp = 0; o.burn = 30; } }
  if (player.car === c) gameOver('Je auto is ontploft.');
  else if (!player.car && hypot(player.x - c.x, player.y - c.y) < 7) gameOver('Je stond te dicht bij een ontploffende auto.');
}
function copsExit(c) {
  c.copsOut = true; c.mode = 'loose'; c.ai = null; c.driver = null; c.vx *= 0.3; c.vy *= 0.3;
  for (const side of [1, -1]) {
    const x = c.x - Math.sin(c.a) * 1.9 * side, y = c.y + Math.cos(c.a) * 1.9 * side;
    peds.push({ cop: true, x, y, a: 0, mode: 'cop', shirt: '#1f3a93', down: 0, vx: 0, vy: 0, walk: 0, cool: rand(0.6, 1.4), ai: null });
  }
  message('De politie stapt uit!', 1.5);
}
function lineOfSight(x1, y1, x2, y2) {
  for (let i = 1; i < 6; i++) { const t = i / 6; if (insideBuilding(lerp(x1, x2, t), lerp(y1, y2, t))) return false; }
  return true;
}
function copUpdate(p, dt) {
  if (p.down > 0) { p.down -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); collideCircle(p, 0.35); if (p.down <= 0) p.dead = true; return; }
  if (player.wanted <= 0) { p.leave = (p.leave || 4) - dt; if (p.leave <= 0) p.dead = true; return; }
  const dx = player.x - p.x, dy = player.y - p.y, d = hypot(dx, dy);
  p.a = Math.atan2(dy, dx);
  const want = d > 10 ? 4.6 : d < 5 ? -1.5 : 0;
  if (want) { p.x += dx / d * want * dt; p.y += dy / d * want * dt; p.walk += dt * Math.abs(want) * 3; collideCircle(p, 0.35); }
  p.cool -= dt;
  if (d < 30 && p.cool <= 0 && lineOfSight(p.x, p.y, player.x, player.y)) {
    p.cool = rand(0.7, 1.3); Snd.sfx.shot();
    const sp = player.car ? hypot(player.car.vx, player.car.vy) : hypot(player.vx, player.vy);
    const hit = Math.random() < clamp(0.7 - d / 45 - sp / 35, 0.08, 0.6);
    const mx = p.x + Math.cos(p.a) * 0.6, my = p.y + Math.sin(p.a) * 0.6;
    if (hit) {
      shots.push({ x1: mx, y1: my, x2: player.x, y2: player.y, t: 0.12 });
      if (player.car) { const c = player.car; c.hp -= 7; if (c.hp <= 0 && !c.burn && !c.burnt) { c.hp = 0; c.burn = 30; message('Je auto staat in brand! Stap uit (E) en loop weg, hij ontploft binnen 30 s!', 4); } particles.push({ x: c.x, y: c.y, vx: rand(-3, 3), vy: rand(-3, 3), t: 0.3, max: 0.3, kind: 'spark' }); }
      else { player.hp -= rand(8, 14); player.hitT = 0; shake = Math.min(1, shake + 0.3); if (player.hp <= 0) { player.hp = 0; gameOver('Neergeschoten door de politie.'); } }
    } else {
      const off = rand(1.5, 4) * (Math.random() < 0.5 ? -1 : 1);
      shots.push({ x1: mx, y1: my, x2: player.x - Math.sin(p.a) * off + Math.cos(p.a) * 3, y2: player.y + Math.cos(p.a) * off + Math.sin(p.a) * 3, t: 0.12 });
    }
  }
}
function busted() {
  player.bustT = 0; player.wanted = 0; const fine = Math.min(player.money, 250); player.money -= fine;
  big('GEPAKT!', '#4aa3ff', 3); Snd.sfx.busted(); message('Boete: € ' + fine + '. Je begint opnieuw in de Zandvoordestraat.', 4);
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].mode === 'police' || cars[i] === player.car) cars.splice(i, 1);
  spawnPlayer(); camera.x = player.x; camera.y = player.y; mission.active = false; mission.wait = 3;
}

// ---- straatnaam ----
let streetName = '', streetShown = 0, streetCheck = 0;
function updateStreetName(dt) {
  streetCheck -= dt; streetShown -= dt; if (streetCheck > 0) return; streetCheck = 0.35;
  let best = '', bd = 14;
  for (const r of roads) {
    if (!r.name || r.type === 'motorway') continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const c = closestOnSeg(player.x, player.y, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
      const d = hypot(c.x - player.x, c.y - player.y); if (d < bd) { bd = d; best = r.name; }
    }
  }
  if (best && best !== streetName) { streetName = best; streetShown = 3.5; }
}

// ======================= tekenen =======================
const areaPaths = areas.map((a) => { const p = new Path2D(); a.pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return { p, col: AREA_STYLE[a.type] || '#6e9a52', A: Math.abs(polyArea(a.pts)), bb: bboxOf(a.pts), type: a.type }; }).sort((a, b) => b.A - a.A);
const waterPaths = waters.map((w) => { const p = new Path2D(); w.pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; });
function linePath(lines) { const p = new Path2D(); for (const l of lines) l.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); return p; }
const ROAD_ORDER = ['path', 'footway', 'track', 'cycleway', 'service', 'pedestrian', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary'];
const roadPaths = {}; for (const t of Object.keys(ROAD_STYLE)) roadPaths[t] = linePath(roads.filter((r) => r.type === t).map((r) => r.pts));
const markPath = linePath(roads.filter((r) => r.st.mark).map((r) => r.pts));
const railPath = linePath(rails.map((r) => r.pts));
const riverPath = linePath(rivers.map((r) => r.pts));
const allBuildingsPath = new Path2D(); for (const b of buildings) allBuildingsPath.addPath(b.path);

function worldTransform(c, z, cx, cy) { c.setTransform(z * DPR, 0, 0, z * DPR, (VW / 2 - cx * z) * DPR, (VH / 2 - cy * z) * DPR); }
function drawGround(c, z) {
  c.fillStyle = '#6e9a52'; c.fillRect(WORLD.x0 - 2000, WORLD.y0 - 2000, 6000, 6000);
  for (const a of areaPaths) { c.fillStyle = a.col; c.fill(a.p); }
  c.fillStyle = '#3b6ea5'; for (const w of waterPaths) c.fill(w);
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = '#3b6ea5'; c.lineWidth = 36; c.stroke(riverPath);
  // stoepen
  for (const t of ROAD_ORDER) { const s = ROAD_STYLE[t]; if (!s.cas) continue; c.strokeStyle = s.cas; c.lineWidth = s.w + s.casW; c.stroke(roadPaths[t]); }
  for (const t of ROAD_ORDER) { const s = ROAD_STYLE[t]; c.strokeStyle = s.c; c.lineWidth = s.w; c.stroke(roadPaths[t]); }
  // tram
  c.strokeStyle = '#5a5550'; c.lineWidth = 3.2; c.stroke(railPath); c.strokeStyle = '#9a948c'; c.lineWidth = 0.25; c.setLineDash([0.8, 0.6]); c.lineWidth = 2.6; c.stroke(railPath); c.setLineDash([]);
  // markeringen
  c.strokeStyle = 'rgba(240,240,230,0.75)'; c.lineWidth = 0.18; c.setLineDash([3, 4]); c.stroke(markPath); c.setLineDash([]);
  // snelweg (E17/E40) bovenop
  c.strokeStyle = ROAD_STYLE.motorway.cas; c.lineWidth = 13.5; c.stroke(roadPaths.motorway);
  c.strokeStyle = ROAD_STYLE.motorway.c; c.lineWidth = 11; c.stroke(roadPaths.motorway);
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 0.2; c.setLineDash([4, 6]); c.stroke(roadPaths.motorway); c.setLineDash([]);
  // remsporen
  c.fillStyle = 'rgba(20,20,20,0.35)'; for (const s of skids) { c.fillRect(s.x - 0.25, s.y - 0.25, 0.5, 0.5); }
}
function drawCar(c, car) {
  if (car.bus) return drawBus(c, car);
  c.save(); c.translate(car.x, car.y); c.rotate(car.a);
  const L = car.len / 2, Wd = car.wid / 2;
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-L + 0.25, -Wd + 0.35, car.len, car.wid);
  c.fillStyle = car.hp <= 0 ? '#2b2522' : car.color; roundRect(c, -L, -Wd, car.len, car.wid, 0.45); c.fill();
  c.fillStyle = car.hp <= 0 ? '#111' : 'rgba(20,30,45,0.85)'; roundRect(c, 0.15, -Wd + 0.2, 1.05, car.wid - 0.4, 0.2); c.fill(); // voorruit
  roundRect(c, -L + 0.45, -Wd + 0.25, 0.7, car.wid - 0.5, 0.15); c.fill();
  c.fillStyle = car.hp <= 0 ? '#1a1a1a' : shade(car.color.length === 7 ? car.color : '#888888', 1.12); roundRect(c, -0.75, -Wd + 0.22, 0.95, car.wid - 0.44, 0.15); c.fill();
  c.fillStyle = '#fff6c8'; c.fillRect(L - 0.18, -Wd + 0.15, 0.18, 0.4); c.fillRect(L - 0.18, Wd - 0.55, 0.18, 0.4);
  c.fillStyle = car.brake ? '#ff2020' : '#8a1010'; c.fillRect(-L, -Wd + 0.15, 0.16, 0.4); c.fillRect(-L, Wd - 0.55, 0.16, 0.4);
  if (car.police) {
    c.fillStyle = '#1f4fbf'; c.fillRect(-L + 0.2, -0.12, car.len - 0.4, 0.24);
    const on = Math.floor(time * 6) % 2 === 0; c.fillStyle = on ? '#2f6bff' : '#ff3030'; c.fillRect(-0.55, -Wd + 0.25, 0.4, 0.6); c.fillStyle = on ? '#ff3030' : '#2f6bff'; c.fillRect(-0.55, Wd - 0.85, 0.4, 0.6);
  }
  c.restore();
}
function drawPed(c, p, isPlayer) {
  c.save(); c.translate(p.x, p.y);
  if (p.down > 0) { c.rotate(p.a + 1.2); c.fillStyle = p.shirt || '#e67e22'; c.beginPath(); c.ellipse(0, 0, 0.85, 0.32, 0, 0, TAU); c.fill(); c.fillStyle = '#f1c27d'; c.beginPath(); c.arc(0.85, 0, 0.2, 0, TAU); c.fill(); c.restore(); return; }
  c.rotate(p.a);
  const sw = Math.sin(p.walk) * 0.28;
  c.fillStyle = '#2d2d2d'; c.fillRect(sw - 0.12, -0.2, 0.3, 0.13); c.fillRect(-sw - 0.12, 0.07, 0.3, 0.13);
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(0.08, 0.1, 0.32, 0.42, 0, 0, TAU); c.fill();
  c.fillStyle = isPlayer ? '#e67e22' : p.shirt; c.beginPath(); c.ellipse(0, 0, 0.26, 0.4, 0, 0, TAU); c.fill();
  c.fillStyle = isPlayer ? '#3b2418' : p.cop ? '#0b1f4d' : '#4a3426'; c.beginPath(); c.arc(0.02, 0, p.cop ? 0.21 : 0.18, 0, TAU); c.fill();
  if (p.cop) { c.fillStyle = '#111'; c.fillRect(0.12, -0.05, 0.5, 0.1); }
  c.restore();
}
function drawTrees(c, x0, y0, x1, y1, H) {
  const i0 = Math.floor(x0 / TG), i1 = Math.floor(x1 / TG), j0 = Math.floor(y0 / TG), j1 = Math.floor(y1 / TG);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = treeGrid.get(gk(i, j)); if (!a) continue;
    for (const t of a) {
      const f = H / (H - 7); const tx = camera.x + (t.x - camera.x) * f, ty = camera.y + (t.y - camera.y) * f;
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.arc(t.x + 0.8, t.y + 0.8, t.r, 0, TAU); c.fill();
      c.fillStyle = t.c; c.beginPath(); c.arc(tx, ty, t.r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.arc(tx - t.r * 0.3, ty - t.r * 0.3, t.r * 0.5, 0, TAU); c.fill();
    }
  }
}
function drawBuildings(c, x0, y0, x1, y1, H) {
  const vis = [];
  for (const b of buildings) { const bb = b.bb; if (bb[2] < x0 - 20 || bb[0] > x1 + 20 || bb[3] < y0 - 20 || bb[1] > y1 + 20) continue; b.dc = hypot(b.c[0] - camera.x, b.c[1] - camera.y); vis.push(b); }
  vis.sort((a, b) => b.dc - a.dc);
  for (const b of vis) {
    const f = H / (H - b.h); const cx = camera.x, cy = camera.y;
    const R = b.pts.map((p) => [cx + (p[0] - cx) * f, cy + (p[1] - cy) * f]);
    for (let i = 0; i < b.edges.length; i++) {
      const e = b.edges[i]; const mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2;
      if (e.nx * (cx - mx) + e.ny * (cy - my) <= 0) continue;
      const r1 = R[i], r2 = R[(i + 1) % R.length];
      c.fillStyle = e.col; c.beginPath(); c.moveTo(e.x1, e.y1); c.lineTo(e.x2, e.y2); c.lineTo(r2[0], r2[1]); c.lineTo(r1[0], r1[1]); c.closePath(); c.fill();
    }
    c.fillStyle = b.roof; c.beginPath(); R.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 0.15; c.stroke();
    if (b.signs) drawSigns(c, b, R);
    else if (b.name && b.area > 40) { const rc = centroid(R); c.save(); c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = 'bold 2.2px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.name, rc[0], rc[1]); c.restore(); }
  }
}
function drawParticles(c) {
  for (const q of particles) {
    const k = q.t / q.max;
    if (q.kind === 'smoke') { c.fillStyle = `rgba(80,80,80,${0.45 * k})`; c.beginPath(); c.arc(q.x, q.y, 0.6 + (1 - k) * 1.6, 0, TAU); c.fill(); }
    else if (q.kind === 'fire') { c.fillStyle = `rgba(255,${Math.round(120 + 100 * k)},30,${0.8 * k})`; c.beginPath(); c.arc(q.x, q.y, 0.4 + (1 - k) * 0.9, 0, TAU); c.fill(); }
    else if (q.kind === 'spark') { c.fillStyle = `rgba(255,230,120,${k})`; c.fillRect(q.x, q.y, 0.25, 0.25); }
    else if (q.kind === 'paint') { c.globalAlpha = k; c.fillStyle = q.col; c.beginPath(); c.arc(q.x, q.y, 0.35 + (1 - k) * 0.5, 0, TAU); c.fill(); c.globalAlpha = 1; }
    else if (q.kind === 'star') { c.fillStyle = `rgba(255,255,120,${k})`; c.font = 'bold 1px sans-serif'; c.fillText('★', q.x, q.y); }
  }
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

// ---- dakborden (pictogram + naam; generiek, geen echte logo's) ----
function drawSigns(c, b, R) {
  const rc = centroid(R); const n = b.signs.length;
  const h = clamp(Math.sqrt(b.area) * 0.26, 2.4, 5.5);
  c.save(); c.textBaseline = 'middle';
  b.signs.forEach((p, i) => {
    const y = rc[1] + (i - (n - 1) / 2) * h * 1.3;
    c.font = `bold ${h * 0.5}px "Arial Black", Arial, sans-serif`;
    const tw = c.measureText(p.name).width; const w = h * 1.15 + tw + h * 0.35; const x = rc[0] - w / 2;
    c.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(c, x + h * 0.12, y - h / 2 + h * 0.15, w, h, h * 0.25); c.fill();
    c.fillStyle = p.col; roundRect(c, x, y - h / 2, w, h, h * 0.25); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = h * 0.07; c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x + h * 0.55, y, h * 0.4, 0, TAU); c.fill();
    c.font = `${h * 0.52}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`; c.textAlign = 'center'; c.fillText(p.icon, x + h * 0.55, y + h * 0.04);
    c.font = `bold ${h * 0.5}px "Arial Black", Arial, sans-serif`; c.textAlign = 'left'; c.fillStyle = '#fff'; c.fillText(p.name, x + h * 1.1, y + h * 0.03);
  });
  c.restore();
}
function drawGroundPois(c) {
  for (const p of groundPois) {
    c.save(); c.translate(p.x, p.y);
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(0.4, 0.5, 2.2, 1.2, 0, 0, TAU); c.fill();
    c.fillStyle = p.col; c.beginPath(); c.arc(0, -1.5, 2.1, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.25; c.stroke();
    c.font = '2.2px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.icon, 0, -1.4);
    c.font = 'bold 1.6px Arial, sans-serif'; c.lineWidth = 0.4; c.strokeStyle = '#000'; c.strokeText(p.name, 0, 1.8); c.fillStyle = '#fff'; c.fillText(p.name, 0, 1.8);
    c.restore();
  }
}
function drawPitch(c) {
  c.save(); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.18;
  c.beginPath(); PITCH.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.stroke();
  const m1 = [(PITCH[1][0] + PITCH[2][0]) / 2, (PITCH[1][1] + PITCH[2][1]) / 2], m2 = [(PITCH[3][0] + PITCH[0][0]) / 2, (PITCH[3][1] + PITCH[0][1]) / 2];
  c.beginPath(); c.moveTo(m1[0], m1[1]); c.lineTo(m2[0], m2[1]); c.stroke();
  c.beginPath(); c.arc(PITCH_C[0], PITCH_C[1], 9.15, 0, TAU); c.stroke();
  for (const g of GOALS) {
    // strafschopgebied 40.3 x 16.5 m
    const a = 20.15, d = 16.5; c.beginPath();
    c.moveTo(g.x + g.ux * a, g.y + g.uy * a); c.lineTo(g.x + g.ux * a - g.nx * d, g.y + g.uy * a - g.ny * d);
    c.lineTo(g.x - g.ux * a - g.nx * d, g.y - g.uy * a - g.ny * d); c.lineTo(g.x - g.ux * a, g.y - g.uy * a); c.stroke();
    // doel 7.32 m
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath();
    c.moveTo(g.x + g.ux * 3.66, g.y + g.uy * 3.66); c.lineTo(g.x + g.ux * 3.66 + g.nx * 2, g.y + g.uy * 3.66 + g.ny * 2);
    c.lineTo(g.x - g.ux * 3.66 + g.nx * 2, g.y - g.uy * 3.66 + g.ny * 2); c.lineTo(g.x - g.ux * 3.66, g.y - g.uy * 3.66); c.closePath(); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 0.35; c.stroke(); c.lineWidth = 0.18; c.strokeStyle = 'rgba(255,255,255,0.85)';
  }
  c.restore();
}
function drawBall(c) {
  if (ball.reset > 0) return;
  c.save(); c.translate(ball.x, ball.y);
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(0.25, 0.3, ball.r, 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, ball.r, 0, TAU); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 0.08; c.stroke();
  c.rotate(ball.spin); c.fillStyle = '#222';
  for (let i = 0; i < 5; i++) { const a = i * TAU / 5; c.beginPath(); c.arc(Math.cos(a) * ball.r * 0.6, Math.sin(a) * ball.r * 0.6, ball.r * 0.2, 0, TAU); c.fill(); }
  c.beginPath(); c.arc(0, 0, ball.r * 0.22, 0, TAU); c.fill();
  c.restore();
}
function drawBus(c, car) {
  c.save(); c.translate(car.x, car.y); c.rotate(car.a);
  const L = car.len / 2, Wd = car.wid / 2;
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-L + 0.3, -Wd + 0.4, car.len, car.wid);
  c.fillStyle = car.hp <= 0 ? '#2b2522' : '#f4f6f6'; roundRect(c, -L, -Wd, car.len, car.wid, 0.5); c.fill();
  c.fillStyle = '#1e8449'; c.fillRect(-L + 0.2, -Wd, car.len - 0.4, 0.28); c.fillRect(-L + 0.2, Wd - 0.28, car.len - 0.4, 0.28);
  c.fillStyle = 'rgba(20,30,45,0.85)'; roundRect(c, L - 1.1, -Wd + 0.25, 0.8, car.wid - 0.5, 0.2); c.fill();
  c.fillStyle = '#c8cfd2'; c.fillRect(-1.6, -0.6, 2.2, 1.2);
  c.fillStyle = '#1e8449'; c.font = 'bold 1.1px "Arial Black", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(car.label || 'BUS', -0.4, 0.05);
  c.fillStyle = car.brake ? '#ff2020' : '#8a1010'; c.fillRect(-L, -Wd + 0.2, 0.16, 0.5); c.fillRect(-L, Wd - 0.7, 0.16, 0.5);
  c.fillStyle = '#fff6c8'; c.fillRect(L - 0.18, -Wd + 0.2, 0.18, 0.45); c.fillRect(L - 0.18, Wd - 0.65, 0.18, 0.45);
  c.restore();
}

function render() {
  const c = ctx; const z = camera.z;
  const sx = shake ? rand(-1, 1) * shake * 0.8 : 0, sy = shake ? rand(-1, 1) * shake * 0.8 : 0;
  const cx = camera.x + sx, cy = camera.y + sy;
  worldTransform(c, z, cx, cy);
  const hw = VW / 2 / z, hh = VH / 2 / z; const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
  drawGround(c, z);
  // missiedoel
  drawPitch(c); drawGroundPois(c); drawGarageFrenzy(c);
  const MT = missionTarget();
  if (MT) { const t = MT; const pr = (t.r || 8) + Math.sin(time * 4) * 1.5; c.strokeStyle = '#ffd400'; c.lineWidth = 1.2; c.beginPath(); c.arc(t.x, t.y, pr, 0, TAU); c.stroke(); c.fillStyle = 'rgba(255,212,0,0.18)'; c.fill(); }
  for (const p of peds) drawPed(c, p, false);
  for (const car of cars) drawCar(c, car);
  drawBall(c);
  if (!player.car) drawPed(c, player, true);
  drawParticles(c);
  for (const sh of shots) { c.strokeStyle = `rgba(255,230,120,${sh.t / 0.12})`; c.lineWidth = 0.12; c.beginPath(); c.moveTo(sh.x1, sh.y1); c.lineTo(sh.x2, sh.y2); c.stroke(); }
  for (const bl of blasts) { const k = 1 - bl.t / 0.8; c.strokeStyle = `rgba(255,${140 + 100 * (1 - k)},40,${1 - k})`; c.lineWidth = 1.2; c.beginPath(); c.arc(bl.x, bl.y, 2 + k * 12, 0, TAU); c.stroke(); c.fillStyle = `rgba(255,200,80,${0.5 * (1 - k)})`; c.fill(); }
  const H = Math.max(hw, hh) * 1.35;
  drawTrees(c, x0 - 10, y0 - 10, x1 + 10, y1 + 10, H);
  drawBuildings(c, x0, y0, x1, y1, H);
  // speler-omtrek boven gebouwen (zichtbaar achter daken)
  c.save(); c.globalAlpha = 0.35; if (player.car) drawCar(c, player.car); else drawPed(c, player, true); c.restore();
  // pijl naar doel
  if (MT) {
    const t = MT; const d = hypot(t.x - player.x, t.y - player.y);
    if (d > 25) { const a = Math.atan2(t.y - player.y, t.x - player.x); c.save(); c.translate(player.x + Math.cos(a) * 7, player.y + Math.sin(a) * 7); c.rotate(a); c.fillStyle = '#ffd400'; c.strokeStyle = '#000'; c.lineWidth = 0.25; c.beginPath(); c.moveTo(2, 0); c.lineTo(-1.2, 1.2); c.lineTo(-0.5, 0); c.lineTo(-1.2, -1.2); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  }
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawHUD(c);
  if (showMap) drawBigMap(c);
}

// ---- HUD ----
function txt(c, s, x, y, size, col, align = 'left', stroke = true) {
  c.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = Math.max(3, size / 6); c.strokeStyle = '#000'; c.strokeText(s, x, y); }
  c.fillStyle = col; c.fillText(s, x, y);
}
function drawHUD(c) {
  const s = Math.min(VW, VH) / 800;
  // geld
  txt(c, '€ ' + player.money.toLocaleString('nl-BE'), VW - 20 * s, 34 * s, 34 * s, '#7CFC00', 'right');
  // sterren
  for (let i = 0; i < 5; i++) txt(c, '★', VW - 20 * s - i * 30 * s, 76 * s, 28 * s, i < player.wanted ? (Math.floor(time * 3) % 2 ? '#ffd400' : '#fff') : 'rgba(255,255,255,0.18)', 'right', i < player.wanted);
  // missie
  const MT = missionTarget();
  if (MT) {
    txt(c, Math.max(0, Math.ceil(mission.t)) + ' s', VW / 2, 34 * s, 34 * s, mission.t < 10 ? '#ff5555' : '#ffd400', 'center');
    txt(c, mission.m.t + '  (' + (mission.step + 1) + '/' + mission.m.s.length + ')', VW / 2, 68 * s, 15 * s, '#ffd400', 'center');
    txt(c, '→ ' + MT.name, VW / 2, 90 * s, 18 * s, '#fff', 'center');
    txt(c, Math.round(hypot(MT.x - player.x, MT.y - player.y)) + ' m', VW / 2, 112 * s, 15 * s, '#ddd', 'center');
  }
  if (FRENZY.active) { const y0 = MT ? 140 : 40; txt(c, 'VERNIELZUCHT  ' + FRENZY.got + ' / ' + FRENZY.need, VW / 2, y0 * s, 22 * s, '#ff9f1a', 'center'); txt(c, Math.max(0, Math.ceil(FRENZY.t)) + ' s', VW / 2, (y0 + 26) * s, 20 * s, FRENZY.t < 10 ? '#ff5555' : '#fff', 'center'); }
  txt(c, (player.car ? '📻 ' + STATIONS[station].name + '  (R)' : '') , VW - 20 * s, 104 * s, 12 * s, 'rgba(255,255,255,0.7)', 'right', false);
  // snelheid
  if (player.car) { const kmh = Math.round(hypot(player.car.vx, player.car.vy) * 3.6); txt(c, kmh + ' km/u  ' + (player.car.gear + 1) + 'e', VW - 20 * s, VH - 30 * s, 26 * s, '#fff', 'right'); const hp = clamp(player.car.hp, 0, 100); c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(VW - 160 * s, VH - 70 * s, 140 * s, 10 * s); c.fillStyle = hp > 50 ? '#2ecc71' : hp > 25 ? '#f39c12' : '#e74c3c'; c.fillRect(VW - 160 * s, VH - 70 * s, 140 * s * hp / 100, 10 * s); }
  // straatnaam
  if (streetShown > 0 && streetName) { c.globalAlpha = clamp(streetShown, 0, 1); txt(c, streetName, VW / 2, VH - 60 * s, 30 * s, '#fff', 'center'); c.globalAlpha = 1; }
  // berichten
  if (msgT > 0) { msgT -= 1 / 60; c.globalAlpha = clamp(msgT * 2, 0, 1); wrapText(c, msgText, VW / 2, VH * 0.2 + 20 * s, VW * 0.7, 20 * s); c.globalAlpha = 1; }
  if (bigT > 0) { bigT -= 1 / 60; c.globalAlpha = clamp(bigT * 2, 0, 1); txt(c, bigText, VW / 2, VH * 0.42, 60 * s, bigCol, 'center'); c.globalAlpha = 1; }
  if (!player.car || player.hp < 100) { const w = 140 * s; c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(VW - 20 * s - w, 92 * s, w, 9 * s); c.fillStyle = player.hp > 50 ? '#e74c3c' : '#ff2d2d'; c.fillRect(VW - 20 * s - w, 92 * s, w * Math.max(0, player.hp) / 100, 9 * s); txt(c, '♥', VW - 26 * s - w, 97 * s, 14 * s, '#ff5c5c', 'right', false); }
  if (player.car && player.car.burn > 0) txt(c, '🔥 Ontploffing over ' + Math.ceil(player.car.burn) + ' s: stap uit (E)!', VW / 2, VH * 0.32, 24 * s, Math.floor(time * 4) % 2 ? '#ff5c00' : '#ffd400', 'center');
  drawRadar(c, s);
  if (showHelp) {
    const lines = ['BESTURING', 'Pijltjes / WASD : rijden of lopen', 'Shift : sprinten   Spatie : handrem', 'E of F : in/uit auto (ook kapen)', 'Q : claxon   R : zender (StuBru, Radio 1, MNM)   N : geluid', 'Spuiterij P+R Hekers: € 100, sterren weg', 'M : kaart   P : pauze   H : hulp verbergen'];
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(16 * s, 16 * s, 430 * s, (lines.length * 22 + 14) * s);
    lines.forEach((l, i) => txt(c, l, 26 * s, (32 + i * 22) * s, (i ? 13 : 16) * s, i ? '#eee' : '#ffd400', 'left', false));
  }
  if (paused) txt(c, 'PAUZE', VW / 2, VH / 2, 70 * s, '#fff', 'center');
  if (over) {
    c.fillStyle = `rgba(60,0,0,${Math.min(0.6, overT * 0.6)})`; c.fillRect(0, 0, VW, VH);
    txt(c, 'GAME OVER', VW / 2, VH * 0.38, 90 * s, '#ff3030', 'center');
    txt(c, overReason, VW / 2, VH * 0.5, 26 * s, '#fff', 'center');
    txt(c, 'Geld: € ' + player.money.toLocaleString('nl-BE') + '   ·   Missies: ' + mission.done, VW / 2, VH * 0.57, 20 * s, '#7CFC00', 'center');
    if (overT > 1.5) txt(c, 'Druk op Enter (of tik) om opnieuw te beginnen', VW / 2, VH * 0.68, 20 * s, Math.floor(time * 2) % 2 ? '#ffd400' : '#fff', 'center');
  }
  if (touch.active) { for (const b of touchButtons()) { c.fillStyle = touch.btn.has(b.k) ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.2)'; c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill(); txt(c, b.label, b.x, b.y, b.r * 0.45, '#fff', 'center'); } if (touch.id !== null) { c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 3; c.beginPath(); c.arc(touch.ox, touch.oy, Math.min(VW, VH) * 0.12, 0, TAU); c.stroke(); } }
  txt(c, '© OpenStreetMap-bijdragers', 8, VH - 10, 10, 'rgba(255,255,255,0.7)', 'left', false);
}
function wrapText(c, s, x, y, maxW, size) {
  c.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`;
  const words = s.split(' '); let line = '', ly = y;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { txt(c, line, x, ly, size, '#fff', 'center'); line = w; ly += size * 1.3; } else line = t; }
  if (line) txt(c, line, x, ly, size, '#fff', 'center');
}
function drawRadar(c, s) {
  const R = 95 * s, cxr = 20 * s + R, cyr = VH - 20 * s - R - (touch.active ? 0 : 0);
  const rx = touch.active ? VW / 2 : cxr, ry = touch.active ? 20 * s + R : cyr;
  const sc = (player.car ? 0.42 : 0.6) * s;
  c.save(); c.beginPath(); c.arc(rx, ry, R, 0, TAU); c.fillStyle = 'rgba(40,70,35,0.85)'; c.fill(); c.clip();
  c.setTransform(sc * DPR, 0, 0, sc * DPR, (rx - player.x * sc) * DPR, (ry - player.y * sc) * DPR);
  c.fillStyle = 'rgba(160,150,140,0.55)'; c.fill(allBuildingsPath);
  c.lineCap = 'round'; c.strokeStyle = '#3b6ea5'; c.lineWidth = 36; c.stroke(riverPath);
  for (const t of ROAD_ORDER) { c.strokeStyle = ROAD_STYLE[t].ai ? '#e8e4d8' : 'rgba(220,210,190,0.5)'; c.lineWidth = Math.max(ROAD_STYLE[t].w, 3); c.stroke(roadPaths[t]); }
  c.strokeStyle = '#c9c3b5'; c.lineWidth = 11; c.stroke(roadPaths.motorway);
  for (const car of cars) if (car.mode === 'police') { c.fillStyle = Math.floor(time * 4) % 2 ? '#ff3030' : '#2f6bff'; c.beginPath(); c.arc(car.x, car.y, 6 / sc * s, 0, TAU); c.fill(); }
  c.fillStyle = '#00b894'; c.beginPath(); c.arc(GARAGE.x, GARAGE.y, 7 / sc * s, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2 / sc * s; c.stroke();
  if (!FRENZY.active && FRENZY.cool <= 0) { c.fillStyle = '#ff3b00'; c.beginPath(); c.arc(FRENZY.x, FRENZY.y, 7 / sc * s, 0, TAU); c.fill(); c.stroke(); }
  c.fillStyle = '#ff9f1a'; for (const p of FRENZY.props) if (!p.hit) { c.beginPath(); c.arc(p.x, p.y, 4 / sc * s, 0, TAU); c.fill(); }
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  const MT = missionTarget();
  if (MT) {
    const t = MT; let dx = (t.x - player.x) * sc, dy = (t.y - player.y) * sc; const d = hypot(dx, dy);
    if (d > R - 8 * s) { dx = dx / d * (R - 8 * s); dy = dy / d * (R - 8 * s); }
    c.fillStyle = '#ffd400'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(rx + dx, ry + dy, 7 * s, 0, TAU); c.fill(); c.stroke();
  }
  c.save(); c.translate(rx, ry); c.rotate(player.car ? player.car.a : player.a); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(9 * s, 0); c.lineTo(-6 * s, 6 * s); c.lineTo(-3 * s, 0); c.lineTo(-6 * s, -6 * s); c.closePath(); c.fill(); c.restore();
  c.restore();
  c.strokeStyle = 'rgba(0,0,0,0.8)'; c.lineWidth = 4 * s; c.beginPath(); c.arc(rx, ry, R, 0, TAU); c.stroke();
  txt(c, 'N', rx, ry - R + 12 * s, 13 * s, '#fff', 'center');
}
function drawBigMap(c) {
  const pad = 40, w = VW - pad * 2, h = VH - pad * 2;
  const sc = Math.min(w / (WORLD.x1 - WORLD.x0), h / (WORLD.y1 - WORLD.y0));
  const ox = VW / 2 - (WORLD.x0 + WORLD.x1) / 2 * sc, oy = VH / 2 - (WORLD.y0 + WORLD.y1) / 2 * sc;
  c.fillStyle = 'rgba(0,0,0,0.75)'; c.fillRect(0, 0, VW, VH);
  c.save(); c.setTransform(sc * DPR, 0, 0, sc * DPR, ox * DPR, oy * DPR);
  c.beginPath(); c.rect(WORLD.x0, WORLD.y0, WORLD.x1 - WORLD.x0, WORLD.y1 - WORLD.y0); c.clip();
  c.fillStyle = '#4c6e3d'; c.fillRect(WORLD.x0, WORLD.y0, WORLD.x1 - WORLD.x0, WORLD.y1 - WORLD.y0);
  for (const a of areaPaths) { c.fillStyle = a.col; c.fill(a.p); }
  c.lineCap = 'round'; c.strokeStyle = '#3b6ea5'; c.lineWidth = 36; c.stroke(riverPath);
  c.fillStyle = '#9a8f85'; c.fill(allBuildingsPath);
  for (const t of ROAD_ORDER) { c.strokeStyle = ROAD_STYLE[t].ai ? '#f2eee2' : 'rgba(230,220,200,0.6)'; c.lineWidth = Math.max(ROAD_STYLE[t].w, 2.5); c.stroke(roadPaths[t]); }
  c.strokeStyle = '#d0cabb'; c.lineWidth = 11; c.stroke(roadPaths.motorway);
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  const W2S = (x, y) => [ox + x * sc, oy + y * sc];
  const MT = missionTarget();
  for (const k of Object.keys(POIS)) { const p = POIS[k]; const [x, y] = W2S(p.x, p.y); c.fillStyle = p.col; c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); c.font = '10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.icon, x, y + 1); if (sc * 1000 > 450) { c.font = '9px sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(p.name, x + 10, y); } }
  for (const [o, ic, nm] of [[GARAGE, '🎨', 'Spuiterij (P+R Hekers)'], [FRENZY, '💥', 'Frenzy']]) { const [x, y] = W2S(o.x, o.y); c.fillStyle = '#ff3b00'; c.beginPath(); c.arc(x, y, 9, 0, TAU); c.fill(); c.font = '11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ic, x, y + 1); txt(c, nm, x + 12, y, 11, '#fff', 'left'); }
  if (MT) { const [x, y] = W2S(MT.x, MT.y); c.strokeStyle = '#ffd400'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 12 + Math.sin(time * 5) * 2, 0, TAU); c.stroke(); }
  // straatnamen
  const seen = new Set();
  for (const r of roads) { if (!r.name || seen.has(r.name) || !r.st.ai) continue; seen.add(r.name); const m = r.pts[Math.floor(r.pts.length / 2)]; const [x, y] = W2S(m[0], m[1]); txt(c, r.name, x, y, 10, '#ffeeaa', 'center'); }
  const [px, py] = W2S(player.x, player.y); c.fillStyle = '#ff3b30'; c.beginPath(); c.arc(px, py, 7, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
  txt(c, 'KAART — Zwijnaarde  (M om te sluiten)', VW / 2, 24, 18, '#ffd400', 'center');
  c.restore();
}

// ======================= start =======================
spawnPlayer(); camera.x = player.x; camera.y = player.y;
const startEl = document.getElementById('start');
function begin() { Snd.init(); if (started) return; started = true; pressed.clear(); keys.clear(); startEl.style.display = 'none'; message('Welkom in Zwijnaarde! Je staat in de Zandvoordestraat. Spring in de oranje auto (E).', 6); streetName = ''; }
startEl.addEventListener('click', begin); startEl.addEventListener('touchend', (e) => { e.preventDefault(); begin(); });
window.addEventListener('keydown', (e) => { if (!started && (e.code === 'Enter' || e.code === 'Space')) { begin(); setTimeout(() => pressed.clear(), 0); } });

let last = performance.now();
function frame(now) {
  let dt = (now - last) / 1000; last = now; dt = Math.min(dt, 0.05);
  update(dt); render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// debug/test-hook
window.__zgta = { gameOver, explode, shots, get over() { return over; }, STATIONS, radioEl, QD_MISSION, GARAGE, FRENZY, startFrenzy, player, cars, peds, POIS, ball, missionTarget, MISSIONS, GOALS, carGraph, pedGraph, buildings, roads, mission, begin, START, enterCar, keys };
})();
