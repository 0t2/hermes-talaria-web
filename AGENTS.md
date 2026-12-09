# Working on Talaria for the web

Talaria for the web is a web app for Hermes Agent, written in TypeScript and React. It is two static files that a reverse proxy serves at the same address as a Hermes gateway, and it is a client of that gateway like the Android app: not a Hermes plugin. The source is in `web/`; the built site is in `site/`.

## Working agreements

- Write code, comments and commit messages in English. Follow the language of any document you edit.
- Report which checks you ran and what still needs a browser or a Hermes server to verify.
- `site/` is committed. After changing anything under `web/src`, run `npm run build` and commit the build with the change.
- Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for every change a user would notice.
- UI text lives in `web/src/locales/`. English in `en.ts` is the source and defines the `Strings` type; `de`, `es`, `fr`, `it`, `ja`, `ko`, `pt-BR`, `zh-CN` and `zh-TW` each need every new key, and lose every key you remove.
- Update the tests in `web/test/` that cover what you change, in the same change.
- Keep macOS `._*` files, `node_modules/` and `.test-out/` out of changes.

## Finding the right code

Everything is under `web/src/`. Start with the file for the behavior you are changing.

| Area | Entry points |
| --- | --- |
| Loading and layout | `main.tsx` is the entry: it picks the language, adds the stylesheet and renders `App`. `App.tsx` holds the layout, the tabs and the dialogs. `lazyScreen.tsx` and `lazy.ts` hold the screens and renderers that are set up on first use. |
| Talking to Hermes | `sdk.ts` makes the signed-in requests, leads to Hermes's sign-in page when the session is gone, and holds which bot is picked. `api.ts`, `mgmt.ts` and `ops.ts` are the REST calls. `gateway.ts` is the JSON-RPC socket. |
| Chat | `useChat.ts` drives the open conversation. `transcript.ts` reads stored rows and `live.ts` the events of a running reply. `Conversation.tsx`, `Composer.tsx` and `ChatHeader.tsx` draw it. |
| Chat list and projects | `ChatList.tsx`, `activeList.ts`, `Projects.tsx`, `startFolder.tsx`. |
| Bots and groups | `bots.ts` and `BotList.tsx`; `groups.ts`, `RoomsList.tsx` and `RoomView.tsx`; `ProfileSwitch.tsx` picks whose chats are shown. |
| Settings | `SystemDialog.tsx` is the window. `ProfileDialog.tsx` and `Providers.tsx` manage a bot's skills, tools, MCP servers, keys and models. `BotAdmin.tsx` makes a bot. |
| Files, schedules, boards | `FilesView.tsx`, `JobsView.tsx`, `BoardView.tsx`, over `ops.ts`. `jobText.ts` puts a job's schedule, last status and delivery into words and picks a run's preview; `boardText.ts` names a task run's outcome. |
| Shared pieces | `NewEntry.tsx` is the "new" row at the top of every list. `Icon.tsx` holds the icons. |
| Rendering replies | `markdown.ts` and `MarkdownView.tsx`; `extras/` holds KaTeX and highlight.js, which run on first use. `agentFiles.ts` and `Artifacts.tsx` show files the agent wrote. |
| Text, theme, style | `strings.ts` and `locales/`; `languages.ts`; `theme.ts`; `textSize.ts` (the text size); `fontChoice.ts` (the font, and the check on a typed font name), `fontList.ts` (what the Font menu offers: the device fonts looked for, the Google Fonts families listed, and how a pick becomes the stored choice) and `googleFont.ts` (the one stylesheet link for a Google Fonts family); `style.css`. |

## Behavior to preserve

- **Hermes compatibility.** Talaria supports and is tested on Hermes 0.23.6 and 1.0.0. Choose behavior from what the server announces, never from its version string. Stop pauses queued messages when Hermes can hold its gateway queue. On servers without that capability, queued messages wait in the page.
- **No server side, and nothing inside Hermes.** Talaria is static files. It is not a dashboard plugin or a Webapp plugin, and it adds no tools, hooks or middleware to the agent. Every feature uses a REST route or gateway method that Hermes serves to its own clients, so start from what the native API offers. If a feature needs anything beyond it (server-side code, a patch to Hermes, a particular Hermes setting, another service), raise that for discussion before building it.
- **Same origin, Hermes's sign-in.** Requests go through `sdk.fetchJSON`, `sdk.authedFetch` and `sdk.buildWsUrl`: same-origin requests that carry the signed-in cookie, and a ticket for the socket. A 401 that names a sign-in page of this address sends the browser there and back when the page has shown nothing yet; once it has, the page stays and offers the sign-in in a banner (`sdk.session`), so nothing being written is lost, and the call fails with `SignedOutError`, which `util.message` and `errorText` turn into a short sentence. Calls made with `authedFetch` get the same handling. Do not read cookies or tokens, do not build an `Authorization` header, and never call another origin (the font stylesheet under "Nothing from other sites" is a link element the reader asked for, not a call: no script of the page reads from or sends anything to it).
- **The gateway's chat rules.** The socket speaks the gateway's session-authority dialect only: prompts carry a `submission_id`, interrupts and steers the `execution_generation`, approvals and questions are answered by `prompt_id`, and model, reasoning and compression changes go through `session.mutate`. Renaming, archiving and deleting a chat use the two-step REST path. The Android repository's API notes describe each.
- **Nothing from other sites.** No CDN scripts, fonts or images, and no telemetry. What the page needs is inside `site/app.js`. There is exactly one exception, and it is the reader's own choice: after they turn on "Load a font from Google Fonts" in Settings and pick or name a family, `googleFont.ts` adds one stylesheet link to `fonts.googleapis.com`, and that stylesheet names font files at `fonts.gstatic.com`. The switch is off by default; while it is off, or no family is chosen, nothing is requested from Google, and turning it off removes the link. Only the reader turns it on: picking a Google family in the Font menu while it is off stores nothing and waits for them. The menu's families are a list in `fontList.ts`, shown without asking Google for anything and not drawn in their own face until loaded; before adding a name there, check that `fonts.googleapis.com/css2?family=<Name>:wght@400;500&display=swap` answers 200 for it. The fonts on the device are found by measuring text on a canvas, with no request. The link carries `referrerpolicy="no-referrer"` and `crossorigin="anonymous"`, there is no preconnect or other request, the page never waits for it, and the family's name passes `fontName` in `fontChoice.ts` before it reaches the URL or the CSS. The notice beside the switch says what Google sees; keep it true. Do not add a second exception, and do not widen this one (no other host, no other kind of file, nothing before the switch is on).
- **One React.** Import hooks and `React` from `./react`, never from `"react"`: `react.ts` is the one place that reads the package, whichever way the bundler hands it over.
- **Which bot a call is for.** List calls carry `selectedProfile()`, the bot picked in the switcher. Calls about the open chat carry `chatProfile()`, because a bot's Bot Chat lives in that bot's own profile; the slash menu is the open chat's too. Work of several steps reads it once at its start (`chatCallsFor` in `useChat.ts`), so a later step still names the chat it began in. A `?profile=` in the address wins over a pick made before it was there.
- **Chat recovery.** REST history is authoritative; gateway events supply the live part of a reply. After a reconnect, read the history again and resume, so a partly stored reply appears once.
- **Secrets.** A request that carried a key and was refused may repeat the key in its body: show `SecretRefused`'s fixed text, not the response. Talaria never asks for the administrator password; a `sudo` request shows the command and a way to skip it.
- **Text is read when drawing.** `t.someKey` inside a component or function, not in a module-level constant: the language's table arrives after modules load.
- **One file.** The build writes a single `app.js` with no chunks, so the site is two files to serve. KaTeX and highlight.js are inside it and only run on first use. Think before adding a large dependency: everything is downloaded on the first visit.
- **Style.** Class names start with `tl-`. The look follows the Android app's Airy appearance: surfaces are told apart by the hairline (`--tl-border`), not by shadow or grey fills; `--tl-primary` is for what acts and its container tints what is selected; `--tl-notice` is for what waits for the user; `--tl-shadow` is only for what floats. Colours come from the `--tl-*` variables in `style.css`, which have a light and a dark value each, and text must keep WCAG AA contrast in both. Corners come from the `--tl-radius-*` scale there. Further rules, each with its comment in `style.css`:
  - **What waits for the reader.** A number is for the bell (`.tl-count`), and for a view counting its own list (the Inbox segment). A tab carries a dot (`.tl-tab-dot`) and so does a row (`.tl-dot`, clay when it waits for an answer); do not add counts to tabs.
  - **Tab labels are measured, not guessed.** The five labels must fit the 272px list at the Large text size (12px labels) in every language: at most 220px for the five together, and leave room for a wider system font (the widest set is 204px on macOS). The Serif preset is narrower than that. The Monospace preset is a third wider, so `.tl-font-mono` keeps its labels at 11px and takes the tabs' side padding (about 239px of room; the widest set is 219px). A font the reader names may be wider still; the label's "…" and the tab's title cover that. After changing a `view*` or `tabChats` string, measure the real page (`.tl-tab-label` widths, and `scrollWidth > clientWidth` must be false) in each language; a language whose word is too wide gets a shorter word on the tab, as French does with `tabChats`.
  - **"New" entries** are `NewEntry` rows inside `NewEntries` at the top of the list, never a link or a header button.
  - **Section labels** (`.tl-group`, `.tl-popover-label` and the others listed in `style.css`) share one style and are not transformed; names the user gave are shown as written.
  - **Sizes.** Nothing clickable is under 32px in its smaller dimension, 44px under `@media (pointer: coarse)` (the "Targets" section at the end of `style.css`), and no text is under 12px as drawn, 11px at the smaller text sizes.
  - **Font sizes go through the scale.** `style.css` is drawn at the Large text size (15px body). Every `font-size` is a step, `var(--tl-text-N)`, where N is the size in px at Large; the steps are defined once on `.tl-root` as `max(11px, calc(Npx * var(--tl-text-scale)))`, and `textSize.ts` sets `--tl-text-scale` on the root (Small 13/15, Default 14/15, Large 1). Never write a `font-size` in px: add a step if the one you need is missing. `em`, `%` and `inherit` are fine. The scale is for text only: spacing, radii, icon boxes, control heights and the 32px/44px targets stay in px, and no size is larger than Large, so a fixed height that holds its text at Large holds it at every size. The one fixed size is the 8px letter in the stacked discs. `test/textSize.test.ts` reads the stylesheet and fails on a px font size.
  - **One font family.** Text takes `var(--tl-font)`, which `fontChoice.ts` sets on the root and which always ends in `--tl-font-system`; code, keys and other fixed-width text take `var(--tl-font-mono)` and do not follow the reader's choice. Do not write a `font-family` list anywhere else in `style.css`; `test/fontChoice.test.ts` checks it.
  - **Segments keep each label on one line.** In a `.tl-segments` control a label never breaks: the buttons do not shrink below their word, whole buttons wrap to a next row, and in a settings row the control moves under the setting's name when the two do not fit side by side. Check a new control in the longest languages (de, fr, es, it, pt-BR) at the Large size and at 375px.
  - **Names.** A button that is only an icon has `aria-label` and `title`. The open row has `aria-current`, a tab `aria-selected`, a pressed segment `aria-pressed`; states that change by themselves are said in a `.tl-sr` element with `role="status"`.
  - **Raw values from Hermes** (a status, a schedule, a delivery target) get words from a tested plain function, and fall back to the raw value when Hermes sends one the function does not know.

For how Hermes behaves, check the route or event in the Android repository's [API notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api); the web client follows the same rules for talking to Hermes, and the [feature notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) there describe what each feature should do.

## Building and testing

Run these in `web/` with Node.js 20 or later.

```sh
npm install
npm run typecheck
npm test           # bundles test/*.test.ts with esbuild and runs node --test
npm run build      # writes ../site/
```

The unit tests cover logic that needs no browser: React hooks are not available in them, so keep what you want to test in plain functions.

Before opening a PR with any code change, run `npm test`, build `site/`, and verify the change in a browser on both the Hermes 1.0.0 and 0.23.6 development dashboards. Serve the built site beside each gateway as described in the README's Install section, and use each version's expected behavior when checking the change. Restore the development dashboard's test data after each check. Take README pictures on the newest supported Hermes version only.

Every pull request and every push to `main` runs `.github/workflows/check.yml`: the type check, the tests, and a build that must leave `site/` as it was committed.

## Releasing

The version is in `web/package.json` (and `package-lock.json`). The build reads it from there for Settings → About, so build after changing it. The `app.js?v=` address in `site/index.html` is a hash of the built `app.js`, so it changes with every build that changes the app. `test/version.test.ts` fails when the lock file differs, when the built page names another `app.js` than the one beside it, or when the changelog has no section for the version. A release moves `Unreleased` in the changelog under the new version and date, is committed as `Release x.y.z`, and is tagged `vx.y.z`.
