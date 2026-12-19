/**
 * CHAT CARD FOLLOW-UP BUTTONS (foundry-system-index.csv row of that name, RULED 2026-10-11, Matt).
 *
 * A chat card from Generate Narrative or a drawn RollTable whose result names something the module can make shows
 * a GM-only "Follow-up rolls" box, one button per such result - the same box a journal page shows, reading the same
 * kind of list (follow-up-data.js CARD_FOLLOW_UPS) and making documents the same way (follow-up.js makeDocs).
 *
 * Where a page links what it made under "Made here", a card cannot be written to by everyone who sees it, so each
 * press posts a short GM-only card naming what was made and where it came from. A place (an Oasis, an Oracle's
 * Sanctum) is rolled onto a card of its own. A roll that belongs to whoever caroused - a Wound, a Gleam Test - is
 * shown and left to the Referee to apply (RULED): the card does not know who it was.
 *
 * Which card it is: Generate Narrative marks its cards with flags.vaarn.narrative (the generator's key) - a card from
 * before the mark has none and gets no box. A RollTable draw carries Foundry's own core.RollTable id, so a draw made
 * before this reads too.
 */

import { cardFollowUps, followUpLabel } from "./follow-up-data.js";
import { DOC_KINDS, makeDocs } from "./follow-up.js";
import { evaluateRoll, onRenderChatMessage } from "../compat.js";

const whisperGM = () => ChatMessage.getWhisperRecipients("GM").map(u => u.id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** The card's source key: "narrative:<key>", "table:<RollTable name>", or null. */
export function cardSource(message)
{
  const narrative = message.getFlag("vaarn", "narrative");
  if(narrative) return `narrative:${narrative}`;
  const id = message.getFlag("core", "RollTable");
  if(!id) return null;
  const name = game.tables.get(id)?.name
    ?? game.packs.find(p => p.documentName === "RollTable" && p.index.get(id))?.index.get(id)?.name;
  return name ? `table:${name}` : null;
}

/** Post one result's card: what was made, or what was rolled, named with where it came from. */
function post(from, body)
{
  return ChatMessage.create({ whisper: whisperGM(), content: `<p><b>${esc(from)}</b></p>${body}` });
}

/** Make what one card result names. */
async function makeForCard(r)
{
  const f = r.followUp, from = r.value;
  if(DOC_KINDS.has(f.kind))
  {
    const docs = await makeDocs(f);
    if(docs?.length) return post(from, `<p>${docs.map(d => `@UUID[${d.uuid}]{${esc(d.name)}}`).join(", ")}</p>`);
    return;
  }
  if(f.kind === "place")
  {
    const { rollLocationDetails, detailsHtml } = await import("./region-details.js");
    const details = rollLocationDetails(f.type);
    if(!details) throw new Error(`${f.type} has no tables to roll here.`);
    return post(from, `<h3>${esc(f.type)}</h3>${detailsHtml(details)}`);
  }
  if(f.kind === "roll" && f.what === "wounds")
  {
    // "roll d10 on the Wounds table": the d10 is the depth below 0 HP; Biological and Synthetic both shown, since
    // the card does not know who caroused
    const { BIOLOGICAL_WOUNDS, SYNTHETIC_WOUNDS, getWound } = await import("../actor/wounds-data.js");
    const roll = await evaluateRoll(new Roll("1d10"));
    const line = (kind, table) => { const w = getWound(table, -roll.total); return w ? `<p><b>${kind}:</b> ${esc(w.name)} - ${esc(w.effect)}</p>` : ""; };
    return post(from, `<p>d10 = <b>${roll.total}</b> (the Wound at -${roll.total} HP). Apply it to the character who caroused:</p>`
      + line("Biological", BIOLOGICAL_WOUNDS) + line("Synthetic", SYNTHETIC_WOUNDS));
  }
  if(f.kind === "roll" && f.what === "gleam")
  {
    const { ROLLTABLES } = await import("../actor/rolltable-data.js");
    const t = ROLLTABLES.find(x => x.name === "Gleam Test Table");
    const roll = await evaluateRoll(new Roll("1d20"));
    const at = n => t.results.find(x => n >= x.range[0] && n <= x.range[1])?.text ?? "";
    return post(from, `<p>d20 = <b>${roll.total}</b>. Add the character's Gleam and read the Gleam Test Table at that total; `
      + `at ${roll.total} alone it reads:</p><p>${esc(at(roll.total))}</p>`);
  }
}

export function registerCardFollowUps()
{
  onRenderChatMessage((message, html) =>
  {
    if(!game.user.isGM) return;
    const source = cardSource(message);
    if(!source || html.find(".vaarn-card-follow-ups").length) return;
    // a drawn table's own result text, not the table's description that the card also shows
    // (.result-text up to v12; from v13 each result's .description inside .table-results)
    const text = html.find(".result-text, .table-results .description").text() || $(`<div>${message.content}</div>`).text();
    const found = cardFollowUps(source, { html: message.content, text });
    if(!found.length) return;
    const box = $(`<div class="vaarn-trap-card vaarn-vault-controls vaarn-card-follow-ups"><p style="margin:0 0 4px"><b>Follow-up rolls</b></p></div>`);
    for(const r of found)
    {
      const b = $(`<button type="button" title="${esc(r.label ? `${r.label}: ${r.value}` : r.value)}">${esc(r.label ? r.value : "")}${r.label ? ": " : ""}${esc(followUpLabel(r.followUp))}</button>`);
      b.click(async ev =>
      {
        ev.preventDefault();
        const btn = ev.currentTarget;
        btn.disabled = true;
        try { await makeForCard(r); }
        catch(err) { console.error(err); ui.notifications.error(`${r.value}: ${err.message}`); }
        finally { btn.disabled = false; }
      });
      box.append(b);
    }
    const content = html.find(".message-content");
    (content.length ? content : html).append(box);
  });
}
