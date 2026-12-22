import { QuoteCards, splitQuotes } from "./Quote";
import { ChatEnvironment } from "./ChatEnvironment";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { useConnected } from "./connection";
import { localOffers } from "./chatPreview";
import { reportPreview } from "./reports";
import { OpenReceipt, ReceiptCard } from "./ReceiptCard";
import { noticeTask, toolReceipt } from "./toolReceipt";
import { chatProfile } from "./sdk";
import { replyCommand } from "./commands";
import { isTextPath } from "./pathLinks";
import { openDocument, openPathLink, openVisual, watchAttachment } from "./agentFiles";
import { PrivateFill } from "./PrivateInbox";
import { credentialRequest, loginSecret, siteOrigin } from "./credentials";
import { editable } from "./rewind";
import type { ServerRequest } from "./gateway";
import { copyText, Markdown, RoomMarkdown } from "./MarkdownView";
import { errorHint } from "./problemText";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import type { AssistantItem, Attachment, Item, NoticeItem, OutputItem, ReportItem, SubagentItem, ToolItem, UserItem } from "./transcript";
import { clarifyResponses, choiceLabel, choiceAnswer, pickChoice } from "./choices";
import { groupTools, type ToolRun } from "./toolRuns";
import type { Chat } from "./useChat";
import { messageTime, dayKey, dayLabel, fullTime } from "./util";
import { ReadAloudButton, useReadAloud } from "./VoiceControls";

const REACTIONS = ["👍", "👎", "❤️", "😂", "🎉", "🤔"];

// Keep only row identities and pixel offsets, scoped to this signed-in tab.
export type ReadingPlace = { reply?: string; row?: string; offset?: number };

function latestReply(items: Item[]): string | undefined | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "assistant" && item.text.trim()) return item.key;
    if (item.kind === "user" && (!item.tag || item.tag === "redirected")) return null;
  }
}

function visiblePlace(el: HTMLElement, reply?: string): ReadingPlace {
  const rows = el.querySelectorAll<HTMLElement>("[data-turn]");
  const top = el.getBoundingClientRect().top;
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].getBoundingClientRect().bottom < top) lo = mid + 1;
    else hi = mid;
  }
  const row = rows[lo];
  return row ? { reply, row: row.dataset.turn, offset: row.getBoundingClientRect().top - top } : { reply };
}

/** `onOpenFolder` opens a folder of the Hermes host in the Files tab (a folder path a reply named). */
export function Conversation({ chat, welcome, onOpenFolder, positions, readingKey, unread }: {
  positions: Map<string, ReadingPlace>; readingKey: string; unread: boolean;
  chat: Chat; welcome: React.ReactNode; onOpenFolder?: (folder: string) => void }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const thread = useRef<HTMLDivElement | null>(null);
  const olderAnchor = useRef<{ row: Element; top: number } | null>(null);
  const following = useRef(true);
  const lastTop = useRef(0);
  const [below, setBelow] = useState(false);
  const { storedItems, tail } = chat;
  const connected = useConnected();
  const liveReply = latestReply(tail);
  const reply = (liveReply === undefined ? latestReply(storedItems) : liveReply) ?? undefined;
  const lastRequest = useRef(chat.scrollRequest);

  const jump = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    following.current = true;
    el.scrollTop = el.scrollHeight;
    lastTop.current = el.scrollTop;
    setBelow(false);
  }, []);

  useLayoutEffect(() => {
    olderAnchor.current = null;
    const el = scroller.current;
    const sending = lastRequest.current !== chat.scrollRequest;
    lastRequest.current = chat.scrollRequest;
    if (!el || chat.loading) return;
    if (sending || !chat.selected || !chat.historyReady) return jump();

    const saved = positions.get(readingKey);
    const resume = !unread && saved && saved.reply === reply;
    const query = chat.openSearch?.toLowerCase();
    const match = query && [...storedItems, ...tail].reverse().find(item =>
      (item.kind === "assistant" || item.kind === "user") && item.text.toLowerCase().includes(query));
    const row = (key?: string) => key && el.querySelector<HTMLElement>(`[data-turn="${CSS.escape(key)}"]`);
    const restored = !match && resume && row(saved.row);
    const target = restored || (match && row(match.key)) ||
      ((!resume || saved.row) && reply && el.querySelector(`[data-turn="${CSS.escape(reply)}"] .tl-assistant`));
    if (target) {
      el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - (restored ? saved.offset! : 12);
      lastTop.current = el.scrollTop;
      following.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      setBelow(!following.current);
    } else jump();
    positions.delete(readingKey);
    if (positions.size >= 128) positions.delete(positions.keys().next().value!);
    positions.set(readingKey, following.current ? { reply } : visiblePlace(el, reply));
    // Capture unread and messages once per opening, before the read receipt or live updates arrive.
  }, [readingKey, chat.openKey, chat.loading, chat.scrollRequest, jump]);

  useLayoutEffect(() => {
    const anchor = olderAnchor.current;
    const el = scroller.current;
    if (!anchor || !el || chat.loadingOlder) return;
    olderAnchor.current = null;
    // Only compensate for rows added above us. The live tail can grow during the read.
    if (anchor.row.isConnected) el.scrollTop += anchor.row.getBoundingClientRect().top - anchor.top;
  }, [chat.loadingOlder, storedItems]);

  // One moving target per frame. New tokens extend the current scroll instead of
  // restarting an animation. A reader moving upward takes control immediately.
  useLayoutEffect(() => {
    const el = scroller.current;
    const inner = thread.current;
    if (!el || !inner) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previous = 0;
    const advance = (now: number) => {
      frame = 0;
      if (!following.current || el.scrollTop < lastTop.current - 1) return;
      const remaining = el.scrollHeight - el.clientHeight - el.scrollTop;
      if (remaining <= 1 || reduced.matches) {
        jump();
        return;
      }
      const elapsed = Math.min(50, now - previous);
      previous = now;
      el.scrollTop += Math.max(1, remaining * (1 - Math.exp(-elapsed / 60)));
      lastTop.current = el.scrollTop;
      frame = requestAnimationFrame(advance);
    };
    const measure = () => {
      const remaining = el.scrollHeight - el.clientHeight - el.scrollTop;
      if (remaining <= 1) {
        lastTop.current = el.scrollTop;
        following.current = true;
        setBelow(false);
      } else if (!following.current) {
        setBelow(true);
      } else if (!frame) {
        previous = performance.now();
        frame = requestAnimationFrame(advance);
      }
    };
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [jump]);

  const loadOlder = () => {
    following.current = false;
    const row = thread.current?.querySelector(".tl-turn");
    if (row) olderAnchor.current = { row, top: row.getBoundingClientRect().top };
    chat.loadOlder();
  };

  // A path a reply names: what a click opens is looked up for this chat, in its own folder.
  const { setNotice } = chat;
  const sessionId = chat.selected ?? undefined;
  const cwd = chat.info.cwd;
  const onPath = useCallback(
    (path: string, link: HTMLElement) => void openPathLink(link, path, { sessionId, cwd, notice: setNotice, openFolder: onOpenFolder }),
    [sessionId, cwd, setNotice, onOpenFolder],
  );
  // Keep memoised rows stable as the reader types. Check the draft again at click time.
  const composer = useRef(chat);
  composer.current = chat;
  const onCommand = useCallback((name: string) => {
    const active = composer.current;
    const action = replyCommand(name, active.catalog);
    if (action === "restart") return void active.restart();
    if (action !== "draft") return active.setNotice(t.commandUnavailable);
    if (active.draft.trim() || active.pending.length) return active.setNotice(t.commandDraft);
    active.setDraft(name + " ");
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".tl-composer .tl-input")?.focus());
  }, []);
  const read = useReadAloud(setNotice);

  const { running, branch, quote, react, canEdit, editMessage: edit } = chat;
  const today = useMessageDay();
  const actions = { today, stickToBottom: following, scroller, running, branch: chat.branchPending ? null : branch, quote, react, canEdit, edit, sessionId, onPath, read, catalog: chat.catalog, onCommand };
  const stored = useMemo(() => groupRows(storedItems, "", running, today), [storedItems, today, running]);
  const live = useMemo(() => groupRows(tail, stored.lastDay, running, today), [tail, stored.lastDay, today, running]);

  return (
    <div className="tl-reading">
      <div
        className="tl-scroll"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          const more = el.scrollHeight - el.scrollTop - el.clientHeight > 1;
          if (!more) following.current = true;
          else if (el.scrollTop < lastTop.current) following.current = false;
          lastTop.current = el.scrollTop;
          setBelow(more && !following.current);
          if (chat.selected && !chat.loading && chat.historyReady) {
            positions.set(readingKey, following.current ? { reply } : visiblePlace(el, reply));
          }
          if (connected && !following.current && el.scrollTop < 120 && chat.hasOlder && !chat.loadingOlder) loadOlder();
        }}
      >
        {/* Said once when a reply starts and when it ends; the line below changes too often to be read out. */}
        <div className="tl-sr" role="status">{chat.compressing ? t.compressing : chat.running ? t.replying : ""}</div>
        <div className="tl-thread" ref={thread}>
          {chat.hasOlder && (
            <button className="tl-more" onClick={loadOlder} disabled={!connected || chat.loadingOlder}>
              {chat.loadingOlder ? t.loading : t.loadOlder}
            </button>
          )}
          {chat.loading && <Skeleton kind="chat" />}
          {!chat.loading && !chat.selected && chat.itemCount === 0 && welcome}
          <MessageRows rows={stored.rows} followed={!!tail.length} {...actions} />
          <MessageRows rows={live.rows} followed={false} {...actions} />
          {!chat.composerPaused && chat.running && (chat.status || (!stored.active && !live.active)) && (
            <div className="tl-status tl-pulse">{chat.status || t.thinking}</div>
          )}
          {chat.compressing && <div className="tl-status tl-pulse">{t.compressing}</div>}
          {chat.requests.map((request) => (
            <RequestCard key={request.id} request={request} chat={chat} />
          ))}
          {chat.unsent && (
            <div className="tl-note">
              {t.unsent}
              <button
                className="tl-inline-action"
                onClick={chat.resendUnsent}
              >
                {t.resend}
              </button>
            </div>
          )}
          {connected && chat.error && (
            <div className="tl-note tl-error" onClick={() => chat.setError(null)}>
              {chat.error}
            </div>
          )}
        </div>
      </div>
      {below && (
        <button className="tl-jump-latest" onClick={jump} title={t.jumpLatest} aria-label={t.jumpLatest}>
          <Icon name="caret-down" />
        </button>
      )}
    </div>
  );
}

// One clock for the whole transcript, including memoised rows and day dividers.
function useMessageDay() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(prev => prev.toDateString() === now.toDateString() ? prev : now);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(update, midnight.getTime() - now.getTime());
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return today;
}

function groupRows(items: Item[], lastDay: string, running: boolean, today: Date) {
  let active = false;
  const rows = groupTools(items, running).map((item) => {
    const time = "time" in item ? item.time : undefined;
    let day: { key: string; label: string } | null = null;
    if (time) {
      const key = dayKey(time);
      if (key !== lastDay) {
        day = { key, label: dayLabel(time, today) };
        lastDay = key;
      }
    }
    const changing = !!((item.kind === "assistant" && item.streaming) || (item.kind === "tools" && item.steps.some(step => step.kind === "tool" && step.running)));
    if (changing && (item.kind !== "assistant" || item.text)) active = true;
    return { item, day, changing };
  });
  return { rows, lastDay, active };
}

// Keep the newest row and active steps visible, even when the browser skips older rows.
const MessageRows = React.memo(function MessageRows({
  rows, followed, ...actions
}: { rows: ReturnType<typeof groupRows>["rows"]; followed: boolean } & RowActions) {
  return rows.map(({ item, day, changing }, index) => (
    <React.Fragment key={item.key}>
      {day && <div className="tl-day" key={`d${day.key}`}><span>{day.label}</span></div>}
      {item.kind === "tools" ? (
        <ToolRunView run={item} stick={actions.stickToBottom} scroller={actions.scroller}>
          {item.steps.map((step) => <ItemView key={step.key} item={step} skippable={false} {...actions} />)}
        </ToolRunView>
      ) : <ItemView item={item} skippable={!changing && (followed || index < rows.length - 1)} {...actions} />}
    </React.Fragment>
  ));
});

/** What a row needs from the chat: stable callbacks, so a row is redrawn only when its item changes. */
interface RowActions {
  today: Date;
  stickToBottom: { current: boolean };
  scroller: { current: HTMLDivElement | null };
  running: boolean;
  branch: Chat["branch"] | null;
  quote: Chat["quote"];
  react: Chat["react"];
  /** The stored chat on screen: where the files a row names are looked up. */
  sessionId?: string;
  /** Nothing runs or waits in the chat, so a message can be taken back and edited. */
  canEdit: boolean;
  edit: Chat["editMessage"];
  catalog: Chat["catalog"];
  onCommand: (name: string) => void;
  onPath: (path: string, link: HTMLElement) => void;
  /** Reads a reply aloud; absent where Hermes offers no speech. */
  read?: (key: string, text: string) => void;
}

interface ItemProps extends RowActions {
  item: Item;
  skippable: boolean;
}

// Memoised: while a reply streams only its own row gets a new item, so only it is drawn again.
const ItemView = React.memo(function ItemView({ item, skippable, ...actions }: ItemProps) {
  const cls = skippable ? " tl-item" : "";
  switch (item.kind) {
    case "user":
      return <UserView item={item} cls={cls} {...actions} />;
    case "assistant":
      return <AssistantView item={item} cls={cls} {...actions} />;
    case "tool":
      return <ToolView item={item} cls={cls} sessionId={actions.sessionId} />;
    case "notice":
      if (item.background) return <BackgroundNotice today={actions.today} item={item} info={item.background} cls={cls} stick={actions.stickToBottom} />;
      return <div className={`tl-notice${cls}`} title={item.time ? fullTime(item.time) : undefined}>{item.text}</div>;
    case "output":
      return <OutputView item={item} cls={cls} />;
    case "subagent":
      return <SubagentView item={item} cls={cls} />;
    case "report":
      return <ReportCard today={actions.today} item={item} cls={cls} />;
  }
});

/** A scheduled job's report delivered into the chat: a few lines, the rest on demand. */
function ReportCard({ item, cls, today }: { item: ReportItem; cls: string; today: Date }) {
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => reportPreview(item.body), [item.body]);
  return (
    <div className={`tl-report-card${cls}`}>
      <div className="tl-report-card-head">
        <span className="tl-report-card-label">{t.scheduledReport}</span>
        <span className="tl-report-card-job">{item.job}</span>
        {item.time && (
          <span className="tl-row-meta" title={fullTime(item.time)}>
            {messageTime(item.time, today)}
          </span>
        )}
      </div>
      {open ? (
        <Markdown text={item.body} className="tl-report-body" />
      ) : (
        <div className="tl-report-card-preview">{preview || t.reportEmpty}</div>
      )}
      <Actions>
        {item.body && preview !== item.body.trim() && (
          <button className="tl-action" onClick={() => setOpen(!open)}>
            {open ? t.reportLess : t.reportMore}
          </button>
        )}
        <CopyButton text={item.body} />
      </Actions>
    </div>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div className="tl-actions">{children}</div>;
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      className="tl-action"
      onClick={() =>
        copyText(text).then((ok) => {
          setState(ok ? "done" : "failed");
          window.setTimeout(() => setState("idle"), 1500);
        })
      }
    >
      {state === "done" ? t.copied : state === "failed" ? t.copyFailed : t.copy}
    </button>
  );
}

function UserView({ item, cls, today, running, branch, sessionId, canEdit, edit }: { item: UserItem; cls: string } & RowActions) {
  const { blocks, body } = splitQuotes(item.text);
  return (
    <div data-turn={item.key} className={`tl-turn tl-turn-user ${item.tag ? `tl-tag-${item.tag}` : ""}${cls}`}>
      {item.attachments.length > 0 && (
        <div className={"tl-attachments" + (item.attachments.length > 1 && item.attachments.every(a => a.kind === "image")
          ? " tl-album tl-album-" + item.attachments.length : "")}>
          {item.attachments.map((attachment, index) => (
            <AttachmentView key={index} attachment={attachment} sessionId={sessionId} />
          ))}
        </div>
      )}
      {item.text && (
        <div className="tl-bubble tl-user" title={item.time ? fullTime(item.time) : undefined}>
          <QuoteCards blocks={blocks} />{body && <span>{body}</span>}
        </div>
      )}
      {item.tag && <div className="tl-tag">{t[`tag_${item.tag}`]}</div>}
      <Actions>
        {item.text && <CopyButton text={item.text} />}
        {canEdit && editable(item) && (
          <button className="tl-action" title={t.editHint} onClick={() => void edit(item.rowId!, item.text).then((restored) => restored && focusComposerEnd())}>
            {t.edit}
          </button>
        )}
        {item.rowId !== undefined && branch && (
          <button className="tl-action" onClick={() => branch(item.rowId!)}>
            {running ? t.branchAfter : t.branch}
          </button>
        )}
        {item.time && <span className="tl-time">{messageTime(item.time, today)}</span>}
      </Actions>
    </div>
  );
}

function AttachmentView({ attachment, sessionId }: { attachment: Attachment; sessionId?: string }) {
  const { kind, ref } = attachment;
  const image = useRef<HTMLSpanElement>(null);
  const profile = chatProfile() ?? "";
  const name = kind === "marker" || ref.startsWith("data:image/") ? t.imageMarker : ref.replace(/^attachments\//, "").split("/").pop() || ref;
  useLayoutEffect(() => {
    if (kind === "image" && image.current) return watchAttachment(image.current, ref, name, sessionId, profile);
  }, [ref, name, sessionId, profile, kind]);
  if (kind === "image") return <span className="tl-thumb-slot" ref={image} />;
  // Only stored paths are readable. A local pick still in the composer has a display name alone.
  const pdf = /\.pdf$/i.test(ref);
  if (kind === "file" && ref.includes("/") && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(ref) && (pdf || isTextPath(ref))) {
    return (
      <button type="button" className="tl-file-chip tl-file-download tl-file-preview" title={ref}
        onClick={(e) => pdf
          ? openVisual(e.currentTarget, { kind: "pdf", path: ref, origin: { sessionId, profile: chatProfile() } })
          : openDocument(e.currentTarget, ref, sessionId)}>
        <span>{name}</span><span>{t.preview}</span>
      </button>
    );
  }
  return <span className="tl-file-chip">{name}</span>;
}

function AssistantView({ item, cls, today, running, branch, quote, react, sessionId, onPath, read, catalog, onCommand }: { item: AssistantItem; cls: string } & RowActions) {
  const [picking, setPicking] = useState(false);
  if (!item.text && !item.reasoning && !item.failed) return null;
  const mine = item.reactions?.find((r) => r.author === "user")?.emoji;
  const hint = item.failed ? errorHint(item.surface) : undefined;
  return (
    // The emoji picker pops out above the row: content-visibility would clip it.
    <div data-turn={item.key} className={`tl-turn tl-turn-assistant${picking ? "" : cls}`}>
      {item.reasoning && (
        <details className="tl-reasoning" open={item.streaming && !item.text}>
          <summary>{item.streaming && !item.text ? t.reasoningLive : t.reasoning}</summary>
          <div className="tl-reasoning-body">{item.reasoning}</div>
        </details>
      )}
      {item.incomplete && <div className="tl-status" role="status">{t.partialReply}</div>}
      {item.text &&
        (item.failed ? (
          <>
            <div className="tl-bubble tl-assistant tl-error">{item.text}</div>
            {hint && <div className="tl-error-hint">{hint}</div>}
          </>
        ) : (
          <Markdown
            text={item.text}
            className={`tl-bubble tl-assistant ${item.streaming ? "tl-streaming" : ""}`}
            live={item.streaming}
            sessionId={sessionId}
            onPath={onPath}
            catalog={catalog}
            onCommand={onCommand}
          />
        ))}
      {item.reactions && item.reactions.length > 0 && (
        <div className="tl-reactions">
          {item.reactions.map((reaction, index) => (
            <span key={index} className={`tl-reaction ${reaction.author === "user" ? "tl-reaction-mine" : ""}`}>
              {reaction.emoji}
            </span>
          ))}
        </div>
      )}
      {/* Reserve the action row while text streams so folding tools does not move the answer. */}
      {item.streaming && item.text && <div className="tl-actions" aria-hidden="true" />}
      {!item.streaming && item.text && (
        <Actions>
          <CopyButton text={item.text} />
          <button className="tl-action" onClick={() => quote(item.text)}>
            {t.quote}
          </button>
          {read && !item.failed && <ReadAloudButton id={item.key} text={item.text} read={read} />}
          {item.rowId !== undefined && (
            <>
              <span className="tl-react-wrap">
                <button className="tl-action" onClick={() => setPicking(!picking)}>
                  {t.react}
                </button>
                {picking && (
                  <span className="tl-react-picker" onMouseLeave={() => setPicking(false)}>
                    {REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        className={emoji === mine ? "tl-reaction-mine" : ""}
                        onClick={() => {
                          setPicking(false);
                          react(item.rowId!, emoji);
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              {branch && (
                <button className="tl-action" onClick={() => branch(item.rowId!)}>
                  {running ? t.branchAfter : t.branch}
                </button>
              )}
            </>
          )}
          {item.time && <span className="tl-time">{messageTime(item.time, today)}</span>}
        </Actions>
      )}
    </div>
  );
}

function ToolRunView({ run, stick, scroller, children }: {
  run: ToolRun;
  stick: { current: boolean };
  scroller: { current: HTMLDivElement | null };
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  // null keeps the original live stack in place without inserting a header above the reader.
  const [open, setOpen] = useState<boolean | null>(run.foldable ? false : null);
  const before = useRef(0);
  // Decide once at the end of the turn. A reader inspecting a step or scrolled away from
  // the bottom keeps the whole run open, including across the switch to stored rows.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !run.foldable || open !== null || !stick.current) return;
    const selection = window.getSelection();
    if (el.querySelector('.tl-toolcard-head[aria-expanded="true"], details[open]') || el.contains(document.activeElement) ||
        (selection && !selection.isCollapsed && selection.containsNode(el, true))) return;
    before.current = el.offsetHeight;
    setOpen(false);
  }, [run.foldable, open, stick]);

  useLayoutEffect(() => {
    const el = box.current;
    const scroll = scroller.current;
    const height = before.current;
    before.current = 0;
    if (!el || !scroll || !height || open) return;
    // A long thread can absorb the whole difference in scrollTop before paint. In a short
    // one the top edge is a hard stop: ease just the remaining distance instead of snapping.
    const to = el.offsetHeight;
    const from = Math.min(height, to + Math.max(0, scroll.clientHeight - (el.parentElement?.offsetHeight ?? 0)));
    if (from > to && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 180, easing: "ease-out" });
    }
    if (stick.current) scroll.scrollTop = scroll.scrollHeight;
  }, [open, scroller]);

  return (
    <div className="tl-tool-run" ref={box}>
      {run.foldable && open !== null && (
        <button className="tl-toolcard-head tl-tool-run-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {run.seconds ? t.toolsWorked.replace("{n}", String(run.seconds)) : t.tabTools}
          <span className="tl-tool-duration">({run.count})</span>
          {run.failures > 0 && <span className="tl-error">{t.toolsFailed} {run.failures}</span>}
          <Icon name={open ? "caret-down" : "caret-right"} />
        </button>
      )}
      {!run.foldable || open !== false ? children :
        React.Children.toArray(children).filter((_, i) => run.steps[i]?.failed)}
    </div>
  );
}

function BackgroundNotice({ item, info, cls, stick, today }: {
  today: Date; item: NoticeItem; info: NonNullable<NoticeItem["background"]>; cls: string; stick: RowActions["stickToBottom"];
}) {
  const notification = info.source === "internal";
  const [open, setOpen] = useState(notification);
  const openReceipt = React.useContext(OpenReceipt);
  const task = notification && open && openReceipt && noticeTask(item.text);
  const label = info.source === "process" ? t.backgroundProcess :
    info.source === "delegation" ? t.backgroundDelegation : t.internalNotice;
  const code = info.exitCode;
  const failed = code !== undefined && code !== 0;
  const status = code === undefined ? "" : code === 0 ? t.agent_completed :
    t.agent_failed + " · " + t.processExitCode.replace("{code}", String(code));
  const toggled = useRef<Element | null>(null);
  // Measure after a manual toggle and before the thread's ResizeObserver can scroll it.
  useLayoutEffect(() => {
    const scroll = toggled.current;
    if (!scroll) return;
    toggled.current = null;
    stick.current = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1;
  }, [open, stick]);
  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    toggled.current = event.currentTarget.closest(".tl-scroll");
    setOpen(!open);
  };
  return (
    <div className={`tl-toolcard tl-background-notice${failed ? " tl-toolcard-failed" : ""}${cls}`}>
      <button type="button" className="tl-toolcard-head" aria-expanded={open} onClick={toggle}
        title={item.time ? fullTime(item.time) : undefined}>
        {code === undefined ? <Icon name="bell" /> : <span className="tl-tool-state" />}
        <span className="tl-background-label">{label}{status && " · " + status}</span>
        {item.time != null && <span className="tl-tool-duration">{messageTime(item.time, today)}</span>}
        <span className="tl-chevron"><Icon name={open ? "caret-down" : "caret-right"} /></span>
      </button>
      {open && (notification ? (
        <>
          <div className="tl-notification-body">
            <RoomMarkdown text={item.text} />
            <CopyButton text={item.text} />
          </div>
          {task && <div className="tl-notification-body">
            <button type="button" className="tl-button" onClick={() => openReceipt(task)}>{t.viewTask}</button>
          </div>}
        </>
      ) : (
        <div className="tl-toolcard-body">
          <div className="tl-toolcard-label">{t.details}<CopyButton text={item.text} /></div>
          <pre>{item.text}</pre>
        </div>
      ))}
    </div>
  );
}

function ToolView({ item, cls, sessionId }: { item: ToolItem; cls: string; sessionId?: string }) {
  const [open, setOpen] = useState(false);
  const responses = item.name === "clarify" && item.result && !item.running && !item.failed
    ? clarifyResponses(item.result) : undefined;
  const card = toolReceipt(item);
  const pages = localOffers(item);
  const title = responses || card || pages.length ? t.details : item.label || item.name;
  return (
    <div className={`tl-toolcard ${item.running ? "tl-toolcard-running" : ""} ${item.failed ? "tl-toolcard-failed" : ""}${cls}`}>
      {card && <ReceiptCard card={card} />}
      {pages.length > 0 && <div className="tl-tool-previews">
        {pages.map(({ path, label }, index) => (
          <button key={index} type="button" className="tl-file-chip tl-file-download tl-file-preview" title={path}
            onClick={event => openDocument(event.currentTarget, path, sessionId)}>
            <span>{label || path.split("/").pop()}</span><span>{t.preview}</span>
          </button>
        ))}
      </div>}
      {responses?.map(({ question, status, user_response }, i) => (
        <dl className="tl-qa" key={i}>
          <dt>{responses.length > 1 && (i + 1) + ". "}{question}</dt>
          <dd>
            {status === "answered" ? <>
              <strong><Icon name="check" /> {t.clarifyAnswer}</strong>
              {Array.isArray(user_response) ? user_response.map((answer, j) => <div key={j}>{answer}</div>) : user_response}
            </> : status === "skipped" ? t.qaSkipped : t.qaUnanswered}
          </dd>
        </dl>
      ))}
      <button className="tl-toolcard-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`tl-tool-state ${item.running ? "tl-pulse" : ""}`} />
        <span className="tl-tool-name">{title}</span>
        {!card && !responses && !pages.length && item.summary && <span className="tl-tool-summary">{item.summary}</span>}
        {item.progress && <span className="tl-tool-progress">{item.progress}</span>}
        {item.duration !== undefined && <span className="tl-tool-duration">{item.duration.toFixed(1)}s</span>}
        <span className="tl-chevron"><Icon name={open ? "caret-down" : "caret-right"} /></span>
      </button>
      {open && (
        <div className="tl-toolcard-body">
          {item.args && (
            <>
              <div className="tl-toolcard-label">{t.toolInput}</div>
              <pre>{item.args}</pre>
            </>
          )}
          {item.diff && (
            <>
              <div className="tl-toolcard-label">{t.toolDiff}</div>
              <pre className="tl-diff">{item.diff}</pre>
            </>
          )}
          {item.result !== undefined && (
            <>
              <div className="tl-toolcard-label">
                {t.toolOutput}
                <CopyButton text={item.result} />
              </div>
              <pre>{item.result || "—"}</pre>
            </>
          )}
          {item.running && item.result === undefined && <div className="tl-note">{t.running}…</div>}
        </div>
      )}
    </div>
  );
}

function OutputView({ item, cls }: { item: OutputItem; cls: string }) {
  return (
    <div className={`tl-output${cls}`}>
      <div className="tl-output-head">
        <span>{item.command}</span>
        <CopyButton text={item.text} />
      </div>
      <pre>{item.text}</pre>
      {item.warning && <div className="tl-output-warning">{item.warning}</div>}
    </div>
  );
}

function SubagentView({ item, cls }: { item: SubagentItem; cls: string }) {
  const done = item.status === "completed" || item.status === "failed";
  return (
    <div className={`tl-subagent ${done ? "" : "tl-subagent-running"}${cls}`}>
      <div className="tl-subagent-head">
        <span className={`tl-tool-state ${done ? "" : "tl-pulse"}`} />
        <span className="tl-tool-name">{t.subagent}</span>
        <span className="tl-tool-summary">{item.goal}</span>
        <span className="tl-tool-duration">{t[`agent_${item.status}` as keyof typeof t] ?? item.status}</span>
      </div>
      {(item.lastTool || item.summary) && (
        <div className="tl-subagent-body">{item.summary || `${t.running} ${item.lastTool}`}</div>
      )}
    </div>
  );
}

// ---- Prompts the server asks a person to answer -------------------------------------------

function RequestCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  if (request.method === "approval") return <ApprovalCard request={request} chat={chat} />;
  if (request.method === "clarify") return <ClarifyCard request={request} chat={chat} />;
  if (request.method === "secret") return <SecretCard request={request} chat={chat} />;
  if (credentialRequest(request.method) || request.method === "sudo") return <SudoCard request={request} chat={chat} />;
  return <ElsewhereCard request={request} chat={chat} />;
}

function ApprovalCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const p = request.params;
  let choices: string[] = Array.isArray(p.choices) && p.choices.length ? p.choices : ["once", "deny"];
  if (p.allow_session === false) choices = choices.filter((c) => c !== "session");
  if (p.allow_permanent === false) choices = choices.filter((c) => c !== "always");
  if (!choices.includes("deny")) choices = [...choices, "deny"];
  const order = ["once", "session", "always", "deny"];
  choices = choices.filter((c) => order.includes(c)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const subject =
    p.kind === "access"
      ? `${p.access === "read" ? t.accessRead : t.accessWrite} ${p.path ?? ""}`
      : p.kind === "network"
        ? `${t.accessNetwork} ${p.label ?? p.host ?? ""}`
        : String(p.command ?? "");
  const labels: Record<string, string> = {
    once: t.allowOnce,
    session: t.allowSession,
    always: t.allowAlways,
    deny: t.deny,
  };
  return (
    <div className="tl-approval">
      <div className="tl-approval-title">{p.kind === "access" || p.kind === "network" ? t.approvalAccess : t.approvalTitle}</div>
      {p.description && <div className="tl-approval-desc">{String(p.description)}</div>}
      <pre className="tl-approval-command">{subject}</pre>
      <div className="tl-approval-actions">
        {choices.map((choice) => (
          <button
            key={choice}
            className={`tl-button ${choice === "once" ? "tl-primary" : ""}`}
            onClick={() => chat.answerApproval(request, choice)}
          >
            {labels[choice]}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Question {
  qid: string;
  question: string;
  choices: string[] | null;
  multi_select?: boolean;
}

function AnswerChoice({ choice, multi, selected, onSelect }: {
  choice: string; multi?: boolean; selected: boolean; onSelect: () => void;
}) {
  const label = choiceLabel(choice);
  const text = useRef<HTMLSpanElement | null>(null);
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(selected);
  useLayoutEffect(() => setExpanded(selected), [selected]);
  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    const measure = () => setLong(el.scrollHeight > 2 * parseFloat(getComputedStyle(el).lineHeight) + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [label]);

  return (
    <div className={`tl-choice${selected ? " tl-choice-on" : ""}`}>
      <button className="tl-choice-pick" aria-pressed={selected} onClick={onSelect}>
        <span aria-hidden="true" className={`tl-choice-mark${multi ? " tl-choice-square" : ""}`}>
          {selected && (multi ? <Icon name="check" /> : <span />)}
        </span>
        <span className="tl-choice-body">
          {label !== choice && <span className="tl-choice-recommended">{t.promptRecommended}</span>}
          <span ref={text} className={expanded ? "tl-choice-label" : "tl-choice-label tl-clamped"}>{label}</span>
        </span>
      </button>
      {long && (
        <button className="tl-inline-action tl-choice-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t.promptCollapse : t.promptExpand} <Icon name={expanded ? "caret-down" : "caret-right"} />
        </button>
      )}
    </div>
  );
}

function ClarifyCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const questions: Question[] = Array.isArray(request.params.questions) ? request.params.questions : [];
  const locked: Record<string, string | null> = request.params.answers ?? {};
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});

  const [other, setOther] = useState<Record<string, boolean>>({});
  const valueOf = (q: Question) => choiceAnswer(answers[q.qid] ?? [], typed[q.qid], q.multi_select);
  const ready = questions.every((q) => q.qid in locked || valueOf(q) !== null);

  return (
    <div className="tl-approval tl-clarify">
      <div className="tl-approval-title">{t.clarifyTitle}</div>
      {questions.map((q) => (
        <div key={q.qid} className="tl-question">
          <div className="tl-question-text">{q.question}</div>
          {q.qid in locked ? (
            <div className="tl-note">{locked[q.qid] ?? "—"}</div>
          ) : (
            <>
              {q.choices && q.choices.length > 0 && (
                <div className="tl-choices">
                  <span className="tl-choice-mode">{q.multi_select ? t.promptMulti : t.promptSingle}</span>
                  {[...new Set(q.choices)].map((choice) => (
                    <AnswerChoice key={choice} choice={choice} multi={q.multi_select}
                      selected={(answers[q.qid] ?? []).includes(choice)}
                      onSelect={() => {
                        setAnswers((prev) => ({ ...prev, [q.qid]: pickChoice(prev[q.qid] ?? [], choice, q.multi_select) }));
                        if (!q.multi_select) {
                          setTyped((prev) => ({ ...prev, [q.qid]: "" }));
                          setOther((prev) => ({ ...prev, [q.qid]: false }));
                        }
                      }}
                    />
                  ))}
                </div>
              )}
              {q.choices?.length && !other[q.qid] ? (
                <button className="tl-inline-action tl-choice-other" onClick={() => setOther({ ...other, [q.qid]: true })}>
                  <Icon name="plus" /> {t.promptOther}
                </button>
              ) : (
                <input
                  className="tl-field"
                  aria-label={q.choices?.length ? t.promptOther : t.clarifyAnswer}
                  placeholder={q.choices?.length ? t.clarifyOther : t.clarifyAnswer}
                  value={typed[q.qid] ?? ""}
                  onChange={(e) => {
                    const text = e.target.value;
                    setTyped((prev) => ({ ...prev, [q.qid]: text }));
                    if (text.trim() && !q.multi_select) setAnswers((prev) => ({ ...prev, [q.qid]: [] }));
                  }}
                />
              )}
            </>
          )}
        </div>
      ))}
      <div className="tl-approval-actions">
        <button
          className="tl-button tl-primary"
          disabled={!ready}
          onClick={() =>
            chat.answerClarify(
              request,
              Object.fromEntries(questions.filter((q) => !(q.qid in locked)).map((q) => [q.qid, valueOf(q)])),
            )
          }
        >
          {t.promptSubmit}
        </button>
        <button className="tl-button" onClick={() => chat.answerClarify(request, null)}>
          {t.skip}
        </button>
      </div>
    </div>
  );
}

function SecretCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const [open, setOpen] = useState(false);
  const { env_var, prompt } = request.params;
  const name = typeof env_var === "string" ? env_var : "";
  const profile = chatProfile() ?? "default";
  const answer = (value: string) => {
    setOpen(false);
    chat.answerSecret(request, value);
  };
  return (
    <div className="tl-approval tl-credential">
      <div className="tl-approval-title">{t.secretTitle} · {profile}</div>
      <code>{name}</code>
      {typeof prompt === "string" && <div className="tl-approval-desc">{prompt}</div>}
      <div className="tl-approval-actions">
        <button className="tl-button tl-primary" onClick={() => setOpen(true)}>{t.openFull}</button>
        <button className="tl-button" onClick={() => answer("")}>{t.decline}</button>
      </div>
      {open && <ChatEnvironment profile={profile} name={name} close={() => setOpen(false)} answer={answer} />}
    </div>
  );
}

function SudoCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const field = useRef<HTMLInputElement | null>(null);
  const account = useRef<HTMLInputElement | null>(null);
  const p = request.params;
  const sudo = request.method === "sudo";
  const login = request.method === "vault.save_login";
  const unlock = request.method === "vault.unlock_prompt";
  const otp = request.method === "vault.code";
  const origin = login ? siteOrigin(p.origin) : null;
  const title = login ? t.credentialsSave : unlock ? t.credentialsUnlock : otp ? t.credentialsOtp : sudo ? t.sudoTitle : t.secretTitle;
  const wipe = () => {
    if (field.current) field.current.value = "";
    if (account.current) account.current.value = "";
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) wipe(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [request]);
  const submit = (decline = false) => {
    const password = field.current?.value ?? "";
    const user = account.current?.value.trim() ?? "";
    if (!decline && (!password || (login && (!origin || !user)))) return;
    wipe();
    chat.answerSecret(request, decline ? "" : login ? JSON.stringify(loginSecret(user, password)) : password);
  };
  return (
    <form className="tl-approval tl-credential" autoComplete="off" onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="tl-approval-title">{title} · <bdi>{chatProfile() || "default"}</bdi></div>
      {sudo ? <>
        {typeof p.command === "string" && <pre className="tl-approval-command">{p.command}</pre>}
        <div className="tl-approval-desc">{t.sudoNote}</div>
      </> : login ? <>
        {origin ? <><strong dir="ltr">{origin}</strong><div>{t.credentialsHint}</div></> : <div role="alert">{t.credentialsFailed}</div>}
      </> : <div className="tl-approval-desc">
        {String(unlock ? p.display_name || p.backend || "" : otp ? p.site || "" : p.prompt || "")}
        {otp && typeof p.hint === "string" && <div>{p.hint}</div>}
        {request.method === "secret" && <code>{String(p.env_var || "")}</code>}
      </div>}
      {(!login || origin) && <>
        {login && <input className="tl-field" autoComplete="off" spellCheck={false} ref={account}
          placeholder={t.credentialsUser} aria-label={t.credentialsUser} required />}
        <input ref={field} className="tl-field" type="password" autoComplete="new-password" spellCheck={false}
          aria-label={title} required placeholder={sudo ? t.sudoPlaceholder : login || unlock ? t.credentialsPassword : t.secretPlaceholder} />
        {!sudo && !unlock && <PrivateFill fill={text => { if (field.current) field.current.value = text.replace(/\r?\n$/, ""); }} />}
      </>}
      <div className="tl-approval-actions">
        <button type="submit" disabled={login && !origin} className="tl-button tl-primary">{login ? t.credentialsSave : t.submit}</button>
        <button type="button" className="tl-button" onClick={() => submit(true)}>{t.decline}</button>
      </div>
    </form>
  );
}

/**
 * A request Talaria does not answer, such as a password manager's: it names the request and any
 * command, so the user can run it in a terminal of their own, and Skip tells the agent at once
 * instead of leaving it to wait until the request times out.
 */
function ElsewhereCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const command = typeof request.params.command === "string" ? request.params.command : "";
  return (
    <div className="tl-approval">
      <div className="tl-approval-title">{t.elsewhereTitle}</div>
      <div className="tl-approval-desc">{t.elsewhereDesc.replace("{request}", request.method)}</div>
      {command && (
        <>
          <pre className="tl-approval-command">{command}</pre>
          <div className="tl-approval-desc">{t.elsewhereCommand}</div>
        </>
      )}
      <div className="tl-approval-actions">
        <button className="tl-button" onClick={() => chat.skipRequest(request)}>
          {t.skip}
        </button>
      </div>
    </div>
  );
}

/** The caret at the end of the message box, once the text put back in it has been drawn. */
function focusComposerEnd() {
  window.requestAnimationFrame(() => {
    const box = document.querySelector<HTMLTextAreaElement>(".tl-composer textarea");
    if (!box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  });
}
