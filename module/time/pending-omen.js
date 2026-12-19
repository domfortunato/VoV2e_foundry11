/**
 * Pending Omen Encounter (foundry-system-index.csv row of that name, RULED 2026-10-12, Matt).
 *
 * An Omen the Exploration Clock rolls names a creature (vault-encounters.js, region-encounters.js). It is kept as the
 * PENDING OMEN - the creature, its Spawn name, where it was seen and the table it came from - until used or dismissed;
 * a later Omen replaces it. While one is pending, every Clock Encounter line carries an offer: the GM may run the
 * card's own rolled encounter or the omen's creature (the honor-system choice - nothing forced):
 *
 *   Use the omen     a GM card: the encounter is the omen's creature, its activity rolled as any wandering
 *                    encounter's (Encounter Activity Roll, from the table it came from), with Spawn; the omen cleared
 *   Dismiss omen     clears it; also in the Exploration Clock window, under the Party location
 *
 * Only the Clock's checks (ruled): the page Roll an encounter buttons and drawn tables neither keep nor offer one.
 * Offered wherever the next Encounter happens, naming where it was seen (ruled). A stale offer (used, dismissed or
 * replaced since) says so. offerHtml and omenFrom* are pure, for the test; the rest is Foundry's.
 */

import { onRenderChatMessage, resultText } from "../compat.js";

export const OMEN_SETTING = "pendingOmen";
export const OMEN_HOOK = "vaarnPendingOmen";

/** The pending omen a region section's Omen leaves: the entry it named. Pure. */
export function omenFromRegion(e, { region, section, page }, id)
{
  // its generator too, so Use the omen offers it (Activity Line Generator Button, 2026-10-13)
  return { id, name: e.base ?? e.text, creature: e.creature ?? null, generator: e.generator ?? null, where: `${region}, ${section}`, from: { kind: "region", page } };
}

/** The pending omen a vault level's Omen leaves. Pure. */
export function omenFromVault(e, { vault, level, page }, id)
{
  return { id, name: e.name, creature: e.name, where: `${vault} level ${level}`, from: { kind: "vault", page, vault, level } };
}

/** The pending omen a settlement's Omen leaves (Settlement Clock Environment, 2026-10-12). Pure. */
export function omenFromSettlement(e, { settlement, journal }, id)
{
  // a steed's or pet's pack, and a result's generator, so Use the omen offers what the encounter line would (Group 659)
  return { id, name: e.text, creature: e.creature ?? null, pack: e.pack ?? null, generator: e.generator ?? null,
           where: settlement, from: { kind: "settlement", journal } };
}

/** The offer on an Encounter line while an omen is pending, as HTML; its buttons are added on the card. Pure. */
export function offerHtml(omen)
{
  if(!omen) return "";
  return `<p class="vaarn-omen-offer" data-omen="${omen.id}"><b>Omen pending:</b> ${omen.name} (seen in ${omen.where}).</p>`;
}

/* ---------- Foundry ---------- */

export const pendingOmen = () => game.settings.get("vaarn", OMEN_SETTING) || null;

/** Keep an omen as the pending one, replacing any other. GM only; a player's client keeps nothing. */
export async function setPendingOmen(omen)
{
  if(!game.user.isGM) return;
  await game.settings.set("vaarn", OMEN_SETTING, omen);
}

export async function clearPendingOmen()
{
  if(!game.user.isGM) return;
  await game.settings.set("vaarn", OMEN_SETTING, null);
}

/** A fresh id for a new omen, so an offer made before it can tell it is stale. */
export const newOmenId = () => foundry.utils.randomID();

/** The entries of the table the omen came from, for its activity's second creature, or []. */
async function entriesOf(from)
{
  if(from?.kind === "settlement")
  {
    const { settlementEntries } = await import("../settlement/settlement-clock.js");
    const { settlementTable, settlementDie } = await import("../settlement/settlement-encounters.js");
    const journal = from.journal ? await fromUuid(from.journal) : null;
    const table = await settlementTable();
    return table ? settlementEntries([...table.results].map(r => ({ range: r.range, text: resultText(r) })), settlementDie(journal?.getFlag("vaarn", "settlementEncounter"))) : [];
  }
  const page = from?.page ? await fromUuid(from.page) : null;
  if(!page) return [];
  if(from.kind === "vault") return page.getFlag("vaarn", "vaultEncounters")?.entries ?? [];
  const { entriesOfPage } = await import("../region/region-encounters.js");
  return entriesOfPage(page);
}

/** Use the pending omen: post the GM card for it and clear it. */
export async function useOmen(id)
{
  const omen = pendingOmen();
  if(!omen || omen.id !== id) return ui.notifications.warn("That omen is gone - used, dismissed or replaced since.");
  const { rollActivityWith, activityHtml } = await import("../actor/encounter-activity.js");
  const entries = await entriesOf(omen.from);
  const { activity, other } = await rollActivityWith(entries);
  const attr = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const where = omen.from?.kind === "vault" ? ` data-vault="${attr(omen.from.vault)}" data-level="${omen.from.level}"` : "";
  const marker = (name, pack = null) => name ? `<span class="vaarn-vault-spawn" data-creature="${attr(name)}"${where}${pack ? ` data-pack="${attr(pack)}"` : ""}></span>` : "";
  const { generatorMarker } = await import("../actor/encounter-spawn.js");
  const otherName = other ? (other.text ?? other.name) : null, otherCreature = other ? (other.creature ?? other.name ?? null) : null;
  await ChatMessage.create({
    whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
    content: `<p class="vaarn-vault-encounter"><b>Encounter - the omen's creature:</b> <b>${omen.name}</b> (seen in ${omen.where}).${marker(omen.creature, omen.pack)}${omen.generator ? generatorMarker(omen.generator) : ""}</p>`
      + activityHtml(activity, other && { name: otherName, marker: marker(otherCreature, other.pack) + (other.generator ? generatorMarker(other.generator) : "") }),
    flags: { vaarn: { omenUsed: omen.id } }
  });
  await clearPendingOmen();
  ui.notifications.info(`The encounter is the omen's ${omen.name}; the omen is used.`);
}

export async function dismissOmen(id = null)
{
  const omen = pendingOmen();
  if(!omen || (id && omen.id !== id)) return ui.notifications.warn("That omen is gone - used, dismissed or replaced since.");
  await clearPendingOmen();
  ui.notifications.info(`The omen of ${omen.name} is dismissed.`);
}

export function registerPendingOmen()
{
  game.settings.register("vaarn", OMEN_SETTING, { scope: "world", config: false, type: Object, default: null,
    onChange: () => Hooks.callAll(OMEN_HOOK) });
  // an offer's buttons, GM only, on any card that carries one; a stale offer says so
  onRenderChatMessage((message, html) =>
  {
    if(!game.user.isGM) return;
    html.find(".vaarn-omen-offer").each((_, p) =>
    {
      const id = p.dataset.omen, live = pendingOmen()?.id === id;
      if(!live) { $(p).append(` <i>(the omen is gone - used, dismissed or replaced)</i>`); return; }
      const use = $(`<button type="button" class="vaarn-omen-use">Use the omen</button>`);
      const dismiss = $(`<button type="button" class="vaarn-omen-dismiss">Dismiss omen</button>`);
      use.click(async ev => { ev.preventDefault(); ev.currentTarget.disabled = true; await useOmen(id); });
      dismiss.click(async ev => { ev.preventDefault(); ev.currentTarget.disabled = true; await dismissOmen(id); });
      $(p).append(" ", use, " ", dismiss);
    });
  });
  // a used, dismissed or replaced omen redraws the cards that offer it, so their buttons stay true
  Hooks.on(OMEN_HOOK, () =>
  {
    for(const m of game.messages.contents.slice(-50))
      if(m.content?.includes("vaarn-omen-offer")) ui.chat?.updateMessage?.(m);
  });
}
