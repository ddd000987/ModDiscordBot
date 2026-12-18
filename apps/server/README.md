# ModDiscordBot on a Hosting Server

**English** | [繁體中文](./README.zh-TW.md)

Run ModDiscordBot 24/7 on a rented Discord bot host (Pterodactyl panel or any Linux server with Node.js) instead of your own Windows PC. The server version has no window: you upload files, put your token in a file, and press **Start**.

## Requirements

- **Node.js 24** or later. In Pterodactyl, pick it under **Startup → Docker Image** (sometimes shown as "Startup version").
- A **Node.js / Discord JavaScript** server, not a Python one. If the console shows `python ... bot.py`, ask your host to switch the server to Node.js.
- **256 MB of memory** or more is recommended. 128 MB is likely to run out once plugins are loaded.

## Install

1. Download `ModDiscordBot-server-<version>.zip` from the [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) page.
2. In the panel, open **Files**, upload the zip, and choose **Unarchive**. The files must end up directly in the server's main folder (next to `package.json`), not inside a subfolder.
3. Set your bot token (see [Set the token](#set-the-token)).
4. Open **Startup** and set the main file (often called `BOT JS FILE` or `MAIN FILE`) to `index.js`.
5. Open **Console** and press **Start**. The panel installs the dependencies, then the bot logs in. See [What a good start looks like](#what-a-good-start-looks-like).

## Files on the server

```text
index.js          main program (the startup file)
package.json
README.md         this guide (README.zh-TW.md: Traditional Chinese)
.env              your token (renamed from .env.example)
vendor/sdk/
data/             created on first start
  config.yml      plugin settings
  plugins/        installed plugins
  plugin-data/    plugin data (tickets, etc.)
  logs/bot.log    log file
```

## Set the token

1. Open the [Discord Developer Portal](https://discord.com/developers/applications), pick your application, open **Bot**, click **Reset Token**, and copy it.
2. In the panel, open **Files**, right-click `.env.example`, choose **Rename**, and name it `.env`.
3. Open `.env`, paste the token after `DISCORD_TOKEN=` (for example `DISCORD_TOKEN=MTIz...`), and click **Save Content**.
4. If a plugin needs privileged intents (such as *Server Members Intent*), turn them on under **Bot → Privileged Gateway Intents** in the Developer Portal.

## What a good start looks like

```text
[info] core: Low-memory mode: trimming discord.js caches.
[info] core: Loaded plugins:
  - ticket@1.0.2 [active]
[info] discord: State: connecting
[info] discord: Online as MyBot#1234 (123456789012345678)
[info] discord: Invite URL: https://discord.com/oauth2/authorize?client_id=...
```

`Online as ...` means the bot is connected.

## Invite the bot

Every time the bot comes online, the console prints an **Invite URL** that already includes the permissions your plugins need. Open it in a browser, choose your Discord server, and authorize. Servers the bot is already in don't need a new invite, unless a new plugin needs more permissions.

## Day-to-day use

| In the Windows app | On the server |
| --- | --- |
| Connect / Disconnect | **Start** / **Stop** in the console |
| View logs | The console, or `data/logs/bot.log` |
| Install from the store | Install in the Windows app, then upload to `data/plugins/` |
| Plugin settings | Set them in the Windows app and upload `config.yml`, or edit it in **Files** |
| Safe mode | Add `MODDISCORDBOT_SAFE_MODE=1` to `.env` |

## Add plugins

The server version has no store window yet. Install and configure plugins in the Windows app first, then copy them over:

1. On your PC, open `%APPDATA%\ModDiscordBot`.
2. Upload the `plugins` folder and `config.yml` into the `data` folder on the server, so you get `data/plugins/<plugin>/` and `data/config.yml`. To keep existing plugin data (for example open tickets), also upload the `plugin-data` folder.
3. Restart the server.

Do not upload `secrets.json`: it only works on the PC that created it. The token on the server comes from `.env`.

## Important

- **Only run the bot in one place.** If the Windows app and the server are both connected with the same token, every command answers twice. Disconnect the Windows app once the server is running.
- **Plugin data** (for example ticket transcripts) is stored in `data/plugin-data/` on the server. Back it up from the panel's **Backups** page.
- **Low-memory mode** is on by default: discord.js keeps fewer cached messages. Set `MODDISCORDBOT_LOW_MEMORY=0` in `.env` to turn it off.
- **Safe mode**: if a plugin keeps crashing the bot, add `MODDISCORDBOT_SAFE_MODE=1` to `.env`, restart, remove the plugin from `data/plugins`, then delete that line.

## Update

Download the new zip, upload and unarchive it over the old files (keep `.env` and `data/`), then restart.

## Troubleshooting

| Console shows | What to do |
| --- | --- |
| `DISCORD_TOKEN is not set` | `.env` is missing or empty. Check the file name and the token line. |
| `Error [TOKEN_INVALID]` | The token is wrong or was reset. Copy a new one from the Discord Developer Portal. |
| `Error [DISALLOWED_INTENTS]` | Turn on the intents a plugin needs under **Bot → Privileged Gateway Intents** in the Developer Portal. |
| `python ... bot.py` | The server is a Python server. Ask your host to switch it to Node.js. |
| Out of memory: true | Upgrade to a plan with more memory or remove plugins. |
