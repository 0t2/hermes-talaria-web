<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 网页版

**你的 Hermes Agent，就在浏览器的一个标签页里**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 的网页应用，与你的 Hermes gateway 通过同一个地址提供。<br>
只有几个静态文件，没有自己的服务器：它直接和你已经在运行的 gateway 通信。

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;<b>简体中文</b>&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[安装](#安装) · [更新日志](../CHANGELOG.md) · [Talaria Android 版](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**一句话概括**

- 把 [Talaria](https://github.com/0t2/hermes-talaria-android) Android 应用的对话、机器人、群聊、文件、定时任务和看板搬进浏览器。
- 它是放在 Hermes gateway 旁边的静态页面：沿用 Hermes 自己的登录，只和你自己的 Hermes 通信。
- 它不是 Hermes 插件。不会往 Hermes 里安装任何东西，agent 也不会多出任何工具或 hook。

> [!NOTE]
> Talaria 是非官方客户端，并非由 Nous Research 开发、认可或提供支持。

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

### 对话

- 回复以流式呈现，支持 Markdown、思考过程和工具调用。可以停止回复，也能在回复进行中发送消息：排队等待，或引导 agent。
- 审批工具调用（允许一次、这个对话都允许、一律允许或拒绝），回答 agent 的提问，并在它需要时提供密钥。
- 在对话中输入 `/env MY_API_KEY`，打开当前配置文件的 `.env` 表单。只在隐藏内容的输入框里填写值，或从私人收件箱选取。
- 在收件箱右上角选择“私人”。通过 Mac 上的 [Talaria CLI](https://github.com/0t2/talaria-cli#install) 离线配对，即可在对话之外接收加密文本和文件。
- 代码块带语法高亮，支持公式（KaTeX），agent 提到的文件直接在回复中预览。Mermaid 图表在回复完成后画成图。
- 双向收发图片和文件，支持拖放或粘贴。支持斜杠命令、表情回应、从任意一条回复分支，以及用量查看和上下文压缩。
- 用麦克风语音输入消息，也可以让回复朗读出来，用的是 Hermes 自己的语音识别和语音合成。bot 的服务商支持流式传输时，边说边出字。
- 每个对话可以单独选择模型、思考程度和速度。
- 对话列表会标出哪些对话正在回复、需要你处理或未读。对话可以搜索，也能置顶、重命名、归档，并按项目分组。
- 可以在某个项目或 Hermes 主机上的任意文件夹中开始对话。

### 机器人与群聊

- 每个 Hermes 配置文件都是一个机器人，各自拥有对话、模型和能力。
- 群聊：由 Hermes 自己运行、容纳二到六个机器人的聊天室。可以对所有机器人说话，也能用 `@名称` 单独找其中一个。
- 专注模式：一次只看一个机器人或群聊，其他功能点一下就到。

### 你的 Hermes 主机

- 在运行 Hermes 的电脑上浏览、预览、编辑、上传和下载文件。音频和视频在页面中播放，PDF 在浏览器自带的查看器中打开，“文件”标签和对话中都可以。
- 那台电脑上的终端，从“文件”标签页在当前显示的文件夹打开。`top`、`vim`、`less` 这类全屏程序都能用。关闭它就会结束 shell。
- 定时任务：创建、编辑、暂停和运行。它们的报告会汇集到收件箱，可以像邮件一样阅读。
- Kanban 看板：任务、负责人、留言，以及正在处理任务的工作者。
- 机器人屏幕（Hermes 为机器人运行的桌面）：观看、启动或停止，也可以取得控制权。
- 每个配置文件的技能、技能市集、工具、MCP 服务器、模型提供商和模型，也可以新建机器人。
- Gateway 状态、最近几天的用量，以及 Hermes 中安装的插件。

### 浏览器

- 浅色和深色主题均符合 WCAG AA 对比度标准，也可以跟随系统。
- 标签页在后台时，回复完成、有事需要你回答或定时任务送达结果，会弹出浏览器通知。收件箱汇集所有 Bot 的待回复请求、未读对话和报告。可以按 Bot 筛选，或将符合条件的对话和报告全部标为已读。
- 键盘快捷键：⌘K（Ctrl+K）搜索对话，⇧⌘O（Ctrl+Shift+O）新建对话。
- 手机和宽屏都有相应的布局。
- 支持十种语言，与 Android 应用相同：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch 和 Italiano。默认跟随浏览器的语言，也可以在设置中自行选择。

## 安装

**TL;DR**：克隆这个仓库，告诉 Hermes 浏览器要打开的地址，再让反向代理在 gateway 前面把 `site/` 放在 `/talaria/` 下提供。或者把[下面的提示词](#让你的-hermes-来配置)交给你的 Hermes：它会查看你的环境，建议三种方式中哪一种合适。

| | TL;DR | 适用情况 |
|---|---|---|
| **自己的域名** | nginx 或 Caddy 加证书，见[第 3 步](#3-配置反向代理)。 | 这台主机上已经运行着带 HTTPS 的代理，或者想不通过 VPN 访问 Hermes。 |
| **[Tailscale](#示例caddy-配合-tailscale-serve)** | Caddy 监听 loopback，再用一行 `tailscale serve` 提供 HTTPS。无需管理证书，也无需开放端口。 | Hermes 主机在 tailnet 中，而且只从你自己的设备打开。 |
| **一台电脑** | 使用 `http://talaria.localhost:8080` 这类名称，不用 HTTPS。 | 想在运行 Hermes 的那台电脑上试用。 |

Talaria 就是 `site/` 文件夹：`index.html`、`app.js`、打开私人收件箱时才加载的 `inbox/`、首次显示公式时才加载的 `math/`、只在回复里有图表时浏览器才会去取的 `mermaid/`，以及只在打开终端时才会去取的 `terminal/`。反向代理在 `/talaria/` 下提供这个文件夹，其余请求（包括 WebSocket）全部转发给 Hermes gateway。这样浏览器看到的 Talaria 和 Hermes 在同一个地址，Hermes 的登录就同时覆盖两者。

你需要：

- Talaria 支持 Hermes 0.23.6 和 1.0.0，并在这两个版本上测试。用 `hermes config set webapp.enabled true` 启用网关的 Webapp。「停止」只结束当前回复，排队的消息会接着发送（来自网关队列；服务器没有队列时来自页面）。
- 为 Hermes 配置好登录提供方。Talaria 没有自己的登录，会把你带到 Hermes 的登录页面。参见 Hermes 文档中的 [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode)。
- 一个由你在 Hermes 主机上或它旁边运行的反向代理，例如 nginx 或 Caddy。

> [!IMPORTANT]
> Talaria 不再通过 `hermes plugins install` 安装，也不再运行在用 `hermes dashboard` 启动的控制台里。如果你安装过旧版本，请用 `hermes plugins remove talaria` 移除。

### 1. 获取文件

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

下面的示例假设克隆位于 `/srv/hermes-talaria-web`。`site/` 已经提交到仓库中，无需构建。

### 2. 告诉 Hermes 它的公开地址

设置浏览器要打开的地址，然后重启 gateway：

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

gateway 仍然监听 `127.0.0.1:9120`（`webapp.host` 和 `webapp.port`）。`webapp.public_url` 会开启登录，并告诉 Hermes 登录后返回哪里。

这个地址不能是 `localhost` 或 `127.0.0.1`：用了这两个，Hermes 就不会开启浏览器登录，Talaria 也就无法登录。如果想在同一台电脑上试用全部功能，请改用 `http://talaria.localhost:8080` 这类名称，浏览器会把它解析到本机。

<a name="hermes-connection"></a>

### 3. 配置反向代理

**nginx**

压缩可以减少首次访问和更新后的 JavaScript 下载量。

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name hermes.example.com;
    # ssl_certificate and ssl_certificate_key go here.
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

其他代理的做法也一样：`/talaria/` 是一个静态文件文件夹（包括子文件夹），其余请求全部转发给 gateway，并允许 WebSocket 升级。`.js` 文件要用 `text/javascript` 这类 JavaScript 的 `Content-Type` 提供，nginx 的标准 `mime.types` 和 Caddy 都是这样；类型不对时，浏览器不会运行模块脚本。gateway 的端口不要对其他机器开放，只让代理能访问它。

**Hermes 在 Docker 里。** gateway 如果在容器内监听 `127.0.0.1`，其他容器就访问不到它。请让代理运行在 Hermes 容器的网络里（`--network container:<name>`，Compose 中则是 `network_mode: "container:<name>"`），并在 Hermes 容器上发布代理的端口。

### 4. 打开

访问 `https://hermes.example.com/talaria/`。第一次访问会把你带到 Hermes 的登录页面，登录后再带你回来。Hermes Webapp 仍在 `https://hermes.example.com/`；Talaria 左下角的机器人切换器里有通往它的链接。

更新时，在克隆中运行 `git pull`，然后刷新页面。

### 无法使用时

| 看到的情况 | 要检查的地方 |
|---|---|
| `/talaria/` 显示空白页或返回 404 | 步骤 1、3。确保 `/talaria/` 提供完整的 `site/` 文件夹，且 `app.js` 的内容类型为 JavaScript。 |
| 没有出现登录页，或一直回到登录页 | 步骤 2。检查登录提供方，将 `webapp.public_url` 设为浏览器使用的网址，包含端口，去掉 `/talaria/`。修改后请重启网关。 |
| 显示「无法连接到 Hermes」，或旧版的对话列表出现 404 | [步骤 3](#hermes-connection)。确认 `webapp.enabled` 为 true，且代理把 `/api/` 转发给网关。在同一地址检查 `/api/health`，然后点击「**重试**」。 |
| 可以看到对话列表，但回复没有实时显示 | [步骤 3](#hermes-connection)。确认代理允许 `/api/ws` 升级为 WebSocket 连接。 |

如果仍有问题，可以从「**设置 → 通用 → 关于**」打开[问题报告表单](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml)，表单会自动填入 Talaria 版本。

### 示例：Caddy 配合 tailscale serve

**TL;DR**：Caddy 监听 loopback，负责分出 `/talaria/`；`tailscale serve` 在 tailnet 内为它提供 HTTPS。四条命令加一个小文件。

这是 Talaria 实际使用的一种配置：Hermes 直接安装在 Mac 上，Caddy 通过 Homebrew 安装，浏览器在同一个 tailnet 的另一台设备上。把 `<machine>.<tailnet>.ts.net` 换成这台机器的 tailnet 名称（`tailscale status` 会显示），把 `8446` 换成 `tailscale serve status` 尚未列出的任意 HTTPS 端口，把 `9130` 换成任意空闲的本地端口。

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Caddyfile（Homebrew 下是 `/opt/homebrew/etc/Caddyfile`，大多数 Linux 系统上是 `/etc/caddy/Caddyfile`）：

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

然后在 tailnet 中的任意设备上打开 `https://<machine>.<tailnet>.ts.net:8446/talaria/`。`tailscale serve`（不同于 `tailscale funnel`）只在 tailnet 内提供，证书由 Tailscale 提供。Caddy 在这里不需要自己的证书，因为它只监听 loopback。

要撤销：运行 `tailscale serve --https=8446 off`，再把这段配置从 Caddyfile 中删掉。

### 让你的 Hermes 来配置

**TL;DR**：把这段粘贴到和你的 Hermes 的对话里。它会检查你的环境，根据你的情况推荐三种方式之一，等你回答之后才做任何更改。提示词是英文的，无论你用哪种语言对话都能用。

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

### 新对话从哪里开始

新对话，以及“文件”标签页打开时，都从配置文件的 `config.yaml` 中 `terminal.cwd` 指定的文件夹开始。默认配置文件对应 `~/.hermes/config.yaml`，其他配置文件对应 `~/.hermes/profiles/<name>/config.yaml`。把它设为一个存在的完整路径，例如 `cwd: /Users/you/hermes`，然后重启 gateway。

设为 `cwd: .` 或未设置时，默认配置文件从你的主文件夹开始，其他配置文件从各自的配置文件夹开始。已有的对话保留原来的文件夹。

“文件”标签页会重新打开你在这个浏览器中上次查看的文件夹。默认文件夹改变后，会改从新的默认文件夹开始。

## 它在你的主机上做什么

- 它运行在你的浏览器里。它不是 Hermes 插件：不会往 Hermes 里安装任何东西，agent 不会多出任何工具、hook 或 middleware，Hermes 进程里也不会运行任何东西。
- 它只和加载它的那个地址通信，通过 gateway 自己的 REST 路由和套接字，以你的身份登录。它不会从其他网站加载任何内容，也不发送任何遥测数据。唯一的例外是你自己指定的字体：在设置里打开“从 Google Fonts 加载字体”之后（默认关闭），每次打开页面时，浏览器会从 Google 下载这个字体的样式表和字体文件。
- 附件、预览、“文件”标签页和私人收件箱的文件访问权限由 Hermes 控制。浏览器在 IndexedDB 中保存配对密钥，在本地解密收件箱内容。
- 只有在你从“文件”标签页打开终端时，它才会通过 Webapp 自己的终端套接字在 Hermes 主机上打开 shell。shell 以运行 Hermes 的用户身份、用该用户的权限运行。关闭终端会结束 shell；没有窗口的 shell（重新加载、连接中断）会在 15 分钟后由 Hermes 结束。
- 它会在这个浏览器的 local storage 中保存几项设置（主题、文字大小、字体、上次的对话和标签页、专注模式、“文件”标签页的文件夹、通知）。登录状态仍由 Hermes 管理。
- agent 运行的命令需要 `sudo` 时，Talaria 会列出那条命令并询问主机的密码，也可以跳过这个请求。密码只发送到你的 Hermes 服务器，服务器重启前会保留；Talaria 不保存。想让 agent 不经询问就使用 `sudo`，请在 Hermes 主目录的 `.env`（`~/.hermes/.env`）中添加 `SUDO_PASSWORD`，然后重启 gateway。
- 浏览器通知默认关闭，需要你自己开启。
- 只有在你语音输入时才会打开麦克风：要先按下麦克风按钮并在浏览器里允许。录音会交给 Hermes 转成文字，不会留在浏览器里。

## 从源码构建

需要 Node.js 20 或更高版本。源码在 `web/` 中；仓库根目录的 `site/` 就是反向代理提供的内容。

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` 会一起提交，因此每次修改都包含一次构建。`app.js` 包含应用本身：React、所有语言、样式表、highlight.js，以及“设置 → 关于”中显示的许可证（包括 Mermaid 的）。Mermaid 有好几 MB，而大多数回复没有图表，所以它单独构建到 `mermaid/`，按图表类型拆成 ES 模块，只有回复里有图表时 `app.js` 才会加载它。绘制 Hermes 主机终端的 xterm.js 也以同样方式连同样式表构建到 `terminal/`，只在打开终端时加载。回复中首次出现公式时，浏览器才会从 `math/math.js` 一次加载 KaTeX 和内嵌字体。

## 项目状态

Talaria 网页版跟随 Android 应用：移植相同的功能，也遵循相同的 Hermes 通信规则，这些都写在 Android 仓库的[功能说明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)和 [API 笔记](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)中。

## 致谢

Talaria 的灵感来自 kaishi00 开发的 iOS 客户端 [hermes-conduit](https://github.com/kaishi00/hermes-conduit)。它是独立的项目，对照 Hermes 原生 API 从零实现：没有共用 hermes-conduit 的代码，也不兼容 Conduit 的插件和协议。名字取自 Hermes 脚上那双带翅膀的凉鞋。[Hermes Agent](https://github.com/NousResearch/hermes-agent) 由 Nous Research 开发。图标来自 [Phosphor Icons](https://phosphoricons.com)。

## 许可证

采用 [MIT](../LICENSE) 许可证，与 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 相同。内置的第三方软件包沿用各自的许可证，列于“设置 → 关于 → 开源许可”。
