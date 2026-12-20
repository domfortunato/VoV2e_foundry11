/**
 * Detach Window for the actor sheets, on Foundry v14 (user ask 2026-12-20: "allow
 * character sheets to popout on servers running v14 while still maintaining backward
 * compatibility with the 11, 12, and 13 server versions").
 *
 * v14 can open a window in its own browser window: core's DetachedWindowManager,
 * foundry.applications.detached, since 14.365. Core offers it only to ApplicationV2
 * windows, and every sheet here is AppV1, because v11 has no ApplicationV2. So this is
 * a bridge: it opens core's detached window through core's API and moves the existing
 * sheet into it.
 *
 * Core's harness copies the stylesheets, the body classes (so the sheet theme) and the
 * game and keyboard listeners into the new window. An AppV1 re-render replaces the
 * window's content in place, so the sheet stays in the new window through updates.
 *
 * ON v11 TO v13 NOTHING HAPPENS: registerDetach() adds no hook where
 * foundry.applications.detached does not exist, so no button appears.
 *
 * The user's choices (2026-12-20): every actor sheet (character, NPC, container,
 * vehicle) but not item sheets; and a dialog opened from a detached sheet moves into
 * its window, so nobody has to switch windows to answer it.
 *
 * Escape leaves a detached sheet, and a dialog that followed it, open. Core does the same
 * for its own detached windows from 14.370 (ClientKeybindings, closing the open
 * applications: none hosted in another window); for AppV1 windows it would close them all.
 *
 * Known limits:
 *  - An AppV1 dialog listens for Enter and Escape on the main document, so in a
 *    detached window its buttons work by click only.
 *  - Other windows a sheet opens (item sheets, image pop-outs) open in the main window,
 *    as notifications and chat cards do. Core's own detach behaves the same.
 */

/** Marks a sheet that is in a detached window (css/knave.css). */
const DETACHED = "vaarn-detached";

/** Each detached sheet and its window: app -> { win, dialogs }. */
const detachedSheets = new Map();

/** Sheets whose window is still loading: a second click must not open it again. */
const opening = new WeakSet();

/** Dialogs already seen, so only a dialog's first render can move it. */
const seenDialogs = new WeakSet();

/** The window the user last pressed in: a detached sheet's window, or null for the main one. */
let lastInput = null;

/** The inputs that say which window the user is working in (a drop can open a dialog). */
const INPUT = ["pointerdown", "keydown", "drop"];

const manager = () => foundry.applications?.detached;

const entryFor = win => (win ? [...detachedSheets.values()].find(e => e.win === win) : undefined);

/** Forget a detached sheet: ours, and core's record of it as its window's application. */
function release(app, entry)
{
  detachedSheets.delete(app);
  manager()?.windows.get(entry.win.id)?.applications.delete(entry.win.id);
  if (lastInput === entry.win) lastInput = null;
}

/** Move any dialog still open in a detached window back to the main one, centred. */
function bringDialogsHome(entry)
{
  for (const dialog of entry.dialogs)
  {
    const el = dialog.element?.[0];
    if (!dialog.rendered || !el || el.ownerDocument === document) continue;
    document.adoptNode(el);
    document.body.append(el);
    dialog.setPosition({ left: (window.innerWidth - el.offsetWidth) / 2, top: (window.innerHeight - el.offsetHeight) / 3 });
  }
  entry.dialogs.clear();
}

/** Whether a window's element is in another browser window than the main one. */
const away = el => !!el && el.ownerDocument !== document;

/**
 * In a detached window, a press on the header must neither start a drag nor minimise the
 * window with a double-click. AppV1 starts a drag on any press in the header, its buttons
 * included, and then listens for the move and the release on the MAIN window. A release
 * in the detached window never reaches it, so the main window would go on dragging the
 * sheet or dialog with the next mouse move there (or throw, once it had closed). The
 * header buttons still work: they answer the click, which this leaves alone.
 */
function guardHeader(el)
{
  if (el.dataset.vaarnDetachGuard) return;
  el.dataset.vaarnDetachGuard = "1";
  const stop = ev =>
  {
    if (away(el) && ev.target.closest?.(".window-header")) ev.stopPropagation();
  };
  el.addEventListener("pointerdown", stop, true);
  el.addEventListener("dblclick", stop, true);
}

/**
 * Fit a sheet or dialog for life in another window, once. Escape (core's close with
 * closeKey) leaves it alone while it is there. Bringing it to the top also brings its
 * window forward, as core's own detached windows do, so opening a sheet that is already
 * open in a window shows that window.
 */
function fitForAway(app)
{
  if (Object.hasOwn(app, "close")) return;
  const { close, bringToTop } = app;
  app.close = function(options = {})
  {
    if (options.closeKey && away(this.element?.[0])) return Promise.resolve();
    return close.call(this, options);
  };
  app.bringToTop = function(...args)
  {
    const result = bringToTop.apply(this, args);
    const el = this.element?.[0];
    if (away(el)) el.ownerDocument.defaultView?.focus();
    return result;
  };
}

/** The "Re-attach Window" button, core's words, in the detached sheet's header. */
function addReattachButton(app, el)
{
  const header = el.querySelector(".window-header");
  if (!header || header.querySelector(".vaarn-reattach")) return;
  const button = document.createElement("a");
  button.className = "header-button control vaarn-reattach";
  button.innerHTML = `<i class="fa-solid fa-arrow-down-to-square"></i>${game.i18n.localize("APPLICATION.ACTIONS.Attach")}`;
  button.addEventListener("click", ev =>
  {
    ev.preventDefault();
    reattach(app);
  });
  header.insertBefore(button, header.querySelector(".header-button.close"));
}

/** Move a rendered sheet into its newly opened window. */
function moveIn(app, win)
{
  // The sheet may have closed while the window loaded: then the window is empty and closes.
  if (!app.rendered) return manager().checkEmpty(win);
  const el = app.element[0];
  win.document.title = app.title;
  win.document.adoptNode(el);
  win.document.body.append(el);
  el.classList.add(DETACHED);
  guardHeader(el);
  fitForAway(app);
  addReattachButton(app, el);
  const entry = { win, dialogs: new Set() };
  detachedSheets.set(app, entry);
  // Core's record of the window's application: closing the window closes the sheet.
  manager().windows.get(win.id)?.applications.set(win.id, app);
  win.addEventListener("pagehide", () => onWindowGone(app, win));
  for (const type of INPUT) win.document.addEventListener(type, () => { lastInput = win; }, true);
}

/** Open a sheet in its own browser window. Must run inside the click that asks for it. */
export function detach(app)
{
  if (detachedSheets.has(app) || opening.has(app) || !app.rendered || !manager()) return;
  const r = app.element[0].getBoundingClientRect();
  // Where the sheet is now, on the screen, as core places an ApplicationV2 it detaches.
  const position = {
    left: Math.max(0, Math.round(r.left + window.screenX + window.outerWidth - window.innerWidth)),
    top: Math.max(0, Math.round(r.top + window.screenY + window.outerHeight - window.innerHeight - 62)),
    width: Math.round(r.width),
    height: Math.round(r.height)
  };
  // Nothing is awaited before this: a browser opens a window only while the page is
  // handling the user's click. A blocked pop-up is reported by core.
  opening.add(app);
  return manager().openWindow({ id: app.id, position })
    .then(win => moveIn(app, win))
    .catch(err => console.warn("Vaarn | the sheet could not be detached:", err))
    .finally(() => opening.delete(app));
}

/** Bring a detached sheet back into the main window, and close its window. */
export function reattach(app)
{
  const entry = detachedSheets.get(app);
  if (!entry) return;
  release(app, entry);
  const el = app.element[0];
  el.classList.remove(DETACHED);
  el.querySelector(".vaarn-reattach")?.remove();
  document.adoptNode(el);
  document.body.append(el);
  bringDialogsHome(entry);
  manager().checkEmpty(entry.win);
  app.setPosition({ left: app.position.left, top: app.position.top });
  app.bringToTop();
}

/**
 * The detached window went from under the sheet (its own close box, or a reload): close
 * the sheet, and the window if it is still there.
 */
function onWindowGone(app, win)
{
  const entry = detachedSheets.get(app);
  if (!entry || entry.win !== win) return;
  release(app, entry);
  bringDialogsHome(entry);
  closeGone(app, app.element?.[0]).finally(() => manager().checkEmpty(win));
}

/**
 * Close a sheet whose window has gone. Not animated, as the window is going, and AppV1
 * leaves a non-animated element in place, so it is removed here. AppV1 ignores close()
 * while a sheet is still rendering, which would leave it open with nowhere to show, so
 * this tries again until the close takes. A form that cannot be saved closes unsaved.
 */
async function closeGone(app, el)
{
  const { CLOSING, CLOSED } = app.constructor.RENDER_STATES;
  const closed = () => [CLOSING, CLOSED].includes(app._state);
  for (let i = 0; i < 30 && !closed(); i++)
  {
    await app.close({ animate: false }).catch(() => app.close({ animate: false, submit: false }));
    if (!closed()) await new Promise(r => setTimeout(r, 100));
  }
  el?.remove();
}

/** Whether this sheet is in a detached window. */
export const isDetached = app => detachedSheets.has(app);

export function registerDetach()
{
  Hooks.once("init", () =>
  {
    if (!manager()?.openWindow) return; // Foundry v11 to v13

    // Core's own button, words and icon, before Close.
    Hooks.on("getActorSheetHeaderButtons", (app, buttons) =>
    {
      if (!app.popOut || buttons.some(b => b.class === "vaarn-detach")) return;
      const close = buttons.findIndex(b => b.class === "close");
      buttons.splice(close < 0 ? buttons.length : close, 0, {
        label: "APPLICATION.ACTIONS.Detach",
        class: "vaarn-detach",
        icon: "fa-solid fa-arrow-up-right-from-square",
        onclick: () => detach(app)
      });
    });

    // A re-render keeps the sheet where it is; the window's title follows the sheet's.
    Hooks.on("renderActorSheet", app =>
    {
      const entry = detachedSheets.get(app);
      if (entry && !entry.win.closed) entry.win.document.title = app.title;
    });

    // The sheet closed (its Close, or code such as deleting its actor): let its slide-up
    // finish, then close its window.
    Hooks.on("closeActorSheet", app =>
    {
      const entry = detachedSheets.get(app);
      if (!entry) return;
      release(app, entry);
      bringDialogsHome(entry);
      setTimeout(() => manager().checkEmpty(entry.win), 250);
    });

    // A press in the main window: dialogs open there again.
    for (const type of INPUT) document.addEventListener(type, () => { lastInput = null; }, true);

    // A dialog opened while the user is working in a detached sheet opens in its window.
    Hooks.on("renderDialog", dialog =>
    {
      if (seenDialogs.has(dialog)) return;
      seenDialogs.add(dialog);
      const entry = entryFor(lastInput);
      if (!entry || entry.win.closed) return;
      const el = dialog.element[0];
      entry.win.document.adoptNode(el);
      entry.win.document.body.append(el);
      guardHeader(el);
      fitForAway(dialog);
      entry.dialogs.add(dialog);
      dialog.setPosition({
        left: Math.max(0, (entry.win.innerWidth - el.offsetWidth) / 2),
        top: Math.max(0, (entry.win.innerHeight - el.offsetHeight) / 3)
      });
    });
  });
}
