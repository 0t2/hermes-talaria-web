import { askText, askConfirm } from "./question";
import { useConnected, useOnRecovery } from "./connection";
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { boardAfterArchive, boardSlug, boardTaskCount, DEFAULT_BOARD, runOutcomeLabel, slugProblem } from "./boardText";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { Markdown } from "./MarkdownView";
import { NewEntries, NewEntry } from "./NewEntry";
import {
  addComment,
  archiveBoard,
  createBoard,
  createTask,
  deleteTask,
  getBoard,
  getTask,
  getWorkflow,
  listBoards,
  reclaimTask,
  taskLog,
  updateBoard,
  updateTask,
  type BoardData,
  type BoardMeta,
  type Task,
  type TaskDetail,
  type TaskPatch,
  type Workflow,
} from "./ops";
import { sameJson, usePoll } from "./poll";
import { FOCUS_BOARD } from "./recent";
import { RecentView } from "./RecentView";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText, relativeTime, shortDateTime } from "./util";

interface Props {
  jump?: { board?: string; id: string } | null;
  onJumped?: () => void;
  head: React.ReactNode;
  onDetail: (open: boolean) => void;
  onOpenChat: (id: string, profile?: string) => void;
  /** Starts a chat with this text in the composer. */
  onAsk: (text: string) => void;
}

const STATUS_LABEL = (status: string) => (t as Record<string, string>)[`status_${status}`] ?? status;

/** What moving a task needs from the user, or null when nothing; undefined when cancelled. */
async function moveExtras(status: string): Promise<TaskPatch | null | undefined> {
  if (status === "done") {
    const summary = await askText(t.doneSummary);
    if (summary === null) return undefined;
    return summary.trim() ? { summary: summary.trim() } : {};
  }
  if (status === "blocked") {
    const reason = await askText(t.blockReason);
    if (reason === null) return undefined;
    return reason.trim() ? { block_reason: reason.trim() } : {};
  }
  return null;
}

/** Which the reader picked last, the Recent page ("recent") or a board ("board"): written on a real pick only. */
const VIEW = "talaria:board-view";

function stored(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Not remembered.
  }
}

export function BoardView({ head, onDetail, onOpenChat, onAsk, jump, onJumped }: Props) {
  const [boards, setBoards] = useState<BoardMeta[] | null>(null);
  const [board, setBoard] = useState<string>(() => (jump ? jump.board ?? "" : stored("talaria:board")));
  /** The Recent page is open. `board` is then the one a new task goes to, or the one of the task shown over it. */
  const [recent, setRecent] = useState(() => !jump && stored(VIEW) !== "board");
  const pickView = (view: "recent" | "board") => {
    setRecent(view === "recent");
    store(VIEW, view);
  };
  /** Counts the changes made in a task's panel, so that the Recent page looks again. */
  const [changes, setChanges] = useState(0);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string>("");
  const [archived, setArchived] = useState(false);
  const [openTask, setOpenTask] = useState<string | null>(jump?.id ?? null);
  const linkedBoard = useRef(jump?.board);
  useEffect(() => {
    if (jump) {
      store(VIEW, "board");
      onDetail(true);
      onJumped?.();
    }
  }, [jump]);
  const [creating, setCreating] = useState(false);
  /** The board form, open for a new board (`meta` null) or for the one being edited. */
  const [boardForm, setBoardForm] = useState<{ meta: BoardMeta | null } | null>(null);
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;

  const connected = useConnected();
  const loadBoards = useCallback(
    () =>
      listBoards()
        .then((reply) => {
          setBoards(reply.boards);
          if (!boardRef.current) setError(null);
          // Never look up a linked task in an unrelated board if its board has since been archived.
          if (!boardRef.current || (boardRef.current !== linkedBoard.current &&
              !reply.boards.some((b) => b.slug === boardRef.current))) setBoard(reply.current === FOCUS_BOARD ? DEFAULT_BOARD : reply.current);
        })
        .catch((e) => setError(errorText(e))),
    [],
  );

  useEffect(() => {
    loadBoards();
    getWorkflow()
      .then(setWorkflow)
      .catch(() => {});
  }, [loadBoards]);

  // Polled every 5 s, backing off to 30 s while nothing changes; a user action looks at once.
  // usePoll drops a slow reply for the board just left (or the other archive setting).
  const loadBoard = useCallback(() => getBoard(board, archived), [board, archived]);
  // Over the Recent page a board is read only for the names its forms offer.
  const reading = !!board && (!recent || creating || !!openTask);
  const refresh = usePoll(
    reading ? loadBoard : null,
    (reply) => {
      // An unchanged board keeps its object, so nothing re-renders.
      setData((prev) => (sameJson(prev, reply) ? prev : reply));
      setError(null);
    },
    (e) => setError(errorText(e)),
  );
  useOnRecovery(() => {
    void loadBoards();
    if (reading) refresh();
    if (!workflow) void getWorkflow().then(setWorkflow).catch(() => {});
  });

  useEffect(() => {
    // Not the board of a task that is only shown over the Recent page, nor the one that carries data.
    if (board && !recent && board !== FOCUS_BOARD) store("talaria:board", board);
  }, [board, recent]);
  // Another board starts blank; the archived toggle keeps the old cards until its view arrives.
  useEffect(() => setData(null), [board]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const allowed = (from: string, to: string) => {
    if (from === to || !workflow) return false;
    const column = workflow.columns.find((c) => c.key === to);
    return !!column?.drag_target && (workflow.manual[from] ?? []).includes(to);
  };

  const move = async (task: Task, status: string) => {
    const extras = await moveExtras(status);
    if (extras === undefined) return;
    // Show the move at once; a refusal puts the card back with the server's reason.
    setData((prev) =>
      prev && {
        ...prev,
        columns: prev.columns.map((c) => ({
          ...c,
          tasks: c.name === status ? [{ ...task, status }, ...c.tasks.filter((x) => x.id !== task.id)] : c.tasks.filter((x) => x.id !== task.id),
        })),
      },
    );
    try {
      await updateTask(board, task.id, { status, ...(extras ?? {}) });
    } catch (e) {
      setNotice(errorText(e));
    }
    refresh();
  };

  const select = (id: string | null) => {
    linkedBoard.current = undefined;
    setOpenTask(id);
  };

  /** Archives the open board after saying what goes with it, then shows the server's current board. */
  const archive = async (b: BoardMeta) => {
    const words = t.archiveBoardConfirm.replace("{name}", b.name || b.slug).replace("{n}", String(boardTaskCount(b)));
    if (!await askConfirm(words)) return;
    try {
      const reply = await archiveBoard(b.slug);
      boardRef.current = boardAfterArchive(b.slug, reply.current);
      setBoard(boardRef.current);
      select(null);
    } catch (e) {
      setNotice(errorText(e));
    }
    loadBoards();
  };

  const columns = (workflow?.columns.map((c) => c.key) ?? data?.columns.map((c) => c.name) ?? [])
    .concat(archived ? ["archived"] : [])
    .map((key) => ({ key, tasks: data?.columns.find((c) => c.name === key)?.tasks ?? [] }))
    .map((c) => ({ ...c, tasks: assignee ? c.tasks.filter((x) => (assignee === "-" ? !x.assignee : x.assignee === assignee)) : c.tasks }));
  const meta = boards?.find((b) => b.slug === board);
  // No task in any column Hermes sent (the archive too, when it is shown): empty columns alone say nothing.
  const emptyBoard = !recent && !!board && !!data && data.columns.every((c) => c.tasks.length === 0);

  return (
    <>
      <aside className="tl-list">
        {head}
        <div className="tl-list-body">
          <NewEntries>
            <NewEntry label={t.newTask} onClick={() => setCreating(true)} disabled={!board} />
            <NewEntry label={t.newBoard} onClick={() => setBoardForm({ meta: null })} disabled={!boards} />
          </NewEntries>
          <div className={`tl-row-wrap ${recent ? "tl-row-selected" : ""}`}>
            <button className="tl-row tl-bot-row" aria-current={recent ? "true" : undefined} onClick={() => (pickView("recent"), select(null), onDetail(true))}>
              <Icon name="clock" />
              <span className="tl-row-title">{t.recent_title}</span>
            </button>
          </div>
          <div className="tl-group">{t.boards}</div>
          {(boards ?? []).filter((b) => b.slug !== FOCUS_BOARD).map((b) => (
            <div key={b.slug} className={`tl-row-wrap ${!recent && b.slug === board ? "tl-row-selected" : ""}`}>
              <button
                className="tl-row tl-bot-row"
                aria-current={!recent && b.slug === board ? "true" : undefined}
                onClick={() => (setBoard(b.slug), pickView("board"), select(null), onDetail(true))}
              >
                <span className="tl-bot-text">
                  <span className="tl-row-title">
                    <span className="tl-bot-name">
                      {b.icon ? `${b.icon} ` : ""}
                      {b.name}
                    </span>
                    <span className="tl-row-meta">{b.total}</span>
                  </span>
                  {b.description && <span className="tl-snippet">{b.description}</span>}
                </span>
              </button>
            </div>
          ))}
          {!recent && <div className="tl-group">{t.filter}</div>}
          {!recent && <div className="tl-filter">
            <select className="tl-field" aria-label={t.assignee} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">{t.everyone}</option>
              <option value="-">{t.unassigned}</option>
              {(data?.assignees ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <label className="tl-filter-switch">
              <span>{t.showArchived}</span>
              <input type="checkbox" className="tl-switch" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            </label>
          </div>}
        </div>
      </aside>
      <section className="tl-chat tl-board-pane">
        <div className="tl-chat-head">
          <button className="tl-back" onClick={() => onDetail(false)}>
            <Icon name="caret-left" /> {t.boards}
          </button>
          <span className="tl-chat-title" role="heading" aria-level={1}>{recent ? t.recent_title : meta?.name ?? t.boards}</span>
          {!recent && meta && (
            <div className="tl-head-controls">
              <button className="tl-chip" onClick={() => setBoardForm({ meta })}>
                {t.edit}
              </button>
              {meta.slug !== DEFAULT_BOARD && (
                <button className="tl-chip" onClick={() => archive(meta)}>
                  {t.archive}
                </button>
              )}
            </div>
          )}
        </div>
        {notice && (
          <div className="tl-toast" onClick={() => setNotice(null)}>
            {notice}
          </div>
        )}
        {connected && error && !recent && <div className="tl-note tl-error tl-board-error">{error}</div>}
        {recent && (
          <RecentView
            changes={changes}
            onOpenChat={onOpenChat}
            onAsk={onAsk}
            onOpenCard={(slug, id) => {
              setBoard(slug);
              select(id);
            }}
          />
        )}
        {emptyBoard && (
          <div className="tl-empty">
            <Icon name="kanban" className="tl-empty-icon" />
            <div className="tl-empty-title">{t.boardEmpty}</div>
            <div className="tl-empty-text">{t.boardEmptyHint}</div>
            <button className="tl-button tl-primary" disabled={!connected} onClick={() => setCreating(true)}>
              <Icon name="plus" /> {t.newTask}
            </button>
          </div>
        )}
        <div className="tl-board" hidden={emptyBoard || recent}>
          {columns.map((column) => {
            const droppable = !!dragging && allowed(dragging.status, column.key);
            return (
              <div
                key={column.key}
                className={`tl-column ${dragging ? (droppable ? "tl-column-ok" : "tl-column-off") : ""} ${over === column.key && droppable ? "tl-column-over" : ""}`}
                onDragOver={(e) => {
                  if (!droppable) return;
                  e.preventDefault();
                  setOver(column.key);
                }}
                onDragLeave={() => setOver((current) => (current === column.key ? null : current))}
                onDrop={(e) => {
                  e.preventDefault();
                  const task = dragging;
                  setDragging(null);
                  setOver(null);
                  if (task && droppable) move(task, column.key);
                }}
              >
                <div className="tl-column-head">
                  <span>{STATUS_LABEL(column.key)}</span>
                  <span className="tl-column-count">{column.tasks.length}</span>
                </div>
                <div className="tl-column-body">
                  {column.tasks.map((task) => (
                    <button
                      key={task.id}
                      className={`tl-card ${openTask === task.id ? "tl-card-open" : ""}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", task.id);
                        setDragging(task);
                      }}
                      onDragEnd={() => (setDragging(null), setOver(null))}
                      onClick={() => select(task.id)}
                    >
                      <span className="tl-card-title">{task.title}</span>
                      {task.latest_summary && <span className="tl-card-summary">{task.latest_summary}</span>}
                      <span className="tl-card-meta">
                        {task.assignee && <span className="tl-card-assignee">{task.assignee}</span>}
                        {task.priority ? <span>P{task.priority}</span> : null}
                        {task.progress && task.progress.total > 0 && (
                          <span>
                            {task.progress.done}/{task.progress.total}
                          </span>
                        )}
                        {task.comment_count ? <span title={t.comments}>💬 {task.comment_count}</span> : null}
                        {task.warnings?.count ? <span className="tl-card-warn">⚠ {task.warnings.count}</span> : null}
                        <span className="tl-card-age">{relativeTime(task.completed_at ?? task.started_at ?? task.created_at)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {board && openTask && (
          <TaskPanel
            key={board + "/" + openTask}
            board={board}
            id={openTask}
            workflow={workflow}
            assignees={data?.assignees ?? []}
            allowed={allowed}
            onClose={() => select(null)}
            onChanged={() => {
              refresh();
              setChanges((n) => n + 1);
            }}
          />
        )}
        {creating && (
          <NewTaskDialog
            board={board}
            assignees={data?.assignees ?? []}
            onClose={() => setCreating(false)}
            onCreated={(id, warning) => {
              setCreating(false);
              if (warning) setNotice(warning);
              refresh();
              setChanges((n) => n + 1);
              if (id) select(id);
            }}
          />
        )}
        {boardForm && (
          <BoardDialog
            meta={boardForm.meta}
            boards={boards ?? []}
            onClose={() => setBoardForm(null)}
            onSaved={(slug) => {
              setBoardForm(null);
              if (recent || slug !== board) {
                pickView("board");
                boardRef.current = slug;
                setBoard(slug);
                select(null);
                onDetail(true);
              }
              loadBoards();
            }}
          />
        )}
      </section>
    </>
  );
}

function TaskSummary({ detail }: { detail: TaskDetail }) {
  const { task } = detail;
  return <>
    {task.last_failure_error && <div className="tl-note tl-error">{task.last_failure_error}</div>}

    {task.body && (
      <section className="tl-task-section">
        <div className="tl-popover-label">{t.description}</div>
        <Markdown text={task.body} className="tl-task-md" />
      </section>
    )}
    {(task.result || task.latest_summary) && (
      <section className="tl-task-section">
        <div className="tl-popover-label">{task.result ? t.result : t.latestUpdate}</div>
        <Markdown text={task.result || task.latest_summary || ""} className="tl-task-md" />
      </section>
    )}
    {detail.link_tasks.length > 0 && (
      <section className="tl-task-section">
        <div className="tl-popover-label">{t.linkedTasks}</div>
        {detail.link_tasks.map((link) => (
          <div key={link.id} className="tl-task-link">
            {detail.links.parents.includes(link.id) ? t.waitsFor : t.subtask}: {link.title}{" "}
            <span className="tl-badge">{STATUS_LABEL(link.status)}</span>
          </div>
        ))}
      </section>
    )}
  </>;
}

function Comments({ detail }: { detail: TaskDetail }) {
  return <>
    {detail.comments.map((c) => (
      <div key={c.id} className="tl-comment">
        <div className="tl-comment-head">
          <b>{c.author}</b> <span className="tl-run-meta">{shortDateTime(c.created_at)}</span>
        </div>
        <Markdown text={c.body} className="tl-task-md" />
      </div>
    ))}
  </>;
}

/** Read the task in place. Only the explicit board action leaves the conversation. */
export function TaskPreview({ board, id, close, view }: {
  board?: string; id: string; close: () => void; view: (board: string) => void;
}) {
  const dialog = useDialog(close);
  const resolved = useRef(board);
  const [detail, setDetail] = useState<TaskDetail>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    // Freeze the default board on first lookup, including across refreshes.
    resolved.current ??= (await listBoards()).current;
    return getTask(resolved.current, id);
  }, [id]);
  const retry = usePoll(load, next => {
    setDetail(next);
    setError("");
  }, e => setError(errorText(e)));
  const task = detail?.task;
  return (
    <div className="tl-modal-back tl-task-preview" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className="tl-modal" role="dialog" aria-modal="true" aria-label={task?.title || id} ref={dialog} tabIndex={-1}>
        <div className="tl-drawer-head">
          <span className="tl-drawer-id">{[resolved.current, id].filter(Boolean).join(" · ")}</span>
          <button className="tl-icon-button" onClick={close} aria-label={t.close} title={t.close}><Icon name="x" /></button>
        </div>
        <div className="tl-drawer-body">
          {error && <div className="tl-note tl-error" role="alert">{error} <button className="tl-link" onClick={retry}>{t.retry}</button></div>}
          {!task && !error && <Skeleton kind="text" />}
          {task && detail && <>
            <div className="tl-task-title">{task.title}</div>
            <div><span className="tl-badge">{STATUS_LABEL(task.status)}</span> {task.assignee || t.unassigned}</div>
            <TaskSummary detail={detail} />
            {detail.comments.length > 0 && <section className="tl-task-section">
              <div className="tl-popover-label">{t.comments}</div>
              <Comments detail={detail} />
            </section>}
          </>}
        </div>
        <div className="tl-modal-actions">
          <button className="tl-button tl-primary" disabled={!resolved.current} onClick={() => view(resolved.current!)}>{t.viewOnBoard}</button>
        </div>
      </div>
    </div>
  );
}

function TaskPanel({
  board,
  id,
  workflow,
  assignees,
  allowed,
  onClose,
  onChanged,
}: {
  board: string;
  id: string;
  workflow: Workflow | null;
  assignees: string[];
  allowed: (from: string, to: string) => boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [log, setLog] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The priority being typed, and what it was when the field took focus; null when not editing,
  // so polls keep the field current and an untouched blur writes nothing back.
  const [priority, setPriority] = useState<{ from: string; text: string } | null>(null);

  // Same schedule as the board: 5 s, longer while the task stays the same, at once after an action.
  const loadTask = useCallback(() => getTask(board, id), [board, id]);
  const load = usePoll(
    loadTask,
    (next) => {
      setDetail((prev) => (sameJson(prev, next) ? prev : next));
      setError(null);
    },
    (e) => setError(errorText(e)),
  );

  /** `gone`: the action removes the task, so there is nothing to read again once it worked. */
  const act = async (action: () => Promise<unknown>, gone = false) => {
    setBusy(true);
    setError(null);
    let failed = false;
    try {
      await action();
    } catch (e) {
      failed = true;
      setError(errorText(e));
    } finally {
      setBusy(false);
      if (failed || !gone) load();
      onChanged();
    }
  };

  const task = detail?.task;
  const moves = task && workflow ? workflow.columns.map((c) => c.key).filter((key) => allowed(task.status, key)) : [];

  // Beside the board, not over it: Tab may leave it. A comment being written is not lost to one Escape.
  const drawer = useDialog(onClose, { modal: false, guardFields: true });
  return (
    <div ref={drawer} tabIndex={-1} className="tl-drawer" role="dialog" aria-label={task?.title ?? ""}>
      <div className="tl-drawer-head">
        <span className="tl-drawer-id">{id}</span>
        <button className="tl-icon-button" aria-label={t.close} title={t.close} onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <div className="tl-drawer-body">
        {error && <div className="tl-note tl-error">{error}</div>}
        {!task && !error && <Skeleton kind="text" />}
        {task && (
          <>
            {editing ? (
              <div className="tl-form">
                <input className="tl-field" value={title} onChange={(e) => setTitle(e.target.value)} />
                <textarea className="tl-field tl-form-area" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
                <div className="tl-modal-actions">
                  <button className="tl-button" onClick={() => setEditing(false)}>
                    {t.cancel}
                  </button>
                  <button
                    className="tl-button tl-primary"
                    disabled={busy || !title.trim()}
                    onClick={() =>
                      act(async () => {
                        await updateTask(board, id, { title: title.trim(), body });
                        setEditing(false);
                      })
                    }
                  >
                    {t.save}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="tl-task-title">{task.title}</div>
                <button
                  className="tl-inline-action"
                  onClick={() => (setTitle(task.title), setBody(task.body ?? ""), setEditing(true))}
                >
                  {t.edit}
                </button>
              </>
            )}

            <div className="tl-task-controls">
              <label>
                <span className="tl-popover-label">{t.status}</span>
                <select
                  className="tl-field"
                  value={task.status}
                  disabled={busy}
                  onChange={async (e) => {
                    const status = e.target.value;
                    const extras = await moveExtras(status);
                    if (extras === undefined) return;
                    act(() => updateTask(board, id, { status, ...(extras ?? {}) }));
                  }}
                >
                  <option value={task.status}>{STATUS_LABEL(task.status)}</option>
                  {moves.map((key) => (
                    <option key={key} value={key}>
                      → {STATUS_LABEL(key)}
                    </option>
                  ))}
                  {task.status !== "archived" && <option value="archived">→ {STATUS_LABEL("archived")}</option>}
                </select>
              </label>
              <label>
                <span className="tl-popover-label">{t.assignee}</span>
                <select
                  className="tl-field"
                  value={task.assignee ?? ""}
                  disabled={busy}
                  onChange={(e) => act(() => updateTask(board, id, { assignee: e.target.value }))}
                >
                  <option value="">{t.unassigned}</option>
                  {[...new Set([...(task.assignee ? [task.assignee] : []), ...assignees])].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="tl-popover-label">{t.priority}</span>
                <input
                  className="tl-field"
                  type="number"
                  value={priority ? priority.text : String(task.priority)}
                  disabled={busy}
                  onFocus={() => setPriority({ from: String(task.priority), text: String(task.priority) })}
                  onChange={(e) => {
                    const text = e.target.value;
                    setPriority((p) => (p ? { ...p, text } : { from: String(task.priority), text }));
                  }}
                  onBlur={() => {
                    const draft = priority;
                    setPriority(null);
                    if (!draft || draft.text === draft.from || !draft.text.trim()) return;
                    const value = Number(draft.text);
                    if (Number.isFinite(value) && value !== task.priority) act(() => updateTask(board, id, { priority: value }));
                  }}
                />
              </label>
            </div>

            {task.status === "running" && (
              <div className="tl-attention">
                <span className="tl-spinner" /> {t.workerRunning}
                <button
                  className="tl-inline-action"
                  disabled={busy}
                  onClick={async () => await askConfirm(t.stopWorkerConfirm) && act(() => reclaimTask(board, id))}
                >
                  {t.stop}
                </button>
              </div>
            )}
            <TaskSummary detail={detail} />
            {detail.runs.length > 0 && (
              <section className="tl-task-section">
                <div className="tl-popover-label">{t.attempts}</div>
                {detail.runs.map((run) => (
                  <div key={run.id} className="tl-task-run">
                    <span>
                      {run.profile} · {runOutcomeLabel(run.outcome ?? run.status, t)}
                    </span>
                    <span className="tl-run-meta">{shortDateTime(run.started_at)}</span>
                    {(run.summary || run.error) && <div className="tl-snippet">{run.summary || run.error}</div>}
                  </div>
                ))}
                <button
                  className="tl-inline-action"
                  onClick={() =>
                    log === null
                      ? taskLog(board, id)
                          .then((reply) => setLog(reply.exists ? reply.content || "" : t.noLog))
                          .catch((e) => setLog(errorText(e)))
                      : setLog(null)
                  }
                >
                  {log === null ? t.showLog : t.hideLog}
                </button>
                {log !== null && <pre className="tl-file-code tl-task-log">{log || t.noLog}</pre>}
              </section>
            )}

            <section className="tl-task-section">
              <div className="tl-popover-label">{t.comments}</div>
              <Comments detail={detail} />
              <textarea
                className="tl-field tl-form-area"
                rows={3}
                placeholder={t.addComment}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <div className="tl-modal-actions">
                <button
                  className="tl-button tl-primary"
                  disabled={busy || !comment.trim()}
                  onClick={() =>
                    act(async () => {
                      await addComment(board, id, comment.trim());
                      setComment("");
                    })
                  }
                >
                  {t.send}
                </button>
              </div>
            </section>

            <section className="tl-task-section tl-task-danger">
              <button
                className="tl-button tl-danger-button"
                disabled={busy}
                onClick={async () => {
                  if (!await askConfirm(t.deleteTaskConfirm.replace("{title}", task.title))) return;
                  act(async () => {
                    await deleteTask(board, id);
                    onClose();
                  }, true);
                }}
              >
                {t.delete}
              </button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function NewTaskDialog({
  board,
  assignees,
  onClose,
  onCreated,
}: {
  board: string;
  assignees: string[];
  onClose: () => void;
  onCreated: (id: string | null, warning?: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connected = useConnected();
  const submit = async () => {
    if (!connected || saving) return;
    setSaving(true);
    setError(null);
    try {
      const reply = await createTask(board, {
        title: title.trim(),
        body: body.trim() || undefined,
        assignee: assignee || null,
        priority,
      });
      onCreated(reply.task?.id ?? null, reply.warning);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const dialog = useDialog(() => !saving && onClose());
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal" role="dialog" aria-modal="true" aria-label={t.newTask}>
        <div className="tl-modal-title">{t.newTask}</div>
        <label className="tl-popover-label">{t.taskTitle}</label>
        <input className="tl-field" value={title} autoFocus onChange={(e) => setTitle(e.target.value)} />
        <label className="tl-popover-label">{t.description}</label>
        <textarea className="tl-field tl-form-area" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        <label className="tl-popover-label">{t.assignee}</label>
        <select className="tl-field" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">{t.unassigned}</option>
          {assignees.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {assignee && <div className="tl-form-hint tl-form-accent">{t.assignStarts}</div>}
        <label className="tl-popover-label">{t.priority}</label>
        <input className="tl-field" type="number" value={priority} onChange={(e) => setPriority(Number(e.target.value) || 0)} />
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose} disabled={saving}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={submit} disabled={!connected || saving || !title.trim()}>
            {saving ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Makes a board (no `meta`) or changes the name and description of `meta`; its slug stays. */
function BoardDialog({
  meta,
  boards,
  onClose,
  onSaved,
}: {
  meta: BoardMeta | null;
  boards: BoardMeta[];
  onClose: () => void;
  onSaved: (slug: string) => void;
}) {
  const [name, setName] = useState(meta?.name ?? "");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState(meta?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = meta ? null : slugProblem(slug, boards);

  const connected = useConnected();
  const submit = async () => {
    if (!connected || saving) return;
    setSaving(true);
    setError(null);
    try {
      const fields = { name: name.trim(), description: description.trim() };
      const reply = meta ? await updateBoard(meta.slug, fields) : await createBoard(slug.trim().toLowerCase(), fields);
      onSaved(reply.board?.slug ?? meta?.slug ?? slug.trim().toLowerCase());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const title = meta ? t.editBoard : t.newBoard;
  const ready = connected && !saving && !!name.trim() && !problem;
  // Enter in a one-line field saves, as in the other naming dialogs.
  const onEnter = (e: { key: string; nativeEvent: { isComposing?: boolean } }) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && ready) void submit();
  };
  const dialog = useDialog(() => !saving && onClose());
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tl-modal-title">{title}</div>
        <label className="tl-popover-label">{t.boardName}</label>
        <input
          className="tl-field"
          value={name}
          autoFocus
          onKeyDown={onEnter}
          onChange={(e) => {
            // The slug follows the name until it is typed over.
            if (!meta && slug === boardSlug(name)) setSlug(boardSlug(e.target.value));
            setName(e.target.value);
          }}
        />
        {!meta && (
          <>
            <label className="tl-popover-label">{t.boardSlug}</label>
            <input className="tl-field" value={slug} spellCheck={false} autoCapitalize="none" onKeyDown={onEnter} onChange={(e) => setSlug(e.target.value)} />
            {slug.trim() && problem ? (
              <div className="tl-note tl-error">{problem === "taken" ? t.boardSlugTaken : t.boardSlugInvalid}</div>
            ) : (
              <div className="tl-form-hint">{t.boardSlugHint}</div>
            )}
          </>
        )}
        <label className="tl-popover-label">{t.description}</label>
        <textarea className="tl-field tl-form-area" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose} disabled={saving}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={submit} disabled={!ready}>
            {meta ? t.save : saving ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}
