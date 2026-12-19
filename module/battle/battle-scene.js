/**
 * Battle Scenes from Section (foundry-system-index.csv row of that name) - the Scene, chunk 2 of the build plan
 * (RULED 2026-10-14, Matt):
 *
 *   the settings  a Landscape's settings as ruled in the Battle Scene Lab (battle-layout.js RULED), with a seed
 *   the map       battle-paint.js's picture at the Scene's scale, one hex to `hexPx` pixels, as the background image
 *   the grid      Foundry's pointy-topped odd-row hexes (the region Scenes' grid, which the lab draws on), 30 by 20
 *                 hexes, 100 px, 5 ft (RULED 2026-10-13); its colour and opacity the lab's - Cactus Fields its own
 *                 pale blue-green (RULED 2026-10-13)
 *   walls         the lab's: a wall that blocks movement and sight for a building, outcrop or walled feature; a
 *                 walled cliff with a lip line (a canyon, a mesa, a mountain flank) is a terrain wall that blocks
 *                 movement, its lip line a terrain wall that blocks sight only (RULED 2026-10-13, the canyon's
 *                 scheme); a crest (a big heap's, a big rock's) a sight-only terrain wall (RULED 2026-10-14). One
 *                 terrain wall can be seen through, two cannot.
 *   vision        token vision on, global light on (daylight), no fog of war (RULED 2026-10-14); hazards are in the
 *                 picture only
 *   the flag      battleScene: the settings it was made from, so it can be made again
 *
 * battleSettings, sceneGrid and wallData are pure, for the test; makeBattleScene is Foundry's.
 */

import { generate, rngOf, LS_NAMES, RULED, DEFAULTS } from "./battle-layout.js";
import { paintScene, hsl2rgb, SURROUND } from "./battle-paint.js";
import { filePicker, sceneLook } from "../compat.js";

export const BATTLE_SCENE_FOLDER = "Battle Scenes";
const MAP_DIR = () => `worlds/${game.world.id}/battle-maps`;

/**
 * A Landscape's ruled settings with a seed. Pure. "Random" picks the Landscape from the seed as the lab does, then
 * takes that Landscape's ruled settings (the lab's Random keeps whatever settings are on its sliders).
 */
export function battleSettings(landscape, seed)
{
  if(landscape === "Random") landscape = LS_NAMES[Math.floor(rngOf(seed + "|ls")() * LS_NAMES.length)];
  const { date, seed: ruledOn, ...vals } = RULED[landscape] || {};
  return Object.assign({}, DEFAULTS, vals, { landscape, seed: String(seed) });
}

/**
 * A region section page's Landscape, from the line its page prints ("<b>Landscape:</b> Toxic River"), or null when
 * the page names none the lab knows - the GM may have edited it. Pure.
 */
export function landscapeOfSectionText(html)
{
  const m = String(html ?? "").match(/<b>Landscape:<\/b>\s*([^<]+?)\s*<\/p>/);
  const name = m && m[1].replace(/&amp;/g, "&");
  return name && LS_NAMES.includes(name) ? name : null;
}

const hex = c =>"#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

/** The Scene's grid: size, scale and the lab's grid colour and opacity. `L` is the Landscape's entry in LS. Pure. */
export function sceneGrid(o, L)
{
  const m = String(o.units).match(/^([\d.]+)\s*(\S+)$/) || [null, "5", "ft"];
  const colour = L?.gridHSL ? hsl2rgb(...L.gridHSL) : [38, 52, 95];
  // the lab draws its grid at this opacity over the region look (battle-lab.html, draw)
  const alpha = Math.min(1, o.gridAlpha / 100 * (L?.gridHSL ? 1.8 : 3));
  return { size: o.hexPx, distance: Number(m[1]), units: m[2], color: hex(colour), alpha: Math.round(alpha * 100) / 100 };
}

/**
 * The map's walls as Foundry wall data, in Scene pixels (S to a hex). Pure.
 *   a wall          blocks movement and sight
 *   a lipped cliff  blocks movement; sight and light LIMITED (a terrain wall)
 *   a lip or crest  sight and light LIMITED only (a terrain wall that does not stop a climb)
 */
export function wallData(W, S)
{
  const { NONE, LIMITED, NORMAL } = { NONE: 0, LIMITED: 10, NORMAL: 20 };   // CONST.WALL_SENSE_TYPES; movement NONE 0, NORMAL 20
  const lipped = { canyon: "wallCanyon", mesa: "wallMesa", mountain: "wallMountain" };
  const terrainCliffs = W.M.rock.some(m => lipped[m.kind] && W.o[lipped[m.kind]]);
  const c = w => w.map(v => Math.round(v * S));
  const out = [];
  for(const w of W.walls ?? [])
  {
    const terrain = w.rock && terrainCliffs;
    out.push({ c: c(w), move: NORMAL, sight: terrain ? LIMITED : NORMAL, light: terrain ? LIMITED : NORMAL, sound: terrain ? LIMITED : NORMAL,
      flags: { vaarn: { battleWall: terrain ? "cliff" : "wall" } } });
  }
  for(const w of W.lipWalls ?? [])
    out.push({ c: c(w), move: NONE, sight: LIMITED, light: LIMITED, sound: NONE, flags: { vaarn: { battleWall: "lip" } } });
  // a wall too short to have two ends in Foundry is dropped
  return out.filter(d => d.c[0] !== d.c[2] || d.c[1] !== d.c[3]);
}

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "battle";

async function mapDirectory()
{
  const dir = MAP_DIR();
  const world = await filePicker().browse("data", `worlds/${game.world.id}`);
  if(!world.dirs.includes(dir)) await filePicker().createDirectory("data", dir);
  return dir;
}

/** Make a battle Scene from settings (battleSettings). Returns the Scene; it is neither activated nor viewed. */
export async function makeBattleScene(o, { name } = {})
{
  const W = generate({ ...o }), S = o.hexPx;
  const canvas = paintScene(W, S);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.9));
  const file = new File([blob], `${slug(W.lsName)}-${slug(o.seed)}-${Date.now()}.webp`, { type: "image/webp" });
  const upload = await filePicker().upload("data", await mapDirectory(), file, {}, { notify: false });
  if(!upload?.path) throw new Error("The battle map did not upload.");

  let folder = game.folders.find(x => x.name === BATTLE_SCENE_FOLDER && x.type === "Scene");
  if(!folder) folder = await Folder.create({ name: BATTLE_SCENE_FOLDER, type: "Scene" });
  return Scene.create({
    name: name || `${W.lsName} (${o.seed})`, folder: folder.id, active: false, navigation: false,
    width: canvas.width, height: canvas.height, padding: 0,
    ...sceneLook({ src: upload.path, color: SURROUND, globalLight: true, darkness: 0, fog: false }),
    grid: { type: CONST.GRID_TYPES.HEXODDR, ...sceneGrid(o, W.L) },
    tokenVision: true,
    walls: wallData(W, S),
    flags: { vaarn: { battleScene: { settings: o } } }
  });
}
