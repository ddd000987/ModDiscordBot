# 在託管主機上執行 ModDiscordBot

[English](./README.md) | **繁體中文**

把 ModDiscordBot 放到租用的 Discord 機器人託管（Pterodactyl 面板，或任何裝有 Node.js 的 Linux 主機）上 24 小時運作，不用一直開著自己的 Windows 電腦。託管版沒有視窗：在面板填幾個欄位，把 token 和插件清單寫進一個檔案，按「啟動」就好。之後只要重啟，機器人和插件就會自動更新。

## 需求

- **Node.js 24** 以上。在 Pterodactyl 的「啟動（Startup）→ 啟動版本」選擇。
- 伺服器要是 **Node.js／Discord JavaScript** 類型，不能是 Python。如果 Console 出現 `python ... bot.py`，請聯絡主機商改成 Node.js。
- 建議 **256 MB 記憶體**以上。128 MB 載入插件後很可能不夠用。

## 安裝（自動更新，建議）

大部分 Pterodactyl 的 Node.js 伺服器可以自己從 GitHub 下載機器人，並在每次啟動時更新。

1. **先備份。** 如果伺服器裡已經有檔案，先在「檔案」下載 `.env` 和 `data` 資料夾，然後刪除所有檔案。面板只會在資料夾是空的時候從 GitHub 安裝。
2. 打開「啟動（Startup）」，填入：

   | 欄位 | 填什麼 |
   | --- | --- |
   | Git 儲存庫地址 | `https://github.com/ddd000987/ModDiscordBot` |
   | 安裝分支 (Branch) | `server` |
   | 用戶上傳檔案 | 關閉 |
   | 自動更新 | **開啟** |
   | Git 使用者名稱／Git 存取密碼 | 留空 |
   | JS 啟動檔案名稱 | `index.js` |

3. 打開「設定（Settings）」，按「重新安裝伺服器」。完成後，「檔案」裡會出現 `index.js`、`package.json` 和這份說明書。
4. 建立 `.env`（見[設定 token 和插件](#設定-token-和插件)）。有備份的話，改成把 `.env` 和 `data` 資料夾傳回去。
5. 打開「Console」按「啟動」。可以對照[正常啟動的樣子](#正常啟動的樣子)。

之後每次「重啟」，都會從 GitHub 拉最新發布的版本，並更新插件。更新不會動到你的 `.env` 和 `data/`。

## 安裝（手動上傳）

面板沒有 Git 欄位時用這個方式。

1. 到 [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) 下載 `ModDiscordBot-server-<版本>.zip`。
2. 在「檔案」上傳 zip，按「Unarchive」解壓。檔案要直接放在伺服器的主資料夾（和 `package.json` 同一層），不能在子資料夾裡。
3. 建立 `.env`，在「啟動」把啟動檔案設成 `index.js`，然後按「啟動」。

要更新時，把新的 zip 上傳並解壓覆蓋舊檔（保留 `.env` 和 `data/`），再重啟。

## 伺服器上的檔案

```text
index.js          主程式（啟動檔）
package.json
README.md         英文說明書（README.zh-TW.md：本說明書）
.env.example      .env 的範本
.env              你的 token 和插件清單（自己建立）
vendor/sdk/
data/             第一次啟動時建立
  config.yml      插件設定
  plugins/        已安裝的插件
  plugin-data/    插件資料（工單等）
  logs/bot.log    記錄檔
```

## 設定 token 和插件

1. 打開 [Discord Developer Portal](https://discord.com/developers/applications)，選你的應用程式，進入「Bot」，按「Reset Token」並複製。
2. 在「檔案」選「新增檔案」，貼上下面兩行並填好，存成 `.env`。請新增檔案，不要把 `.env.example` 改名：用自動更新時，改名會讓下一次更新失敗。

   ```text
   DISCORD_TOKEN=貼上你的token
   PLUGINS=ticket,roles,member-log
   ```

3. `PLUGINS` 是要從插件商店安裝的插件 ID，用逗號分隔。插件 ID 可以在商店的[插件列表](https://github.com/ddd000987/ModDiscordBot-plugins)查到。
4. 如果插件需要特權 intent（例如 *Server Members Intent*），到 Developer Portal 的「Bot → Privileged Gateway Intents」打開。

## 正常啟動的樣子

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

出現 `Online as ...` 就代表機器人已經連上。後面如果有 `[warn]` 開頭的行，代表還有設定沒完成（見下一節）。

## 邀請機器人並檢查設定

每次機器人上線，Console 都會印出 **Invite URL**，裡面已經包含插件需要的權限。用瀏覽器打開，選你的 Discord 伺服器並授權。

連上後，機器人會逐一檢查每個伺服器，有問題時在 Console 警告：

- **缺少權限**：會寫出是哪個伺服器、缺哪些權限，並附上邀請連結。打開連結再授權一次就好，機器人不會被移出伺服器，只會拿到新的權限。
- **身份組順序**（身份組插件）：會寫出機器人給不了的身份組。到 Discord 的「伺服器設定 → 身份組」，把機器人的身份組拖到那個身份組上面。

## 主控台指令

機器人執行時，可以直接在面板的 **Console** 輸入框輸入指令來管理插件與設定，不需要手動編輯設定檔。

| 指令 | 說明 |
| --- | --- |
| `help [指令]` | 列出所有指令，或顯示指定指令的詳細用法 |
| `status` | 顯示連線狀態、機器人名稱與已載入的插件 |
| `invite` | 顯示機器人邀請連結 |
| `plugins` | 列出已安裝的插件、啟用狀態與執行狀態 |
| `enable <id>` / `disable <id>` | 啟用或停用已安裝的插件（重啟後生效） |
| `config <id>` | 查看插件的設定欄位與目前的值 |
| `config <id> <key> <值...>` | 修改插件設定值（重啟後生效） |
| `config <id> reset [key]` | 將插件的單一項目或全部設定重設為預設值（重啟後生效） |
| `store` | 取得並列出插件商店中可用的插件 |
| `store install <id>` | 安裝插件（含相依插件）並自動加入 `.env` 的 `PLUGINS` |
| `store remove <id>` | 移除插件並從 `.env` 的 `PLUGINS` 移除 |
| `language [en\|zh-TW\|system]` | 顯示或立即切換主控台語言（會寫入 `.env` 的 `MODDISCORDBOT_LANGUAGE`） |
| `stop` | 安全停止機器人 |

主控台語言預設會依據 `.env` 裡的 `MODDISCORDBOT_LANGUAGE` 設定（未設定或設為 `system` 時跟隨系統語系，預設回退為 `en`）。隨時可以用 `language <代碼|system>` 切換，或直接在 `.env` 設定 `MODDISCORDBOT_LANGUAGE=zh-TW`（或 `en` / `system`）。

## 日常使用

| Windows 版 | 託管版 |
| --- | --- |
| 連線／中斷連線 | 面板的「啟動」／「停止」，或在 Console 輸入 `stop` |
| 查看狀態／邀請連結 | 在 Console 輸入 `status` 或 `invite` |
| 查看記錄 | Console，或 `data/logs/bot.log` |
| 管理插件 | 在 Console 輸入 `plugins`、`enable <id>` 或 `disable <id>`，然後重啟 |
| 從商店安裝／移除插件 | 在 Console 輸入 `store`、`store install <id>` 或 `store remove <id>`，然後重啟 |
| 更新插件 | 重啟（會自動更新） |
| 插件設定 | 在 Console 輸入 `config <id>` / `config <id> <key> <值...>`（或在 Discord 用斜線指令） |
| 切換語言 | 在 Console 輸入 `language <en\|zh-TW\|system>`，或在 `.env` 設定 `MODDISCORDBOT_LANGUAGE` |
| 安全模式 | 在 `.env` 加上 `MODDISCORDBOT_SAFE_MODE=1` |

## 插件的其他說明

- `PLUGINS` 裡的插件沒裝就會安裝，商店有新版就會更新。只想安裝、不想自動更新，在 `.env` 加上 `PLUGINS_AUTO_UPDATE=0`。
- 插件需要的其他插件也會一起安裝。
- 從 `PLUGINS` 拿掉插件 ID 不會解除安裝。要移除插件，先停止伺服器，再刪掉 `data/plugins/` 裡的那個資料夾。
- 連不到商店時，機器人會用已經裝好的插件照常啟動。
- 也可以從 Windows 版複製插件：把 `%APPDATA%\ModDiscordBot` 裡的 `plugins` 資料夾和 `config.yml` 上傳到 `data/`（想保留現有資料也一起上傳 `plugin-data`）。不要上傳 `secrets.json`，它只能在建立它的那台電腦上使用。

## 注意事項

- **機器人只能在一個地方執行。** Windows 版和託管版用同一個 token 同時連線的話，每個指令都會回覆兩次。託管版開始運作後，請把 Windows 版中斷連線。
- **插件資料**（例如工單紀錄）存在伺服器的 `data/plugin-data/`。可以用面板的「備份（Backups）」頁面備份。
- **低記憶體模式**預設開啟，discord.js 會少快取一些訊息。要關閉，在 `.env` 加上 `MODDISCORDBOT_LOW_MEMORY=0`。
- **安全模式**：如果某個插件一直讓機器人當掉，在 `.env` 加上 `MODDISCORDBOT_SAFE_MODE=1` 後重啟，從 `data/plugins` 和 `PLUGINS` 移除那個插件，再刪掉這一行。

## 疑難排解

| Console 顯示 | 怎麼處理 |
| --- | --- |
| `DISCORD_TOKEN is not set` | 沒有 `.env` 或內容是空的。檢查檔名和 token 那一行。 |
| `Error [TOKEN_INVALID]` | token 錯誤或已經被重設。到 Discord Developer Portal 複製新的。 |
| `Error [DISALLOWED_INTENTS]` | 到 Developer Portal 的「Bot → Privileged Gateway Intents」打開插件需要的 intent。 |
| `is missing permissions needed by plugins` | 打開那一行的邀請連結，再授權一次。 |
| `store: ... not found in the store` | `PLUGINS` 裡的插件 ID 打錯了。 |
| 重新安裝時出現 `/mnt/server is not empty` | 先刪除所有檔案（記得備份 `.env` 和 `data/`），再重新安裝。 |
| `git pull` 失敗並出現 `would be overwritten` | 你修改或改名了從 GitHub 下載的檔案。改回原樣，或備份 `.env` 和 `data/` 後重新安裝。 |
| `python ... bot.py` | 伺服器是 Python 類型，請聯絡主機商改成 Node.js。 |
| Out of memory: true | 升級到記憶體更多的方案，或減少插件。 |
