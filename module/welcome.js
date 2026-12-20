/**
 * The welcome window, and the Vaults of Vaarn section of the Settings sidebar
 * (user ask 2026-12-19: "a welcome screen that links to the guides", with "an
 * entry in the settings side bar").
 *
 * The guides were already there: four journal compendiums that guide-pack.js
 * writes from guide/ on every Referee load. Nothing in the world pointed at
 * them, so a new table found them only by opening the Compendium tab. This is
 * the pointer.
 *
 * WHO SEES IT, AND WHEN. It opens by itself each time a Game Master loads the
 * world, while the box in its footer ("welcomeOnStart", on by default) stays
 * ticked. Players are never shown it unasked. Anyone, players included, opens
 * it from the Settings sidebar, which also has a button for each guide that
 * user can read, or with game.knave.openWelcome().
 *
 * A guide gets a button only for a user who can open its compendium
 * (pack.visible). The Referee's Guide is PLAYER NONE in system.json, so a
 * player is never offered a button that opens nothing.
 *
 * AppV1 (Application), like every window in this system: v11 has no
 * ApplicationV2.
 */

const SCOPE = "vaarn";
const SETTING = "welcomeOnStart";

/** The guides, in the window's order. The packs and their journals are guide-pack.js's. */
const GUIDES = [
  { key: "players", pack: "vaarn.guide-players", name: "Player's Guide", icon: "fas fa-book-open", sidebar: true,
    blurb: "Making a character, the sheet, attacking, saves, special items, getting hurt and recovering, experience." },
  { key: "referee", pack: "vaarn.guide-referee", name: "Referee's Guide", icon: "fas fa-scroll", sidebar: true,
    blurb: "Setting up a game, combat, the Exploration Clock, travel and weather, factions, the generators, regions, vaults, trade and more." },
  { key: "ancestries", pack: "vaarn.ancestries", name: "Ancestries", icon: "fas fa-dna",
    blurb: "One page for each of the ten ancestries." },
  { key: "region-legend", pack: "vaarn.region-legend", name: "Region Map Legend", icon: "fas fa-map",
    blurb: "A key to the region maps: landscapes, locations, landmarks, vaults, routes and relief." }
];

/** The guides this user can open. */
const visibleGuides = () => GUIDES.filter(g => game.packs.get(g.pack)?.visible);

/**
 * Open one guide's journal. Each guide compendium holds one JournalEntry,
 * which guide-pack.js finds by its sourceDir flag; that is looked for first.
 */
export async function openGuide(key)
{
  const guide = GUIDES.find(g => g.key === key);
  const pack = guide && game.packs.get(guide.pack);
  if (!pack?.visible) return;
  const entries = await pack.getDocuments();
  const entry = entries.find(e => e.getFlag(SCOPE, "sourceDir")) ?? entries[0];
  if (!entry)
  {
    // Empty until a Game Master's client has written it: the first load of a
    // new install, or this very load, while the sync is still running.
    ui.notifications.warn(game.user.isGM
      ? `Vaarn: the ${guide.name} is still being written into its compendium. Try again in a moment.`
      : `Vaarn: the ${guide.name} is written into its compendium when a Game Master loads the world. Try again once your Referee has.`);
    return;
  }
  return entry.sheet.render(true);
}

export class VaarnWelcomeApp extends Application
{
  /** @override */
  static get defaultOptions()
  {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "vaarn-welcome",
      classes: ["knave", "vaarn-welcome"],
      template: "systems/vaarn/templates/apps/welcome.html",
      title: "Welcome to Vaults of Vaarn",
      width: 520,
      height: "auto",
      resizable: false
    });
  }

  /** @override */
  getData()
  {
    return {
      version: game.system.version,
      authors: [...(game.system.authors ?? [])].map(a => a.name).filter(Boolean).join(", "),
      guides: visibleGuides(),
      isGM: game.user.isGM,
      // Core's own name for its settings button, which changed: "Configure Settings" to v13,
      // "Game Settings" on v14, and translated where the client is.
      settingsButton: game.i18n.localize(game.i18n.has("SIDEBAR.SETTINGS.ACTIONS.Configure")
        ? "SIDEBAR.SETTINGS.ACTIONS.Configure" : "SETTINGS.Configure"),
      // The box writes a world setting, so only a GM who may write one sees it.
      canToggle: game.user.isGM && game.user.can("SETTINGS_MODIFY"),
      showOnStart: game.settings.get(SCOPE, SETTING)
    };
  }

  /** @override */
  activateListeners(html)
  {
    super.activateListeners(html);
    html.find("[data-guide]").click(ev => openGuide(ev.currentTarget.dataset.guide));
    html.find(`input[name="${SETTING}"]`).change(ev => game.settings.set(SCOPE, SETTING, ev.currentTarget.checked));
  }
}

/** Open the welcome window, or bring the open one forward. */
export function openWelcome()
{
  const open = Object.values(ui.windows).find(w => w instanceof VaarnWelcomeApp);
  if (open)
  {
    open.bringToTop?.();
    return open.render(true);
  }
  return new VaarnWelcomeApp().render(true);
}

/**
 * Whether this load opens the window by itself. Only for a GM who may write
 * world settings: an Assistant GM without "Modify Configuration Settings"
 * could not untick the box. The probes ask this too.
 */
export function welcomeDue()
{
  if (!game.user.isGM || !game.user.can("SETTINGS_MODIFY")) return false;
  return game.settings.get(SCOPE, SETTING) === true;
}

/** A Settings sidebar button. No data-action, so core's own button handlers leave it alone. */
function sidebarButton(label, icon, onClick)
{
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `<i class="${icon}" inert></i> ${label}`;
  button.addEventListener("click", onClick);
  return button;
}

/**
 * The Vaults of Vaarn section of the Settings sidebar, directly under
 * Foundry's game details. The sidebar is laid out differently before and
 * after v13, so it is built to match each:
 *
 *   v11, v12: <h2> headings over <div>s of buttons, the details in ul#game-details
 *   v13, v14: <section>s with an <h4 class="divider">, the details in section.info
 *
 * The hook gives a jQuery object before v13 and an HTMLElement from v13.
 */
function addSidebarSection(html)
{
  const root = html?.jquery ? html[0] : html;
  if (!root?.querySelector) return;
  root.querySelectorAll(".vaarn-sidebar-tools").forEach(e => e.remove());

  const buttons = [sidebarButton("Welcome and Guides", "fas fa-sun", () => openWelcome())];
  for (const g of visibleGuides().filter(g => g.sidebar))
    buttons.push(sidebarButton(g.name, g.icon, () => openGuide(g.key)));

  const info = root.querySelector("section.info");
  if (info)
  {
    const section = document.createElement("section");
    section.className = "vaarn-sidebar-tools flexcol";
    const heading = document.createElement("h4");
    heading.className = "divider";
    heading.textContent = game.system.title;
    section.append(heading, ...buttons);
    info.after(section);
    return;
  }

  const details = root.querySelector("#game-details");
  if (!details) return;
  const heading = document.createElement("h2");
  heading.className = "vaarn-sidebar-tools";
  heading.textContent = game.system.title;
  const group = document.createElement("div");
  group.className = "vaarn-sidebar-tools";
  group.append(...buttons);
  details.after(heading, group);
}

export function registerWelcome()
{
  Hooks.once("init", () => game.settings.register(SCOPE, SETTING, {
    // Its one switch is the box in the window's footer, so it is not listed
    // under Configure Settings.
    scope: "world", config: false, type: Boolean, default: true
  }));

  Hooks.once("ready", () =>
  {
    if (welcomeDue()) openWelcome();
  });

  Hooks.on("renderSettings", (_app, html) => addSidebarSection(html));
}
