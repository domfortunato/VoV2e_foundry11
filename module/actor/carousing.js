/**
 * Carousing EGO Roll (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt): Carousing rolls d20 + EGO,
 * as the book's table header says - from the RollTable too, wherever it is drawn (the Vaarn RollTables compendium,
 * the world's copy, a player drawing it).
 *
 * WHO CAROUSES: only characters made by the character creator - character-type Actors, never a follower,
 * mercenary, pet or steed (RULED). The drawing user's own: one, and it rolls; several, and they are asked which;
 * none, and nothing is rolled. A GM owns every character, so a GM is always asked.
 *
 * THE RANGE: Firestarter is the book's "<1", read as 1 or less (RULED), and 30 is the top - the EGO bonus is capped
 * at +10 (RULED) - so every total lands on a row.
 *
 * The card is the table's own draw card, spoken as the character, so its Follow-up buttons (Wounds, Psychic Gleam,
 * a book, Fine Art, a Mystic Gift, Exotica) are unchanged. carousingFormula and carousers are pure, for the test.
 */

import { evaluateRoll } from "../compat.js";

export const CAROUSING_TABLE = "Carousing";

/** d20 + EGO, as a Roll formula. Pure. */
export function carousingFormula(ego)
{
  const e = Math.trunc(Number(ego) || 0);
  return e < 0 ? `1d20 - ${-e}` : `1d20 + ${e}`;
}

/** The Actors a user may carouse as: character-type, and theirs. isOwner(actor) says which are. Pure. */
export function carousers(actors, isOwner)
{
  return actors.filter(a => a.type === "character" && isOwner(a)).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- Foundry ---------- */

/** EGO as the character's own EGO save reads it (actor-sheet.js), bonuses and ability damage included. */
const egoOf = actor => Number(actor.system?.abilities?.ego?.effective ?? actor.system?.abilities?.ego?.value ?? 0);

/**
 * The user's carousing character, asked for when they have several. Resolves to an Actor or null. `exclude` is the
 * ids already caroused on an offer card (Settlement Clock Environment: once per character per card, RULED).
 */
export async function pickCarouser(user = game.user, { exclude = new Set() } = {})
{
  const mine = carousers(game.actors.contents, a => a.testUserPermission(user, "OWNER"));
  if(!mine.length) { ui.notifications.warn("Carousing is for characters made by the character creator, and you have none."); return null; }
  const list = mine.filter(a => !exclude.has(a.id));
  if(!list.length) { ui.notifications.warn("Each of your characters has caroused on this card already."); return null; }
  if(list.length === 1) return list[0];
  return new Promise(resolve =>
  {
    new Dialog(
    {
      title: "Carousing",
      content: `<div class="form-group"><label>Who carouses?</label><select id="vaarn-carouser">`
        + list.map(a => `<option value="${a.id}">${foundry.utils.escapeHTML?.(a.name) ?? a.name}</option>`).join("") + `</select></div>`,
      buttons:
      {
        roll: { label: "Roll d20 + EGO", callback: html => resolve(game.actors.get(html.find("#vaarn-carouser").val()) ?? null) },
        cancel: { label: "Cancel", callback: () => resolve(null) }
      },
      default: "roll",
      close: () => resolve(null)
    }, { width: 320 }).render(true);
  });
}

/** The Carousing RollTable: the world's copy, else the first RollTable compendium's. */
export async function carousingTable()
{
  const world = game.tables.getName(CAROUSING_TABLE);
  if(world) return world;
  for(const pack of game.packs.filter(p => p.documentName === "RollTable"))
  {
    const e = pack.index.find(i => i.name === CAROUSING_TABLE);
    if(e) return pack.getDocument(e._id);
  }
  return null;
}

/** Roll d20 + the actor's EGO on the table and post its card as the actor. Returns { roll, results }. */
export async function rollCarousing(actor, table = null)
{
  table ??= await carousingTable();
  if(!table) throw new Error(`${CAROUSING_TABLE} is in no RollTable compendium or the world.`);
  const ego = egoOf(actor);
  const roll = await evaluateRoll(new Roll(carousingFormula(ego)));
  const results = table.getResultsForRoll(roll.total);
  await table.toMessage(results, { roll, messageData: { speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${actor.name} carouses: d20 + EGO (${ego >= 0 ? "+" : ""}${ego}) = ${roll.total}` } });
  return { roll, results };
}

/**
 * Every draw of a table named Carousing with no roll of its own becomes the drawing user's d20 + EGO. A draw handed
 * a roll (another system's, or a test's) is left to Foundry.
 */
export function registerCarousingDraw()
{
  const draw = RollTable.prototype.draw;
  RollTable.prototype.draw = async function(options = {})
  {
    if(this.name !== CAROUSING_TABLE || options.roll) return draw.call(this, options);
    const actor = await pickCarouser();
    if(!actor) return { roll: null, results: [] };
    return rollCarousing(actor, this);
  };
}
