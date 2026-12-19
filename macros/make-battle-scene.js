/**
 * Vaarn: Make Battle Scene
 *
 * GM-only tool: makes a battle map Scene for a fight in the desert - procedurally generated terrain in the region
 * map's look, on a hex grid, with walls where cliffs, buildings and large features stop movement or sight.
 * Battle Scenes from Section, foundry-system-index.csv; the window is module/battle/battle-window.js.
 *
 * Opens a preview on the party's recorded section's Landscape ("The party is in this section" on a region page),
 * or on Random when none is recorded. Pick a Landscape, Re-roll until the map suits, then Make Scene: it is built in
 * the Battle Scenes folder and opened for you, not activated.
 *
 * Ships in the Vaarn Macros compendium: import it (Import Entry) or drag it to the hotbar.
 */

async function makeBattleScene()
{
  const { openBattleSceneForParty } = await import(foundry.utils.getRoute("systems/vaarn/module/battle/battle-window.js"));
  return openBattleSceneForParty();
}

makeBattleScene();
