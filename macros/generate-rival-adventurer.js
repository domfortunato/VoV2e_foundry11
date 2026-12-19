/**
 * Vaarn: Generate Rival Adventurer
 *
 * GM-only tool: rolls a full "mini-PC" rival — ancestry and Party Role
 * (Warrior/Explorer/Mystic, each its own roll - RULED 2026-10-12, Matt), that ancestry's own
 * appearance/name/manner traits, Transport, Work For and Activity (each its own roll), and the
 * matching Equipment Package — and creates a real npc Actor for it.
 * Ported from npc-generator.html's renderRivalAdventurerContent. Built
 * last within work-queue.txt item 1 Phase 3, per the plan: it combines
 * Phase 3's Actor pattern (ancestry traits, same as macros/
 * generate-npc.js's approach) with Phase 1's "reuse an existing pattern"
 * philosophy for the one clean, unambiguous piece of its equipment text —
 * everything else stays flavor text.
 *
 * Two deliberate scope decisions, not oversights:
 *   - The book ties Rival Adventurer Level to "the same Level as the PCs"
 *     (Miscellany/Rival Adventurers.md) — there's no table roll for it at
 *     all, so this macro ASKS for it (a Level field, defaulting to 1 with
 *     an explicit note if left blank) rather than inventing a number.
 *     HP is derived from that Level using the game's general Level->HP
 *     rule (module/actor/hp-by-level.js — Bestiary.md's Stat Block
 *     Reference: "multiply the Level by 4 [average], or 5 if you're
 *     feeling mean... or roll xd8"), with the method chosen by the GM.
 *   - Equipment Package text (e.g. "Sword (d8), Shield (+1 AV), Leather
 *     Armour (AV 13)") mixes weapons/armor/gifts/misc gear in one
 *     comma-separated string with real melee-vs-ranged ambiguity (a
 *     "Pistol (d6)" and a "Dagger (d6)" look identical to a parser). The
 *     armor's own "(AV N)" is extracted and set as the Actor's real AV.
 *     SUPERSEDED 2026-10-04 (Matt, Generated Gear and Attacks as Items):
 *     the package is no longer flavor text only - module/actor/
 *     generated-gear.js makes each piece an Item, by name from the
 *     system's weapon, armour and gear lists where it can (the Pistol is
 *     the ranged base, the Dagger the melee one), as plain Items
 *     otherwise. Its armour is carried, unequipped, and the AV stays as
 *     extracted, so nothing counts twice.
 *
 * Creates the Actor in its own "Rival Adventurers" folder (distinct from
 * generate-companion.js/generate-monster.js's "Generated Creatures" and
 * generate-npc.js's "Generated NPCs" — a fully-statted mini-PC opponent is
 * a different enough concept from either to deserve its own folder).
 *
 * Ships in the Vaarn Macros compendium: import it (Import Entry) or drag it
 * to the hotbar. Run it to open a picker: choose Ancestry (or Random) and a
 * Level, then Create.
 *
 * The build itself is module/actor/rival-adventurer.js (moved there
 * 2026-10-12, so a drawn "Rival Adventurers" encounter result's button runs
 * the same code - foundry-system-index.csv "Encounter Result Generator
 * Button"). This macro is the dialog.
 */

async function generateRivalAdventurer(ancestryFull, level, hpMethod)
{
  const { createRivalAdventurer } = await import(foundry.utils.getRoute("systems/vaarn/module/actor/rival-adventurer.js"));
  const { actor, role } = await createRivalAdventurer(ancestryFull, level, hpMethod);
  ui.notifications.info(`Created "${actor.name}" (${role}) in the "Rival Adventurers" folder.`);
}

function openDialog()
{
  const ancestries = ["Cacklemaw Exile", "Cacogen", "Faa Nomad", "Lithling", "Mycomorph", "Neobloom", "Newbeast", "Planeyfolk", "Synth", "True-kin"];
  const ancestryOptions = ["<option value=\"\">Random</option>", ...ancestries.map(a => `<option value="${a}">${a}</option>`)].join("");
  const content = `
    <div class="form-group">
      <label>Ancestry</label>
      <select id="vaarn-ra-ancestry">${ancestryOptions}</select>
    </div>
    <div class="form-group">
      <label>Level (blank = 1)</label>
      <input type="number" id="vaarn-ra-level" min="1" placeholder="match your PCs">
    </div>
    <div class="form-group">
      <label>HP method</label>
      <select id="vaarn-ra-hp-method">
        <option value="average">Average (Level × 4)</option>
        <option value="mean">Mean (Level × 5)</option>
        <option value="random">Random (roll Level d8s)</option>
      </select>
    </div>`;

  new Dialog(
  {
    title: "Generate Rival Adventurer",
    content,
    buttons:
    {
      create:
      {
        label: "Create",
        callback: (html) =>
        {
          const ancestry = html.find("#vaarn-ra-ancestry").val() || null;
          const levelStr = html.find("#vaarn-ra-level").val();
          const level = levelStr === "" ? null : Number(levelStr);
          const hpMethod = html.find("#vaarn-ra-hp-method").val();
          generateRivalAdventurer(ancestry, level, hpMethod);
        }
      }
    },
    default: "create"
  },
  { width: 340 }).render(true);
}

openDialog();
