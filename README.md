# ModDiscordBot on a Hosting Server

**English** | [繁體中文](./README.zh-TW.md)

Run ModDiscordBot 24/7 on a rented Discord bot host (Pterodactyl panel or any Linux server with Node.js) instead of your own Windows PC. The server version has no window: you fill in a few panel fields, put your token and plugin list in a file, and press **Start**. After that, a restart is all it takes to update the bot and its plugins.

## Requirements

- **Node.js 24** or later. In Pterodactyl, pick it under **Startup → Docker Image** (sometimes shown as "Startup version").
- A **Node.js / Discord JavaScript** server, not a Python one. If the console shows `python ... bot.py`, ask your host to switch the server to Node.js.
- **256 MB of memory** or more is recommended. 128 MB is likely to run out once plugins are loaded.

## Install (automatic updates, recommended)

Most Pterodactyl Node.js servers can download the bot from GitHub themselves and update it on every start.

1. **Back up first.** If the server already has files, download `.env` and the `data` folder from **Files**, then delete everything. The panel only installs from GitHub into an empty folder.
2. Open **Startup** and fill in:

   | Field | Value |
   | --- | --- |
   | Git Repo Address | `https://github.com/ddd000987/ModDiscordBot` |
   | Install Branch | `server` |
   | User Uploaded Files | off |
   | Auto Update | **on** |
   | Git Username / Git Access Token | leave empty |
   | Bot JS File (main file) | `index.js` |

3. Open **Settings** and press **Reinstall Server**. When it finishes, **Files** shows `index.js`, `package.json` and this guide.
4. Create `.env` (see [Set the token and plugins](#set-the-token-and-plugins)). If you made a backup, upload your `.env` and `data` folder back instead.
5. Open **Console** and press **Start**. See [What a good start looks like](#what-a-good-start-looks-like).

From now on, every **Restart** pulls the latest released version from GitHub and updates your plugins. Your `.env` and `data/` are never touched by updates.

## Install (manual upload)

Use this if your panel has no Git fields.

1. Download `ModDiscordBot-server-<version>.zip` from the [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) page.
2. In **Files**, upload the zip and choose **Unarchive**. The files must end up directly in the server's main folder (next to `package.json`), not inside a subfolder.
3. Create `.env`, set the main file to `index.js` under **Startup**, and press **Start**.

To update, upload and unarchive the new zip over the old files (keep `.env` and `data/`), then restart.

## Files on the server

```text
index.js          main program (the startup file)
package.json
README.md         this guide (README.zh-TW.md: Traditional Chinese)
.env.example      template for .env
.env              your token and plugin list (you create it)
vendor/sdk/
data/             created on first start
  config.yml      plugin settings
  plugins/        installed plugins
  plugin-data/    plugin data (tickets, etc.)
  logs/bot.log    log file
```

## Set the token and plugins

1. Open the [Discord Developer Portal](https://discord.com/developers/applications), pick your application, open **Bot**, click **Reset Token**, and copy it.
2. In **Files**, choose **New File**, paste the lines below, fill them in, and save it as `.env`. Create a new file instead of renaming `.env.example`: with automatic updates, renaming it makes the next update fail.

   ```text
   DISCORD_TOKEN=paste-your-token-here
   PLUGINS=ticket,roles,member-log
   ```

3. `PLUGINS` lists the plugin IDs to install from the plugin store, separated by commas. See the store's [plugin list](https://github.com/ddd000987/ModDiscordBot-plugins) for IDs.
4. If a plugin needs privileged intents (such as *Server Members Intent*), turn them on under **Bot → Privileged Gateway Intents** in the Developer Portal.

## What a good start looks like

```text
[info] store: roles: installed 1.0.0
[info] store: ticket: up to date (1.0.2)
[info] core: Low-memory mode: trimming discord.js caches.
[info] core: Loaded plugins:
  - roles@1.0.0 [active]
  - ticket@1.0.2 [active]
[info] discord: State: connecting
[info] discord: Online as MyBot#1234 (123456789012345678)
[info] discord: Invite URL: https://discord.com/oauth2/authorize?client_id=...
```

`Online as ...` means the bot is connected. Read any `[warn]` lines after it: they tell you what is still missing (see below).

## Invite the bot and check its setup

Every time the bot comes online, the console prints an **Invite URL** that already includes the permissions your plugins need. Open it in a browser, choose your Discord server, and authorize.

After connecting, the bot checks each server and warns in the console when something needs fixing:

- **Missing permissions**: a line names the server and the missing permissions, with an invite link. Open it and authorize again; the bot stays in the server and gets the new permissions.
- **Role order** (Roles plugin): a line names a role the bot cannot give. In Discord, open **Server Settings → Roles** and drag the bot's role above it.

## Console commands

While the bot is running, type commands directly into the panel's **Console** input box to manage plugins and settings without editing files by hand.

| Command | Description |
| --- | --- |
| `help [command]` | List all commands, or show details for one command |
| `status` | Show connection state, bot tag, and loaded plugins |
| `invite` | Print the bot invite URL |
| `plugins` | List installed plugins, enabled state, and runtime status |
| `enable <id>` / `disable <id>` | Enable or disable an installed plugin (restart to apply) |
| `config <id>` | Show a plugin's configuration fields and current values |
| `config <id> <key> <value...>` | Set a plugin configuration value (restart to apply) |
| `config <id> reset [key]` | Reset one key or all settings of a plugin to defaults (restart to apply) |
| `store` | Fetch and list plugins available in the store |
| `store install <id>` | Install a plugin (and its dependencies) and add it to `PLUGINS` in `.env` |
| `store remove <id>` | Remove a plugin and remove it from `PLUGINS` in `.env` |
| `language [en\|zh-TW\|system]` | Show or switch the console language immediately (persisted as `MODDISCORDBOT_LANGUAGE` in `.env`) |
| `stop` | Gracefully stop the bot |

By default, the console language follows the `MODDISCORDBOT_LANGUAGE` setting in `.env` (or the system locale when `MODDISCORDBOT_LANGUAGE` is unset or `system`, falling back to `en`). You can change it at any time with `language <code|system>` or by setting `MODDISCORDBOT_LANGUAGE=zh-TW` (or `en` / `system`) in `.env`.

## Day-to-day use

| In the Windows app | On the server |
| --- | --- |
| Connect / Disconnect | **Start** / **Stop** in the panel, or type `stop` in the console |
| View status / Invite link | Type `status` or `invite` in the console |
| View logs | The console, or `data/logs/bot.log` |
| Manage plugins | Type `plugins`, `enable <id>`, or `disable <id>` in the console, then restart |
| Install / remove from the store | Type `store`, `store install <id>`, or `store remove <id>` in the console, then restart |
| Update plugins | Restart (updates are installed automatically) |
| Plugin settings | Type `config <id>` / `config <id> <key> <value...>` in the console (or slash commands in Discord) |
| Change language | Type `language <en\|zh-TW\|system>` in the console, or set `MODDISCORDBOT_LANGUAGE` in `.env` |
| Safe mode | Add `MODDISCORDBOT_SAFE_MODE=1` to `.env` |

## More about plugins

- Plugins listed in `PLUGINS` are installed if missing and updated when the store has a newer version. Set `PLUGINS_AUTO_UPDATE=0` in `.env` to install missing ones only.
- Plugins a listed plugin depends on are installed too.
- Removing an ID from `PLUGINS` does not uninstall it. To remove a plugin, stop the server and delete its folder in `data/plugins/`.
- If the store cannot be reached, the bot starts with the plugins already installed.
- You can still copy plugins from the Windows app: upload `%APPDATA%\ModDiscordBot\plugins` and `config.yml` into `data/` (and `plugin-data` to keep existing data). Do not upload `secrets.json`: it only works on the PC that created it.

## Important

- **Only run the bot in one place.** If the Windows app and the server are both connected with the same token, every command answers twice. Disconnect the Windows app once the server is running.
- **Plugin data** (for example ticket transcripts) is stored in `data/plugin-data/` on the server. Back it up from the panel's **Backups** page.
- **Low-memory mode** is on by default: discord.js keeps fewer cached messages. Set `MODDISCORDBOT_LOW_MEMORY=0` in `.env` to turn it off.
- **Safe mode**: if a plugin keeps crashing the bot, add `MODDISCORDBOT_SAFE_MODE=1` to `.env`, restart, remove the plugin from `data/plugins` and from `PLUGINS`, then delete that line.

## Troubleshooting

| Console shows | What to do |
| --- | --- |
| `DISCORD_TOKEN is not set` | `.env` is missing or empty. Check the file name and the token line. |
| `Error [TOKEN_INVALID]` | The token is wrong or was reset. Copy a new one from the Discord Developer Portal. |
| `Error [DISALLOWED_INTENTS]` | Turn on the intents a plugin needs under **Bot → Privileged Gateway Intents** in the Developer Portal. |
| `is missing permissions needed by plugins` | Open the invite link in that line and authorize again. |
| `store: ... not found in the store` | The plugin ID in `PLUGINS` is misspelled. |
| `/mnt/server is not empty` while reinstalling | Delete all files first (back up `.env` and `data/`), then reinstall. |
| `git pull` fails: `would be overwritten` | You changed or renamed a file that came from GitHub. Restore it, or back up `.env` and `data/` and reinstall. |
| `python ... bot.py` | The server is a Python server. Ask your host to switch it to Node.js. |
| Out of memory: true | Upgrade to a plan with more memory or remove plugins. |
