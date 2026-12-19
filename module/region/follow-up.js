/**
 * FOLLOW-UP ROLL BUTTON (foundry-system-index.csv row of that name, build plan RULED 2026-10-08, Matt).
 *
 * A region location page whose details name something the module can make gets a "Follow-up rolls" box, one
 * button per such result (follow-up-data.js). The buttons are found when the page is shown, from its own
 * "Label: value" lines, so nothing new is stored on a page and regions made before this get them too. A button
 * can be pressed again; whatever it makes is linked on the page under "Made here", or rolled into the page as
 * its own section.
 *
 * PLACE WITHIN A PLACE (row of that name, RULED 2026-10-08, Matt): a result naming another kind of location
 * rolls that place into the page as its own section, once; the inner place's own results then get buttons read
 * with its tables (follow-up-data.js pageSegments), with no limit on nesting. A Settlement result waits for
 * Settlement Creation.
 */

import { FOLLOW_UPS, followUpLabel, pageFollowUps, SETTLEMENT_PAGE_TYPE } from "./follow-up-data.js";
import { evaluateRoll } from "../compat.js";

const rerender = page => page.parent?.sheet?.rendered ? page.parent.sheet.render(false) : page.sheet?.render(false);
const MADE_HEAD = "<h3>Made here</h3>";
const ANOMALY_LINE = /<b>(?:&rarr;|→) Anomaly:<\/b>/;

/** A region route's hazard, as its region's flag records it (the GM's edits included). */
function routeHazardOf(page, routeId)
{
  return page.parent?.getFlag("vaarn", "region")?.routes?.[routeId]?.hazard ?? null;
}

/** The Actor folder a vault room page's documents go in (Vault Actor Folders), or null for any other page. */
async function vaultFolderOf(page)
{
  const f = page.getFlag("vaarn", "vaultRoom");
  if(!f || !page.parent) return null;
  const { vaultLevelFolderId } = await import("../vault/vault-folder.js");
  return vaultLevelFolderId(page.parent.name, f.level);
}

/** Link what a button made on its page, under "Made here", naming the result it came from. */
export async function linkMade(page, docs, from)
{
  const text = page.text.content ?? "";
  const lines = docs.map(d => `<p>@UUID[${d.uuid}]{${d.name}} (from ${from})</p>`).join("");
  await page.update({ "text.content": text.includes(MADE_HEAD) ? text.replace(MADE_HEAD, MADE_HEAD + lines) : text + MADE_HEAD + lines });
}

/** Ask one question with a select; resolves with the chosen value, or null when closed. */
function ask(title, label, options)
{
  return new Promise(resolve =>
  {
    new Dialog({
      title,
      content: `<div class="form-group"><label>${label}</label><select name="pick">${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></div>`,
      buttons: { ok: { label: "Create", callback: html => resolve(html.find('select[name="pick"]').val()) } },
      default: "ok",
      close: () => resolve(null)
    }).render(true);
  });
}

/** The follow-up kinds that make documents, which a page links and a chat card names (makeDocs). */
export const DOC_KINDS = new Set(["item", "depthCreature", "monster", "daemon", "cache", "creature"]);

/**
 * Make the documents one follow-up names, and return them - or null when the GM closed a question. Shared by a
 * page's Follow-up rolls and a chat card's (Chat Card Follow-up Buttons, RULED 2026-10-11). `folder` is an Actor
 * folder for what it spawns (a vault level's); without one, creatures go in Generated Creatures.
 *
 * An item may carry `count` dice (the wind-barge's d8 Trade Goods); a cache may carry its `size`, which skips the
 * question; a creature may be a `steed` (the lost Zorse, from the Steeds compendium).
 */
export async function makeDocs(f, { folder = null } = {})
{
  const { generatedCreaturesFolderId, folderPathOf } = await import("../vault/vault-folder.js");
  switch(f.kind)
  {
    case "item":
    {
      const builders = await import("../item/loot-builders.js");
      const n = f.count ? Math.max(1, (await evaluateRoll(new Roll(f.count))).total) : 1;
      const data = [];
      for(let i = 0; i < n; i++) data.push(...await builders[f.builder]());
      const items = await getDocumentClass("Item").createDocuments(data);
      ui.notifications.info(`Created ${items.map(i => `"${i.name}"`).join(" and ")} in the Items directory.`);
      return items;
    }
    case "depthCreature":
    {
      // ONE creature from the Depth N column, redirects followed, as the Banisher's Summon rolls it (RULED 2026-10-11)
      const { rollLairCreaturesAtDepth } = await import("../actor/lair-rooms-roller.js");
      const { spawnNamedCreature } = await import("../actor/bestiary-spawn.js");
      const rolled = await rollLairCreaturesAtDepth(f.depth);
      const name = rolled.names.find(n => n.resolvedName)?.resolvedName;
      if(!name) throw new Error(`Depth ${f.depth} rolled "${rolled.result}", which names no Bestiary creature.`);
      const actor = await spawnNamedCreature(name, { folder: folder ?? await generatedCreaturesFolderId() });
      if(!actor) throw new Error(`${name} is not in the Bestiary.`);
      ui.notifications.info(`Spawned one ${actor.name} (Depth ${rolled.finalDepth}${rolled.redirects.length ? `, after ${rolled.redirects.join(", ")}` : ""}) in "${folderPathOf(actor)}".`);
      return [actor];
    }
    case "monster":
    {
      const { generateMonster } = await import("../actor/monster-generator.js");
      const actor = await generateMonster();
      if(actor && folder) await actor.update({ folder });
      return actor ? [actor] : null;
    }
    case "daemon":
    {
      const size = await ask("Generate Quantum Daemon", "Size", [["Lesser", "Lesser"], ["Greater", "Greater"]]);
      if(!size) return null;
      const { createQuantumDaemon } = await import("../actor/quantum-daemon.js");
      const actor = await createQuantumDaemon(size, { folder });
      ui.notifications.info(`Created "${actor.name}" (${size} Quantum Daemon) in "${folderPathOf(actor)}".`);
      return [actor];
    }
    case "cache":
    {
      const { sizesOf } = await import("../actor/treasure-cache-data.js");
      const { createCache, sizeLabel } = await import("../actor/treasure-cache.js");
      const known = f.size ? sizesOf(f.type).indexOf(f.size) : -1;
      const pick = known >= 0 ? String(known)
        : await ask(`Generate ${f.type} Cache`, "Size", sizesOf(f.type).map((_, i) => [String(i), sizeLabel(f.type, i)]));
      if(pick === null) return null;
      return [await createCache(f.type, Number(pick))];
    }
    case "creature":
    {
      const { spawnNamedCreature, spawnNamedSteed } = await import("../actor/bestiary-spawn.js");
      const actor = await (f.steed ? spawnNamedSteed : spawnNamedCreature)(f.name, { folder: folder ?? await generatedCreaturesFolderId() });
      if(!actor) throw new Error(`${f.name} is not in the ${f.steed ? "Steeds compendium" : "Bestiary"}.`);
      ui.notifications.info(`Spawned ${actor.name} in "${folderPathOf(actor)}".`);
      return [actor];
    }
  }
  return null;
}

/** Make what one follow-up result names, and link or write it on the page. */
async function makeFollowUp(page, { label, value, followUp: f })
{
  const from = `${label}: ${value}`;
  // a document is made the same way for a page and a chat card (makeDocs); a vault room's go in its level's folder
  if(DOC_KINDS.has(f.kind))
  {
    const docs = await makeDocs(f, { folder: await vaultFolderOf(page) });
    return docs?.length ? linkMade(page, docs, from) : undefined;
  }
  switch(f.kind)
  {
    case "composite":
    {
      const { COMPOSITE_GENERATORS } = await import("../actor/composite-generator-data.js");
      const { rollGeneratorHtml } = await import("../actor/composite-roller.js");
      const g = COMPOSITE_GENERATORS.find(x => x.key === f.key);
      const html = `<h3>${g.heading} (from ${from})</h3>${rollGeneratorHtml(g)}`;
      return page.update({ "text.content": (page.text.content ?? "") + html });
    }
    case "vault":
    {
      const { openVaultTuner } = await import("../vault/vault-tuner.js");
      const { MODULE_DEFAULT, newSeed } = await import("../vault/vault-layout.js");
      // a region page is "3. Name"; a settlement page is "Major Asset: Vault Entrance", so a settlement's vault takes
      // the town's name (found in Group 607: it was "Major Asset: Vault Entrance Vault")
      const name = (page.parent?.getFlag("vaarn", "settlement") ? page.parent.name : page.name.replace(/^\d+\.\s*/, "")) + " Vault";
      return openVaultTuner({ ...MODULE_DEFAULT, seed: newSeed() }, { name, onGenerated: journal => linkMade(page, [journal], from) });
    }
    case "faction":
    {
      const { VaarnFactionBrowser } = await import("../actor/faction-browser.js");
      // An open browser turns to this faction rather than a second taking over its window.
      const open = Object.values(ui.windows).find(w => w instanceof VaarnFactionBrowser);
      if(open) { open.selectedName = f.faction; return open.render(true); }
      return new VaarnFactionBrowser({ selectedName: f.faction }).render(true);
    }
    case "place":
    {
      if(f.type === "Settlement")
      {
        // a Holy Place in a Settlement (Settlement Creation chunk 7, RULED 2026-10-08): the settlement is built as a
        // region Settlement's is - its own journal and map, its Location from the section's Landscape - and linked.
        // Since 2026-10-11 (Matt) it opens Generate Settlement first, as a region Vault page opens the Tuner: nothing
        // printed this settlement's rolls yet, so the seed is free; the Location stays the section's.
        const { rngFrom } = await import("./region-layout.js");
        const { settlementLocationIn } = await import("./region-details.js");
        const { regionFromFlag } = await import("./region-scene.js");
        const { openSettlementWindow } = await import("../settlement/settlement-window.js");
        const seed = `${page.parent?.id}|${page.id}|settlement`;
        let landscape = null;
        try { const rf = page.parent?.getFlag("vaarn", "region"); const W = rf && regionFromFlag(rf), L = W?.locs[page.getFlag("vaarn", "regionLocation")?.loc]; landscape = L ? W.sections[L.section]?.landscape : null; }
        catch(e) { console.warn("Settlement Creation: no section Landscape for", page.name, e); }
        const location = landscape ? settlementLocationIn(landscape, rngFrom(seed + "|location")) : undefined;
        return openSettlementWindow({ seed }, { link: { location, onCreated: journal => linkMade(page, [journal], from) } });
      }
      // A goal the region may already hold (RULED 2026-10-11): link the region's locations of that type, other than
      // this page, and roll one only when there is none.
      if(f.seek)
      {
        const rf = page.parent?.getFlag("vaarn", "region");
        const found = (rf?.locs ?? []).filter(x => x.type === f.type && x.page && x.page !== page.id).map(x => page.parent.pages.get(x.page)).filter(Boolean);
        if(found.length)
        {
          ui.notifications.info(`${found.length} ${f.type}${found.length === 1 ? "" : "s"} in this region: linked on the page.`);
          return linkMade(page, found, from);
        }
      }
      // Place Within a Place (RULED 2026-10-08): the inner place's details from its own tables, as a region page of
      // that type rolls them, as a section headed with where it came from; its creatures join the page's Spawn buttons.
      const { rollLocationDetails, detailsHtml } = await import("./region-details.js");
      const { spawnsOf } = await import("./region-journal.js");
      const details = rollLocationDetails(f.type);
      if(!details) throw new Error(`${f.type} has no tables to roll here.`);
      const html = `<h3>${f.type} (from ${from})</h3>${detailsHtml(details)}`;
      const spawns = page.getFlag("vaarn", "regionSpawns") ?? [];
      const added = spawnsOf(details).filter(s => !spawns.some(x => x.name === s.name));
      return page.update({ "text.content": (page.text.content ?? "") + html, ...(added.length ? { "flags.vaarn.regionSpawns": [...spawns, ...added] } : {}) });
    }
  }
}

/** The follow-up type a page reads as: a region location's type, or a settlement page's (chunk 6). */
export function followUpType(page)
{
  const region = page.getFlag("vaarn", "regionLocation")?.type;
  if(region) return region;
  // A NESTED ANOMALY (Matt, 2026-10-11) reads as an Anomaly, so its effects get the same buttons: a route whose hazard
  // is one, and a vault room whose Special Room is one - known by its own "→ Anomaly:" line, since the room's flag
  // keeps only a special room that makes a document, and vaults made before this have the line too.
  const route = page.getFlag("vaarn", "regionRoute");
  if(route) return routeHazardOf(page, route.route) === "Anomaly" ? "Anomaly" : null;
  // Any other vault room reads as a Vault Room: its Room Feature and Trinket lines (Nested Generator Rolls chunk C).
  if(page.getFlag("vaarn", "vaultRoom")) return ANOMALY_LINE.test(page.text?.content ?? "") ? "Anomaly" : "Vault Room";
  const kind = page.getFlag("vaarn", "settlementLocation")?.kind;
  if(kind) return SETTLEMENT_PAGE_TYPE[kind] ?? null;
  return page.parent?.getFlag("vaarn", "settlement")?.pages?.overview === page.id ? "Settlement Overview" : null;
}

/** The page's Follow-up rolls box, or null when nothing on it names anything. */
export function followUpBox(page)
{
  const type = followUpType(page);
  if(!FOLLOW_UPS[type]) return null;
  const found = pageFollowUps(page.text.content, type);
  if(!found.length) return null;
  const box = $(`<div class="vaarn-trap-card vaarn-vault-controls"><p style="margin:0 0 4px"><b>Follow-up rolls</b></p></div>`);
  for(const r of found)
  {
    // an inner place's own results say which place they belong to
    const where = r.segment ? `${r.segType} › ` : "";
    const b = $(`<button type="button" title="${`${where}${r.label}: ${r.value}`.replace(/"/g, "")}">${where}${r.value}: ${followUpLabel(r.followUp)}</button>`);
    b.click(async ev =>
    {
      ev.preventDefault();
      const btn = ev.currentTarget;
      btn.disabled = true;
      try { await makeFollowUp(page, r); rerender(page); }
      catch(err) { console.error(err); ui.notifications.error(`${r.value}: ${err.message}`); }
      finally { btn.disabled = false; }
    });
    box.append(b);
  }
  return box;
}
