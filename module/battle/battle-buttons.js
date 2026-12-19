/**
 * Battle Scenes from Section (foundry-system-index.csv row of that name) - the encounter buttons, chunk 4 of the
 * build plan (RULED 2026-10-14, Matt): "Make a battle scene" on every Desert encounter result - a region section
 * page's Roll an encounter and the Exploration Clock's encounter card - and on every settlement encounter result,
 * which makes an Abandoned City. The button opens the preview window (battle-window.js) on that Landscape; nothing
 * is made until its Make Scene.
 *
 *   a section's roll      the page's own Landscape
 *   the Clock, desert     the party's recorded section's Landscape; with none recorded, Random
 *   the Clock, settlement the Abandoned City
 *   a settlement's roll   the Abandoned City (its Overview's Roll an encounter, a drawn card)
 *
 * A card line carries a marker (battleMarker), and a GM's client turns it into the button, as the Spawn and
 * generator markers are. This file is light on purpose: the window and the generator load on the first click.
 * battleMarker is pure, for the test.
 */

import { onRenderChatMessage } from "../compat.js";

export const SETTLEMENT_LANDSCAPE = "Abandoned City";
export const BUTTON_LABEL = "Make a battle scene";
const attr = s => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** A card line's marker: the GM's client makes it the button. `from` says where it came from, in the window. Pure. */
export function battleMarker(landscape, from = "")
{
  return `<span class="vaarn-battle-marker" data-landscape="${attr(landscape)}" data-from="${attr(from)}"></span>`;
}

/** The button: opens the preview window on `landscape` ("Random" for none). Foundry only. */
export function battleButton(landscape, from = "")
{
  const b = $(`<button type="button" title="Preview a battle map for this encounter, re-roll it until it suits, then make the Scene.">${BUTTON_LABEL}</button>`);
  b.click(async ev =>
  {
    ev.preventDefault();
    try { const { openBattleSceneWindow } = await import("./battle-window.js"); openBattleSceneWindow({ landscape, from }); }
    catch(err) { console.error(err); ui.notifications.error(`The battle scene window failed: ${err.message}`); }
  });
  return b;
}

/** Markers on a card become buttons, and a settlement's drawn encounter card (flag battleScene) gets one. GM only. */
export function registerBattleSceneButtons()
{
  onRenderChatMessage((message, html) =>
  {
    if(!game.user.isGM) return;
    html.find(".vaarn-battle-marker").each((_, span) => $(span).replaceWith(battleButton(span.dataset.landscape, span.dataset.from)));
    const flag = message.getFlag("vaarn", "battleScene");
    if(flag?.landscape && !html.find(".vaarn-battle-button-row").length)
    {
      const row = $(`<div class="vaarn-battle-button-row"></div>`).append(battleButton(flag.landscape, flag.from));
      const content = html.find(".message-content");
      (content.length ? content : html).append(row);
    }
  });
}
