# ModDiscordBot

[English](./README.md) | **繁體中文**

ModDiscordBot 是一款輕量級的 Windows 桌面應用程式，讓你可以直接在自己的電腦上執行模組化的 Discord 機器人——不需要寫程式，也不用租用伺服器。只要點一下就能安裝想要的功能，並透過簡潔的系統匣介面管理一切。

<!-- TODO: 將截圖放入 docs/images/ 後取消註解 -->
<!-- ![主設定視窗](docs/images/main-window.png) -->
<!-- ![插件商店](docs/images/store.png) -->

## 功能特色

- **Windows 系統匣常駐** — 安靜在背景執行，即時顯示連線狀態、快速連線／中斷，並可設定開機自動啟動。
- **一鍵安裝插件商店** — 直接在應用程式內瀏覽、安裝、更新與停用插件，不必手動編輯設定檔或操作指令列。
- **客服工單（Tickets）插件** — 商店內建功能完整的工單系統：支援頻道或私人討論串模式、自訂填寫表單、多種工單類型、對話紀錄匯出、人員認領與自動關閉。
- **插件設定頁** — 有提供設定的插件可以直接在應用程式內調整，不必手動編輯 YAML。
- **雙語介面** — 內建繁體中文與英文介面，會自動跟隨系統語言，也可隨時切換。
- **淺色與深色主題** — 在側欄選擇淺色、深色或跟隨系統。

## 下載與安裝

1. 前往 [GitHub Releases](https://github.com/ddd000987/ModDiscordBot/releases) 頁面，下載最新版本的 `ModDiscordBot-Setup-<版本號>.exe`。
2. 執行安裝程式（不需要系統管理員權限）。
3. 由於安裝程式目前尚未進行程式碼簽章，Windows Defender SmartScreen 可能會跳出**「Windows 已保護您的電腦」**提示。請點選**「其他資訊」**，接著點選**「仍要執行」**即可繼續安裝。
4. 安裝完成後，ModDiscordBot 會自動啟動並顯示在右下角的系統匣中。

## 快速上手

1. **建立 Discord 機器人**
   - 前往 [Discord Developer Portal](https://discord.com/developers/applications) 並點選 **New Application**。
   - 輸入應用程式名稱後，點選左側的 **Bot** 分頁。
2. **複製機器人 Token**
   - 在 **Bot** 分頁中點選 **Reset Token**（或 **Copy**）複製 Token。請妥善保管這組 Token，切勿外洩。
3. **開啟權限意圖（依插件需求）**
   - 同樣在 **Bot** 分頁往下捲動到 **Privileged Gateway Intents**。若你使用的插件需要 *Server Members Intent* 或 *Message Content Intent* 等項目，請將其開啟並儲存。
4. **在 ModDiscordBot 中連線**
   - 從系統匣開啟 ModDiscordBot，切換到**機器人**分頁，貼上 Token 並點選**儲存並連線**。Token 會透過 Windows DPAPI 在本機加密保存。
5. **邀請機器人加入伺服器**
   - 等機器人上線後，點選介面上的**邀請至伺服器**按鈕，透過瀏覽器將機器人加入你的 Discord 伺服器。

## 在託管主機上執行

不想讓電腦一直開著，又希望機器人 24 小時在線？從 [Releases](https://github.com/ddd000987/ModDiscordBot/releases) 下載 `ModDiscordBot-server-<版本號>.zip`，放到使用 Pterodactyl 面板的 Discord 機器人託管，或任何有 Node.js 24 的 Linux 主機上執行。詳見[託管教學](./apps/server/README.zh-TW.md)。

## 插件商店與插件管理

- 在**插件商店**分頁瀏覽來自官方 [ModDiscordBot-plugins](https://github.com/ddd000987/ModDiscordBot-plugins) 儲存庫的插件，一鍵完成安裝或更新。
- 在**我的插件**分頁隨時啟用、停用、設定或移除已安裝的插件。
- 變更插件後，依照提示重新啟動應用程式即可套用。

## 更新

ModDiscordBot 會自動向 GitHub Releases 檢查更新，有新版本時會通知你下載並安裝。你也可以隨時到 [Releases](https://github.com/ddd000987/ModDiscordBot/releases) 頁面手動下載最新版本。

## 安全模式

如果某個插件發生異常導致機器人無法正常啟動，可以使用 `--safe-mode` 參數啟動 ModDiscordBot：

```powershell
"$env:LOCALAPPDATA\Programs\ModDiscordBot\ModDiscordBot.exe" --safe-mode
```

安全模式下不會載入任何使用者插件，讓你可以在**我的插件**分頁停用或移除有問題的插件，再重新啟動恢復正常。

## 資料儲存位置

所有使用者資料皆儲存在：

```text
%APPDATA%\ModDiscordBot
```

此資料夾包含加密後的機器人 Token、`config.yaml`、`settings.json`、已安裝的 `plugins/` 以及紀錄檔 `logs/bot.log`。

## 解除安裝

你可以隨時在 Windows **設定 → 應用程式 → 已安裝的應用程式**中解除安裝 ModDiscordBot。預設不會刪除 `%APPDATA%\ModDiscordBot` 裡的使用者資料，以便日後重新安裝時保留設定與插件；如需徹底清除，請手動刪除該資料夾。

---

想參與開發或自行建置？請參閱 [CONTRIBUTING.md](./CONTRIBUTING.md)。
