<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 網頁版

**你的 Hermes Agent，就在 dashboard 的分頁裡**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 內建 dashboard 的外掛，在內建聊天旁邊加上一個 Talaria 分頁。<br>
不需要額外的伺服器：它就在你原本的 dashboard 裡執行。

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;<b>繁體中文</b>&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[安裝](#安裝) · [更新紀錄](../CHANGELOG.md) · [Talaria Android 版](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**重點**

- [Talaria](https://github.com/0t2/hermes-talaria-android) Android App 的對話、bot、群組、檔案、排程和看板，搬到瀏覽器上。
- 它是 dashboard 的外掛：沿用 dashboard 的登入，只跟你自己的 Hermes 溝通。
- 不會替 agent 加上任何工具或 hook。

> [!NOTE]
> Talaria 是非官方客戶端，並非由 Nous Research 製作、背書或支援。

<p align="center">
  <img src="images/screenshots/chat.png" width="100%" alt="The Talaria tab in the Hermes dashboard, with a reply that has a table">
</p>
<p align="center">
  <img src="images/screenshots/group.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## 功能

### 對話

- 回覆即時串流，支援 Markdown、思考過程與工具呼叫。可以停止回覆，或在回覆進行中送出訊息：排隊，或引導 agent。
- 批准工具呼叫（一次、這個對話、永遠，或拒絕），回答 agent 的問題，並在它需要時提供金鑰。Talaria 從不要你的管理員密碼：agent 需要時，它會列出那條指令，讓你自己到終端機執行，或略過這個請求。
- 程式碼區塊上色、數學公式（KaTeX），agent 提到的檔案直接在回覆裡預覽。Mermaid 圖表會顯示原始碼。
- 圖片與檔案雙向傳送，可以拖放或貼上。斜線指令、表情回應、從任一則回覆分支、用量與上下文壓縮。
- 每個對話可以分別選擇模型、思考程度和速度。
- 對話列表會標出回覆中、等你回應和未讀的對話。對話可以搜尋、釘選、重新命名、封存，並依專案分組。
- 可以在專案或 Hermes 主機上的任何資料夾開始新對話。

### Bot 與群組

- 每個 Hermes 設定檔就是一個 bot，各有自己的對話、模型與能力。
- 群組對話：由 Hermes 自己執行、二到六個 bot 的聊天室。可以對全部說話，也可以用 `@名稱` 指定其中一個。
- 專注模式：一次只看一個 bot 或群組，其他功能點一下就到。

### 你的 Hermes 主機

- 瀏覽、預覽、編輯、上傳與下載 Hermes 所在電腦上的檔案。
- 排程工作：建立、編輯、暫停與執行。排程的回報會收進收件匣，可以像信件一樣閱讀。
- 看板：任務、負責人、留言，以及正在處理任務的 worker。
- 每個設定檔的技能、技能商店、工具、MCP 伺服器、供應商與模型，也可以建立新 bot。
- 閘道狀態、近幾天的用量，以及 dashboard 的外掛。

### 瀏覽器

- 淺色與深色主題都符合 WCAG AA 對比，也可以跟隨系統。
- 分頁在背景時，回覆完成、有事需要你回答或排程工作送達執行結果，會跳出瀏覽器通知。由 Hermes gateway 提供的 dashboard 上，「排程」分頁和瀏覽器分頁的標題還會顯示未讀結果的數量；用 `hermes dashboard` 啟動的 dashboard 沒有這個數量。
- 鍵盤快捷鍵：⌘K（Ctrl+K）搜尋對話，⇧⌘O（Ctrl+Shift+O）開新對話。
- 手機和寬螢幕都有對應的版面。
- 支援十種語言，與 Android App 相同：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch 和 Italiano。預設跟隨瀏覽器的語言，也可以在設定裡自己選。

## 安裝

你需要 Hermes 0.23.4 以上，以及一個能登入的 dashboard（`hermes dashboard`）。

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

接著重新整理 dashboard 頁面，側欄的 Chat 後面就會出現 Talaria，不需要重新啟動 dashboard。Hermes 會提示這個外掛不在它的目錄裡，掃描後安裝。Hermes 會把它保留成 Git checkout，所以 `hermes plugins check-updates` 和 dashboard 的 Plugins 頁面都能知道有沒有新版。要更新時執行 `hermes plugins update talaria`，再重新整理頁面。

### 用複製的方式安裝

Hermes 主機連不到 GitHub 時，可以改成複製建置好的檔案：

1. 把外掛複製到 Hermes 主目錄的 `plugins/talaria/` 資料夾，保留 `dashboard/` 資料夾的結構。Hermes 主目錄是 `~/.hermes`，有設定 `$HERMES_HOME` 時以它為準（Docker 映像裡是 `/opt/data`）。在這個 repo 的 clone 裡執行：

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. 啟用：在 dashboard 打開 Plugins，在 talaria 按 Enable，或執行 `hermes plugins enable talaria`。
3. 重新整理 dashboard 頁面，側欄的 Chat 後面就會出現 Talaria。不需要重新啟動 dashboard。

更新時重跑第一步即可。它會整個換掉 `dashboard/dist/`：`dist/index.js` 是一個小小的載入器，會從 `dist/app/` 載入程式，再從 `dist/app/locales/` 載入你的語言；程式碼片段的檔名每次建置都會變，留著舊的只會越積越多。

### 新對話從哪個資料夾開始

新對話，以及「檔案」分頁一打開時，都從設定檔 `config.yaml` 裡 `terminal.cwd` 指定的資料夾開始。預設設定檔的是 `~/.hermes/config.yaml`，其他設定檔的是 `~/.hermes/profiles/<名稱>/config.yaml`。把它改成一個存在的完整路徑，例如 `cwd: /Users/you/hermes`，再重新啟動 dashboard。

在哪個資料夾執行 `hermes dashboard` 不影響這個設定，因為 dashboard 會直接讀設定檔。寫成 `cwd: .` 或沒設定時，預設設定檔從你的家目錄開始，其他設定檔從各自的設定檔資料夾開始。已經存在的對話會留在原本的資料夾。

「檔案」分頁會在這個瀏覽器裡記住你上次看的資料夾；預設資料夾改變時，會改從新的預設開始。

## 它在你的主機上會做什麼

- 它在你的瀏覽器裡、dashboard 頁面中執行。`__init__.py` 什麼都不註冊：agent 不會多出任何工具、hook 或 middleware，Hermes 程序裡也不會執行任何東西。
- 它只跟載入它的 dashboard 溝通，透過 dashboard 自己的 REST 路由和閘道連線，以你的身分登入。不會從其他網站載入任何東西，也不傳送任何使用數據。
- 只有在你使用「檔案」分頁或附加檔案時，才會透過 dashboard 的檔案路由讀寫 Hermes 主機上的檔案，能存取到哪裡由這些路由決定。
- 它會在這個瀏覽器的 local storage 存幾項設定（主題、上次的對話和分頁、專注模式、「檔案」分頁的資料夾、通知）。登入狀態仍由 dashboard 管理。
- 它從不要你的管理員密碼。agent 執行某條指令需要密碼時，Talaria 會列出那條指令，讓你略過這個請求；要執行的話請自己來。想讓 agent 自己執行 `sudo`，請把密碼交給 Hermes：在 Hermes 主目錄的 `.env`（`~/.hermes/.env`）加上 `SUDO_PASSWORD`，再重新啟動 dashboard。之後 Hermes 會直接使用它、不再詢問，密碼也不會經過瀏覽器。
- 瀏覽器通知預設關閉，要你自己開啟。

`hermes plugins validate` 會通過，安全掃描判定為安全。

## 從原始碼建置

需要 Node.js 20 以上。原始碼在 `web/`，repo 根目錄就是 Hermes 安裝的外掛本身。

```sh
cd web
npm install
npm run build      # 輸出到 ../dashboard/dist/
npm test           # 單元測試：用 esbuild 打包 test/*.test.ts，再以 node --test 執行
npm run typecheck
```

`dashboard/dist/` 會一起 commit，所以每次修改都要重新建置。建置時也會產生 `dashboard/dist/licenses.json`，也就是「設定 → 關於」裡列出的套件授權。`package.json` 放在 `web/` 而不是根目錄，這樣 Hermes 安裝外掛時就不會問要不要安裝 Node 套件。

## 專案狀態

Talaria 網頁版跟著 Android App 走：移植相同的功能，也遵守相同的 Hermes 溝通規則，這些都寫在 Android repo 的[功能說明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)與 [API 說明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)裡。

## 致謝

Talaria 參考 kaishi00 的 iOS 客戶端 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 設計，並對照 Hermes 原生 API 從零實作。名稱取自 Hermes 的飛翼涼鞋。[Hermes Agent](https://github.com/NousResearch/hermes-agent) 由 Nous Research 開發。圖示來自 [Phosphor Icons](https://phosphoricons.com)。

## 授權

與 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 相同，採用 [MIT](../LICENSE) 授權。內含的第三方套件保留各自的授權，列在分頁裡的「設定 → 關於 → 開源授權」。
