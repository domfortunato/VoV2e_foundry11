/**
 * Book Encounter Table Spawn (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt).
 *
 * The creatures an encounter table's result names, each with the compendium it spawns from: the Bestiary, or - for
 * the Feral Pets and the Steeds and Vehicles tables - the Pets, Steeds or Vehicles pack (ruled: spawn them). A result
 * naming two ("d8 Legionaries + Centurion") gives one each (ruled). A name the book spells otherwise than its stat
 * block resolves through ENCOUNTER_ALIASES (ruled: add them).
 *
 * A result naming no stat block offers its generator instead (RESULT_GENERATORS, Encounter Result Generator Button).
 *
 * resolveEncounterCreatures and resultGeneratorsOf are pure, for the test; the card hook (registerEncounterTableSpawn)
 * is Foundry's.
 */

import { PETS } from "./pets-data.js";
import { STEEDS } from "./steeds-data.js";
import { VEHICLES } from "./vehicles-data.js";
import { creatureOf } from "../region/region-data.js";
import { bestiaryNameOf } from "../region/region-names.js";
import { onRenderChatMessage } from "../compat.js";

export const PACKS = { bestiary: "vaarn.bestiary", pets: "vaarn.pets", steeds: "vaarn.steeds", vehicles: "vaarn.vehicles" };

/**
 * A book encounter result's name -> the stat block it is (RULED 2026-10-12, Matt: add the aliases). Each is the book's
 * own link in the vault's Encounter Tables and Environment Encounter Tables pages ([[Stat Block|Shown Name]]).
 */
export const ENCOUNTER_ALIASES = {
  "Blight Beasts": { name: "Blightbeast", pack: "bestiary" },
  "Centurion": { name: "Hegemony Centurion", pack: "bestiary" },
  "Children of the Darkling Sun": { name: "Child of the Darkling Sun", pack: "bestiary" },
  "Dessicators": { name: "Desiccator", pack: "bestiary" },
  "Myrmidons": { name: "Hegemony Myrmidon", pack: "bestiary" },
  "Ordinator": { name: "Hegemony Ordinator", pack: "bestiary" },
  "Quill-Spiders": { name: "Quill Spider", pack: "bestiary" },
  "Rangers": { name: "Hegemony Ranger", pack: "bestiary" },
  "Scintillating Swarmer": { name: "Scintillating Swarm", pack: "bestiary" },
  "Seekers": { name: "Seeker of Eyeless Wisdom", pack: "bestiary" },
  "Spectres of Indifference": { name: "Spectre of Indifference", pack: "bestiary" },
  "Suppressor": { name: "Hegemony Suppressor", pack: "bestiary" },
  "Trained Yurling": { name: "Yurling", pack: "bestiary" },
  "Hegemony Ornithopter": { name: "Ornithopter", pack: "vehicles" }
};

/** Results that name no stat block - a generator's subject, or a group with no one creature - so get no Spawn. */
export const NO_STAT_BLOCK = new Set(["Trade Caravan", "Lost NPC", "Newbeasts", "Rival Adventurers", "Synths", "Lesser Quantum Daemon", "Greater Quantum Daemon"]);

/**
 * Encounter Result Generator Button (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt): a result
 * naming no stat block offers the generator that makes it. Lost NPC, Newbeasts and Synths roll the Basic NPC table -
 * Newbeast or Synth ancestry fixed, the roll being the group's leader or a notable member - as a GM chat card, no
 * Actor. Trade Caravan is a chat card from the Trade Caravan tables. A daemon is made at the size the result names,
 * with no choice. How many Rival Adventurers, and their Level, are the GM's, asked in blank boxes; the party shares one
 * Transport, Work For and Current Activity, on a card that lists them.
 */
export const RESULT_GENERATORS = {
  "Lost NPC": { kind: "npc", ancestry: null, label: "Generate the Lost NPC" },
  "Newbeasts": { kind: "npc", ancestry: "Newbeast", label: "Generate the Newbeasts' leader", role: "Leader or notable member of the Newbeasts" },
  "Synths": { kind: "npc", ancestry: "Synth", label: "Generate the Synths' leader", role: "Leader or notable member of the Synths" },
  "Trade Caravan": { kind: "narrative", key: "trade_caravans", label: "Generate the Trade Caravan" },
  "Rival Adventurers": { kind: "rival", label: "Generate Rival Adventurers" },
  "Lesser Quantum Daemon": { kind: "daemon", size: "Lesser", label: "Generate a Lesser Quantum Daemon" },
  "Greater Quantum Daemon": { kind: "daemon", size: "Greater", label: "Generate a Greater Quantum Daemon" }
};

/** Every generator a result names, in order, once each: [{ result, kind, ... }]. Pure. */
export function resultGeneratorsOf(text)
{
  const out = [];
  for(const part of String(text ?? "").split(/\s*\+\s*/))
  {
    const result = creatureOf(part.trim());
    const g = RESULT_GENERATORS[result];
    if(g && !out.some(o => o.result === result)) out.push({ result, ...g });
  }
  return out;
}

/**
 * The rival group's size and Level, the GM's (the book: the PCs' Level and number), each from a blank box. Resolves
 * to { count, level } - count a whole number of 1 or more, level one of 1 or more or null (blank: Level 1, as the
 * Generate Rival Adventurer macro does) - or null when there is no count. Foundry only.
 */
function askRivalGroup()
{
  return new Promise(resolve =>
  {
    const whole = s => { const n = Number(s); return s !== "" && Number.isInteger(n) && n >= 1 ? n : null; };
    new Dialog(
    {
      title: "Rival Adventurers",
      content: `<p>The book: the same Level as the PCs, and as many.</p>
        <div class="form-group"><label>How many?</label><input type="number" id="vaarn-rival-count" min="1" step="1"></div>
        <div class="form-group"><label>Level (blank = 1)</label><input type="number" id="vaarn-rival-level" min="1" step="1"></div>`,
      buttons:
      {
        create: { label: "Create", callback: html =>
        {
          const count = whole(String(html.find("#vaarn-rival-count").val()).trim());
          resolve(count ? { count, level: whole(String(html.find("#vaarn-rival-level").val()).trim()) } : null);
        } },
        cancel: { label: "Cancel", callback: () => resolve(null) }
      },
      default: "create",
      close: () => resolve(null)
    }, { width: 320 }).render(true);
  });
}

/**
 * A generator marker for a card line, as spawnMarker is for a creature: the cards' hook turns it into the result's
 * GM-only generator button (a Settlement Clock Environment encounter line, 2026-10-12). Pure.
 */
export function generatorMarker(result)
{
  return RESULT_GENERATORS[result] ? `<span class="vaarn-result-generator" data-result="${String(result).replace(/"/g, "&quot;")}"></span>` : "";
}

/**
 * A result's generator as a button, for a card or a journal page (a region section's Roll an encounter, Activity
 * Line Generator Button 2026-10-13), or null when no generator makes it. Foundry only.
 */
export function generatorButton(result)
{
  const g = RESULT_GENERATORS[result];
  if(!g) return null;
  const b = $(`<button type="button">${g.label}</button>`);
  b.click(async ev =>
  {
    ev.preventDefault();
    ev.currentTarget.disabled = true;
    try { if(!await runResultGenerator({ result, ...g })) ev.currentTarget.disabled = false; }
    catch(err) { console.error(err); ui.notifications.error(`That generator failed: ${err.message}`); ev.currentTarget.disabled = false; }
  });
  return b;
}

/** Runs one result's generator. Resolves false when the GM cancelled. Foundry only. */
export async function runResultGenerator(g)
{
  const gmWhisper = ChatMessage.getWhisperRecipients("GM");
  if(g.kind === "npc")
  {
    const { buildNPC, buildBioHtml } = await import("./npc-builder.js");
    const npc = await buildNPC(g.ancestry);
    const role = g.role ? `<p><i>${g.role}.</i></p>` : `<p><i>${g.result}.</i></p>`;
    await ChatMessage.create({ whisper: gmWhisper, user: game.user.id, content: `<h3>${npc.name}</h3>${role}${buildBioHtml(npc)}` });
    return true;
  }
  if(g.kind === "narrative")
  {
    const { COMPOSITE_GENERATORS } = await import("./composite-generator-data.js");
    const { rollGeneratorHtml } = await import("./composite-roller.js");
    const generator = COMPOSITE_GENERATORS.find(x => x.key === g.key);
    // the key marks the card, as Generate Narrative's does, so its results offer their Follow-up rolls
    await ChatMessage.create({ whisper: gmWhisper, user: game.user.id, content: `<h3>${generator.heading}</h3>${rollGeneratorHtml(generator)}`, flags: { vaarn: { narrative: g.key } } });
    return true;
  }
  if(g.kind === "daemon")
  {
    const { createQuantumDaemon } = await import("./quantum-daemon.js");
    const actor = await createQuantumDaemon(g.size);
    ui.notifications.info(`Created "${actor.name}" (${g.size} Quantum Daemon) in the "Generated Creatures" folder. Roll its Level, AV and Morale from its sheet.`);
    actor.sheet.render(true);
    return true;
  }
  if(g.kind === "rival")
  {
    const ask = await askRivalGroup();
    if(!ask) return false;
    const { createRivalAdventurer, rollRivalGroup } = await import("./rival-adventurer.js");
    // one Transport, Work For and Current Activity for the party; each member its own ancestry, role and gear
    const group = await rollRivalGroup();
    const members = [];
    for(let i = 0; i < ask.count; i++) members.push(await createRivalAdventurer(null, ask.level, "average", { group }));
    const rows = members.map(m => `<li>@UUID[${m.actor.uuid}]{${m.actor.name}} - ${m.ancestry} ${m.role}: ${m.equipment}</li>`).join("");
    await ChatMessage.create({ whisper: gmWhisper, user: game.user.id, content:
      `<h3>Rival Adventurers</h3><p><b>Level:</b> ${ask.level ?? 1}</p><p><b>Transport:</b> ${group.transport}</p>` +
      `<p><b>Works For:</b> ${group.workFor}</p><p><b>Currently:</b> ${group.activity}</p><ul>${rows}</ul>` });
    ui.notifications.info(`Created ${ask.count} Rival Adventurer${ask.count === 1 ? "" : "s"} in the "Rival Adventurers" folder.`);
    return true;
  }
  return false;
}

const ROSTERS = [["pets", PETS], ["steeds", STEEDS], ["vehicles", VEHICLES]].map(([pack, list]) => [pack, new Set(list.map(x => x.name))]);
const singulars = n => [n, n.replace(/ies$/i, "y"), n.replace(/es$/i, ""), n.replace(/s$/i, "")];

/** One creature mention -> { name, pack } or null. Pure. */
export function resolveOne(part)
{
  // the whole name first - "Sandworm (Juvenile)" is a stat block of its own - then without its count or note
  const whole = String(part).trim().replace(/^\d*d\d+\s+/i, "");
  const exact = bestiaryNameOf(whole);
  if(exact) return { name: exact, pack: "bestiary" };
  const raw = creatureOf(String(part).trim());
  const alias = ENCOUNTER_ALIASES[raw];
  if(alias) return { ...alias };
  const b = bestiaryNameOf(raw);
  if(b) return { name: b, pack: "bestiary" };
  for(const [pack, names] of ROSTERS) { const hit = singulars(raw).find(n => names.has(n)); if(hit) return { name: hit, pack }; }
  return null;
}

/** A spawn marker the cards' hook turns into a GM-only button (vault-encounters.js registerVaultEncounterCards). Pure. */
export function spawnMarker({ name, pack })
{
  const attr = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<span class="vaarn-vault-spawn" data-creature="${attr(name)}"${pack && pack !== "bestiary" ? ` data-pack="${attr(PACKS[pack])}"` : ""}></span>`;
}

/** Every creature a result names, in order, once each: [{ name, pack }]. Pure. */
export function resolveEncounterCreatures(text)
{
  const out = [];
  for(const part of String(text ?? "").split(/\s*\+\s*/))
  {
    const r = resolveOne(part);
    if(r && !out.some(o => o.name === r.name && o.pack === r.pack)) out.push(r);
  }
  return out;
}

/** A drawn table's name, from the world or a RollTable pack's index, without loading it. Foundry only. */
function tableName(id)
{
  if(!id) return null;
  const world = game.tables.get(id);
  if(world) return world.name;
  for(const pack of game.packs.filter(p => p.documentName === "RollTable")) { const e = pack.index.get(id); if(e) return e.name; }
  return null;
}

/**
 * A book encounter table drawn straight from Foundry: each result's card line gets a GM-only "Spawn one X" for every
 * creature it names, from its own pack, into Generated Creatures - as a region section table's draw already does.
 */
export function registerEncounterTableSpawn()
{
  // a generator marker on any card line (generatorMarker) becomes its result's button
  onRenderChatMessage((message, html) =>
  {
    if(!game.user.isGM) return;
    html.find(".vaarn-result-generator").each((_, span) =>
    {
      const b = generatorButton(span.dataset.result);
      if(b) $(span).replaceWith(b);
    });
  });
  onRenderChatMessage(async (message, html) =>
  {
    if(!game.user.isGM) return;
    const { BOOK_ENCOUNTER_TABLES } = await import("./encounter-activity.js");
    if(!BOOK_ENCOUNTER_TABLES.has(tableName(message.getFlag("core", "RollTable")))) return;
    html.find(".table-draw .table-results li, .table-results li").each((_, li) =>
    {
      if($(li).find(".vaarn-book-table-spawn").length) return;
      const text = $(li).find(".description").text().trim() || $(li).text().trim();
      const found = resolveEncounterCreatures(text);
      const generators = resultGeneratorsOf(text);
      if(!found.length && !generators.length) return;
      const box = $(`<div class="vaarn-book-table-spawn"></div>`);
      for(const g of generators)
      {
        const b = $(`<button type="button">${g.label}</button>`);
        b.click(async ev =>
        {
          ev.preventDefault();
          ev.currentTarget.disabled = true;
          try { if(!await runResultGenerator(g)) ev.currentTarget.disabled = false; }
          catch(err) { console.error(err); ui.notifications.error(`That generator failed: ${err.message}`); ev.currentTarget.disabled = false; }
        });
        box.append(b);
      }
      for(const c of found)
      {
        const b = $(`<button type="button">Spawn one ${c.name}</button>`);
        b.click(async ev =>
        {
          ev.preventDefault();
          ev.currentTarget.disabled = true;
          try
          {
            const { spawnNamedCreature } = await import("./bestiary-spawn.js");
            const { generatedCreaturesFolderId, folderPathOf } = await import("../vault/vault-folder.js");
            const actor = await spawnNamedCreature(c.name, { folder: await generatedCreaturesFolderId(), packId: PACKS[c.pack] });
            if(!actor) throw new Error(`${c.name} is not in the ${c.pack} compendium.`);
            ui.notifications.info(`Spawned ${actor.name} in "${folderPathOf(actor)}".`);
            actor.sheet.render(true);
          }
          catch(err) { console.error(err); ui.notifications.error(`That spawn failed: ${err.message}`); ev.currentTarget.disabled = false; }
        });
        box.append(b);
      }
      $(li).append(box);
    });
  });
}
