# 在託管主機上執行 ModDiscordBot

[English](./README.md) | **繁體中文**

把 ModDiscordBot 放到租來的 Discord 機器人託管（Pterodactyl 面板，或任何有 Node.js 的 Linux 主機），不用自己的 Windows 電腦也能 24 小時在線。伺服器版沒有視窗：上傳檔案、把 Token 寫進檔案，按下 **Start** 就能運作。

## 需求

- **Node.js 24** 以上。在 Pterodactyl 面板的 **Startup → Docker Image**（有些面板叫「啟動版本」）選擇。
- 伺服器類型必須是 **Node.js／Discord JavaScript**，不是 Python。如果主控台出現 `python ... bot.py`，請聯絡託管商把伺服器換成 Node.js。
- 建議 **256 MB 記憶體**以上。128 MB 在載入插件後很可能不夠用。

## 安裝

1. 從 [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) 下載 `ModDiscordBot-server-<版本號>.zip`。
2. 在面板的 **Files** 上傳 zip，選擇 **Unarchive**（解壓縮）。檔案要直接位於伺服器的主資料夾（跟 `package.json` 同一層），不能在子資料夾裡。
3. 設定機器人 Token（見[設定 Token](#設定-token)）。
4. 到 **Startup**，把主程式檔（常見名稱為 `BOT JS FILE` 或 `MAIN FILE`）設成 `index.js`。
5. 到 **Console** 按 **Start**。面板會先安裝相依套件，接著機器人登入。畫面可參考[正常啟動的畫面](#正常啟動的畫面)。

## 伺服器上的檔案

```text
index.js          主程式（啟動檔）
package.json
README.zh-TW.md   本說明（README.md 為英文版）
.env              你的 Token（由 .env.example 改名）
vendor/sdk/
data/             第一次啟動時建立
  config.yml      插件設定
  plugins/        已安裝的插件
  plugin-data/    插件資料（工單等）
  logs/bot.log    紀錄檔
```

## 設定 Token

1. 打開 [Discord Developer Portal](https://discord.com/developers/applications)，選你的應用程式，進入 **Bot** 分頁，按 **Reset Token** 並複製。
2. 在面板的 **Files** 對 `.env.example` 按右鍵，選 **Rename**，改名為 `.env`。
3. 打開 `.env`，在 `DISCORD_TOKEN=` 後面貼上 Token（例如 `DISCORD_TOKEN=MTIz...`），按 **Save Content** 存檔。
4. 如果插件需要特權意圖（例如 *Server Members Intent*），到 Developer Portal 的 **Bot → Privileged Gateway Intents** 開啟。

## 正常啟動的畫面

```text
[info] core: Low-memory mode: trimming discord.js caches.
[info] core: Loaded plugins:
  - ticket@1.0.2 [active]
[info] discord: State: connecting
[info] discord: Online as MyBot#1234 (123456789012345678)
[info] discord: Invite URL: https://discord.com/oauth2/authorize?client_id=...
```

看到 `Online as ...` 就代表機器人已上線。

## 邀請機器人

機器人每次上線，主控台都會印出一行 **Invite URL**，連結已經包含插件需要的權限。用瀏覽器打開，選擇你的 Discord 伺服器並授權即可。已經加入的伺服器不用再邀請，除非新插件需要更多權限。

## 日常操作對照

| Windows 版 | 託管版 |
| --- | --- |
| 連線／中斷 | 主控台的 **Start**／**Stop** |
| 看紀錄 | 主控台畫面，或 `data/logs/bot.log` |
| 從商店安裝插件 | 先在 Windows 版安裝，再上傳到 `data/plugins/` |
| 插件設定 | 在 Windows 版設定好後上傳 `config.yml`，或在 **Files** 直接編輯 |
| 安全模式 | 在 `.env` 加上 `MODDISCORDBOT_SAFE_MODE=1` |

## 加入插件

伺服器版目前沒有商店介面，請先在 Windows 版安裝並設定好插件，再複製過去：

1. 在電腦上開啟 `%APPDATA%\ModDiscordBot`。
2. 把 `plugins` 資料夾和 `config.yml` 上傳到伺服器的 `data` 資料夾，變成 `data/plugins/<插件>/` 和 `data/config.yml`。想保留現有的插件資料（例如進行中的工單），也一併上傳 `plugin-data` 資料夾。
3. 重新啟動伺服器。

不要上傳 `secrets.json`：它只能在建立它的那台電腦上使用。伺服器上的 Token 一律來自 `.env`。

## 注意事項

- **機器人只能在一個地方執行。** Windows 版和伺服器同時用同一組 Token 連線時，每個指令都會回應兩次。伺服器跑起來後，請在 Windows 版中斷連線。
- **插件資料**（例如工單紀錄）存放在伺服器的 `data/plugin-data/`，可以用面板的 **Backups** 備份。
- **低記憶體模式**預設開啟：discord.js 會少快取一些訊息。要關閉的話，在 `.env` 加上 `MODDISCORDBOT_LOW_MEMORY=0`。
- **安全模式**：如果某個插件一直讓機器人當掉，在 `.env` 加上 `MODDISCORDBOT_SAFE_MODE=1` 後重啟，把那個插件從 `data/plugins` 刪掉，再移除這一行。

## 更新

下載新版 zip，上傳後解壓縮覆蓋舊檔（保留 `.env` 和 `data/`），再重新啟動。

## 疑難排解

| 主控台顯示 | 處理方式 |
| --- | --- |
| `DISCORD_TOKEN is not set` | 找不到 `.env` 或內容是空的。檢查檔名和 Token 那一行。 |
| `Error [TOKEN_INVALID]` | Token 錯誤或已被重設。到 Discord Developer Portal 重新複製。 |
| `Error [DISALLOWED_INTENTS]` | 到 Developer Portal 的 **Bot → Privileged Gateway Intents** 開啟插件需要的權限意圖。 |
| `python ... bot.py` | 伺服器是 Python 類型，請託管商換成 Node.js。 |
| Out of memory: true | 升級成記憶體更大的方案，或減少插件。 |
