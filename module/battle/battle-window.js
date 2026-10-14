/**
 * Battle Scenes from Section (foundry-system-index.csv row of that name) - the preview window, chunk 3 of the build
 * plan (RULED 2026-10-14, Matt): making a battle Scene goes through a preview first. The window shows the map drawn
 * small with its grid and walls, a Landscape picker (Random picks one from the seed), the seed with Re-roll for a
 * new one, and the Scene's name; Make Scene builds it (battle-scene.js) and opens it for the GM, not activated.
 * Nothing is made in the world until Make Scene, so any number of re-rolls leave nothing behind.
 *
 * Opened by the Make Battle Scene macro, on the party's recorded section's Landscape (else Random), and by the
 * encounter buttons (chunk 4) on the section's Landscape or, for a settlement, the Abandoned City.
 */

import { generate, LS_NAMES, hexCentre, hexCorners } from "./battle-layout.js";
import { paintScene } from "./battle-paint.js";
import { battleSettings, sceneGrid, makeBattleScene } from "./battle-scene.js";
import { newSeed } from "../region/region-layout.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const Base = typeof Application === "undefined" ? class {} : Application;
export class BattleSceneWindow extends Base
{
  /** `landscape` a Landscape or "Random"; `from` a line saying where it was opened from (a section, a settlement). */
  constructor({ landscape = "Random", seed = newSeed(), from = "" } = {}, options = {})
  {
    super(options);
    this.landscape = LS_NAMES.includes(landscape) ? landscape : "Random";
    this.seed = seed; this.from = from;
    this.name = null;            // the GM's own name, once they type one
    this.showWalls = true;
  }

  static get defaultOptions()
  {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "vaarn-battle-scene", title: "Make Battle Scene", width: 1000, height: 560, resizable: true, classes: ["vaarn-battle-scene"]
    });
  }

  get settings() { return battleSettings(this.landscape, this.seed); }
  get defaultName() { const o = this.settings; return `${o.landscape} (${o.seed})`; }

  async _renderInner()
  {
    const options = ["Random", ...LS_NAMES].map(n => `<option value="${esc(n)}" ${n === this.landscape ? "selected" : ""}>${n === "Random" ? "Random (from the seed)" : esc(n)}</option>`).join("");
    return $(`<div class="bs-body" style="display:flex;gap:10px;height:100%;min-height:0">
      <div class="bs-map" style="position:relative;flex:1 1 auto;min-width:0;border-radius:4px;overflow:hidden;background:#0d1533">
        <canvas style="display:block;width:100%;height:100%"></canvas>
      </div>
      <form class="bs-side" autocomplete="off" style="flex:0 0 280px;overflow-y:auto;padding-right:4px">
        ${this.from ? `<p class="notes" style="margin:4px 0">${esc(this.from)}</p>` : ""}
        <div class="form-group"><label>Landscape</label><div class="form-fields"><select name="landscape">${options}</select></div></div>
        <div class="form-group" title="The same Landscape and seed always make the same map."><label>Seed</label>
          <div class="form-fields"><input type="text" name="seed" value="${esc(this.seed)}">
          <button type="button" data-act="reroll" style="flex:0 0 auto;width:auto" title="A new seed: a new map of the same Landscape.">Re-roll</button></div></div>
        <div class="form-group" title="The Scene's name."><label>Name</label><div class="form-fields"><input type="text" name="name" value=""></div></div>
        <div class="form-group"><label>Show walls</label><div class="form-fields"><input type="checkbox" name="walls" ${this.showWalls ? "checked" : ""}></div></div>
        <p class="bs-about notes" style="margin:4px 0"></p>
        <p class="notes" style="margin:4px 0">Yellow lines are walls; dashed ones block sight only. Nothing is made until Make Scene.</p>
        <p class="bs-error" style="margin:2px 0;color:#c33"></p>
        <div class="flexrow" style="gap:4px;margin-top:6px">
          <button type="button" data-act="make" title="Build the Scene - the map, its grid and walls - in Battle Scenes, and open it for you. Players are not moved to it.">Make Scene</button>
        </div>
      </form></div>`);
  }

  activateListeners(html)
  {
    super.activateListeners(html);
    const root = this.root = html[0].closest(".window-content") ?? html[0];
    this.cv = root.querySelector(".bs-map canvas");
    const nameIn = root.querySelector('[name="name"]');
    const refresh = () => { if(this.name === null) nameIn.value = this.defaultName; this._paint(); };
    root.querySelector('[name="landscape"]').addEventListener("change", e => { this.landscape = e.target.value; refresh(); });
    root.querySelector('[name="seed"]').addEventListener("change", e => { this.seed = e.target.value.trim() || newSeed(); e.target.value = this.seed; refresh(); });
    root.querySelector('[data-act="reroll"]').addEventListener("click", () => { this.seed = newSeed(); root.querySelector('[name="seed"]').value = this.seed; refresh(); });
    root.querySelector('[name="walls"]').addEventListener("change", e => { this.showWalls = e.target.checked; this._draw(); });
    nameIn.addEventListener("input", () => { this.name = nameIn.value.trim() || null; });
    root.querySelector('[data-act="make"]').addEventListener("click", ev => this._make(ev.currentTarget, root));
    refresh();
  }

  /** Generate the map and paint it small: about the window's width in pixels, never under 6 or over 20 to a hex. */
  _paint()
  {
    const o = this.settings, err = this.root?.querySelector(".bs-error");
    try
    {
      this.W = generate({ ...o });
      const box = this.cv.parentElement, R = Math.max(6, Math.min(20, Math.ceil((box.clientWidth || 700) * (window.devicePixelRatio || 1) / this.W.Wu)));
      this.art = paintScene(this.W, R);
      if(err) err.textContent = "";
      const about = this.root?.querySelector(".bs-about");
      if(about) about.textContent = `${this.W.lsName}: ${this.W.L.about}`;
    }
    catch(e) { this.W = null; if(err) err.textContent = e.message; console.error(e); }
    this._draw();
  }

  /** The picture fitted to the canvas, with the Scene's grid and the walls over it. */
  _draw()
  {
    const cv = this.cv, W = this.W; if(!cv) return;
    const d = window.devicePixelRatio || 1, cw = cv.clientWidth, ch = cv.clientHeight;
    cv.width = Math.max(1, Math.round(cw * d)); cv.height = Math.max(1, Math.round(ch * d));
    const g = cv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#0d1533"; g.fillRect(0, 0, cv.width, cv.height);
    if(!W || !this.art || cw < 40 || ch < 40) { if(cw < 40) requestAnimationFrame(() => this.rendered && this.cv?.clientWidth >= 40 && this._draw()); return; }
    const s = Math.min((cw - 16) / W.Wu, (ch - 16) / W.Hu), ox = (cw - W.Wu * s) / 2, oy = (ch - W.Hu * s) / 2, px = 1 / s;
    g.setTransform(d * s, 0, 0, d * s, d * ox, d * oy);
    g.imageSmoothingEnabled = true; g.drawImage(this.art, 0, 0, W.Wu, W.Hu);
    // the grid as the Scene will draw it
    const grid = sceneGrid(W.o, W.L);
    g.strokeStyle = grid.color; g.globalAlpha = grid.alpha; g.lineWidth = px; g.beginPath();
    for(let r = 0; r < W.o.rows; r++) for(let c = 0; c < W.o.cols; c++){ const p = hexCentre(c, r), k = hexCorners(p.x, p.y); g.moveTo(k[0][0], k[0][1]); for(let i = 1; i < 6; i++) g.lineTo(k[i][0], k[i][1]); g.closePath(); }
    g.stroke(); g.globalAlpha = 1;
    if(this.showWalls)
    {
      g.strokeStyle = "#ffcf5a"; g.lineWidth = 2 * px; g.beginPath();
      for(const w of W.walls ?? []){ g.moveTo(w[0], w[1]); g.lineTo(w[2], w[3]); }
      g.stroke();
      g.setLineDash([5 * px, 4 * px]); g.lineWidth = 1.5 * px; g.beginPath();
      for(const w of W.lipWalls ?? []){ g.moveTo(w[0], w[1]); g.lineTo(w[2], w[3]); }
      g.stroke(); g.setLineDash([]);
    }
  }

  async _make(button, root)
  {
    const err = root.querySelector(".bs-error");
    button.disabled = true; button.textContent = "Painting the map...";
    try
    {
      const scene = await makeBattleScene(this.settings, { name: this.name || this.defaultName });
      await scene.view();
      ui.notifications.info(`Battle Scene ${scene.name} made. Activate it when the players should see it.`);
      this.close();
    }
    catch(e) { err.textContent = e.message; console.error(e); button.disabled = false; button.textContent = "Make Scene"; }
  }

  setPosition(pos)
  {
    const out = super.setPosition(pos);
    if(this.cv) this._draw();
    return out;
  }
}

/** Open the battle Scene window. GM only. */
export function openBattleSceneWindow(spec = {})
{
  if(!game.user.isGM) { ui.notifications.warn("Making a battle Scene is for the GM."); return null; }
  // Foundry will not open a second window under the same id (found in Group 667: a second encounter's button did
  // nothing while the first's window was open), so the open one takes the new encounter's Landscape and a new seed
  const open = Object.values(ui.windows).find(w => w instanceof BattleSceneWindow && w._state > 0);
  if(open)
  {
    const fresh = new BattleSceneWindow(spec);
    Object.assign(open, { landscape: fresh.landscape, seed: fresh.seed, from: fresh.from, name: null });
    open.render(true); open.bringToTop();
    return open;
  }
  return new BattleSceneWindow(spec).render(true);
}

/** The window on the party's recorded section's Landscape, or Random when there is none (the Make Battle Scene macro). */
export async function openBattleSceneForParty()
{
  const { partySection } = await import("../region/region-encounters.js");
  const { landscapeOfSectionText } = await import("./battle-scene.js");
  const sec = partySection(), landscape = sec ? landscapeOfSectionText(sec.page.text?.content) : null;
  return openBattleSceneWindow(sec && landscape
    ? { landscape, from: `The party's section: ${sec.region}, ${sec.name} (${landscape}).` }
    : { landscape: "Random", from: sec ? `The party's section, ${sec.name}, names no Landscape: Random.` : "No section recorded for the party: Random, or pick a Landscape." });
}
