// @ts-check
// The Up next extension: a page with the games you want to play next, in the order you chose.
// Games are added from their menus; the list is kept in the plugin's own settings (`list`: game
// ids), so it survives restarts and needs no files. Everything registered through `api` is removed
// again when the plugin is disabled, removed or reloaded.

/** @typedef {import("./questkeep-plugin").QuestkeepApi} QuestkeepApi */
/** @typedef {import("./questkeep-plugin").Game} Game */

const ICON_LIST =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const ICON_INSTALL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/></svg>';
const ICON_PLUS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_GRIP =
  '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';

/**
 * A small DOM helper: `h("button", { class: "btn", onclick: fn }, "Label")`.
 * @param {string} tag
 * @param {Record<string, unknown>} [props]
 * @param {...(Node | string)} children
 */
function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith("on") && typeof value === "function") {
      element.addEventListener(name.slice(2), /** @type {EventListener} */ (value));
    } else if (value !== undefined && value !== null && value !== false) {
      element.setAttribute(name, value === true ? "" : String(value));
    }
  }
  element.append(...children);
  return element;
}

/** @param {string} svg */
function icon(svg) {
  const span = h("span", { class: "up-next__icon", "aria-hidden": "true" });
  span.innerHTML = svg;
  return span;
}

/** @param {number} seconds */
function played(seconds) {
  if (seconds <= 0) return "Never played";
  const hours = seconds / 3600;
  return hours < 1
    ? `${Math.max(1, Math.round(seconds / 60))} min played`
    : `${hours.toFixed(1)} h played`;
}

/** @param {QuestkeepApi} api @returns {string[]} */
function readList(api) {
  const stored = api.settings.get("list", []);
  return Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : [];
}

/** @param {QuestkeepApi} api @param {string[]} ids */
function writeList(api, ids) {
  return api.settings.set("list", ids);
}

/** The stores' display names by id (`steam` -> "Steam"); an id without one shows as it is. */
let storeNames = new Map();
/** @param {QuestkeepApi} api */
async function loadStoreNames(api) {
  try {
    const providers = /** @type {{ id: string; name: string }[]} */ (
      await api.invoke("list_providers")
    );
    storeNames = new Map(providers.map((provider) => [provider.id, provider.name]));
  } catch {
    // Without the names the ids are shown.
  }
}
/** @param {Game} game */
const storeName = (game) => storeNames.get(game.source) ?? game.source;

/**
 * The Play button of a game, or Install when it is not installed (the store's client does the
 * rest).
 * @param {QuestkeepApi} api @param {Game} game @param {boolean} [primary]
 */
function actionButton(api, game, primary = true) {
  const button = h("button", {
    type: "button",
    class: `btn ${game.installed && primary ? "btn--primary" : ""} up-next__play`,
    onclick: () =>
      void api
        .invoke(game.installed ? "launch_game" : "install_game", { id: game.id })
        .catch((err) => api.ui.toast(String(err), "error")),
  });
  button.append(icon(game.installed ? ICON_PLAY : ICON_INSTALL), game.installed ? "Play" : "Install");
  return button;
}

/** @param {QuestkeepApi} api @param {HTMLElement} container */
function renderPage(api, container) {
  const root = h("div", { class: "up-next" });
  container.append(root);
  /** @type {Map<string, Game>} */
  let games = new Map();
  /** @type {{ id: string; name: string }[]} */
  let statuses = [];
  let gone = false;
  /** @type {string | null} */
  let dragging = null;
  /** What the rows mounted from the app (dropdowns, covers); taken out before every redraw. */
  /** @type {{ dispose(): void }[]} */
  let mounts = [];

  async function load() {
    const [all, , completion] = await Promise.all([
      api.games.list(),
      loadStoreNames(api),
      api.invoke("completion_settings").catch(() => ({ statuses: [] })),
    ]);
    if (gone) return;
    games = new Map(/** @type {Game[]} */ (all).map((game) => [game.id, game]));
    statuses = /** @type {{ statuses: { id: string; name: string }[] }} */ (completion).statuses;
    draw();
  }

  /** Puts `id` before `before` (the end when `null`). @param {string} id @param {string | null} before */
  async function move(id, before) {
    const ids = readList(api).filter((x) => x !== id);
    const at = before === null ? ids.length : ids.indexOf(before);
    ids.splice(at < 0 ? ids.length : at, 0, id);
    await writeList(api, ids);
  }

  /** @param {Game} game @param {number} index */
  function row(game, index) {
    const handle = h("span", { class: "up-next__grip", "data-tooltip": "Drag to reorder" });
    handle.append(icon(ICON_GRIP));
    // The app's own cover (with its placeholder) and dropdown, not native elements.
    const cover = h("span", { class: "up-next__cover" });
    mounts.push(api.ui.mountCover(cover, game));
    const status = h("span", { class: "up-next__status" });
    mounts.push(
      api.ui.mountSelect(status, {
        value: game.completionStatus ?? "",
        options: [
          { value: "", label: "No status" },
          ...statuses.map((entry) => ({ value: entry.id, label: entry.name })),
        ],
        ariaLabel: `Status of ${game.name}`,
        class: "input up-next__status-button",
        onChange: (value) =>
          void api
            .invoke("set_completion_status", { ids: [game.id], status: value || null })
            .catch((err) => api.ui.toast(String(err), "error")),
      }),
    );

    const open = h(
      "button",
      { type: "button", class: "up-next__name", onclick: () => api.games.open(game.id) },
      game.name,
    );
    const play = actionButton(api, game);
    const remove = h("button", {
      type: "button",
      class: "btn btn--ghost up-next__remove",
      "aria-label": `Remove ${game.name} from the list`,
      "data-tooltip": "Remove from the list",
      onclick: () =>
        void writeList(
          api,
          readList(api).filter((id) => id !== game.id),
        ),
    });
    remove.append(icon(ICON_CLOSE));

    const item = h(
      "li",
      { class: `up-next__row ${index === 0 ? "up-next__row--first" : ""}`, "data-id": game.id },
      h("span", { class: "up-next__index" }, String(index + 1)),
      handle,
      cover,
      h(
        "span",
        { class: "up-next__text" },
        open,
        h("span", { class: "up-next__meta" }, `${storeName(game)} · ${played(game.playtimeSeconds)}`),
        ...(index === 0
          ? [
              h("span", { class: "up-next__badge" }, "Play next"),
              ...(game.description
                ? [h("p", { class: "up-next__description" }, game.description)]
                : []),
              h("span", { class: "up-next__actions" }, status, play),
            ]
          : []),
      ),
      ...(index === 0 ? [] : [status, play]),
      remove,
    );

    // Dragging starts at the grip only, so the status list and the buttons stay usable.
    handle.addEventListener("mousedown", () => item.setAttribute("draggable", "true"));
    item.addEventListener("dragstart", (event) => {
      dragging = game.id;
      event.dataTransfer?.setData("text/plain", game.id);
      item.classList.add("up-next__row--dragging");
    });
    item.addEventListener("dragend", () => {
      dragging = null;
      item.removeAttribute("draggable");
      item.classList.remove("up-next__row--dragging");
    });
    item.addEventListener("dragover", (event) => {
      if (!dragging || dragging === game.id) return;
      event.preventDefault();
      const rect = item.getBoundingClientRect();
      const lower = event.clientY >= rect.top + rect.height / 2;
      item.classList.toggle("up-next__row--above", !lower);
      item.classList.toggle("up-next__row--below", lower);
    });
    item.addEventListener("dragleave", () =>
      item.classList.remove("up-next__row--above", "up-next__row--below"),
    );
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      if (!dragging || dragging === game.id) return;
      const rect = item.getBoundingClientRect();
      const lower = event.clientY >= rect.top + rect.height / 2;
      const ids = readList(api);
      void move(dragging, lower ? (ids[ids.indexOf(game.id) + 1] ?? null) : game.id);
    });
    return item;
  }

  /** The popover to add games: a search field and the matching games not on the list yet. */
  function addPopover(/** @type {HTMLElement} */ anchor) {
    api.ui.showPopover(anchor, (body) => {
      /** @type {{ dispose(): void }[]} */
      let icons = [];
      const search = h("input", {
        type: "search",
        class: "input up-next__search",
        placeholder: "Search your library…",
        "aria-label": "Search your library",
      });
      const results = h("ul", { class: "up-next__results", role: "listbox" });
      /** @type {Game[]} */
      let found = [];
      let active = 0;
      /** Marks the highlighted result (the one Enter adds) and keeps it in view. */
      const mark = () => {
        [...results.children].forEach((li, index) => {
          const on = index === active;
          li.classList.toggle("up-next__result--active", on);
          li.setAttribute("aria-selected", String(on));
          if (on) li.scrollIntoView({ block: "nearest" });
        });
      };
      /** @param {Game} game */
      const choose = (game) => {
        void writeList(api, [...readList(api), game.id]);
        show();
      };
      const show = () => {
        for (const mounted of icons) mounted.dispose();
        icons = [];
        const query = /** @type {HTMLInputElement} */ (search).value.trim().toLowerCase();
        const listed = new Set(readList(api));
        found = [...games.values()]
          .filter((game) => game.kind === "game" && !listed.has(game.id))
          .filter((game) => game.name.toLowerCase().includes(query))
          .slice(0, 40);
        active = Math.min(active, Math.max(0, found.length - 1));
        results.replaceChildren(
          ...(found.length
            ? found.map((game, index) => {
                const gameIcon = h("span", { class: "up-next__game-icon" });
                icons.push(api.ui.mountGameIcon(gameIcon, game));
                return h(
                  "li",
                  { role: "option", "aria-selected": "false" },
                  h(
                    "button",
                    {
                      type: "button",
                      class: "up-next__result",
                      tabindex: "-1",
                      onclick: () => choose(game),
                      onmousemove: () => {
                        if (active !== index) {
                          active = index;
                          mark();
                        }
                      },
                    },
                    gameIcon,
                    h("span", {}, game.name),
                    h("span", { class: "up-next__meta" }, storeName(game)),
                  ),
                );
              })
            : [h("li", { class: "up-next__empty" }, "No matching games.")]),
        );
        mark();
      };
      search.addEventListener("input", () => {
        active = 0;
        show();
      });
      // Up and Down pick a result, Enter adds it; the focus stays in the search field.
      search.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          active = Math.max(0, Math.min(found.length - 1, active + step));
          mark();
        } else if (event.key === "Enter" && found[active]) {
          event.preventDefault();
          choose(found[active]);
        }
      });
      body.append(search, results);
      show();
      queueMicrotask(() => /** @type {HTMLInputElement} */ (search).focus());
      return () => {
        for (const mounted of icons) mounted.dispose();
      };
    });
  }

  function draw() {
    for (const mount of mounts) mount.dispose();
    mounts = [];
    const ids = readList(api).filter((id) => games.has(id));
    const list = h("ol", { class: "up-next__rows" });
    ids.forEach((id, index) => list.append(row(/** @type {Game} */ (games.get(id)), index)));
    const queued = ids.map((id) => /** @type {Game} */ (games.get(id)));
    const times = queued.flatMap((game) => {
      const main = /** @type {{ main?: number | null } | null | undefined} */ (game.timeToBeat)?.main;
      return typeof main === "number" && main > 0 ? [main] : [];
    });
    const hours = times.reduce((sum, seconds) => sum + seconds, 0) / 3600;
    /** @param {string} label @param {string} value */
    const stat = (label, value) =>
      h(
        "div",
        { class: "up-next__stat" },
        h("span", { class: "up-next__meta" }, label),
        h("span", { class: "up-next__stat-value" }, value),
      );
    // The numbers sit between the first game and the others.
    const stats = h(
      "li",
      { class: "up-next__stats" },
      stat("In the queue", `${ids.length} ${ids.length === 1 ? "game" : "games"}`),
      stat("Time to beat", times.length ? `about ${Math.round(hours)} h` : "unknown"),
      stat("Not installed", String(queued.filter((game) => !game.installed).length)),
    );
    const add = h("button", {
      type: "button",
      class: "btn up-next__add",
      onclick: (/** @type {Event} */ event) =>
        addPopover(/** @type {HTMLElement} */ (event.currentTarget)),
    });
    add.append(icon(ICON_PLUS), "Add game");
    list.children[0]?.after(stats);
    root.replaceChildren(
      h(
        "div",
        { class: "up-next__header" },
        h(
          "p",
          { class: "up-next__intro muted" },
          "The games you want to play next, in order. Add games here or from their menu (right-click a game, or the ⋯ menu on its page) and drag the grip to reorder.",
        ),
        add,
      ),
      ids.length
        ? list
        : h(
            "p",
            { class: "up-next__empty" },
            "Nothing queued yet. Right-click a game and choose “Add to Up next”.",
          ),
    );
  }

  const settings = api.settings.onChange((key) => {
    if (key === "list") draw();
  });
  // Names, status and playtime change while the page is open.
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const events = api.events.on("*", () => {
    clearTimeout(timer);
    timer = setTimeout(() => void load(), 400);
  });
  void load();
  return () => {
    gone = true;
    for (const mount of mounts) mount.dispose();
    clearTimeout(timer);
    settings.dispose();
    events.dispose();
  };
}

/** How many games the title bar popup lists before pointing to the page. */
const POPUP_GAMES = 6;

/**
 * The popup of the title bar button: the first games of the queue with Play or Install, and a
 * button for the page.
 * @param {QuestkeepApi} api @param {HTMLElement} anchor @param {() => void} openPage
 */
function queuePopover(api, anchor, openPage) {
  api.ui.showPopover(anchor, (body, close) => {
    /** @type {{ dispose(): void }[]} */
    const icons = [];
    let gone = false;
    const open = h("button", {
      type: "button",
      class: "btn up-next__popup-open",
      onclick: () => {
        close();
        openPage();
      },
    }, "Open page");
    body.append(
      h("div", { class: "up-next__popup-header" }, h("strong", {}, "Up next"), open),
    );
    void Promise.all([api.games.list(), loadStoreNames(api)]).then(([all]) => {
      if (gone) return;
      const byId = new Map(/** @type {Game[]} */ (all).map((game) => [game.id, game]));
      const queued = readList(api).flatMap((id) => byId.get(id) ?? []);
      if (!queued.length) {
        body.append(h("p", { class: "up-next__empty" }, "Nothing queued yet."));
        return;
      }
      const list = h("ul", { class: "up-next__popup-list" });
      for (const game of queued.slice(0, POPUP_GAMES)) {
        const gameIcon = h("span", { class: "up-next__game-icon" });
        icons.push(api.ui.mountGameIcon(gameIcon, game));
        const play = actionButton(api, game, false);
        play.addEventListener("click", close);
        list.append(
          h(
            "li",
            { class: "up-next__popup-row" },
            gameIcon,
            h(
              "button",
              {
                type: "button",
                class: "up-next__name",
                onclick: () => {
                  close();
                  api.games.open(game.id);
                },
              },
              game.name,
            ),
            play,
          ),
        );
      }
      body.append(list);
      if (queued.length > POPUP_GAMES) {
        body.append(
          h("p", { class: "up-next__meta" }, `and ${queued.length - POPUP_GAMES} more on the page`),
        );
      }
    });
    return () => {
      gone = true;
      for (const mounted of icons) mounted.dispose();
    };
  });
}

/** @type {import("./questkeep-plugin").ExtensionModule["activate"]} */
export function activate(api) {
  const page = api.ui.addPage({
    id: "list",
    title: "Up next",
    icon: ICON_LIST,
    render: (container) => renderPage(api, container),
  });

  /** @param {Game[]} games */
  function menu(games) {
    const ids = readList(api);
    const missing = games.filter((game) => !ids.includes(game.id));
    /** @type {import("./questkeep-plugin").MenuItem[]} */
    const items = [];
    if (missing.length) {
      items.push({
        label: "Add to Up next",
        icon: ICON_LIST,
        onSelect: () => {
          void writeList(api, [...ids, ...missing.map((game) => game.id)]);
          api.ui.toast(
            missing.length === 1 ? `Added ${missing[0].name}.` : `Added ${missing.length} games.`,
          );
        },
      });
    }
    if (games.length === 1 && ids.includes(games[0].id)) {
      items.push({
        label: "Remove from Up next",
        icon: ICON_LIST,
        onSelect: () =>
          void writeList(
            api,
            ids.filter((id) => id !== games[0].id),
          ),
      });
    }
    return items;
  }

  for (const location of /** @type {const} */ (["game", "games", "gameMore"])) {
    api.ui.addMenuItems(location, (context) =>
      menu(context.games ?? (context.game ? [context.game] : [])),
    );
  }
  // The title bar button (a setting can hide it) opens a short list; the page has the rest.
  /** @type {ReturnType<QuestkeepApi["ui"]["addTitleBarButton"]> | null} */
  let button = null;
  const syncButton = () => {
    const wanted = api.settings.get("titleBarButton", true) !== false;
    if (wanted && !button) {
      button = api.ui.addTitleBarButton({
        id: "open",
        label: "Up next",
        icon: ICON_LIST,
        onClick: (anchor) => queuePopover(api, anchor, () => page.open()),
        badge: () => readList(api).length || null,
      });
    } else if (!wanted && button) {
      button.dispose();
      button = null;
    }
  };
  syncButton();
  api.settings.onChange((key) => {
    if (key === "titleBarButton") syncButton();
    if (key === "list") button?.refresh();
  });
  api.log.info("activated");
}

export function deactivate() {
  // Nothing to do: everything above was registered through `api` and is removed by the app.
}
