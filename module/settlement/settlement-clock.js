/**
 * Settlement Clock Environment (foundry-system-index.csv row of that name, build plan and rulings 2026-10-12, Matt).
 *
 * The Exploration Clock's third environment, Settlement:
 *
 *   the check         the desert's (1 Encounter, 2 Omen). An Encounter rolls In Settlement Encounters on the party's
 *                     settlement's Overview die (none recorded: the book's table, d20), with its activity, a Spawn per
 *                     creature and a generator for a result with no stat block; an Omen becomes the pending omen
 *   Start the day     as in the desert: weather, the check, the Vigilance Die (RULED: it decides who sees whom first)
 *   In town           Roll Settlement Changes - for a return to a settlement visited before, so the world changed
 *                     without the party (RULED, GM-driven) - posts the change to the GM and writes it, with the day,
 *                     onto the settlement's Overview (RULED); Offer carousing posts a card on which each character
 *                     carouses once (RULED), d20 + EGO (Carousing EGO Roll). Nothing about a cost: Jade Ibis has none.
 *
 * settlementEntries, settlementEncounterLine and changeRecordHtml are pure, for the test; the rest is Foundry's.
 */

import { DEFAULT_DIE, partySettlement, settlementTable } from "./settlement-encounters.js";
import { regionCheckKind } from "../region/region-encounters.js";
import { resolveEncounterCreatures, spawnMarker, resultGeneratorsOf, generatorMarker, PACKS } from "../actor/encounter-spawn.js";
import { evaluateRoll, onRenderChatMessage, resultText, resultChatText, rollVisibility } from "../compat.js";

export const CHANGES_TABLE = "Settlement Changes";
export const CHANGES_HEADING = "<h3>Changes</h3>";

/** The entries a settlement's encounter rolls on, 1 to `die`: { text, creatures, generator }. Pure. */
export function settlementEntries(results, die = DEFAULT_DIE)
{
  return results.slice().sort((a, b) => a.range[0] - b.range[0]).filter(r => r.range[0] <= die).map(r =>
  {
    const text = String(r.text).replace(/<[^>]+>/g, "").trim();
    const creatures = resolveEncounterCreatures(text), first = creatures[0];
    return { text, creatures, generator: resultGeneratorsOf(text)[0]?.result ?? null,
             // the pending omen's Spawn and the activity's second creature read `creature` and `pack` (pending-omen.js);
             // `pack` is a pet's, steed's or vehicle's compendium, null for the Bestiary (found in Group 659: d6 Zorses)
             creature: first?.name ?? null, pack: first && first.pack !== "bestiary" ? PACKS[first.pack] : null };
  });
}

/** An entry's buttons on a card: a Spawn per creature, or its generator. Pure. */
export const entryMarkers = e => e ? e.creatures.map(spawnMarker).join("") + (e.generator ? generatorMarker(e.generator) : "") : "";

/** The card line for a settlement's Encounter or Omen. Pure. */
export function settlementEncounterLine(kind, { settlement, entries, total })
{
  const e = entries[total - 1];
  if(!e) return "";
  if(kind === "omen") return `<p class="vaarn-vault-omen"><b>Omen, ${settlement}:</b> signs of <b>${e.text}</b> (d${entries.length} = ${total}).</p>`;
  return `<p class="vaarn-vault-encounter"><b>${settlement} encounters:</b> d${entries.length} = ${total} - <b>${e.text}</b>.${entryMarkers(e)}</p>`;
}

/**
 * A Settlement Changes result as the Overview records it. Pure. The table's text is the data's Markdown-ish
 * "**Change:** New Fad  \n**Description:** ..." (found in Group 659 written raw onto the page): bold made bold, one line.
 */
export function changeRecordHtml({ day, text })
{
  const body = String(text).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\s*\n\s*/g, " ").trim();
  return `<p><b>Day ${day}:</b> ${body}</p>`;
}

/* ---------- Foundry ---------- */

/** The party's settlement's entries and its name, or the book table's at d20 when none is recorded. */
export async function partySettlementEntries()
{
  const loc = partySettlement();
  const table = await settlementTable();
  if(!table) throw new Error("In Settlement Encounters is in no RollTable compendium or the world.");
  const entries = settlementEntries([...table.results].map(r => ({ range: r.range, text: r.text })), loc?.die ?? DEFAULT_DIE);
  return { loc, entries, name: loc?.journal.name ?? "In Settlement (no settlement recorded)" };
}

/** The line a Settlement check's Encounter or Omen gets, or "". */
export async function settlementCheckExtra(envKey, text)
{
  const kind = regionCheckKind(text);
  if(envKey !== "settlement" || !kind) return "";
  const { loc, entries, name } = await partySettlementEntries();
  const total = (await evaluateRoll(new Roll(`1d${entries.length}`))).total;
  const line = settlementEncounterLine(kind, { settlement: name, entries, total });
  const PO = await import("../time/pending-omen.js");
  if(kind === "omen")
  {
    await PO.setPendingOmen(PO.omenFromSettlement(entries[total - 1], { settlement: name, journal: loc?.journal.uuid ?? null }, PO.newOmenId()));
    return line;
  }
  const offer = PO.offerHtml(PO.pendingOmen());
  const { rollActivityWith, activityHtml } = await import("../actor/encounter-activity.js");
  const { activity, other } = await rollActivityWith(entries);
  // a battle Scene: a settlement's is the Abandoned City (Battle Scenes from Section, RULED 2026-10-14, Matt)
  const { battleMarker, SETTLEMENT_LANDSCAPE } = await import("../battle/battle-buttons.js");
  return line + activityHtml(activity, other && { name: other.text, marker: entryMarkers(other) }) + offer
    + battleMarker(SETTLEMENT_LANDSCAPE, `${name}: a settlement's battle map is the Abandoned City.`);
}

async function changesTable()
{
  const world = game.tables.getName(CHANGES_TABLE);
  if(world) return world;
  for(const pack of game.packs.filter(p => p.documentName === "RollTable"))
  {
    const e = pack.index.find(i => i.name === CHANGES_TABLE);
    if(e) return pack.getDocument(e._id);
  }
  return null;
}

/** Roll Settlement Changes for the party's settlement: a GM card, and the change written onto its Overview. */
export async function rollSettlementChange()
{
  const loc = partySettlement();
  if(!loc) return ui.notifications.warn("Record which settlement the party is in first - on its Overview, or in the Clock's Party settlement.");
  const table = await changesTable();
  if(!table) return ui.notifications.error(`${CHANGES_TABLE} is in no RollTable compendium or the world.`);
  const roll = await evaluateRoll(new Roll(table.formula || "1d20"));
  const results = table.getResultsForRoll(roll.total);
  await table.toMessage(results, { roll, messageData: { flavor: `${loc.journal.name}: ${CHANGES_TABLE}` },
                                   messageOptions: { rollMode: CONST.DICE_ROLL_MODES.PRIVATE } });
  const page = loc.journal.pages.get(loc.journal.getFlag("vaarn", "settlement")?.pages?.overview);
  if(page)
  {
    const { currentTime } = await import("../time/vaarn-time.js");
    const text = results.map(r => r.getChatText?.() ?? r.text).join(" ");
    const html = page.text.content ?? "";
    await page.update({ "text.content": html + (html.includes(CHANGES_HEADING) ? "" : CHANGES_HEADING) + changeRecordHtml({ day: currentTime().day, text }) });
  }
  ui.notifications.info(`${loc.journal.name} has changed - written on its Overview.`);
}

/** Post the carousing card: everyone sees it, and each character may carouse on it once. */
export async function offerCarousing()
{
  const where = partySettlement()?.journal.name;
  await ChatMessage.create({
    content: `<div class="vaarn-carouse-offer"><p><b>Carousing${where ? ` in ${where}` : ""}.</b> Each character may carouse once on this card: d20 + EGO.</p></div>`,
    flags: { vaarn: { carouseOffer: { settlement: where ?? null } } }
  });
}

/** Who has caroused on an offer card: { actorId: name }. */
const carousedOn = message => message.getFlag("vaarn", "caroused") ?? {};

export function registerSettlementClock()
{
  Hooks.on("renderChatMessage", (message, html) =>
  {
    const box = html.find(".vaarn-carouse-offer");
    if(!box.length || !message.getFlag("vaarn", "carouseOffer")) return;
    const done = carousedOn(message);
    if(Object.keys(done).length) box.append(`<p class="vaarn-caroused"><i>Caroused: ${Object.values(done).join(", ")}</i></p>`);
    const b = $(`<button type="button">Carouse (d20 + EGO)</button>`);
    b.click(async ev =>
    {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try
      {
        const { pickCarouser, rollCarousing } = await import("../actor/carousing.js");
        const actor = await pickCarouser(game.user, { exclude: new Set(Object.keys(carousedOn(message))) });
        if(!actor) return;
        // one carouse per character per card (RULED): marked first, so a second click finds it taken
        await message.setFlag("vaarn", `caroused.${actor.id}`, actor.name);
        await rollCarousing(actor);
      }
      catch(err) { console.error(err); ui.notifications.error(`Carousing failed: ${err.message}`); }
      finally { ev.currentTarget.disabled = false; }
    });
    box.append(b);
  });
}
