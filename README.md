# Up next

A play-next list for Questkeep: add games from their menu, order them by drag and drop, and see their status at a glance.

A [Questkeep](https://github.com/questkeep/questkeep) plugin: extension.

## Install

- **From the plugin browser** (once the plugin is listed in the registry): Questkeep, Settings,
  Plugins, Browse plugins…, search for "Up next", Install.
- **From a zip:** download `up-next-<version>.zip` from the
  [releases](https://github.com/questkeep/plugin-up-next/releases), then Settings, Plugins, "Install from file…".

## The extension

A page **Up next** (in the sidebar's main section, and from a title bar button that shows how many
games are on it) with the games you want to play next:

- Add games with **Add game** on the page, from their context menu, from the **⋯** menu on their
  page, or several at once from the selection menu. Remove them the same way, or with the × on the
  page.
- The first game is shown as a larger **Play next** card with its description; the rest follow in
  order, with the number of games, their total time to beat (when known) and how many aren't
  installed below.
- Drag the grip to reorder. Each row shows the cover, store and playtime, lets you change the game's
  **status** (the same completion statuses as everywhere else), and has a **Play** button (or
  **Install** for a game that isn't installed).
- The title bar button shows how many games are queued and opens a short list with Play or Install; hide it in the plugin's settings.
- You can rename the page in the sidebar (Edit views).
- The list is stored in the plugin's own settings, so it survives restarts.

Extensions are trusted code: they can do everything the app's own interface can, so this one only
does what is described here (it launches a game only when you press Play, and changes a status only
when you pick one).

## Develop

Needs [Node.js](https://nodejs.org) 26 or newer.

- In Questkeep: Settings, Plugins, **Install from folder…**, choose this folder, and turn on
  **Reload on change** in the plugin's row. Saving a change reloads the plugin without restarting.
- `pnpm test` runs the checks of the release tooling and the manifest rules.
  `node scripts/pack.mjs` writes `dist/<id>-<version>.zip`, exactly what a release contains.

More in [`AGENTS.md`](AGENTS.md).

## Changes and releases

Every user-visible change adds a changeset (`pnpm changeset add minor "What changed."`).
**Actions, Release** turns the pending ones into a version, the zip and a GitHub release.
See [`docs/RELEASING.md`](docs/RELEASING.md), which also covers listing the plugin in the
[registry](https://github.com/questkeep/plugins).

## License

MIT, see [`LICENSE`](LICENSE) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
