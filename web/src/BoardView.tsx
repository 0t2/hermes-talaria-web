import React, { useCallback, useEffect, useRef, useState } from "./react";
import { runOutcomeLabel } from "./boardText";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { Markdown } from "./MarkdownView";
import { NewEntries, NewEntry } from "./NewEntry";
import {
  addComment,
  createTask,
  deleteTask,
  getBoard,
  getTask,
  getWorkflow,
  listBoards,
  reclaimTask,
  taskLog,
  updateTask,
  type BoardData,
  type BoardMeta,
  type Task,
  type TaskDetail,
  type TaskPatch,
  type Workflow,
} from "./ops";
import { sameJson, usePoll } from "./poll";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText, relativeTime, shortDateTime } from "./util";

interface Props {
  head: React.ReactNode;
  footer: React.ReactNode;
  onDetail: (open: boolean) => void;
}

const STATUS_LABEL = (status: string) => (t as Record<string, string>)[`status_${status}`] ?? status;

/** What moving a task needs from the user, or null when nothing; undefined when cancelled. */
function moveExtras(status: string): TaskPatch | null | undefined {
  if (status === "done") {
    const summary = window.prompt(t.doneSummary);
    if (summary === null) return undefined;
    return summary.trim() ? { summary: summary.trim() } : {};
  }
  if (status === "blocked") {
    const reason = window.prompt(t.blockReason);
    if (reason === null) return undefined;
    return reason.trim() ? { block_reason: reason.trim() } : {};
  }
  return null;
}

export function BoardView({ head, footer, onDetail }: Props) {
  const [boards, setBoards] = useState<BoardMeta[] | null>(null);
  const [board, setBoard] = useState<string>(() => {
    try {
      return window.localStorage.getItem("talaria:board") ?? "";
    } catch {
      return "";
    }
  });
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string>("");
  const [archived, setArchived] = useState(false);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;

  useEffect(() => {
    listBoards()
      .then((reply) => {
        setBoards(reply.boards);
        if (!boardRef.current || !reply.boards.some((b) => b.slug === boardRef.current)) setBoard(reply.current);
      })
      .catch((e) => setError(errorText(e)));
    getWorkflow()
      .then(setWorkflow)
      .catch(() => {});
  }, []);

  // Polled every 5 s, backing off to 30 s while nothing changes; a user action looks at once.
  // usePoll drops a slow reply for the board just left (or the other archive setting).
  const loadBoard = useCallback(() => getBoard(board, archived), [board, archived]);
  const refresh = usePoll(
    board ? loadBoard : null,
    (reply) => {
      // An unchanged board keeps its object, so nothing re-renders.
      setData((prev) => (sameJson(prev, reply) ? prev : reply));
      setError(null);
    },
    (e) => setError(errorText(e)),
  );

  useEffect(() => {
    if (!board) return;
    try {
      window.localStorage.setItem("talaria:board", board);
    } catch {
      // not remembered
    }
    // Another board starts blank; the archived toggle keeps the old cards until its view arrives.
    setData(null);
  }, [board]);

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
    const extras = moveExtras(status);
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

  const select = (id: string | null) => setOpenTask(id);

  const columns = (workflow?.columns.map((c) => c.key) ?? data?.columns.map((c) => c.name) ?? [])
    .concat(archived ? ["archived"] : [])
    .map((key) => ({ key, tasks: data?.columns.find((c) => c.name === key)?.tasks ?? [] }))
    .map((c) => ({ ...c, tasks: assignee ? c.tasks.filter((x) => (assignee === "-" ? !x.assignee : x.assignee === assignee)) : c.tasks }));
  const meta = boards?.find((b) => b.slug === board);
  // No task in any column Hermes sent (the archive too, when it is shown): empty columns alone say nothing.
  const emptyBoard = !!board && !!data && data.columns.every((c) => c.tasks.length === 0);

  return (
    <>
      <aside className="tl-list">
        {head}
        <div className="tl-list-body">
          <NewEntries>
            <NewEntry label={t.newTask} onClick={() => setCreating(true)} disabled={!board} />
          </NewEntries>
          <div className="tl-group">{t.boards}</div>
          {(boards ?? []).map((b) => (
            <div key={b.slug} className={`tl-row-wrap ${b.slug === board ? "tl-row-selected" : ""}`}>
              <button
                className="tl-row tl-bot-row"
                aria-current={b.slug === board ? "true" : undefined}
                onClick={() => (setBoard(b.slug), select(null), onDetail(true))}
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
          <div className="tl-group">{t.filter}</div>
          <div className="tl-filter">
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
          </div>
        </div>
        <div className="tl-list-foot">{footer}</div>
      </aside>
      <section className="tl-chat tl-board-pane">
        <div className="tl-chat-head">
          <button className="tl-back" onClick={() => onDetail(false)}>
            <Icon name="caret-left" /> {t.boards}
          </button>
          <span className="tl-chat-title">{meta?.name ?? t.boards}</span>
        </div>
        {notice && (
          <div className="tl-toast" onClick={() => setNotice(null)}>
            {notice}
          </div>
        )}
        {error && <div className="tl-note tl-error tl-board-error">{error}</div>}
        {emptyBoard && (
          <div className="tl-empty">
            <Icon name="kanban" className="tl-empty-icon" />
            <div className="tl-empty-title">{t.boardEmpty}</div>
            <div className="tl-empty-text">{t.boardEmptyHint}</div>
            <button className="tl-button tl-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" /> {t.newTask}
            </button>
          </div>
        )}
        <div className="tl-board" hidden={emptyBoard}>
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
        {openTask && (
          <TaskPanel
            key={openTask}
            board={board}
            id={openTask}
            workflow={workflow}
            assignees={data?.assignees ?? []}
            allowed={allowed}
            onClose={() => select(null)}
            onChanged={refresh}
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
              if (id) select(id);
            }}
          />
        )}
      </section>
    </>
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
                  onChange={(e) => {
                    const status = e.target.value;
                    const extras = moveExtras(status);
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
                  onClick={() => window.confirm(t.stopWorkerConfirm) && act(() => reclaimTask(board, id))}
                >
                  {t.stop}
                </button>
              </div>
            )}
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
              {detail.comments.map((c) => (
                <div key={c.id} className="tl-comment">
                  <div className="tl-comment-head">
                    <b>{c.author}</b> <span className="tl-run-meta">{shortDateTime(c.created_at)}</span>
                  </div>
                  <Markdown text={c.body} className="tl-task-md" />
                </div>
              ))}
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
                onClick={() => {
                  if (!window.confirm(t.deleteTaskConfirm.replace("{title}", task.title))) return;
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

  const submit = async () => {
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
          <button className="tl-button tl-primary" onClick={submit} disabled={saving || !title.trim()}>
            {saving ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}
