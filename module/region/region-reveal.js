/**
 * Region Location Reveal (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt) - the GM shows a region's
 * places to players from their pages, as a settlement's places are shown (settlement-controls.js). On a region Scene
 * made since chunk 1 (its regionScene flag says reveal: true) each location is a hidden icon TILE and, if named, a
 * hidden name LABEL over the plain marker the map paints; a region Scene made before has its icons painted, and its
 * pages offer none of this.
 *
 *   a location page    "Reveal type" / "Hide type" shows or hides its icon tile, "Reveal name" / "Hide name" its
 *                      label, each on its own (ruling 3); "Reveal both" shows both in one click, or "Hide both" once
 *                      both are shown
 *   any location link  an eye beside every link to a location page - the Overview's, a section's - shows whether
 *                      players see the place (half-shown when only its type or its name is) and a click reveals both,
 *                      or hides both once both are shown
 *
 *   LAYERS (chunk 3)   a place within a place - a follow-up section that is a place, or a settlement built from a
 *                      place result and linked on the page - is a layer of the location with its own hidden tile and
 *                      its own Reveal / Hide button on the page; the GM reveals the layers in any order (ruling 4).
 *                      The FIRST-REVEALED layer takes the main spot over the plain marker (ruling 10); every other is
 *                      a TETHERED SATELLITE (ruling 11): a smaller icon just outside the main disc, joined to it by a
 *                      short line, toward a neighbouring hex no route leaves by, clockwise from the top right. A
 *                      layer's tile is made when its page is next viewed after the section is rolled. The name label
 *                      under a place names what is in the centre: a revealed built settlement there gives its own
 *                      name, anything else the location's (RULED 2026-10-12, Matt).
 *   NAVIGATION (ch. 4) a settlement layer whose settlement is built - a "set:" layer, or a region Settlement page's own
 *                      once its settlement is built - puts that settlement's Scene in the navigation bar while shown
 *                      (and gives players Limited on it, which they need to see it there)
 *                      and takes it off when hidden, so players can open its map; a settlement built after its
 *                      Settlement page was revealed joins the bar when it is linked.
 *                      (its Scene is made after the link, so the journal recording its Scene is the trigger)
 *
 * placeState, pageLayers, placeLayout, labelText and layerSettlementId are pure, for the test; the rest is Foundry's.
 */

import { pageSegments } from "./follow-up-data.js";
import { TYPE_ICON, markerRadius } from "./region-paint.js";
import { onJournalPageView } from "../compat.js";

const rerender = page => page.parent?.sheet?.rendered ? page.parent.sheet.render(false) : page.sheet?.render(false);

/** A region journal's Scene when it is a reveal Scene, or null (no Scene yet, deleted, or made before the reveal). */
export function revealScene(journal)
{
  const scene = game.scenes.get(journal?.getFlag("vaarn", "region")?.scene);
  return scene?.getFlag("vaarn", "regionScene")?.reveal ? scene : null;
}

/** The page's own layer is 0 (a chunk 1 tile's flag); an inner layer's key is a string. */
const layerOf = t => t.getFlag("vaarn", "regionTile")?.layer || 0;

/** A location's tiles (every layer), its own tile, its label and its tethers on the region's Scene. */
export function placeOnScene(journal, loc)
{
  const scene = revealScene(journal);
  const tiles = scene?.tiles.filter(t => t.getFlag("vaarn", "regionTile")?.loc === loc) ?? [];
  return { scene, tiles, tile: tiles.find(t => !layerOf(t)) ?? null,
    label: scene?.drawings.find(d => d.getFlag("vaarn", "regionLabel")?.loc === loc) ?? null,
    tethers: scene?.drawings.filter(d => d.getFlag("vaarn", "regionTether")?.loc === loc) ?? [] };
}

/**
 * What players see of a place, from its own tile and label: { type, name, all, any } - `name` is null when the place
 * has no label (it was made unnamed), and then `all` asks only for the type. Pure.
 */
export function placeState(tile, label)
{
  const type = !!tile && !tile.hidden, name = label ? !label.hidden : null;
  return { type, name, all: type && name !== false, any: type || !!name };
}

// ---- layers (chunk 3) ----

const SETTLEMENT_LINK = /@UUID\[JournalEntry\.([A-Za-z0-9]{16})\]\{[^}]*\} \(from ([^)]+)\)/g;

/**
 * A location page's layers, in page order: its own type first (key 0), then each follow-up section that is a place
 * with an icon (key "sec:<segment>"), then each built settlement linked from a place result (key "set:<journal id>",
 * which `isSettlement(id)` must confirm). Pure.
 */
export function pageLayers(html, pageType, isSettlement = () => false)
{
  const out = [{ key: 0, type: pageType, from: null }];
  pageSegments(html, pageType).forEach((g, i) => { if(i && g.type && TYPE_ICON[g.type]) out.push({ key: `sec:${i}`, type: g.type, from: g.from }); });
  for(const m of String(html ?? "").matchAll(SETTLEMENT_LINK))
    if(isSettlement(m[1]) && !out.some(x => x.key === `set:${m[1]}`)) out.push({ key: `set:${m[1]}`, type: "Settlement", from: m[2], journal: m[1] });
  return out;
}

/** A satellite's disc against the main disc; how far its rim stands off the main rim. In marker radii and hex radii. */
export const SATELLITE_SCALE = 0.4, SATELLITE_GAP = 0.18;

/**
 * Where a place's layers sit (rulings 10 and 11). `layers` is [{ key, type, shown, order }], `order` the time a shown
 * layer was revealed; `p` the location's centre; `s` the hex radius; `routeAngles` the directions (radians, screen
 * coordinates) its routes leave by. The first-revealed shown layer is MAIN, at the centre - or, with none shown, the
 * page's own layer; every other is a satellite: the shown ones in the order revealed, then the hidden in page order.
 * Satellite slots: the six neighbour directions no route takes (and, round a Vault, not the two its diamond points
 * at), clockwise from the top right; then the six between them; then those six directions passed over; then a wider
 * ring. Returns Map key -> { x, y, scale, main, tether: { a, b } | null }. Pure.
 */
export function placeLayout(layers, { p, s, routeAngles = [] })
{
  const shown = layers.filter(l => l.shown).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const main = shown[0] ?? layers.find(l => l.key === 0) ?? layers[0];
  const rest = [...shown.filter(l => l !== main), ...layers.filter(l => !l.shown && l !== main)];
  const R = markerRadius(s), r = R * SATELLITE_SCALE, d = R + SATELLITE_GAP * s + r;
  const deg = a => ((Math.round(a * 180 / Math.PI) % 360) + 360) % 360;
  const routes = new Set(routeAngles.map(deg));
  const clockwise = from => [0, 1, 2, 3, 4, 5].map(i => (from + 60 * i) % 360);
  const primary = clockwise(300), between = clockwise(330);
  const avoid = a => [...routes].some(x => Math.abs(((x - a + 540) % 360) - 180) < 15) || (main?.type === "Vault" && (a === 0 || a === 180));
  const slots = [...primary.filter(a => !avoid(a)), ...between, ...primary.filter(avoid)].map(a => ({ a, d }));
  const out = new Map([[main.key, { x: p.x, y: p.y, scale: 1, main: true, tether: null }]]);
  rest.forEach((l, i) =>
  {
    const slot = slots[i % slots.length], ring = Math.floor(i / slots.length), dist = slot.d + ring * (2 * r + SATELLITE_GAP * s);
    const c = Math.cos(slot.a * Math.PI / 180), sn = Math.sin(slot.a * Math.PI / 180);
    out.set(l.key, { x: p.x + c * dist, y: p.y + sn * dist, scale: SATELLITE_SCALE, main: false,
      tether: { a: { x: p.x + c * R, y: p.y + sn * R }, b: { x: p.x + c * (dist - r), y: p.y + sn * (dist - r) } } });
  });
  return out;
}

/**
 * The name under a place (RULED 2026-10-12, Matt, option b): a revealed built settlement in the centre gives its own name
 * - the name the party hears on arriving - and anything else the location's. `settlementName(id)` reads the journal. Pure.
 */
export function labelText(mainKey, mainShown, locationName, settlementName = () => null)
{
  const id = typeof mainKey === "string" && mainKey.startsWith("set:") && mainShown ? mainKey.slice(4) : null;
  return (id && settlementName(id)) || locationName;
}

/** The region rebuilt and where a location sits on its Scene: { W, L, p, s, size, landscape, routeAngles }. */
async function placeGeometry(journal, loc)
{
  const { regionFromFlag, sceneGeometry, markerSize } = await import("./region-scene.js");
  const { toPx } = await import("./region-paint.js");
  const W = regionFromFlag(journal.getFlag("vaarn", "region")), L = W.locs[loc];
  if(!L) return null;
  const g = sceneGeometry(W, W.settings.hexPx), p = toPx(L, g.view);
  const routeAngles = W.routes.flatMap(R =>
  {
    const n = R.hexes.length, h0 = R.hexes[0], h1 = R.hexes[n - 1];
    const next = h0.q === L.q && h0.r === L.r ? R.hexes[1] : h1.q === L.q && h1.r === L.r ? R.hexes[n - 2] : null;
    if(!next) return [];
    const q = toPx(next, g.view);
    return [Math.atan2(q.y - p.y, q.x - p.x)];
  });
  return { W, L, p, s: g.view.s, size: markerSize(g.view.s), landscape: W.sections[L.section]?.landscape, routeAngles };
}

/** Move a location's tiles and tethers to where placeLayout puts them. Foundry only. */
async function relayout(journal, loc)
{
  const { scene, tiles, tethers, label } = placeOnScene(journal, loc);
  if(!scene || !tiles.length) return;
  const geo = await placeGeometry(journal, loc);
  if(!geo) return;
  const layers = tiles.map(t => ({ key: layerOf(t), type: t.getFlag("vaarn", "regionTile").type ?? geo.L.type, shown: !t.hidden, order: t.getFlag("vaarn", "regionTile").order ?? null }));
  const at = placeLayout(layers, geo);
  const tileUpdates = [], drawUpdates = [];
  for(const t of tiles)
  {
    const q = at.get(layerOf(t)), w = Math.round(geo.size * q.scale);
    const u = { _id: t.id, x: Math.round(q.x - w / 2), y: Math.round(q.y - w / 2), width: w, height: w };
    if(u.x !== t.x || u.y !== t.y || w !== t.width) tileUpdates.push(u);
    const tether = tethers.find(d => d.getFlag("vaarn", "regionTether").layer === layerOf(t));
    if(!tether) continue;
    if(!q.tether) { if(!tether.hidden) drawUpdates.push({ _id: tether.id, hidden: true }); continue; }
    const { a, b } = q.tether, x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
    const pts = [a.x - x0, a.y - y0, b.x - x0, b.y - y0].map(Math.round);
    drawUpdates.push({ _id: tether.id, x: Math.round(x0), y: Math.round(y0), hidden: t.hidden,
      shape: { type: "p", points: pts, width: Math.max(1, pts[0], pts[2]), height: Math.max(1, pts[1], pts[3]) } });
  }
  if(tileUpdates.length) await scene.updateEmbeddedDocuments("Tile", tileUpdates);
  // the label names the place in the centre (RULED 2026-10-12, Matt): a built settlement there, its own name; else the
  // location's
  if(label)
  {
    const mainKey = [...at].find(([, q]) => q.main)?.[0];
    const text = labelText(mainKey, layers.find(l => l.key === mainKey)?.shown, geo.L.name, id => game.journal.get(id)?.name);
    if(text && text !== label.text) drawUpdates.push({ _id: label.id, text });
  }
  if(drawUpdates.length) await scene.updateEmbeddedDocuments("Drawing", drawUpdates);
}

const syncing = new Set();
/** Give each layer of a location page that has no tile yet its hidden tile and tether, then lay them out. Foundry only. */
async function syncLayers(page)
{
  const f = page.getFlag("vaarn", "regionLocation"), journal = page.parent;
  const { scene, tiles, tethers } = placeOnScene(journal, f.loc);
  if(!scene || !tiles.length || syncing.has(page.uuid)) return;
  const layers = pageLayers(page.text.content, f.type, id => !!game.journal.get(id)?.getFlag("vaarn", "settlement"));
  const missing = layers.filter(l => l.key !== 0 && !tiles.some(t => layerOf(t) === l.key));
  // every layer may become a satellite - the page's own too, when an inner place is revealed first - so each has a tether
  const untethered = layers.length > 1 ? layers.filter(l => !tethers.some(d => d.getFlag("vaarn", "regionTether").layer === l.key)) : [];
  if(!missing.length && !untethered.length) return;
  syncing.add(page.uuid);
  try
  {
    const geo = await placeGeometry(journal, f.loc);
    const { ensureMarkers, markerDirectory, markerFile } = await import("./region-scene.js");
    const dir = await markerDirectory();
    const w = Math.round(geo.size * SATELLITE_SCALE);
    if(missing.length)
    {
      await ensureMarkers(missing.map(l => [l.type, geo.landscape]), geo.s, dir);
      await scene.createEmbeddedDocuments("Tile", missing.map(l => ({ texture: { src: `${dir}/${markerFile(l.type, geo.landscape, geo.s)}` },
        x: Math.round(geo.p.x - w / 2), y: Math.round(geo.p.y - w / 2), width: w, height: w, hidden: true,
        flags: { vaarn: { regionTile: { loc: f.loc, layer: l.key, type: l.type, from: l.from } } } })));
    }
    if(untethered.length) await scene.createEmbeddedDocuments("Drawing", untethered.map(l => ({ x: Math.round(geo.p.x), y: Math.round(geo.p.y),
      shape: { type: "p", points: [0, 0, 1, 1], width: 1, height: 1 }, strokeWidth: Math.max(2, Math.round(geo.s * 0.07)),
      strokeColor: "#d8e1f5", strokeAlpha: 0.85, fillType: CONST.DRAWING_FILL_TYPES.NONE, hidden: true,
      flags: { vaarn: { regionTether: { loc: f.loc, layer: l.key } } } })));
    await relayout(journal, f.loc);
  }
  catch(err) { console.error(err); ui.notifications.error(`Placing ${page.name}'s inner places on the map failed: ${err.message}`); }
  finally { syncing.delete(page.uuid); }
  rerender(page);
}

/** Show or hide one layer's icon (`key` 0 for the page's own type), keeping when it was revealed; then lay them out. */
export async function setLayer(journal, loc, key, show)
{
  const { scene, tiles } = placeOnScene(journal, loc);
  const tile = tiles.find(t => layerOf(t) === key);
  if(!scene || !tile) return false;
  if(tile.hidden === show)
    await scene.updateEmbeddedDocuments("Tile", [{ _id: tile.id, hidden: !show, "flags.vaarn.regionTile.order": show ? Date.now() : null }]);
  await relayout(journal, loc);
  await syncNavigation(journal, loc);
  return true;
}

// ---- a revealed settlement's own map in the navigation bar (chunk 4) ----

/**
 * The settlement journal behind a layer, or null: a "set:" layer's journal, or - for a region Settlement page's own
 * layer - the settlement built from the page (its regionSettlement flag). Pure but for the lookups passed in.
 */
export function layerSettlementId(key, page, uuidToId = u => String(u ?? "").split(".").pop() || null)
{
  if(typeof key === "string" && key.startsWith("set:")) return key.slice(4);
  if(!key && page?.getFlag?.("vaarn", "regionLocation")?.type === "Settlement") return uuidToId(page.getFlag("vaarn", "regionSettlement")?.journal);
  return null;
}

/**
 * Put each built settlement this location holds in the navigation bar while its layer is shown, and take it off when
 * hidden (RULED 2026-10-12, Matt): players can then open the settlement's map, which shows exactly what the GM has
 * revealed there. Foundry only.
 */
export async function syncNavigation(journal, loc)
{
  const { tiles } = placeOnScene(journal, loc);
  const page = journal.pages.get(journal.getFlag("vaarn", "region")?.locs?.[loc]?.page);
  for(const t of tiles)
  {
    const id = layerSettlementId(layerOf(t), page);
    const sceneId = id ? game.journal.get(id)?.getFlag("vaarn", "settlement")?.scene : null;
    const s = sceneId ? game.scenes.get(sceneId) : null;
    if(!s) continue;
    // a player sees a navigation-bar Scene only with Limited on it (measured 2026-10-12, Group 645: a settlement Scene is
    // made at None and stayed out of the player's bar); hiding takes back only the Limited this gave - a higher level
    // the GM set is the GM's
    const L = CONST.DOCUMENT_OWNERSHIP_LEVELS, own = s.ownership.default ?? L.NONE;
    const ownership = !t.hidden ? Math.max(own, L.LIMITED) : own === L.LIMITED ? L.NONE : own;
    if(s.navigation === !t.hidden && ownership === own) continue;
    await s.update({ navigation: !t.hidden, "ownership.default": ownership });
    ui.notifications.info(`${s.name} is ${t.hidden ? "off" : "in"} the navigation bar: players ${t.hidden ? "can no longer open" : "can open"} its map.`);
  }
}

/**
 * Show or hide a place's own type, its name, or both. `what` is "type", "name" or "both"; `show` true or false.
 * Returns the place's state after. Foundry only.
 */
export async function setPlace(journal, loc, what, show)
{
  const { scene, tile, label } = placeOnScene(journal, loc);
  if(!scene || !tile) return null;
  if(what !== "name") await setLayer(journal, loc, 0, show);
  if(what !== "type" && label && label.hidden === show) await scene.updateEmbeddedDocuments("Drawing", [{ _id: label.id, hidden: !show }]);
  // the label's words follow what is in the centre - laid out again, so a name revealed alone reads right
  if(what === "name") await relayout(journal, loc);
  return placeState(tile, label);
}

/** "Fifteen Azure Hypercubes" from "3. Fifteen Azure Hypercubes". */
const placeName = page => page.name.replace(/^\d+\.\s*/, "");

async function act(page, loc, what, show)
{
  const name = placeName(page);
  const s = await setPlace(page.parent, loc, what, show);
  if(!s) return ui.notifications.warn(`${name} has no icon on this region's map.`);
  const part = what === "both" ? "its type and name" : `its ${what}`;
  ui.notifications.info(`${name}: ${part} ${show ? "shown to players" : "hidden from players"}.`);
}

/** A location page's reveal box, or null on a page of no location or a region with no reveal Scene. */
function revealBox(page)
{
  const f = page.getFlag("vaarn", "regionLocation");
  if(!f) return null;
  const journal = page.parent, { scene, tiles, tile, label } = placeOnScene(journal, f.loc);
  if(!scene) return null;
  const box = $(`<div class="vaarn-trap-card vaarn-vault-controls region-reveal"></div>`);
  if(!tile) return box.append(`<p style="margin:0"><i>Its icon is gone from the map.</i></p>`);
  const s = placeState(tile, label);
  const button = (text, title, run) =>
  {
    const b = $(`<button type="button" title="${String(title).replace(/"/g, "")}">${text}</button>`);
    b.click(async ev => { ev.preventDefault(); ev.currentTarget.disabled = true; await run(); rerender(page); });
    return b;
  };
  box.append(button(s.type ? "Hide type" : "Reveal type", s.type ? "Players stop seeing what kind of place this is." : "Players see this place's icon on the map.", () => act(page, f.loc, "type", !s.type)));
  if(s.name === null) box.append(`<button type="button" disabled title="This place had no name when the region was made.">No name on the map</button>`);
  else box.append(button(s.name ? "Hide name" : "Reveal name", s.name ? "Players stop seeing this place's name." : "Players see this place's name on the map.", () => act(page, f.loc, "name", !s.name)));
  box.append(s.all ? button("Hide both", "Players see neither its icon nor its name.", () => act(page, f.loc, "both", false))
                   : button("Reveal both", "Players see its icon and its name.", () => act(page, f.loc, "both", true)));
  // each place within this one: its own icon, revealed on its own (chunk 3)
  for(const t of tiles.filter(t => layerOf(t)))
  {
    const tf = t.getFlag("vaarn", "regionTile"), shown = !t.hidden;
    box.append(button(`${shown ? "Hide" : "Reveal"} the ${tf.type}`, `${tf.from ? `From ${tf.from}. ` : ""}${shown ? "Players stop seeing it." : "Players see its icon beside this place's."}`, async () =>
    {
      await setLayer(journal, f.loc, layerOf(t), !shown);
      ui.notifications.info(`${placeName(page)}: the ${tf.type} ${shown ? "hidden from players" : "shown to players"}.`);
    }));
  }
  return box;
}

/** An eye beside every link to one of this region's location pages. */
function placeEyes(page, html)
{
  const journal = page.parent;
  if(!revealScene(journal)) return;
  html.find("a.content-link[data-uuid]").each((_, a) =>
  {
    const target = journal.pages.get(String(a.dataset.uuid).split(".").pop());
    const f = target?.getFlag("vaarn", "regionLocation");
    if(!f) return;
    const { tile, label } = placeOnScene(journal, f.loc);
    const s = tile ? placeState(tile, label) : null;
    const title = !s ? "Not on the map" : s.all ? "Shown to players: click to hide its type and name"
      : s.any ? `Players see only its ${s.type ? "type" : "name"}: click to reveal both` : "Hidden from players: click to reveal its type and name";
    const eye = $(`<a class="region-place-eye" style="margin-left:4px${s?.any && !s.all ? ";opacity:0.6" : ""}" title="${title}">`
      + `<i class="fas ${!s ? "fa-ban" : s.any ? "fa-eye" : "fa-eye-slash"}"></i></a>`);
    if(s) eye.click(async ev => { ev.preventDefault(); ev.stopPropagation(); await act(target, f.loc, "both", !s.all); rerender(page); });
    $(a).after(eye);
  });
}

export function registerRegionReveal()
{
  // GM, view mode, v11-v14: compat.js onJournalPageView.
  onJournalPageView((sheet, html) =>
  {
    const page = sheet.document;
    if(!page.parent?.getFlag("vaarn", "region")) return;
    placeEyes(page, html);
    const box = revealBox(page);
    if(!box) return;
    const content = html.filter(".journal-page-content").add(html.find(".journal-page-content"));
    (content.length ? content : html.last()).prepend(box);
    syncLayers(page);
  });
  // a place shown or hidden on the map, from anywhere, refreshes its open region journal so its buttons and eyes stay true
  const refresh = doc =>
  {
    if(!doc.getFlag("vaarn", "regionTile") && !doc.getFlag("vaarn", "regionLabel")) return;
    const j = game.journal.get(doc.parent?.getFlag("vaarn", "regionScene")?.journalId);
    if(j?.sheet?.rendered) j.sheet.render(false);
  };
  Hooks.on("updateTile", (doc, change) => { if("hidden" in change) refresh(doc); });
  Hooks.on("updateDrawing", (doc, change) => { if("hidden" in change) refresh(doc); });
  // a region Settlement page's settlement built after its type was revealed: its map joins the navigation bar then
  Hooks.on("updateJournalEntryPage", (page, change, options, userId) =>
  {
    if(userId !== game.user.id || !foundry.utils.hasProperty(change, "flags.vaarn.regionSettlement.journal")) return;
    const loc = page.getFlag("vaarn", "regionLocation")?.loc;
    if(loc !== undefined && revealScene(page.parent)) syncNavigation(page.parent, loc);
  });
  // ... and the settlement's Scene is made after its journal is linked, and recorded on the journal last, so that
  // record is the moment that counts
  Hooks.on("updateJournalEntry", (journal, change, options, userId) =>
  {
    if(userId !== game.user.id || !foundry.utils.hasProperty(change, "flags.vaarn.settlement.scene")) return;
    const sid = journal.id;
    for(const j of game.journal.filter(x => x.getFlag("vaarn", "region") && revealScene(x)))
      for(const p of j.pages.filter(p => p.getFlag("vaarn", "regionLocation") && (p.text.content ?? "").includes(`JournalEntry.${sid}`)))
        syncNavigation(j, p.getFlag("vaarn", "regionLocation").loc);
  });
}
