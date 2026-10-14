/**
 * Vault Lair Omen (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt).
 *
 * A vault lair rolls on Lair Rooms by depth, which prints no omen; the desert Lair Generator prints one per creature.
 * A vault lair borrows that row's OMEN - never its Location, the vault room being the location - to help the Referee
 * describe the scene or answer listening at a door. Both tables are matched through the Bestiary name a creature
 * resolves to (the vault lair's resolvedName; the desert row's Inhabitants through bestiaryNameOf). A creature with no
 * desert lair row gets no omen line (ruled). A house extension, not a book rule.
 *
 * Shown with the lair's content - the room page's planned lair, the lines Spawn the lair writes and the Generate Room
 * Contents card (room-contents.js), the Generate Lair Rooms card - and quoted by a Hint to Hazard or Lair room that
 * points at the lair (vault-journal.js). Pure: the test reads it in Node.
 */

import { ROLLTABLES } from "../actor/rolltable-data.js";
import { creatureOf } from "../region/region-data.js";
import { bestiaryNameOf } from "../region/region-names.js";

export const LAIR_GENERATOR = "The Desert/Lair.md :: Lair Generator (d100)";

let OMENS = null;
/** Bestiary name -> the desert Lair Generator's Omen for it. Built once. */
export function lairOmens()
{
  if(OMENS) return OMENS;
  OMENS = new Map();
  const table = ROLLTABLES.find(t => t.source === LAIR_GENERATOR);
  for(const r of table?.results ?? [])
  {
    const inhabitants = r.text.match(/\*\*Inhabitants:\*\*\s*([^\n]*)/)?.[1]?.trim(), omen = r.text.match(/\*\*Omen:\*\*\s*([^\n]*)/)?.[1]?.trim();
    if(!inhabitants || !omen) continue;
    for(const part of inhabitants.split(/\s*\+\s*/))
    {
      const name = bestiaryNameOf(creatureOf(part));
      if(name && !OMENS.has(name)) OMENS.set(name, omen);
    }
  }
  return OMENS;
}

/** A creature's omen by its Bestiary name, or null. */
export const omenOf = name => (name && lairOmens().get(name)) || null;

/** The omens a lair's creatures carry, once each, in the lair's order: [{ name, omen }]. */
export function lairOmenList(mentions)
{
  const out = [];
  for(const m of mentions ?? [])
  {
    const omen = omenOf(m.resolvedName ?? m.actor?.name);
    if(omen && !out.some(o => o.omen === omen)) out.push({ name: m.resolvedName ?? m.actor?.name, omen });
  }
  return out;
}

/** A lair's omen lines, as HTML: one "Omen:" line per creature that has one, or "". */
export const lairOmenHtml = mentions => lairOmenList(mentions).map(o => `<p><b>Omen:</b> ${o.omen}</p>`).join("");
