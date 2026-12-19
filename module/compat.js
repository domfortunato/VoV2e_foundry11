/**
 * FOUNDRY VERSION DIFFERENCES, v11 to v14, in one place.
 *
 * The system was written for v11 and runs on v11, v12, v13 and v14. Where
 * Foundry changed an API between those versions, the code asks one of these
 * helpers instead of repeating a version branch at every call site. Each
 * helper says what changed and when. Everything else in the system is the
 * same on every version.
 */

/** The running Foundry generation (11, 12, 13, 14 ...). */
export const generation = () => game.release?.generation ?? Number(String(game.version).split(".")[0]);

/**
 * A render hook's html as jQuery. Up to v12 the sidebar, Token HUD, combat
 * tracker, journal and config windows were Application V1 and handed render
 * hooks a jQuery object; from v13 they are ApplicationV2 and hand over a
 * plain HTMLElement. Tested for jQuery rather than for HTMLElement, because
 * v14 can move a window into a popup, whose elements fail `instanceof`
 * against the main window's HTMLElement.
 */
export const asJQuery = html => (html?.jquery ? html : $(html));

/**
 * Roll the dice: resolves to the evaluated Roll. v11 rolls synchronously
 * unless asked for {async: true}; from v12 Roll#evaluate is always async and
 * warns about the option. There is no synchronous random roll from v12 on
 * (Roll#evaluateSync only scores deterministic terms), so a caller awaits this.
 */
export const evaluateRoll = (roll, options = {}) =>
  generation() >= 12 ? roll.evaluate(options) : roll.evaluate({ ...options, async: true });

/**
 * One die face, rolled at once, for code that needs the number in the same
 * tick and posts no roll card of its own. Draws from Foundry's own generator
 * the way a Die term does (Die#mapRandomFace), so it is the same randomness
 * a Roll would have used, on every version.
 */
export const dieFaceNow = faces => Math.ceil((1 - CONFIG.Dice.randomUniform()) * faces);

/** The TextEditor class: a global up to v12, namespaced from v13 (the global is a deprecated alias until v15). */
export const textEditor = () => foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

/**
 * Rich text enriched for display: content links, inline rolls, and secret
 * blocks hidden from anyone who does not own the document. v11 enriches
 * synchronously unless asked for {async: true}; from v12 it is always async.
 * The sheets' {{editor}} gets this as its first argument: the v11 way of
 * handing it the raw text as content= (which enriched it) throws from v12.
 */
export const enrichHTML = (text, options = {}) => generation() >= 12
  ? textEditor().enrichHTML(text ?? "", options)
  : textEditor().enrichHTML(text ?? "", { ...options, async: true });

/**
 * Classes and functions that were globals up to v12 and are namespaced from
 * v13, where the global is a deprecated alias that goes in v15 (FormDataExtended,
 * TokenLayer and MouseInteractionManager) or v16 (the Application V1 sheets).
 * Read when called, except the sheet bases, which a class declaration needs as
 * the module loads; `foundry` is defined by then on every version.
 *
 * THE BARE NAME, NEVER globalThis.X, as the fallback. Up to v12 foundry.js is a
 * classic script, and its top-level `class ActorSheet` is a global lexical
 * binding, not a property of the global object: `globalThis.ActorSheet` is
 * undefined there while `ActorSheet` resolves. The `??` reaches the bare name
 * only where the namespaced one is missing, so v13 and v14 never touch the
 * deprecated aliases. loadTemplates is the exception: a top-level function
 * declaration IS a property of the global object, and here the bare name would
 * be this module's own export, so it is read from globalThis.
 */
export const ActorSheetV1 = foundry.appv1?.sheets?.ActorSheet ?? ActorSheet;
export const ItemSheetV1 = foundry.appv1?.sheets?.ItemSheet ?? ItemSheet;
export const actorsCollection = () => foundry.documents?.collections?.Actors ?? Actors;
export const itemsCollection = () => foundry.documents?.collections?.Items ?? Items;
export const loadTemplates = paths => (foundry.applications?.handlebars?.loadTemplates ?? globalThis.loadTemplates)(paths);
export const formDataExtended = () => foundry.applications?.ux?.FormDataExtended ?? FormDataExtended;
export const tokenLayerClass = () => foundry.canvas?.layers?.TokenLayer ?? TokenLayer;
export const mouseInteractionManager = () => foundry.canvas?.interaction?.MouseInteractionManager ?? MouseInteractionManager;

/**
 * Add a button to the Token controls (the left-hand tool bar).
 * Up to v12 getSceneControlButtons hands over an array of control groups,
 * the token group is "token", its tools are an array and a button calls
 * onClick. From v13 it is an object keyed by name, the group is "tokens",
 * its tools are an object with an `order`, and a button calls onChange.
 */
export function addTokenTool(controls, tool, open)
{
  if(Array.isArray(controls))
  {
    const tokens = controls.find(c => c.name === "token");
    if(tokens) tokens.tools.push({ ...tool, button: true, onClick: open });
    return;
  }
  const tokens = controls.tokens ?? controls.token;
  if(!tokens) return;
  tokens.tools[tool.name] = { ...tool, button: true, order: Object.keys(tokens.tools).length, onChange: () => open() };
}

/**
 * Run `fn(sheet, html)` whenever a journal page is shown to the GM in view
 * mode (not while it is being edited), with html as jQuery.
 * Up to v12 the page sheet is Application V1: the hook is
 * renderJournalPageSheet and view mode is "not editable". From v13 it is
 * ApplicationV2: the hook is renderJournalEntryPageSheet, isEditable only
 * says the GM may edit, and view mode is sheet.isView.
 */
export function onJournalPageView(fn)
{
  const handler = (sheet, html) =>
  {
    const viewing = ("isView" in sheet) ? sheet.isView : !sheet.isEditable;
    if(!game.user.isGM || !viewing) return;
    fn(sheet, asJQuery(html));
  };
  Hooks.on("renderJournalPageSheet", handler);
  Hooks.on("renderJournalEntryPageSheet", handler);
}

/**
 * Run `fn(message, html)` on every chat message render, html as jQuery.
 * v13 renamed the hook renderChatMessageHTML (handing over an HTMLElement)
 * and kept renderChatMessage as a deprecated alias until v15.
 *
 * Most callers register while the system's modules are first loaded, before
 * Foundry has made the Game, so the version is not known yet. The new hook
 * is registered at once (v11 and v12 never call it), and the old one only
 * once init says the version is below v13.
 */
export function onRenderChatMessage(fn)
{
  Hooks.on("renderChatMessageHTML", (message, html, ...rest) => fn(message, $(html), ...rest));
  const legacy = () => { if(generation() < 13) Hooks.on("renderChatMessage", fn); };
  if(game.release) legacy();
  else Hooks.once("init", legacy);
}

/**
 * Scene creation data for a map picture, its surround colour and how the
 * scene is lit. v11 kept these at the top of the Scene: background.src,
 * backgroundColor, globalLight, darkness and fogExploration. v12 moved the
 * lighting into environment and fog. v14 moved the picture and colour onto
 * the Scene's levels and drops the old keys without a word, so a scene
 * created the v11 way comes out blank and grey.
 * @param {object} o
 * @param {string} [o.src]        the map picture
 * @param {string} [o.color]      the colour around and behind the picture
 * @param {boolean} [o.globalLight]
 * @param {number} [o.darkness]   0 to 1
 * @param {boolean} [o.fog]       fog exploration on or off
 */
export function sceneLook({ src, color, globalLight, darkness, fog } = {})
{
  const gen = generation();
  const data = {};
  if(gen >= 14)
  {
    // One level, with the id and name core gives a new Scene's default level.
    const id = CONFIG.Scene.documentClass.metadata.defaultLevelId;
    const name = game.i18n.localize("DOCUMENT.Level");
    data.levels = [{ _id: id, name, background: { src: src ?? null, ...(color ? { color } : {}) } }];
    data.initialLevel = id;
  }
  else
  {
    if(src !== undefined) data.background = { src };
    if(color) data.backgroundColor = color;
  }
  if(gen < 12)
  {
    if(globalLight !== undefined) data.globalLight = globalLight;
    if(darkness !== undefined) data.darkness = darkness;
    if(fog !== undefined) data.fogExploration = fog;
  }
  else
  {
    data.environment = {};
    if(globalLight !== undefined) data.environment.globalLight = { enabled: globalLight };
    if(darkness !== undefined) data.environment.darknessLevel = darkness;
    if(fog !== undefined)
      data.fog = gen >= 14
        ? { mode: fog ? CONST.FOG_EXPLORATION_MODES.INDIVIDUAL : CONST.FOG_EXPLORATION_MODES.DISABLED }
        : { exploration: fog };
  }
  return data;
}

/** The FilePicker class: a global up to v12, namespaced from v13 (the global is a deprecated alias until v15). */
export const filePicker = () => foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;

/**
 * A table result's text, as plain text: `text` up to v12. From v13 a text
 * result keeps it in `description` and a document result shows its document's
 * `name`, which is what the deprecated `text` alias (until v15) returns.
 * `description` is an HTML field there, and Foundry's result editor saves it as
 * <p>...</p>, so it is read as the text it shows: every caller treats a result
 * as plain text, and the region pages would otherwise print the tags. A parsed
 * document, not an element's innerHTML: it runs nothing and loads nothing.
 */
const plainText = html => new DOMParser().parseFromString(String(html ?? ""), "text/html").body.textContent.trim();
export const resultText = result => (generation() >= 13
  ? (result.type === CONST.TABLE_RESULT_TYPES.TEXT ? plainText(result.description) : result.name)
  : result.text) ?? "";

/**
 * A table result as chat text, a document result as a content link.
 * TableResult#getChatText is deprecated from v13 (until v15) and warns on
 * every call; this builds the same text there.
 */
export const resultChatText = result => (generation() >= 13
  ? (result.type === CONST.TABLE_RESULT_TYPES.TEXT ? (result.description ?? "") : `@UUID[${result.documentUuid}]{${result.name}}`)
  : result.getChatText());

/**
 * A table result's text as creation or update data, for the other keys to be
 * spread around: `text` up to v12, `description` from v13 (v13 and v14 still
 * migrate a written `text` to `description`, but `text` is deprecated until v15).
 */
export const resultTextData = text => (generation() >= 13 ? { description: text } : { text });

/**
 * Where a token made beside another should go: on its level and at its
 * elevation. From v14 a Scene has levels, and a token made from an Actor
 * without one lands on the Scene's initial level at elevation 0.
 * @param {TokenDocument} token   the token it is made beside
 */
export const tokenPlaceAt = token => (generation() >= 14 && token?.level
  ? { level: token.level, elevation: token.elevation ?? 0 }
  : {});

/**
 * Who sees a roll card: the Referee only, or everyone. Up to v13 a roll mode
 * (CONST.DICE_ROLL_MODES: gmroll, publicroll); from v14 a message mode ("gm",
 * "public"), where the roll modes, and reading CONST.DICE_ROLL_MODES, are
 * deprecated until v16. Spread into Roll#toMessage's options, a RollTable's
 * messageOptions, or rollCardSave's options.
 */
export const rollVisibility = gmOnly => (generation() >= 14
  ? { messageMode: gmOnly ? "gm" : "public" }
  : { rollMode: gmOnly ? CONST.DICE_ROLL_MODES.PRIVATE : CONST.DICE_ROLL_MODES.PUBLIC });
