<div align="center">

<img src="docs/images/icon.svg" width="72" height="72" alt="">

# Talaria for the web

**Your Hermes Agent, in a browser tab**

A web app for [Hermes Agent](https://github.com/NousResearch/hermes-agent), served at the same address as your Hermes gateway.<br>
Two static files and no server of its own: it talks to the gateway you already run.

<a href="README.md"><kbd>&nbsp;<b>English</b>&nbsp;</kbd></a>
<a href="docs/README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="docs/README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="docs/README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="docs/README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="docs/README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="docs/README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="docs/README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="docs/README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="docs/README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[Install](#install) · [Changelog](CHANGELOG.md) · [Talaria for Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

<br>

**TL;DR**

- The chats, bots, group chats, files, schedules and boards of the [Talaria](https://github.com/0t2/hermes-talaria-android) Android app, in your browser.
- It is a static page beside the Hermes gateway: it uses Hermes's own sign-in and talks only to your own Hermes.
- It is not a Hermes plugin. Nothing is installed into Hermes, and the agent gets no tools or hooks.

> [!NOTE]
> Talaria is an unofficial client. It is not made, endorsed or supported by Nous Research.

<p align="center">
  <img src="docs/images/screenshots/chat.png" width="100%" alt="A Talaria chat with a reply that has a table">
</p>
<p align="center">
  <img src="docs/images/screenshots/group.png" width="49%" alt="A group chat with three bots">
  <img src="docs/images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="docs/images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="docs/images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Features

### Chat

- Replies stream in with Markdown, thinking and tool calls. Stop a reply, or send a message while one runs: queue it or steer the agent.
- Approve tool calls (once, for the chat, always, or deny), answer the agent's questions, and give it a key when it asks. Talaria never asks for your administrator password: when the agent wants one, it shows the command so you can run it in a terminal yourself, or skip it.
- Code blocks with syntax colours, formulas (KaTeX), and files the agent points to, previewed in the reply. Mermaid diagrams show as their source.
- Pictures and files in both directions, dropped or pasted. Slash commands, reactions, branching from any reply, usage and context compression.
- Pick the model, thinking level and speed for each chat.
- The chat list shows which chats are replying, waiting for you or unread. Chats are searchable, can be pinned, renamed and archived, and are grouped by project.
- Start a chat in a project or any folder on the Hermes host.

### Bots and groups

- Every Hermes profile is a bot with its own chats, model and capabilities.
- Group chats: rooms of two to six bots that Hermes runs itself. Talk to all of them or to one by `@name`.
- Focus mode: one bot or room at a time, with everything else a click away.

### Your Hermes host

- Browse, preview, edit, upload and download files on the computer Hermes runs on.
- Scheduled tasks: create, edit, pause and run. Their reports collect in an inbox you can read like mail.
- Kanban boards: tasks, assignees, comments and the workers on them.
- Skills, the skill hub, tools, MCP servers, providers and models for each profile, and new bots.
- The gateway's state, usage over recent days, and the plugins installed in Hermes.

### In the browser

- Light and dark themes that meet WCAG AA contrast, or follow the system.
- Browser notifications when a reply finishes, something needs your answer or a scheduled job delivers its report while the tab is in the background. The Jobs tab and the browser tab's title count unread reports.
- Keyboard shortcuts: ⌘K (Ctrl+K) to search chats, ⇧⌘O (Ctrl+Shift+O) for a new chat.
- A layout for phones as well as wide screens.
- In ten languages, the same as the Android app: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch and Italiano. It follows the browser's languages, or the one you pick in Settings.

## Install

Talaria is two files, `site/index.html` and `site/app.js`. A reverse proxy serves them under `/talaria/` and passes every other request, WebSocket included, to the Hermes gateway. The browser then sees Talaria and Hermes at one address, so Hermes's sign-in covers both.

You need:

- Hermes 0.23.6 or later, with the gateway serving the Webapp: `hermes config set webapp.enabled true`.
- A sign-in provider for Hermes. Talaria has no sign-in of its own and sends you to Hermes's sign-in page. See [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) in the Hermes documentation.
- A reverse proxy you run on the Hermes host or next to it, such as nginx or Caddy.

> [!IMPORTANT]
> Talaria no longer installs with `hermes plugins install`, and it no longer runs in a dashboard started with `hermes dashboard`. If you installed an earlier version, remove it with `hermes plugins remove talaria`.

### 1. Get the files

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

The examples below assume the clone is at `/srv/hermes-talaria-web`. `site/` is committed, so there is nothing to build.

### 2. Tell Hermes its public address

Set the address your browser will open, then restart the gateway:

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

The gateway keeps listening on `127.0.0.1:9120` (`webapp.host` and `webapp.port`). `webapp.public_url` turns sign-in on and tells Hermes where to return after it.

The address cannot be `localhost` or `127.0.0.1`: with one of those Hermes leaves browser sign-in off, and Talaria cannot sign in. To try everything on one computer, use a name such as `http://talaria.localhost:8080`, which browsers resolve to the same computer.

### 3. Set up the reverse proxy

**nginx**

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
    }
}
```

**Caddy**

```caddyfile
hermes.example.com {
    redir /talaria /talaria/
    handle_path /talaria/* {
        root * /srv/hermes-talaria-web/site
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

Any other proxy works the same way: `/talaria/` is a folder of static files, and everything else goes to the gateway with WebSocket upgrades allowed. Keep the gateway's port closed to other machines; only the proxy should reach it.

**Hermes in Docker.** A gateway that listens on `127.0.0.1` inside its container cannot be reached from another container. Run the proxy in the Hermes container's network (`--network container:<name>`, or `network_mode: "container:<name>"` in Compose) and publish the proxy's port on the Hermes container.

### 4. Open it

Go to `https://hermes.example.com/talaria/`. The first visit sends you to Hermes's sign-in page and brings you back. The Hermes Webapp stays at `https://hermes.example.com/`; the bot switcher at the bottom left of Talaria links to it.

To update, run `git pull` in the clone and reload the page.

### Where new chats start

New chats, and the Files tab when it opens, start in the folder set by `terminal.cwd` in the profile's `config.yaml`. That file is `~/.hermes/config.yaml` for the default profile and `~/.hermes/profiles/<name>/config.yaml` for the others. Set it to a full path that exists, such as `cwd: /Users/you/hermes`, then restart the gateway.

With `cwd: .` or no setting, the default profile starts in your home folder and the other profiles start in their own profile folder. Chats you already have keep their folder.

The Files tab reopens the folder you last looked at in this browser. When the default folder changes, it starts from the new default instead.

## What it does on your host

- It runs in your browser. It is not a Hermes plugin: nothing is installed into Hermes, the agent gets no tools, hooks or middleware, and nothing runs in the Hermes process.
- It talks only to the address it is loaded from, through the gateway's own REST routes and socket, signed in as you. It loads nothing from other sites and sends no telemetry.
- It reads and writes files on the Hermes host only when you use the Files tab or attach a file, through the gateway's file routes, which decide what may be reached.
- It keeps a few settings in this browser's local storage (theme, the last chat and tab, focus mode, the Files tab's folder, notifications). Sign-in stays with Hermes.
- It never asks for your administrator password. When the agent needs one for a command, Talaria shows the command and lets you skip the request; you run the command yourself if you want it. To let the agent use `sudo` on its own, give the password to Hermes instead: add `SUDO_PASSWORD` to the `.env` in your Hermes home (`~/.hermes/.env`) and restart the gateway. Hermes then uses it without asking, and it never passes through the browser.
- Browser notifications are off until you turn them on.

## Build from source

You need Node.js 20 or later. The source is in `web/`; `site/` at the repository root is what the reverse proxy serves.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` is committed, so a build is part of every change. `app.js` holds everything: React, every language, the stylesheet, KaTeX with its fonts, highlight.js and the licences of the bundled packages that Settings → About shows.

## Status

Talaria for the web follows the Android app: it ports the same features and the same rules for talking to Hermes, which the Android repository's [feature notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) and [API notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) describe.

## Acknowledgements

Talaria is inspired by [hermes-conduit](https://github.com/kaishi00/hermes-conduit), the iOS client by kaishi00, and built from scratch against the native Hermes API. It is named after the winged sandals of Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) is by Nous Research. Icons are [Phosphor Icons](https://phosphoricons.com).

## License

[MIT](LICENSE), as [hermes-conduit](https://github.com/kaishi00/hermes-conduit) is. The bundled third-party packages keep their own licences, listed under Settings → About → Open-source licences.
