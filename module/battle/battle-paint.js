/**
 * Battle Scenes from Section (foundry-system-index.csv row of that name) - the picture, chunk 1 of the build plan
 * (RULED 2026-10-14, Matt): a generated battle map painted in the region map's look (RULED 2026-10-13, Matt) onto a
 * canvas, R pixels to a hex.
 *
 * Copied from tools/battle-lab/battle-lab.html with the painted battle-map look taken out; tools/test-battle-layout.mjs
 * paints the same maps through the lab's page and this file and fails on any difference in what is drawn.
 */

import { rngOf, makeNoise, mulberry32, smooth, contours, hexCentre, hexCorners, distPoly, hull } from "./battle-layout.js";

// ---------- colour ----------
const hex2rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbStr = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, f) => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];
function hsl2rgb(h, s, l){ s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0) * 255, f(8) * 255, f(4) * 255]; }
// The region map's Landscape tints (region-paint.js, as ruled in the Region Lab 2026-10-03).
const TINT_HS = { "Featureless Sands": [45, 60], "Salt Pan": [50, 15], "Rocky Plain": [25, 30], "Dried-Up Lake": [35, 55], "Dried-Up River": [185, 55],
  "Towering Monoliths": [0, 25], "Mesas": [15, 70], "Hills": [70, 55], "Lone Mountain": [290, 45], "Toxic Lake": [100, 65], "Toxic River": [150, 60],
  "Fungal Forest": [325, 60], "Crystal Growths": [265, 60], "Windswept Plateau": [195, 50], "Mountainous": [230, 45], "Winding Canyons": [28, 75],
  "Abandoned City": [0, 0], "Cactus Fields": [125, 50], "Riddled with Caves": [20, 40], "Garbage-Strewn Wastes": [55, 70] };
const tintRgb = ls => { const v = TINT_HS[ls] || [220, 30]; return hsl2rgb(v[0], v[1], 78); };
const SURROUND = "#0d1533", CREST = hsl2rgb(219, 60, 94);

// ---------- painting the picture ----------
/**
 * The rock, liquid and riverbed fields for the painter's pixel loop, quick enough for a full-size Scene. The lab works
 * out every mass at every pixel; at 100 pixels a hex that took 16 seconds for a forked toxic river (measured in Node,
 * 2026-10-14). The painter reads these fields only above -0.2 - below it every use is 0 or false - so any value under
 * -0.2 paints the same pixel. Each mass is a fixed reach less a distance (its noise is at most 1 either way), so its
 * value can only rise one unit for each hex moved: for each one-hex cell, the masses that cannot reach -0.2 anywhere
 * in it are left out, and a pixel with none left reads -99. A canyon's inverted path is never left out.
 * tools/test-battle-layout.mjs holds the result to the lab's own pixels.
 */
const QUICK_FLOOR = -.2, CELL_REACH = Math.SQRT1_2;
function fieldsFor(W){
  const { Wu, Hu } = W, nx = Math.ceil(Wu) + 1, ny = Math.ceil(Hu) + 1;
  const reach = (m, x, y) => {
    if(m.t === "blob") return m.r * (1 + Math.abs(m.amp) * 1.6) - Math.hypot(x - m.x, y - m.y);
    if(m.t === "edge"){
      const s = m.side === "top" ? y : m.side === "bottom" ? Hu - y : m.side === "left" ? x : Wu - x;
      return (m.wobble != null ? m.depth + Math.abs(m.wobble) * 2.4 * (1 + Math.abs(m.bias)) : Math.abs(m.depth) * (1 + Math.abs(m.amp) * 1.2)) - s;
    }
    return m.inv ? Infinity : m.hw * (1 + Math.abs(m.amp)) - distPoly(x, y, m.pts);
  };
  const cellsOf = list => { const cells = [];
    for(let j = 0; j < ny; j++) for(let i = 0; i < nx; i++) cells.push(list.filter(m => reach(m, i + .5, j + .5) + CELL_REACH >= QUICK_FLOOR));
    return cells; };
  const fieldOf = list => { const cells = cellsOf(list);
    return (x, y) => { const L = cells[Math.min(ny - 1, Math.max(0, Math.floor(y))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x)))];
      let v = -99; for(const m of L){ const q = W.massVal(m, x, y); if(q > v) v = q; } return v; }; };
  const rock = fieldOf(W.M.rock), liquid = fieldOf(W.M.liquid);
  return {
    rockAt: (x, y) => rock(x, y) - W.supp(x, y),
    liquidAt: (x, y) => { let v = liquid(x, y) - W.supp(x, y); for(const h of W.M.holes){ const d = Math.hypot(x - h.x, y - h.y) - h.r; if(d < v) v = d; } return v; },
    bedAt: fieldOf(W.M.bed)
  };
}

function paintScene(W, R){
  const { Wu, Hu, L, o, noise } = W;
  const w = Math.max(1, Math.ceil(Wu * R)), h = Math.max(1, Math.ceil(Hu * R)), N = w * h;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"), img = g.createImageData(w, h), px = img.data;
  const K = new Float32Array(N), Q = new Float32Array(N), Bd = new Float32Array(N), Hh = new Float32Array(N), Du = new Float32Array(N);
  // dunes: ridged noise across the wind, warped so crests curve, masked so they fade out at their ends
  const dn = L.dunes ? makeNoise(o.seed + "|dunes") : null, sp = o.duneSpacing, dh = o.duneHeight / 100, dw = o.duneWidth / 100, dl = o.duneLength / 100;
  const da = dn ? rngOf(o.seed + "|wind")() * Math.PI : 0, dc = Math.cos(da), ds = Math.sin(da);
  const duneAt = (x, y) => {
    let u = x * dc + y * ds, v = -x * ds + y * dc;
    // crests run across the wind, one every `sp` hexes, bent by a slow warp
    const ph = u / sp + 1.2 * dn.fbm(v / (sp * 2.2), u / (sp * 3), 2), t = ph - Math.floor(ph);
    // windward slope rises over 70% of the gap, the lee falls over the last 30%
    // a wider dune holds its height further down both slopes
    const prof = t < .7 ? Math.pow(t / .7, 1.6 / dw) : Math.pow((1 - t) / .3, .8 / dw);
    // each crest fades out along its length; a longer dune fades out later
    const mask = smooth(-.3 - .15 * (dl - 1), .12, dn.fbm(v / (sp * 1.8 * dl) + Math.floor(ph) * 7.3, u / (sp * 6), 2));
    return prof * mask;
  };
  // a lakebed's bowl: lowest near a centre a little off the middle, rising to an uneven rim (asked 2026-10-13, Matt)
  const bw = L.bowl ? rngOf(o.seed + "|bowl") : null, bcx = bw ? Wu * (.4 + bw() * .2) : 0, bcy = bw ? Hu * (.4 + bw() * .2) : 0, bd = (o.bowlDepth ?? 100) / 100;
  const bowlAt = (x, y) => {
    const dx = (x - bcx) / (Wu * .62), dy = (y - bcy) / (Hu * .62);
    const r = Math.hypot(dx, dy) * (1 + .22 * noise.fbm(x * .12 + 40, y * .12 - 40, 3));
    return -1.6 * bd * (1 - smooth(0, 1, r));
  };
  const rel = o.relief / 100 * (L.relief ?? .5), rs = L.rs || 4, hasRock = W.M.rock.length > 0, hasLiq = W.M.liquid.length > 0, hasBed = W.M.bed.length > 0;
  const quick = fieldsFor(W);
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
    const ux = (x + .5) / R, uy = (y + .5) / R, i = y * w + x;
    const e =noise.fbm(ux / rs + 11.3, uy / rs + 7.1, 4) * rel;
    const k = hasRock ? quick.rockAt(ux, uy) : -99;
    K[i] = k; Q[i] = hasLiq ? quick.liquidAt(ux, uy) : -99; Bd[i] = hasBed ? quick.bedAt(ux, uy) : -99;
    const du = dn ? duneAt(ux, uy) * dh : 0; Du[i] = du;
    if(L.slope && W.peaks){   // two or three peaks: the ground is as high as the highest slope over it, saddles between
      let hgt = 0;
      for(const p of W.peaks){ const d = Math.hypot(ux - p.x, uy - p.y) / p.r, th = Math.atan2(uy - p.y, ux - p.x); hgt = Math.max(hgt, p.h * (1 - Math.pow(d, 1.15)) + .05 * Math.sin(th * p.spurs + p.ph + d * 3) * Math.min(1, d * 2)); }
      Hh[i] = (Math.max(0, hgt) * .86 + .06 - .5) / .22 + e * 1.2; continue;
    }
    Hh[i] = e * 2.4 + du * 2.6 + (bw ? bowlAt(ux, uy) : 0) + (L.drop ? -1.6 : 1.5) * smooth(-.05, .5, k) - (Bd[i] > 0 ? .25 * smooth(0, .4, Bd[i]) : 0);
  }
  {
    const tint = tintRgb(W.lsName), B = o.bands, band = new Int16Array(N), base = [];
    const edgeTint = L.rockHS ? hsl2rgb(L.rockHS[0], L.rockHS[1], 78) : tint;   // a rock edge in the Landscape's rock colour, if it has one
    for(let i = 0; i < N; i++){
      const v0 = .5 + Hh[i] * .22, v = Math.max(0, Math.min(.999, v0));
      const b = B > 0 ? Math.min(B - 1, Math.floor(v * B)) : 0; band[i] = b;
      const vv = B > 0 ? (b + .5) / B : v, Lm = Math.max(6, Math.min(70, 36 + .75 * 40 * (vv - .5)));
      let c = hsl2rgb(219, 55, Lm);
      if(Du[i] > .5) c = mixc(c, CREST, Math.min(.85, (Du[i] - .5) * 2));   // a dune's crest: the ground's blue fading to near white (RULED 2026-10-13, Matt)
      if(Bd[i] > 0) c = mixc(c, tint, .14);
      if(Q[i] > 0) c = mixc(c, tint, .26 + .08 * Math.min(1, Q[i]));   // more see-through (Matt, 2026-10-13)
      if(hasRock && Math.abs(K[i]) < .05) c = mixc(c, edgeTint, .8);
      base.push(c);
    }
    const line = hsl2rgb(219, 60, 16);
    for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){
      const i = y * w + x; let c = base[i];
      if(B > 0 && ((x + 1 < w && band[i + 1] !== band[i]) || (y + 1 < h && band[i + w] !== band[i]))) c = mixc(c, line, .6);
      px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.setTransform(R, 0, 0, R, 0, 0);
  g.lineCap = "round"; g.lineJoin = "round";
  drawFeatures(g, W, R, { Bd, K, w, h });
  return cv;
}

function pathOf(g, p, close = true){ g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if(close) g.closePath(); }
function drawFeatures(g, W, R, fields){
  const { L, o } = W, tint = tintRgb(W.lsName), ta = o.terrainAlpha / 100;
  const lineOf = col => (a = 1) => rgbStr(col, Math.min(1, ta * 1.5 * a)), fillOf = col => (a = 1) => rgbStr(col, ta * .35 * a);
  const regLine = lineOf(tint), regFill = fillOf(tint);
  // a Landscape may give its rocks a colour of their own
  const rockCol = L.rockHS ? hsl2rgb(L.rockHS[0], L.rockHS[1], 78) : tint, rockLine = lineOf(rockCol), rockFill = fillOf(rockCol);
  // each cactus its own green: the Landscape's hue and saturation nudged a little either way (Matt, 2026-10-13)
  const cactusHS = TINT_HS[W.lsName] || [125, 50];
  const greenOf = f => { const R3 = mulberry32(f.s + 41), c = hsl2rgb(cactusHS[0] + (R3() - .5) * 36, Math.max(20, cactusHS[1] + (R3() - .5) * 30), 74 + R3() * 8); f.green = c; return [lineOf(c), fillOf(c)]; };
  const px1 = 1 / R;

  // a drop's cliff face, seen from the south as an isometric map would show it (Matt, 2026-10-13, from a sketch): the
  // edge pushed straight down the screen, the face filled between wherever the edge faces south, vertical lines where
  // it turns, all clipped to the low ground so it never covers the plateau. A north drop faces away and shows none.
  const drop = W.M.rock.find(m => m.kind === "drop");
  if(drop && fields.K){
    const H = W.cliffH || 1.5, lines = contours(W.rockAt, W.Wu, W.Hu, .15);
    const c = document.createElement("canvas"); c.width = g.canvas.width; c.height = g.canvas.height;
    const q = c.getContext("2d"); q.setTransform(R, 0, 0, R, 0, 0); q.lineCap = "round"; q.lineJoin = "round";
    const faces = (a, b) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; let nx = -dy / L, ny = dx / L; if(W.rockAt(mx + nx * .1, my + ny * .1) < 0){ nx = -nx; ny = -ny; } return ny > .05; };
    const edges = [], turns = [];
    for(const l of lines) for(let i = 1; i < l.length; i++){
      const a = l[i - 1], b = l[i], v = faces(a, b);
      if(v){ edges.push([a, b]); pathOf(q, [a, b, [b[0], b[1] + H], [a[0], a[1] + H]]); q.fillStyle = "rgba(8,14,38,.6)"; q.fill(); }
      if(i > 1 && v !== faces(l[i - 2], a)) turns.push(a);   // where the face starts or stops showing: a vertical side
    }
    q.beginPath(); edges.forEach(([a, b], i) => { if(i % 3) return; const l2 = H * (.5 + .5 * Math.abs(Math.sin(a[0] * 5.1 + a[1] * 3.7))); q.moveTo(a[0], a[1]); q.lineTo(a[0], a[1] + l2); });
    q.strokeStyle = rgbStr(tint, .3); q.lineWidth = Math.max(px1, .02); q.stroke();
    q.beginPath(); for(const t of turns){ q.moveTo(t[0], t[1]); q.lineTo(t[0], t[1] + H); } q.strokeStyle = rgbStr(tint, .8); q.lineWidth = Math.max(px1, .04); q.stroke();
    q.beginPath(); for(const [a, b] of edges){ q.moveTo(a[0], a[1] + H); q.lineTo(b[0], b[1] + H); } q.strokeStyle = rgbStr(tint, .55); q.lineWidth = Math.max(px1, .03); q.stroke();
    // only on the low ground
    const { K, w, h } = fields, m = q.getImageData(0, 0, w, h), d = m.data;
    for(let i = 0; i < w * h; i++) d[i * 4 + 3] *= smooth(-.02, .04, K[i]);
    q.putImageData(m, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
    g.beginPath(); for(const l of lines) l.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = rgbStr(tint, .85); g.lineWidth = Math.max(px1, .05); g.stroke();
  }

  // a tiered formation in its bay (Matt's sketch, 2026-10-13): shaded a little lighter, rising toward the rim, its
  // tiers nested round the bay's back point, each smaller than the last
  // a ruined city's streets: sidewalks, roads and alleys over them, cracks and potholes in the roads
  if(W.streets){
    const S2 = W.streets;
    // ruined kerbs (Matt, 2026-10-13): every edge wobbles a little along its length and breaks off here and there
    const rough = (q, seed) => { const R3 = mulberry32(seed), out = [];
      for(let e = 0; e < 4; e++){ const a = q[e], b = q[(e + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / .3)), nx = -(b[1] - a[1]) / (L || 1), ny = (b[0] - a[0]) / (L || 1);
        for(let k = 0; k < n; k++){ const t = k / n, j = (R3() - .5) * .14; out.push([a[0] + (b[0] - a[0]) * t + nx * j, a[1] + (b[1] - a[1]) * t + ny * j, R3() < .12]); } }
      return out; };
    const strokeRough = (pts, style, lw) => { g.strokeStyle = style; g.lineWidth = Math.max(px1, lw); g.beginPath();
      for(let i = 0; i < pts.length; i++){ const p = pts[i], q2 = pts[(i + 1) % pts.length]; if(p[2]) continue; g.moveTo(p[0], p[1]); g.lineTo(q2[0], q2[1]); } g.stroke(); };
    const walks = S2.walks.map((q, i) => rough(q, 101 + i)), roads = S2.roads.map((q, i) => rough(q, 211 + i)), alleys = S2.alleys.map((q, i) => rough(q, 307 + i));
    // Where streets cross, nothing may be drawn twice (Matt, 2026-10-13: the doubled shading read as sunken squares):
    // each layer is filled as one shape, and an edge is never drawn across another street's surface.
    const union = (list, style) => { g.beginPath(); for(const p of list){ p.forEach((q2, i) => i ? g.lineTo(q2[0], q2[1]) : g.moveTo(q2[0], q2[1])); g.closePath(); } g.fillStyle = style; g.fill("nonzero"); };
    const outside = list => { for(const p of list){ g.beginPath(); g.rect(-50, -50, W.Wu + 100, W.Hu + 100); p.forEach((q2, i) => i ? g.lineTo(q2[0], q2[1]) : g.moveTo(q2[0], q2[1])); g.closePath(); g.clip("evenodd"); } };
    const ways = roads.concat(alleys);
    union(walks, rgbStr(tint, .1));
    g.save(); outside(ways); for(const p of walks) strokeRough(p, rgbStr(tint, .35), .025); g.restore();
    union(ways, "rgba(10,18,44,.28)");
    ways.forEach((p, i) => { g.save(); outside(ways.filter((_, j) => j !== i)); strokeRough(p, i < roads.length ? rgbStr(tint, .5) : rgbStr(tint, .3), i < roads.length ? .03 : .02); g.restore(); });
    g.strokeStyle = rgbStr(tint, .3); g.lineWidth = Math.max(px1, .02);
    for(const c of S2.cracks){ g.beginPath(); c.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
    for(const h of S2.holes){ g.beginPath(); g.arc(h.c[0], h.c[1], h.r, 0, 6.283); g.fillStyle = "rgba(6,10,28,.3)"; g.fill(); g.stroke(); }
  }
  if(W.containers) for(const c of W.containers){
    g.save(); g.translate(c.x, c.y); g.rotate(c.a); g.fillStyle = rgbStr(tint, .22); g.strokeStyle = rgbStr(tint, .85); g.lineWidth = Math.max(px1, .035);
    if(c.box){ g.fillRect(-c.s, -c.s, c.s * 2, c.s * 2); g.strokeRect(-c.s, -c.s, c.s * 2, c.s * 2); g.beginPath(); g.moveTo(-c.s, -c.s); g.lineTo(c.s, c.s); g.moveTo(c.s, -c.s); g.lineTo(-c.s, c.s); g.lineWidth = Math.max(px1, .02); g.stroke(); }
    else { g.beginPath(); g.arc(0, 0, c.s, 0, 6.283); g.fill(); g.stroke(); g.beginPath(); g.arc(0, 0, c.s * .55, 0, 6.283); g.lineWidth = Math.max(px1, .02); g.stroke(); }
    g.restore();
  }

  // The spur is shaded a little lighter than the floor, each tier a step up toward the wall.
  if(W.stairs) for(const st of W.stairs){
    const outer = st.tiers[st.tiers.length - 1];
    // a scree pile shows as its rock, faintly fanned: no tier lines
    if(st.kind === "scree"){ pathOf(g, outer.concat(st.base.slice().reverse())); g.fillStyle = rgbStr(tint, .08); g.fill(); continue; }
    pathOf(g, outer.concat(st.base.slice().reverse())); g.fillStyle = rgbStr(tint, .1); g.fill();
    for(let k = st.tiers.length - 1; k >= 0; k--){ pathOf(g, st.tiers[k].concat(st.base.slice().reverse())); g.fillStyle = rgbStr(tint, .05); g.fill(); }
    g.strokeStyle = rgbStr(tint, .65); g.lineWidth = Math.max(px1, .03);
    for(const t of st.tiers){ g.beginPath(); t.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
  }

  // a trail is traced by tinting the hexes it passes through, not drawn as a band over the ground, which clashed with
  // it (Matt, 2026-10-13); no outline, so it sits in the ground's own grid
  if(W.trails){
    g.beginPath();   // one path, one fill: no brighter seams where neighbouring hexes meet
    for(let Rw = 0; Rw < o.rows; Rw++) for(let c = 0; c < o.cols; c++){
      const p = hexCentre(c, Rw);
      if(!W.trails.some(t => distPoly(p.x, p.y, t.pts) < .58)) continue;
      hexCorners(p.x, p.y).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    }
    g.fillStyle = rgbStr(tint, .26); g.fill("nonzero");
  }

  // ground marks: cracks, dunes, streaks
  if(W.cracks){
    const c = document.createElement("canvas"); c.width = g.canvas.width; c.height = g.canvas.height;
    const q = c.getContext("2d"); q.setTransform(R, 0, 0, R, 0, 0); q.lineJoin = "round";
    for(const p of W.cracks.polys){ if(p.length < 3) continue; pathOf(q, p);
      q.strokeStyle = rgbStr(tint); q.lineWidth = Math.max(px1, .035); q.stroke();
    }
    if(W.cracks.within === "bed"){
      // keep only the cracks inside the riverbed, fading out at its banks
      const { Bd, w, h } = fields, m = q.getImageData(0, 0, w, h), d = m.data;
      for(let i = 0; i < w * h; i++) d[i * 4 + 3] *= smooth(-.1, .35, Bd[i]);
      q.putImageData(m, 0, 0);
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = ta * .8; g.drawImage(c, 0, 0); g.restore();
  }
  for(const d of W.dunes){
    pathOf(g, d, false); g.strokeStyle = regLine(.8); g.lineWidth = Math.max(px1, .05); g.stroke();
  }
  for(const s of W.streaks){ g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.strokeStyle = regLine(.5); g.lineWidth = Math.max(px1, .025); g.stroke(); }

  // small scatter
  for(const s of W.stones){
    g.save(); g.translate(s.x, s.y); g.rotate(s.a); g.scale(1, s.e);
    g.beginPath(); g.arc(0, 0, s.r, 0, 6.283); g.fillStyle = rockLine(.7); g.fill();
    g.restore();
  }
  for(const j of W.junk){
    if(W.junkOnTop) continue;   // junk spilling over the heaps is drawn after them, below
    drawJunk(g, j, regLine, px1);
  }
  for(const s of W.scrub){
    const R2 = mulberry32(s.s), c = s.col ? hex2rgb(s.col) : [96, 104, 58];
    for(let k = 0; k < 4; k++){ const a = R2() * 6.28, d = R2() * s.r * .6, r = s.r * (.35 + R2() * .35), x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
      g.beginPath(); g.arc(x, y, r, 0, 6.283);
      if(s.col){ g.fillStyle = rgbStr(c, Math.min(1, ta * .45)); g.fill(); g.strokeStyle = rgbStr(c, Math.min(1, ta * 1.4)); g.lineWidth = Math.max(px1, .025); g.stroke(); }   // scrub with its own colour keeps it (Matt, 2026-10-13: dead scrub brown, apart from the toxic tint)
      else { g.fillStyle = regLine(.18); g.fill(); g.strokeStyle = regLine(.7); g.lineWidth = Math.max(px1, .025); g.stroke(); } }   // filled, so a bush takes up its ground (Matt, 2026-10-13)
  }

  // ripples round each stone standing in the liquid, in the liquid's tint (Matt, 2026-10-13)
  for(const h of W.M.holes){
    const R2 = mulberry32(Math.floor(h.x * 1000 + h.y * 7919));
    for(const [gap, a] of [[.16, .75], [.36, .4]]){
      g.beginPath();
      const ph = R2() * 6.28, n = 48;
      let pen = false;   // only on the liquid, never out over a bank
      for(let k = 0; k <= n; k++){ const t = k / n * 6.283, rr2 = h.r + gap + Math.sin(t * 5 + ph) * .03; const x = h.x + Math.cos(t) * rr2, y = h.y + Math.sin(t) * rr2;
        const wet = W.liquidAt(x, y) > .05; if(wet && pen) g.lineTo(x, y); else if(wet) g.moveTo(x, y); pen = wet; }
      g.strokeStyle = rgbStr(tint, Math.min(1, a * ta * 1.5)); g.lineWidth = Math.max(px1, .035); g.stroke();
    }
  }

  // features, back to front
  const F = W.F.slice().sort((a, b) => a.y - b.y);
  for(const f of F){
    const [ln, fl] = f.k === "boulder" ? [rockLine, rockFill] : f.k === "cactus" ? greenOf(f) : [regLine, regFill];
    drawRegionFeature(g, f, ln, fl, px1);
  }
  if(W.junkOnTop) for(const j of W.junk) drawJunk(g, j, regLine, px1);
  // little-mushroom colonies, on top of the caps and stalks they grow on
  if(W.sprouts.length) drawColonySpots(g, W.sprouts, regLine, regFill, px1);
  for(const s of W.spores){ g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.283); g.fillStyle = regLine(.6); g.fill(); }
}

function drawJunk(g, j, line, px1){
  g.save(); g.translate(j.x, j.y); g.rotate(j.a);
  if(j.t === 3){ g.beginPath(); g.arc(0, 0, j.w * .45, 0, 6.283); g.strokeStyle = line(.85); g.lineWidth = Math.max(px1, j.w * .2); g.stroke(); }
  else if(j.t === 4){ g.fillStyle = line(.35); g.fillRect(-j.w / 2, -j.h / 2, j.w, j.h); g.strokeStyle = line(.85); g.lineWidth = Math.max(px1, .025); g.strokeRect(-j.w / 2, -j.h / 2, j.w, j.h); g.strokeRect(-j.w * .32, -j.h * .28, j.w * .64, j.h * .56); }
  else if(j.t === 5){ g.strokeStyle = line(.8); g.lineWidth = Math.max(px1, j.h); g.lineCap = "round"; g.beginPath(); g.moveTo(-j.w / 2, 0); g.lineTo(j.w / 2, 0); g.stroke(); g.lineCap = "butt"; }
  else if(j.t === 6){ g.strokeStyle = line(.8); g.lineWidth = Math.max(px1, .02); for(const k of [1, .66, .33]){ g.beginPath(); g.arc(0, 0, j.w * k, 0, 6.283); g.stroke(); } }
  else { g.fillStyle = line(.45 + j.t * .15); g.fillRect(-j.w / 2, -j.h / 2, j.w, j.h); }
  g.restore();
}

// a mountain bridge: a slight bow, a faint shadow below it narrower than the deck, and now and then a gap where it has
// broken, its ropes hanging loose and a plank or two dangling askew (Matt, 2026-10-13)
function drawBridge(g, f, px1){
  const R2 = mulberry32(f.s), wood = [181, 141, 98], dark = [110, 80, 52];
  const [ax, ay] = f.a, [bx, by] = f.b, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, W2 = f.w / 2;
  // the centreline bows sideways by `bow` of its length at the middle; t runs 0..1 along it
  const at = t => { const o = Math.sin(Math.PI * t) * f.bow * L; return [ax + dx * t + nx * o, ay + dy * t + ny * o]; };
  const tan = t => { const [x0, y0] = at(Math.max(0, t - .01)), [x1, y1] = at(Math.min(1, t + .01)), l = Math.hypot(x1 - x0, y1 - y0) || 1; return [(x1 - x0) / l, (y1 - y0) / l]; };
  // the deck's planks; a broken bridge keeps only two or three at each end (Matt, 2026-10-13)
  const n = Math.max(6, Math.round(L / .2)), keepA = 2 + Math.floor(R2() * 2), keepB = 2 + Math.floor(R2() * 2);
  const gap = f.broken ? [Math.min(.45, keepA / n), Math.max(.55, 1 - keepB / n)] : null, inGap = t => gap && t > gap[0] && t < gap[1];
  const sideLine = (s, from, to) => { g.beginPath(); for(let k = 0; k <= 30; k++){ const t = from + (to - from) * k / 30, [x, y] = at(t), [tx, ty] = tan(t); const px = x - ty * W2 * s, py = y + tx * W2 * s; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); };
  // the shadow bends more than the bridge, sagging down the slope below it toward the middle (Matt, 2026-10-13)
  const sag = .3 + L * .12;
  // It starts right under each end of the bridge, so it never reaches past the deck, and narrows to a third of that
  // width at the middle (Matt, 2026-10-13). A broken bridge throws shadow only from what is left of it.
  const sc = t => { const o = Math.sin(Math.PI * t) * f.bow * L * 2.5; return [ax + dx * t + nx * o, ay + dy * t + ny * o + Math.sin(Math.PI * t) * sag]; };
  // which boards are there: an intact bridge misses the odd one, never at its ends; chosen first, from their own
  // stream, so the shadow can leave a gap under each missing board (Matt, 2026-10-13)
  const R3 = mulberry32(f.s ^ 0x5bd1e995), present = [];
  for(let k = 0; k < n; k++){ const t = (k + .5) / n; present.push(!inGap(t) && (gap || k === 0 || k === n - 1 || R3() >= .07)); }
  const runs = []; for(let k = 0; k < n; k++){ if(!present[k]) continue; if(runs.length && runs[runs.length - 1][1] === k / n) runs[runs.length - 1][1] = (k + 1) / n; else runs.push([k / n, (k + 1) / n]); }
  for(const [from, to] of runs){
    const left = [], right = [];
    for(let k = 0; k <= 30; k++){
      const t = from + (to - from) * k / 30, [x, y] = sc(t), [x0, y0] = sc(Math.max(0, t - .01)), [x1, y1] = sc(Math.min(1, t + .01));
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, px = -(y1 - y0) / l, py = (x1 - x0) / l, hw = W2 * .6 * (1 - .5 * Math.sin(Math.PI * t));   // half the end width at the middle (Matt, 2026-10-13)
      left.push([x + px * hw, y + py * hw]); right.push([x - px * hw, y - py * hw]);
    }
    pathOf(g, left.concat(right.reverse())); g.fillStyle = "rgba(6,10,28,.18)"; g.fill();   // a little fainter (Matt, 2026-10-13)
  }
  // debris below a broken bridge: fallen boards and splinters on the ground beneath the gap
  if(gap){
    const m = 4 + Math.floor(R2() * 5);
    for(let k = 0; k < m; k++){
      const t = gap[0] + (gap[1] - gap[0]) * R2(), [x, y] = at(t), dy2 = .5 + Math.sin(Math.PI * t) * sag + (R2() - .3) * .6, side = (R2() - .5) * f.w * 1.6, l = W2 * (.4 + R2() * 1.1);
      g.save(); g.translate(x + nx * side, y + ny * side + dy2); g.rotate(R2() * Math.PI); g.fillStyle = rgbStr(shade(wood, .55 + R2() * .2), .85); g.fillRect(-l / 2, -.05, l, .1); g.restore();
    }
  }
  // the deck: planks laid across, square to the curve; an intact bridge is missing the odd one
  for(let k = 0; k < n; k++){
    const t = (k + .5) / n; if(!present[k]) continue;
    const [x, y] = at(t), [tx, ty] = tan(t), hl = L / n * .42, jit = (R2() - .5) * .05;
    pathOf(g, [[x - tx * hl - ty * (W2 + jit), y - ty * hl + tx * (W2 + jit)], [x + tx * hl - ty * (W2 + jit), y + ty * hl + tx * (W2 + jit)], [x + tx * hl + ty * (W2 - jit), y + ty * hl - tx * (W2 - jit)], [x - tx * hl + ty * (W2 - jit), y - ty * hl - tx * (W2 - jit)]]);
    g.fillStyle = rgbStr(shade(wood, .85 + R2() * .25), .95); g.fill();
  }
  // the ropes, one each side; broken, they stop short of the gap and hang down from each side
  g.strokeStyle = rgbStr(dark, .9); g.lineWidth = Math.max(px1, .035);
  for(const s of [-1, 1]){
    if(!gap){ sideLine(s, 0, 1); continue; }
    sideLine(s, 0, gap[0]); sideLine(s, gap[1], 1);
    for(const t of gap){ const [x, y] = at(t), [tx, ty] = tan(t), px = x - ty * W2 * s, py = y + tx * W2 * s, dir = t === gap[0] ? 1 : -1;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + tx * dir * .25, py + ty * dir * .25 + .3, px + tx * dir * .12, py + .5 + R2() * .2); g.stroke(); }
  }
  // a plank or two hanging askew from the broken ends
  if(gap) for(const t of gap){ if(R2() < .3) continue; const [x, y] = at(t), a = (R2() - .5) * 1.2, l = W2 * 1.2;
    g.save(); g.translate(x, y + .25); g.rotate(f.ang + Math.PI / 2 + a); g.fillStyle = rgbStr(shade(wood, .75), .9); g.fillRect(-l / 2, -.06, l, .12); g.restore(); }
  // a post at each corner
  g.fillStyle = rgbStr(dark);
  for(const t of [0, 1]){ const [x, y] = at(t), [tx, ty] = tan(t); for(const s of [-1, 1]) g.fillRect(x - ty * W2 * s - .07, y + tx * W2 * s - .07, .14, .14); }
}
function drawCrossing(g, f, px1){
  if(f.type === "bridge" && f.a){ drawBridge(g, f, px1); return; }
  const R2 = mulberry32(f.s), wood = [181, 141, 98], dark = [110, 80, 52], metal = [205, 212, 222];
  g.save(); g.translate(f.x, f.y); g.rotate(f.ang);
  const L = f.len / 2, W2 = f.w / 2;
  g.lineJoin = "round";
  if(f.type === "planks"){
    const n = 2 + Math.floor(R2() * 2), pw = f.w / n;
    for(let k = 0; k < n; k++){
      const y0 = -W2 + k * pw + (R2() - .5) * .04, dx = (R2() - .5) * .3;
      g.save(); g.rotate((R2() - .5) * .05);
      g.fillStyle = rgbStr(shade(wood, .9 + R2() * .2), .92); g.fillRect(-L + dx, y0, f.len, pw * .86);
      g.strokeStyle = rgbStr(dark, .9); g.lineWidth = Math.max(px1, .025); g.strokeRect(-L + dx, y0, f.len, pw * .86);
      g.restore();
    }
    for(const bx of [-L * .55, L * .5]){ g.fillStyle = rgbStr(shade(wood, .75), .95); g.fillRect(bx - .07, -W2 - .08, .14, f.w + .16); g.strokeStyle = rgbStr(dark); g.strokeRect(bx - .07, -W2 - .08, .14, f.w + .16); }
  } else if(f.type === "bridge"){
    // a plank deck laid across, a rope along each side, a pair of posts at each end
    const n = Math.max(4, Math.round(f.len / .2));
    for(let k = 0; k < n; k++){ const x = -L + (k + .5) * f.len / n, jit = (R2() - .5) * .04; g.fillStyle = rgbStr(shade(wood, .85 + R2() * .25), .95); g.fillRect(x - f.len / n * .42, -W2 + jit, f.len / n * .84, f.w); }
    g.strokeStyle = rgbStr(dark, .9); g.lineWidth = Math.max(px1, .035);
    g.beginPath(); g.moveTo(-L, -W2); g.lineTo(L, -W2); g.moveTo(-L, W2); g.lineTo(L, W2); g.stroke();
    g.fillStyle = rgbStr(dark); for(const sx of [-1, 1]) for(const sy of [-1, 1]) g.fillRect(sx * L - .07, sy * W2 - .07, .14, .14);
  } else if(f.type === "trunk"){
    g.beginPath(); g.moveTo(-L, -W2); g.lineTo(L, -W2 * .8); g.arc(L, 0, W2 * .8, -Math.PI / 2, Math.PI / 2); g.lineTo(-L, W2); g.arc(-L, 0, W2, Math.PI / 2, Math.PI * 1.5); g.closePath();
    g.fillStyle = rgbStr(shade(wood, .85), .95); g.fill(); g.strokeStyle = rgbStr(dark); g.lineWidth = Math.max(px1, .03); g.stroke();
    g.beginPath(); for(let k = 0; k < 4; k++){ const yy = -W2 * .6 + k * W2 * .4, x0 = -L + R2() * .4; g.moveTo(x0, yy); g.lineTo(x0 + f.len * (.4 + R2() * .4), yy + (R2() - .5) * .05); } g.strokeStyle = rgbStr(dark, .6); g.lineWidth = Math.max(px1, .02); g.stroke();
    for(let k = 0; k < 1 + Math.floor(R2() * 2); k++){ const bx = -L * .3 + R2() * L, sd = R2() < .5 ? -1 : 1; g.beginPath(); g.moveTo(bx, sd * W2 * .7); g.lineTo(bx + .25, sd * (W2 + .3)); g.strokeStyle = rgbStr(shade(wood, .7)); g.lineWidth = .08; g.stroke(); }
  } else {
    g.strokeStyle = rgbStr(metal, .95); g.lineWidth = .07; g.lineCap = "round";
    g.beginPath(); g.moveTo(-L, -W2); g.lineTo(L, -W2); g.moveTo(-L, W2); g.lineTo(L, W2); g.stroke();
    const n = Math.max(3, Math.round(f.len / .55)); g.lineWidth = .045; g.beginPath();
    for(let k = 0; k <= n; k++){ const x = -L + k * f.len / n; g.moveTo(x, -W2); g.lineTo(x, W2); if(k < n){ g.moveTo(x, k % 2 ? -W2 : W2); g.lineTo(x + f.len / n, k % 2 ? W2 : -W2); } }
    g.stroke();
  }
  g.restore();
}

function drawColonySpots(g, spots, line, fill, px1){
  for(const [x, y, r] of spots){
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fillStyle = fill(2.4); g.fill(); g.strokeStyle = line(); g.lineWidth = Math.max(px1, .015); g.stroke();
    if(r > .05){ g.beginPath(); g.arc(x, y, r * .3, 0, 6.283); g.fillStyle = line(.8); g.fill(); }
  }
}
// The three cactus kinds, modelled on Matt's photographs (2026-10-13), each varying from plant to plant.
function drawCactus(g, f, line, fill, px1){
  const R = mulberry32(f.s + 17), r = f.r, spine = "rgba(244,222,120,.85)", areole = "rgba(250,230,130,.75)";
  const ribbed = (x, y, rad, a) => {   // a ribbed disc seen from above: darker, dotted with yellow, yellow spines at its rim (Matt, 2026-10-13)
    g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fillStyle = fill(2.2 * a); g.fill(); g.fillStyle = "rgba(6,16,20,.32)"; g.fill();
    g.strokeStyle = line(.9); g.lineWidth = Math.max(px1, rad * .1); g.stroke();
    const n = 10 + Math.floor(rad * 20);
    g.beginPath(); for(let k = 0; k < n; k++){ const t = k / n * 6.283; g.moveTo(x + Math.cos(t) * rad * .3, y + Math.sin(t) * rad * .3); g.lineTo(x + Math.cos(t) * rad * .9, y + Math.sin(t) * rad * .9); }
    g.strokeStyle = line(.45); g.lineWidth = Math.max(px1, rad * .05); g.stroke();
    // areoles: yellow dots along each rib
    g.fillStyle = areole;
    for(let k = 0; k < n; k++){ const t = (k + .5) / n * 6.283; for(const d of [.45, .65, .85]){ g.beginPath(); g.arc(x + Math.cos(t) * rad * d, y + Math.sin(t) * rad * d, Math.max(px1 * .6, rad * .035), 0, 6.283); g.fill(); } }
    // short spines sticking out all round the rim
    g.beginPath(); for(let k = 0; k < n * 2; k++){ const t = (k + .25) / (n * 2) * 6.283, l = rad * (.12 + R() * .1); g.moveTo(x + Math.cos(t) * rad, y + Math.sin(t) * rad); g.lineTo(x + Math.cos(t) * (rad + l), y + Math.sin(t) * (rad + l)); }
    g.strokeStyle = spine; g.lineWidth = Math.max(px1, rad * .025); g.stroke();
    g.beginPath(); g.arc(x, y, rad * .28, 0, 6.283); g.fillStyle = line(.7); g.fill();
  };
  if(f.type === "saguaro"){
    // a central disc; limbs reaching out, darker toward the trunk, to smaller discs at their tips
    const n = 3 + Math.floor(R() * 5), c = r * (.4 + R() * .12), tips = [];
    // most limbs tight to the trunk; now and then one reaching far out (Matt, 2026-10-13)
    for(let k = 0; k < n; k++){ const a = k / n * 6.283 + (R() - .5) * .7, d = R() < .15 ? r * (.9 + R() * .8) : r * (.65 + R() * .3); tips.push([f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, c * (.45 + R() * .25), a]); }
    for(const [x, y, rad, a] of tips){
      const w0 = rad * .9, px = -Math.sin(a), py = Math.cos(a);
      const gr = g.createLinearGradient(f.x, f.y, x, y); gr.addColorStop(0, "rgba(6,12,30,.55)"); gr.addColorStop(1, fill(1.4));
      // tapered: narrow where it meets the central disc, widening toward its tip (Matt, 2026-10-13)
      pathOf(g, [[f.x + px * w0 * .35, f.y + py * w0 * .35], [x + px * w0 * .9, y + py * w0 * .9], [x - px * w0 * .9, y - py * w0 * .9], [f.x - px * w0 * .35, f.y - py * w0 * .35]]);
      g.fillStyle = gr; g.fill(); g.strokeStyle = line(.4); g.lineWidth = Math.max(px1, .015); g.stroke();
    }
    for(const [x, y, rad] of tips) ribbed(x, y, rad, .8 + R() * .4);
    ribbed(f.x, f.y, c, 1.1);
  } else if(f.type === "barrel"){
    // a rounded clump of rough six-pointed stars of mixed sizes, curved spines off their points
    const n = 4 + Math.floor(R() * 9);
    for(let k = 0; k < n; k++){
      const a = R() * 6.283, d = Math.sqrt(R()) * r * .85, x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d, s = r * (.14 + R() * .2) * (1 - d / r * .4), rot = R() * 1.05;
      const pts = []; for(let j = 0; j < 12; j++){ const t = rot + j / 12 * 6.283, rad = (j % 2 ? s * .45 : s) * (.85 + R() * .3); pts.push([x + Math.cos(t) * rad, y + Math.sin(t) * rad]); }
      pathOf(g, pts); g.fillStyle = fill(1.6 + R() * 1.2); g.fill(); g.strokeStyle = line(.85); g.lineWidth = Math.max(px1, s * .08); g.stroke();
      // spines: two or three on each face of every arm, sticking out and curving toward that arm's point (Matt, 2026-10-13)
      g.beginPath();
      for(let j = 0; j < 12; j += 2){
        const tip = pts[j];
        for(const inner of [pts[(j + 11) % 12], pts[(j + 1) % 12]]){
          const ex = tip[0] - inner[0], ey = tip[1] - inner[1], el = Math.hypot(ex, ey) || 1, ux = ex / el, uy = ey / el;
          let nx = -uy, ny = ux; const mx = (tip[0] + inner[0]) / 2, my = (tip[1] + inner[1]) / 2; if((mx - x) * nx + (my - y) * ny < 0){ nx = -nx; ny = -ny; }
          const m = 2 + (R() < .5 ? 1 : 0);
          for(let k = 0; k < m; k++){
            // shorter, with a gentler curve (Matt, 2026-10-13)
            const t = (k + 1) / (m + 1) * .85, bx = inner[0] + ex * t, by = inner[1] + ey * t, l = s * (.13 + R() * .08);
            g.moveTo(bx, by); g.quadraticCurveTo(bx + nx * l * .6, by + ny * l * .6, bx + nx * l * .85 + ux * l * .3, by + ny * l * .85 + uy * l * .3);
          }
        }
      }
      g.strokeStyle = spine; g.lineWidth = Math.max(px1, s * .025); g.stroke();
      // faint ribs from each point to the centre, and yellow areoles over the face: the spines are not only at the edges
      g.beginPath(); for(let j = 0; j < 12; j += 2){ g.moveTo(x, y); g.lineTo(pts[j][0], pts[j][1]); } g.strokeStyle = line(.35); g.lineWidth = Math.max(px1, s * .03); g.stroke();
      g.fillStyle = areole;
      for(let j = 0; j < 12; j += 2) for(const d of [.3, .5, .7]){ const [tx, ty] = pts[j]; g.beginPath(); g.arc(x + (tx - x) * d, y + (ty - y) * d, Math.max(px1 * .6, s * .035), 0, 6.283); g.fill(); }
      for(let j = 1; j < 12; j += 2){ const [ix, iy] = pts[j]; g.beginPath(); g.arc(x + (ix - x) * .6, y + (iy - y) * .6, Math.max(px1 * .6, s * .03), 0, 6.283); g.fill(); }
      g.beginPath(); g.arc(x, y, s * .15, 0, 6.283); g.fillStyle = line(.7); g.fill();
    }
  } else {
    // prickly pear: teardrop pads, each sprouting one or two more from its top, turned outward, in varying shades
    const pad = (bx, by, a, len, w, depth) => {
      const ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux, tx = bx + ux * len, ty = by + uy * len;
      // a paddle: rounded, widest toward its top, narrowing to its base - a teardrop standing on its point
      const cx = bx + ux * len * .5, cy = by + uy * len * .5, pts = [];
      for(let k = 0; k < 28; k++){ const t = k / 28 * 6.283, along = Math.cos(t) * len * .5, across = Math.sin(t) * w * (1 + .38 * Math.cos(t)); pts.push([cx + ux * along + px * across, cy + uy * along + py * across]); }
      // solid, each pad its own shade, so a dense clump stays readable (Matt, 2026-10-13)
      const base = mixc(f.green || [140, 200, 150], [36, 66, 110], .45), k2 = .72 + R() * .4;
      pathOf(g, pts); g.fillStyle = rgbStr(shade(base, k2)); g.fill(); g.strokeStyle = rgbStr(shade(base, .55)); g.lineWidth = Math.max(px1, .025); g.stroke();
      for(let k = 0; k < 5; k++){ const t = .3 + R() * .55, o = (R() - .5) * w * 1.1; g.beginPath(); g.arc(bx + ux * len * t + px * o, by + uy * len * t + py * o, Math.max(px1, w * .05), 0, 6.283); g.fillStyle = line(.55); g.fill(); }
      if(depth <= 0) return;
      const kids = 1 + (R() < .55 ? 1 : 0);
      for(let k = 0; k < kids; k++){ const side = kids === 1 ? (R() - .5) : (k ? 1 : -1), na = a + side * (.4 + R() * .5);
        pad(tx - ux * len * .15 + px * side * w * .3, ty - uy * len * .15 + py * side * w * .3, na, len * (.75 + R() * .2), w * (.78 + R() * .15), depth - 1); }
    };
    const stems = 1 + Math.floor(R() * 3);
    for(let k = 0; k < stems; k++) pad(f.x, f.y, R() * 6.283, r * (.75 + R() * .35), r * (.3 + R() * .1), 2 + Math.floor(R() * 2));
  }
}
function drawRegionFeature(g, f, line, fill, px1, amount = 1){
  if(f.k === "crossing"){ drawCrossing(g, f, px1); return; }
  g.lineWidth = Math.max(px1, .04); g.strokeStyle = line(); g.fillStyle = fill();
  if(f.fallen){
    // the stalk: a gentle wave, narrowing a little to a plain rounded end (Matt, 2026-10-13)
    const s = f.fallen, ux = Math.cos(s.ang), uy = Math.sin(s.ang), px = -uy, py = ux, w0 = s.w0, w1 = s.w1, n = 40;
    const at = t => { const o = Math.sin(t * Math.PI * s.freq + s.wph) * s.amp * Math.sin(t * Math.PI * .5); return [s.bx + ux * s.len * t + px * o, s.by + uy * s.len * t + py * o]; };
    const left = [], right = [];
    for(let k = 0; k <= n; k++){
      const t = k / n, [x, y] = at(t), [x2, y2] = at(Math.min(1, t + .01)), [x0, y0] = at(Math.max(0, t - .01));
      const dx = x2 - x0, dy = y2 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, w = w0 + (w1 - w0) * Math.pow(t, 1.4);   // widening toward the base
      left.push([x + nx * w, y + ny * w]); right.push([x - nx * w, y - ny * w]);
    }
    const [tx, ty] = at(1), [qx, qy] = at(.99), ea = Math.atan2(ty - qy, tx - qx), cap = [];
    for(let k = 1; k < 12; k++){ const a = ea + Math.PI / 2 - k / 12 * Math.PI; cap.push([tx + Math.cos(a) * w1, ty + Math.sin(a) * w1]); }
    pathOf(g, left.concat(cap, right.reverse()));
    g.fillStyle = fill(1.6); g.fill(); g.stroke();
    g.fillStyle = fill();
  }
  if(f.k === "ruin"){ pathOf(g, f.cor); g.fill(); for(const wl of f.walls){ g.beginPath(); g.moveTo(wl[0], wl[1]); g.lineTo(wl[2], wl[3]); g.lineWidth = .12; g.stroke(); } return; }
  if(f.k === "crystal"){ for(const q of f.shards){ const tx = q.bx + Math.cos(q.a) * q.len, ty = q.by + Math.sin(q.a) * q.len, nx = -Math.sin(q.a) * q.w, ny = Math.cos(q.a) * q.w; pathOf(g, [[q.bx + nx, q.by + ny], [tx, ty], [q.bx - nx, q.by - ny]]); g.fill(); g.stroke(); } return; }
  if(f.k === "cactus"){ drawCactus(g, f, line, fill, px1); return; }
  if(f.toppled){
    // a fallen monolith shows its side, not its top: no carved inset, but rows of faint irregular dashes running along
    // each piece, as if inscribed (Matt, 2026-10-14)
    const R4 = mulberry32(f.s + 77);
    for(const pc of f.pieces){
      pathOf(g, pc); g.fill(); g.stroke();
      // the dashes run across the piece, in columns along its length; now and then a small circle or square instead
      // (Matt, 2026-10-14)
      const [a, b, , d] = pc, ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - a[0], vy = d[1] - a[1], at = (u, v) => [a[0] + ux * u + vx * v, a[1] + uy * u + vy * v];
      const sz = Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy)) * .07;
      g.beginPath(); const marks = [];
      for(let u = .07; u < .93; u += .035 + R4() * .05){
        for(let v = .15 + R4() * .1; v < .85;){
          // shorter dashes; circles and squares commoner, and of varied size (Matt, 2026-10-14)
          const l = .05 + R4() * .12, j = (R4() - .5) * .02; if(v + l > .88) break;
          if(R4() < .3) marks.push([u + j, v + l / 2, Math.floor(R4() * 4), .5 + R4() * 1.1]);   // a circle, square, triangle or hexagon in this place
          else { const [x1, y1] = at(u + j, v), [x2, y2] = at(u + j, v + l); g.moveTo(x1, y1); g.lineTo(x2, y2); }
          v += l + .06 + R4() * .1;
        }
      }
      g.strokeStyle = line(.45); g.lineWidth = Math.max(px1, .022); g.stroke();
      // circles, squares, triangles and hexagons; one that overlaps another is filled (Matt, 2026-10-14)
      const placed = marks.map(([u, v, kind, k]) => { const [x, y] = at(u, v); return { x, y, kind, s: sz * k * .6 }; });
      const pang = Math.atan2(uy, ux);
      for(const m of placed){
        g.beginPath();
        if(m.kind === 0) g.arc(m.x, m.y, m.s, 0, 6.283);
        else { const n = [4, 3, 6][m.kind - 1], off = m.kind === 1 ? Math.PI / 4 : -Math.PI / 2;
          for(let i = 0; i < n; i++){ const t = pang + off + i / n * 6.283, x = m.x + Math.cos(t) * m.s * (m.kind === 1 ? 1.2 : 1.1), y = m.y + Math.sin(t) * m.s * (m.kind === 1 ? 1.2 : 1.1); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); }
        if(placed.some(o => o !== m && Math.hypot(o.x - m.x, o.y - m.y) < (o.s + m.s) * 1.05)){ g.fillStyle = line(.35); g.fill(); }
        g.stroke();
      }
      g.strokeStyle = line(); g.lineWidth = Math.max(px1, .04);
    }
    return;
  }
  if(f.poly){ pathOf(g, f.poly); g.fill(); g.stroke(); }
  // a crest, a step higher and so a shade lighter (a big heap's, a big rock's)
  if(f.crest){ pathOf(g, f.crest); g.fillStyle = fill(1.8); g.fill(); g.strokeStyle = line(); g.lineWidth = Math.max(px1, .035); g.stroke(); g.fillStyle = fill(); g.lineWidth = Math.max(px1, .04); }
  if(f.k === "heap"){
    // then the refuse lying over the whole heap
    for(const j of f.junk) drawJunk(g, j, line, px1);
    g.fillStyle = fill(); g.strokeStyle = line(); g.lineWidth = Math.max(px1, .04);
  }
  if(f.k === "monolith"){ pathOf(g, f.poly.map(([x, y]) => [f.x + (x - f.x) * .6, f.y + (y - f.y) * .6])); g.stroke(); }
  if(f.k === "fungus" && !f.fallen){ g.beginPath(); g.arc(f.x, f.y, f.r * .5, 0, 6.283); g.stroke(); }
  if(f.fallen){
    // the inner ring, squashed with the cap and slid away from the stalk until it touches the cap's edge: the top of
    // a toppled cap faces away from its stalk (Matt, 2026-10-13, from a sketch)
    const s = f.fallen, off = f.r * s.sq * .5, cx = f.x - Math.cos(s.ang) * off, cy = f.y - Math.sin(s.ang) * off;
    g.beginPath(); g.ellipse(cx, cy, f.r * .5, f.r * .5 * s.sq, s.ang + Math.PI / 2, 0, 6.283); g.stroke();
  }
}

export { paintScene, hsl2rgb, rgbStr, tintRgb, SURROUND };
