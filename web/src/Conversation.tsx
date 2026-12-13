import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { useConnected } from "./connection";
import { reportPreview } from "./reports";
import { openPathLink, watchAttachment } from "./agentFiles";
import { PrivateFill } from "./PrivateInbox";
import { credentialRequest, loginSecret, siteOrigin } from "./credentials";
import { chatProfile } from "./sdk";
import { editable } from "./rewind";
import type { ServerRequest } from "./gateway";
import { copyText, Markdown } from "./MarkdownView";
import { errorHint } from "./problemText";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import type { AssistantItem, Attachment, Item, OutputItem, ReportItem, SubagentItem, ToolItem, UserItem } from "./transcript";
import type { Chat } from "./useChat";
import { clockTime, dayKey, dayLabel, fullTime } from "./util";
import { ReadAloudButton, useReadAloud } from "./VoiceControls";

const REACTIONS = ["👍", "👎", "❤️", "😂", "🎉", "🤔"];

/** `onOpenFolder` opens a folder of the Hermes host in the Files tab (a folder path a reply named). */
export function Conversation({ chat, onOpenFolder }: { chat: Chat; onOpenFolder?: (folder: string) => void }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const thread = useRef<HTMLDivElement | null>(null);
  const olderAnchor = useRef<{ row: Element; top: number } | null>(null);
  const following = useRef(true);
  const lastTop = useRef(0);
  const [below, setBelow] = useState(false);
  const { storedItems, tail } = chat;
  const connected = useConnected();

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
    if (!chat.loading) jump();
  }, [chat.selected, chat.loading, chat.scrollRequest, jump]);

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
  const read = useReadAloud(setNotice);

  const { running, branch, quote, react, canEdit, editMessage: edit } = chat;
  const actions = { running, branch, quote, react, canEdit, edit, sessionId, onPath, read };
  const today = dayKey(Date.now() / 1000);
  const stored = useMemo(() => groupRows(storedItems, ""), [storedItems, today]);
  const live = useMemo(() => groupRows(tail, stored.lastDay), [tail, stored.lastDay, today]);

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
          {!chat.loading && !chat.selected && chat.itemCount === 0 && <div className="tl-hint">{t.startHint}</div>}
          <MessageRows rows={stored.rows} followed={!!tail.length} {...actions} />
          <MessageRows rows={live.rows} followed={false} {...actions} />
          {chat.running && (chat.status || (!stored.active && !live.active)) && (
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

function groupRows(items: Item[], lastDay: string) {
  let active = false;
  const rows = items.map((item) => {
    const time = "time" in item ? item.time : undefined;
    let day: { key: string; label: string } | null = null;
    if (time) {
      const key = dayKey(time);
      if (key !== lastDay) {
        day = { key, label: dayLabel(time) };
        lastDay = key;
      }
    }
    const changing = !!((item.kind === "assistant" && item.streaming) || (item.kind === "tool" && item.running));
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
      <ItemView item={item} skippable={!changing && (followed || index < rows.length - 1)} {...actions} />
    </React.Fragment>
  ));
});

/** What a row needs from the chat: stable callbacks, so a row is redrawn only when its item changes. */
interface RowActions {
  running: boolean;
  branch: Chat["branch"];
  quote: Chat["quote"];
  react: Chat["react"];
  /** The stored chat on screen: where the files a row names are looked up. */
  sessionId?: string;
  /** Nothing runs or waits in the chat, so a message can be taken back and edited. */
  canEdit: boolean;
  edit: Chat["editMessage"];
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
      return <ToolView item={item} cls={cls} />;
    case "notice":
      return <div className={`tl-notice${cls}`} title={item.time ? fullTime(item.time) : undefined}>{item.text}</div>;
    case "output":
      return <OutputView item={item} cls={cls} />;
    case "subagent":
      return <SubagentView item={item} cls={cls} />;
    case "report":
      return <ReportCard item={item} cls={cls} />;
  }
});

/** A scheduled job's report delivered into the chat: a few lines, the rest on demand. */
function ReportCard({ item, cls }: { item: ReportItem; cls: string }) {
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => reportPreview(item.body), [item.body]);
  return (
    <div className={`tl-report-card${cls}`}>
      <div className="tl-report-card-head">
        <span className="tl-report-card-label">{t.scheduledReport}</span>
        <span className="tl-report-card-job">{item.job}</span>
        {item.time && (
          <span className="tl-row-meta" title={fullTime(item.time)}>
            {clockTime(item.time)}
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

function UserView({ item, cls, running, branch, sessionId, canEdit, edit }: { item: UserItem; cls: string } & RowActions) {
  return (
    <div className={`tl-turn tl-turn-user ${item.tag ? `tl-tag-${item.tag}` : ""}${cls}`}>
      {item.attachments.length > 0 && (
        <div className="tl-attachments">
          {item.attachments.map((attachment, index) => (
            <AttachmentView key={index} attachment={attachment} sessionId={sessionId} />
          ))}
        </div>
      )}
      {item.text && (
        <div className="tl-bubble tl-user" title={item.time ? fullTime(item.time) : undefined}>
          {item.text}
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
        {item.rowId !== undefined && !running && (
          <button className="tl-action" onClick={() => branch(item.rowId!)}>
            {t.branch}
          </button>
        )}
        {item.time && <span className="tl-time">{clockTime(item.time)}</span>}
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
  return <span className="tl-file-chip">{name}</span>;
}

function AssistantView({ item, cls, running, branch, quote, react, sessionId, onPath, read }: { item: AssistantItem; cls: string } & RowActions) {
  const [picking, setPicking] = useState(false);
  if (!item.text && !item.reasoning && !item.failed) return null;
  const mine = item.reactions?.find((r) => r.author === "user")?.emoji;
  const hint = item.failed ? errorHint(item.surface) : undefined;
  return (
    // The emoji picker pops out above the row: content-visibility would clip it.
    <div className={`tl-turn tl-turn-assistant${picking ? "" : cls}`}>
      {item.reasoning && (
        <details className="tl-reasoning" open={item.streaming && !item.text}>
          <summary>{item.streaming && !item.text ? t.reasoningLive : t.reasoning}</summary>
          <div className="tl-reasoning-body">{item.reasoning}</div>
        </details>
      )}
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
              {!running && (
                <button className="tl-action" onClick={() => branch(item.rowId!)}>
                  {t.branch}
                </button>
              )}
            </>
          )}
          {item.time && <span className="tl-time">{clockTime(item.time)}</span>}
        </Actions>
      )}
    </div>
  );
}

function ToolView({ item, cls }: { item: ToolItem; cls: string }) {
  const [open, setOpen] = useState(false);
  const title = item.label || item.name;
  return (
    <div className={`tl-toolcard ${item.running ? "tl-toolcard-running" : ""} ${item.failed ? "tl-toolcard-failed" : ""}${cls}`}>
      <button className="tl-toolcard-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`tl-tool-state ${item.running ? "tl-pulse" : ""}`} />
        <span className="tl-tool-name">{title}</span>
        {item.summary && <span className="tl-tool-summary">{item.summary}</span>}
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
  if (credentialRequest(request.method) || request.method === "sudo") return <SecretCard request={request} chat={chat} />;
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

function ClarifyCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
  const questions: Question[] = Array.isArray(request.params.questions) ? request.params.questions : [];
  const locked: Record<string, string | null> = request.params.answers ?? {};
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});

  const valueOf = (q: Question): string | null => {
    const text = typed[q.qid]?.trim();
    const picked = answers[q.qid] ?? [];
    if (q.multi_select) {
      const all = [...picked, ...(text ? [text] : [])];
      return all.length ? JSON.stringify(all) : null;
    }
    return text || picked[0] || null;
  };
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
                  {q.choices.map((choice) => {
                    const on = (answers[q.qid] ?? []).includes(choice);
                    return (
                      <button
                        key={choice}
                        className={`tl-choice ${on ? "tl-choice-on" : ""}`}
                        onClick={() =>
                          setAnswers((prev) => {
                            const current = prev[q.qid] ?? [];
                            const next = q.multi_select
                              ? on
                                ? current.filter((c) => c !== choice)
                                : [...current, choice]
                              : on
                                ? []
                                : [choice];
                            return { ...prev, [q.qid]: next };
                          })
                        }
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                className="tl-field"
                placeholder={q.choices?.length ? t.clarifyOther : t.clarifyAnswer}
                value={typed[q.qid] ?? ""}
                onChange={(e) => setTyped((prev) => ({ ...prev, [q.qid]: e.target.value }))}
              />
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
          {t.submit}
        </button>
        <button className="tl-button" onClick={() => chat.answerClarify(request, null)}>
          {t.skip}
        </button>
      </div>
    </div>
  );
}

/**
 * A key the agent asked for, or the sudo password of the Hermes host for a command (`sudo`, with the
 * command). The value lives only in this field until it is sent, and is never logged. Hermes keeps a
 * sudo password until it restarts; an empty one declines and is not kept.
 */
function SecretCard({ request, chat }: { request: ServerRequest; chat: Chat }) {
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
