/**
 * Vault Actor Folders (Matt, 2026-10-11, from a playtest). Every Actor a vault
 * makes - a room's lair creatures, its treasure container, a special room's
 * container or daemon, a creature spawned from the journal's encounter table or
 * an encounter card - is filed under Vaults / <vault name> / Level <n>, so a
 * vault collapses to one entry in the Actors sidebar between delves. Six
 * "Treasure Room (Depth 1)" in "Generated Creatures" was the report.
 *
 * Actors only: a special room's Item goes inside its container, never the Items
 * sidebar. Three deep, inside Foundry 11's FOLDER_MAX_DEPTH of 4. Found by name
 * under its parent, so two journals sharing a name share a folder.
 */

export const VAULTS_FOLDER = "Vaults";

/** The Actor folder `name` under `parent` (null for the top), made if missing. */
async function folderUnder(name, parent)
{
  const parentId = parent?.id ?? null;
  const found = game.folders.find(f => f.type === "Actor" && f.name === name && (f.folder?.id ?? null) === parentId);
  return found ?? Folder.create({ name, type: "Actor", folder: parentId });
}

/** The id of Vaults / <vaultName> / Level <level>, made as needed. */
export async function vaultLevelFolderId(vaultName, level)
{
  const top = await folderUnder(VAULTS_FOLDER, null);
  const vault = await folderUnder(vaultName, top);
  return (await folderUnder(`Level ${level}`, vault)).id;
}

/** The id of the shared "Generated Creatures" Actor folder, made if missing. */
export async function generatedCreaturesFolderId()
{
  let folder = game.folders.find(f => f.name === "Generated Creatures" && f.type === "Actor");
  if(!folder) folder = await Folder.create({ name: "Generated Creatures", type: "Actor" });
  return folder.id;
}

/** An Actor's folder as a path, "Vaults / Kel's Vault / Level 1". Pure but for `folder`. */
export function folderPathOf(actor)
{
  const names = [];
  for(let f = actor?.folder; f; f = f.folder) names.unshift(f.name);
  return names.join(" / ") || "Actors";
}
