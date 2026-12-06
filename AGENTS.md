# AGENTS.md

Guide for humans and coding agents working on the Questkeep plugin Up next (`up-next`).

## Commands

| Task | Command |
|---|---|
| Syntax check of the extension | `node --check main.js` |
| Script tests (release tooling, zip, manifest rules) | `pnpm test` |
| Pack `dist/up-next-<version>.zip` (checks `plugin.json`, prints sha256 and size) | `node scripts/pack.mjs` |
| Add a changeset (every user-visible PR) | `pnpm changeset add <major\|minor\|patch> "summary"` |
| Version, pending changesets, next version | `pnpm changeset status` |

CI (`.github/workflows/ci.yml`) and the release build run on `ubuntu-latest`.
Never invoke `python` in scripts: on stock Windows it is a Microsoft Store stub that hangs.

## Layout

- `plugin.json`: the manifest. `scripts/manifest.mjs` checks it with the plugin host's rules (the
  rule list and the Questkeep source files they come from are at its top); `pack` and `pnpm test` run
  that check. `icon.svg`: the plugin's icon (Settings > Plugins and the registry listing).
- `main.js`: the extension (`activate(api)`), `style.css` its styles, `questkeep-plugin.d.ts` the
  API's types (JSDoc: `// @ts-check` and `import("./questkeep-plugin")`). Copy a newer
  `questkeep-plugin.d.ts` from Questkeep's `examples/plugins/` when you adopt a newer API.
- `registry/meta.json` and `registry/min-app`: the registry listing and the lowest Questkeep
  version that runs the plugin. `scripts/`: `pack.mjs`, `manifest.mjs`, `zip.mjs`; the release itself is
  questkeep/workflows' `plugin-release.yml` (with its scripts). `registry/permissions.md` (optional): why
  the plugin needs its permissions, for the registry pull request. `docs/RELEASING.md` describes
  the release.

## Conventions

- Conventional Commits. Every user-visible change adds a changeset; docs/CI-only changes do not.
- The plugin `id` never changes (it is the plugin's identity). Raise `registry/min-app` when you use
  something only newer Questkeep versions have: `permissions.folders`, `filesystem`, `registry`,
  `launcher` and `login` need 0.7.0 (older apps ignore them).
- Declare the minimum permissions. A store that reads everything (`filesystem`, `registry`) is
  reviewed hardest on its web hosts (`permissions.http`, `login.domains`): no wildcards, only the
  store's own hosts. Tokens go to the SDK's `secrets` module, never to `/data`. See
  [PLUGINS.md](https://github.com/questkeep/questkeep/blob/main/docs/PLUGINS.md) and the wiki's [Plugin Manifest Reference](https://github.com/questkeep/questkeep/wiki/Plugin-Manifest-Reference).
- Never commit `dist/`.
