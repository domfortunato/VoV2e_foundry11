/**
 * One Rival Adventurer as a real npc Actor - the build macros/generate-rival-adventurer.js has always done, moved here
 * 2026-10-12 so a drawn book encounter table's "Rival Adventurers" result can run it too (foundry-system-index.csv
 * "Encounter Result Generator Button"). The macro's header says what is rolled and why the armour is carried, not worn.
 */

// The book's own table writes Cacklemaw Exile as the short alias
// "Cacklemaw" (matching its "[[Cacklemaw Exile|Cacklemaw]]" pipe link) —
// needed to resolve ANCESTRY_ROLE's row back to the full ancestry name
// chargen-data.js's SPARK_TABLES/ANCESTRY_CREATURE_TYPES key on.
const ANCESTRY_ALIAS = { "Cacklemaw Exile": "Cacklemaw" };

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/**
 * RULED 2026-10-12 (Matt): every column of the book's tables is rolled separately - the 2d10 is one d10 for Ancestry
 * and one for Party Role, and Transport, Work For and Current Activity are a d20 each. The data repeats a value on
 * every row it spans, so a row picked per column gives the book's odds.
 */

/** A rival group's Transport, Work For and Current Activity, each its own roll. */
export async function rollRivalGroup()
{
  const { TRANSPORT_ALLEGIANCE_ACTIVITY: T } = await import("./rival-adventurer-data.js");
  return { transport: pick(T).transport, workFor: pick(T).workFor, activity: pick(T).activity };
}

/** A rival's ancestry (its full name; ancestryFull when given) and party role, each its own roll. */
export async function rollRivalMember(ancestryFull = null)
{
  const { ANCESTRY_ROLE } = await import("./rival-adventurer-data.js");
  const short = ancestryFull ? (ANCESTRY_ALIAS[ancestryFull] || ancestryFull) : pick(ANCESTRY_ROLE).ancestry;
  const ancestry = ancestryFull || Object.entries(ANCESTRY_ALIAS).find(([, s]) => s === short)?.[0] || short;
  return { ancestry, role: pick(ANCESTRY_ROLE).role };
}

/**
 * ancestryFull null = random; level null = 1; group = a rollRivalGroup() the whole party shares, or null to roll
 * this rival's own. Returns { actor, role, ancestry, equipment }. Foundry only.
 */
export async function createRivalAdventurer(ancestryFull, level, hpMethod, { group = null } = {})
{
  const { EQUIPMENT_PACKAGES } = await import("./rival-adventurer-data.js");
  const { SPARK_TABLES, ANCESTRY_CREATURE_TYPES } = await import("./chargen-data.js");
  const { pickRowData } = await import("./npc-builder.js");
  const { computeHP } = await import("./hp-by-level.js");
  const { gearItems } = await import("./generated-gear.js");

  const { ancestry: resolvedAncestryFull, role } = await rollRivalMember(ancestryFull);

  const travel = group ?? await rollRivalGroup();
  const eqRow = pick(EQUIPMENT_PACKAGES);
  const equipmentText = eqRow[role.toLowerCase()];

  const spark = SPARK_TABLES[resolvedAncestryFull];
  const personalityRow = pickRowData(spark.personality);
  const appearanceRow = pickRowData(spark.appearance);
  const name = personalityRow?.Name || appearanceRow?.Name || `Rival ${role}`;

  const resolvedLevel = level || 1;
  const hp = computeHP(resolvedLevel, hpMethod);

  const avMatch = equipmentText.match(/\(AV (\d+)\)/);
  const avValue = avMatch ? parseInt(avMatch[1]) : 10;

  const abilityValue = Math.min(resolvedLevel, 10);
  const abilities = {};
  for(const k of ["str", "dex", "con", "int", "psy", "ego"]) abilities[k] = { value: abilityValue, max: 10, woundDamage: 0 };

  const creatureFlags = ANCESTRY_CREATURE_TYPES[resolvedAncestryFull] || [];
  const creatureTypes = { biological: false, synthetic: false, psychic: false, fungal: false, mineral: false, hypergeometric: false, outsider: false };
  for(const flag of creatureFlags) creatureTypes[flag] = true;

  const bioLines =
  [
    `<p><b>Ancestry:</b> ${resolvedAncestryFull}</p>`,
    `<p><b>Party Role:</b> ${role}</p>`,
    `<p><b>Transport:</b> ${travel.transport}</p>`,
    `<p><b>Works For:</b> ${travel.workFor}</p>`,
    `<p><b>Currently:</b> ${travel.activity}</p>`,
    `<p><b>Equipment:</b> ${equipmentText}</p>`,
    `<p><i>The equipment is on the sheet as Items. Its armour is carried, not worn: this Actor's AV was set from the armour's "(AV N)", so equipping it too would count it twice.</i></p>`
  ];
  if(personalityRow) for(const [k, v] of Object.entries(personalityRow)) if(k !== "Name" && k !== "Manner" && v) bioLines.push(`<p><b>${k}:</b> ${v}</p>`);
  if(appearanceRow) for(const [k, v] of Object.entries(appearanceRow)) if(k !== "Attire" && v) bioLines.push(`<p><b>${k}:</b> ${v}</p>`);
  bioLines.push(`<p><i>Level set to ${resolvedLevel}${level ? "" : " (default — the book says a rival group \"should be the same Level as the PCs\"; re-roll HP/abilities by hand if you change it)"}.</i></p>`);

  let folder = game.folders.find(f => f.name === "Rival Adventurers" && f.type === "Actor");
  if(!folder) folder = await Folder.create({ name: "Rival Adventurers", type: "Actor" });

  const actorCls = getDocumentClass("Actor");
  const actor = await actorCls.create(
  {
    name,
    type: "npc",
    folder: folder.id,
    system:
    {
      level: { value: resolvedLevel, min: 1 },
      health: { value: hp, min: 0, max: hp },
      armor: { value: avValue, bonus: 0 },
      morale: { value: 0, max: 20, min: 0, mode: "", note: "" },
      enc: "1",
      abilities,
      creatureTypes,
      biography: bioLines.join("")
    },
    items: await gearItems(equipmentText)
  });

  return { actor, role, ancestry: resolvedAncestryFull, equipment: equipmentText };
}
