import { escapeAction } from "./dialog";
import { DraftGallery } from "./DraftGallery";
import { QuoteCards, splitQuotes } from "./Quote";
import { useConnected } from "./connection";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { type Pending, LONG_PASTE, MAX_FILES, MAX_IMAGES, pasteAsFile, prepare } from "./attachments";
import { ChatEnvironment } from "./ChatEnvironment";
import { chatProfile } from "./sdk";
import { envCommand, matchCommands, typedCommand } from "./commands";
import { t } from "./strings";
import { formatSize } from "./util";
import type { Chat } from "./useChat";
import { DictateButton, DictationStrip, useDictation } from "./VoiceControls";

function QueuePhotos({ files }: { files: Pending[] }) {
  const [selected, select] = useState<string>();
  const photos = files.filter(file => file.kind === "image");
  const index = photos.findIndex(photo => photo.id === selected);
  if (!photos.length) return null;
  return <>
    <span className="tl-queue-photos">
      {photos.map(photo => <button key={photo.id} type="button" className="tl-image-button"
        title={t.preview + " " + photo.name} aria-label={t.preview + " " + photo.name} onClick={() => select(photo.id)}>
        <img src={photo.dataUrl} alt={photo.name} />
      </button>)}
    </span>
    {index >= 0 && <DraftGallery photos={photos} index={index} select={select} close={() => select(undefined)} />}
  </>;
}

function QueuedRow({ chat, input }: { chat: Chat; input: Chat["serverQueue"]["pending"][number] }) {
  const [text, edit] = useState<string>();
  const images = input.inputId && chat.queuedPhotos.get(input.inputId)?.images;
  const disabled = chat.actingOnQueue || chat.connection !== "open";
  if (input.status === "queued" && input.editable && text !== undefined) return (
    <div>
      <textarea className="tl-field" autoFocus aria-label={t.edit} rows={3} value={text}
        onChange={e => edit(e.currentTarget.value)} onKeyDown={e => {
          e.stopPropagation();
          if (e.key === "Escape" && !e.nativeEvent.isComposing) edit(undefined);
        }} />
      <div className="tl-queue-item">
        <span className="tl-note">{t.queueEditTail}</span>
        <button className="tl-action" disabled={chat.actingOnQueue} onClick={() => edit(undefined)}>{t.cancel}</button>
        <button className="tl-action" disabled={disabled || !text.trim() || text === input.text}
          onClick={() => chat.actOnQueue(input, { text })}>{t.save}</button>
      </div>
    </div>
  );
  return (
    <div className="tl-queue-item">
      {images && <QueuePhotos files={images} />}
      <span className="tl-queue-text">{input.text || (images ? "" : t.attachmentsOnly)}</span>
      {input.status === "unknown" ? <span>{t.interrupted}</span> : <>
        {chat.running && input.steerable !== false && !!input.text.trim() && !images && !chat.serverQueue.held && !chat.lostInput &&
          <button className="tl-action" disabled={disabled || chat.composerPaused} title={t.steerQueuedHint}
            onClick={() => chat.steerQueued(input)}>{t.steerQueued}</button>}
        {input.editable && <button className="tl-action" disabled={disabled} onClick={() => edit(input.text)}>{t.edit}</button>}
        <button className="tl-action" disabled={disabled} onClick={() => chat.actOnQueue(input)}>{t.withdraw}</button>
      </>}
    </div>
  );
}

/** Adds picked, pasted or dropped files to the message being written. */
export function useAddFiles(chat: Chat) {
  return useCallback(
    async (files: File[]) => {
      if (chat.composerPaused || files.length === 0) return;
      const { added, refused, tooLarge } = await prepare(files, chat.pending);
      if (added.length) chat.setPending((current) => [...current, ...added]);
      const reasons = [
        refused.length && t.attachRefused.replace("{names}", refused.join(", ")),
        tooLarge.length && t.uploadTooLarge.replace("{names}", tooLarge.join(", ")),
      ].filter(Boolean);
      if (reasons.length) chat.setNotice(reasons.join(" "));
    },
    [chat],
  );
}

export function Composer({ chat }: { chat: Chat }) {
  const input = useRef<HTMLTextAreaElement | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string>();
  const photos = chat.pending.filter(file => file.kind === "image");
  // Withdrawing a message can merge two valid batches. Keep every attachment
  // available for review, but check the combined draft for both Enter and click.
  const overLimit = photos.length > MAX_IMAGES || chat.pending.length - photos.length > MAX_FILES;
  const index = photos.findIndex(file => file.id === preview);
  const [menuIndex, setMenuIndex] = useState(-1);
  const [menuClosed, setMenuClosed] = useState(false);
  const [todosOpen, setTodosOpen] = useState(false);
  const addFiles = useAddFiles(chat);
  const { draft, setDraft, running, composerPaused } = chat;
  const hint = composerPaused ? t.promptWaiting : running ? t.placeholderRunning : t.placeholder;

  const [adding, setAdding] = useState(false);
  const [editor, setEditor] = useState<{ name: string; profile: string; id: Chat["selected"] } | null>(null);
  const profile = chatProfile() ?? "default";
  const { blocks, body, prefix } = splitQuotes(draft, true);
  const local = envCommand(body);
  const command = typedCommand(draft, chat.catalog);
  const restart = command === "/restart";
  const badge = !composerPaused && !chat.pending.length && command;
  const description = badge && (restart ? t.restartGateway : badge === "/env" ? t.envAdd :
    chat.catalog?.entries.find(e => e.name.toLowerCase() === badge)?.description);
  const open = (name: string) => {
    setAdding(false);
    setEditor({ name, profile, id: chat.selected });
  };
  useLayoutEffect(() => {
    if (editor && (editor.profile !== profile || editor.id !== chat.selected)) setEditor(null);
  }, [editor, profile, chat.selected]);
  const send = (steer = false) => {
    if (chat.rewinding || chat.stopping) return;
    if (local !== null) {
      setDraft(prefix);
      open(local);
    } else if (steer && !command) chat.steer(draft);
    else if (!overLimit) chat.send();
  };
  const suggest = !composerPaused && !chat.pending.length && !menuClosed && !command;
  const matches = !suggest ? [] : matchCommands(chat.catalog, draft).filter(m => !/^\/(env|restart)$/i.test(m.name));
  if (suggest && draft.startsWith("/")) {
    for (const [name, label] of [["/restart", t.restartGateway], ["/env", t.envAdd]]) {
      if (name.startsWith(draft.toLowerCase())) matches.unshift({ name, description: "Talaria · " + label, skill: false, usage: 0 });
    }
  }
  useEffect(() => setMenuIndex(-1), [draft]);
  useEffect(() => setMenuClosed(false), [draft === ""]);

  // Grow with the text up to a third of the window.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight / 3)}px`;
  }, [draft, composerPaused]);

  // A chat opening, and the start screen, put the caret in the box: typing is the next thing to do.
  // Not while something else is being typed in or a dialog is open, which would lose its place.
  useEffect(() => {
    const active = document.activeElement;
    const elsewhere =
      active instanceof HTMLElement &&
      active !== input.current &&
      (active.matches("input, textarea, select, [contenteditable]") || !!active.closest("[role=dialog], [role=menu], .tl-modal"));
    if (!elsewhere) input.current?.focus();
  }, [chat.selected]);

  // Focus the box when something else (a quote, /undo) puts text in it.
  const focus = useCallback(() => void window.requestAnimationFrame(() => input.current?.focus()), []);
  const dictation = useDictation(chat, focus);

  const pickCommand = (name: string) => {
    setDraft(`${name} `);
    focus();
  };

  const connected = useConnected();
  const stopEdit = dictation.phase === "idle" ? chat.stopEdit : undefined;
  useEffect(() => {
    // Capture before a menu's own key handler removes it from the DOM.
    if (!stopEdit || adding || matches.length) return;
    const key = (e: KeyboardEvent) => {
      if (escapeAction(e, false, false) !== "close" || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const box = input.current;
      if (!box?.getClientRects().length || document.fullscreenElement ||
          document.querySelector('[role=dialog], [role=menu], [role=listbox], .tl-popover, .tl-modal-back') ||
          (e.target !== document.body && e.target !== box &&
            (!(e.target instanceof Element) || !e.target.closest(".tl-chat") ||
              e.target.closest("input,textarea,select,[contenteditable]")))) return;
      e.preventDefault();
      stopEdit();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [stopEdit, adding, matches.length]);
  useLayoutEffect(() => {
    const box = input.current;
    if (!chat.restored || !box || document.querySelector('[role=dialog], [role=menu]')) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }, [chat.restored]);

  const hasContent = draft.trim().length > 0 || chat.pending.length > 0;
  const showStop = composerPaused || (running && !hasContent);
  const stopLabel = chat.stopping ? t.stopping : t.stop;
  const sendLabel = restart ? t.restartGateway : running && !command ? t.queue : t.send;
  const done = chat.todos.filter((todo) => todo.status === "completed").length;
  const activeTodo = chat.todos.find((todo) => todo.status === "in_progress");
  // What the two boxes of held messages show, as one line for a screen reader when it changes.
  const queueSaid = [
    chat.serverQueue.pending.length > 0 || chat.serverQueue.held
      ? `${chat.lostInput ? t.unknownTurn : chat.serverQueue.held ? t.queuePaused : t.tag_queued} (${chat.serverQueue.pending.length})`
      : "",
    chat.waiting.length > 0 ? `${chat.waitingHeld ? t.waitingHeld : t.waitingNext} (${chat.waiting.length})` : "",
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div className="tl-composer-wrap" onKeyDown={dictation.onKeyDown}>
      {editor && <ChatEnvironment name={editor.name} profile={editor.profile} close={() => setEditor(null)}
        saved={name => { setEditor(null); chat.setNotice(t.saved + " · " + name); }} />}
      <div className="tl-sr" role="status">{queueSaid}</div>
      {chat.todos.length > 0 && (
        <div className="tl-todos">
          <button className="tl-todos-head" onClick={() => setTodosOpen(!todosOpen)}>
            <span>
              {t.tasks} {done}/{chat.todos.length}
            </span>
            {activeTodo && !todosOpen && <span className="tl-todos-active">{activeTodo.content}</span>}
            <span className="tl-chevron"><Icon name={todosOpen ? "caret-down" : "caret-right"} /></span>
          </button>
          {todosOpen && (
            <ul className="tl-todos-list">
              {chat.todos.map((todo) => (
                <li key={todo.id} className={`tl-todo-${todo.status}`}>
                  {todo.content}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {chat.branchPending && (
        <div className="tl-queue-head">
          <span role="status">{t.branchWaiting}</span>
          <button className="tl-action" onClick={chat.cancelBranch}>{t.cancel}</button>
        </div>
      )}
      {running && !chat.composerPaused && !chat.lostInput && !chat.serverQueue.held &&
        (chat.serverQueue.pending.length > 0 || (!chat.waitingHeld && chat.waiting.length > 0)) &&
        <div className="tl-note">{t.stopNext}</div>}
      {(chat.serverQueue.pending.length > 0 || chat.serverQueue.held) && (
        <div className="tl-queue">
          <div className="tl-queue-head">
            <span>{chat.lostInput ? t.unknownTurn : chat.serverQueue.held ? t.queuePaused : t.tag_queued}</span>
            {chat.lostInput ? (
              <button className="tl-inline-action" disabled={chat.actingOnQueue || chat.connection !== "open"}
                onClick={() => chat.actOnQueue(chat.lostInput)}>
                {t.discard}
              </button>
            ) : chat.serverQueue.held && (
              <button className="tl-inline-action" disabled={running || chat.actingOnQueue || chat.connection !== "open"}
                onClick={() => chat.actOnQueue()}>
                {t.resume}
              </button>
            )}
          </div>
          {chat.serverQueue.pending.map(input => <QueuedRow key={input.id} chat={chat} input={input} />)}
        </div>
      )}

      {chat.waiting.length > 0 && (
        <div className="tl-queue">
          <div className="tl-queue-head">
            <span>{chat.waitingHeld ? t.waitingHeld : t.waitingNext}</span>
            {chat.waitingHeld && !running && (
              <button className="tl-inline-action" disabled={!!chat.steering} onClick={chat.releaseWaiting}>
                {t.sendNow}
              </button>
            )}
          </div>
          {chat.waiting.map((item) => (
            <div key={item.id} className="tl-queue-item">
              <QueuePhotos files={item.attachments} />
              <span className="tl-queue-text">
                {item.text || (item.attachments.some(file => file.kind === "image") ? "" : t.attachmentsOnly)}
                {item.attachments.some(file => file.kind !== "image") && (
                  <>
                    {" · "}
                    {item.attachments.filter(file => file.kind !== "image").length} <Icon name="paperclip" />
                  </>
                )}
              </span>
              {running && chat.canSteerWaiting && !item.attachments.length && !!item.text.trim() &&
                <button className="tl-action" disabled={composerPaused || !connected || !!chat.steering} title={t.steerQueuedHint}
                  onClick={() => chat.steerWaiting(item.id)}>{t.steerQueued}</button>}
              <button className="tl-action" disabled={composerPaused || !!chat.steering} onClick={() => (chat.takeBackWaiting(item.id), focus())}>
                {t.edit}
              </button>
              <button className="tl-action" disabled={!!chat.steering} onClick={() => (chat.takeBackWaiting(item.id), focus())}>
                {t.withdraw}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="tl-composer">
        {description && <div className="tl-note" role="status">{description}</div>}
        {matches.length > 0 && (
          <div className="tl-slash" role="listbox">
            {matches.map((entry, index) => (
              <button
                key={entry.name}
                role="option"
                aria-selected={index === menuIndex}
                className={index === menuIndex ? "tl-slash-on" : ""}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickCommand(entry.name);
                }}
              >
                <span className="tl-slash-name">{entry.name}</span>
                {entry.skill && <span className="tl-source">{t.skill}</span>}
                <span className="tl-slash-desc">{entry.description}</span>
              </button>
            ))}
          </div>
        )}

        {!composerPaused && index >= 0 &&
        <DraftGallery photos={photos} index={index} select={setPreview} close={() => setPreview(undefined)} />}
      {!composerPaused && chat.pending.length > 0 && (
          <div className="tl-pending">
            {chat.pending.map((file) => (
              <div key={file.id} className="tl-pending-item">
                {file.kind === "image" ? (
                  <button type="button" className="tl-image-button" aria-label={t.preview + " " + file.name}
                    onClick={() => setPreview(file.id)}>
                    <img src={file.dataUrl} alt={file.name} />
                  </button>
                ) : (
                  <span className="tl-file-chip">
                    {file.kind === "host" && <Icon name="upload-simple" />}
                    {file.name}{file.kind === "host" && " · " + formatSize(file.size)}
                  </span>
                )}
                <button
                  className="tl-pending-remove"
                  aria-label={`${t.remove}: ${file.name}`}
                  title={t.remove}
                  onClick={() => chat.setPending((list) => list.filter((p) => p.id !== file.id))}
                >
                  <Icon name="x" />
                </button>
              </div>
            ))}
          </div>
        )}

        {!composerPaused && overLimit && <div className="tl-note" role="status">{t.draftOverLimit}</div>}
        {chat.uploading && <div className="tl-note" role="status">{t.uploading} {chat.uploading}</div>}
        <DictationStrip dictation={dictation} />
        {!composerPaused && <QuoteCards blocks={blocks} remove={index => {
          setDraft(blocks.filter((_, i) => index !== i).map(block => block + "\n\n").join("") + body);
          focus();
        }} />}
        <div className="tl-input-row">
          <div className="tl-chat-tools" onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAdding(false);
          }} onKeyDown={e => { if (e.key === "Escape") setAdding(false); }}>
            <button className="tl-icon-button" disabled={composerPaused} aria-label={t.add} title={t.add}
              aria-expanded={adding} onClick={() => setAdding(!adding)}>
              <Icon name="plus" />
            </button>
            {adding && <div className="tl-popover tl-chat-add" onMouseDown={e => e.preventDefault()}>
              {stopEdit && <button className="tl-button" aria-keyshortcuts="Escape" onClick={() => { setAdding(false); stopEdit(); }}>{t.stopEdit}</button>}
              <button className="tl-button" onClick={() => { setAdding(false); picker.current?.click(); }}>{t.attach}</button>
              <button className="tl-button" onClick={() => open("")}>{t.envAdd}</button>
            </div>}
          </div>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              addFiles(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = "";
            }}
          />
          <div className="tl-draft-box">
            {/* Paint only the badge behind the native text. Selection, IME and the actual value stay in the textarea. */}
            {badge && <div className="tl-command" aria-hidden="true">
              {body.match(/^\s*/)?.[0]}<b>{body.trimStart().split(/\s/, 1)[0]}</b>
            </div>}
            <textarea
              ref={input}
              className="tl-input"
              rows={1}
              onScroll={e => e.currentTarget.parentElement!.style.setProperty("--scroll", -e.currentTarget.scrollTop + "px")}
              placeholder={hint}
              aria-label={hint}
              disabled={composerPaused}
              value={composerPaused ? "" : body}
              onChange={(e) => setDraft(prefix + e.target.value)}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (files.length) {
                  e.preventDefault();
                  addFiles(files);
                  return;
                }
                const text = e.clipboardData.getData("text/plain");
                if (local === null && envCommand(text) === null && text.length > LONG_PASTE) {
                  e.preventDefault();
                  addFiles([pasteAsFile(text)]);
                }
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (matches.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMenuIndex((menuIndex + 1) % matches.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMenuIndex(menuIndex <= 0 ? matches.length - 1 : menuIndex - 1);
                    return;
                  }
                  if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && menuIndex >= 0)) {
                    e.preventDefault();
                    pickCommand((matches[menuIndex] ?? matches[0]).name);
                    return;
                  }
                  if (e.key === "Escape") {
                    // Used here: it does not also throw away a dictation.
                    e.preventDefault();
                    setMenuClosed(true);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (!connected) return;
                  // Cmd/Ctrl+Enter steers the running reply; Enter holds the message until it ends.
                  send(running && !chat.pending.length && (e.metaKey || e.ctrlKey));
                }
              }}
            />
          </div>
          {!composerPaused && <DictateButton dictation={dictation} />}
          {/* Text alone can steer or redirect the running reply; pictures and files wait their turn. */}
          {!composerPaused && local === null && !command && running && hasContent && chat.pending.length === 0 && (
            <>
              <button className="tl-button" disabled={!connected || chat.stopping} title={t.steerHint} onClick={() => chat.steer(draft)}>
                {t.steer}
              </button>
              <button className="tl-button" disabled={!connected || chat.stopping} title={t.redirectHint} onClick={() => chat.redirect(draft)}>
                {t.redirect}
              </button>
            </>
          )}
          {showStop ? (
            <button key="stop" className="tl-button tl-primary tl-compose-action" onClick={() => chat.stop()}
              disabled={composerPaused || chat.stopping} aria-label={stopLabel} title={stopLabel}>
              <span className="tl-stop-square" aria-hidden="true" />
            </button>
          ) : (
            <button
              className={local !== null ? "tl-button tl-primary" : "tl-button tl-primary tl-compose-action"}
              aria-label={local !== null ? undefined : sendLabel}
              onClick={() => send()}
              disabled={!connected || chat.rewinding || chat.stopping || !hasContent || !!chat.uploading || !!chat.applying || (overLimit && local === null)}
              title={local !== null ? undefined : running && !command ? t.queueHint : sendLabel}
            >
              {local !== null ? t.openFull : <Icon name="arrow-up" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
