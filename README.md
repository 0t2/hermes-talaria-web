<div align="center">

<img src="docs/images/icon.svg" width="72" height="72" alt="">

# Talaria for the web

**Your Hermes Agent, in a browser tab**

A web app for [Hermes Agent](https://github.com/NousResearch/hermes-agent), served at the same address as your Hermes gateway.<br>
A few static files and no server of its own: it talks to the gateway you already run.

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
  <img src="docs/images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="docs/images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="docs/images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="docs/images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Features

### Chat

- Replies stream in with Markdown, thinking and tool calls. Stop a reply, or send a message while one runs: queue it or steer the agent.
- Approve tool calls (once, for the chat, always, or deny), answer the agent's questions, and give it a key when it asks.
- Use `/env MY_API_KEY` in chat to open the profile’s `.env` form. Enter the value only in the masked field or pick it from Private inbox.
- In Inbox, select Private at the top right. Pair offline with [Talaria CLI](https://github.com/0t2/talaria-cli#install) on your Mac to receive encrypted text and files outside chat.
- Code blocks with syntax colours, formulas (KaTeX), and files the agent points to, previewed in the reply. Mermaid diagrams are drawn once the reply is complete.
- Pictures and files in both directions, dropped or pasted. Slash commands, reactions, branching from any reply, usage and context compression.
- Dictate a message with the microphone, and have a reply read aloud, through Hermes's own speech-to-text and text-to-speech. Words appear as you speak when the bot's provider can stream them.
- Pick the model, thinking level and speed for each chat.
- The chat list shows which chats are replying, waiting for you or unread. Chats are searchable, can be pinned, renamed and archived, and are grouped by project.
- Start a chat in a project or any folder on the Hermes host.

### Bots and groups

- Every Hermes profile is a bot with its own chats, model and capabilities.
- Group chats: rooms of two to six bots that Hermes runs itself. Talk to all of them or to one by `@name`.
- Focus mode: one bot or room at a time, with everything else a click away.

### Your Hermes host

- Browse, preview, edit, upload and download files on the computer Hermes runs on. Audio and video play in the page and PDFs open in the browser's own viewer, in the Files tab and in chats.
- A terminal on that computer, opened from the Files tab in the folder it shows. Full-screen programs such as `top`, `vim` and `less` work in it. Closing it ends the shell.
- Scheduled tasks: create, edit, pause and run. Their reports collect in an inbox you can read like mail.
- Kanban boards: tasks, assignees, comments and the workers on them.
- A bot's screen, when Hermes runs a desktop for it: watch it, start or stop it, and take control.
- Skills, the skill hub, tools, MCP servers, providers and models for each profile, and new bots.
- The gateway's state, usage over recent days, and the plugins installed in Hermes.

### In the browser

- Light and dark themes that meet WCAG AA contrast, or follow the system.
- Browser notifications when a reply finishes, something needs your answer or a scheduled job delivers its report while the tab is in the background. Inbox brings together requests, unread chats and reports across bots. Filter by bot or mark all matching chats and reports as read.
- Keyboard shortcuts: ⌘K (Ctrl+K) to search chats, ⇧⌘O (Ctrl+Shift+O) for a new chat.
- A layout for phones as well as wide screens.
- In ten languages, the same as the Android app: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch and Italiano. It follows the browser's languages, or the one you pick in Settings.

## Install

**TL;DR:** clone this repository, tell Hermes the address your browser will open, and let a reverse proxy serve `site/` under `/talaria/` in front of the gateway. Or give [the prompt below](#let-your-hermes-set-it-up) to your Hermes: it looks at your setup and suggests which of the three ways fits.

| | TL;DR | Choose it when |
|---|---|---|
| **A domain of your own** | nginx or Caddy with a certificate, as in [step 3](#3-set-up-the-reverse-proxy). | You already run a proxy with HTTPS on this host, or want to reach Hermes without a VPN. |
| **[Tailscale](#example-caddy-behind-tailscale-serve)** | Caddy on loopback, and one `tailscale serve` line for HTTPS. No certificate to manage, no port opened. | The Hermes host is on a tailnet and you open it from your own devices only. |
| **One computer** | A name such as `http://talaria.localhost:8080`, no HTTPS. | You want to try it on the computer Hermes runs on. |

Talaria is the folder `site/`: `index.html`, `app.js`, `inbox/` (loaded when you open Private inbox), `math/` (loaded on the first formula), `mermaid/`, which the browser fetches from only when a reply has a diagram, and `terminal/`, fetched only when you open a terminal. A reverse proxy serves the folder under `/talaria/` and passes every other request, WebSocket included, to the Hermes gateway. The browser then sees Talaria and Hermes at one address, so Hermes's sign-in covers both.

You need:

- Talaria supports and is tested on Hermes 0.23.6 and 1.0.0. Enable the gateway Webapp with `hermes config set webapp.enabled true`. Stop ends the reply; queued messages are sent next, from Hermes's gateway queue or, on servers without one, from the page.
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

<a name="hermes-connection"></a>

### 3. Set up the reverse proxy

**nginx**

Compression reduces the JavaScript download on first visits and after updates.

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
        add_header Cache-Control no-cache;
        add_header Content-Security-Policy "frame-ancestors 'none'";
        add_header X-Content-Type-Options nosniff;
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
        header Cache-Control no-cache
        header Content-Security-Policy "frame-ancestors 'none'"
        header X-Content-Type-Options nosniff
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

Any other proxy works the same way: `/talaria/` is a folder of static files, sub-folders included, and everything else goes to the gateway with WebSocket upgrades allowed. Serve `.js` files with a JavaScript `Content-Type`, such as `text/javascript`, as nginx's standard `mime.types` and Caddy do: browsers do not run a module script of another type. The three headers on `/talaria/` do this: `Cache-Control: no-cache` makes the browser ask whether the files changed, so an update shows on the next reload; `frame-ancestors 'none'` keeps other sites from showing Talaria inside a frame; `nosniff` keeps the browser from guessing a file's type. The page carries one more policy itself, `frame-src blob:`, so that the preview of a page an agent wrote cannot take its frame to another address; `blob:` is an address made in the browser, which lets a PDF read from Hermes show in the browser's own viewer. Do not add a `script-src` policy: the previews of pages an agent wrote run inside frames that would inherit it and stop working. Keep the gateway's port closed to other machines; only the proxy should reach it.

**Hermes in Docker.** A gateway that listens on `127.0.0.1` inside its container cannot be reached from another container. Run the proxy in the Hermes container's network (`--network container:<name>`, or `network_mode: "container:<name>"` in Compose) and publish the proxy's port on the Hermes container.

### 4. Open it

Go to `https://hermes.example.com/talaria/`. The first visit sends you to Hermes's sign-in page and brings you back. The Hermes Webapp stays at `https://hermes.example.com/`; the bot switcher at the bottom left of Talaria links to it.

To update, run `git pull` in the clone and reload the page.

### If it doesn't work

| What you see | What to check |
|---|---|
| `/talaria/` is blank or returns 404 | Steps 1 and 3. Serve the whole `site/` folder at `/talaria/`, with a JavaScript content type for `app.js`. |
| Sign-in never appears or keeps starting over | Step 2. Check the sign-in provider and set `webapp.public_url` to the browser's address including the port, without `/talaria/`. Restart the gateway after a change. |
| “Not connected to Hermes” or a 404 in the chat list on older builds | [Step 3](#hermes-connection). Check that `webapp.enabled` is true and the proxy forwards `/api/` to the gateway. Check `/api/health` at the same address, then choose **Retry**. |
| The chat list loads but replies never stream | [Step 3](#hermes-connection). Make sure the proxy allows WebSocket upgrades on `/api/ws`. |

Still stuck? **Settings → General → About** opens a [bug report](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) with the Talaria version filled in.

### Example: Caddy behind tailscale serve

**TL;DR:** Caddy listens on loopback and does the `/talaria/` split; `tailscale serve` gives it HTTPS inside your tailnet. Four commands and one small file.

This is a setup Talaria is used with: Hermes installed directly on a Mac, Caddy from Homebrew, and the browser on another device of the same tailnet. Replace `<machine>.<tailnet>.ts.net` with the machine's tailnet name (`tailscale status` shows it), `8446` with any HTTPS port `tailscale serve status` does not list yet, and `9130` with any free local port.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

The Caddyfile (`/opt/homebrew/etc/Caddyfile` with Homebrew, `/etc/caddy/Caddyfile` on most Linux systems):

```caddyfile
:9130 {
    bind 127.0.0.1
    redir /talaria /talaria/
    handle_path /talaria/* {
        encode zstd gzip
        root * /srv/hermes-talaria-web/site
        header Cache-Control no-cache
        header Content-Security-Policy "frame-ancestors 'none'"
        header X-Content-Type-Options nosniff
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

Then open `https://<machine>.<tailnet>.ts.net:8446/talaria/` on any device of the tailnet. `tailscale serve` (unlike `tailscale funnel`) stays inside the tailnet, and Tailscale provides the certificate. Caddy needs none of its own here, because it only listens on loopback.

To undo it: `tailscale serve --https=8446 off`, and take the block out of the Caddyfile.

### Let your Hermes set it up

**TL;DR:** paste this into a chat with your Hermes. It checks your setup, recommends one of the three ways for your environment, and waits for your answer before it changes anything.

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

### Where new chats start

New chats, and the Files tab when it opens, start in the folder set by `terminal.cwd` in the profile's `config.yaml`. That file is `~/.hermes/config.yaml` for the default profile and `~/.hermes/profiles/<name>/config.yaml` for the others. Set it to a full path that exists, such as `cwd: /Users/you/hermes`, then restart the gateway.

With `cwd: .` or no setting, the default profile starts in your home folder and the other profiles start in their own profile folder. Chats you already have keep their folder.

The Files tab reopens the folder you last looked at in this browser. When the default folder changes, it starts from the new default instead.

## What it does on your host

- It runs in your browser. It is not a Hermes plugin: nothing is installed into Hermes, the agent gets no tools, hooks or middleware, and nothing runs in the Hermes process.
- It talks only to the address it is loaded from, through the gateway's own REST routes and socket, signed in as you. It loads nothing from other sites and sends no telemetry. The one exception is a font you ask for: while "Load a font from Google Fonts" is on in Settings (it is off by default), the browser downloads that font's stylesheet and font files from Google each time the page opens.
- Hermes controls file access for attachments, previews, the Files tab and Private inbox. The browser stores the pairing key in IndexedDB and decrypts inbox items locally.
- It opens a shell on the Hermes host only when you open a terminal in the Files tab, through the Webapp's own terminal socket. The shell runs as the user Hermes runs as, with that user's rights. Closing the terminal ends it; a shell left without a window (a reload, a lost connection) is ended by Hermes after 15 minutes.
- It keeps a few settings in this browser's local storage (theme, text size, font, the last chat and tab, focus mode, the Files tab's folder, notifications). Sign-in stays with Hermes.
- When a command the agent runs needs `sudo`, Talaria shows the command and asks for the host's password, or lets you skip the request. The password goes only to your Hermes server, which keeps it until it restarts; Talaria does not store it. To let the agent use `sudo` without asking, add `SUDO_PASSWORD` to the `.env` in your Hermes home (`~/.hermes/.env`) and restart the gateway.
- Browser notifications are off until you turn them on.
- It opens the microphone only while you dictate, after you press the microphone button and allow it in the browser. The recording goes to Hermes to be turned into words and is not kept in the browser.

## Build from source

You need Node.js 20 or later. The source is in `web/`; `site/` at the repository root is what the reverse proxy serves.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` is committed, so a build is part of every change. `app.js` holds the app: React, every language, the stylesheet, highlight.js and the licences that Settings → About shows, Mermaid's included. Mermaid is built separately into `mermaid/`, as ES modules split per kind of diagram, because it is several megabytes and most replies have no diagram; `app.js` loads it only when a reply has one. xterm.js, which draws the terminal on the Hermes host, is built the same way into `terminal/`, with its stylesheet, and loaded only when a terminal opens. KaTeX and its embedded fonts load together from `math/math.js` when a reply first contains a formula.

## Status

Talaria for the web follows the Android app: it ports the same features and the same rules for talking to Hermes, which the Android repository's [feature notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) and [API notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) describe.

## Acknowledgements

Talaria is inspired by [hermes-conduit](https://github.com/kaishi00/hermes-conduit), the iOS client by kaishi00. It is a separate project, built from scratch against the native Hermes API: it shares no code with hermes-conduit and is not compatible with the Conduit plugin or its protocol. It is named after the winged sandals of Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) is by Nous Research. Icons are [Phosphor Icons](https://phosphoricons.com).

## License

[MIT](LICENSE), as [hermes-conduit](https://github.com/kaishi00/hermes-conduit) is. The bundled third-party packages keep their own licences, listed under Settings → About → Open-source licences.
