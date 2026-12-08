# Working on Talaria for the web

Talaria for the web is a plugin for the stock Hermes Agent dashboard: one tab, written in TypeScript and React, that runs in the browser. The repository root is the plugin as Hermes installs it; the source is in `web/`.

## Working agreements

- Write code, comments and commit messages in English. Follow the language of any document you edit.
- Report which checks you ran and what still needs a browser or a Hermes server to verify.
- `dashboard/dist/` is committed. After changing anything under `web/src`, run `npm run build` and commit the build with the change. Chunk names change with every build, so the diff replaces files; that is expected.
- Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for every change a user would notice.
- UI text lives in `web/src/locales/`. English in `en.ts` is the source and defines the `Strings` type; `de`, `es`, `fr`, `it`, `ja`, `ko`, `pt-BR`, `zh-CN` and `zh-TW` each need every new key, and lose every key you remove.
- Update the tests in `web/test/` that cover what you change, in the same change.
- Keep macOS `._*` files, `node_modules/` and `.test-out/` out of changes.

## Finding the right code

Everything is under `web/src/`. Start with the file for the behavior you are changing.

| Area | Entry points |
| --- | --- |
| Loading and layout | `index.tsx` is the classic script the dashboard loads; it registers the tab and fetches the app as an ES module. `App.tsx` holds the layout, the tabs and the dialogs. `lazyScreen.tsx` and `lazy.ts` load the screens and renderers used now and then. |
| Talking to Hermes | `sdk.ts` wraps the dashboard's plugin SDK and holds which bot is picked. `api.ts`, `mgmt.ts` and `ops.ts` are the REST calls. `gateway.ts` is the JSON-RPC socket. |
| Chat | `useChat.ts` drives the open conversation. `transcript.ts` reads stored rows and `live.ts` the events of a running reply. `Conversation.tsx`, `Composer.tsx` and `ChatHeader.tsx` draw it. |
| Chat list and projects | `ChatList.tsx`, `activeList.ts`, `Projects.tsx`, `startFolder.tsx`. |
| Bots and groups | `bots.ts` and `BotList.tsx`; `groups.ts`, `RoomsList.tsx` and `RoomView.tsx`; `ProfileSwitch.tsx` picks whose chats are shown. |
| Settings | `SystemDialog.tsx` is the window. `ProfileDialog.tsx` and `Providers.tsx` manage a bot's skills, tools, MCP servers, keys and models. `BotAdmin.tsx` makes a bot. |
| Files, schedules, boards | `FilesView.tsx`, `JobsView.tsx`, `BoardView.tsx`, over `ops.ts`. |
| Rendering replies | `markdown.ts` and `MarkdownView.tsx`; `extras/` holds KaTeX and highlight.js, built as files of their own. `agentFiles.ts` and `Artifacts.tsx` show files the agent wrote. |
| Text, theme, style | `strings.ts` and `locales/`; `languages.ts`; `theme.ts`; `style.css`. |

## Behavior to preserve

- **No server side.** `__init__.py` registers nothing and must stay that way: the agent gets no tools, hooks or middleware. Every feature uses a route or gateway method of the official dashboard, so start from what the native API offers. If a feature needs anything beyond it (server-side code, a patch to Hermes, a particular Hermes setting, another service), raise that for discussion before building it.
- **Auth through the SDK.** Requests go through `sdk.fetchJSON`, `sdk.authedFetch` and `sdk.buildWsUrl`, which handle both the loopback token and the signed-in cookie. Do not read tokens or build an `Authorization` header yourself.
- **Nothing from other sites.** No CDN scripts, fonts or images, and no telemetry. What the tab needs is bundled into `dashboard/dist/`.
- **The dashboard's React.** Import hooks and `React` from `./react`, never from `"react"`: the plugin renders inside the host's tree and must not ship a second React.
- **Which bot a call is for.** List calls carry `selectedProfile()`, the bot picked in the switcher. Calls about the open chat carry `chatProfile()`, because a bot's Bot Chat lives in that bot's own profile. The dashboard's own `?profile=` is left alone.
- **Chat recovery.** REST history is authoritative; gateway events supply the live part of a reply. After a reconnect, read the history again and resume, so a partly stored reply appears once.
- **Secrets.** A request that carried a key and was refused may repeat the key in its body: show `SecretRefused`'s fixed text, not the response. Talaria never asks for the administrator password; a `sudo` request shows the command and a way to skip it.
- **Text is read when drawing.** `t.someKey` inside a component or function, not in a module-level constant: the language's table arrives after modules load.
- **Small first load.** The dashboard serves plugin files uncompressed and uncached. Screens used now and then are lazy chunks, and KaTeX and highlight.js load on first use. Keep new heavy code out of the first chunk.
- **Style.** Class names start with `tl-`. Colours come from the `--tl-*` variables in `style.css`, which have a light and a dark value each, and text must keep WCAG AA contrast in both.

For how Hermes behaves, check the route or event in the Android repository's [API notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api); the web client follows the same rules for talking to Hermes, and the [feature notes](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) there describe what each feature should do.

## Building and testing

Run these in `web/` with Node.js 20 or later.

```sh
npm install
npm run typecheck
npm test           # bundles test/*.test.ts with esbuild and runs node --test
npm run build      # writes ../dashboard/dist/
```

The unit tests cover logic that needs no browser: React hooks are not available in them, so keep what you want to test in plain functions. For anything on screen, install the build into a Hermes dashboard you can throw away, the way the README's "Install by copying" describes, reload the page and try it. Remove the bots, groups and chats you made for the test.

Every pull request and every push to `main` runs `.github/workflows/check.yml`: the type check, the tests, and a build that must leave `dashboard/dist/` as it was committed.

## Releasing

The version is in three places that must agree: `web/package.json` (and `package-lock.json`), `plugin.yaml` and `dashboard/manifest.json`. `test/version.test.ts` fails when they differ, or when the changelog has no section for the version. The build reads it from `package.json` for Settings → About, so build after changing it. A release moves `Unreleased` in the changelog under the new version and date, is committed as `Release x.y.z`, and is tagged `vx.y.z`.
