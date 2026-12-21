# Web performance checks

Run these commands from `web/` after `npm ci`. The checks use the built site and a local headless Chrome. Playwright supplies the chat history, files and gateway responses. No account or network service is needed.

```sh
npm run build
npm run check:size
node --test test/browser/media.mjs
```

The full `npm run test:browser` command includes the media checks and runs the suites in one Chrome process. CI also runs the TypeScript checks and unit tests.

## Background tabs

The browser test opens Jobs, marks the page hidden and delivers 12 bursts of four change events on its socket. There should be no automatic reads of the job list, inbox, commands, groups or sidebar sessions while hidden. Returning should read commands, groups and jobs once each. Sessions and inboxes belong to individual profiles, so each of the four test profiles should trigger one read of each. The test sets the visibility properties because headless Chrome otherwise keeps every tab visible.

Each tab keeps its own socket. Chat recovery, saving and loading the active conversation, requests already in flight, explicit actions and notifications the user enabled may still use the network.

## Long chats

The scrolling test opens 120 messages with six groups of media. Each group contains a picture attached by the user, an HTML preview and an image in a reply. Text separates the groups so only one fits within the viewport and its 360 px margin. The test starts at the end, jumps to the beginning and visits each group in turn, including a second visit to the end.

| Measure | Before unloading | Expected after unloading |
|---|---|---|
| Images and frames still mounted at each stop | 6, 9, 12, 15, 18, 18 | 3, 3, 3, 3, 3, 3 |
| Total file reads | 18 | 18 |

The baseline used the same fixture with the previous load-once behavior. The test waits for removal of the previous group. Counts describe DOM nodes and requests. Browser processes can retain decoded images, so these counts cannot predict a particular change in process memory.

The page reads up to three files and starts up to two thumbnail or inline image decodes at a time. A separate test holds decoding open during a five-image burst and checks that scrolling away clears the image sources before decoding finishes.

Offscreen reads are cancelled. A loaded file keeps its place for one second to avoid restarting previews during a quick scroll. Focus alone keeps a preview mounted until it loses focus. Clicking or editing inside a preview keeps its sandbox alive for as long as its card remains in the chat, even across theme changes. Each such preview costs one extra frame. The card receives a flag, never the form values. Leaving the chat discards the frame and its unsaved changes. Untouched previews restart their scripts when remounted. The full-screen viewer has a separate lifetime.

The image cache holds at most 50 files and 30 million characters. The cache for unloaded previews holds up to 12 documents and 8 million characters, keyed by the individual card. A new reply or another chat can show a different version of a file with the same path. The switching test alternates between two chats four times and expects two image reads and four fresh preview reads.

## Initial download

`check:size` measures `site/app.js` in bytes before and after gzip level 6. The limits are 2 MiB uncompressed and 772 KiB compressed. The compressed budget increased by 4 KiB for the main menu controls, reordering and translations in ten languages. The starting build measured 2,076,169 and 761,667 bytes respectively on Node 26. Compression output can vary slightly across Node versions. The budgets leave room for small changes. Check dependency imports, embedded fonts and generated assets if either limit is exceeded.

Mermaid and the terminal load on demand. The build checks that their packages stay out of the initial script.
