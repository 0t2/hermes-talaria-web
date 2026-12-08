<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 网页版

**你的 Hermes Agent，就在控制台的一个标签页里**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 自带控制台的插件，在内置聊天旁边加上一个 Talaria 标签页。<br>
无需额外部署服务器：它直接运行在你已有的控制台里。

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
- 它是控制台的插件：沿用控制台的登录，只和你自己的 Hermes 通信。
- 不会给 agent 添加任何工具或 hook。

> [!NOTE]
> Talaria 是非官方客户端，并非由 Nous Research 开发、认可或提供支持。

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

### 对话

- 回复以流式呈现，支持 Markdown、思考过程和工具调用。可以停止回复，也能在回复进行中发送消息：排队等待，或引导 agent。
- 审批工具调用（允许一次、这个对话都允许、一律允许或拒绝），回答 agent 的提问，并在它需要时提供密钥。Talaria 从不索要你的管理员密码：agent 需要时，它会列出那条命令，让你自己在终端中运行，或跳过这个请求。
- 代码块带语法高亮，支持公式（KaTeX），agent 提到的文件直接在回复中预览。Mermaid 图表会显示为源代码。
- 双向收发图片和文件，支持拖放或粘贴。支持斜杠命令、表情回应、从任意一条回复分支，以及用量查看和上下文压缩。
- 每个对话可以单独选择模型、思考程度和速度。
- 对话列表会标出哪些对话正在回复、需要你处理或未读。对话可以搜索，也能置顶、重命名、归档，并按项目分组。
- 可以在某个项目或 Hermes 主机上的任意文件夹中开始对话。

### 机器人与群聊

- 每个 Hermes 配置文件都是一个机器人，各自拥有对话、模型和能力。
- 群聊：由 Hermes 自己运行、容纳二到六个机器人的聊天室。可以对所有机器人说话，也能用 `@名称` 单独找其中一个。
- 专注模式：一次只看一个机器人或群聊，其他功能点一下就到。

### 你的 Hermes 主机

- 在运行 Hermes 的电脑上浏览、预览、编辑、上传和下载文件。
- 定时任务：创建、编辑、暂停和运行。它们的报告会汇集到收件箱，可以像邮件一样阅读。
- Kanban 看板：任务、负责人、留言，以及正在处理任务的工作者。
- 每个配置文件的技能、技能市集、工具、MCP 服务器、模型提供商和模型，也可以新建机器人。
- Gateway 状态、最近几天的用量，以及控制台的插件。

### 浏览器

- 浅色和深色主题均符合 WCAG AA 对比度标准，也可以跟随系统。
- 标签页在后台时，回复完成、有事需要你回答或定时任务送达结果，会弹出浏览器通知。由 Hermes gateway 提供的控制台上，“定时任务”标签和浏览器标签页的标题还会显示未读结果的数量；用 `hermes dashboard` 启动的控制台没有这个数量。
- 键盘快捷键：⌘K（Ctrl+K）搜索对话，⇧⌘O（Ctrl+Shift+O）新建对话。
- 手机和宽屏都有相应的布局。
- 支持十种语言，与 Android 应用相同：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch 和 Italiano。默认跟随浏览器的语言，也可以在设置中自行选择。

## 安装

你需要 Hermes 0.23.4 或更高版本，以及一个可以登录的控制台（`hermes dashboard`）。

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

然后刷新控制台页面，侧边栏的 Chat 后面就会出现 Talaria，无需重启控制台。Hermes 会提示这个插件不在它的目录中，扫描后再安装。Hermes 会把它保存为 Git checkout，因此 `hermes plugins check-updates` 和控制台的 Plugins 页面都能知道是否有新版本。更新时运行 `hermes plugins update talaria`，然后刷新页面。

### 通过复制安装

如果 Hermes 主机无法访问 GitHub，可以改为复制构建好的文件：

1. 把插件复制到 Hermes 主目录的 `plugins/talaria/` 文件夹，保持 `dashboard/` 文件夹的结构不变。Hermes 主目录是 `~/.hermes`，设置了 `$HERMES_HOME` 时以它为准（Docker 镜像中是 `/opt/data`）。在本仓库的克隆中运行：

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. 启用：在控制台中打开 Plugins，在 talaria 上点 Enable，或运行 `hermes plugins enable talaria`。
3. 刷新控制台页面，侧边栏的 Chat 后面就会出现 Talaria。无需重启控制台。

更新时重新执行第 1 步即可。它会整体替换 `dashboard/dist/`：`dist/index.js` 是一个小型加载器，会从 `dist/app/` 导入应用，再从 `dist/app/locales/` 导入你的语言；代码块（chunk）的文件名每次构建都会变化，留着旧文件只会越积越多。

### 新对话从哪里开始

新对话，以及“文件”标签页打开时，都从配置文件的 `config.yaml` 中 `terminal.cwd` 指定的文件夹开始。默认配置文件对应 `~/.hermes/config.yaml`，其他配置文件对应 `~/.hermes/profiles/<name>/config.yaml`。把它设为一个存在的完整路径，例如 `cwd: /Users/you/hermes`，然后重启控制台。

在哪个文件夹中运行 `hermes dashboard` 并不影响这一点，因为控制台会直接读取这项设置。设为 `cwd: .` 或未设置时，默认配置文件从你的主文件夹开始，其他配置文件从各自的配置文件夹开始。已有的对话保留原来的文件夹。

“文件”标签页会重新打开你在这个浏览器中上次查看的文件夹。默认文件夹改变后，会改从新的默认文件夹开始。

## 它在你的主机上做什么

- 它运行在你的浏览器里、控制台页面之中。`__init__.py` 不注册任何东西：agent 不会多出任何工具、hook 或 middleware，Hermes 进程里也不会运行任何东西。
- 它只和加载它的控制台通信，通过控制台自己的 REST 路由和 gateway 套接字，以你的身份登录。它不会从其他网站加载任何内容，也不发送任何遥测数据。
- 只有在你使用“文件”标签页或附加文件时，它才会通过控制台的文件路由读写 Hermes 主机上的文件，能访问到哪里由这些路由决定。
- 它会在这个浏览器的 local storage 中保存几项设置（主题、上次的对话和标签页、专注模式、“文件”标签页的文件夹、通知）。登录状态仍由控制台管理。
- 它从不索要你的管理员密码。agent 运行某条命令需要密码时，Talaria 会列出那条命令，让你跳过这个请求；如果需要，请自己运行这条命令。想让 agent 自行使用 `sudo`，请把密码交给 Hermes：在 Hermes 主目录的 `.env`（`~/.hermes/.env`）中添加 `SUDO_PASSWORD`，然后重启控制台。之后 Hermes 会直接使用它而不再询问，密码也不会经过浏览器。
- 浏览器通知默认关闭，需要你自己开启。

`hermes plugins validate` 可以通过，其安全扫描也判定这个插件是安全的。

## 从源码构建

需要 Node.js 20 或更高版本。源码在 `web/` 中；仓库根目录就是 Hermes 安装的插件本身。

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` 会一起提交，因此每次修改都包含一次构建。构建时还会生成 `dashboard/dist/licenses.json`，即“设置 → 关于”中显示的内置软件包许可证。`package.json` 放在 `web/` 而不是根目录，这样 Hermes 安装插件时就不会提示安装 Node 软件包。

## 项目状态

Talaria 网页版跟随 Android 应用：移植相同的功能，也遵循相同的 Hermes 通信规则，这些都写在 Android 仓库的[功能说明](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)和 [API 笔记](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)中。

## 致谢

Talaria 参考 kaishi00 开发的 iOS 客户端 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 设计，并对照 Hermes 原生 API 从零实现。名字取自 Hermes 脚上那双带翅膀的凉鞋。[Hermes Agent](https://github.com/NousResearch/hermes-agent) 由 Nous Research 开发。图标来自 [Phosphor Icons](https://phosphoricons.com)。

## 许可证

采用 [MIT](../LICENSE) 许可证，与 [hermes-conduit](https://github.com/kaishi00/hermes-conduit) 相同。内置的第三方软件包沿用各自的许可证，列于标签页中的“设置 → 关于 → 开源许可”。
