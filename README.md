<div align="center">

<img src="docs/images/icon.svg" width="72" height="72" alt="">

# Talaria for the web

**Your Hermes Agent, in a dashboard tab**

A plugin for the dashboard that ships with [Hermes Agent](https://github.com/NousResearch/hermes-agent). It adds a Talaria tab next to the built-in chat.<br>
No extra server: it runs inside the dashboard you already have.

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
- It is a dashboard plugin: it uses the dashboard's sign-in and talks only to your own Hermes.
- It adds no tools or hooks to the agent.

> [!NOTE]
> Talaria is an unofficial client. It is not made, endorsed or supported by Nous Research.

<p align="center">
  <img src="docs/images/screenshots/chat.png" width="100%" alt="The Talaria tab in the Hermes dashboard, with a reply that has a table">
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
- The gateway's state, usage over recent days, and the dashboard's plugins.

### In the browser

- Light and dark themes that meet WCAG AA contrast, or follow the system.
- Browser notifications when a reply finishes, something needs your answer or a scheduled job delivers its report while the tab is in the background. Where the Hermes gateway serves the dashboard, the Jobs tab and the browser tab's title also count unread reports; a dashboard started with `hermes dashboard` keeps no such count.
- Keyboard shortcuts: ⌘K (Ctrl+K) to search chats, ⇧⌘O (Ctrl+Shift+O) for a new chat.
- A layout for phones as well as wide screens.
- In ten languages, the same as the Android app: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch and Italiano. It follows the browser's languages, or the one you pick in Settings.

## Install

You need Hermes 0.23.4 or later and a dashboard (`hermes dashboard`) you can sign in to.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Then reload the dashboard page. Talaria appears in the sidebar after Chat; the dashboard does not need a restart. Hermes notes that the plugin is not from its catalog, scans it, and installs it. Hermes keeps it as a Git checkout, so `hermes plugins check-updates` and the dashboard's Plugins page can tell when a new version is out. To update, run `hermes plugins update talaria` and reload the page.

### Install by copying

Where the Hermes host cannot reach GitHub, copy a build instead:

1. Copy the plugin into your Hermes home's `plugins/talaria/` folder, keeping the `dashboard/` folder as it is. The Hermes home is `~/.hermes`, or `$HERMES_HOME` when that is set (`/opt/data` in the Docker image). From a clone of this repository:

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Enable it: in the dashboard, open Plugins and press Enable on talaria, or run `hermes plugins enable talaria`.
3. Reload the dashboard page. Talaria appears in the sidebar after Chat. The dashboard does not need a restart.

To update, run step 1 again. It replaces `dashboard/dist/` as a whole: `dist/index.js` is a small loader that imports the app from `dist/app/` and the words for your language from `dist/app/locales/`, and chunk names change with every build, so old ones left there pile up.

### Where new chats start

New chats, and the Files tab when it opens, start in the folder set by `terminal.cwd` in the profile's `config.yaml`. That file is `~/.hermes/config.yaml` for the default profile and `~/.hermes/profiles/<name>/config.yaml` for the others. Set it to a full path that exists, such as `cwd: /Users/you/hermes`, then restart the dashboard.

The folder you start `hermes dashboard` from does not decide this, because the dashboard reads the setting directly. With `cwd: .` or no setting, the default profile starts in your home folder and the other profiles start in their own profile folder. Chats you already have keep their folder.

The Files tab reopens the folder you last looked at in this browser. When the default folder changes, it starts from the new default instead.

## What it does on your host

- It runs in your browser, inside the dashboard page. `__init__.py` registers nothing: the agent gets no tools, hooks or middleware, and nothing runs in the Hermes process.
- It talks only to the dashboard it is loaded from, through the dashboard's own REST routes and gateway socket, signed in as you. It loads nothing from other sites and sends no telemetry.
- It reads and writes files on the Hermes host only when you use the Files tab or attach a file, through the dashboard's file routes, which decide what may be reached.
- It keeps a few settings in this browser's local storage (theme, the last chat and tab, focus mode, the Files tab's folder, notifications). Sign-in stays with the dashboard.
- It never asks for your administrator password. When the agent needs one for a command, Talaria shows the command and lets you skip the request; you run the command yourself if you want it. To let the agent use `sudo` on its own, give the password to Hermes instead: add `SUDO_PASSWORD` to the `.env` in your Hermes home (`~/.hermes/.env`) and restart the dashboard. Hermes then uses it without asking, and it never passes through the browser.
- Browser notifications are off until you turn them on.

`hermes plugins validate` passes, and its security scan finds the plugin safe.

## Build from source

You need Node.js 20 or later. The source is in `web/`; the repository root is the plugin as Hermes installs it.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` is committed, so a build is part of every change. The build also writes `dashboard/dist/licenses.json`, the licences of the bundled packages that Settings → About shows. `package.json` lives in `web/` rather than the root, so Hermes does not offer to install Node packages when it installs the plugin.

## Status

Talaria for the web follows the Android app: it ports the same features and the same rules for talking to Hermes, which the Android repository's [feature notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) and [API notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) describe.

## Acknowledgements

Talaria is inspired by [hermes-conduit](https://github.com/kaishi00/hermes-conduit), the iOS client by kaishi00, and built from scratch against the native Hermes API. It is named after the winged sandals of Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) is by Nous Research. Icons are [Phosphor Icons](https://phosphoricons.com).

## License

[MIT](LICENSE), as [hermes-conduit](https://github.com/kaishi00/hermes-conduit) is. The bundled third-party packages keep their own licences, listed under Settings → About → Open-source licences in the tab.
