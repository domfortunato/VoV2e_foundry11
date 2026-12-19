/**
 * Build the system compendium packs from tracked source, on first load.
 *
 * THE PROBLEM THIS SOLVES. Before 2026-09-02 a fresh clone of this repo
 * shipped NO compendium content at all. That was verified, not assumed: a
 * clone produced exactly two files, packs/bestiary/000068.ldb and
 * packs/rolltables/000005.ldb, and nothing else.
 *
 * A Foundry v11 pack is a LevelDB, which is three kinds of file:
 *   *.log         write-ahead log; new writes land here first
 *   *.ldb         immutable sorted tables; only ever created and deleted
 *   MANIFEST-*    the index — which .ldb files currently ARE the database
 *   CURRENT       a pointer naming the live MANIFEST
 * Compaction merges the log and the old tables into NEW .ldb files with new
 * numbers, writes a new manifest, and deletes the old tables. So:
 *   - the filenames rotate, and git sees delete+add rather than a
 *     modification, storing a fresh full-size blob every single time
 *   - .gitignore excluded CURRENT and MANIFEST-* on the stated premise that
 *     "the actual compendium data lives in the .ldb files". It does not.
 *     Without the manifest nothing knows those .ldb files exist, so what was
 *     tracked was unreadable.
 *   - worse, the one tracked .ldb was one LevelDB had already deleted. Its
 *     own log says so: "Delete type=2 #68" against tracked 000068.ldb.
 *
 * THE FIX IS NOT TO TRACK IT BETTER. The packs are a BUILD OUTPUT. The real
 * source is already in version control and already the declared source of
 * truth — bestiary-data.js (157 creatures) and rolltable-data.js (79
 * tables) — so the database can simply be rebuilt wherever it is missing.
 * packs/ is now gitignored and this module is the build step.
 *
 * WHY A LOAD HOOK RATHER THAN A CLI BUILD. The goal is that installing the
 * system into a brand-new world yields the book content with no manual step.
 * A user installing from the repo will not run a packaging command, so a
 * build that depends on one does not meet that goal.
 *
 * KEPT CURRENT ON EVERY LOAD since 2026-10-14 (Compendium Sync on Data
 * Change, the 2026-09-30 decline reversed by Matt): a data pack is rebuilt whole
 * when its built content's fingerprint changes - see syncDataPacks. Until then
 * it was built only when EMPTY, and the dev sync macros kept this repo's packs
 * current by hand. vaarn.macros and vaarn.music re-sync on every load by their
 * own comparisons, below.
 */

import { BESTIARY } from "./actor/bestiary-data.js";
import { PETS } from "./actor/pets-data.js";
import { STEEDS } from "./actor/steeds-data.js";
import { VEHICLES } from "./actor/vehicles-data.js";
import { buildVehicleDoc } from "./actor/vehicle-build.js";
import { ROLLTABLES } from "./actor/rolltable-data.js";
import { buildCreatureDoc } from "./actor/bestiary-build.js";
import { tokenPath, artAvailable } from "./actor/bestiary-art.js";
import { makeFolderResolver, buildDescription, desiredResults } from "./actor/rolltable-build.js";
import { buildPackItems } from "./item/pack-items.js";
import { MUSIC_PLAYLIST } from "./music-data.js";
import { stableId, withStableIds, contentHash } from "./stable-id.js";
import { filePicker } from "./compat.js";

const BESTIARY_PACK = "vaarn.bestiary";
const PETS_PACK = "vaarn.pets";
const STEEDS_PACK = "vaarn.steeds";
const VEHICLES_PACK = "vaarn.vehicles";
const ROLLTABLE_PACK = "vaarn.rolltables";
const ITEM_PACK = "vaarn.items";

/**
 * Run a write against a pack with its lock explicitly taken and restored.
 *
 * The lock DOES block writes, and consistently. Tested 2026-09-02 on locked
 * vaarn.rolltables by running the identical write twice, locked then
 * unlocked: locked, both Document#update and Document.create throw "You may
 * not modify the ... Compendium which is currently locked" and nothing is
 * written; unlocked, the same write succeeds.
 *
 * An earlier note here said the opposite — that writes went through a lock
 * anyway. That was wrong, and believing it had a real cost: sync-rolltables.js
 * had no unlock, so its pack mode reported "Updated 1" and wrote nothing. The
 * likeliest source of the mistake is that world.vaarn-rolltables is a WORLD
 * compendium reporting locked:false, so a run believed to be writing through
 * a lock was writing to the unlocked pack beside it.
 *
 * Restore in a finally regardless, so a failed build never leaves a published
 * pack open. Same pattern as sync-bestiary.js, tested against a forced
 * mid-loop failure.
 *
 * ONE AT A TIME, ACROSS EVERY PACK (2026-09-29, found testing Music Playlist).
 * A pack's lock is not its own: every compendium's lock lives in ONE world
 * setting, core.compendiumConfiguration, and configure() reads that whole
 * object, changes one key and writes it all back. Two unlock/relock sections
 * running at once lose each other's writes. On load the guide sync
 * (guide-pack.js, its own ready hook) relocked a guide pack with a copy read
 * before the music sync unlocked vaarn.music, so the music delete was refused
 * as locked. So every section queues behind the last one. Never call this
 * from inside fn - it would wait on itself.
 */
let unlockQueue = Promise.resolve();

export function withUnlocked(pack, fn)
{
  const run = unlockQueue.then(async () =>
  {
    const wasLocked = pack.locked;
    if(wasLocked) await pack.configure({ locked: false });
    try { return await fn(); }
    finally { if(wasLocked) await pack.configure({ locked: true }); }
  });
  unlockQueue = run.catch(() => {});
  return run;
}

/**
 * COMPENDIUM SYNC ON DATA CHANGE (foundry-system-index.csv row of that name,
 * the decline REVERSED 2026-10-14 by Matt). The six data packs - Items,
 * Bestiary, Pets, Steeds, Vehicles, RollTables - follow their data on every
 * GM load, not only when empty.
 *
 * WHY. Foundry replaces a player's system folder on an update, so a player's
 * packs are rebuilt fresh anyway. Matt's own games run from this repo folder,
 * whose packs/ nothing replaces, and he fills every encounter from them. The
 * eleventh regression run found vaarn.items 26 Items behind there, and the
 * field-by-field Item resync this replaces (Item Pack Repair, 2026-10-04) only
 * rewrote the fields a roster row sets - an edited description stayed.
 *
 * HOW. Each pack's content is built in memory exactly as a fresh build makes
 * it, with the stable ids (Stable Compendium Ids), and fingerprinted together
 * with the system version (contentHash). The fingerprints live in one hidden
 * world setting. A pack is rebuilt WHOLE - every document and folder deleted,
 * the built content created with its fixed ids, so links into it survive - when
 * it is empty, when its fingerprint differs from the stored one (a world
 * without the setting rebuilds once), or when its document count differs (an
 * entry deleted by hand). Otherwise nothing is written. An edit a GM made
 * inside a system pack is overwritten on the next data change, as the README
 * says of updates; customised entries belong in the world or a pack of the
 * GM's own, which this never reads.
 *
 * The version is in the fingerprint because what a pack holds also depends on
 * the creation hooks (metal, intrinsic), which change with the code, not the
 * data - a release rebuilds everything once.
 */
const FINGERPRINT_SETTING = "packFingerprints";

/** The built content of one pack: { cls, docs, folderType } - docs carry _id and a folder PATH. */
async function itemContent()
{
  const groups = await buildPackItems();
  return { cls: Item, folderType: "Item",
           docs: withStableIds(ITEM_PACK, groups.flatMap(g => g.docs.map(doc => ({ ...doc, folder: g.folder })))) };
}

function bestiaryContent(useArt)
{
  // Document shape lives in bestiary-build.js so this and sync-bestiary.js
  // cannot build a creature differently - see buildCreatureDoc.
  return { cls: Actor, docs: withStableIds(BESTIARY_PACK, BESTIARY.map(entry => buildCreatureDoc(entry, useArt ? tokenPath(entry.name) : null))) };
}

/**
 * The pets pack - Pet Stat Block Import, 2026-09-13. Same builder as the
 * Bestiary, deliberately: a pet IS a Level/AV/Morale stat block. NO ART: no pet
 * has a token in tokens/, so every pet uses Foundry's default icon (Pet Token
 * Art), and artAvailable() answers only for the Bestiary.
 *
 * Level-Derived Trade Value (2026-09-18) and the companion kind (Companion
 * Ownership, 2026-09-19) are stamped here, because once in the world a pet is a
 * plain npc and nothing else says what it is. ONE DOCUMENT BUILDER PER PACK,
 * shared with macros/dev/sync-pets-steeds.js.
 */
function markLevelTradeValue(doc)
{
  doc.flags = foundry.utils.mergeObject(doc.flags ?? {}, { vaarn: { levelTradeValue: true } });
  return doc;
}

function markCompanionKind(doc, kind)
{
  doc.flags = foundry.utils.mergeObject(doc.flags ?? {}, { vaarn: { companionKind: kind } });
  return doc;
}

export function buildPetDoc(entry)
{
  return markCompanionKind(markLevelTradeValue(buildCreatureDoc(entry, null)), "pet");
}

/**
 * The steeds pack - Steed Stat Block Import, 2026-09-13. Same builder and
 * reasoning as the pets. NO ART by RULING (2026-09-13, Matt): seven of the eight
 * have tokens in tokens/Steeds, which may not ship (Steed Token Art).
 */
export function buildSteedDoc(entry)
{
  return markCompanionKind(markLevelTradeValue(buildCreatureDoc(entry, null)), "steed");
}

/** The vehicles pack - Vehicle Stat Block Import, 2026-09-18: its own builder (Hull, crew slots); no art. */
function vehicleContent()
{
  return { cls: Actor, docs: withStableIds(VEHICLES_PACK, VEHICLES.map(buildVehicleDoc)) };
}

function rolltableContent()
{
  return { cls: RollTable, folderType: "RollTable",
           docs: withStableIds(ROLLTABLE_PACK, ROLLTABLES.map(entry => ({
             name: entry.name,
             folder: entry.folder,
             formula: entry.formula,
             description: buildDescription(entry),
             results: desiredResults(entry)
           }))) };
}

/**
 * Bring one pack level with its content. Returns null when nothing was written,
 * else { fingerprint, count, built } - built is true when the pack was empty.
 */
async function syncDataPack(packId, content, stored, version)
{
  const pack = game.packs.get(packId);
  if(!pack) return null;
  const fingerprint = contentHash(JSON.stringify([version, content.docs]));
  const count = pack.index.size;
  if(count && stored[packId] === fingerprint && count === content.docs.length) return null;

  await withUnlocked(pack, async () =>
  {
    const opts = { pack: packId };
    const ids = [...pack.index.keys()];
    if(ids.length) await content.cls.deleteDocuments(ids, opts);
    const folders = pack.folders.map(f => f.id);
    if(folders.length) await Folder.deleteDocuments(folders, opts);

    let docs = content.docs;
    if(content.folderType)
    {
      // Folders first, and one path at a time: each level needs its parent's id.
      const resolve = makeFolderResolver(packId, content.folderType);
      const folderIds = new Map();
      for(const path of new Set(docs.map(d => d.folder).filter(Boolean)))
        folderIds.set(path, (await resolve(path)).id);
      docs = docs.map(d => ({ ...d, folder: d.folder ? folderIds.get(d.folder) : null }));
    }
    // One createDocuments call per pack - this runs during world load.
    await content.cls.createDocuments(docs, { ...opts, keepId: true });
  });
  return { fingerprint, count: content.docs.length, built: count === 0 };
}

/**
 * Every data pack, in turn. Returns { done: [{ label, count, built }], errors,
 * art } or null when this client is not the one to do it.
 */
export async function syncDataPacks()
{
  if(!game.user.isGM) return null;

  // ONE client builds, not every GM. isGM alone is not enough: this world has
  // two GM-privileged accounts (Matt's Gamemaster and the claudeGM automation
  // account), and two GMs loading within a few seconds of each other would both
  // write. activeGM designates exactly one connected GM deterministically.
  //
  // FAIL OPEN, NOT CLOSED. Compare ids rather than documents, and treat a
  // missing activeGM as "go ahead": a strict check that silently never ran
  // would be an empty compendium and no error, a far worse failure than the
  // duplicate it guards against.
  const designated = game.users?.activeGM;
  if(designated && designated.id !== game.user.id) return null;

  const stored = foundry.utils.deepClone(game.settings.get("vaarn", FINGERPRINT_SETTING) ?? {});
  const version = game.system?.version ?? "";
  const report = { done: [], errors: [], art: null };
  const plan = [
    [ITEM_PACK, "Items", () => itemContent()],
    [BESTIARY_PACK, "Bestiary", async () => { report.art = await artAvailable(); return bestiaryContent(report.art); }],
    [PETS_PACK, "Pets", () => ({ cls: Actor, docs: withStableIds(PETS_PACK, PETS.map(buildPetDoc)) })],
    [STEEDS_PACK, "Steeds", () => ({ cls: Actor, docs: withStableIds(STEEDS_PACK, STEEDS.map(buildSteedDoc)) })],
    [VEHICLES_PACK, "Vehicles", () => vehicleContent()],
    [ROLLTABLE_PACK, "RollTables", () => rolltableContent()]
  ];

  let changed = false;
  for(const [packId, label, make] of plan)
  {
    try
    {
      const r = await syncDataPack(packId, await make(), stored, version);
      if(!r) continue;
      stored[packId] = r.fingerprint;
      changed = true;
      report.done.push({ label, count: r.count, built: r.built });
    }
    catch(err)
    {
      // A failed build must not take the world down with it, nor stop the
      // packs after it. Its fingerprint is not stored, so the next load tries again.
      console.error(`Vaarn | building the ${label} pack failed:`, err);
      report.errors.push(`${label}: ${err.message}`);
    }
  }
  if(changed) await game.settings.set("vaarn", FINGERPRINT_SETTING, stored);
  return report;
}

/**
 * MACRO PACKAGING (foundry-system-index.csv "Macro Packaging", RULED
 * 2026-09-27 by Matt). The play-aid macros ship as the vaarn.macros compendium,
 * so a new world has them with no paste step.
 *
 * THE SOURCE IS THE DIRECTORY. Every .js file directly in macros/ ships;
 * macros/dev/ holds the build tools and is not read. A file is sorted by where
 * it is saved, so there is no ship list here to fall behind. Each Macro's name
 * is the file's own " * Vaarn: <Name>" header line - the name its World Macro
 * already carries - and the file name stands in if the header is missing.
 *
 * UNLIKE THE OTHER PACKS, THIS ONE IS KEPT CURRENT ON EVERY LOAD, not only
 * built when empty: a Macro whose script or name differs from its file is
 * rewritten, a missing one is created, and one whose file is gone is deleted.
 * That touches only the system's own pack. A world's Macros - including any a
 * GM dragged out of this compendium and then edited for house rules - are
 * never read or written, which was the 2026-08-26 objection to a load hook.
 * A Macro in the pack with no sourceFile flag is not ours and is left alone.
 */
const MACRO_PACK = "vaarn.macros";
const MACRO_DIR = "systems/vaarn/macros";
const MACRO_ICON = "icons/svg/dice-target.svg";

/** The shipped macro files as { file, name, command }, read fresh from disk. */
export async function readShippedMacros()
{
  const listing = await filePicker().browse("data", MACRO_DIR);
  const paths = (listing?.files ?? []).map(f => decodeURIComponent(String(f))).filter(f => f.endsWith(".js"));
  const out = [];
  for(const path of paths)
  {
    const file = path.split("/").pop();
    // Cachebust, or the browser can serve the copy it fetched last load and
    // the pack would be "synced" to a stale file.
    // getRoute: under a routePrefix the data folder is served at /<prefix>/.
    const res = await fetch(`${foundry.utils.getRoute(path)}?cb=${Date.now()}`);
    if(!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const command = (await res.text()).replace(/\r\n?/g, "\n").replace(/\s+$/, "");
    const header = command.match(/^\s*\*\s*Vaarn:\s*(.+?)\s*$/m);
    const name = header ? header[1]
      : file.replace(/\.js$/, "").split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
    out.push({ file, name, command });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Bring vaarn.macros into line with macros/*.js. Returns { created, updated,
 * deleted } counts, or null when this client is not the one to do it.
 */
export async function syncMacroPack()
{
  if(!game.user.isGM) return null;
  const designated = game.users?.activeGM;               // same guard as above
  if(designated && designated.id !== game.user.id) return null;
  const pack = game.packs.get(MACRO_PACK);
  if(!pack) return null;

  const shipped = await readShippedMacros();
  const existing = await pack.getDocuments();
  const byFile = new Map();
  for(const m of existing)
  {
    const src = m.getFlag("vaarn", "sourceFile");
    if(src) byFile.set(src, m);
  }

  const toCreate = [], toUpdate = [], toDelete = [];
  for(const s of shipped)
  {
    const have = byFile.get(s.file);
    if(!have)
    {
      toCreate.push({ _id: stableId(pack.collection, s.file), name: s.name, type: "script", scope: "global", img: MACRO_ICON,
                      command: s.command, flags: { vaarn: { sourceFile: s.file } } });
      continue;
    }
    byFile.delete(s.file);
    const same = have.name === s.name
      && String(have.command ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "") === s.command;
    if(!same) toUpdate.push({ _id: have.id, name: s.name, command: s.command });
  }
  for(const orphan of byFile.values()) toDelete.push(orphan.id);

  if(toCreate.length || toUpdate.length || toDelete.length)
    await withUnlocked(pack, async () =>
    {
      if(toCreate.length) await Macro.createDocuments(toCreate, { pack: pack.collection, keepId: true });
      if(toUpdate.length) await Macro.updateDocuments(toUpdate, { pack: pack.collection });
      if(toDelete.length) await Macro.deleteDocuments(toDelete, { pack: pack.collection });
    });
  return { created: toCreate.length, updated: toUpdate.length, deleted: toDelete.length };
}

/**
 * MUSIC PLAYLIST (foundry-system-index.csv "Music Playlist", RULED 2026-09-28
 * by Matt). One Playlist in vaarn.music, built from music-data.js.
 *
 * KEPT CURRENT ON EVERY LOAD, like vaarn.macros and for the same reason: more
 * tracks are expected, and an empty-only build would need the GM to empty the
 * pack by hand to see them. Only the system's own pack is touched; a playlist
 * a GM imported into their world is a copy and is never read or written.
 *
 * When the playlist differs from the data it is deleted and rebuilt rather
 * than patched sound by sound. Its id changes, which nothing depends on: a
 * world copy keeps playing its own files.
 */
const MUSIC_PACK = "vaarn.music";
const MUSIC_DIR = "systems/vaarn/audio/music";

export function buildMusicPlaylistDoc()
{
  const p = MUSIC_PLAYLIST;
  return {
    name: `${p.name} — music by ${p.composer}`,
    description: `<p>Music by ${p.composer}. Licensed <a href="${p.licenceUrl}">${p.licence}</a>: free to use and share, with credit to ${p.composer}.</p>`,
    mode: CONST.PLAYLIST_MODES.SEQUENTIAL,
    sounds: p.tracks.map((t, i) => ({
      name: t.name,
      path: `${MUSIC_DIR}/${t.file}`,
      description: `By ${p.composer}.`,
      volume: 0.5,
      sort: (i + 1) * 100000
    })),
    flags: { vaarn: { musicPlaylist: true } }
  };
}

/** The fields that decide whether the pack's playlist matches the data. */
function musicSignature(doc)
{
  const sounds = [...(doc.sounds ?? [])]
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
    .map(s => `${s.name}|${s.path}|${s.description ?? ""}`);
  return JSON.stringify([doc.name, doc.description ?? "", doc.mode, sounds]);
}

export async function syncMusicPack()
{
  if(!game.user.isGM) return null;
  const designated = game.users?.activeGM;               // same guard as above
  if(designated && designated.id !== game.user.id) return null;
  const pack = game.packs.get(MUSIC_PACK);
  if(!pack) return null;

  const want = buildMusicPlaylistDoc();
  const existing = await pack.getDocuments();
  const ours = existing.filter(d => d.getFlag("vaarn", "musicPlaylist"));
  if(ours.length === 1 && musicSignature(ours[0].toObject()) === musicSignature(want)) return null;

  await withUnlocked(pack, async () =>
  {
    if(ours.length) await Playlist.deleteDocuments(ours.map(d => d.id), { pack: pack.collection });
    await Playlist.create({ ...want, _id: stableId(pack.collection, "playlist") }, { pack: pack.collection, keepId: true });
  });
  return { tracks: want.sounds.length, rebuilt: ours.length > 0 };
}

/** Wire the build into world load. Called from knave.js. */
export function registerPackBuild()
{
  // The data packs' fingerprints (Compendium Sync on Data Change): hidden, world-wide.
  Hooks.once("init", () => game.settings.register("vaarn", FINGERPRINT_SETTING,
    { scope: "world", config: false, type: Object, default: {} }));

  Hooks.once("ready", async () =>
  {
    // The macro pack first and on its own: it runs on every load, and a
    // failure in it must not stop the empty-pack build below, or the reverse.
    try
    {
      const m = await syncMacroPack();
      if(m && (m.created || m.updated || m.deleted))
      {
        const parts = [];
        if(m.created) parts.push(`added ${m.created}`);
        if(m.updated) parts.push(`updated ${m.updated}`);
        if(m.deleted) parts.push(`removed ${m.deleted}`);
        ui.notifications.info(`Vaarn: Vaarn Macros compendium ${parts.join(", ")} to match the system's macro files.`);
      }
    }
    catch(err)
    {
      console.error("Vaarn | macro pack sync failed:", err);
      ui.notifications.error(`Vaarn: could not update the Vaarn Macros compendium — ${err.message}. See the console.`);
    }

    // Music on its own for the same reason.
    try
    {
      const m = await syncMusicPack();
      if(m) ui.notifications.info(`Vaarn: Vaarn Music compendium ${m.rebuilt ? "updated" : "built"} (${m.tracks} tracks).`);
    }
    catch(err)
    {
      console.error("Vaarn | music pack sync failed:", err);
      ui.notifications.error(`Vaarn: could not update the Vaarn Music compendium — ${err.message}. See the console.`);
    }

    // The data packs (Compendium Sync on Data Change, 2026-10-14).
    let report;
    try { report = await syncDataPacks(); }
    catch(err)
    {
      console.error("Vaarn | pack sync failed:", err);
      return;
    }
    if(!report) return;                            // not the designated GM

    if(report.done.length)
    {
      const list = report.done.map(d => `${d.label} (${d.count})`);
      const verb = report.done.every(d => d.built) ? "built" : "updated";
      // Say when art was skipped. Silence here would look identical to a
      // build that simply had no art to place.
      const artNote = report.done.some(d => d.label === "Bestiary") && !report.art
        ? " Token art is not installed, so creatures use Foundry's default icon."
        : "";
      ui.notifications.info(`Vaarn: ${verb} the ${list.join(", ")} compendium${list.length === 1 ? "" : "s"} to match the system's data.${artNote}`);
    }
    if(report.errors.length)
      // Only what a release install contains (foundry-system-index.csv "Pack
      // Build Error Names Only Shipped Files", RULED 2026-09-27 by Matt): the
      // fallback is the sync itself - a failed pack is tried again on the next load.
      ui.notifications.error(`Vaarn: pack build had errors — ${report.errors.join("; ")}. Reload the world to try again. Details are in the console (F12).`);
  });
}
