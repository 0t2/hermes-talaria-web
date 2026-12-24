# Changelog

Every change a user would notice is listed here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Open a result straight from the Recent page. A row shows the newest page and the newest pull request that its steps name, and the open matter lists up to five.
- See what changed on the Recent page since your last look: a dot marks those matters, and a button above the list shows only them. This browser remembers what you saw.
- Sum up the Recent page with Hermes. The button starts a new chat with a short request and the list of what is stuck, under way and finished in the last day already in the message field.
- Ask Hermes about a matter on the Recent page. The button starts a new chat with a short request and the matter’s title, numbers and addresses already in the message field. Send it as it is or add your question.
- See what is stuck, under way and finished lately on one page: Recent, the first row in Boards. It has one row per matter by day, folds each day’s finished ones into a line, and shows the course of the one you open as a timeline, with a way back to the chat it was ordered in when that is known. With the optional Focus plugin, Multica issues are in the same list. A small badge shows the number of a matter’s Multica issue.
- Switch the on/off settings that an enabled plugin declares, under its row in Settings → Advanced → Plugins. Plugins you installed now come first in that list. A plugin that stays loaded after it is switched off says that the change takes effect after a gateway restart.
- Expand a schedule card in chat to read its latest completed report without changing the inbox. Single wrapped schedule calls now show the same card as direct calls.

- Dismiss a preview shortcut above the message box without removing the original file or message. Later previews can reuse the same address.
- Open a local HTML preview from its tool card. Previews inside grouped tool calls also appear above the message box and in the chat’s files.
- Reorder the main menu or move tabs into More in General settings. When Inbox is hidden, More carries its unread badge.
- Open website previews above the message box in a separate window or tab. Reopening a chat restores the latest preview from its tool calls.

### Changed

- Require Hermes 1.0.0 or later.
- Chat message times now include “Yesterday” or the date for older messages, even when the day divider is off screen.

- The Inbox menu uses the smaller, borderless header button and keeps a larger touch target.
- Preview shortcuts align with the message box. The HTML shortcut shows the page title and hides while that page is open.
- Local website previews now explain which device will open the address and let you copy it or continue.
- Load KaTeX and its fonts only when a reply contains a formula. This saves about 289 KiB on the first download with gzip.
- Each agent’s unread dot now belongs to its own chat. Find unread counts for hidden chats beside Show more or the folded group’s arrow.

### Fixed

- A late history refresh no longer hides newer queued messages and their replies in the open chat.

## [0.5.0] - 2026-12-21

### Added

- Open Inbox next to Chats to see pending requests, unread conversations, scheduled reports and recent activity. Filter by bot without switching the active chat. Reports show their source and link back to the schedule.
- Mark all matching conversations and reports as read, including those beyond the first page. The Reports tab limits the action to reports. Requests stay open.
- Press Escape or choose Stop and edit from the + menu during a reply to recover the message, quotes and attachments for editing. Stop alone keeps the conversation intact.
- Reopen the latest HTML preview above the message box after returning to a chat. Earlier previews are available in the chat’s files.
- Review questions with their answers, schedule changes, new tasks and memory updates on cards in chat. Open a Kanban task from a card or notification in a side panel or a dialog on small screens.
- Tap a command in a reply to fill an empty draft. Use `/restart` to restart the gateway after confirmation.
- Search for a bot’s default model by model or provider name in Settings.

### Changed

- Open new replies at the first line and return to your reading position when revisiting a reply in the same tab.
- See recent activity on collapsed agent rows and follow the active reply’s progress in the sidebar.
- During a reply, typing or attaching a file changes the stop square to a send arrow that queues the message.
- Open Private inbox from Inbox and confirm before opening a private message.
- Keep the remove button on draft quotes compact while preserving a larger touch target.
- Keep environment values masked and discourage password managers from treating them as sign-in credentials.

### Fixed

- Show a badge for recognized commands and send other text, including paths like `/v1/limits`, as ordinary messages.
- Retry automatically when the API stays unavailable after chat reconnects. Keep the draft while the gateway restarts.
- Keep the attachment button, message field and Send button together in group chats.
- Show a failed read action’s retry button only on the original Inbox tab and bot filter.

## [0.4.0] - 2026-12-17

### Added

- Choose Branch after reply on a saved message while Hermes is working. The new chat opens at that message once the original chat is idle. Cancel the request or leave the chat to stop waiting.
- Preview draft photos before sending. Swipe or use arrow keys to browse, and pinch or double-tap to zoom. Sent photos share a grid sized for the album.
- Send a queued text message into the running reply directly from its row when available, without disturbing the draft.
- Preview quotes in collapsible cards above the draft and in sent messages. Removing a quote keeps the reply.
- Edit or withdraw individual queued messages in chat. Withdrawing returns the text to the composer alongside any existing draft. Hermes moves an edited server message to the back of the queue and only offers editing for supported messages.
- Preview interactive HTML files beside the chat on wide screens, or full screen on a phone. Switch to source at any time. A live Hermes preview request can open the file in the side panel.

### Changed

- Click outside a photo to close its preview. Open photos in local and server queues from the tab that queued them, and return those photos to the draft on withdrawal.
- Remove the chat sidebar’s profile menu. Choose a default agent in General settings, select agents independently in Files and Automations, and return to Hermes Webapp from Settings or command search.
- Keep pinned chats in creation order, newest first, even when older chats receive replies. Other chats still follow recent activity.
- Dim a chat and show progress while deleting it. Deleting the open chat immediately starts a fresh draft with the same agent.
- Replace browser prompts, alerts and confirmations with in-app dialogs.
- Clarify the Traditional Chinese labels and hints for actions during a reply.
- Keep notifications in the bell and show requests in place. Running chats no longer count tool progress as unread replies.
- See the agent and its profile with a greeting chosen for the local time of day when starting a chat.
- Start a conversation from the chat icon beside each agent. Find new chats, groups and projects in search.
- Show every chat active in the last hour under each agent, or the latest three if none were active. Keep project tags and remember collapsed agents.
- Find projects, chats and actions from search. Create bots from Settings or search.
- See the current model and provider above the chat controls. Open the model name to search across providers.
- Put the default model first in bot model settings. After a change in the chat header, show which chat it affects.

### Fixed

- Keep accepted steers visible when switching away and back during a reply. For steers missing from the gateway snapshot, the sending tab keeps a copy in memory until the reply ends.
- Keep earlier messages reachable during long tool runs. When reopening a running chat, show its prompt before the steps and replace it with the saved message as history loads.
- Hide Steer now when Hermes rules it out for a queued message. If permissions are missing, check the same message again before steering.
- Create a branch through the selected message on current gateways and show when it opens.
- Keep every attachment when withdrawing a message into a full draft. If the combined draft exceeds the limit, show what to remove before sending.
- Keep the first prompt from appearing again when returning to a running reply after a steer.
- Hide Fast and Ultrafast when switching to a model that does not offer them.

## [0.3.0] - 2026-12-15

### Added

- Handle Hermes website login, vault unlock and one-time code prompts in chats. Use a private message in a masked field, see pending credential requests in the bell and manage website logins in the selected bot’s provider settings.
- Separate requests from unread replies and reports on the Chats tab and in the bell. Swipe left or hold to mark a notification read on touch screens.
- Settings → General → About links to a bug report with the Talaria version filled in.
- A connection banner offers Retry and links to the proxy setup instructions. New entries wait for Hermes to connect, and drafts stay in place.
- Ask a bot to help set up the private inbox or pair manually. Review the setup draft and its versioned CLI skill link in a new chat before sending. After pairing, open the guide to teach another bot.
- Add a profile environment variable from the chat’s + menu or the local `/env NAME` shortcut. Fill the masked field from the private inbox and confirm before overwriting.
- Open a masked form from a Hermes secret request card, or decline the request without leaving chat.
- Open Private inbox under Notifications for Mac CLI setup, offline pairing and encrypted delivery. Sign in on the Mac at first send.
- Expand Markdown, code, tables and other text previews to full screen in chats and Files. Escape returns to the same preview.
- Open images and PDFs in a centered preview. Expand to full screen and return without reloading the file.
- Search, add, edit and delete environment variables for a bot. New names use uppercase letters and underscores for spaces. Values stay masked. Replacing or deleting a variable requires confirmation.
- Preview Markdown, tabular data, text and code in a centered dialog from chat attachments, paths and the chat file list. Switch to source or download the original.
- Large chat attachments over 10 MiB and up to 100 MiB can be uploaded to the host with confirmation. The agent receives the file path.
- Reopened conversations with lazy settings no longer wait 30 seconds to change thinking level or speed. Model controls show pending changes and errors.
- Trust an HTTPS domain when opening a chat link to skip future prompts for that host and port. Remove it in Settings to ask again.
- Search full history from the agent list, filter the bell by category, and return to the latest message after scrolling up.
- Completed tool groups show failed steps even when collapsed. Stop explains how queued messages continue.
- In-chat notifications open by default with formatted text and links. Click the heading to collapse or reopen a notification. Background process logs and delegated results stay collapsed until opened.
- Right-click an agent, recent chat or history row for its actions, including Copy ID and Mark as unread. The menu stays inside the window.
- Questions show separate choices with two-line previews. Expand a choice to read it or select it to see the full text.
- While a question or approval is pending, the message box keeps your draft and the stop button is disabled. Use More and confirm to stop deliberately.
- Consecutive tool calls fold into one expandable row when a reply finishes. Failed calls, manually opened details and steps being read stay visible.
- Browser tabs show the chat title, non-default profile and unread chat count across recent and messaging conversations. The bell still includes reports, requests and group updates. A dot means work is in progress and a warning sign means input is needed.
- Browse chats by agent or recent activity. Open an agent’s Bot Chat from its name, expand other topics, or start one with +. Find agent management in More.
- Filter chats by waiting, running, unread, draft or idle. Unsent text and attachments stay with each chat while the tab is open.
- Search chats, bots, scheduled jobs and settings with Ctrl+K or ⌘K. Open the inbox or jump to a bot setting from the results.
- Search files and links in the current chat. Wide screens show them beside the conversation with the model, working folder and usage when available.
- Scheduled jobs show their bot and last result alongside the next run. An inbox report links to the matching job when the ID and bot are known. Settings identify what belongs to this browser, a bot or the Hermes host.
- When a command the agent runs needs `sudo`, Talaria asks for the host's password, as the Android app does. It goes only to your Hermes server.
- **Audio, video and PDFs in the page.** Audio and video play in the browser's own player, and PDFs open in the browser's own PDF viewer: in the Files tab, in a reply that delivers them, from a path named in a reply, and from the chat's file list. A sound or a video a reply delivers plays in the reply. What the browser cannot play, a file Hermes does not send and a PDF over 50 MB say so and offer the download. A browser set to save PDFs rather than show them gets the download, and a connection that breaks while playing can be retried.
- **A tab icon.** The browser tab, bookmarks and history show the Talaria icon, with the wing drawn larger than in the app so that it reads at that size. It is inside the page, so there is no further file to serve.
- **Mermaid diagrams are drawn again.** A `mermaid` code block in a finished reply shows as the diagram, in the light or dark theme the page is in, and the block's Copy button still copies its source. While the reply is still being written, and when a diagram cannot be read, the block shows the source as before. A diagram cannot load pictures or other files, and cannot change how the rest of the page looks. Mermaid is not part of the first download: it is fetched from the `mermaid/` folder the first time a reply has a diagram, and each kind of diagram only when one is shown. Diagrams are drawn in replies, scheduled reports, task cards, skills and Markdown files in the Files tab, but not in group chats.
- **Text size**, in Settings, General, under Appearance: Small (13px), Default (14px) or Large (15px). It changes text only; buttons, spacing and the layout keep their size. It is kept in this browser, like the theme.
- **Font**, in the same place, picked from one menu: System, Serif (the system's serif face, and a serif face for Chinese, Japanese and Korean text) and Monospace; then the fonts found on your device, from a list of common macOS, Windows, Linux and Android faces, with the ones for your language first; then families from Google Fonts. Finding the device's fonts asks nothing of the network. Where the browser can list every installed font (Chrome and Edge on a computer), "Show all installed fonts…" asks the browser for them, after its own permission prompt. "Another font on this device…" takes a typed name, so any installed font still works; if that font is not installed, the page stays in the system font. Where the browser allows it (Chrome and Edge with a mouse), each font in the menu shows in its own face. Code keeps its own monospace font whatever you choose. A font chosen before this menu existed stays chosen.
- **A font from Google Fonts**, if you turn it on: with "Load a font from Google Fonts" on, a family picked in the Font menu (or typed under "Another Google Fonts family…") is the one the page shows in. The menu's list of families is part of the page, so showing it asks nothing of Google. The switch is off by default and nothing is requested from Google while it is off: picking a Google family then only says the switch must be turned on, and the family is used once you turn it on yourself. While it is on, the browser downloads the font's stylesheet and files from Google (fonts.googleapis.com and fonts.gstatic.com) each time the page opens, so Google sees the browser's address and the address the page is opened at; the request carries no cookies and no referrer. If the font cannot be loaded, the page keeps the font it had and Settings says so.
- A notification bell beside the name, on every tab. It counts what waits for you and opens a panel with two lists. **Unread**: chats that wait for your answer (of every bot shown, where the gateway serves them together), unread scheduled reports of the picked bot and of every other bot shown, unread chats of the picked bot and of every other bot shown, and group chats that moved since you last looked. A report of another bot opens by switching to that bot; a chat of another bot opens where it is. A row can be marked read, and so can all of them. **Recent**: what happened while this tab was open (a reply finished, something needed an answer, a job reported, a group chat moved), kept in this browser for thirty days: a title and where it leads, never the words of a reply or a report. The browser tab's title counts the same as the bell.
- A new bot can start blank, with Hermes's standard settings and built-in skills, instead of as a copy of the default profile. Either way it uses the default profile's keys and sign-ins.
- A scheduled job that delivers its report sends a browser notification while the tab is in the background, and clicking it opens the report. The Jobs tab carries a dot while a report is unread, and the browser tab's title counts the unread ones.
- **Change who is in a group chat**, on Hermes 1.0.0: Details, Members, Edit. Tick the bots to keep and the ones to add, 2 to 6 in all; a bot that was in the room before comes back with its old seat. The room log says who joined and who left. Hermes changes members only while the room is idle, keeps the room's lead while the room routes to it, and keeps bots from another Hermes as they are; when it refuses, the editor says why. On Hermes 0.23.6 the members are shown as before, without Edit.
- **Rename in place**, on Hermes 1.0.0 for a bot whose terminal is the Hermes host: Rename in the Files tab is one request to Hermes, keeps the file's date and permissions, and works on folders and on links (the link is renamed, not what it points to). A name that is already taken is never replaced. Elsewhere, and on Hermes 0.23.6, a file is renamed as before (copied under the new name, then deleted), and folders and links are not renamed.
- **Switch single MCP tools on and off**, on Hermes 1.0.0: in a bot's MCP settings, Test lists the server's tools, each with a switch. A server with an include list keeps it and the switches edit it; otherwise the tools you turn off are saved as the server's exclude list. A tool that a pattern in the configuration decides shows the pattern instead of a working switch, and a server an administrator manages says so. On Hermes 0.23.6 there are no switches.
- **Config warnings in a bot's settings**, on Hermes 1.0.0: the warnings Hermes prints about the bot's config when it starts (for example a custom provider without its URL, or an unknown time zone) are listed above the settings tabs, errors marked apart from warnings. Nothing is shown when there are none, or on Hermes 0.23.6.
- **Edit an earlier message.** Edit under one of your messages takes it back with everything after it, once you confirm, and puts its text in the message box to change and send again. The confirmation says how many later messages go with it. Hermes checks that the message is still what you see before it takes anything back, and says so when the chat changed meanwhile, when a reply is running, or when the message was summarized by compression. Messages with pictures or files have no Edit, since those would not come back.
- **Redirect a running reply.** While a reply runs, Redirect beside Steer makes Hermes stop what it is writing and follow your message instead; Steer still adds to the reply without stopping it. If the reply ended before the redirect arrived, the message is sent as an ordinary one. Pictures and files wait for the reply to end, as before.
- **Move a chat to another project**, from the chat's menu in the list: pick a project and Hermes uses its folder for the chat from its next reply. It is offered for chats that are not running or waiting, when there is another project with a folder.
- **File paths in replies are links.** A path a reply names, in code or in the text, opens when clicked: a picture is shown, another file is downloaded, and a folder opens in the Files tab when the bot's terminal is the Hermes host. Hermes is asked about the path only when you click it, in the chat's own folder, and a path that is not there is struck through.
- A failed reply gets a short hint under the error, in your language, from how Hermes classified the failure: the provider's key or sign-in, its billing, a custom endpoint that cannot be reached, a connection that dropped mid-reply, Hermes itself, a full disk on the Hermes host, or the model's API. A chat too long for the model points at compressing it or a model with a larger context, and a rate limit that names when it lifts says when to try again. A failure Hermes did not classify shows as before.
- **New job from a template**: beside New job in the Jobs tab, "From a template" lists the ready-made jobs Hermes offers (a morning briefing, a reminder, a price watch and others, plus any a plugin of the bot adds), with their names and fields as Hermes writes them, in English. Pick one, fill in its few fields (the time, the days, where it delivers) and Create: Hermes writes the job and the tab opens it.
- **Skill updates** in a bot's Skill hub: Check asks the source of every skill installed from the hub whether it has a newer version, which can take a couple of minutes, and lists those that do. Each opens the skill's page with a security scan of the new version, and Update all updates them in one job on the host, which scans each new version again, leaves out what its policy does not allow and keeps skills edited on the server as they are.
- **Make, edit and archive boards** in the Boards tab. New board asks for a name, a short name (made from the name until you type your own; Hermes names the board's folder with it, so it cannot change later) and a description, and opens the new board. Edit, above the board, changes its name and description. Archive takes the board and all its tasks out of the board list, here and in Hermes, and workers stop taking them; the confirmation names the board and counts its tasks. Hermes keeps an archived board in `boards/_archived/` on its host, but neither Talaria nor Hermes can bring it back. The default board cannot be archived. After archiving, the tab shows Hermes's current board.
- **A terminal on the Hermes host**, from Terminal in the Files tab: a shell on the computer Hermes runs on, started in the folder the tab shows, with the picked bot's Hermes settings. It is a full terminal, so `top`, `vim`, `less` and other full-screen programs work, and on a touch screen a row of keys adds Esc, Tab, Ctrl+C, the four arrows and Enter. Tab and Esc go to the shell; Shift+Esc takes the keyboard out of the terminal. A paste reaches the shell without control characters other than tabs and line breaks, and a link a program prints asks first, in the page's language, then opens in a new tab that does not see Talaria's address. When the connection drops, the window goes back to the same shell by itself, with what it wrote meanwhile; when Hermes kept only part of that, the window says so and full-screen programs redraw. While a terminal is open, a clicked report notification leaves it open and the report waits on Jobs. Closing the window ends the shell; a shell left without a window is ended by Hermes after 15 minutes. It needs the Hermes Webapp, which Talaria needs anyway; elsewhere the window says Hermes offers no terminal at that address. The terminal is drawn by xterm.js, which is not part of the first download: it is fetched from the `terminal/` folder the first time a terminal opens.
- **Watch a bot's screen.** When Hermes runs a desktop for a bot (its Bot Desktop, on a Linux Hermes host, used by the bot's browser and computer-use tools), the bot's settings show it under Info, Bot screen: whether it runs, Start and Stop, and Watch screen. Watching draws the screen in the page and changes nothing on it. Take control hands you the pointer and keyboard, as in the Android app: click, drag and scroll on the screen, type while it has focus (Shift+Esc takes the keyboard off it), or send text from the field under it; Return control to bot hands them back, and so do closing the viewer, leaving the page and hiding the tab. A connection to the screen that drops is made again and keeps your control, as Hermes keeps it for a dropped link. When someone else takes control, the viewer says so and watches again. The screen comes straight from Hermes over its own connection; nothing is fetched from elsewhere.
- **Dictate, and hear replies read aloud.** Where Hermes offers speech for the bot, a microphone beside the message box records what you say and adds the words to the message, and Read aloud under a reply reads it out, leaving out code blocks; pressing it again, or reading another, stops it. Hermes's own speech-to-text and text-to-speech do the work, with the providers set up for the bot, and the page holds no key. Words appear while you speak when the provider can stream them; otherwise the recording is sent when you stop. A recording ends after two minutes, and Discard (or Esc in the message box) throws it away. The microphone needs the page opened over HTTPS (or at a localhost address) and the browser's permission, and is open only while you dictate. Dictation is not offered for a bot whose speech-to-text is switched off.

### Changed

- Follow streaming replies smoothly at the bottom of chats and bot conversations. Scroll up to pause and return to the bottom to resume.
- Background tabs wait until you return to refresh lists and commands after bursts of changes or reconnects. The chat stream and scheduled report notifications stay active.
- Long chats release distant pictures and HTML previews after one second. HTML previews you interact with stay open while you scroll, so you can return to an unfinished form. Leaving the chat closes them.
- Files in this chat scans one page at a time. File checks, pictures and HTML previews wait until their rows approach the screen. Closing the view cancels pending reads.
- Streaming text reuses the displayed history. Files other than pictures are read one at a time when the message is sent.
- Stop ends the reply and queued messages are sent next, instead of waiting until you resume them.
- The reverse-proxy examples compress the app download.
- The nginx example accepts requests up to 40 MB (nginx's own limit is 1 MB), so a long dictation, and pictures and files, reach Hermes.
- The KaTeX bundle is smaller and uses device fonts for sans-serif and typewriter formulas.
- The page limits images, fonts, styles and connections to the sources it uses.
- Code file previews show plain text first and add syntax colours after the first paint, up to 300,000 characters.
- Missing pictures in chats are retried when you reload Talaria.
- Long streamed replies update in fewer steps, and you can select finished text as the reply continues. A code block longer than 4,096 characters is shown without colours while it is still being written and gets them when the block closes or the reply ends.
- The chat list stays responsive while a reply streams or you type.
- The chat's thinking menu follows the levels Hermes advertises for the selected model and keeps the current level visible.
- **Talaria is now a web app of its own, served beside the Hermes gateway, and no longer a dashboard plugin.** A reverse proxy serves the files in `site/` under `/talaria/` and passes everything else to the gateway; the README's Install section has the steps. It needs Hermes 0.23.6 or later with the Webapp on (`webapp.enabled`) and a sign-in provider. Signing in happens on Hermes's own page.
- The link at the bottom left goes to the Hermes Webapp.
- The page is `index.html` and `app.js`, with every language, KaTeX and highlight.js inside, and a `mermaid/` folder beside them that is fetched only for a reply with a diagram.
- Deleting a bot asks for its id in the settings window itself, not in a browser prompt.
- When Hermes can hold its queue, Stop pauses queued chat messages and Resume lets them run. On Hermes versions that cannot hold the queue, messages wait in the page and are not sent after Stop, as before. An interrupted input that blocks the gateway queue can be discarded in the chat.
- Schedules refresh while a job is running, including when Hermes answers Run now before the job finishes.
- **A new look, after the Android app's Airy appearance.** A white page (blue-black at night) whose cards, fields and menus are drawn by a hairline, rounder corners, titles in a lighter weight, and a soft periwinkle for buttons, links, what is selected and your own messages; what waits for you is marked in a clay colour. Light, dark and system work as before.
- The five tabs show an icon over a short word and fit the sidebar in every language. A tab with something unread carries a dot; the number of things that wait for you is on the bell alone. In Spanish and Portuguese the Jobs tab reads "Agenda", and in French the Chats tab reads "Chats".
- Every "new" entry is a row at the top of its list and looks the same: New chat and New project, New bot and New group chat, New job, New task, and the Files tab's Upload, New file and New folder.
- A new chat's empty screen invites you to type, and the message box is ready for it.
- A scheduled job says when it runs in words ("Weekdays at 09:00", "Every 30 minutes") with the cron expression beside it, and its time zone when that is not yours. Its last run reads "Succeeded", "Failed", "Delivery failed" and so on, where it goes reads "Save only" or the platform's name, and every time in the Jobs tab is written the same way, without seconds.
- A job's runs show the first lines of the report where Hermes has them, and no longer the instructions Hermes puts in front of every scheduled prompt.
- The model chip marks the thinking level with an icon and says in its tooltip what each part is. The usage chip keeps one shape, a label and a meter, whether or not Hermes has reported usage yet.
- A board with no tasks says so, explains what a board is for and offers New task. The board filter's list and switch look like the page's other controls.
- Section headings in lists and menus share one style, and names you gave (projects, boards, bots) are shown as written.
- Everything that can be clicked is at least 32px high and wide, 44px on a touch screen, and no text is smaller than 11px.
- On a touch screen, Back, the links at the foot of the list and the actions under a message have 44px to hit as well.
- **Text is a little smaller by default.** Body text is 14px where it was 15px, and titles, labels and small print step down with it. The size it had is still there as "Large" (see Added).
- A segmented control (Appearance, Interface, Default thinking and the others) never breaks a label across two lines: when its choices do not fit beside the setting's name it moves under the name, and when they do not fit one row, whole choices move to the next.

### Removed

- Installing with `hermes plugins install`, and running in a dashboard started with `hermes dashboard`. Remove an earlier install with `hermes plugins remove talaria`.

### Fixed

- Opening a notification marks a reply or report read once its content loads, including chats owned by another bot. Requests stay until answered.
- A background check for a different bot can no longer disable the open chat or hide its connection error.
- If the selected bot is deleted while a chat is loading, the default bot no longer tries to open that chat.
- A delayed connection error from an earlier chat no longer cuts short the retries that recover a reply after switching chats.
- Failed requests show the operation and status. Proxy error pages and server response bodies stay out of the interface.
- Choosing a one-time message for a key leaves it in the private inbox until you use its value. Files and invalid text stay available.
- Returning to a streaming chat recovers the text seen in this tab and recent reply fragments. Missing text is labeled until the full reply arrives.
- Switching chats preserves queued messages and attachments in the current tab. Other agents’ reports open without reloading.
- Keep notifications scoped to each agent and retry failed read updates, including chats on later pages. Keep cached results when agents are unavailable.
- Messages sent from another device appear in the open chat while the agent is still replying.
- On desktop, notifications open below the bell and stay within the list, leaving the navigation rail visible.
- A command stopped with the reply, or one that failed, no longer shows the green "done" dot: tool calls follow Hermes's own rule (a terminal command that exits with a code other than 0 failed), live and in stored chats.
- **A reply that is still running no longer disappears from view when you come back to it.** After the tab was away (asleep, in the background, restored with the Back button) or the page was reloaded, or when you opened a chat whose reply was still running, the chat jumped back to your message and showed nothing more until the reply ended. It now shows every step Hermes has already stored, with the tool that is running marked as running; the step Hermes is still writing continues from where the page joined, and the rest of the reply follows below without repeating a step.
- When the connection comes back while a reply is running, the reply goes on from exactly where the page left it: the text Hermes wrote meanwhile, including the part of a step it was still writing, is filled in instead of the reply going on mid-sentence. A question or request that is still waiting for you comes back too. When Hermes no longer holds what the page missed (a long time away, or Hermes restarted), the chat is read again as before.
- When the chat cannot be read again after the connection comes back (the network is still waking, or Hermes is busy), Talaria keeps trying, at once when you return to the tab, instead of staying on an old view until you reload.
- Coming back to the tab, to the window or to the network checks the connection at once. A connection that died while you were away is replaced within a few seconds, where the page used to look connected and frozen for up to a minute.
- A chat whose updates Hermes had to stop (the page fell too far behind) is read again and keeps updating.
- After the tab was hidden for a while, the chat list is read again when you return.
- The usage chart in Settings shows a bar for every day again when there was a chat on the first day of the period. Hermes counts the period back from this hour, so its first day is a partial one; the chart now starts on that day, and a period of 7 days shows 8 bars. It used to fall back to only the days with chats.
- In the Skill hub, a skill's page has a Back button on wide screens too (it was only shown on narrow ones) and it says Back instead of Chats, and the skill rows have their padding again, so names no longer touch the edge.
- When a reply fails, "Your request was not processed…" appears once, after the reason, instead of also on a line of its own above it.
- When an action in the Files tab fails (a name that is taken, a file that cannot be deleted), the reason stays on screen. It used to be cleared at once when the folder was read again.
- A scheduled run that had nothing to say (it answered `[SILENT]`, `SILENT` or `NO_REPLY`, which Hermes does not deliver) no longer sends a browser notification or appears under Recent in the bell. It stays in the inbox and its unread count as Hermes lists it.
- Signing in to an MCP server for a bot other than the one Hermes runs as now finishes, and cancelling it gives the sign-in up. With Hermes 1.0.0 the page lost track of such a sign-in.
- A chat started in another browser, on a phone or in another Hermes app shows in the chat list as soon as its first message is sent. It used to appear only once Hermes had finished the first reply.
- On a phone, New chat opens the empty chat with its message box. It used to leave you on the list until a chat was picked.
- In French, "New group chat" fits on one line ("Nouveau groupe").
- Testing an MCP server in Settings probes it again so the result reflects the connection now.
- A message waiting in the queue is no longer drawn in the warning colour.
- The thinking levels in the model menu go on to a second row when they do not fit; a level's name ("Extra High") is never broken across two lines.
- Buttons that are only an icon have a name for screen readers and a tooltip. The open chat, job, board, file and tab are announced as the current one, and "Replying", "Compressing" and the queue are read out as they change.
- A task's attempts on a board read "Completed", "Timed out", "Could not start" and so on, not Hermes's own codes.
- Files are read from Hermes every time, never from a copy the browser kept: a file copied, moved, downloaded or opened right after it changed is the file as it is now.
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
- A message that waited for a reply to end keeps its bubble when it is sent, and the start of its reply is no longer cut off while the finished reply is read from storage.
- A tab left in the background for minutes no longer drops and reopens a healthy connection once a minute, which lost the notifications that arrived in between. The connection is given up only when a ping sent on time got no answer.
- A chat opened while the gateway could not be reached attaches by itself once the connection opens; it used to need a second click.
- A message whose sending was cut off by a dropped connection is no longer taken as sent because the same words had been sent before, so "continue" twice in a row cannot swallow the second one.
- The settings window no longer asks for the gateway's status on every redraw of the page behind it, and "Restart gateway" follows the restart again, with its log.
- A group chat whose reading failed part-way reads those messages again the next time, and still offers "Load earlier".
- In Files, a link is marked "Link" and names what it leads to. Renaming, moving or deleting one is refused, with the real path in the message: Hermes would act on what the link points at, not on the link. Copying and downloading still work.
- The Files editor is offered only for a file it can save without changing the rest of it: text in UTF-8 with one kind of line ending. A file in another encoding, or with mixed line endings, shows a note instead, and a file with Windows line endings keeps them when saved. Saving twice quickly saves once.
- After "Run now", a scheduled job's Stop button can be pressed while the run is still under way, and a run that outlasts the request is not reported as failed.
- The model menu lists the providers and models of the bot whose chat is open, also after opening a chat of another bot.
- Previews, pictures and downloads of files a reply names are read from that chat's own workspace, like the chat's file list.
- A chat of another bot that is not its Bot Chat (a new topic, a branch, a job's run) is no longer taken for its Bot Chat: the Bot Chat's unread mark and waiting question stay in the bell, and "Recent" leads back to the chat it was.
- The Archived and other-apps lists stay as far as they were scrolled when a chat changes, instead of going back to the first hundred.
- "Show in folder" works in focus mode.
- For a bot whose terminal is another machine over SSH, the Files tab lists, reads, saves, copies and downloads on the Hermes host throughout. Reading and saving used to go to the other machine while the list came from the host.
- A project's "Show all" list follows chats being made, renamed, archived and deleted.
- Slower answers no longer replace newer ones: the usage of a range picked before, a skill opened before, a folder opened before. After a long upload the Files tab stays in the folder you moved to.
- The files panel of a chat keeps checking files when the filter changes.
- A group message that is refused comes back below what you have typed since, with its files, instead of being dropped.
- In the folder picker, "Use this folder" takes the path typed in the box, also when it was not opened first.
- Signing an MCP server in shows a link to the sign-in page, for when the browser blocks the new tab.
- Escape closes the files panel of a chat, the new group, new bot and new task windows, the task drawer and the folder picker. These, the project window and Settings put the keyboard focus inside when they open, keep Tab inside, and give the focus back when they close. Escape is left to an input method that is composing, and in Settings and the task drawer the first Escape in a field only leaves the field.
- A chat that cannot be drawn shows a note in its place, and the rest of the page stays usable. Folded sections nested past sixteen levels are shown as plain text.
- Two tabs no longer undo each other's read marks or lose each other's "Recent" rows.

### Security

- The README's proxy examples send `Content-Security-Policy: frame-ancestors 'none'` and `X-Content-Type-Options: nosniff` for `/talaria/`. Add them to a proxy set up earlier.
- The page carries `frame-src blob:` itself, so the preview of a page an agent wrote cannot take its frame to another address and carry what it shows away. The one address a frame may load is a `blob:` address the browser makes itself, for the PDF viewer. Nothing has to change in the proxy.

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

[Unreleased]: https://github.com/0t2/hermes-talaria-web/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/0t2/hermes-talaria-web/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/0t2/hermes-talaria-web/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/0t2/hermes-talaria-web/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/0t2/hermes-talaria-web/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/0t2/hermes-talaria-web/releases/tag/v0.1.0
