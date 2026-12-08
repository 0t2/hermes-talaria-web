# Changelog

Every change a user would notice is listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- **Talaria is now a web app of its own, served beside the Hermes gateway, and no longer a dashboard plugin.** A reverse proxy serves the two files in `site/` under `/talaria/` and passes everything else to the gateway; the README's Install section has the steps. It needs Hermes 0.23.6 or later with the Webapp on (`webapp.enabled`) and a sign-in provider. Signing in happens on Hermes's own page.
- The link at the bottom left goes to the Hermes Webapp.
- The page is two files, `index.html` and `app.js`, with every language, KaTeX and highlight.js inside.
- Deleting a bot asks for its id in the settings window itself, not in a browser prompt.

### Removed

- Installing with `hermes plugins install`, and running in a dashboard started with `hermes dashboard`. Remove an earlier install with `hermes plugins remove talaria`.

### Added

- A notification bell beside the name, on every tab. It counts what waits for you and opens a panel with two lists. **Unread**: chats that wait for your answer (of every bot shown, where the gateway serves them together), unread scheduled reports of the picked bot and of every other bot shown, unread chats of the picked bot and of every other bot shown, and group chats that moved since you last looked. A report of another bot opens by switching to that bot; a chat of another bot opens where it is. A row can be marked read, and so can all of them. **Recent**: what happened while this tab was open (a reply finished, something needed an answer, a job reported, a group chat moved), kept in this browser for thirty days: a title and where it leads, never the words of a reply or a report. The browser tab's title counts the same as the bell.
- A new bot can start blank, with Hermes's standard settings and built-in skills, instead of as a copy of the default profile. Either way it uses the default profile's keys and sign-ins.
- A scheduled job that delivers its report sends a browser notification while the tab is in the background, and clicking it opens the report. The Jobs tab and the browser tab's title count unread reports.

### Fixed

- A sign-in that runs out while Talaria is open no longer sends the page to the sign-in page by itself, which threw away a message being written, files waiting to be sent and unsaved edits. A bar at the top says you are signed out and opens the sign-in in a new tab; it goes away once Talaria is answered again, and the chat that was open is read again. Talaria checks the sign-in once a minute while its tab is shown, and what could not be loaded meanwhile says "You are signed out." A first visit without a sign-in still goes straight to the sign-in page. Uploads and downloads are covered too.
- The sign-in page Talaria is sent to must be at Talaria's own address. An address written to look like a path but leading elsewhere is refused.
- Steering, running a command or pressing Stop right after the first message of a new chat no longer makes a second chat. Stop waits until the new chat's message has been taken, then stops it.
- Opening another bot's chat while a message's files are still uploading no longer sends that message under the wrong bot.
- The slash menu lists the commands of the bot whose chat is open, not of the bot picked in the switcher.
- A connection that has gone silent is replaced at once, not only when the browser reports it closed.
- An approval, an answer or a key given while the connection is down stays on screen with a note, so it can be given again; it used to vanish without being sent.
- After an update the browser loads the new `app.js` on the next reload: the page names it by its content, and the README's proxy examples tell the browser to check for changes.
- A downloaded file is always saved as a plain file, whatever type the server gave it.

- Deleting the bot picked in the switcher goes back to the default bot without reloading the page, and settings stay open.
- A deleted bot leaves the bot list at once, and the list of bots a new group can seat follows bots being made and deleted without a reload.
- The menu of a row near the bottom of the file, chat or bot list opens above the row, where it can be seen.
- Numbered lists past 9 show their whole number.

### Security

- The README's proxy examples send `Content-Security-Policy: frame-ancestors 'none'` and `X-Content-Type-Options: nosniff` for `/talaria/`. Add them to a proxy set up earlier.

## [0.2.0] - 2026-12-05

### Added

- A bot switcher at the bottom left of the chat list picks whose chats, projects and tasks Talaria shows. Talaria only needs to be installed once: the dashboard itself stays on its own profile.
- The chat list is grouped by project, and one project can be the default for new chats.
- One dialog creates and edits a project: its name, its folder and whether it is the default.
- The side column folds away on wide screens. Hovering its button slides it out for a moment.

### Changed

- The link back to the dashboard moved into the bot switcher's menu.
- The plugins panel says which profile its plugins belong to when that is not the bot picked in Talaria.
- The README credits hermes-conduit as an inspiration and links to the renamed Android repository.

## [0.1.0] - 2026-12-04

The first public release: a Talaria tab for the Hermes dashboard.

### Added

- Install with `hermes plugins install 0t2/hermes-talaria-web` and update with `hermes plugins update talaria`. Hermes's security scan finds the plugin safe.
- Chats with streaming replies, thinking, tool calls, approvals, questions from the agent, and requests for a key.
- Requests Talaria does not answer show as a card you can skip. Talaria never asks for your administrator password: the card shows the command so you can run it in a terminal yourself, and the README explains how to give Hermes the password with `SUDO_PASSWORD` instead.
- Messages sent while a reply runs: queued, steered or redirected.
- Pictures and files in both directions, dropped or pasted, slash commands, reactions, branching, usage and context compression.
- Markdown with syntax colours, KaTeX formulas, and previews of files the agent points to. Mermaid diagrams show as their source.
- The model, thinking level and speed for each chat.
- A chat list that shows which chats are replying, waiting for you or unread, with search, pins, archive and projects.
- New chats in a project or any folder on the Hermes host.
- Bots, group chats of two to six bots, and focus mode for one bot or room at a time.
- Files on the Hermes host, scheduled tasks with an inbox for their reports, and Kanban boards.
- Skills, the skill hub, tools, MCP servers, providers and models for each profile, and new bots.
- The gateway's state, recent usage and the dashboard's plugins.
- Light and dark themes that meet WCAG AA contrast, browser notifications and keyboard shortcuts.
- Ten languages, the same as the Android app, picked from the browser's languages or in Settings.

[Unreleased]: https://github.com/0t2/hermes-talaria-web/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/0t2/hermes-talaria-web/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/0t2/hermes-talaria-web/releases/tag/v0.1.0
