import { askConfirm } from "./question";
import { envCommand } from "./commands";
import { useConnected } from "./connection";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { type Roster } from "./bots";
import {
  buildRoomRows,
  formerSeats,
  isPeerSeat,
  memberLabel,
  membersError,
  roomError,
  rosterRequest,
  useRoom,
  ROOM_FILE_MAX,
  ROOM_FILES_TOTAL,
  type RoomConnection,
  type RoomFile,
  type Capabilities,
  type Member,
  type PendingAction,
  type Room,
  type RoomEvent,
  type RoomMessage,
} from "./groups";
import { RoomMarkdown, copyText } from "./MarkdownView";
import { notify } from "./notify";
import { recordNotice } from "./noticeLog";
import { BotAvatar } from "./BotList";
import { MemberDisc, PickRow, RESERVED, memberColor, useNames } from "./RoomsList";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { clockTime, fullTime, saveBlob, uuid } from "./util";

// ---- The conversation ----------------------------------------------------------------------------
// The list section and the new-room dialog are in RoomsList.tsx: this file loads when a room opens.

export function RoomView({
  roomId,
  caps,
  roster,
  onBack,
  onGone,
  lead,
}: {
  roomId: string;
  caps: Capabilities | null;
  roster: Roster;
  onBack: () => void;
  onGone: () => void;
  /** Replaces the way back and the title (focus mode's switcher). */
  lead?: React.ReactNode;
}) {
  const { state, conn } = useRoom(roomId);
  const names = useNames(roster);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<{ threadId: string; name?: string } | null>(null);
  const [details, setDetails] = useState(false);
  const [disbanding, setDisbanding] = useState(false);
  const [disbandError, setDisbandError] = useState<string | null>(null);
  const [returnedReason, setReturnedReason] = useState<string | null>(null);
  const [files, setFiles] = useState<RoomFile[]>([]);
  const [uploading, setUploading] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  // The limits count staged and in-flight files as they are now, not as the last render saw them:
  // one pick, or two picks at once, could otherwise go past them.
  const staged = useRef<RoomFile[]>([]);
  const inFlight = useRef({ count: 0, bytes: 0 });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const changeFiles = (change: (current: RoomFile[]) => RoomFile[]) => {
    staged.current = change(staged.current);
    setFiles(staged.current);
  };
  const filePicker = useRef<HTMLInputElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);

  const room = state?.room ?? null;
  const rows = useMemo(() => buildRoomRows(state?.events ?? [], room, names.name), [state?.events, room, names]);
  const driver = state?.driver ?? null;
  const activity = driver?.member_activity ?? [];
  const actions = driver?.pending_actions ?? [];
  const approvals = actions.filter((a) => a.kind === "approval");
  const blocked = actions.filter((a) => a.kind !== "approval");
  const disbanded = !!room?.disbanded_at;
  const member = (id?: string) => room?.members.find((m) => m.member_id === id);

  // Background notifications: a member's new message, or a new approval. The first read only sets the mark.
  const seen = useRef<{ seq: number; approvals: Set<string> } | null>(null);
  useEffect(() => {
    if (!state || state.loading || !room) return;
    const messages = rows.filter((r): r is RoomMessage => r.kind === "message");
    const top = messages.reduce((n, r) => Math.max(n, r.seq), 0);
    const ids = new Set(approvals.map((a) => `${a.task_id}:${a.request_id ?? a.approval?.request_id ?? ""}`));
    const before = seen.current;
    seen.current = { seq: Math.max(top, before?.seq ?? 0), approvals: ids };
    if (!before) return;
    const fresh = messages.filter((r) => r.seq > before.seq && !r.mine);
    const last = fresh[fresh.length - 1];
    const asks = [...ids].some((id) => !before.approvals.has(id));
    // Noted for the notification panel whether or not the browser says anything: the room, never the words.
    const target = { where: "room" as const, title: room.name, profile: "", id: roomId };
    if (last) recordNotice({ kind: "room", ...target });
    if (asks) recordNotice({ kind: "ask", ...target });
    if (last) notify(t.notifyRoomReply.replace("{room}", room.name), `${last.label}: ${last.text}`, `talaria-room-${roomId}`, target);
    if (asks) notify(t.notifyNeedsApproval, room.name, `talaria-room-ask-${roomId}`, target);
  }, [rows, approvals, state, room, roomId]);

  // Words the gateway proved it never posted go back into the field.
  useEffect(() => {
    if (!state?.returned || !conn) return;
    const { text, attachments, reason } = state.returned;
    // Never dropped for what was typed meanwhile: below the draft, and after the files already picked.
    if (text) setDraft((current) => (current.trim() ? `${current}\n${text}` : text));
    if (attachments?.length) changeFiles((current) => [...current, ...attachments]);
    setReturnedReason(reason ?? null);
    conn.takeReturned();
  }, [state?.returned, conn]);

  useEffect(() => {
    if (!details) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".tl-room-details, .tl-room .tl-head-controls")) setDetails(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [details]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (olderAnchor.current) {
      el.scrollTop = el.scrollHeight - olderAnchor.current.height + olderAnchor.current.top;
      olderAnchor.current = null;
      return;
    }
    if (stick.current) el.scrollTop = el.scrollHeight;
  }, [rows, activity.length, approvals.length, state?.pending]);

  const connected = useConnected();
  const canSend =
    connected && !!caps && caps.driver && caps.methods.has("groups.send") && !disbanded && !state?.pending && !state?.sending && !state?.journalBroken;
  const working = !!driver && (driver.working || activity.length > 0);
  const showStop =
    !!caps?.methods.has("groups.stop") && !disbanded && (working || !!state?.pending || (state?.stop ?? "none") !== "none");

  const send = () => {
    if (!conn || !canSend || uploading > 0 || (!draft.trim() && !files.length)) return;
    if (envCommand(draft) !== null) {
      setDraft("");
      setReturnedReason(t.envSingle);
      return;
    }
    const text = draft;
    setDraft("");
    setReturnedReason(null);
    void conn.send(text, reply?.threadId, staged.current);
    changeFiles(() => []);
    setReply(null);
    stick.current = true;
  };

  const canAttach = !!caps?.methods.has("groups.attachment.upload");
  const addFiles = async (list: File[]) => {
    if (!conn) return;
    setFileError(null);
    for (const file of list) {
      if (!mounted.current) return;
      const count = staged.current.length + inFlight.current.count;
      const total = staged.current.reduce((n, f) => n + (f.size ?? 0), 0) + inFlight.current.bytes;
      if (count >= 8) {
        setFileError(t.roomFilesMax);
        break;
      }
      if (file.size > ROOM_FILE_MAX || total + file.size > ROOM_FILES_TOTAL) {
        setFileError(t.roomFileTooBig.replace("{name}", file.name));
        continue;
      }
      inFlight.current.count++;
      inFlight.current.bytes += file.size;
      setUploading((n) => n + 1);
      try {
        const done = await conn.upload(file);
        // Left the room meanwhile: the file belongs to a composer that is gone.
        if (mounted.current) changeFiles((prev) => [...prev, done]);
      } catch (e) {
        if (mounted.current) setFileError(`${file.name}: ${roomError(e)}`);
      } finally {
        inFlight.current.count--;
        inFlight.current.bytes -= file.size;
        if (mounted.current) setUploading((n) => n - 1);
      }
    }
  };

  const insert = (word: string) => {
    setDraft((current) => `${current}${current && !/\s$/.test(current) ? " " : ""}${word} `);
    input.current?.focus();
  };

  const pill = (m: Member) => {
    if (approvals.some((a) => a.member_id === m.member_id)) return { text: t.pillApproval, tone: "danger" };
    if (blocked.some((a) => a.member_id === m.member_id)) return { text: t.pillStuck, tone: "danger" };
    const row = activity.find((a) => a.member_id === m.member_id);
    if (!row) return null;
    if (row.status === "queued") return { text: t.pillWaiting, tone: "" };
    if (row.status === "stopping") return { text: t.pillStopping, tone: "" };
    if (row.status === "running") return { text: row.tool || t.writing, tone: "live" };
    return null;
  };

  const disband = async () => {
    if (!conn || !room) return;
    if (!await askConfirm(t.disbandConfirm.replace("{name}", room.name))) return;
    setDisbanding(true);
    setDisbandError(null);
    try {
      await conn.disband();
      setDetails(false);
      onGone();
    } catch (e) {
      setDisbandError(roomError(e));
    } finally {
      setDisbanding(false);
    }
  };

  if (!state) return null;

  return (
    <section className="tl-chat tl-room">
      <div className="tl-chat-head">
        {lead ?? (
          <>
            <button className="tl-back" onClick={onBack}>
              <Icon name="caret-left" /> {t.viewChats}
            </button>
            <span className="tl-chat-title">{room?.name ?? ""}</span>
          </>
        )}
        <div className="tl-head-controls">
          <div className="tl-popover-wrap">
            <button className="tl-chip" onClick={() => setDetails(!details)}>
              <span className="tl-chip-label">{t.details}</span>
              <span className="tl-chevron"><Icon name="caret-down" /></span>
            </button>
            {details && room && (
              <div className="tl-popover tl-room-details">
                {caps?.methods.has("groups.rename") && !disbanded && conn && (
                  <RoomRename key={room.name} room={room} conn={conn} />
                )}
                <RoomMembers
                  key={room.room_id}
                  room={room}
                  events={state.events}
                  lead={state.context?.routing === "lead" ? state.context.lead_member_id ?? null : null}
                  seatable={caps?.seatable ?? []}
                  conn={conn}
                  roster={roster}
                  names={names}
                  pill={pill}
                  canEdit={
                    !!caps?.driver && !!caps.methods.has("groups.members.update") && !disbanded && !!conn && typeof room.revision === "number"
                  }
                />
                {caps?.methods.has("groups.context") && !disbanded && conn && (
                  <RoomContextEditor
                    key={JSON.stringify(state.context ?? {})}
                    room={room}
                    context={state.context}
                    conn={conn}
                    label={(id) => memberLabel(room, id, names.name)}
                  />
                )}
                {!caps?.methods.has("groups.context") && state.context && (state.context.purpose || state.context.notes || state.context.routing) && (
                  <div className="tl-popover-section">
                    {state.context.purpose && (
                      <div className="tl-detail-field">
                        <span className="tl-popover-label">{t.purpose}</span>
                        <span>{state.context.purpose}</span>
                      </div>
                    )}
                    {state.context.notes && (
                      <div className="tl-detail-field">
                        <span className="tl-popover-label">{t.notes}</span>
                        <span>{state.context.notes}</span>
                      </div>
                    )}
                    {state.context.routing && (
                      <div className="tl-detail-field">
                        <span className="tl-popover-label">{t.routing}</span>
                        <span>
                          {(t as Record<string, string>)[`routing_${state.context.routing}`] ?? state.context.routing}
                          {state.context.routing === "lead" && state.context.lead_member_id
                            ? ` · ${memberLabel(room, state.context.lead_member_id, names.name)}`
                            : ""}
                        </span>
                      </div>
                    )}
                  </div>
                )}
                <div className="tl-popover-section tl-detail-meta">
                  {driver?.max_rounds ? <div>{t.maxRounds.replace("{count}", String(driver.max_rounds))}</div> : null}
                  {room.created_at ? (
                    <div>
                      {t.created} {fullTime(room.created_at)}
                    </div>
                  ) : null}
                  <button className="tl-room-id" title={t.copy} onClick={() => copyText(room.room_id)}>
                    {room.room_id}
                  </button>
                </div>
                {caps?.methods.has("groups.disband") && !disbanded && (
                  <div className="tl-popover-section">
                    {disbandError && <div className="tl-note tl-error">{disbandError}</div>}
                    <button className="tl-button tl-danger-button" onClick={disband} disabled={disbanding}>
                      {disbanding ? t.disbanding : t.disband}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {room && !disbanded && (
        <div className="tl-pills">
          {room.members.map((m) => {
            const p = pill(m);
            return (
              <span key={m.member_id} className={`tl-pill ${p ? `tl-pill-${p.tone || "on"}` : ""}`}>
                <span className="tl-pill-dot" style={{ background: memberColor(m, roster) }} />
                {memberLabel(room, m.member_id, names.name)}
                {p && <span className="tl-pill-state">{p.text}</span>}
              </span>
            );
          })}
          {state.stop === "requested" && <span className="tl-pill">{t.stopRequested}</span>}
          {showStop && (
            <button className="tl-button tl-pill-stop" onClick={() => conn?.stop()} disabled={state.stop === "requesting"}>
              {state.stop === "requesting" ? t.stopping : t.stop}
            </button>
          )}
        </div>
      )}

      {state.notice && (
        <div className="tl-toast" onClick={() => conn?.clearNotice()}>
          {state.notice}
        </div>
      )}

      <div
        ref={scroller}
        className="tl-scroll"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="tl-thread">
          {state.hasEarlier && (
            <button
              className="tl-more"
              onClick={() => {
                const el = scroller.current;
                if (el) olderAnchor.current = { height: el.scrollHeight, top: el.scrollTop };
                conn?.loadEarlier();
              }}
            >
              {t.loadOlder}
            </button>
          )}
          {state.loading && <Skeleton kind="chat" />}
          {state.gone && <div className="tl-note tl-error">{state.gone}</div>}
          {rows.map((row) =>
            row.kind === "notice" ? (
              <div key={row.key} className="tl-notice">
                {row.text}
                {row.continueId && caps?.methods.has("groups.continue") && !disbanded && (
                  <button className="tl-inline-action" onClick={() => conn?.continueDiscussion(row.continueId!)}>
                    {t.roomContinue}
                  </button>
                )}
                {row.detail && (
                  <details className="tl-notice-detail">
                    <summary>{t.details}</summary>
                    <pre>{row.detail.slice(0, 4000)}</pre>
                  </details>
                )}
              </div>
            ) : (
              <MessageView
                key={row.key}
                row={row}
                member={member(row.memberId)}
                roster={roster}
                onReply={() => {
                  if (!row.threadId) return;
                  const m = member(row.memberId);
                  setReply({ threadId: row.threadId, name: row.mine ? undefined : row.label });
                  if (m) insert(`@${m.handle}`);
                  else input.current?.focus();
                }}
                canReply={canSend}
                onDownload={
                  caps?.methods.has("groups.attachment.download") && conn
                    ? (file) => saveRoomFile(conn, row.eventId, file).catch((e) => setFileError(roomError(e)))
                    : undefined
                }
              />
            ),
          )}
          {activity
            .filter((a) => a.status === "running")
            .map((a) => (
              <div key={`w${a.member_id}`} className="tl-status tl-pulse">
                {t.isWriting.replace("{name}", memberLabel(room, a.member_id, names.name))}
                {a.tool ? ` · ${a.tool}` : ""}
              </div>
            ))}
          {disbanded && !rows.some((r) => r.kind === "notice" && r.text === t.roomDisbanded) && (
            <div className="tl-notice">{t.roomDisbandedNote}</div>
          )}
          {state.stale && !state.gone && <div className="tl-note">{state.stale}</div>}
        </div>
      </div>

      {!disbanded && !state.gone && (
        <div className="tl-composer-wrap">
          {approvals.map((action) => (
            <RoomApproval
              key={`${action.task_id}:${action.request_id}`}
              action={action}
              name={memberLabel(room, action.member_id, names.name)}
              busy={state.answering.includes(`${action.task_id}:${action.request_id ?? action.approval?.request_id}`)}
              onAnswer={(choice) => conn?.approve(action, choice)}
            />
          ))}
          {blocked.map((action) => (
            <div key={`${action.kind}:${action.task_id}`} className="tl-attention">
              {action.task_id.startsWith("prepare:")
                ? t.roomPrepare.replace("{error}", driver?.last_error ?? "")
                : t.roomStuck.replace("{name}", memberLabel(room, action.member_id, names.name))}
              {caps?.methods.has("groups.retry") && (
                <button className="tl-inline-action" onClick={() => conn?.settle(action, "retry")}>
                  {t.retry}
                </button>
              )}
              {caps?.methods.has("groups.discard") && !action.task_id.startsWith("prepare:") && (
                <button
                  className="tl-inline-action"
                  onClick={async () => await askConfirm(t.roomDiscardConfirm) && conn?.settle(action, "discard")}
                >
                  {t.discard}
                </button>
              )}
            </div>
          ))}
          {driver?.blocked && actions.length === 0 && <div className="tl-attention">{t.roomSettling}</div>}
          {state.journalBroken && (
            <div className="tl-attention">
              {t.roomJournalBroken}
              <button className="tl-inline-action" onClick={() => conn?.discardBroken()}>
                {t.discard}
              </button>
            </div>
          )}
          {state.pending && (
            <div className="tl-attention tl-unconfirmed">
              <div className="tl-unconfirmed-text">{state.pending.text}</div>
              {!state.sending && !state.discarding && (
                <div className="tl-unconfirmed-row">
                  <span>
                    <b>{t.notConfirmed}</b> · {t.notConfirmedHint}
                  </span>
                  <button className="tl-inline-action" onClick={() => conn?.retrySend()}>
                    {t.retry}
                  </button>
                  <button className="tl-inline-action" onClick={() => conn?.discardSend()}>
                    {t.discard}
                  </button>
                </div>
              )}
            </div>
          )}
          {returnedReason && (
            <div className="tl-note tl-error" onClick={() => setReturnedReason(null)}>
              {returnedReason}
            </div>
          )}
          {fileError && (
            <div className="tl-note tl-error" onClick={() => setFileError(null)}>
              {fileError}
            </div>
          )}
          <div className="tl-composer">
            {room && (
              <div className="tl-mention-row">
                {room.members.map((m) => (
                  <button key={m.member_id} className="tl-mention" onClick={() => insert(`@${m.handle}`)}>
                    @{m.handle}
                  </button>
                ))}
                <button className="tl-mention" onClick={() => insert("@all")}>
                  @all
                </button>
                {reply && (
                  <span className="tl-reply-chip">
                    {reply.name ? t.replyingTo.replace("{name}", reply.name) : t.reply}
                    <button aria-label={t.remove} title={t.remove} onClick={() => setReply(null)}>
                      <Icon name="x" />
                    </button>
                  </span>
                )}
              </div>
            )}
            {(files.length > 0 || uploading > 0) && (
              <div className="tl-attachments tl-room-files">
                {files.map((f) => (
                  <span key={f.attachment_id} className="tl-file-chip">
                    {f.name}
                    <button aria-label={`${t.remove}: ${f.name}`} title={t.remove} onClick={() => changeFiles((prev) => prev.filter((x) => x !== f))}>
                      <Icon name="x" />
                    </button>
                  </span>
                ))}
                {uploading > 0 && <span className="tl-file-chip tl-pulse">{t.uploading}</span>}
              </div>
            )}
            <div className="tl-input-row">
              {canAttach && (
                <>
                  <button className="tl-icon-button tl-room-attach" aria-label={t.attach} title={t.attach} onClick={() => filePicker.current?.click()}>
                    <Icon name="plus" />
                  </button>
                  <input
                    ref={filePicker}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => {
                      addFiles(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </>
              )}
              <textarea
                ref={input}
                className="tl-input"
                rows={1}
                placeholder={t.roomHint}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                className="tl-button tl-primary"
                onClick={send}
                disabled={!canSend || uploading > 0 || (!draft.trim() && !files.length)}
              >
                {t.send}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function MessageView({
  row,
  member,
  roster,
  onReply,
  canReply,
  onDownload,
}: {
  row: RoomMessage;
  member: Member | undefined;
  roster: Roster;
  onReply: () => void;
  canReply: boolean;
  onDownload?: (file: RoomFile) => void;
}) {
  const color = row.mine ? undefined : memberColor(member, roster);
  return (
    <div className={`tl-turn ${row.mine ? "tl-turn-user" : "tl-turn-member"} ${row.head ? "" : "tl-turn-cont"}`}>
      {row.head && !row.mine && (
        <div className="tl-member-head">
          {member ? <MemberDisc member={member} roster={roster} size={20} /> : null}
          <span className="tl-member-name">{row.label}</span>
        </div>
      )}
      {row.replyTo && <div className="tl-reply-to">{t.replyTo.replace("{text}", row.replyTo)}</div>}
      {row.text &&
        (row.mine ? (
          <div className="tl-bubble tl-user" title={fullTime(row.time)}>
            {row.text}
          </div>
        ) : (
          <div
            className="tl-member-bubble"
            style={color ? { background: `color-mix(in srgb, ${color} 13%, var(--tl-bg))` } : undefined}
            title={fullTime(row.time)}
          >
            <RoomMarkdown text={row.text} />
          </div>
        ))}
      {row.attachments.length > 0 && (
        <div className="tl-attachments">
          {row.attachments.map((a, i) =>
            onDownload && a.attachment_id ? (
              <button key={i} className="tl-file-chip tl-file-chip-link" title={t.download} onClick={() => onDownload(a)}>
                <Icon name="download-simple" /> {a.name}
                {a.size ? ` · ${Math.max(1, Math.round(a.size / 1024))} KB` : ""}
              </button>
            ) : (
              <span key={i} className="tl-file-chip">
                {a.name}
                {a.size ? ` · ${Math.max(1, Math.round(a.size / 1024))} KB` : ""}
              </span>
            ),
          )}
        </div>
      )}
      <div className="tl-actions">
        <button className="tl-action" onClick={() => copyText(row.text)}>
          {t.copy}
        </button>
        {canReply && row.threadId && (
          <button className="tl-action" onClick={onReply}>
            {t.reply}
          </button>
        )}
        <span className="tl-time">{clockTime(row.time)}</span>
      </div>
    </div>
  );
}

function RoomApproval({
  action,
  name,
  busy,
  onAnswer,
}: {
  action: PendingAction;
  name: string;
  busy: boolean;
  onAnswer: (choice: string) => void;
}) {
  const approval = action.approval ?? {};
  const shown = !!(approval.command || approval.description);
  // The user must see what is allowed: without a command or a description only Deny is offered.
  const choices = (approval.choices?.length ? approval.choices : ["once", "deny"]).filter(
    (c) => (c === "once" && shown) || c === "deny",
  );
  return (
    <div className="tl-approval">
      <div className="tl-approval-title">{t.roomApproval.replace("{name}", name)}</div>
      {approval.description && <div className="tl-approval-desc">{approval.description}</div>}
      {approval.command && <pre className="tl-approval-command">{approval.command}</pre>}
      <div className="tl-approval-actions">
        {choices.map((choice) => (
          <button
            key={choice}
            className={`tl-button ${choice === "once" ? "tl-primary" : ""}`}
            disabled={busy}
            onClick={() => onAnswer(choice)}
          >
            {choice === "once" ? t.allowOnce : t.deny}
          </button>
        ))}
      </div>
    </div>
  );
}

async function saveRoomFile(conn: RoomConnection, eventId: string, file: RoomFile) {
  saveBlob(await conn.download(eventId, file), file.name);
}

function RoomRename({ room, conn }: { room: Room; conn: RoomConnection }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(room.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!editing) {
    return (
      <div className="tl-popover-section">
        <div className="tl-detail-field">
          <span className="tl-popover-label">
            {t.roomName}
            <button className="tl-inline-action" onClick={() => setEditing(true)}>
              {t.rename}
            </button>
          </span>
          <span>{room.name}</span>
        </div>
      </div>
    );
  }
  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await conn.rename(name);
      setEditing(false);
    } catch (e) {
      setError(roomError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tl-popover-section">
      <span className="tl-popover-label">{t.roomName}</span>
      <input
        className="tl-field"
        maxLength={200}
        value={name}
        autoFocus
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && save()}
      />
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={() => (setEditing(false), setName(room.name))} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={busy || !name.trim()}>
          {t.save}
        </button>
      </div>
    </div>
  );
}

/**
 * The members, and changing them (`groups.members.update`, where Hermes lists it). The whole roster
 * is sent: the seats kept as they are, and the bots added. Hermes keeps 2 to 6, will not let a bot
 * from another Hermes come or go, and will not let the lead go while the room routes to it.
 */
function RoomMembers({
  room,
  events,
  lead,
  seatable,
  conn,
  roster,
  names,
  pill,
  canEdit,
}: {
  room: Room;
  events: RoomEvent[];
  lead: string | null;
  seatable: string[];
  conn: RoomConnection | null;
  roster: Roster;
  names: ReturnType<typeof useNames>;
  pill: (m: Member) => { text: string; tone: string } | null;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per change: a retry of the same roster on the same revision sends the same one.
  const change = useRef<{ key: string; id: string } | null>(null);
  const former = useMemo(() => formerSeats(events, room), [events, room]);
  const label = (id: string) => memberLabel(room, id, names.name);

  if (!editing) {
    return (
      <div className="tl-popover-section">
        <span className="tl-popover-label">
          {t.members.replace("{count}", String(room.members.length))}
          {canEdit && (
            <button
              className="tl-inline-action"
              onClick={() => {
                setRemoved(new Set());
                setAdded([]);
                setError(null);
                setEditing(true);
              }}
            >
              {t.edit}
            </button>
          )}
        </span>
        {room.members.map((m) => (
          <div key={m.member_id} className="tl-detail-member">
            <MemberDisc member={m} roster={roster} size={22} />
            <span className="tl-pick-name">{label(m.member_id)}</span>
            <span className="tl-pick-sub">@{m.handle}</span>
            {isPeerSeat(m) && <span className="tl-pick-sub">{t.onAnotherHermes}</span>}
            {pill(m) && <span className="tl-pill">{pill(m)!.text}</span>}
          </div>
        ))}
      </div>
    );
  }

  const title = (profile: string) => names.name(profile) ?? profile;
  const seated = new Set(room.members.filter((m) => !isPeerSeat(m)).map((m) => m.profile));
  // Added meanwhile by someone else: it is in the room already.
  const adding = added.filter((p) => !seated.has(p));
  // The server's list is asked again when the bots change; until it answers, a deleted bot is already out.
  const candidates = seatable.filter((p) => !seated.has(p) && (!roster.names || roster.names.has(p)));
  const handleOf = (profile: string) => former.find((m) => m.profile === profile && !isPeerSeat(m))?.handle ?? profile;
  const count = room.members.filter((m) => !removed.has(m.member_id)).length + adding.length;
  const why = (profile: string): string | null => {
    const handle = handleOf(profile).toLowerCase();
    if (RESERVED.has(handle)) return t.reservedName;
    const taken = room.members.some((m) => !removed.has(m.member_id) && m.handle.toLowerCase() === handle);
    if (taken || adding.some((p) => p !== profile && handleOf(p).toLowerCase() === handle)) return t.sameName;
    return null;
  };
  const changed = room.members.some((m) => removed.has(m.member_id)) || adding.length > 0;
  const valid = changed && count >= 2 && count <= 6 && adding.every((p) => !why(p));

  const save = async () => {
    if (!valid || busy || !conn || typeof room.revision !== "number") return;
    const members = rosterRequest(room, removed, adding.map((profile) => ({ profile, title: names.name(profile) })), former);
    const key = JSON.stringify([room.revision, members]);
    if (change.current?.key !== key) change.current = { key, id: uuid() };
    setBusy(true);
    setError(null);
    try {
      await conn.updateMembers(members, change.current.id, room.revision);
      setEditing(false);
    } catch (e) {
      setError(membersError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-popover-section">
      <span className="tl-popover-label">
        {t.pickMembers} ({count})
      </span>
      <div className="tl-pick-list">
        {room.members.map((m) => {
          const kept = !removed.has(m.member_id);
          const fixed = isPeerSeat(m) || m.member_id === lead;
          return (
            <PickRow
              key={m.member_id}
              checked={kept}
              disabled={busy || fixed || (!kept && count >= 6)}
              onChange={() => {
                const next = new Set(removed);
                if (kept) next.add(m.member_id);
                else next.delete(m.member_id);
                setRemoved(next);
              }}
              disc={<MemberDisc member={m} roster={roster} size={22} />}
              name={label(m.member_id)}
              sub={isPeerSeat(m) ? t.onAnotherHermes : `@${m.handle}`}
              why={m.member_id === lead ? t.routing_lead : null}
            />
          );
        })}
      </div>
      {candidates.length > 0 && (
        <>
          <span className="tl-popover-label">{t.addBots}</span>
          <div className="tl-pick-list">
            {candidates.map((profile) => {
              const bot = names.bot(profile);
              const picked = adding.includes(profile);
              const reserved = RESERVED.has(handleOf(profile).toLowerCase());
              return (
                <PickRow
                  key={profile}
                  checked={picked}
                  disabled={busy || reserved || (!picked && count >= 6)}
                  onChange={() => setAdded(picked ? adding.filter((p) => p !== profile) : [...adding, profile])}
                  disc={bot ? <BotAvatar bot={bot} avatars={roster.avatars} size={22} /> : null}
                  name={title(profile)}
                  sub={title(profile) !== profile ? profile : undefined}
                  why={picked || reserved ? why(profile) : null}
                />
              );
            })}
          </div>
        </>
      )}
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={() => setEditing(false)} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={busy || !valid}>
          {t.save}
        </button>
      </div>
    </div>
  );
}

function RoomContextEditor({
  room,
  context,
  conn,
  label,
}: {
  room: Room;
  context: { purpose?: string; notes?: string; routing?: string; lead_member_id?: string } | null;
  conn: RoomConnection;
  label: (id: string) => string;
}) {
  const [editing, setEditing] = useState(false);
  const [purpose, setPurpose] = useState(context?.purpose ?? "");
  const [notes, setNotes] = useState(context?.notes ?? "");
  const [routing, setRouting] = useState(context?.routing ?? "");
  const [lead, setLead] = useState(context?.lead_member_id ?? room.members[0]?.member_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const routingName = (value?: string) => (value ? (t as Record<string, string>)[`routing_${value}`] ?? value : "");

  if (!editing) {
    return (
      <div className="tl-popover-section">
        <span className="tl-popover-label">
          {t.purpose}
          <button className="tl-inline-action" onClick={() => setEditing(true)}>
            {t.edit}
          </button>
        </span>
        {context?.purpose ? <span>{context.purpose}</span> : <span className="tl-pick-sub">—</span>}
        {context?.notes && (
          <div className="tl-detail-field">
            <span className="tl-popover-label">{t.notes}</span>
            <span>{context.notes}</span>
          </div>
        )}
        {context?.routing && (
          <div className="tl-detail-field">
            <span className="tl-popover-label">{t.routing}</span>
            <span>
              {routingName(context.routing)}
              {context.routing === "lead" && context.lead_member_id ? ` · ${label(context.lead_member_id)}` : ""}
            </span>
          </div>
        )}
      </div>
    );
  }
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await conn.setContext({ purpose: purpose.trim(), notes: notes.trim(), routing: routing || undefined, lead_member_id: lead });
      setEditing(false);
    } catch (e) {
      setError(roomError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tl-popover-section">
      <span className="tl-popover-label">{t.purpose}</span>
      <textarea className="tl-field tl-form-area" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
      <span className="tl-popover-label">{t.notes}</span>
      <textarea className="tl-field tl-form-area" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <span className="tl-popover-label">{t.routing}</span>
      <select className="tl-field" value={routing} onChange={(e) => setRouting(e.target.value)}>
        {!context?.routing && <option value="">—</option>}
        {["everyone", "lead", "auto"].map((value) => (
          <option key={value} value={value}>
            {routingName(value)}
          </option>
        ))}
      </select>
      {routing === "lead" && (
        <select className="tl-field" value={lead} onChange={(e) => setLead(e.target.value)}>
          {room.members.map((m) => (
            <option key={m.member_id} value={m.member_id}>
              {label(m.member_id)}
            </option>
          ))}
        </select>
      )}
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={() => setEditing(false)} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={busy}>
          {t.save}
        </button>
      </div>
    </div>
  );
}
