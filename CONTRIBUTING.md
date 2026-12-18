# Contributing to ModDiscordBot

Thank you for your interest in contributing to ModDiscordBot!

## Requirements

- **Node.js** 24 or later
- **pnpm** 11 (`corepack enable` or `npm i -g pnpm@11`)
- **Windows** (primary target for the desktop app and NSIS installer)

## Repository Layout

```text
packages/
  sdk/        Public plugin API (@moddiscordbot/sdk) — types, definePlugin, i18n helpers
  discord/    Built-in Cordis service plugin wrapping discord.js (@moddiscordbot/discord)
  core/       Cordis runtime, plugin loader, config/paths/logger, shared-module hook (@moddiscordbot/core)
apps/
  desktop/    Electron + electron-vite + React tray application (@moddiscordbot/desktop)
  server/     Headless bundle for Linux hosting panels such as Pterodactyl (@moddiscordbot/server)
examples/     Example plugins for local development
```

## Development Commands

Run all commands from the repository root:

| Command | Description |
| --- | --- |
| `pnpm install` | Install all workspace dependencies |
| `pnpm dev` | Run the headless core bot process against local `.dev-data/` |
| `pnpm desktop:dev` | Build SDK & bot bundle, then launch the Electron desktop app in dev mode |
| `pnpm test` | Build SDK and run all unit tests (`node --test`) |
| `pnpm typecheck` | Build SDK and typecheck all packages and the desktop app |
| `pnpm desktop:build` | Build SDK, bot bundle, and Electron main/preload/renderer bundles |
| `pnpm server:build` | Build SDK and the hosting bundle (`apps/server/dist/server/` and `ModDiscordBot-server-<version>.zip`) |
| `pnpm desktop:dist` | Full build + package Windows x64 NSIS installer and unpacked app (`apps/desktop/dist/`) |

## Architecture Overview

- **Cordis core (`packages/core`)**: Hosts a Cordis `Context`, loads `config.yaml`, scans and topologically sorts plugins from `<data>/plugins/`, and communicates with the host process over IPC.
- **Built-in Discord plugin (`packages/discord`)**: Provides the `discord` Cordis service (`ctx.discord`) wrapping `discord.js`, managing slash command registration, gateway intents, permissions, and connection lifecycle.
- **Bot process (`apps/desktop/out/bot/bot.mjs`)**: Bundled by `apps/desktop/scripts/build-bot.mjs` (esbuild) and spawned inside Electron's `utilityProcess.fork`. `cordis`, `discord.js`, `@discordjs/*`, `@moddiscordbot/sdk`, and `yaml` are kept as external ESM imports.
- **Shared modules (`packages/core/src/shared-modules.ts`)**: Registers a Node `module.registerHooks` resolve hook so plugins installed outside the app (`%APPDATA%\ModDiscordBot\plugins\<id>\index.js`) resolve `cordis`, `discord.js`, `@discordjs/*`, and `@moddiscordbot/sdk` against the single instances shipped with the bot bundle.
- **Server bundle (`apps/server`)**: `src/main.ts` loads `.env`, defaults `MODDISCORDBOT_DATA` to `./data` and `MODDISCORDBOT_LOW_MEMORY` to `1`, then imports the core bot. Before the bot starts, `PLUGINS` (comma-separated store IDs) are installed or updated from the plugin store with `@moddiscordbot/store`, the same code the desktop store uses. With no host process attached, the core runs headless: it logs in with `DISCORD_TOKEN`, trims discord.js caches in low-memory mode, and shuts down cleanly on `SIGINT`/`SIGTERM`. `scripts/build.mjs` bundles it to `index.js` and ships the SDK as a local package under `vendor/sdk` (it has no dependencies of its own, so plugins and the core share one `cordis`).
- **Plugin API (`packages/sdk`)**: Public TypeScript definitions and runtime helpers (`definePlugin`, `createTranslator`, `pickLanguage`) consumed by external plugins.

## Developing Plugins

Plugins live in a separate repository so they can be versioned and distributed through the in-app store. See the plugin development guide in [ModDiscordBot-plugins CONTRIBUTING.md](https://github.com/ddd000987/ModDiscordBot-plugins/blob/main/CONTRIBUTING.md).

## Release Process

Releases are built and uploaded as GitHub draft releases by `.github/workflows/release.yml`:

1. Ensure `main` is green (`pnpm typecheck`, `pnpm test`, `pnpm desktop:build`).
2. Bump `"version"` in `apps/desktop/package.json` (and commit to `main`).
3. Create and push a version tag matching `v*` (for example, `git tag v0.2.0 && git push origin v0.2.0`).
4. The Release workflow runs typecheck, tests, `desktop:build`, and `server:build`, then runs `electron-builder --win --publish always` to create a **draft** GitHub Release containing `ModDiscordBot-Setup-<version>.exe`, its `.blockmap`, and `latest.yml` for `electron-updater`, and uploads `ModDiscordBot-server-<version>.zip`. The server bundle takes its version from `apps/desktop/package.json`.
5. Open the draft release on GitHub, **write the release notes by hand (English first, Traditional Chinese below)**, verify the uploaded assets, and publish the release.
6. Publishing the release triggers the **Publish server branch** workflow: it rebuilds the server bundle at the release tag and commits it to the `server` branch (one fast-forward commit per release, never force-pushed). Hosting panels with Git auto-update pull that branch on restart. Run it by hand with **Run workflow** and a tag to republish.
