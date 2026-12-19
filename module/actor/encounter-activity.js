/**
 * Encounter Activity Roll (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt).
 *
 * The book's 2d6 Encounter Activity table - what a wandering monster or NPC was doing the moment before the party
 * arrived - rolled automatically with every wandering encounter the module rolls: a region section page's and a vault
 * level page's Roll an encounter, and the Exploration Clock's Encounter line (region-encounters.js, vault-encounters.js).
 * Never a lair, an Omen, or a Quantum Daemon's summons (ruled). Two results ask for a second roll - 2 In Combat (an
 * opponent) and 5 Chasing / Fleeing (a quarry or pursuer) - and the caller rolls the same encounter table again, with
 * the same die; the same creature may come up again ("can indicate infighting", Matt).
 *
 * Chunk 2: a RollTable drawn straight from Foundry - a region section's table, or one of the book's environment and
 * themed encounter tables (BOOK_ENCOUNTER_TABLES) - gets the line added to its card once (registerActivityOnDraws).
 *
 * The wording is the book's, read from the Encounter Activity RollTable data. activityFor and activityHtml are pure,
 * for the test; rollActivity and the hook are Foundry's.
 */

import { ROLLTABLES } from "./rolltable-data.js";
import { evaluateRoll, resultChatText } from "../compat.js";

export const ACTIVITY_SOURCE = "Bestiary/Encounter Activity.md :: Encounter Activity";
const table = () => ROLLTABLES.find(t => t.source === ACTIVITY_SOURCE);

/** What a second creature is called, by the result that asks for it. */
export const SECOND_LABEL = { opponent: "Opponent", quarry: "Quarry or pursuer" };

/**
 * The result for a 2d6 total: { total, text, label, again } - `text` the book's line, `label` it without its "(roll
 * again ...)", `again` "opponent", "quarry" or null. Pure.
 */
export function activityFor(total)
{
  const r = table().results.find(x => x.range[0] <= total && total <= x.range[1]);
  const text = r.text.trim();
  const again = /roll again for opponent/i.test(text) ? "opponent" : /roll again for quarry/i.test(text) ? "quarry" : null;
  return { total, text, label: text.replace(/\s*\(roll again[^)]*\)\s*$/i, ""), again };
}

/**
 * The activity line, as HTML. `second`, for a result that asks for one, is { name, marker } - the creature rolled
 * again and any spawn marker to follow it. Pure.
 */
export function activityHtml(a, second = null)
{
  const named = a.again && second;
  return `<p class="vaarn-encounter-activity"><i>Activity (2d6 = ${a.total}): ${named ? a.label : a.text}.`
    + (named ? ` ${SECOND_LABEL[a.again]}: <b>${second.name}</b>.` : "") + `</i>${named ? second.marker ?? "" : ""}</p>`;
}

/**
 * The book's own encounter tables, by the RollTable names the Vaarn RollTables pack gives them: the environment tables
 * and the themed tables (RULED 2026-10-12, Matt: a draw from them gets an activity). Read from the data, not listed.
 */
export const BOOK_ENCOUNTER_FILES = ["Bestiary/Environment Encounter Tables.md", "Bestiary/Encounter Tables.md"];
export const BOOK_ENCOUNTER_TABLES = new Set(ROLLTABLES.filter(t => BOOK_ENCOUNTER_FILES.some(f => t.source.startsWith(`${f} :: `))).map(t => t.name));

/** Roll 2d6 on the table. Foundry only. */
export async function rollActivity()
{
  const roll = await evaluateRoll(new Roll("2d6"));
  return activityFor(roll.total);
}

/**
 * An encounter's activity, the second creature rolled when it asks for one: { activity, other } - `other` the entry
 * rolled again from `entries` (the same table, the same die), or null. Foundry only.
 */
export async function rollActivityWith(entries)
{
  const activity = await rollActivity();
  if(!activity.again || !entries?.length) return { activity, other: null };
  const roll = await evaluateRoll(new Roll(`1d${entries.length}`));
  return { activity, other: entries[roll.total - 1] ?? null };
}

/** The RollTable a draw card came from: a world table, or one in a RollTable compendium. Foundry only. */
async function drawnTable(id)
{
  if(!id) return null;
  const world = game.tables.get(id);
  if(world) return world;
  for(const pack of game.packs.filter(p => p.documentName === "RollTable"))
    if(pack.index.has(id)) return pack.getDocument(id);
  return null;
}

/**
 * CHUNK 2 (RULED 2026-10-12, Matt): a RollTable drawn straight from Foundry - a region section's table, or one of the
 * book's encounter tables - gets the activity line added to its card once, by the user who drew it, so every client
 * reads the same roll. A second creature is a draw of the same table again (its own die), carrying the cards' spawn
 * marker when it names a Bestiary creature.
 */
export function registerActivityOnDraws()
{
  Hooks.on("createChatMessage", async (message, options, userId) =>
  {
    if(userId !== game.user.id || message.getFlag("vaarn", "encounterActivity")) return;
    const table = await drawnTable(message.getFlag("core", "RollTable"));
    if(!table || !(table.getFlag?.("vaarn", "regionSectionTable") || BOOK_ENCOUNTER_TABLES.has(table.name))) return;
    try
    {
      const activity = await rollActivity();
      let second = null;
      if(activity.again)
      {
        // a card rolled on a smaller die (a settlement's Overview, Settlement Encounter Roll) rolls its second on it too
        const die = Number(message.getFlag("vaarn", "encounterDie")) || null;
        const r = (await table.roll(die ? { roll: new Roll(`1d${die}`) } : {})).results[0];
        const text = String(r?.getChatText?.() ?? r?.text ?? "").replace(/<[^>]+>/g, "").trim();
        if(text)
        {
          // every creature it names, each from its own pack (Book Encounter Table Spawn, 2026-10-12)
          const { resolveEncounterCreatures, spawnMarker, resultGeneratorsOf, generatorMarker } = await import("./encounter-spawn.js");
          // and a generator for one with no stat block (Activity Line Generator Button, 2026-10-13)
          second = { name: text, marker: resolveEncounterCreatures(text).map(spawnMarker).join("")
                                         + resultGeneratorsOf(text).map(g => generatorMarker(g.result)).join("") };
        }
      }
      await message.update({ content: (message.content ?? "") + activityHtml(activity, second),
                             "flags.vaarn.encounterActivity": { total: activity.total } });
    }
    catch(err) { console.error("Vaarn | Encounter Activity on a drawn table failed:", err); }
  });
}
