# ModDiscordBot

**English** | [繁體中文](./README.zh-TW.md)

ModDiscordBot is a lightweight Windows desktop app that lets you run your own modular Discord bot right from your computer — no coding or server hosting required. Install features you need with one click and manage everything from a clean system tray app.

<!-- TODO: Replace screenshot placeholders with real captures under docs/images/ -->
<!-- ![Main settings window](docs/images/main-window.png) -->
<!-- ![Plugin store](docs/images/store.png) -->

## Features

- **Windows tray app** — Runs quietly in your system tray with live connection status, quick connect/disconnect, and optional launch at Windows sign-in.
- **One-click Plugin Store** — Browse, install, update, and toggle community plugins without touching config files or terminals.
- **Tickets plugin** — Full-featured support ticket system available in the store: channel or private thread modes, custom intake forms, multiple ticket types, HTML/text transcripts, staff claiming, and auto-close.
- **Per-plugin settings** — Configure plugins that provide settings right from the app, no YAML editing needed.
- **Bilingual UI** — Built-in English and Traditional Chinese (繁體中文) interface that follows your system language or can be switched anytime.
- **Light and dark themes** — Pick Light, Dark, or follow your system from the sidebar.

## Download & Install

1. Download the latest `ModDiscordBot-Setup-<version>.exe` from the [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) page.
2. Run the installer. No administrator privileges are required.
3. Because the installer is not yet code-signed, Windows Defender SmartScreen may show a **"Windows protected your PC"** warning. Click **More info** and then **Run anyway** to continue.
4. Once installed, ModDiscordBot will launch automatically and appear in your system tray.

## Getting Started

1. **Create a Discord bot**
   - Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
   - Give your application a name, then open the **Bot** tab on the left.
2. **Copy your bot token**
   - Under the **Bot** tab, click **Reset Token** (or **Copy** if shown) and copy the token. Keep this token private — anyone with it can control your bot.
3. **Enable intents (if required by a plugin)**
   - Still in the **Bot** tab, scroll to **Privileged Gateway Intents**. Some plugins require intents such as *Server Members Intent* or *Message Content Intent* — enable any intents a plugin asks for and save changes.
4. **Connect in ModDiscordBot**
   - Open ModDiscordBot from the system tray, go to the **Bot** tab, paste your token, and click **Save & Connect**. Your token is encrypted locally using Windows DPAPI.
5. **Invite the bot to your server**
   - Once the bot is online, click the **Invite to server** button in ModDiscordBot to open Discord's authorization link and choose your server.

## Run on a Hosting Server

Want the bot online 24/7 without keeping your PC on? Download `ModDiscordBot-server-<version>.zip` from [Releases](https://github.com/ddd000987/ModDiscordBot/releases) and run it on a Discord bot host with a Pterodactyl panel or any Linux server with Node.js 24. See the [hosting guide](./apps/server/README.md).

## Store & Plugins

- Open the **Store** tab to browse available plugins from the official [ModDiscordBot-plugins](https://github.com/ddd000987/ModDiscordBot-plugins) repository and install or update them in one click.
- Open the **My plugins** tab to enable, disable, configure, or uninstall installed plugins.
- Restart the app when prompted so plugin changes take effect cleanly.

## Updating

ModDiscordBot automatically checks GitHub Releases for new versions and notifies you when an update is ready to download and install. You can also download any release manually from the [Releases](https://github.com/ddd000987/ModDiscordBot/releases) page.

## Safe Mode

If a misbehaving plugin prevents the bot from starting properly, launch ModDiscordBot with the `--safe-mode` flag:

```powershell
"$env:LOCALAPPDATA\Programs\ModDiscordBot\ModDiscordBot.exe" --safe-mode
```

In safe mode, no user plugins are loaded so you can disable or remove the problematic plugin from the **My plugins** tab and restart normally.

## Where Your Data Lives

All user data is stored in:

```text
%APPDATA%\ModDiscordBot
```

This folder contains your encrypted bot token, `config.yaml`, `settings.json`, installed `plugins/`, and `logs/bot.log`.

## Uninstall

Uninstall ModDiscordBot anytime from Windows **Settings → Apps → Installed apps**. Your data in `%APPDATA%\ModDiscordBot` is kept by default so you won't lose your configuration or plugins if you reinstall later; delete that folder manually if you want a complete cleanup.

---

Want to contribute or build from source? See [CONTRIBUTING.md](./CONTRIBUTING.md).
