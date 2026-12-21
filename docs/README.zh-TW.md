<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 網頁版

**你的 Hermes Agent，就在瀏覽器分頁裡**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 的網頁應用程式，和你的 Hermes 閘道用同一個網址提供。<br>
只有幾個靜態檔案，沒有自己的伺服器：它直接跟你原本在跑的閘道溝通。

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
- 它是放在 Hermes 閘道旁邊的靜態頁面：沿用 Hermes 自己的登入，只跟你自己的 Hermes 溝通。
- 它不是 Hermes 外掛。不會在 Hermes 裡安裝任何東西，agent 也不會多出任何工具或 hook。

> [!NOTE]
> Talaria 是非官方客戶端，並非由 Nous Research 製作、背書或支援。

<p align="center">
  <img src="images/screenshots/chat.png" width="100%" alt="A Talaria chat with a reply that has a table">
</p>
<p align="center">
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## 功能

### 對話

- 回覆即時串流，支援 Markdown、思考過程與工具呼叫。可以停止回覆，或在回覆進行中送出訊息：排隊，或引導 agent。
- 批准工具呼叫（一次、這個對話、永遠，或拒絕），回答 agent 的問題，並在它需要時提供金鑰。
- 在對話輸入 `/env MY_API_KEY`，開啟目前 profile 的 `.env` 表單。只在遮罩欄位輸入值，或從私人收件匣選取。
- 在收件匣右上角選取「私人」。用 Mac 上的 [Talaria CLI](https://github.com/0t2/talaria-cli#install) 離線配對，就能在對話之外接收加密文字和檔案。
- 程式碼區塊上色、數學公式（KaTeX），agent 提到的檔案直接在回覆裡預覽。Mermaid 圖表在回覆完成後畫成圖。
- 圖片與檔案雙向傳送，可以拖放或貼上。斜線指令、表情回應、從任一則回覆分支、用量與上下文壓縮。
- 用麥克風語音輸入訊息，也能讓回覆朗讀出來，用的是 Hermes 自己的語音辨識和語音合成。bot 的服務商支援串流時，邊說邊出字。
- 每個對話可以分別選擇模型、思考程度和速度。
- 對話列表會標出回覆中、等你回應和未讀的對話。對話可以搜尋、釘選、重新命名、封存，並依專案分組。
- 可以在專案或 Hermes 主機上的任何資料夾開始新對話。

### Bot 與群組

- 每個 Hermes 設定檔就是一個 bot，各有自己的對話、模型與能力。
- 群組對話：由 Hermes 自己執行、二到六個 bot 的聊天室。可以對全部說話，也可以用 `@名稱` 指定其中一個。
- 專注模式：一次只看一個 bot 或群組，其他功能點一下就到。

### 你的 Hermes 主機

- 瀏覽、預覽、編輯、上傳與下載 Hermes 所在電腦上的檔案。音訊和影片在頁面中播放，PDF 在瀏覽器內建的檢視器中開啟，「檔案」分頁和對話中都可以。
- 那台電腦上的終端機，從「檔案」分頁在目前顯示的資料夾開啟。`top`、`vim`、`less` 這類全螢幕程式都能用。關閉它就會結束 shell。
- 排程工作：建立、編輯、暫停與執行。排程的回報會收進收件匣，可以像信件一樣閱讀。
- 看板：任務、負責人、留言，以及正在處理任務的 worker。
- Bot 螢幕（Hermes 替 bot 執行的桌面）：觀看、啟動或停止，也可以取得控制權。
- 每個設定檔的技能、技能商店、工具、MCP 伺服器、供應商與模型，也可以建立新 bot。
- 閘道狀態、近幾天的用量，以及 Hermes 裡安裝的外掛。

### 瀏覽器

- 淺色與深色主題都符合 WCAG AA 對比，也可以跟隨系統。
- 分頁在背景時，回覆完成、有事需要你回答或排程工作送達執行結果，會跳出瀏覽器通知。收件匣整合所有 Bot 的待回答請求、未讀對話和報告。可依 Bot 篩選，或將符合篩選條件的對話與報告全部標為已讀。
- 鍵盤快捷鍵：⌘K（Ctrl+K）搜尋對話，⇧⌘O（Ctrl+Shift+O）開新對話。
- 手機和寬螢幕都有對應的版面。
- 支援十種語言，與 Android App 相同：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch 和 Italiano。預設跟隨瀏覽器的語言，也可以在設定裡自己選。

## 安裝

**TL;DR**：clone 這個 repo，告訴 Hermes 瀏覽器要開啟的網址，再讓反向代理在閘道前面把 `site/` 放在 `/talaria/` 底下提供。或者把[下面的提示詞](#讓你的-hermes-來設定)交給你的 Hermes：它會查看你的環境，建議三種做法裡哪一種適合。

| | TL;DR | 適合的情況 |
|---|---|---|
| **自己的網域** | nginx 或 Caddy 加上憑證，做法見[步驟 3](#3-設定反向代理)。 | 這台主機上已經有支援 HTTPS 的代理，或想不透過 VPN 連到 Hermes。 |
| **[Tailscale](#範例caddy-搭配-tailscale-serve)** | Caddy 監聽 loopback，再用一行 `tailscale serve` 取得 HTTPS。不用管理憑證，也不用開放連接埠。 | Hermes 主機在 tailnet 裡，而且只會從你自己的裝置開啟。 |
| **單一電腦** | 使用 `http://talaria.localhost:8080` 這類名稱，不用 HTTPS。 | 想在執行 Hermes 的那台電腦上試用。 |

Talaria 就是 `site/` 資料夾：`index.html`、`app.js`、開啟私人收件匣時才載入的 `inbox/`、首次顯示公式時才載入的 `math/`、只在回覆裡有圖表時瀏覽器才會去拿的 `mermaid/`，以及只在開啟終端機時才會去拿的 `terminal/`。反向代理把這個資料夾放在 `/talaria/` 底下提供，其他請求（包含 WebSocket）全部轉給 Hermes 閘道。這樣瀏覽器看到的 Talaria 和 Hermes 在同一個網址，Hermes 的登入就同時涵蓋兩者。

你需要：

- Talaria 支援 Hermes 0.23.6 和 1.0.0，並在這兩個版本上測試。用 `hermes config set webapp.enabled true` 啟用閘道的 Webapp。「停止」只結束目前的回覆，排隊的訊息會接著送出（來自閘道佇列；伺服器沒有佇列時來自頁面）。
- 替 Hermes 設定好登入提供者。Talaria 沒有自己的登入，會把你帶到 Hermes 的登入頁面。請參考 Hermes 文件的 [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode)。
- 一個由你在 Hermes 主機上或它旁邊執行的反向代理，例如 nginx 或 Caddy。

> [!IMPORTANT]
> Talaria 不再用 `hermes plugins install` 安裝，也不再能在 `hermes dashboard` 啟動的 dashboard 裡執行。如果你裝過舊版，請用 `hermes plugins remove talaria` 移除。

### 1. 取得檔案

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

以下範例假設 clone 放在 `/srv/hermes-talaria-web`。`site/` 已經 commit 在 repo 裡，不需要建置。

### 2. 告訴 Hermes 它的公開網址

設定瀏覽器要開啟的網址，再重新啟動閘道：

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

閘道仍然監聽 `127.0.0.1:9120`（`webapp.host` 和 `webapp.port`）。`webapp.public_url` 會開啟登入，並告訴 Hermes 登入後要回到哪裡。

這個網址不能是 `localhost` 或 `127.0.0.1`：用了這兩個，Hermes 就不會開啟瀏覽器登入，Talaria 也就無法登入。如果想在同一台電腦上試用全部功能，請改用 `http://talaria.localhost:8080` 這類名稱，瀏覽器會把它解析到本機。

<a name="hermes-connection"></a>

### 3. 設定反向代理

**nginx**

壓縮可以減少首次造訪和更新後的 JavaScript 下載量。

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name hermes.example.com;
    # ssl_certificate 和 ssl_certificate_key 寫在這裡。
    absolute_redirect off;

    location = /talaria { return 301 /talaria/; }
    location /talaria/ {
        gzip on;
        gzip_types text/javascript application/javascript;
        gzip_vary on;
        alias /srv/hermes-talaria-web/site/;
        index index.html;
    }

    location / {
        proxy_pass http://127.0.0.1:9120;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1h;
        proxy_buffering off;
        # Dictations, pictures and files go to Hermes in one request; nginx refuses over 1 MB by default.
        client_max_body_size 40m;
    }
}
```

**Caddy**

```caddyfile
hermes.example.com {
    redir /talaria /talaria/
    handle_path /talaria/* {
        encode zstd gzip
        root * /srv/hermes-talaria-web/site
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

其他代理的做法都一樣：`/talaria/` 是一個靜態檔案資料夾（含子資料夾），其餘全部轉給閘道，並允許 WebSocket 升級。`.js` 檔要用 `text/javascript` 這類 JavaScript 的 `Content-Type` 提供，nginx 標準的 `mime.types` 和 Caddy 都是如此；類型不對的話，瀏覽器不會執行模組腳本。閘道的連接埠不要對其他機器開放，只讓代理連得到。

**Hermes 在 Docker 裡。** 閘道如果在容器內監聽 `127.0.0.1`，其他容器就連不到它。請讓代理跑在 Hermes 容器的網路裡（`--network container:<name>`，Compose 則是 `network_mode: "container:<name>"`），並在 Hermes 容器上發布代理的連接埠。

### 4. 開啟

前往 `https://hermes.example.com/talaria/`。第一次造訪會把你帶到 Hermes 的登入頁面，登入後再帶你回來。Hermes Webapp 仍在 `https://hermes.example.com/`；Talaria 左下角的 bot 切換器有連結可以過去。

要更新時，在 clone 裡執行 `git pull`，再重新整理頁面。

### 無法使用時

| 看到的情況 | 要檢查的地方 |
|---|---|
| `/talaria/` 一片空白或回傳 404 | 步驟 1、3。確認 `/talaria/` 提供完整的 `site/` 資料夾，且 `app.js` 的內容類型為 JavaScript。 |
| 沒有出現登入頁，或一直回到登入頁 | 步驟 2。檢查登入提供者，將 `webapp.public_url` 設為瀏覽器使用的網址，包含連接埠，去掉 `/talaria/`。修改後請重新啟動閘道。 |
| 顯示「無法連線至 Hermes」，或舊版的對話清單出現 404 | [步驟 3](#hermes-connection)。確認 `webapp.enabled` 為 true，且代理把 `/api/` 轉給閘道。在同一個網址檢查 `/api/health`，再按「**重試**」。 |
| 看得到對話清單，但回覆沒有即時顯示 | [步驟 3](#hermes-connection)。確認代理允許 `/api/ws` 升級為 WebSocket 連線。 |

還是無法使用的話，可以從「**設定 → 一般 → 關於**」開啟[問題回報表單](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml)，表單會自動填入 Talaria 版本。

### 範例：Caddy 搭配 tailscale serve

**TL;DR**：Caddy 監聽 loopback，負責分出 `/talaria/`；`tailscale serve` 替它在 tailnet 裡加上 HTTPS。四個指令和一個小檔案。

這是 Talaria 實際使用的一種配置：Hermes 直接裝在 Mac 上，Caddy 用 Homebrew 安裝，瀏覽器在同一個 tailnet 的另一台裝置上。把 `<machine>.<tailnet>.ts.net` 換成這台機器的 tailnet 名稱（`tailscale status` 會顯示），`8446` 換成 `tailscale serve status` 還沒列出的任何 HTTPS 連接埠，`9130` 換成任何沒被占用的本機連接埠。

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Caddyfile（Homebrew 是 `/opt/homebrew/etc/Caddyfile`，多數 Linux 系統是 `/etc/caddy/Caddyfile`）：

```caddyfile
:9130 {
    bind 127.0.0.1
    redir /talaria /talaria/
    handle_path /talaria/* {
        encode zstd gzip
        root * /srv/hermes-talaria-web/site
        header Cache-Control no-cache
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

```sh
brew services start caddy          # or: sudo systemctl reload caddy
tailscale serve --bg --https=8446 http://127.0.0.1:9130
```

接著在 tailnet 的任何裝置上開啟 `https://<machine>.<tailnet>.ts.net:8446/talaria/`。`tailscale serve`（不同於 `tailscale funnel`）只在 tailnet 內提供，憑證由 Tailscale 提供。Caddy 在這裡不需要自己的憑證，因為它只監聽 loopback。

要復原：執行 `tailscale serve --https=8446 off`，再把這段設定從 Caddyfile 拿掉。

### 讓你的 Hermes 來設定

**TL;DR**：把這段貼到和你的 Hermes 的對話裡。它會檢查你的環境，依你的情況推薦三種做法之一，等你回答後才動手更改。提示詞是英文的，不論你用哪種語言對話都能用。

```text
Set up Talaria for the web beside this Hermes. Read the README at
https://github.com/0t2/hermes-talaria-web first ("Install"), then work through the steps
below. Ask me before anything that changes this machine outside Hermes, and before you
restart the gateway: a restart interrupts the chats that are running, this one included.

1. Check, and tell me what you found:
   - your Hermes version (Talaria is tested on 0.23.6 and 1.0.0), and `webapp.enabled`,
     `webapp.host`, `webapp.port` and `webapp.public_url` as they are now;
   - whether a sign-in provider is set up for Hermes. Talaria has no sign-in of its own;
   - whether you run on the host or inside a Docker container;
   - whether nginx or Caddy is already installed or running here, and what it serves;
   - whether this machine has Tailscale (`tailscale status`, `tailscale serve status`);
   - whether an older Talaria is installed as a plugin (`hermes plugins list`).

2. Recommend one way, in two or three sentences that name what you found in step 1,
   and wait for my answer:
   - A domain of my own with HTTPS: recommend it when a proxy with a certificate
     already runs here, or when I want to reach Hermes without a VPN. Ask me for the
     domain name.
   - Tailscale: Caddy on loopback and one `tailscale serve` line. Recommend it when
     this machine is on a tailnet and I only open Hermes from my own devices.
   - One computer: `http://talaria.localhost:<port>`. Recommend it when I only want to
     try it on this computer.
   Use the proxy I already have instead of installing a second one. Never suggest
   `localhost` or `127.0.0.1` as the public address: Hermes leaves sign-in off for them.

3. Once I have chosen:
   - clone the repository to a folder you tell me, or use the clone I name;
   - set `webapp.enabled` and `webapp.public_url`, and restart the gateway when I say so;
   - show me the proxy configuration before you apply it. Add to an existing
     configuration; do not replace it. Pick ports that are free, and leave what
     `tailscale serve status` already lists alone;
   - if you are inside a container and cannot do these on the host, give me the
     commands and the configuration filled in for this machine, point out the
     "Hermes in Docker" note in the README, and wait until I say they ran.

4. Check through the public address: `/talaria/` returns the page and `/api/health`
   answers. Tell me what each returned.

5. Finish with the address to open, and say that the first visit goes to Hermes's
   sign-in page. If an older Talaria plugin is installed, offer to remove it with
   `hermes plugins remove talaria`.
```

### 新對話從哪個資料夾開始

新對話，以及「檔案」分頁一打開時，都從設定檔 `config.yaml` 裡 `terminal.cwd` 指定的資料夾開始。預設設定檔的是 `~/.hermes/config.yaml`，其他設定檔的是 `~/.hermes/profiles/<名稱>/config.yaml`。把它改成一個存在的完整路徑，例如 `cwd: /Users/you/hermes`，再重新啟動閘道。

寫成 `cwd: .` 或沒設定時，預設設定檔從你的家目錄開始，其他設定檔從各自的設定檔資料夾開始。已經存在的對話會留在原本的資料夾。

「檔案」分頁會在這個瀏覽器裡記住你上次看的資料夾；預設資料夾改變時，會改從新的預設開始。

## 它在你的主機上會做什麼

- 它在你的瀏覽器裡執行。它不是 Hermes 外掛：不會在 Hermes 裡安裝任何東西，agent 不會多出任何工具、hook 或 middleware，Hermes 程序裡也不會執行任何東西。
- 它只跟載入它的那個網址溝通，透過閘道自己的 REST 路由和連線，以你的身分登入。不會從其他網站載入任何東西，也不傳送任何使用數據。唯一的例外是你自己指定的字型：在設定裡打開「從 Google Fonts 載入字型」之後（預設關閉），每次開啟頁面時，瀏覽器會從 Google 下載這個字型的樣式表和字型檔。
- 附件、預覽、「檔案」分頁和私人收件匣可存取的檔案都由 Hermes 決定。瀏覽器在 IndexedDB 保存配對金鑰，在本機解密收件匣內容。
- 只有在你從「檔案」分頁開啟終端機時，它才會透過 Webapp 自己的終端機連線在 Hermes 主機上開啟 shell。shell 以執行 Hermes 的使用者身分、用該使用者的權限執行。關閉終端機會結束 shell；沒有視窗的 shell（重新載入、連線中斷）會在 15 分鐘後由 Hermes 結束。
- 它會在這個瀏覽器的 local storage 存幾項設定（主題、文字大小、字型、上次的對話和分頁、專注模式、「檔案」分頁的資料夾、通知）。登入狀態仍由 Hermes 管理。
- agent 執行的指令需要 `sudo` 時，Talaria 會列出那條指令並詢問主機的密碼，也可以略過這個請求。密碼只送到你的 Hermes 伺服器，伺服器重新啟動前會保留；Talaria 不保存。想讓 agent 不經詢問就使用 `sudo`，請在 Hermes 主目錄的 `.env`（`~/.hermes/.env`）加上 `SUDO_PASSWORD`，再重新啟動閘道。
- 瀏覽器通知預設關閉，要你自己開啟。
- 只有在你語音輸入時才會開啟麥克風：要先按下麥克風按鈕並在瀏覽器裡允許。錄音會交給 Hermes 轉成文字，不會留在瀏覽器裡。

## 從原始碼建置

需要 Node.js 20 以上。原始碼在 `web/`，repo 根目錄的 `site/` 就是反向代理提供的內容。

```sh
cd web
npm install
npm run build      # 輸出到 ../site/
npm test           # 單元測試：用 esbuild 打包 test/*.test.ts，再以 node --test 執行
npm run typecheck
```

`site/` 會一起 commit，所以每次修改都要重新建置。`app.js` 包含 app 本身：React、所有語言、樣式表、highlight.js，以及「設定 → 關於」裡列出的套件授權（包括 Mermaid 的）。Mermaid 有好幾 MB，而大部分回覆沒有圖表，所以它另外建置到 `mermaid/`，依圖表種類拆成 ES 模組，只有回覆裡有圖表時 `app.js` 才會載入。繪製 Hermes 主機終端機的 xterm.js 也以同樣方式連同樣式表建置到 `terminal/`，只在開啟終端機時載入。回覆中首次出現公式時，瀏覽器才會從 `math/math.js` 一次載入 KaTeX 和內嵌字型。

## 專案狀態

Talaria 網頁版跟著 Android App 走：移植相同的功能，也遵守相同的 Hermes 溝通規則，這些都寫在 Android repo 的[功能說明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)與 [API 說明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)裡。

## 致謝

Talaria 的靈感來自 kaishi00 的 iOS 客戶端 [hermes-conduit](https://github.com/kaishi00/hermes-conduit)。它是獨立的專案，對照 Hermes 原生 API 從零實作：沒有共用 hermes-conduit 的程式碼，也不相容 Conduit 的外掛和通訊協定。名稱取自 Hermes 的飛翼涼鞋。[Hermes Agent](https://github.com/NousResearch/hermes-agent) 由 Nous Research 開發。圖示來自 [Phosphor Icons](https://phosphoricons.com)。

## 授權

與 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 相同，採用 [MIT](../LICENSE) 授權。內含的第三方套件保留各自的授權，列在「設定 → 關於 → 開源授權」。
