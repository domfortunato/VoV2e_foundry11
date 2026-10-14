/**
 * Battle Scenes from Section (foundry-system-index.csv row of that name) - the generator, chunk 1 of the build plan
 * (RULED 2026-10-14, Matt): a Landscape's battle map - its features, cliffs, liquid, walls and terrain walls - from a
 * seed and the settings ruled for that Landscape in the Battle Scene Lab.
 *
 * Copied from tools/battle-lab/battle-lab.html, which stays where a look is worked out with Matt; nothing here offers
 * the painted look the lab dropped (2026-10-13). tools/test-battle-layout.mjs runs the lab's own page beside this
 * file and fails on any difference, so a change made in the lab has to be made here too. Pure: no Foundry, no DOM.
 */

// ---------- seeded randomness ----------
function xmur3(s){ let h = 1779033703 ^ s.length; for(let i = 0; i < s.length; i++){ h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; }; }
function mulberry32(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rngOf = s => mulberry32(xmur3(String(s))());
function makeNoise(seed){
  const r = rngOf(seed), P = new Uint16Array(512), V = new Float32Array(256);
  for(let i = 0; i < 256; i++){ P[i] = i; V[i] = r() * 2 - 1; }
  for(let i = 255; i > 0; i--){ const j = Math.floor(r() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
  for(let i = 0; i < 256; i++) P[i + 256] = P[i];
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const a = V[P[P[X] + Y]], b = V[P[P[X + 1] + Y]], c = V[P[P[X] + Y + 1]], d = V[P[P[X + 1] + Y + 1]];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, o = 4) => { let s = 0, a = .5, f = 1, t = 0; for(let i = 0; i < o; i++){ s += a * n(x * f, y * f); t += a; a *= .5; f *= 2.03; } return s / t; };
  return { n, fbm };
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- geometry ----------
const SQ3 = Math.sqrt(3), HR = 1 / SQ3;   // one unit = one hex across (Foundry's grid size); HR = the hex's corner radius
// Foundry's odd-row hex grid (HEXODDR), as region-scene.js measured it: the even rows sit half a hex right.
const hexCentre = (c, R) => ({ x: c + .5 + (R % 2 === 0 ? .5 : 0), y: HR + R * SQ3 / 2 });
function hexCorners(x, y){ const p = []; for(let i = 0; i < 6; i++){ const a = Math.PI / 180 * (60 * i - 30); p.push([x + HR * Math.cos(a), y + HR * Math.sin(a)]); } return p; }
function distSeg(px, py, ax, ay, bx, by){ const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function distPoly(px, py, pts){ let m = 1e9; for(let i = 1; i < pts.length; i++){ const d = distSeg(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); if(d < m) m = d; } return m; }
function inPoly(x, y, p){ let c = false; for(let i = 0, j = p.length - 1; i < p.length; j = i++){ if(((p[i][1] > y) !== (p[j][1] > y)) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; } return c; }
function hull(pts){
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for(const p of P){ while(lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for(let i = P.length - 1; i >= 0; i--){ const p = P[i]; while(up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function segX(a, b, c, d){
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
function simplify(pts, tol){
  if(pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while(st.length){
    const [a, b] = st.pop(); let m = -1, mi = -1;
    for(let i = a + 1; i < b; i++){ const d = distSeg(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]); if(d > m){ m = d; mi = i; } }
    if(m > tol){ keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyClosed(poly, tol){
  // split at the point farthest from the first, so both halves keep their ends
  let fi = 0, fd = -1; for(let i = 1; i < poly.length; i++){ const d = Math.hypot(poly[i][0] - poly[0][0], poly[i][1] - poly[0][1]); if(d > fd){ fd = d; fi = i; } }
  const a = simplify(poly.slice(0, fi + 1), tol), b = simplify(poly.slice(fi).concat([poly[0]]), tol);
  return a.slice(0, -1).concat(b.slice(0, -1));
}
// Marching squares on a field, positive inside; returns polylines (closed ones repeat their first point).
function contours(fn, Wu, Hu, h){
  const nx = Math.ceil(Wu / h) + 1, ny = Math.ceil(Hu / h) + 1, v = new Float32Array(nx * ny);
  for(let j = 0; j < ny; j++) for(let i = 0; i < nx; i++) v[j * nx + i] = fn(Math.min(i * h, Wu), Math.min(j * h, Hu));
  const at = (i, j) => v[j * nx + i], P = new Map(), adj = new Map();
  const pt = (k, ax, ay, bx, by, va, vb) => { if(!P.has(k)){ const t = va / (va - vb); P.set(k, [Math.min(Wu, ax + (bx - ax) * t), Math.min(Hu, ay + (by - ay) * t)]); } return k; };
  const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  for(let j = 0; j < ny - 1; j++) for(let i = 0; i < nx - 1; i++){
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const idx = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
    if(idx === 0 || idx === 15) continue;
    const x0 = i * h, y0 = j * h, x1 = x0 + h, y1 = y0 + h;
    const T = () => pt(`h${i},${j}`, x0, y0, x1, y0, a, b), Rr = () => pt(`v${i + 1},${j}`, x1, y0, x1, y1, b, c);
    const B = () => pt(`h${i},${j + 1}`, x1, y1, x0, y1, c, d), Lf = () => pt(`v${i},${j}`, x0, y1, x0, y0, d, a);
    switch(idx){
      case 1: case 14: link(Lf(), B()); break;
      case 2: case 13: link(B(), Rr()); break;
      case 3: case 12: link(Lf(), Rr()); break;
      case 4: case 11: link(T(), Rr()); break;
      case 6: case 9: link(T(), B()); break;
      case 7: case 8: link(T(), Lf()); break;
      case 5: link(T(), Rr()); link(Lf(), B()); break;
      case 10: link(T(), Lf()); link(B(), Rr()); break;
    }
  }
  const used = new Set(), lines = [];
  const walk = start => {
    const out = [start]; used.add(start); let cur = start;
    for(;;){ const nx2 = (adj.get(cur) || []).find(k => !used.has(k)); if(!nx2) break; used.add(nx2); out.push(nx2); cur = nx2; }
    return out;
  };
  for(const [k, l] of adj) if(l.length === 1 && !used.has(k)) lines.push(walk(k).map(q => P.get(q)));
  for(const k of adj.keys()) if(!used.has(k)){ const w = walk(k).map(q => P.get(q)); w.push(w[0]); lines.push(w); }
  return lines;
}

// ---------- the Landscapes: what each gives (a proposal, the book describes none) ----------

const LS = {
  "Featureless Sands": { g: "#d8b67e", rock: "#b88a58", relief: .25, rs: 5, dunes: true,
    about: "Dunes drawn as ground height, like a topographic map: pale crests that fall away gradually and fade out at their ends. A little gravel, the odd lone rock or mound. Nothing here is a wall.",
    build: B => { B.stones(B.cnt(14, 24), .04, .09); B.scatter("boulder", B.cnt(0, 2), .35, .6); } },
  "Salt Pan": { g: "#e6e1d6", rock: "#cdc4b3", relief: .15,
    about: "Flat white crust broken into raised plates, a few salt mounds. Wide open sight lines.",
    build: B => { B.cracks(1.35, "salt"); B.scatter("boulder", B.cnt(1, 4), .3, .7, { col: "#f1eee6" }); B.stones(B.cnt(5, 10), .04, .08, { col: "#f4f1ea" }); } },
  "Rocky Plain": { g: "#b38a62", rock: "#8d6f55", relief: .5,
    about: "Hard ground littered with stones and rocks of every size, the biggest with a crest you cannot see past, though any can be climbed; dry scrub.",
    build: B => { B.stones(B.cnt(60, 90), .04, .12); B.rocks(B.cnt(8, 14)); B.scrub(B.cnt(4, 8)); } },
  "Dried-Up Lake": { g: "#c9a87b", rock: "#9b7d5c", relief: .12, bowl: true,
    about: "A shallow, slightly uneven bowl of cracked mud plates, lowest toward the middle. A few stones and rocks. Open and exposed.",
    build: B => { B.cracks(.6, "mud"); B.stones(B.cnt(6, 10), .04, .09); B.scatter("boulder", B.cnt(1, 3), .3, .6); } },
  "Dried-Up River": { g: "#bf9a6a", rock: "#8c6e52", bed: "#dcc59e", relief: .45,
    about: "A dry riverbed crosses the map between the two sides: cracked mud like a dried-up lake's, gravel, boulders left by old floods.",
    build: B => { B.river("bed", B.rr(2.2, 3.4)); B.cracks(.6, "mud", "bed"); B.stones(B.cnt(50, 80), .04, .11, { inBed: true }); B.scatter("boulder", B.cnt(3, 6), .3, .8, { inBed: true }); B.scatter("boulder", B.cnt(2, 4), .3, .7); B.scrub(B.cnt(4, 8)); } },
  "Towering Monoliths": { g: "#b99d77", rock: "#7d6f66", relief: .4,
    about: "Standing stones a hex or two across, each a wall; one in four has fallen, lying broken in pieces you can climb over. Good cover, broken sight lines.",
    build: B => { B.monoliths(B.cnt(6, 12), .4, .85); B.stones(B.cnt(20, 30), .04, .1); B.scatter("boulder", B.cnt(2, 4), .3, .6); } },
  "Mesas": { g: "#c27b4f", rock: "#a35a3a", relief: .35,
    about: "Two or three flat-topped mesas, walled like a canyon with a lip line a hex in from the edge, each with a terraced spur or two to climb; fallen rock at their feet.",
    build: B => { B.blobs(B.ri(2, 3), 2.4, 4.4, .35); B.mesaSpurs(); B.talus(B.cnt(10, 16), .25, .7); B.stones(B.cnt(20, 30), .04, .1); } },
  "Hills": { g: "#a89b5e", rock: "#7d7346", relief: 1, rs: 4,
    about: "Rolling slopes shown by light and shade, scrub and stones. Picture only: the slopes give no walls.",
    build: B => { B.stones(B.cnt(15, 25), .04, .1); B.scrub(B.cnt(12, 20)); B.scatter("boulder", B.cnt(2, 4), .3, .7); } },
  "Lone Mountain": { g: "#a08e7e", rock: "#7b6c62", relief: .6,
    about: "The mountain's flank fills one side of the map, walled with a lip line a hex up it, a scree pile or two heaped at its foot to climb; fallen rock below.",
    build: B => { B.edge("top", B.Hu * .32, .6, .18); B.screes(); B.talus(B.cnt(10, 16), .25, .8); B.stones(B.cnt(25, 40), .04, .1); } },
  "Toxic Lake": { g: "#9a9160", rock: "#6f6a48", relief: .25, toxic: true,
    about: "A toxic lake along one edge and smaller pools, ringed with crust. A hazard, not a wall.",
    build: B => { B.lake("bottom", B.Hu * .28); B.pools(B.cnt(2, 4), .6, 1.5); B.stones(B.cnt(15, 25), .04, .09); B.scrub(B.cnt(3, 6), "#b58d62"); } },
  "Toxic River": { g: "#a39a68", rock: "#6f6a48", bed: "#8c8456", relief: .35, toxic: true,
    about: "A toxic river crosses the map, sometimes forking so the ground is split three ways. Large stones stand up out of the flow. Crossing means wading the hazard or hopping the stones.",
    build: B => { B.river("liquid", B.rr(1.9, 2.8)); B.fork(B.o.forkChance / 100); B.crossing(B.o.crossingChance / 100); B.crossing(B.o.forkCrossingChance / 100, true); B.islands(B.o.islands); B.stones(B.cnt(20, 35), .04, .1); B.scatter("boulder", B.cnt(2, 5), .3, .7); B.scrub(B.cnt(4, 7), "#b58d62"); } },
  "Fungal Forest": { g: "#6d5b62", rock: "#4f4048", relief: .35, feats: ["#c66aa0", "#d48bb8", "#9a5fc0", "#e0a07a"],
    about: "Clusters of giant caps. The largest are walls you cannot see past; the small ones are cover only. Spores drift.",
    build: B => { B.clusters("fungus", B.cnt(4, 7), 4, 9, .22, 1.25, 2.6); B.colonies(B.cnt(5, 10)); B.spores(B.cnt(80, 120)); B.stones(B.cnt(6, 10), .04, .08); } },
  "Crystal Growths": { g: "#a69cb2", rock: "#7b7090", relief: .35, feats: ["#b9a2ff", "#8fd6e8", "#e5a8f0"],
    about: "Crystal clusters laid out along the hidden lines of a fractal - a crossed line, a Koch or Sierpinski triangle, a flake, a dendrite or an H-tree - large at its heart, smaller toward its tips. Small shards scattered between.",
    build: B => { B.formations(B.cnt(3, 6), 1, 2); B.scatter("crystal", B.cnt(8, 14), .18, .35); B.stones(B.cnt(12, 20), .04, .08); } },
  "Windswept Plateau": { g: "#aaa48f", rock: "#7d786a", relief: .3, drop: true,
    about: "High flat rock streaked by wind from any quarter, ending at a drop along one edge, any edge.",
    // the drop falls away along any of the four edges (Matt, 2026-10-13)
    // ...and takes a quarter to a third of the map, whatever the cliff-and-rock setting, its edge swaying about a hex (Matt, 2026-10-13)
    build: B => { const R2 = rngOf(B.o.seed + "|drop"), side = ["top", "bottom", "left", "right"][Math.floor(R2() * 4)], share = .25 + R2() * .08;
      // bigger, slower lobes where the cliff face shows - east, west and south; north stays tight (Matt, 2026-10-13)
      const ew = side === "left" || side === "right";
      B.edge(side, (side === "top" || side === "bottom" ? B.Hu : B.Wu) * share, .5, side === "top" ? .3 : ew ? .16 : .12, "drop", { fixed: true, wobble: side === "top" ? 1 : ew ? 5 : 2.6 });
      B.W.cliffH = B.Hu * share * .85;   // one cliff height for every drop: a south face reaches most of the way down
      B.streaks(B.cnt(60, 90)); B.stones(B.cnt(20, 30), .04, .1); B.scatter("boulder", B.cnt(2, 4), .3, .7); } },
  "Mountainous": { g: "#8e857a", rock: "#6e665f", relief: .7, slope: true,
    about: "Two or three peaks with saddles between. A trail, traced in hexes, winds round a ring high on each peak and crosses between them by rope-and-plank bridges, some of them broken; a spur climbs the tallest toward its summit. Nothing is a wall; leaving the trail is a scramble.",
    // RULED 2026-10-13 (Matt): peaks, ring trails and bridges - see peakTrails and drawBridge
    build: B => { B.peakTrails(); B.scatter("boulder", B.cnt(6, 12), .3, .8); B.stones(B.cnt(40, 70), .04, .1); } },
  "Winding Canyons": { g: "#c98b5c", rock: "#9c5e3d", relief: .3,
    about: "A canyon floor winds from one side to the other between sheer walls you cannot see over, a strip of the lip visible from below. Short, steep stairs climb out near each end. Boulders on the floor.",
    build: B => { B.canyon(B.rr(2.4, 3.4)); B.stairs(); B.scatter("boulder", B.cnt(4, 7), .3, .8); B.stones(B.cnt(25, 40), .04, .1); } },
  "Abandoned City": { g: "#928b80", rock: "#6a645c", relief: .2,
    about: "Ruined streets: one or two roads each way with sidewalks, sometimes an alley; roofless buildings lined up along them, often abutting with openings between, their broken walls walls; collapsed corners spilling debris; crates and tanks; rubble and junk.",
    build: B => { B.city(); B.stones(B.cnt(40, 60), .04, .1); B.junk(B.cnt(10, 20)); B.scrub(B.cnt(2, 5)); } },
  "Cactus Fields": { g: "#c9a46b", rock: "#97764b", relief: .4, feats: ["#5f8a4a", "#6f9a52", "#4f7a46"], rockHS: [340, 55],   // rocks pink, apart from the cacti (Matt, 2026-10-13)
    gridHSL: [160, 22, 62],   // a grid that fades over the cacti but shows on the blue (Matt, 2026-10-13); a Foundry Scene's grid colour
    about: "Stands of cactus: cover to hide in, never a wall. A few stones and rocks.",
    build: B => { B.clusters("cactus", B.cnt(6, 10), 3, 7, .18, .45, 2.2); B.stones(B.cnt(15, 25), .04, .09); B.scatter("boulder", B.cnt(1, 3), .3, .6); } },
  "Riddled with Caves": { g: "#9e8163", rock: "#7c6048", relief: .45, rockHS: [340, 55],   // pink rock, so its edge reads apart from the yellow walls (Matt, 2026-10-13)
    about: "Rock outcrops whose edges are walls, with dark cave mouths in their sides.",
    // as many outcrops as the slider says (Matt, 2026-10-13); the old count's draw is kept so seeds keep the rest of their sequence
    build: B => { B.ri(3, 5); B.blobs(B.o.outcrops ?? 4, 1.2, 2.4, .4, "outcrop"); B.caves(); B.talus(B.cnt(6, 10), .2, .55); B.stones(B.cnt(25, 40), .04, .1); } },
  "Garbage-Strewn Wastes": { g: "#9b9070", rock: "#6d6552", relief: .3,
    about: "Heaps of ancient refuse, from mounds to great piles: a large heap has a walkable lower slope and a higher crest you cannot see across. Junk everywhere.",
    // from small mounds up to about three hexes across the radius, the small commoner (Matt, 2026-10-14)
    build: B => { B.heaps(B.cnt(5, 9)); B.junk(B.cnt(120, 200), true); B.stones(B.cnt(15, 25), .04, .09); } }
};
const LS_NAMES = Object.keys(LS);
// Each Landscape's settings as Matt ruled them in this lab; choosing the Landscape loads them.
const RULED = {
  "Featureless Sands": { date: "2026-10-13", seed: "bone-7303", density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallMin: .45, wallDetail: .1 },
  "Rocky Plain": { date: "2026-10-13", seed: "jade-9743", density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallMin: .45, wallDetail: .1 },
  "Dried-Up Lake": { date: "2026-10-13", seed: "rust-5448", density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallMin: .45, wallDetail: .1 },
  "Dried-Up River": { date: "2026-10-13", seed: "drift-2138", density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallMin: 2, wallDetail: .1 },
  "Towering Monoliths": { date: "2026-10-13", seed: "ochre-6527", density: 100, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMonolith: true, wallMin: .2, wallDetail: .1 },
  "Mesas": { date: "2026-10-13", seed: "bone-8361", density: 100, size: 100, rock: 150, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 4, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMesa: true, wallMin: .45, wallDetail: .1 },
  "Hills": { date: "2026-10-13", seed: "salt-6473", density: 100, size: 100, rock: 150, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMin: .45, wallDetail: .1 },
  "Lone Mountain": { date: "2026-10-13", seed: "glass-1875", density: 200, size: 100, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMountain: true, wallMin: .45, wallDetail: .1 },
  "Toxic Lake": { date: "2026-10-13", seed: "glass-1875", density: 200, size: 135, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 1, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMin: .45, wallDetail: .1 },
  "Toxic River": { date: "2026-10-13", seed: "glass-2910", density: 200, size: 120, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    forkChance: 50, islands: 8, crossingChance: 50, forkCrossingChance: 50,
    bands: 1, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMin: .45, wallDetail: .1 },
  "Fungal Forest": { date: "2026-10-13", seed: "jade-1272", density: 100, size: 140, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    sproutAmount: 10, fallenChance: 25, bands: 1, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallFungus: false, wallMin: .45, wallDetail: .1 },
  "Crystal Growths": { date: "2026-10-13", seed: "glass-4514", density: 100, size: 200, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 1, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallCrystal: false, wallMin: .45, wallDetail: .1 },
  "Windswept Plateau": { date: "2026-10-13", seed: "dune-8720", density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallDrop: false, wallMin: .45, wallDetail: .1 },
  "Mountainous": { date: "2026-10-13", seed: "spire-2851", density: 100, size: 100, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMountain: false, wallMin: .45, wallDetail: .1 },
  "Winding Canyons": { date: "2026-10-13", seed: "ochre-5354", density: 135, size: 100, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 4, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallCanyon: true, wallMin: .45, wallDetail: .1 },
  "Abandoned City": { date: "2026-10-13", seed: "spire-3034", density: 200, size: 130, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 3, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMin: .45, wallDetail: .1 },
  "Cactus Fields": { date: "2026-10-13", seed: "bone-1309", density: 130, size: 155, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallMin: .45, wallDetail: .1 },
  "Riddled with Caves": { date: "2026-10-14", seed: "ochre-9017", density: 200, size: 160, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    outcrops: 12, bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallOutcrop: true, wallMin: .45, wallDetail: .1 },
  "Garbage-Strewn Wastes": { date: "2026-10-14", seed: "rust-2144", density: 150, size: 160, rock: 100, relief: 100, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100, bowlDepth: 120,
    bands: 8, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallBoulder: false, wallHeap: true, wallMin: .45, wallDetail: .1 },
  "Salt Pan": { date: "2026-10-13", seed: null, density: 200, size: 200, rock: 200, relief: 50, duneHeight: 70, duneSpacing: 4, duneWidth: 200, duneLength: 100,
    bands: 7, terrainAlpha: 60, clear: "none", clearDepth: 2, wallsFrom: "all", wallMin: .45, wallDetail: .1 }
};

// ---------- settings ----------
const CTRL = [

  ["Grid", [
    { id: "cols", label: "Columns (hexes)", min: 12, max: 60, step: 1, def: 30 },
    { id: "rows", label: "Rows (hexes)", min: 8, max: 40, step: 1, def: 20 },
    { id: "hexPx", label: "Hex size in Foundry (px)", min: 50, max: 200, step: 10, def: 100 },
    { id: "units", label: "Each hex is", type: "select", opts: [["5 ft", "5 ft (the system's default)"], ["10 ft", "10 ft"], ["1.5 m", "1.5 m"], ["2 m", "2 m"]], def: "5 ft" },
    { id: "showGrid", label: "Show the grid", type: "check", def: true },
    { id: "gridAlpha", label: "Grid opacity (%)", min: 5, max: 60, step: 1, def: 20 }]],
  ["Terrain", [
    { id: "density", label: "Feature density (%)", min: 0, max: 200, step: 5, def: 100 },
    { id: "size", label: "Feature size (%)", min: 50, max: 200, step: 5, def: 100 },
    { id: "rock", label: "Cliff and rock extent (%)", min: 0, max: 200, step: 5, def: 100 },
    { id: "relief", label: "Relief (%)", min: 0, max: 100, step: 5, def: 50 },
    { id: "duneHeight", label: "Dune height (%), where there are dunes", min: 0, max: 200, step: 5, def: 100 },
    { id: "duneSpacing", label: "Dune spacing (hexes)", min: 2, max: 12, step: .5, def: 5 },
    { id: "duneWidth", label: "Dune width (%)", min: 50, max: 400, step: 10, def: 100 },
    { id: "duneLength", label: "Dune length (%)", min: 50, max: 300, step: 10, def: 100 },
    { id: "bowlDepth", label: "Lakebed depth (%), where there is a lakebed", min: 0, max: 300, step: 10, def: 100 },
    { id: "forkChance", label: "River fork chance (%), where there is a toxic river", min: 0, max: 100, step: 5, def: 50 },
    { id: "islands", label: "Stones standing in the river", min: 0, max: 12, step: 1, def: 4 },
    { id: "crossingChance", label: "Crossing chance (%): planks, a trunk or scaffolding", min: 0, max: 100, step: 5, def: 50 },
    { id: "forkCrossingChance", label: "Fork crossing chance (%), where the river forks", min: 0, max: 100, step: 5, def: 50 },
    { id: "outcrops", label: "Outcrops, where there are caves", min: 1, max: 12, step: 1, def: 4 },
    { id: "sproutAmount", label: "Little mushroom amount (%)", min: 0, max: 300, step: 10, def: 100 },
    { id: "fallenChance", label: "Fallen mushroom chance (%), largest cap in a cluster", min: 0, max: 100, step: 5, def: 25 },
    { id: "bands", label: "Relief bands, region look (0 = smooth)", min: 0, max: 8, step: 1, def: 5 },
    { id: "terrainAlpha", label: "Feature opacity, region look (%)", min: 10, max: 100, step: 5, def: 60 }]],
  ["Keep clear", [
    { id: "clear", label: "Keep clear", type: "select", opts: [["none", "Nothing"], ["edges", "Left and right edges"], ["centre", "The centre"]], def: "none" },   // RULED 2026-10-13 (Matt): nothing kept clear, the default for every Landscape
    { id: "clearDepth", label: "Clear depth (hexes)", min: 0, max: 8, step: 1, def: 2 },
    { id: "showClear", label: "Outline the kept-clear ground", type: "check", def: true }]],
  ["Walls", [
    { id: "wallsFrom", label: "Walls from", type: "select", opts: [["all", "Cliffs, buildings and large features"], ["cliffs", "Cliffs and buildings only"], ["none", "No walls"]], def: "all" },
    // which kinds of feature can be walls at all (RULED 2026-10-13, Matt: boulders never are, they can be climbed)
    { id: "wallBoulder", label: "Boulders and mounds get walls", type: "check", def: false },
    // which kinds of cliff are walls (RULED 2026-10-13, Matt: mesas are not, they are climbed for sight lines and high ground)
    { id: "wallMesa", label: "Mesa cliffs get walls", type: "check", def: false },
    { id: "wallOutcrop", label: "Rock outcrop edges get walls", type: "check", def: true },
    // RULED 2026-10-13 (Matt): nor are mountain flanks - combatants can be above and below, some fly or teleport, so the area stays visible; movement is adjudicated
    { id: "wallMountain", label: "Mountain flanks get walls", type: "check", def: false },
    { id: "wallDrop", label: "A plateau's drop gets walls", type: "check", def: false },   // RULED 2026-10-13 (Matt): not walled, a hazard
    { id: "wallCanyon", label: "Canyon walls get walls", type: "check", def: true },
    { id: "wallMonolith", label: "Monoliths get walls", type: "check", def: true },
    { id: "wallFungus", label: "Giant fungus gets walls", type: "check", def: true },
    { id: "wallCrystal", label: "Crystal clusters get walls", type: "check", def: true },
    { id: "wallHeap", label: "Refuse heaps get walls", type: "check", def: true },
    { id: "wallMin", label: "Smallest feature with walls (hex radius)", min: .2, max: 2, step: .05, def: .45 },
    { id: "wallDetail", label: "Wall simplification (hexes)", min: .02, max: .5, step: .01, def: .1 },
    { id: "showWalls", label: "Show walls", type: "check", def: true },
    { id: "showHazards", label: "Show hazard edges", type: "check", def: true },
    { id: "showPockets", label: "Show sealed pockets", type: "check", def: true }]]
];
// The look is the region map's (RULED 2026-10-13, Matt); the painted look's code is kept but nothing offers it.
const DEFAULTS = { seed: "dune-4127", landscape: "Random", look: "region" };
for(const [, list] of CTRL) for(const c of list) DEFAULTS[c.id] = c.def;
// Every Landscape ruled so far shares one set of settings, so a Landscape not yet ruled starts from them.
{ const { date, seed, ...vals } = RULED["Featureless Sands"]; Object.assign(DEFAULTS, vals); }

// ---------- generation ----------
function generate(o, opt = {}){
  const Wu = o.cols + .5, Hu = 2 * HR + (o.rows - 1) * SQ3 / 2;
  const lsName = o.landscape === "Random" ? LS_NAMES[Math.floor(rngOf(o.seed + "|ls")() * LS_NAMES.length)] : o.landscape;
  const L = LS[lsName];
  const noise = makeNoise(o.seed + "|ground"), noise2 = makeNoise(o.seed + "|mass");
  const rng = rngOf(o.seed + "|" + lsName + "|place");
  const W = { Wu, Hu, L, lsName, o, noise, noise2, rng, A: (Wu * Hu) / 500, D: o.density / 100, SZ: o.size / 100, RX: o.rock / 100,
    M: { rock: [], liquid: [], bed: [], holes: [] }, segs: [], sprouts: [], stairs: [], F: [], stones: [], scrub: [], junk: [], spores: [], caves: [], dunes: [], streaks: [], cracks: null };

  const depth = o.clear === "none" ? 0 : o.clearDepth;
  W.inClear = (x, y, pad = 0) => {
    if(!depth) return false;
    if(o.clear === "edges") return Math.min(x, Wu - x) < depth + pad;
    return Math.hypot(x - Wu / 2, y - Hu / 2) < depth + pad;
  };
  const supp = (x, y) => {
    if(!depth) return 0;
    const d = o.clear === "edges" ? Math.min(x, Wu - x) : Math.hypot(x - Wu / 2, y - Hu / 2);
    return Math.max(0, depth + .6 - d) * 2.5;
  };
  const massVal = (m, x, y) => {
    if(m.t === "blob") return m.r * (1 + m.amp * 1.6 * noise2.fbm(x * .45 + m.ph, y * .45 - m.ph, 3)) - Math.hypot(x - m.x, y - m.y);
    if(m.t === "edge"){
      const s = m.side === "top" ? y : m.side === "bottom" ? Hu - y : m.side === "left" ? x : Wu - x;
      const along = (m.side === "top" || m.side === "bottom") ? x : y;
      const nz = noise2.fbm(along * m.freq + m.ph, m.ph * .37, 3);
      return (m.wobble != null ? m.depth + m.wobble * 2.4 * (nz - m.bias) : m.depth * (1 + m.amp * 1.2 * nz)) - s;
    }
    const v = m.hw * (1 + m.amp * noise2.fbm(x * .3 + m.ph, y * .3, 3)) - distPoly(x, y, m.pts);
    return m.inv ? -v : v;
  };
  const field = list => (x, y) => { let v = -99; for(const m of list){ const q = massVal(m, x, y); if(q > v) v = q; } return v; };
  const rockRaw = field(W.M.rock), liqRaw = field(W.M.liquid);
  W.rockAt = (x, y) => W.M.rock.length ? rockRaw(x, y) - supp(x, y) : -99;
  // only the kinds of cliff that are walls
  const CLIFF_SETTING = { mesa: "wallMesa", outcrop: "wallOutcrop", mountain: "wallMountain", drop: "wallDrop", canyon: "wallCanyon" };
  const walledRock = [];
  W.wallRockAt = (x, y) => walledRock.length ? walledRaw(x, y) - supp(x, y) : -99;
  const walledRaw = field(walledRock);
  W.sortCliffs = () => { for(const m of W.M.rock) if(o[CLIFF_SETTING[m.kind]] !== false) walledRock.push(m); };
  W.liquidAt = (x, y) => {
    if(!W.M.liquid.length) return -99;
    let v = liqRaw(x, y) - supp(x, y);
    for(const h of W.M.holes){ const d = Math.hypot(x - h.x, y - h.y) - h.r; if(d < v) v = d; }   // an island
    return v;
  };
  W.bedAt = field(W.M.bed);
  W.massVal = massVal; W.supp = supp;   // for the painter's quick fields (battle-paint.js fieldsFor)

  W.later = [];
  L.build(makeBuilder(W));
  for(const f of W.later) f();   // small scatter goes down last, so it can keep off every feature
  W.sortCliffs();

  if(opt.thumb) return W;
  buildWalls(W);
  connectivity(W);
  // ruins, cave outcrops and mesas never seal ground off: a mesa's detached lobe, or a sliver between a mesa and the map's
  // edge, gets a breach. A canyon's rim may stay unreachable (ruled 2026-10-14), so a canyon is left alone.
  if(W.streets || W.caves.length || W.M.rock.some(m => m.kind === "mesa")) openPockets(W);
  if(L.toxic) W.hazard = contours(W.liquidAt, Wu, Hu, .25);
  if(L.drop) W.hazard = contours(W.rockAt, Wu, Hu, .25);   // the plateau's edge is a hazard (Matt, 2026-10-13)
  return W;
}

function makeBuilder(W){
  const { rng, Wu, Hu, A, D, SZ, RX } = W;
  const rr = (a, b) => a + (b - a) * rng(), ri = (a, b) => Math.floor(rr(a, b + 1));
  const seedOf = () => Math.floor(rng() * 4294967296);
  function tryPlace(r, opts = {}){
    for(let t = 0; t < 60; t++){
      let x, y;
      if(opts.near){ const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * opts.near.spread; x = opts.near.x + Math.cos(a) * d; y = opts.near.y + Math.sin(a) * d; }
      else { x = rr(-r * .3, Wu + r * .3); y = rr(-r * .3, Hu + r * .3); }
      if(W.inClear(x, y, opts.small ? 0 : r)) continue;
      if(!opts.onRock && W.rockAt(x, y) > -r * .5) continue;
      if(opts.inLiquid){ if(W.liquidAt(x, y) < r * .3) continue; }
      else if(W.liquidAt(x, y) > -r * .4) continue;
      if(opts.inBed && W.bedAt(x, y) < r * .3) continue;
      if(opts.ring && !opts.ring(x, y, r)) continue;
      if(W.segs.some(s => distSeg(x, y, s.x1, s.y1, s.x2, s.y2) < s.hw + r * (opts.small ? 1 : .9))) continue;   // keep off a fallen stalk
      if(opts.small && !opts.spill && W.F.some(f => f.k !== "ruin" && Math.hypot(f.x - x, f.y - y) < f.r * 1.3 + r)) continue;   // scatter keeps off the features, unless it spills over them
      if(!opts.small && W.F.some(f => Math.hypot(f.x - x, f.y - y) < (r + f.r) * (opts.pack || 1.05))) continue;
      return { x, y };
    }
    return null;
  }
  function blobPoly(x, y, r, n, j, R){
    const rad = []; for(let i = 0; i < n; i++) rad.push(1 + j * (R() * 2 - 1));
    const sm = rad.map((v, i) => (v * 2 + rad[(i + 1) % n] + rad[(i + n - 1) % n]) / 4);
    const a0 = R() * Math.PI * 2;
    return sm.map((v, i) => { const a = a0 + i / n * Math.PI * 2; return [x + Math.cos(a) * r * v, y + Math.sin(a) * r * v]; });
  }
  function makeFeature(k, x, y, r, opts = {}){
    const s = seedOf(), R = mulberry32(s), f = { k, x, y, r, s, col: opts.col || null };
    if(k === "boulder" || k === "heap"){ f.poly = blobPoly(x, y, r, k === "heap" ? 16 : 11, k === "heap" ? .22 : .28, R); f.blocks = true; }
    // a big rock's crest: its higher part, a lumpy outline a little off-centre (Matt, 2026-10-14)
    if(k === "boulder" && opts.crest && r >= 1.1){ f.poly = blobPoly(x, y, r, 18, .28, R); f.crest = blobPoly(x + (R() - .5) * r * .3, y + (R() - .5) * r * .3, r * (.45 + R() * .15), 14, .3, R); }
    if(k === "monolith"){
      const a = R() * Math.PI, w = r * (1.2 + R() * .5), h = r * (.8 + R() * .4), c = Math.cos(a), sn = Math.sin(a);
      f.poly = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + (u * c - v * sn) * .5 * 1.25, y + (u * sn + v * c) * .5 * 1.25]);
      f.blocks = true;
    }
    if(k === "fungus"){ f.poly = blobPoly(x, y, r, 14, .06, R); f.blocks = true; f.hue = Math.floor(R() * 4); }
    if(k === "crystal"){
      const n = 4 + Math.floor(R() * 5 + r * 4), sh = [];
      for(let i = 0; i < n; i++){
        const a = R() * Math.PI * 2, d = R() * r * .35, bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d;
        const oa = a + (R() - .5) * 1.2, len = r * (.55 + R() * .55), w = r * (.12 + R() * .1);
        sh.push({ bx, by, a: oa, len, w });
      }
      f.shards = sh; f.hue = Math.floor(R() * 3);
      const pts = []; for(const q of sh){ const px = -Math.sin(q.a), py = Math.cos(q.a); pts.push([q.bx + px * q.w, q.by + py * q.w], [q.bx - px * q.w, q.by - py * q.w], [q.bx + Math.cos(q.a) * q.len, q.by + Math.sin(q.a) * q.len]); }
      f.poly = hull(pts); f.blocks = true;
    }
    if(k === "cactus"){ f.type = ["saguaro", "barrel", "pear"][Math.floor(R() * 3)]; f.blocks = false; f.hue = Math.floor(R() * 3); }
    if(k === "heap"){
      // a lumpy outline, several waves laid over one another, so a heap never reads as a boulder (Matt, 2026-10-14)
      const lumpy = (cx, cy, rad, n) => { const w = [1, 2, 3, 5, 7].map(k2 => ({ k: k2, a: (k2 === 1 ? .12 : .3 / k2 + .05) * R(), p: R() * 6.283 })), pts = [];
        for(let i = 0; i < n; i++){ const t = i / n * 6.283; let m = 1; for(const q of w) m += q.a * Math.sin(q.k * t + q.p); m *= .92 + R() * .16; pts.push([cx + Math.cos(t) * rad * m, cy + Math.sin(t) * rad * m]); }
        return pts; };
      // stretched along a heading of its own, up to two and a half times as long as wide (Matt, 2026-10-14)
      const ha = R() * Math.PI, st = opts.stretch || 1, hc = Math.cos(ha), hs = Math.sin(ha);
      const stretch = (px, py) => { const dx = px - x, dy = py - y, u = (dx * hc + dy * hs) * st, v = -dx * hs + dy * hc; return [x + u * hc - v * hs, y + u * hs + v * hc]; };
      f.poly = lumpy(x, y, r, 34).map(([px, py]) => stretch(px, py));
      // a large heap has a higher crest inside its lower slope: its own lumpy outline, a little off-centre
      if(r >= 1.2){ const ox = (R() - .5) * r * .25, oy = (R() - .5) * r * .25; f.crest = lumpy(x + ox, y + oy, r * (.45 + R() * .15), 28).map(([px, py]) => stretch(px, py)); }
      f.blocks = false;   // heaps are climbed: the lower slope walkable, the crest blocking sight only (Matt, 2026-10-14)
      f.junk = []; const n = 12 + Math.floor(r * st * 22);
      for(let i = 0; i < n; i++){ const a = R() * 6.283, d = Math.pow(R(), .8) * r * .8, [jx, jy] = stretch(x + Math.cos(a) * d, y + Math.sin(a) * d); f.junk.push(junkPiece(R, jx, jy, 1)); }
    }
    W.F.push(f); return f;
  }
  const B = {
    Hu, Wu, rr, ri, o: W.o, W,
    cnt: (a, b) => Math.round(rr(a, b) * A * D),
    // `fixed`: the depth is what it says, not scaled by the cliff-and-rock setting; `wobble`: the edge's sway in hexes,
    // not a share of the depth
    edge(side, depth, amp = .5, freq = .25, kind = "mountain", opts = {}){
      if(!(RX > 0 || opts.fixed)) return;
      const m = { t: "edge", kind, side, depth: opts.fixed ? depth : depth * RX, amp, freq, ph: rng() * 100, wobble: opts.wobble, bias: 0 };
      // a swaying edge is centred on its own average sway, so the ground it takes is the depth asked for, lobes or none
      if(opts.wobble != null){ const span = side === "top" || side === "bottom" ? Wu : Hu; let s = 0, n = 0; for(let a = 0; a <= span; a += .25, n++) s += W.noise2.fbm(a * freq + m.ph, m.ph * .37, 3); m.bias = s / n; }
      W.M.rock.push(m);
    },
    blobs(n, rmin, rmax, amp = .35, kind = "mesa"){
      for(let i = 0; i < n; i++){
        const r = rr(rmin, rmax) * RX; if(r <= 0) continue;
        for(let t = 0; t < 40; t++){
          const x = rr(-r * .4, Wu + r * .4), y = rr(-r * .4, Hu + r * .4);
          if(W.inClear(x, y, r * .6)) continue;
          if(W.M.rock.some(m => m.t === "blob" && Math.hypot(m.x - x, m.y - y) < (m.r + r) * 1.15)) continue;
          W.M.rock.push({ t: "blob", kind, x, y, r, amp, ph: rng() * 100 }); break;
        }
      }
    },
    path(dir, amp){
      const pts = [], n = 24;
      if(dir === "v"){ const x0 = rr(Wu * .35, Wu * .65), x1 = x0 + rr(-Wu * .12, Wu * .12), ph = rng() * 6;
        for(let i = 0; i <= n; i++){ const t = i / n, y = -1.5 + t * (Hu + 3); pts.push([x0 + (x1 - x0) * t + Math.sin(t * Math.PI * rr(1.4, 1.6) + ph) * amp, y]); } }
      else { const y0 = rr(Hu * .35, Hu * .65), y1 = y0 + rr(-Hu * .15, Hu * .15), ph = rng() * 6, fq = rr(1.6, 2.6);
        for(let i = 0; i <= n; i++){ const t = i / n, x = -1.5 + t * (Wu + 3); pts.push([x, y0 + (y1 - y0) * t + Math.sin(t * Math.PI * fq + ph) * amp]); } }
      return pts;
    },
    river(kind, hw){
      const pts = B.path("v", rr(1.2, 2.6));
      W.M.bed.push({ t: "path", pts, hw: hw * SZ, amp: .25, ph: rng() * 100 });
      if(kind === "liquid") W.M.liquid.push({ t: "path", pts, hw: hw * .55 * SZ, amp: .3, ph: rng() * 100 });
      W.river = { pts, hw, kind };
    },
    // a chance for the river to split: the branch leaves partway down and either rejoins (enclosing an island) or runs off the edge (asked 2026-10-13, Matt)
    fork(chance){
      const R2 = rngOf(W.o.seed + "|fork");
      if(!W.river || R2() >= chance) return;
      // RULED 2026-10-13 (Matt): a fork never rejoins - the point is to split the ground into three, not to make an island
      const { pts, hw, kind } = W.river, i0 = 2 + Math.floor(R2() * 7), a = pts[i0], side = R2() < .5 ? -1 : 1, rejoin = false;
      const b = rejoin ? pts[Math.min(pts.length - 2, i0 + 12 + Math.floor(R2() * 5))] : [Math.max(.5, Math.min(Wu - .5, pts[pts.length - 1][0] + (a[0] > Wu / 2 ? -1 : 1) * (hw * SZ * 2.4 + 2 + R2() * 4))), Hu + 1.5];
      // bow out far enough that the two channels stay apart, however wide the river is
      // toward the side with more room, and never so far that the branch leaves the map
      const sd = a[0] > Wu / 2 ? -1 : 1, room = sd > 0 ? Wu - a[0] : a[0];
      const bow = sd * Math.max(hw * SZ * 1.6, Math.min(hw * SZ * 2.4 + 1.5 + R2() * 2.5, room - hw * SZ - 1)), br = [];
      // the branch follows the main channel's own line and drifts off it gradually, so it splits rather than meets
      // at a junction (Matt, 2026-10-13); a rejoining branch drifts back the same way
      const i1 = rejoin ? pts.indexOf(b) : pts.length - 1, steps = (i1 - i0) * 4;
      // the drift away is never steeper than about one hex sideways for three along
      let span = 0; for(let j = i0; j < i1; j++) span += Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
      // ...but always far enough that dry ground opens between the two channels
      const bowC = Math.sign(bow) * Math.max(hw * SZ * 1.7 + 1, Math.min(Math.abs(bow), span * .3));
      // each fork drifts off its own way: when it starts to pull away, and a wander of its own
      const ease = .8 + R2() * 1.2, wob = (.3 + R2() * .7) * hw * SZ, wf = 2 + R2() * 3, wp = R2() * 6.28;
      for(let k = 0; k <= steps; k++){
        const f = i0 + k / 4, j = Math.min(pts.length - 2, Math.floor(f)), t = f - j, p0 = pts[j], p1 = pts[j + 1];
        const x = p0[0] + (p1[0] - p0[0]) * t, y = p0[1] + (p1[1] - p0[1]) * t, u = k / steps;
        const g = smooth(0, 1, Math.pow(u, ease)), off = bowC * g + Math.sin(u * wf + wp) * wob * g;
        // shifted straight across, not along the channel's normal: the river runs top to bottom, so the branch can
        // never double back on itself where the main channel bends (it did, bunching up, on bone-4976)
        br.push([x + off, y]);
      }
      W.branch = br;
      W.M.bed.push({ t: "path", pts: br, hw: hw * .8 * SZ, amp: .25, ph: R2() * 100 });
      if(kind === "liquid") W.M.liquid.push({ t: "path", pts: br, hw: hw * .45 * SZ, amp: .3, ph: R2() * 100 });
    },
    // a crude crossing over the flow: planks, a fallen trunk or a piece of scaffolding (asked 2026-10-13, Matt)
    // a fork's branch gets its own chance and its own kind (RULED 2026-10-13, Matt)
    crossing(chance, onBranch = false){
      const R2 = rngOf(W.o.seed + (onBranch ? "|crossing-fork" : "|crossing"));
      const pts = onBranch ? W.branch : W.river && W.river.pts;
      if(!pts || R2() >= chance) return;
      const type = ["planks", "trunk", "scaffold"][Math.floor(R2() * 3)];   // chosen first, so the seed alone decides it
      // the main channel's middle stretch; on a branch, where it has pulled clear of the main channel
      const lo = onBranch ? Math.floor(pts.length * .3) : 2, hi = onBranch ? pts.length - 2 : 21;
      for(let t = 0; t < 80; t++){   // enough tries that the chance rolled is the chance you get, stones and all
        const i = lo + Math.floor(R2() * (hi - lo)), p0 = pts[i], p1 = pts[i + 1], f = R2();
        const x = p0[0] + (p1[0] - p0[0]) * f, y = p0[1] + (p1[1] - p0[1]) * f;
        if(x < 1 || y < 1 || x > Wu - 1 || y > Hu - 1 || W.liquidAt(x, y) <= 0) continue;
        const other = onBranch ? W.river.pts : W.branch, otherHw = W.river.hw * SZ * (onBranch ? .55 : .45) * 1.3;
        if(W.M.holes.some(h => Math.hypot(h.x - x, h.y - y) < h.r + 1.2)) continue;
        // square across the flow, long enough to reach dry ground on both banks
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, nx = (p1[1] - p0[1]) / L, ny = -(p1[0] - p0[0]) / L;
        const reach = s => { let d = 0; while(d < 8 && W.liquidAt(x + nx * d * s, y + ny * d * s) > -.05) d += .1; return d; };
        const d1 = reach(1), d2 = reach(-1);
        if(d1 >= 8 || d2 >= 8) continue;
        const cx = x + nx * (d1 - d2) / 2, cy = y + ny * (d1 - d2) / 2, len = d1 + d2 + .8 + R2() * .5;
        // clear of the stones in the flow along its whole length
        const ex = nx * len / 2, ey = ny * len / 2;
        // only where this channel runs alone: the crossing never reaches the other channel's water
        if(other){ let near = 1e9; for(let s = -1; s <= 1.001; s += .1) near = Math.min(near, distPoly(cx + ex * s, cy + ey * s, other)); if(near < otherHw + .3) continue; }
        if(W.M.holes.some(h => distSeg(h.x, h.y, cx - ex, cy - ey, cx + ex, cy + ey) < h.r + .5)) continue;
        const fe = makeFeature("crossing", cx, cy, .3);
        Object.assign(fe, { type, onBranch, ang: Math.atan2(ny, nx) + (R2() - .5) * .25, len, w: type === "trunk" ? .45 + R2() * .15 : .7 + R2() * .2, blocks: false });
        return;
      }
    },
    // Two or three peaks, so it is not Lone Mountain; the route hugs the high ground, winding round a ring high on each
    // peak and crossing between them by bridges - one for each pair of neighbouring peaks (Matt, 2026-10-13). In from
    // the west edge, out by the east; a spur climbs the tallest peak toward its summit.
    peakTrails(){
      const R2 = rngOf(W.o.seed + "|peak"), n = 2 + (R2() < .5 ? 1 : 0), peaks = [];
      for(let i = 0; i < n; i++) peaks.push({ x: Wu * (i + .5) / n + (R2() - .5) * Wu / n * .4, y: Hu * (.36 + R2() * .28), r: Wu / n * (.75 + R2() * .3), h: .75 + R2() * .25, ph: R2() * 6.28, spurs: 3 + Math.floor(R2() * 3) });
      W.peaks = peaks;
      const trails = [], w = 1, ring = [];
      // each peak's ring: high on its slope, kept a hex inside the map, and clear of its neighbours' rings
      peaks.forEach((p, i) => {
        let R = p.r * (.3 + R2() * .08);
        R = Math.min(R, p.x - 1.2, Wu - 1.2 - p.x, p.y - 1.2, Hu - 1.2 - p.y);
        for(const q of [peaks[i - 1], peaks[i + 1]]) if(q) R = Math.min(R, Math.hypot(q.x - p.x, q.y - p.y) * .36);
        ring.push(Math.max(1.5, R));
      });
      const onRing = (i, th) => { const p = peaks[i], R = ring[i] * (1 + .06 * Math.sin(th * 3 + p.ph)); return [p.x + Math.cos(th) * R, p.y + Math.sin(th) * R]; };
      // where the route meets each ring: from the west edge onto the first, the bridges between, off the last to the east
      const ins = [Math.PI], outs = [];
      for(let i = 0; i < n - 1; i++){ const a = Math.atan2(peaks[i + 1].y - peaks[i].y, peaks[i + 1].x - peaks[i].x); outs.push(a); ins.push(a + Math.PI); }
      outs.push(0);
      const route = [], bridges = [];
      // in from the west: a short curve up onto the first ring
      const e0 = onRing(0, Math.PI);
      route.push(...catmull([[-1.5, e0[1] + (R2() - .5) * 3], [e0[0] * .45, e0[1] + (R2() - .5) * 1.5], e0], 10));
      for(let i = 0; i < n; i++){
        // round the ring the long way, so the route winds about the peak
        let a0 = ins[i], a1 = outs[i], d = a1 - a0;
        while(d <= 0) d += 6.283;                       // anticlockwise sweep from a0 to a1...
        const sweep = d < Math.PI ? d - 6.283 : d;       // ...or clockwise, whichever goes the long way round
        const steps = Math.ceil(Math.abs(sweep) * ring[i] / .25);
        const arc = []; for(let k = 0; k <= steps; k++) arc.push(onRing(i, a0 + sweep * k / steps));
        trails.push({ pts: route.concat(arc), w }); route.length = 0;
        if(i < n - 1){ const a = onRing(i, outs[i]), b = onRing(i + 1, ins[i + 1]); bridges.push({ a, b }); }
        else { const e = onRing(i, 0); route.push(e); }
      }
      // out to the east
      const eN = route[0];
      trails.push({ pts: catmull([eN, [eN[0] + (Wu - eN[0]) * .55, eN[1] + (R2() - .5) * 1.5], [Wu + 1.5, eN[1] + (R2() - .5) * 3]], 10), w });
      // the spur: from the tallest peak's ring, part way round and up toward its summit
      const ti = peaks.indexOf(peaks.slice().sort((a, b) => b.h - a.h)[0]), top = peaks[ti], th0 = R2() * 6.283, sd = R2() < .5 ? -1 : 1, spur = [];
      for(let k = 0; k <= 60; k++){ const t = k / 60, rr2 = ring[ti] * (1 - .8 * t), th = th0 + sd * 3.6 * t; spur.push([top.x + Math.cos(th) * rr2, top.y + Math.sin(th) * rr2]); }
      trails.push({ pts: spur, w: w * .8 });
      W.trails = trails;
      // the bridges: a slight bow, a faint shadow, a one-in-four chance of being broken (Matt, 2026-10-13)
      W.bridges = bridges;
      for(const br of bridges){
        const f = makeFeature("crossing", (br.a[0] + br.b[0]) / 2, (br.a[1] + br.b[1]) / 2, .3);
        Object.assign(f, { type: "bridge", a: br.a, b: br.b, ang: Math.atan2(br.b[1] - br.a[1], br.b[0] - br.a[0]), len: Math.hypot(br.b[0] - br.a[0], br.b[1] - br.a[1]),
          w: .75, bow: southBow(br, R2), broken: R2() < .25, gapAt: .35 + R2() * .3, blocks: false });
        W.segs.push({ x1: br.a[0], y1: br.a[1], x2: br.b[0], y2: br.b[1], hw: .7 });   // nothing placed under a bridge
        // ...nor on its shadow (Matt, 2026-10-13): the line drawBridge will throw it along, its widest half-width either side
        const L = f.len, dx = br.b[0] - br.a[0], dy = br.b[1] - br.a[1], nx = -dy / (L || 1), ny = dx / (L || 1), sag = .3 + L * .12;
        const sc = t => { const o = Math.sin(Math.PI * t) * f.bow * L * 2.5; return [br.a[0] + dx * t + nx * o, br.a[1] + dy * t + ny * o + Math.sin(Math.PI * t) * sag]; };
        for(let k = 1; k <= 20; k++){ const [x1, y1] = sc((k - 1) / 20), [x2, y2] = sc(k / 20); W.segs.push({ x1, y1, x2, y2, hw: f.w / 2 * .6 + .1 }); }
      }
      for(const t of trails) for(let i = 1; i < t.pts.length; i++) W.segs.push({ x1: t.pts[i - 1][0], y1: t.pts[i - 1][1], x2: t.pts[i][0], y2: t.pts[i][1], hw: t.w * .6 });
    },
    // large stones standing up out of the liquid; the liquid and its hazard edge go round them
    islands(n){ for(let i = 0; i < n; i++){ const r = rr(.35, .8) * SZ, p = tryPlace(r, { inLiquid: true, pack: 1.3, ring: (x, y, rr2) => !W.F.some(c => c.k === "crossing" && distSeg(x, y, c.x - Math.cos(c.ang) * c.len / 2, c.y - Math.sin(c.ang) * c.len / 2, c.x + Math.cos(c.ang) * c.len / 2, c.y + Math.sin(c.ang) * c.len / 2) < rr2 + .5) }); if(p){ makeFeature("boulder", p.x, p.y, r); W.M.holes.push({ x: p.x, y: p.y, r: r * 1.05 }); } } },
    canyon(hw){ if(RX > 0) W.M.rock.push({ t: "path", kind: "canyon", pts: B.path("h", Hu * .14), hw: hw / Math.max(.25, RX), amp: .35, ph: rng() * 100, inv: true }); },
    // short steep stairs cut up the canyon wall, none to two near each end, north or south side (Matt, 2026-10-13)
    // A way up a walled edge, pushing out of it onto the low ground. From a point (x0, y0) on the low ground, march along
    // (nx, ny) to where the rock begins. A "spur" is the canyon's terraced formation (Matt's sketch, 2026-10-13): tier
    // lines anchored on the wall at both ends, nested, each reaching further out than the last. A "scree" pile is the
    // mountain's: the same fan of ground, heaped with boulders and stones (Matt, 2026-10-14).
    spurAt(x0, y0, nx, ny, R2, kind = "spur", widen = true){
      let d = 0;
      while(d < 16 && W.rockAt(x0 + nx * d, y0 + ny * d) <= 0) d += .05;
      const ex = x0 + nx * d, ey = y0 + ny * d, tx = -ny, ty = nx, half = (1.25 + R2() * .5) * (widen ? 1 + R2() * 2 : 1), D = 1.6 + R2() * .8, T = 4 + Math.floor(R2() * 3), ph = R2() * 50;
      if(d >= 16 || ex < 2 || ey < 1 || ex > Wu - 2 || ey > Hu - 1) return false;
      if(W.stairs.some(q => Math.hypot(q.e[0] - ex, q.e[1] - ey) < half * 2 + 1.5)) return false;
      // the wall line under each point along the base: march out from the low ground to where the rock begins
      const wallAt = s => { let bx = ex + tx * s - nx * 3, by = ey + ty * s - ny * 3, k = 0; while(k++ < 160 && W.rockAt(bx, by) <= 0){ bx += nx * .05; by += ny * .05; } return [bx, by]; };
      const tiers = [];
      for(let k = 1; k <= T; k++){
        const wk = half * (.4 + .6 * k / T), dk = D * k / T, pts = [];
        for(let i = 0; i <= 24; i++){
          const s = -1 + 2 * i / 24, [bx, by] = wallAt(s * wk), prof = Math.pow(1 - s * s, .8), wob = 1 + .28 * W.noise2.n(s * 2.3 + k * 1.7 + ph, k * .9 + ph);
          pts.push([bx - nx * dk * prof * wob, by - ny * dk * prof * wob]);
        }
        tiers.push(pts);
      }
      const st = { e: [ex, ey], n: [nx, ny], half, D, tiers, kind, base: Array.from({ length: 25 }, (_, i) => wallAt((-1 + 2 * i / 24) * half)) };
      W.stairs.push(st);
      W.segs.push({ x1: ex, y1: ey, x2: ex - nx * D, y2: ey - ny * D, hw: half });
      if(kind === "scree"){
        // heaped with rock: bigger stones toward the wall, thinning toward the fan's edge
        const outer = tiers[tiers.length - 1].concat(st.base.slice().reverse()), n = Math.round(half * D * 40);
        for(let i = 0; i < n; i++){
          const s = R2() * 2 - 1, f = Math.pow(R2(), .7), [bx, by] = wallAt(s * half), dk = D * f * Math.pow(1 - s * s, .8);
          const x = bx - nx * dk, y = by - ny * dk; if(!inPoly(x, y, outer)) continue;
          W.stones.push({ x, y, r: (.05 + .2 * Math.pow(R2(), 2)) * (1.4 - f * .6), a: R2() * 3, e: .6 + R2() * .4, col: null });
        }
      }
      return true;
    },
    stairs(){
      const m = W.M.rock.find(q => q.kind === "canyon"); if(!m) return;
      const R2 = rngOf(W.o.seed + "|stairs"), pts = m.pts;
      for(const [lo, hi] of [[.12, .32], [.68, .88]]){
        const k = Math.floor(R2() * 3);
        for(let j = 0; j < k; j++){
          for(let t = 0; t < 20; t++){
            const i = Math.floor((lo + (hi - lo) * R2()) * (pts.length - 1)), p0 = pts[i], p1 = pts[i + 1], s = R2() < .5 ? -1 : 1;
            const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, nx = -(p1[1] - p0[1]) / L * s, ny = (p1[0] - p0[0]) / L * s;
            if(B.spurAt((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, ny, R2)) break;
          }
        }
      }
    },
    // a mesa's spurs: one or two round each, from the low ground in toward its wall, so its top can always be reached
    mesaSpurs(){
      const R2 = rngOf(W.o.seed + "|mesa-spurs");
      for(const m of W.M.rock.filter(q => q.kind === "mesa")){
        const k = 1 + (R2() < .5 ? 1 : 0);
        for(let j = 0; j < k; j++) for(let t = 0; t < 24; t++){
          const a = R2() * 6.283, ux = Math.cos(a), uy = Math.sin(a), x0 = m.x + ux * (m.r * 1.7 + 2), y0 = m.y + uy * (m.r * 1.7 + 2);
          if(x0 < 1 || y0 < 1 || x0 > Wu - 1 || y0 > Hu - 1) continue;
          if(B.spurAt(x0, y0, -ux, -uy, R2, "spur", false)) break;
        }
      }
    },
    // a mountain's scree: one or two climbable piles of rock heaped at the foot of its flank (Matt, 2026-10-14)
    screes(){
      const m = W.M.rock.find(q => q.kind === "mountain" && q.t === "edge"); if(!m) return;
      const R2 = rngOf(W.o.seed + "|scree"), k = 1 + (R2() < .5 ? 1 : 0);
      const into = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[m.side];
      for(let j = 0; j < k; j++) for(let t = 0; t < 24; t++){
        const along = R2(), x0 = m.side === "top" || m.side === "bottom" ? 3 + along * (Wu - 6) : (m.side === "left" ? Wu - 2 : 2);
        const y0 = m.side === "left" || m.side === "right" ? 3 + along * (Hu - 6) : (m.side === "top" ? Hu - 1.5 : 1.5);
        if(B.spurAt(x0, y0, into[0], into[1], R2, "scree", false)) break;
      }
    },
    lake(side, depth){ W.M.liquid.push({ t: "edge", side, depth: depth * SZ, amp: .55, freq: .22, ph: rng() * 100 }); },
    pools(n, rmin, rmax){ for(let i = 0; i < n; i++){ const r = rr(rmin, rmax) * SZ; const p = tryPlace(r); if(p) W.M.liquid.push({ t: "blob", x: p.x, y: p.y, r, amp: .3, ph: rng() * 100 }); } },
    // rocks of every size, the small commoner; one big enough has a crest you cannot see past (Matt, 2026-10-14)
    rocks(n){ for(let i = 0; i < n; i++){ const r = (.2 + 2.3 * Math.pow(rng(), 2.2)) * SZ, p = tryPlace(r); if(p) makeFeature("boulder", p.x, p.y, r, { crest: true }); } },
    // monoliths, one in four fallen: a long slab lying broken in one to three pieces, chips of stone round it (Matt, 2026-10-14)
    monoliths(n, rmin, rmax){
      for(let i = 0; i < n; i++){
        const r = rr(rmin, rmax) * SZ, fallen = rng() < .25;
        if(!fallen){ const p = tryPlace(r); if(p) makeFeature("monolith", p.x, p.y, r); continue; }
        const L = r * rr(3, 5), w = r * 1.4, p = tryPlace(L / 2); if(!p) continue;
        const f = makeFeature("monolith", p.x, p.y, L / 2), a = rng() * Math.PI, ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux;
        const k = 1 + Math.floor(rng() * 3), gaps = Array.from({ length: k - 1 }, () => rr(.15, .35)), usable = L - gaps.reduce((s, g2) => s + g2, 0);
        let t = -L / 2; f.pieces = [];
        for(let j = 0; j < k; j++){
          const len = usable / k, c = t + len / 2, tw = (rng() - .5) * .12, cx = p.x + ux * c + px * (rng() - .5) * .15, cy = p.y + uy * c + py * (rng() - .5) * .15;
          const cu = Math.cos(a + tw), su = Math.sin(a + tw), cp = -su, sp = cu;
          f.pieces.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s1, s2]) => [cx + cu * s1 * len / 2 + cp * s2 * w / 2, cy + su * s1 * len / 2 + sp * s2 * w / 2]));
          if(j < k - 1) for(let m = 0; m < 5; m++){ const e = t + len + gaps[j] / 2; W.stones.push({ x: p.x + ux * e + px * (rng() - .5) * w * 1.6, y: p.y + uy * e + py * (rng() - .5) * w * 1.6, r: rr(.04, .1), a: rng() * 3, e: .7, col: null }); }
          t += len + (gaps[j] || 0);
        }
        f.toppled = true; f.poly = hull(f.pieces.flat()); f.blocks = false;   // a fallen monolith is climbed over, not a wall
      }
    },
    heaps(n){ for(let i = 0; i < n; i++){ const r = (.4 + 2.6 * Math.pow(rng(), 1.8)) * SZ, stretch = 1 + 1.5 * rng(), p = tryPlace(r * (1 + stretch) / 2); if(p){ const f = makeFeature("heap", p.x, p.y, r, { stretch }); f.r = r * stretch; } } },
    scatter(k, n, rmin, rmax, opts = {}){ for(let i = 0; i < n; i++){ const r = rr(rmin, rmax) * SZ, p = tryPlace(r, opts); if(p) makeFeature(k, p.x, p.y, r, opts); } },
    // crystal formations: a fractal laid out invisibly, a shard cluster dropped on each of its key points, sized by
    // its level - big at the top, smaller each level down (Matt, 2026-10-13)
    formations(n, rmin, rmax){
      for(let i = 0; i < n; i++){
        const r = rr(rmin, rmax) * SZ, p = tryPlace(r * 1.6, { pack: .9 }); if(!p) continue;
        const R2 = mulberry32(seedOf()), pts = crystalPoints(R2, p.x, p.y, r * 1.6), hue = Math.floor(R2() * 3);
        const placed = [];
        for(const q of pts.sort((a, b) => b.s - a.s)){
          const cr = Math.max(.12, q.s * (.85 + R2() * .3));
          if(q.x < 0 || q.y < 0 || q.x > Wu || q.y > Hu) continue;
          if(W.rockAt(q.x, q.y) > -cr * .3 || W.liquidAt(q.x, q.y) > 0) continue;
          if(placed.some(o => Math.hypot(o.x - q.x, o.y - q.y) < (o.r + cr) * .55)) continue;
          if(W.F.some(o => !placed.includes(o) && Math.hypot(o.x - q.x, o.y - q.y) < (o.r + cr) * .9)) continue;
          const f = makeFeature("crystal", q.x, q.y, cr); f.hue = hue; placed.push(f);
        }
      }
    },
    clusters(k, n, pmin, pmax, rmin, rmax, spread){
      for(let i = 0; i < n; i++){
        const c = tryPlace(rmax * SZ); if(!c) continue;
        const m = ri(pmin, pmax);
        for(let j = 0; j < m; j++){
          const big = j === 0 ? 1 : rng() ** 1.6;
          // a cactus may be up to three times its first size, the smaller sizes commoner (Matt, 2026-10-13)
          const r = (rmin + (rmax - rmin) * big) * SZ * (k === "cactus" ? 1 + 2 * Math.pow(rngOf(W.o.seed + "|cactus-size|" + i + "|" + j)(), 1.6) : 1);
          const p = tryPlace(r, { near: { x: c.x, y: c.y, spread: spread * SZ }, pack: .95 });
          if(!p) continue;
          const f = makeFeature(k, p.x, p.y, r);
          if(k === "fungus" && j === 0) B.topple(f, rngOf(W.o.seed + "|fallen|" + i));
          if(k === "cactus") f.type = ["saguaro", "barrel", "pear"][Math.floor(rngOf(W.o.seed + "|cactus|" + i)() * 3)];   // one kind to a cluster
        }
      }
    },
    // the largest cap in a cluster may have toppled: its stalk lies 4-8 hexes along the ground, the cap on its side at
    // the head; the cap keeps its walls, the stalk has none (asked 2026-10-13, Matt)
    topple(f, R2){
      W.topples = W.topples || { heads: 0, rolled: 0, fell: 0 }; W.topples.heads++;
      if(R2() >= (W.o.fallenChance ?? 25) / 100) return;
      W.topples.rolled++;
      // proportions from Matt's sketch (2026-10-13): the stalk narrowest at the cap, about a third of the cap's radius
      // across, widening to more than twice that at its base; the cap about 2.8 times as wide as it is deep
      const len = 4 + R2() * 4, w0 = Math.max(.15, f.r * .16), w1 = Math.max(.32, f.r * .36), sw = w1, SQ = .3 + R2() * .12;
      // a direction that keeps the stalk on the map and off the features already there
      let ang = null;
      for(let t = 0; t < 16 && ang === null; t++){
        const a = R2() * Math.PI * 2, ex0 = f.x + Math.cos(a) * (len + f.r * .15), ey0 = f.y + Math.sin(a) * (len + f.r * .15);
        if(ex0 < .5 || ey0 < .5 || ex0 > Wu - .5 || ey0 > Hu - .5) continue;
        if(W.F.some(o => o !== f && distSeg(o.x, o.y, f.x, f.y, ex0, ey0) < o.r + sw)) continue;
        ang = a;
      }
      if(ang === null) return;
      const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux;
      // the stalk runs from the cap's underside away along `ang`; the cap's dome faces the other way
      // it starts at the cap's near edge, so the see-through cap never shows the stalk's cut end beneath it
      const bx = f.x + ux * f.r * SQ * .92, by = f.y + uy * f.r * SQ * .92, ex = bx + ux * len, ey = by + uy * len;
      // the cap drawn as a standing one is, squashed along the stalk's line (Matt, 2026-10-13)
      const oval = [];
      for(let k = 0; k < 24; k++){ const t = k / 24 * Math.PI * 2, a = Math.cos(t), b = Math.sin(t); oval.push([f.x + px * a * f.r + ux * b * f.r * SQ, f.y + py * a * f.r + uy * b * f.r * SQ]); }
      f.poly = oval;
      // a gentle wave along the stalk
      const amp = f.r * (.12 + R2() * .15), freq = 1 + R2() * 1.5, wph = R2() * 6.28;
      f.fallen = { ang, len, sw, w0, w1, bx, by, ex, ey, sq: SQ, amp, freq, wph }; W.topples.fell++;
      W.segs.push({ x1: bx, y1: by, x2: ex, y2: ey, hw: sw + amp });
    },
    talus(n, rmin, rmax){
      for(let i = 0; i < n; i++){ const r = rr(rmin, rmax) * SZ; const p = tryPlace(r, { ring: (x, y, rr2) => { const k = W.rockAt(x, y); return k < -rr2 * .6 && k > -rr2 - 1.4; } }); if(p) makeFeature("boulder", p.x, p.y, r); }
    },
    stones(n, rmin, rmax, opts = {}){
      W.later.push(() => { for(let i = 0; i < n; i++){ const r = rr(rmin, rmax) * SZ, p = tryPlace(r, Object.assign({ small: true }, opts)); if(p) W.stones.push({ x: p.x, y: p.y, r, a: rng() * 3.14, e: .6 + rng() * .4, col: opts.col || null }); } });
    },
    scrub(n, col){ W.later.push(() => { for(let i = 0; i < n; i++){ const r = rr(.15, .35) * SZ, p = tryPlace(r, { small: true }); if(p) W.scrub.push({ x: p.x, y: p.y, r, s: seedOf(), col: col || null }); } }); },
    // `spill`: junk that tumbles over and out of the heaps, half of it close round one (Matt, 2026-10-14: a mess spilling out)
    junk(n, spill = false){ if(spill) W.junkOnTop = true; W.later.push(() => { const heaps = W.F.filter(f => f.k === "heap");
      for(let i = 0; i < n; i++){
        const near = spill && heaps.length && rng() < .5 ? heaps[Math.floor(rng() * heaps.length)] : null;
        const p = near ? tryPlace(.1, { small: true, spill: true, near: { x: near.x, y: near.y, spread: near.r * 1.5 } }) : tryPlace(.1, { small: true, spill });
        if(p) W.junk.push(junkPiece(rng, p.x, p.y, SZ));
      } }); },
    // patches of little-mushroom colonies on the ground, keeping off the features (asked 2026-10-13, Matt)
    colonies(groundPatches){
      W.later.push(() => {
        const R2 = rngOf(W.o.seed + "|sprouts"), amt = (W.o.sproutAmount ?? 100) / 100, out = W.sprouts;
        const life = (a, b) => Math.max(1, Math.round((a + R2() * (b - a)) * amt));
        const style = () => ({ clump: R2() < .5 ? [1, 3] : [2, 6], spread: .06 + R2() * .14, turn: .5 + R2() * .9, branch: .08 + R2() * .22 });
        // ground a mushroom can grow on: on the map, off every feature and fallen stalk
        const ground = (x, y) => x > 0 && y > 0 && x < Wu && y < Hu && !W.F.some(f => f.poly && Math.hypot(f.x - x, f.y - y) < f.r * 1.4 && inPoly(x, y, f.poly)) && !W.segs.some(s => distSeg(x, y, s.x1, s.y1, s.x2, s.y2) < s.hw * .9);
        const onGround = (x, y, dir, n) => out.push(...growColony(R2, x, y, dir, Object.assign(style(), { life: n, step: .3 + R2() * .25, spread: .1 + R2() * .18, ok: ground })));
        for(const f of W.F){
          if(f.k !== "fungus" || (f.r < .5 && !f.fallen)) continue;
          // on the cap: creep out toward the edge, then run round the rim. Worked in the cap's own frame, a circle of
          // radius r, then squashed onto a fallen cap's oval
          const caps = R2() < .25 ? 0 : 1 + (R2() < .35 ? 1 : 0);
          const sq = f.fallen ? f.fallen.sq : 1, ux = f.fallen ? Math.cos(f.fallen.ang) : 1, uy = f.fallen ? Math.sin(f.fallen.ang) : 0;
          const map = (u, v) => [f.x + ux * u * sq - uy * v, f.y + uy * u * sq + ux * v];
          for(let c = 0; c < caps; c++){
            const a = R2() * 6.283, d = R2() * f.r * .4, side = R2() < .5 ? -1 : 1;
            out.push(...growColony(R2, Math.cos(a) * d, Math.sin(a) * d, a + (R2() - .5), Object.assign(style(), {
              life: life(4, 14), step: f.r * (.1 + R2() * .08), spread: f.r * (.05 + R2() * .07),
              steer: (u, v, dir) => { const rr2 = Math.hypot(u, v), out2 = Math.atan2(v, u); return { dir: rr2 < f.r * .72 ? turnToward(dir, out2, .35) : turnToward(dir, out2 + side * Math.PI / 2 - (rr2 > f.r * .85 ? side * .4 : 0), .6) }; },
              ok: (u, v) => Math.hypot(u, v) < f.r * .9, map })));
          }
          if(!f.fallen || R2() < .2) continue;
          // along the stalk for a while, then off its side onto the ground, fanning out
          const s = f.fallen, px = -uy, py = ux, wAt = t => s.w0 + (s.w1 - s.w0) * Math.pow(t, 1.4);
          const at = t => { const o2 = Math.sin(t * Math.PI * s.freq + s.wph) * s.amp * Math.sin(t * Math.PI * .5); return [s.bx + (s.ex - s.bx) * t + px * o2, s.by + (s.ey - s.by) * t + py * o2]; };
          let t = .1 + R2() * .5; const run = 3 + Math.floor(R2() * 8 * amt), dt = (.35 + R2() * .3) / s.len, st = style();
          for(let i = 0; i < run && t < .97; i++, t += dt * (.6 + R2() * .8)){
            const [x, y] = at(t), w = wAt(t), n = st.clump[0] + Math.floor(R2() * (st.clump[1] - st.clump[0] + 1));
            for(let k = 0; k < n; k++){ const o2 = (R2() - .5) * w * 1.6, a2 = (R2() - .5) * .25; out.push([x + px * o2 + ux * a2, y + py * o2 + uy * a2, .04 + R2() * R2() * .12]); }
          }
          const [x, y] = at(Math.min(t, 1)), sd = R2() < .5 ? -1 : 1, w = wAt(Math.min(t, 1));
          onGround(x + px * sd * (w + .25), y + py * sd * (w + .25), Math.atan2(py * sd, px * sd) + (R2() - .5) * .8, life(3, 10));
        }
        // patches on open ground: a few runners setting off from one spot
        for(let i = 0; i < groundPatches; i++){
          const p = tryPlace(.3, { small: true }); if(!p) continue;
          const k = 1 + Math.floor(R2() * 3), a0 = R2() * 6.283;
          for(let j = 0; j < k; j++) onGround(p.x, p.y, a0 + j * 6.283 / k + (R2() - .5), life(2, 9));
        }
      });
    },
    spores(n){ for(let i = 0; i < n; i++) W.spores.push({ x: rr(0, Wu), y: rr(0, Hu), r: rr(.02, .06) }); },
    dunes(n){
      const ang = rr(-.25, .25);
      for(let i = 0; i < n; i++){
        const x0 = rr(-3, Wu), y0 = rr(0, Hu), len = rr(5, 13) * SZ, ph = rng() * 6, a = rr(.3, .7), pts = [];
        for(let t = 0; t <= len; t += .25){ const bow = Math.sin(t / len * Math.PI) * a; pts.push([x0 + t * Math.cos(ang), y0 + t * Math.sin(ang) - bow + Math.sin(t * .7 + ph) * .15]); }
        W.dunes.push(pts);
      }
    },
    // any direction at all, north-south included (Matt, 2026-10-13); its own stream, so the angle does not shift with other settings
    streaks(n){ const a = rngOf(W.o.seed + "|wind")() * Math.PI; for(let i = 0; i < n; i++){ const x = rr(0, Wu), y = rr(0, Hu), l = rr(.5, 2.2); W.streaks.push([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l]); } },
    cracks(cell, style, within = null){
      // a jittered Voronoi net over the whole Scene
      const nx = Math.ceil(Wu / cell) + 2, ny = Math.ceil(Hu / cell) + 2, S = [];
      for(let j = 0; j < ny; j++) for(let i = 0; i < nx; i++) S.push([(i - 1 + .5 + (rng() - .5) * .85) * cell, (j - 1 + .5 + (rng() - .5) * .85) * cell]);
      const polys = [];
      for(let j = 0; j < ny; j++) for(let i = 0; i < nx; i++){
        const p = S[j * nx + i]; let poly = [[p[0] - cell * 2, p[1] - cell * 2], [p[0] + cell * 2, p[1] - cell * 2], [p[0] + cell * 2, p[1] + cell * 2], [p[0] - cell * 2, p[1] + cell * 2]];
        for(let dj = -2; dj <= 2; dj++) for(let di = -2; di <= 2; di++){
          if(!di && !dj) continue; const ii = i + di, jj = j + dj; if(ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
          const q = S[jj * nx + ii], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], nn = [q[0] - p[0], q[1] - p[1]], side = v => (v[0] - m[0]) * nn[0] + (v[1] - m[1]) * nn[1];
          const out = [];
          for(let k = 0; k < poly.length; k++){ const a = poly[k], b = poly[(k + 1) % poly.length], sa = side(a), sb = side(b);
            if(sa <= 0) out.push(a); if((sa < 0 && sb > 0) || (sa > 0 && sb < 0)){ const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
          poly = out;
        }
        polys.push(poly);
      }
      W.cracks = { style, polys, within };
    },
    // An abandoned city laid out on a street grid (Matt, 2026-10-13): one or two straight roads each way, an alley now
    // and then between two parallel ones, a sidewalk strip along each; buildings lined up behind the sidewalks, a little
    // bigger or smaller than they were, often abutting with an opening through the shared wall; now and then a corner
    // collapsed with its debris spread round it. Worked in the grid's own frame (u along the streets, v across).
    city(){
      const R2 = rngOf(W.o.seed + "|city"), rr2 = (a, b) => a + (b - a) * R2();
      const th = (R2() - .5) * .7, U = [Math.cos(th), Math.sin(th)], V = [-Math.sin(th), Math.cos(th)], cx = Wu / 2, cy = Hu / 2;
      const world = (u, v) => [cx + U[0] * u + V[0] * v, cy + U[1] * u + V[1] * v];
      const umax = Math.abs(Wu / 2 * U[0]) + Math.abs(Hu / 2 * U[1]) + 1.5, vmax = Math.abs(Wu / 2 * V[0]) + Math.abs(Hu / 2 * V[1]) + 1.5;
      // roads and sidewalks two and a half times their first widths (Matt, 2026-10-13)
      const rw = rr2(1.6, 2.2) * 2.5, sw = 1, aw = .9, roads = [], alleys = [];
      // roads running along u (fixed v) and along v (fixed u): one or two each way
      const place = (count, span, gapMin, gapMax) => { if(count === 1) return [rr2(-span * .3, span * .3)]; const d = rr2(gapMin, gapMax), c = rr2(-span * .15, span * .15); return [c - d / 2, c + d / 2]; };
      // at that width there is room for just one road east-west (Matt: that's ok); one or two north-south
      R2(); const nA = 1, nB = 1 + (R2() < .5 ? 1 : 0);
      const vs = place(nA, vmax, 6, 9), us = place(nB, umax, 13, 17);
      for(const v of vs) roads.push({ u0: -umax, u1: umax, v0: v - rw / 2, v1: v + rw / 2, dir: "u", at: v });
      for(const u of us) roads.push({ u0: u - rw / 2, u1: u + rw / 2, v0: -vmax, v1: vmax, dir: "v", at: u });
      if(nA === 2 && R2() < .5){ const v = (vs[0] + vs[1]) / 2; alleys.push({ u0: -umax, u1: umax, v0: v - aw / 2, v1: v + aw / 2 }); }
      if(nB === 2 && R2() < .5){ const u = (us[0] + us[1]) / 2; alleys.push({ u0: u - aw / 2, u1: u + aw / 2, v0: -vmax, v1: vmax }); }
      const grow = (r, m) => ({ u0: r.u0 - m, u1: r.u1 + m, v0: r.v0 - m, v1: r.v1 + m });
      const keepOut = roads.map(r => grow(r, sw - .02)).concat(alleys.map(a => grow(a, .05)));
      const hit = (a, b) => a.u0 < b.u1 - .02 && b.u0 < a.u1 - .02 && a.v0 < b.v1 - .02 && b.v0 < a.v1 - .02;
      const blds = [], lot = Math.min(.95, .72 * D);
      const inMap = r => { const [x, y] = world((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2); return x > -.5 && y > -.5 && x < Wu + .5 && y < Hu + .5; };
      const tryRect = r => !keepOut.some(k => hit(r, k)) && !blds.some(b => hit(r, b)) && inMap(r);
      // a row of buildings along one side of a road, fronts on the sidewalk line
      const row = (road, s) => {
        const along = road.dir === "u", lo = along ? -umax : -vmax, hi = along ? umax : vmax;
        const front = along ? (s > 0 ? road.v1 + sw : road.v0 - sw) : (s > 0 ? road.u1 + sw : road.u0 - sw);
        let p = lo + R2() * 2, prev = null;
        while(p < hi){
          if(R2() > lot){ p += rr2(1, 3); prev = null; continue; }   // an empty lot
          const sc = rr2(.7, 1.35), w = rr2(2, 5) * sc, dpt = rr2(2, 4) * sc;
          const r = along ? { u0: p, u1: p + w, v0: s > 0 ? front : front - dpt, v1: s > 0 ? front + dpt : front }
                          : { v0: p, v1: p + w, u0: s > 0 ? front : front - dpt, u1: s > 0 ? front + dpt : front };
          if(!tryRect(r)){ p += .5; prev = null; continue; }
          r.dir = road.dir; r.front = along ? (s > 0 ? 0 : 2) : (s > 0 ? 3 : 1);
          r.shareWith = (prev && Math.abs((along ? prev.u1 : prev.v1) - p) < 1e-6) ? prev : null;
          blds.push(r); prev = r;
          if(R2() < .5) p += w; else { p += w + rr2(.6, 2); prev = null; }
        }
      };
      for(const road of roads) for(const s of [-1, 1]) row(road, s);
      // walls for each building, edge by edge: a gap list per edge, measured from the edge's start
      const gapsOf = blds.map(() => [[], [], [], []]);
      const len = (b, e) => e % 2 === 0 ? b.u1 - b.u0 : b.v1 - b.v0;
      // shared walls: the later building leaves its overlap open; the earlier one's wall usually has a way through
      blds.forEach((b, i) => {
        const p = b.shareWith; if(!p) return; const j = blds.indexOf(p);
        if(b.dir === "u"){ const a = Math.max(p.v0, b.v0), c = Math.min(p.v1, b.v1); gapsOf[i][3].push([b.v1 - c, b.v1 - a]);
          if(R2() < .7){ const t = rr2(a - p.v0 + .3, c - p.v0 - 1.1); gapsOf[j][1].push([t, t + .8]); } }
        else { const a = Math.max(p.u0, b.u0), c = Math.min(p.u1, b.u1); gapsOf[i][0].push([a - b.u0, c - b.u0]);
          if(R2() < .7){ const t = rr2(p.u1 - c + .3, p.u1 - a - 1.1); gapsOf[j][2].push([t, t + .8]); } }
      });
      blds.forEach((b, i) => {
        for(let e = 0; e < 4; e++){
          const L = len(b, e), G = gapsOf[i][e];
          if(R2() < (e === b.front ? .6 : .4)){ const t = rr2(.2, .8) * L; G.push([t - .45, t + .45]); }      // a doorway
          if(R2() < .35){ const t = rr2(.1, .9) * L, gw = rr2(.4, 1.2); G.push([t - gw / 2, t + gw / 2]); }   // a breach
          if(R2() < .12) G.push([rr2(.4, .7) * L, L + 1]);                                                       // a stretch collapsed
        }
        // a collapsed corner, its debris spread evenly round it
        if(R2() < .25){
          const c = Math.floor(R2() * 4), cl = rr2(.8, 1.5);
          gapsOf[i][c].push([-1, cl]); gapsOf[i][(c + 3) % 4].push([len(b, (c + 3) % 4) - cl, len(b, (c + 3) % 4) + 1]);
          const cu = c === 0 || c === 3 ? b.u0 : b.u1, cv = c < 2 ? b.v0 : b.v1, [x, y] = world(cu, cv), rad = cl * 1.3, n = 10 + Math.floor(R2() * 6);
          for(let k = 0; k < n; k++){ const a = R2() * 6.283, d = Math.sqrt(R2()) * rad; W.stones.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: rr2(.04, .11), a: R2() * 3, e: .7, col: null }); }
          for(let k = 0; k < 4; k++){ const a = R2() * 6.283, d = Math.sqrt(R2()) * rad; W.junk.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, w: rr2(.1, .25), h: rr2(.05, .1), a: R2() * 3.14, t: 2 }); }
        }
        // never sealed: the front, on the street, always has a way in (an opening elsewhere can lead nowhere)
        if(!gapsOf[i][b.front].some(([g0, g1]) => g1 - g0 >= .7)){ const L = len(b, b.front), t = rr2(.3, .7) * L; gapsOf[i][b.front].push([t - .45, t + .45]); }
      });
      blds.forEach((b, i) => {
        const cor = [world(b.u0, b.v0), world(b.u1, b.v0), world(b.u1, b.v1), world(b.u0, b.v1)], walls = [];
        for(let e = 0; e < 4; e++){
          const A2 = cor[e], B2 = cor[(e + 1) % 4], L = len(b, e), G = gapsOf[i][e].slice().sort((x, y) => x[0] - y[0]);
          let t0 = 0; const pieces = [];
          for(const [g0, g1] of G){ if(g0 > t0) pieces.push([t0, Math.min(g0, L)]); t0 = Math.max(t0, g1); }
          if(t0 < L) pieces.push([t0, L]);
          for(const [a, c] of pieces){ if(c - a < .2) continue; const f0 = a / L, f1 = c / L;
            walls.push([A2[0] + (B2[0] - A2[0]) * f0, A2[1] + (B2[1] - A2[1]) * f0, A2[0] + (B2[0] - A2[0]) * f1, A2[1] + (B2[1] - A2[1]) * f1]); }
        }
        const [x, y] = world((b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2), r = Math.hypot(b.u1 - b.u0, b.v1 - b.v0) / 2;
        const f = makeFeature("ruin", x, y, r); f.cor = cor; f.walls = walls; f.blocks = false; f.ang = th;
      });
      // the streets, for drawing: sidewalks, then roads and alleys over them, with a few cracks and potholes
      const quad = r => [world(r.u0, r.v0), world(r.u1, r.v0), world(r.u1, r.v1), world(r.u0, r.v1)];
      W.streets = { walks: roads.map(r => quad(grow(r, sw))), roads: roads.map(quad), alleys: alleys.map(quad), cracks: [], holes: [] };
      for(const r of roads){
        const along = r.dir === "u", n = 3 + Math.floor(R2() * 5);
        for(let k = 0; k < n; k++){
          const p = rr2(along ? -umax : -vmax, along ? umax : vmax), pts = [];
          for(let j = 0; j <= 5; j++){ const q = j / 5, off = (R2() - .5) * .35; pts.push(along ? world(p + off, r.v0 + (r.v1 - r.v0) * q) : world(r.u0 + (r.u1 - r.u0) * q, p + off)); }
          W.streets.cracks.push(pts);
        }
        for(let k = 0; k < 2; k++){ const p = rr2(along ? -umax : -vmax, along ? umax : vmax), q = rr2(.25, .75); W.streets.holes.push({ c: along ? world(p, r.v0 + (r.v1 - r.v0) * q) : world(r.u0 + (r.u1 - r.u0) * q, p), r: rr2(.15, .35) }); }
      }
      // containers in the streets and lots: crates and tanks, not walls
      W.containers = [];
      for(let k = 0, tries = 0; k < 3 + Math.floor(R2() * 5) && tries < 60; tries++){
        const x = rr2(.5, Wu - .5), y = rr2(.5, Hu - .5), s = rr2(.3, .5);
        if(W.F.some(f => f.k === "ruin" && inPoly(x, y, f.cor)) || W.containers.some(c => Math.hypot(c.x - x, c.y - y) < 1.5)) continue;
        W.containers.push({ x, y, s, box: R2() < .55, a: th + (R2() < .5 ? 0 : (R2() - .5) * .8) }); k++;
      }
      for(const c of W.containers) W.segs.push({ x1: c.x, y1: c.y, x2: c.x, y2: c.y, hw: c.s + .1 });
    },
    caves(){
      // passageways: two outcrops within 3 hexes of each other may be joined by a rock tunnel, so their caves connect
      // (Matt, 2026-10-14)
      const R3 = rngOf(W.o.seed + "|tunnels"), blobs = W.M.rock.filter(m => m.t === "blob");
      for(let i = 0; i < blobs.length; i++) for(let j = i + 1; j < blobs.length; j++){
        const a = blobs[i], b = blobs[j], gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
        // three times in four, about a hex wide inside (Matt, 2026-10-14)
        if(gap > 3 || R3() >= .75) continue;
        const inside = .8 + R3() * .5;
        W.M.rock.push({ t: "path", kind: "outcrop", pts: [[a.x, a.y], [b.x, b.y]], hw: inside / 2 + .35, amp: .2, ph: R3() * 100 });
      }
      for(const m of W.M.rock){ if(m.t !== "blob") continue;
        const k = ri(1, 2);
        for(let i = 0; i < k; i++){
          const a = rng() * Math.PI * 2; let d = 0;
          while(d < m.r * 2 && W.rockAt(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d) > 0) d += .05;
          const x = m.x + Math.cos(a) * (d - .18), y = m.y + Math.sin(a) * (d - .18);
          if(x < 0 || y < 0 || x > Wu || y > Hu || d < .3) continue;
          // the mouth is a break in the wall where the outcrop's edge is (Matt, 2026-10-13)
          const ex = m.x + Math.cos(a) * d, ey = m.y + Math.sin(a) * d;
          W.caves.push({ x, y, a, r: rr(.3, .55) * SZ, ex, ey });
          W.segs.push({ x1: ex, y1: ey, x2: ex + Math.cos(a) * .8, y2: ey + Math.sin(a) * .8, hw: .55 });   // nothing else strewn across it
        }
      }
      // rubble strewn round each outcrop's foot, but not across its entrances, so they stand out (Matt, 2026-10-13)
      for(const m of W.M.rock){ if(m.t !== "blob") continue;
        const steps = Math.ceil(m.r * 6.283 / .35);
        for(let i = 0; i < steps; i++){
          const a = i / steps * 6.283 + rng() * .1; let d = 0;
          while(d < m.r * 2 && W.rockAt(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d) > 0) d += .05;
          const ex = m.x + Math.cos(a) * d, ey = m.y + Math.sin(a) * d;
          if(W.caves.some(c => Math.hypot(c.ex - ex, c.ey - ey) < .9)) continue;
          const k = 1 + Math.floor(rng() * 3);
          for(let j = 0; j < k; j++){ const o = .08 + rng() * .4, x = ex + Math.cos(a) * o + (rng() - .5) * .2, y = ey + Math.sin(a) * o + (rng() - .5) * .2;
            if(x > 0 && y > 0 && x < Wu && y < Hu) W.stones.push({ x, y, r: rr(.04, .12), a: rng() * 3, e: .6 + rng() * .4, col: null }); }
        }
      }
    }
  };
  return B;
}

// ---------- crystal formations: the key points of a fractal, never the fractal itself (Matt, 2026-10-13) ----------
// Each form returns its points as {x, y, s}: s is the radius of the shard cluster dropped there, largest at the top
// level and shrinking a level at a time.
const CRYSTAL_FORMS = ["cross", "koch", "sierpinski", "flake", "dendrite", "htree"];
function crystalPoints(R, x, y, r){
  const P = [], rot = R() * Math.PI, form = CRYSTAL_FORMS[Math.floor(R() * CRYSTAL_FORMS.length)], k = .6;   // each level's clusters k times the last
  const pt = (px, py, lvl) => P.push({ x: px, y: py, s: r * .32 * Math.pow(k, lvl) });
  const tri = (cx, cy, rad, a0) => [0, 1, 2].map(i => [cx + Math.cos(a0 + i * 2.094) * rad, cy + Math.sin(a0 + i * 2.094) * rad]);
  if(form === "cross"){
    // a line crossed at its middle by one half its length; every later line crossed twice by lines half its length.
    // Points: each line's two ends, and the centre of the first
    const rec = (cx, cy, ang, len, d, lvl, first) => {
      pt(cx - Math.cos(ang) * len / 2, cy - Math.sin(ang) * len / 2, lvl); pt(cx + Math.cos(ang) * len / 2, cy + Math.sin(ang) * len / 2, lvl);
      if(first) pt(cx, cy, lvl);
      if(d <= 0) return;
      for(const t of first ? [.5] : [.28, .72]) rec(cx + Math.cos(ang) * len * (t - .5), cy + Math.sin(ang) * len * (t - .5), ang + Math.PI / 2, len / 2, d - 1, lvl + 1, false);
    };
    rec(x, y, rot, r * 2, 2 + (R() < .4 ? 1 : 0), 0, true);
  } else if(form === "koch"){
    // a triangle, then a smaller triangle's peak raised on each edge, repeated. Points: the corners, then each peak
    let T = tri(x, y, r * .8, rot);
    T.forEach(([px, py]) => pt(px, py, 0));
    const depth = 1 + (R() < .5 ? 1 : 0);
    for(let d = 0; d < depth; d++){
      const N = [];
      for(let i = 0; i < T.length; i++){
        const a = T[i], b = T[(i + 1) % T.length], dx = (b[0] - a[0]) / 3, dy = (b[1] - a[1]) / 3;
        const p1 = [a[0] + dx, a[1] + dy], p2 = [a[0] + 2 * dx, a[1] + 2 * dy], pk = [p1[0] + dx * .5 + dy * .866, p1[1] + dy * .5 - dx * .866];
        pt(pk[0], pk[1], d + 1);
        N.push(a, p1, pk, p2);
      }
      T = N;
    }
  } else if(form === "sierpinski"){
    // a triangle split into its three corner triangles, again; points: the corners at the top, then each new midpoint
    const T = tri(x, y, r, rot);
    T.forEach(([px, py]) => pt(px, py, 0));
    const rec = (A, d, lvl) => {
      if(d <= 0) return;
      const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [a, b, c] = A, ab = m(a, b), bc = m(b, c), ca = m(c, a);
      for(const q of [ab, bc, ca]) pt(q[0], q[1], lvl);
      rec([a, ab, ca], d - 1, lvl + 1); rec([ab, b, bc], d - 1, lvl + 1); rec([ca, bc, c], d - 1, lvl + 1);
    };
    rec(T, 2 + (R() < .3 ? 1 : 0), 1);
  } else if(form === "flake"){
    // six arms with side branches; points: the centre, each arm's tip, each branch's tip
    pt(x, y, 0);
    const rec = (ax, ay, ang, len, d, lvl) => {
      const bx = ax + Math.cos(ang) * len, by = ay + Math.sin(ang) * len;
      pt(bx, by, lvl);
      if(d <= 0) return;
      for(const sd of [-1, 1]){ const px = ax + (bx - ax) * .55, py = ay + (by - ay) * .55; rec(px, py, ang + sd * Math.PI / 3, len * .4, d - 1, lvl + 1); }
    };
    const arms = R() < .5 ? 6 : 3;
    for(let i = 0; i < arms; i++) rec(x, y, rot + i * 6.283 / arms, r, 1, 1);
  } else if(form === "dendrite"){
    // arms that fork, each fork shorter; points: the root, every fork and every tip
    pt(x, y, 0);
    const rec = (ax, ay, ang, len, d, lvl) => {
      const bx = ax + Math.cos(ang) * len, by = ay + Math.sin(ang) * len;
      pt(bx, by, lvl);
      if(d <= 0) return;
      const sp = .4 + R() * .35;
      rec(bx, by, ang - sp, len * (.55 + R() * .15), d - 1, lvl + 1); rec(bx, by, ang + sp, len * (.55 + R() * .15), d - 1, lvl + 1);
    };
    const arms = 2 + Math.floor(R() * 3);
    for(let i = 0; i < arms; i++) rec(x, y, rot + i * 6.283 / arms + (R() - .5) * .5, r * .6, 2, 1);
  } else {
    // an H-tree: a bar, crossbars at its ends, crossbars at theirs; points: every bar's ends
    const rec = (cx, cy, ang, len, d, lvl) => {
      const ex = Math.cos(ang) * len / 2, ey = Math.sin(ang) * len / 2;
      pt(cx - ex, cy - ey, lvl); pt(cx + ex, cy + ey, lvl);
      if(d <= 0) return;
      rec(cx - ex, cy - ey, ang + Math.PI / 2, len * .7, d - 1, lvl + 1); rec(cx + ex, cy + ey, ang + Math.PI / 2, len * .7, d - 1, lvl + 1);
    };
    rec(x, y, rot, r * 1.2, 2 + (R() < .4 ? 1 : 0), 0);
  }
  P.form = form;
  return P;
}

// a smooth curve through waypoints (Catmull-Rom), `per` points to each span
function catmull(P, per){
  const out = [];
  for(let i = 0; i < P.length - 1; i++){
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for(let k = 0; k < per; k++){
      const t = k / per, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

// A ruined city must never trap anyone: a doorway that misses the line between two hex centres, or a courtyard closed
// in by the backs of buildings, seals ground off. Knock a breach through the wall between each sealed pocket and the
// rest of the map, and look again, until none is left.
function openPockets(W){
  for(let iter = 0; iter < 8 && W.stats.pockets; iter++){
    const H = W.hexes, counts = new Map(); H.forEach(h => { if(h.comp >= 0) counts.set(h.comp, (counts.get(h.comp) || 0) + 1); });
    let main = -1, best = -1; for(const [c, n] of counts) if(n > best){ best = n; main = c; }
    const done = new Set();
    for(const h of H){
      if(!h.pocket || done.has(h.comp)) continue;
      // the nearest open hex on the main ground: a neighbour if there is one, else up to two hexes off
      let nb = null, nd = 2.2; for(const q of H){ if(q.comp !== main) continue; const d = Math.hypot(q.x - h.x, q.y - h.y); if(d < nd){ nd = d; nb = q; } }
      if(!nb) continue;
      const cut = W.walls.filter(w => segX([h.x, h.y], [nb.x, nb.y], [w[0], w[1]], [w[2], w[3]]));
      for(const w of cut){ W.walls.splice(W.walls.indexOf(w), 1); for(const f of W.F) if(f.walls){ const k = f.walls.indexOf(w); if(k >= 0) f.walls.splice(k, 1); } }
      done.add(h.comp);
    }
    if(!done.size) break;
    connectivity(W);
  }
}

// A piece of refuse, of five kinds (Matt, 2026-10-14): a slab, a tyre ring, a big box or panel, a long pole, or a drum
// or pipe end seen from above as rings within rings. t: 0-2 slab, 3 ring, 4 box, 5 pole, 6 drum.
function junkPiece(R, x, y, sc){
  const roll = R(), a = R() * 3.14;
  if(roll < .38) return { x, y, a, t: Math.floor(R() * 3), w: (.06 + R() * .16) * sc, h: (.04 + R() * .08) * sc };
  if(roll < .52) return { x, y, a, t: 3, w: (.12 + R() * .12) * sc, h: 0 };
  if(roll < .68) return { x, y, a, t: 4, w: (.25 + R() * .35) * sc, h: (.18 + R() * .25) * sc };
  if(roll < .86) return { x, y, a, t: 5, w: (.5 + R() * .9) * sc, h: (.03 + R() * .04) * sc };
  return { x, y, a, t: 6, w: (.12 + R() * .2) * sc, h: 0 };
}

// ---------- walls and who can reach whom ----------
function buildWalls(W){
  const o = W.o; W.walls = []; W.blockers = [];
  if(o.wallsFrom === "none") return;
  const tol = o.wallDetail;
  if(W.M.rock.length){
    for(const line of contours(W.wallRockAt, W.Wu, W.Hu, .25)){
      const closed = line.length > 3 && line[0] === line[line.length - 1];
      const s = closed ? simplifyClosed(line.slice(0, -1), tol) : simplify(line, tol);
      const pts = closed ? s.concat([s[0]]) : s;
      // tagged as a cliff's edge, so the Scene can give a lipped cliff its terrain walls (battle-scene.js wallData)
      for(let i = 1; i < pts.length; i++) W.walls.push(Object.assign([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]], { rock: true }));
    }
  }
  // the canyon's lip line, a hex back from the edge: a sight line only, not in the walls that stop movement (a proposal
  // to test in Foundry, 2026-10-13: both lines limited-sight "terrain" walls, so one can be seen through but not two)
  W.lipWalls = [];
  const lipped = { canyon: "wallCanyon", mesa: "wallMesa", mountain: "wallMountain" };
  if(W.M.rock.some(m => lipped[m.kind] && o[lipped[m.kind]])){
    for(const line of contours((x, y) => W.wallRockAt(x, y) - 1, W.Wu, W.Hu, .25)){
      const s = simplify(line, tol);
      for(let i = 1; i < s.length; i++) W.lipWalls.push([s[i - 1][0], s[i - 1][1], s[i][0], s[i][1]]);
    }
  }
  // a large heap's crest: a sight-only (terrain) wall - one crossing can be seen through, two cannot, so it hides what
  // is behind the heap without stopping anyone climbing it (Matt, 2026-10-14)
  // (a big rock's crest likewise - Matt, 2026-10-14)
  if(o.wallsFrom === "all") for(const f of W.F){ if(!f.crest || (f.k === "heap" && o.wallHeap === false)) continue;
    const s = simplifyClosed(f.crest, Math.min(tol, .1)); for(let i = 0; i < s.length; i++){ const a = s[i], b = s[(i + 1) % s.length]; W.lipWalls.push([a[0], a[1], b[0], b[1]]); } }
  // a cave's mouth is a break in its outcrop's wall
  if(W.caves && W.caves.length) W.walls = W.walls.filter(w => !W.caves.some(c => Math.hypot((w[0] + w[2]) / 2 - c.ex, (w[1] + w[3]) / 2 - c.ey) < .6));
  // a terraced spur can be climbed: a gap in the edge where it meets the wall, and in the lip line behind that
  if(W.stairs && W.stairs.length){
    const mid = w => [(w[0] + w[2]) / 2, (w[1] + w[3]) / 2];
    W.walls = W.walls.filter(w => { const [x, y] = mid(w); return !W.stairs.some(st => Math.hypot(x - st.e[0], y - st.e[1]) < st.half * .8); });
    W.lipWalls = W.lipWalls.filter(w => { const [x, y] = mid(w); return !W.stairs.some(st => Math.hypot(x - st.e[0] - st.n[0], y - st.e[1] - st.n[1]) < st.half * .8 + .4); });
  }
  for(const f of W.F){
    if(f.k === "ruin"){ for(const w of f.walls) W.walls.push(w); continue; }
    const kindWalls = { boulder: o.wallBoulder, monolith: o.wallMonolith, fungus: o.wallFungus, crystal: o.wallCrystal, heap: o.wallHeap }[f.k];
    if(o.wallsFrom !== "all" || !f.blocks || !kindWalls || f.r < o.wallMin) continue;
    f.walled = true; W.blockers.push(f);
    const s = simplifyClosed(f.poly, Math.min(tol, f.r * .25));
    for(let i = 0; i < s.length; i++){ const a = s[i], b = s[(i + 1) % s.length]; W.walls.push([a[0], a[1], b[0], b[1]]); }
  }
}
function connectivity(W){
  const { o, Wu, Hu } = W, H = [], cols = o.cols, rows = o.rows;
  for(let R = 0; R < rows; R++) for(let c = 0; c < cols; c++){
    const p = hexCentre(c, R);
    // Rock is not impassable in itself: as in Foundry, only walls stop movement, so a cave's inside is ground reached
    // through its mouth, and a canyon's rim is ground reached by a spur (2026-10-14, after bone-2097 flagged ground
    // that was only reachable through a cave). A walled feature's inside still counts as solid.
    let blocked = W.blockers.some(f => Math.hypot(f.x - p.x, f.y - p.y) < f.r * 1.5 && inPoly(p.x, p.y, f.poly));
    const hazard = (W.L.toxic && W.liquidAt(p.x, p.y) > 0) || (W.L.drop && W.rockAt(p.x, p.y) > 0);
    H.push({ c, R, x: p.x, y: p.y, blocked, hazard });
  }
  // walls bucketed by unit cell
  const bucket = new Map(), key = (i, j) => i * 4096 + j;
  W.walls.forEach((w, i) => {
    for(let x = Math.floor(Math.min(w[0], w[2])); x <= Math.floor(Math.max(w[0], w[2])); x++)
      for(let y = Math.floor(Math.min(w[1], w[3])); y <= Math.floor(Math.max(w[1], w[3])); y++){ const k = key(x + 8, y + 8); (bucket.get(k) || bucket.set(k, []).get(k)).push(i); }
  });
  const crosses = (a, b) => {
    const seen = new Set();
    for(let x = Math.floor(Math.min(a.x, b.x)); x <= Math.floor(Math.max(a.x, b.x)); x++)
      for(let y = Math.floor(Math.min(a.y, b.y)); y <= Math.floor(Math.max(a.y, b.y)); y++)
        for(const i of bucket.get(key(x + 8, y + 8)) || []){ if(seen.has(i)) continue; seen.add(i); const w = W.walls[i]; if(segX([a.x, a.y], [b.x, b.y], [w[0], w[1]], [w[2], w[3]])) return true; }
    return false;
  };
  const idx = (c, R) => (c < 0 || R < 0 || c >= cols || R >= rows) ? -1 : R * cols + c;
  const nbrs = h => { const sh = h.R % 2 === 0 ? 0 : -1; return [idx(h.c - 1, h.R), idx(h.c + 1, h.R), idx(h.c + sh, h.R - 1), idx(h.c + sh + 1, h.R - 1), idx(h.c + sh, h.R + 1), idx(h.c + sh + 1, h.R + 1)].filter(i => i >= 0); };
  const comp = new Int32Array(H.length).fill(-1), sizes = [];
  for(let s = 0; s < H.length; s++){
    if(H[s].blocked || comp[s] >= 0) continue;
    const id = sizes.length; let n = 0; const st = [s]; comp[s] = id;
    while(st.length){ const i = st.pop(); n++; for(const j of nbrs(H[i])){ if(comp[j] >= 0 || H[j].blocked) continue; if(crosses(H[i], H[j])) continue; comp[j] = id; st.push(j); } }
    sizes.push(n);
  }
  let big = 0; sizes.forEach((n, i) => { if(n > sizes[big]) big = i; });
  H.forEach((h, i) => { h.comp = comp[i]; h.pocket = comp[i] >= 0 && comp[i] !== big; });
  const left = new Set(), right = new Set();
  H.forEach(h => { if(h.comp < 0) return; if(h.c === 0) left.add(h.comp); if(h.c === cols - 1) right.add(h.comp); });
  W.hexes = H;
  W.stats = {
    blocked: H.filter(h => h.blocked).length / H.length, hazard: H.filter(h => h.hazard).length / H.length,
    pockets: sizes.length - (sizes.length ? 1 : 0), pocketHexes: H.filter(h => h.pocket).length,
    crossing: [...left].some(c => right.has(c))
  };
}

// A bridge's bow always points south (Matt, 2026-10-13). The bow is an offset along (-dy, dx), so its south component
// has the sign of dx. The first draw once picked a side; it is still drawn, so seeds keep the rest of their sequence.
function southBow(br, R2){ R2(); return (br.b[0] - br.a[0] >= 0 ? 1 : -1) * (.04 + R2() * .04); }

// Little mushrooms grow as colonies of clumps: a runner creeps along laying a clump at each step, wandering and now and
// then branching, so a colony has a direction and a shape rather than an even scatter (Matt, 2026-10-13: "clusters of
// clusters", less regular, a clear formation). `steer` keeps a runner to its surface; `ok` drops a mushroom that would
// land somewhere it cannot grow; `map` turns the runner's own coordinates into the Scene's.
function growColony(R2, x0, y0, dir0, o){
  const out = [], walkers = [{ x: x0, y: y0, dir: dir0, life: o.life }];
  let guard = 0;
  while(walkers.length && guard++ < 60){
    const w = walkers.pop();
    for(let i = 0; i < w.life; i++){
      const n = o.clump[0] + Math.floor(R2() * (o.clump[1] - o.clump[0] + 1));
      for(let k = 0; k < n; k++){
        const a = R2() * 6.283, d = o.spread * Math.pow(R2(), 1.5), px = w.x + Math.cos(a) * d, py = w.y + Math.sin(a) * d;
        if(o.ok && !o.ok(px, py)) continue;
        const [mx, my] = o.map ? o.map(px, py) : [px, py];
        out.push([mx, my, .04 + R2() * R2() * .12]);
      }
      if(o.steer){ const s = o.steer(w.x, w.y, w.dir); if(s.stop) break; w.dir = s.dir; }
      w.dir += (R2() - .5) * o.turn;
      const st = o.step * (.6 + R2() * .8); w.x += Math.cos(w.dir) * st; w.y += Math.sin(w.dir) * st;
      if(R2() < o.branch && walkers.length < 8) walkers.push({ x: w.x, y: w.y, dir: w.dir + (R2() < .5 ? -1 : 1) * (.5 + R2() * .8), life: Math.floor((w.life - i) * (.4 + R2() * .4)) });
    }
  }
  return out;
}
const turnToward = (dir, target, k) => { let d = target - dir; while(d > Math.PI) d -= 6.283; while(d < -Math.PI) d += 6.283; return dir + d * k; };

export { rngOf, makeNoise, mulberry32, smooth, contours, hexCentre, hexCorners, distPoly, hull, LS, LS_NAMES, RULED, CTRL, DEFAULTS, generate };
