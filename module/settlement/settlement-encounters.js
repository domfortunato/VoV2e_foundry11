/**
 * Settlement Encounter Roll (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt): a generated
 * settlement's Overview page rolls the book's In Settlement encounter table on a die the GM sets there - any a region
 * section page offers, d20 by default - and records that the party is in the settlement.
 *
 * The roll is a draw of the Vaarn RollTables' In Settlement Encounters, so its card carries what any drawn book
 * encounter table's does: the activity line (its second creature rolled on the same die), a Spawn per creature and a
 * generator for a result with no stat block. The card is the GM's.
 *
 * settlementDie is pure, for the test; the rest is Foundry's.
 */

import { DICE } from "../region/region-encounters.js";
import { SETTLEMENT_LANDSCAPE } from "../battle/battle-buttons.js";
import { onJournalPageView, evaluateRoll, resultChatText, rollVisibility } from "../compat.js";

export const SETTLEMENT_TABLE = "In Settlement Encounters";
export const DEFAULT_DIE = 20;
export const PARTY_SETTLEMENT_SETTING = "partySettlement";
export const PARTY_SETTLEMENT_HOOK = "vaarnPartySettlement";

/** The die a settlement's encounters roll, from its journal's settlementEncounter flag: one a section offers, else d20. Pure. */
export function settlementDie(flag)
{
  const d = Number(flag?.die);
  return DICE.includes(d) ? d : DEFAULT_DIE;
}

/* ---------- Foundry ---------- */

const dieOfJournal = journal => settlementDie(journal?.getFlag("vaarn", "settlementEncounter"));

/** The settlement the party is recorded in: { journal, die }, or null (none, or its journal was deleted). */
export function partySettlement()
{
  const journal = game.journal.get(game.settings.get("vaarn", PARTY_SETTLEMENT_SETTING)?.journalId);
  return journal?.getFlag("vaarn", "settlement") ? { journal, die: dieOfJournal(journal) } : null;
}

export async function setPartySettlement(journalId)
{
  await game.settings.set("vaarn", PARTY_SETTLEMENT_SETTING, journalId ? { journalId } : {});
}

/** The In Settlement Encounters RollTable, from the Vaarn RollTables compendium (or the world, if imported there). */
export async function settlementTable()
{
  const world = game.tables.getName(SETTLEMENT_TABLE);
  if(world) return world;
  for(const pack of game.packs.filter(p => p.documentName === "RollTable"))
  {
    const e = pack.index.find(i => i.name === SETTLEMENT_TABLE);
    if(e) return pack.getDocument(e._id);
  }
  return null;
}

/** Roll the settlement's encounter on its die and post the draw's card to the GM. Returns { total, die, text }. */
export async function rollSettlementEncounter(journal)
{
  const table = await settlementTable();
  if(!table) throw new Error(`${SETTLEMENT_TABLE} is in no RollTable compendium or the world.`);
  const die = dieOfJournal(journal);
  const roll = await evaluateRoll(new Roll(`1d${die}`));
  const results = table.getResultsForRoll(roll.total);
  // the die rides on the card, so the activity's second creature is rolled on it too (encounter-activity.js)
  // battleScene: the card's Make a battle scene, an Abandoned City (Battle Scenes from Section, battle-buttons.js)
  await table.toMessage(results, { roll, messageData: { flavor: `${journal.name}: ${SETTLEMENT_TABLE} (d${die})`,
                                   flags: { vaarn: { encounterDie: die, battleScene: { landscape: SETTLEMENT_LANDSCAPE, from: `${journal.name}: a settlement's battle map is the Abandoned City.` } } } },
                                   messageOptions: { rollMode: CONST.DICE_ROLL_MODES.PRIVATE } });
  return { total: roll.total, die, text: results.map(r => r.getChatText?.() ?? r.text).join(", ") };
}

function overviewBox(journal)
{
  const die = dieOfJournal(journal);
  const box = $(`<div class="vaarn-trap-card vaarn-vault-controls"><button type="button" data-settlement="roll">Roll an encounter (d${die})</button>`
    + `<button type="button" data-settlement="here"></button>`
    + `<div style="margin-top:4px"><label>Die: </label><select title="A smaller die rolls only the lower, easier entries: the book rolls d6 for easy encounters, d12 for standard, d20 for the full range.">`
    + DICE.map(d => `<option value="${d}" ${d === die ? "selected" : ""}>d${d}</option>`).join("") + `</select></div></div>`);
  const here = box.find('button[data-settlement="here"]');
  const showHere = () =>
  {
    const isHere = partySettlement()?.journal.id === journal.id;
    here.text(isHere ? "The party is in this settlement" : "The party is in this settlement: record it").prop("disabled", isHere);
  };
  showHere();
  here.click(async ev =>
  {
    ev.preventDefault();
    await setPartySettlement(journal.id);
    ui.notifications.info(`The party is in ${journal.name}.`);
    showHere();
  });
  box.find('button[data-settlement="roll"]').click(async ev =>
  {
    ev.preventDefault();
    const btn = ev.currentTarget;
    btn.disabled = true;
    try { const { total, die, text } = await rollSettlementEncounter(journal); ui.notifications.info(`Encounter in ${journal.name}: d${die} = ${total} - ${text}.`); }
    catch(err) { console.error(err); ui.notifications.error(`That encounter roll failed: ${err.message}`); }
    finally { btn.disabled = false; }
  });
  box.find("select").change(async ev =>
  {
    await journal.setFlag("vaarn", "settlementEncounter", { die: Number(ev.currentTarget.value) });
    box.find('button[data-settlement="roll"]').text(`Roll an encounter (d${dieOfJournal(journal)})`);
  });
  return box;
}

export function registerSettlementEncounters()
{
  game.settings.register("vaarn", PARTY_SETTLEMENT_SETTING, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(PARTY_SETTLEMENT_HOOK)
  });
  Hooks.on("renderJournalPageSheet", (sheet, html) =>
  {
    if(!game.user.isGM || sheet.isEditable) return;
    const page = sheet.document, journal = page.parent;
    if(!journal || journal.getFlag("vaarn", "settlement")?.pages?.overview !== page.id) return;
    const content = html.filter(".journal-page-content").add(html.find(".journal-page-content"));
    (content.length ? content : html.last()).prepend(overviewBox(journal));
  });
}
