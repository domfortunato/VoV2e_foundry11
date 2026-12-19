/**
 * RollTable Card Markdown Rendering (foundry-system-index.csv row of that name, RULED 2026-10-13, Matt: option 1).
 *
 * rolltable-data.js writes a multi-column row as Markdown-ish text - "**Change:** New Fad  \n**Description:** ..." -
 * and Foundry's draw card shows it as is, asterisks and all. This turns it into what it means ON THE CARD ONLY: a
 * **label** bold, a line break a break. The data, the world's RollTables and every reader of the text (follow-ups,
 * region entries, generator matching, the Clock's check reader) are untouched; the RollTable editor still shows the
 * markup. Vaarn tables only - a table the Referee made keeps Foundry's own card.
 *
 * TEXT NODES, NOT innerHTML: other hooks put buttons on the same card, and rewriting the HTML would drop their click
 * handlers. markupParts is pure, for the test; the hook is Foundry's.
 */

import { isVaarnTable } from "./roll-card-visibility.js";
import { onRenderChatMessage } from "../compat.js";

/**
 * A text's pieces: [{ text } | { bold } | { br: true }]. A "**...**" pair is bold; a line break (Markdown's
 * trailing-two-spaces one too) is a break. Pure.
 */
export function markupParts(text)
{
  const out = [];
  const lines = String(text).split(/[ \t]*\r?\n[ \t]*/);
  lines.forEach((line, i) =>
  {
    if(i) out.push({ br: true });
    let last = 0;
    for(const m of line.matchAll(/\*\*([^*]+?)\*\*/g))
    {
      if(m.index > last) out.push({ text: line.slice(last, m.index) });
      out.push({ bold: m[1] });
      last = m.index + m[0].length;
    }
    if(last < line.length) out.push({ text: line.slice(last) });
  });
  return out;
}

/** Does this text carry anything markupParts would change? Pure. */
export const hasMarkup = text => /\*\*[^*]+?\*\*|\n/.test(String(text));

/* ---------- Foundry ---------- */

function tableNameOf(id)
{
  if(!id) return null;
  return game.tables.get(id)?.name
    ?? game.packs.find(p => p.documentName === "RollTable" && p.index.get(id))?.index.get(id)?.name ?? null;
}

/** Replace each text node holding markup with its pieces, as nodes. */
function renderMarkup(root)
{
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for(let n = walker.nextNode(); n; n = walker.nextNode()) if(hasMarkup(n.nodeValue)) nodes.push(n);
  for(const node of nodes)
  {
    const frag = document.createDocumentFragment();
    for(const p of markupParts(node.nodeValue))
    {
      // the newline stays as text beside the break, so a hook reading the card's text later still finds the words
      // apart ("Leader\nDescription:", not "LeaderDescription:" - found in Group 662)
      if(p.br) frag.append(document.createTextNode("\n"), document.createElement("br"));
      else if(p.bold !== undefined) { const b = document.createElement("b"); b.textContent = p.bold; frag.append(b); }
      else frag.append(document.createTextNode(p.text));
    }
    node.replaceWith(frag);
  }
}

export function registerRollTableCardMarkup()
{
  onRenderChatMessage((message, html) =>
  {
    if(!isVaarnTable(tableNameOf(message.getFlag("core", "RollTable")))) return;
    html.find(".result-text, .table-results .description").each((_, el) => renderMarkup(el));
  });
}
