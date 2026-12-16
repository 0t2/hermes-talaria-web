import { askConfirm } from "./question";
// Projects: Hermes groups chats by the folder they ran in, so a project is a named folder on the host.
// The chats list is grouped by project: each group shows its latest chats and opens to all of them.
// Shapes: tui_gateway/methods_config.py (`projects.tree`: per project its previewSessions,
// sessionIds and lastActive; `projects.project_sessions`: every chat of one) and docs/api/02
// (`GET /api/chat/workspaces`).
import { useConnected } from "./connection";
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import type { SessionRow } from "./api";
import { listFolder, makeFolder, type Folder } from "./ops";
import { chatTime, expandedChats, type MoveTarget } from "./projectChats";
import { Gateway } from "./gateway";
import { reasonOf } from "./rewind";
import { useDialog } from "./dialog";
import { sdk, selectedProfile } from "./sdk";
import { Skeleton } from "./Skeleton";
import { DEFAULT_PROJECT_CHANGED, profileArg, setDefaultProject, shortPath } from "./startFolder";
import { t } from "./strings";
import { gateway } from "./useChat";
import { errorText, uuid } from "./util";

interface Lane {
  sessions?: SessionRow[];
}

export interface Project {
  id: string;
  label: string;
  path?: string | null;
  isNoProject?: boolean;
  /** A repo Hermes found from past chats, not a made project (not in projects.db). */
  isAuto?: boolean;
  sessionCount?: number;
  lastActive?: number | null;
  previewSessions?: SessionRow[];
  sessionIds?: string[];
  repos?: { path?: string | null; groups?: Lane[] }[];
}

/** How many chats a group shows before "Show all". */
const PREVIEW = 3;

/** Where a new chat in this project starts; none for the "no project" bucket. */
export const projectFolder = (p: Project): string | null =>
  p.isNoProject ? null : p.path?.trim() || p.repos?.find((r) => r.path?.trim())?.path || null;

const timeOf = chatTime;

function chatsOf(p: Project): SessionRow[] {
  const seen = new Set<string>();
  const rows: SessionRow[] = [];
  for (const repo of p.repos ?? [])
    for (const lane of repo.groups ?? [])
      for (const row of lane.sessions ?? []) if (row?.id && !seen.has(row.id) && seen.add(row.id)) rows.push(row);
  return rows.sort((a, b) => timeOf(b) - timeOf(a));
}

/** Every chat of a project: what "Show all" lists. */
async function readAll(projectId: string): Promise<SessionRow[]> {
  const reply = await gateway.call("projects.project_sessions", { project_id: projectId, ...profileArg() }, 60_000);
  return reply?.project ? chatsOf(reply.project as Project) : [];
}

// ---- The tree -------------------------------------------------------------------------------------------

/**
 * `projects.tree`, read again whenever `stamp` changes (each chats-list refresh). One read at a time:
 * changes during a read cost one more read after it, not one each.
 */
export function useProjectTree(stamp: unknown) {
  const [tree, setTree] = useState<Project[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        try {
          await gateway.connect();
          const reply = await gateway.call("projects.tree", { preview_limit: PREVIEW + 2, ...profileArg() }, 60_000);
          setTree((reply?.projects ?? []) as Project[]);
          setActiveId((reply?.active_id as string | null) ?? null);
          setError(null);
        } catch (e) {
          setError(errorText(e));
        }
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => void load(), [stamp, load]);
  useEffect(() => {
    const again = () => void load();
    window.addEventListener(DEFAULT_PROJECT_CHANGED, again);
    return () => window.removeEventListener(DEFAULT_PROJECT_CHANGED, again);
  }, [load]);
  return { tree, activeId, error, reload: load };
}

// Which groups are folded, per profile: a view preference only, so it lives in this browser.
const foldKey = () => `talaria:folded-projects:${selectedProfile() || "default"}`;

function readFolded(): Set<string> {
  try {
    const raw = window.localStorage.getItem(foldKey());
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveFolded(folded: Set<string>) {
  try {
    window.localStorage.setItem(foldKey(), JSON.stringify([...folded]));
  } catch {
    // Storage blocked: folds last until reload.
  }
}

// ---- The grouped chats list -----------------------------------------------------------------------------

export function ProjectGroups({
  tree,
  activeId,
  rows,
  hiddenIds,
  renderRow,
  onNewIn,
  onChanged,
}: {
  tree: Project[];
  /** The default project (Hermes's active one): first, under the pinned chats. */
  activeId: string | null;
  /** The chats list's own rows: fresher titles, unread and live marks for chats it holds. */
  rows: SessionRow[];
  /** Chats shown elsewhere (pinned) and left out of the groups. */
  hiddenIds: Set<string>;
  renderRow: (row: SessionRow) => React.ReactNode;
  onNewIn: (cwd: string, label: string) => void;
  onChanged: () => void;
}) {
  const [folded, setFolded] = useState<Set<string>>(readFolded);
  /** The whole list of the projects "Show all" was pressed for, as last read (projectChats.ts). */
  const connected = useConnected();
  const [all, setAll] = useState<Record<string, SessionRow[] | "loading">>({});
  const [editing, setEditing] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The tree was read again because something changed (a chat made, moved, deleted): the whole
  // lists on screen are read again too. One read per project at a time, and one more after it for
  // changes that came meanwhile.
  const allRef = useRef(all);
  allRef.current = all;
  const rereading = useRef(new Map<string, boolean>());
  useEffect(() => {
    const reread = (id: string) => {
      if (rereading.current.has(id)) return void rereading.current.set(id, true);
      rereading.current.set(id, false);
      readAll(id)
        .then((full) => setAll((prev) => (Array.isArray(prev[id]) ? { ...prev, [id]: full } : prev)))
        .catch(() => {
          // What was read before stays; the next change tries again.
        })
        .finally(() => {
          const again = rereading.current.get(id);
          rereading.current.delete(id);
          if (again) reread(id);
        });
    };
    for (const [id, full] of Object.entries(allRef.current)) if (Array.isArray(full)) reread(id);
  }, [tree]);

  const byId = new Map(rows.map((row) => [row.id, row]));
  const claimed = new Set<string>();
  for (const p of tree) for (const id of p.sessionIds ?? []) claimed.add(id);
  // A chat newer than the last tree read belongs nowhere yet: show it under "No project" until it does.
  const unplaced = rows.filter((row) => !claimed.has(row.id) && !row.archived);

  // A tree with no "No project" bucket still needs one for chats it has not placed yet.
  const UNPLACED = "talaria:unplaced";
  const buckets = tree.some((p) => p.isNoProject) ? tree : [...tree, { id: UNPLACED, label: t.noProject, isNoProject: true }];
  const groups = buckets
    .map((p) => {
      const ids = new Set(p.sessionIds ?? []);
      const seen = new Set<string>();
      const chats: SessionRow[] = [];
      const add = (row: SessionRow) => {
        if (hiddenIds.has(row.id) || seen.has(row.id)) return;
        seen.add(row.id);
        chats.push(byId.get(row.id) ?? row);
      };
      for (const row of rows) if (ids.has(row.id)) add(row);
      for (const row of p.previewSessions ?? []) add(row);
      if (p.isNoProject) unplaced.forEach(add);
      chats.sort((a, b) => timeOf(b) - timeOf(a));
      const last = Math.max(p.lastActive ?? 0, chats[0] ? timeOf(chats[0]) : 0);
      return { p, chats, last };
    })
    .filter((g) => g.chats.length > 0 || (!g.p.isNoProject && !g.p.isAuto))
    .sort((a, b) => Number(b.p.id === activeId) - Number(a.p.id === activeId) || b.last - a.last);

  const fold = (id: string) => {
    const next = new Set(folded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setFolded(next);
    saveFolded(next);
  };

  const showAll = async (p: Project) => {
    if (all[p.id]) {
      const next = { ...all };
      delete next[p.id];
      return setAll(next);
    }
    setAll({ ...all, [p.id]: "loading" });
    try {
      const full = await readAll(p.id);
      // Kept as read: which rows are fresher in the chats list, or shown elsewhere, is decided when drawing.
      setAll((prev) => ({ ...prev, [p.id]: full }));
    } catch (e) {
      setError(errorText(e));
      setAll((prev) => {
        const next = { ...prev };
        delete next[p.id];
        return next;
      });
    }
  };

  return (
    <>
      {error && (
        <div className="tl-note tl-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {groups.map(({ p, chats }) => {
        const folder = projectFolder(p);
        const isFolded = folded.has(p.id);
        const full = all[p.id];
        // The made-up bucket has no server side to ask for more: it shows all it holds.
        const shown = Array.isArray(full) ? expandedChats(full, chats, byId, hiddenIds) : p.id === UNPLACED ? chats : chats.slice(0, PREVIEW);
        const total = p.id === UNPLACED ? chats.length : Math.max(p.sessionCount ?? 0, chats.length);
        const label = p.isNoProject ? t.noProject : p.label;
        return (
          <div key={p.id} className="tl-group-block">
            <div className="tl-project-group">
              <button className="tl-project-group-toggle" aria-expanded={!isFolded} title={folder ?? t.noProjectHint} onClick={() => fold(p.id)}>
                <Icon name="caret-down" className={isFolded ? "tl-caret-folded" : ""} />
                <span className="tl-project-group-name">{label}</span>
                {p.id === activeId && <span className="tl-start-tag">{t.defaultShort}</span>}
                {isFolded && total > 0 && <span className="tl-project-group-count">{total}</span>}
              </button>
              {folder && (
                <button className="tl-project-group-action" disabled={!connected} title={t.newChatHere} aria-label={t.newChatHere} onClick={() => onNewIn(folder, p.label)}>
                  <Icon name="plus" />
                </button>
              )}
              {!p.isNoProject && (
                <button className="tl-project-group-action" title={t.editProject} aria-label={t.editProject} onClick={() => setEditing(p)}>
                  <Icon name="pencil-simple" />
                </button>
              )}
            </div>
            {!isFolded && (
              <>
                {shown.length === 0 && <div className="tl-note tl-project-group-empty">{t.empty}</div>}
                {shown.map(renderRow)}
                {full === "loading" && <Skeleton />}
                {p.id !== UNPLACED && (total > PREVIEW || Array.isArray(full)) && full !== "loading" && (
                  <button className="tl-more tl-project-group-more" onClick={() => showAll(p)}>
                    {Array.isArray(full) ? t.less : t.showAllChats.replace("{n}", String(total))}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
      {editing && (
        <ProjectDialog
          project={editing}
          isDefault={editing.id === activeId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setAll({});
            onChanged();
          }}
        />
      )}
    </>
  );
}

// ---- Moving a chat to another project --------------------------------------------------------------------

/**
 * Moves a chat to a project's folder: `session.mutate` with operation `workspace` and `{cwd}`, as
 * Hermes Desktop's Move to project (the same on Hermes 0.23.6 and 1.0.0). The chat's next turn runs
 * there; Hermes refuses while a turn runs (`session_busy`) and when the folder is not on its host
 * (`invalid_params`). Both fences come from one `session.resume`, on a socket of its own: a resume
 * attaches its socket to the chat, and the shared one belongs to the open chat.
 */
async function moveChat(id: string, cwd: string) {
  const socket = new Gateway();
  try {
    const scope = { session_id: id, ...profileArg() };
    const snapshot = await socket.call("session.resume", { ...scope, omit_messages: true }, 60_000);
    if (typeof snapshot?.revision !== "number" || typeof snapshot?.execution_generation !== "number") throw new Error(t.historyChanged);
    await socket.call(
      "session.mutate",
      {
        ...scope,
        expected_revision: snapshot.revision,
        expected_generation: snapshot.execution_generation,
        request_id: uuid(),
        operation: "workspace",
        payload: { cwd },
      },
      60_000,
    );
  } finally {
    socket.close();
  }
}

/** Picks the project a chat moves to, says what that changes, and moves it. */
export function MoveChatDialog({
  chatId,
  title,
  targets,
  onClose,
  onMoved,
}: {
  chatId: string;
  title: string;
  targets: MoveTarget[];
  onClose: () => void;
  onMoved: () => void;
}) {
  const [target, setTarget] = useState<MoveTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useDialog(() => !busy && onClose());
  const move = async () => {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      await moveChat(chatId, target.path);
      onMoved();
    } catch (e) {
      const reason = reasonOf(e);
      setError(reason === "session_busy" ? t.busyChat : reason === "invalid_params" ? t.moveFolderGone : reason === "revision_conflict" || reason === "stale_generation" ? t.historyChanged : errorText(e));
      setBusy(false);
    }
  };
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal" role="dialog" aria-modal="true" aria-label={t.moveToProject}>
        <div className="tl-modal-title">{t.moveToProject}</div>
        <div className="tl-mgmt-hint">{title}</div>
        <div className="tl-pick-list">
          {targets.map((p) => (
            <button key={p.path} className="tl-pick" aria-pressed={target?.path === p.path} disabled={busy} onClick={() => setTarget(p)}>
              <span className="tl-pick-name">{p.label}</span>
              <span className="tl-pick-sub">{shortPath(p.path)}</span>
            </button>
          ))}
        </div>
        {target && <div className="tl-mgmt-hint">{t.moveDetail.replace("{path}", target.path)}</div>}
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={move} disabled={!target || busy}>
            {busy ? t.moving : t.move}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Making a project -----------------------------------------------------------------------------------

/** Making a project or changing one, in the same dialog: name, folder (picked in the folder dialog),
 *  default or not. Saving a found repo makes it a project (`projects.create`). */
export function ProjectDialog({
  project,
  isDefault = false,
  onClose,
  onSaved,
}: {
  /** The project to change; none makes a new one. */
  project?: Project;
  isDefault?: boolean;
  onClose: () => void;
  onSaved: (id: string | null) => void;
}) {
  const creating = !project || project.isAuto;
  const oldPath = project ? projectFolder(project) ?? "" : "";
  const [name, setName] = useState(project?.label ?? "");
  const [path, setPath] = useState(oldPath);
  const [asDefault, setAsDefault] = useState(isDefault);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = !project || name.trim() !== project.label || path !== oldPath || asDefault !== isDefault;
  const ready = useConnected() && !!name.trim() && path.startsWith("/") && !busy;

  const save = async () => {
    if (!ready) return;
    if (!changed) return onClose();
    setBusy(true);
    setError(null);
    try {
      if (creating) {
        const reply = await gateway.call(
          "projects.create",
          { name: name.trim(), folders: [path], primary_path: path, use: asDefault, ...profileArg() },
          60_000,
        );
        if (asDefault) window.dispatchEvent(new Event(DEFAULT_PROJECT_CHANGED));
        return onSaved((reply?.project as { id: string } | null)?.id ?? null);
      }
      if (name.trim() !== project.label) await gateway.call("projects.update", { id: project.id, name: name.trim(), ...profileArg() }, 30_000);
      if (path !== oldPath) {
        await gateway.call("projects.add_folder", { id: project.id, path, is_primary: true, ...profileArg() }, 30_000);
        if (oldPath) await gateway.call("projects.remove_folder", { id: project.id, path: oldPath, ...profileArg() }, 30_000);
      }
      if (asDefault !== isDefault) await setDefaultProject(asDefault ? { id: project.id, name: name.trim(), path } : null);
      onSaved(project.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!project || !await askConfirm(t.deleteProjectConfirm.replace("{name}", project.label))) return;
    setBusy(true);
    try {
      await gateway.call("projects.delete", { id: project.id, ...profileArg() }, 30_000);
      onSaved(null);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const title = project ? t.editProject : t.newProject;
  // The folder picker opens on top and takes Escape first, then this dialog.
  const dialog = useDialog(() => !busy && onClose());
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-project-editor" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tl-modal-title">{title}</div>
        <label className="tl-project-label">
          <span>{t.projectName}</span>
          <input className="tl-field" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        </label>
        <label className="tl-project-label">
          <span>{t.projectFolderTitle}</span>
          <button
            type="button"
            className={`tl-field tl-project-pick ${path ? "" : "tl-project-pick-empty"}`}
            onClick={() => setPicking(true)}
            disabled={busy}
            title={path || undefined}
          >
            <Icon name="folder" />
            <span className="tl-project-pick-path">{path ? shortPath(path) : t.pickProjectFolder}</span>
          </button>
        </label>
        <label className="tl-project-default">
          <input type="checkbox" checked={asDefault} disabled={busy} onChange={(e) => setAsDefault(e.target.checked)} />
          <span>{t.setAsDefaultProject}</span>
        </label>
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          {project && !project.isAuto && (
            <button className="tl-button tl-project-delete" onClick={remove} disabled={busy}>
              {t.deleteProject}
            </button>
          )}
          <button className="tl-button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={save} disabled={!ready}>
            {project ? t.save : t.create}
          </button>
        </div>
        {picking && (
          <FolderPicker
            current={path || null}
            browseOnly
            title={t.projectFolderTitle}
            hint={t.projectFolderHint}
            onClose={() => setPicking(false)}
            onPick={(cwd, label) => {
              setPicking(false);
              if (!cwd) return;
              setPath(cwd);
              // A new project takes the folder's name until one is typed.
              if (!project && !name.trim()) setName(label);
            }}
          />
        )}
      </div>
    </div>
  );
}

// ---- Choosing where a new chat starts ---------------------------------------------------------------

interface Workspaces {
  projects: { id: string; name: string; primary_path?: string | null; folders?: { path: string; is_primary?: boolean }[] }[];
  repos: { root: string; label: string }[];
  default_cwd: string;
  home: string;
}

export function FolderPicker({
  current,
  onPick,
  onClose,
  browseOnly = false,
  title = t.chooseFolder,
  hint = t.chooseFolderHint,
}: {
  current: string | null;
  onPick: (cwd: string | null, label: string) => void;
  onClose: () => void;
  /** Only browse the host: no default-folder or existing-project shortcuts (used for a project's folder). */
  browseOnly?: boolean;
  title?: string;
  hint?: string;
}) {
  const [spaces, setSpaces] = useState<Workspaces | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const dialog = useDialog(onClose);
  /** The folder the browser's path box names now, which may not be the one it last opened. */
  const named = useRef<(() => Promise<string | null>) | null>(null);
  const [using, setUsing] = useState(false);
  const use = async () => {
    if (using) return;
    setUsing(true);
    // A path typed into the box but not opened yet is the folder meant: open it first, and pick
    // nothing if it cannot be opened (the browser says why).
    const chosen = named.current ? await named.current() : folder;
    setUsing(false);
    if (chosen) onPick(chosen, chosen.split("/").filter(Boolean).pop() || chosen);
  };

  useEffect(() => {
    if (browseOnly) return;
    const profile = selectedProfile();
    sdk
      .fetchJSON<Workspaces>(`/api/chat/workspaces${profile ? `?profile=${encodeURIComponent(profile)}` : ""}`)
      .then(setSpaces)
      .catch(() => {});
  }, [browseOnly]);

  const choices: { label: string; path: string }[] = [];
  for (const p of spaces?.projects ?? []) {
    const primary = p.primary_path || p.folders?.find((f) => f.is_primary)?.path || p.folders?.[0]?.path;
    if (primary) choices.push({ label: p.name, path: primary });
  }
  for (const r of spaces?.repos ?? []) if (!choices.some((c) => c.path === r.root)) choices.push({ label: r.label, path: r.root });

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-folder-picker" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tl-modal-title">{title}</div>
        <div className="tl-mgmt-hint">{hint}</div>
        {!browseOnly && (
          <button className="tl-pick" onClick={() => onPick(null, t.defaultFolder)}>
            <span className="tl-pick-name">{t.defaultFolder}</span>
            {spaces?.default_cwd && <span className="tl-pick-sub">{spaces.default_cwd}</span>}
          </button>
        )}
        {!browseOnly && choices.length > 0 && (
          <>
            <div className="tl-popover-label">{t.projects}</div>
            <div className="tl-pick-list">
              {choices.map((c) => (
                <button key={c.path} className="tl-pick" onClick={() => onPick(c.path, c.label)}>
                  <span className="tl-pick-name">{c.label}</span>
                  <span className="tl-pick-sub">{c.path}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {!browseOnly && <div className="tl-popover-label">{t.browseFolders}</div>}
        <FolderBrowser start={current} onFolder={setFolder} named={named} />
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" disabled={!folder || using} onClick={use}>
            {t.useThisFolder}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Walks the host's folders: a path box, a new-folder button and the subfolders. Starts at `start`, or
 *  the bot's default folder; reports each folder it opens. */
function FolderBrowser({
  start,
  onFolder,
  named,
}: {
  start: string | null;
  onFolder: (path: string) => void;
  /** Filled with a way to get the folder the path box names, opening it first when it was only typed. */
  named?: React.MutableRefObject<(() => Promise<string | null>) | null>;
}) {
  const [folder, setFolder] = useState<Folder | null>(null);
  const [path, setPath] = useState(start ?? "");
  const [error, setError] = useState<string | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [makingFolder, setMakingFolder] = useState(false);
  const report = useRef(onFolder);
  report.current = onFolder;

  /** Opens a folder; resolves to its path, or null when it could not be opened. */
  const browse = (to?: string): Promise<string | null> =>
    listFolder(to)
      .then((f) => {
        setFolder(f);
        setPath(f.path);
        setError(null);
        report.current(f.path);
        return f.path;
      })
      .catch((e) => {
        setError(errorText(e));
        return null;
      });
  const trimmed = (value: string) => value.trim().replace(/\/+$/, "");
  if (named) {
    named.current = () => {
      const typed = path.trim();
      if (folder && (!typed || trimmed(typed) === trimmed(folder.path))) return Promise.resolve(folder.path);
      return browse(typed || undefined);
    };
  }

  useEffect(() => {
    if (start) return void browse(start);
    const profile = selectedProfile();
    sdk
      .fetchJSON<Workspaces>(`/api/chat/workspaces${profile ? `?profile=${encodeURIComponent(profile)}` : ""}`)
      .then((w) => browse(w.default_cwd))
      .catch(() => browse());
    // Once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connected = useConnected();
  const createFolder = async () => {
    const name = newFolder?.trim();
    if (!connected || !name || !folder || makingFolder) return;
    if (name.includes("/")) return setError(t.badName);
    setMakingFolder(true);
    try {
      const target = `${folder.path.replace(/\/+$/, "")}/${name}`;
      await makeFolder(target);
      setNewFolder(null);
      browse(target);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setMakingFolder(false);
    }
  };

  return (
    <>
        <div className="tl-folder-path">
          <input
            className="tl-field"
            value={path}
            spellCheck={false}
            onChange={(e) => setPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && browse(path)}
          />
          <button className="tl-button" onClick={() => browse(path)}>
            {t.go}
          </button>
        </div>
        {folder &&
          (newFolder === null ? (
            <button className="tl-button tl-new-folder" disabled={!connected} onClick={() => setNewFolder("")}>
              <Icon name="folder-plus" /> {t.newFolder}
            </button>
          ) : (
            <div className="tl-folder-path">
              <input
                className="tl-field"
                placeholder={t.newFolderName}
                value={newFolder}
                autoFocus
                spellCheck={false}
                disabled={makingFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createFolder();
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setNewFolder(null);
                  }
                }}
              />
              <button className="tl-button" onClick={() => setNewFolder(null)} disabled={makingFolder}>
                {t.cancel}
              </button>
              <button className="tl-button tl-primary" onClick={createFolder} disabled={!connected || makingFolder || !newFolder.trim()}>
                {t.create}
              </button>
            </div>
          ))}
        {error && <div className="tl-note tl-error">{error}</div>}
        {folder && (
          <div className="tl-pick-list">
            {folder.parent && (
              <button className="tl-pick" onClick={() => browse(folder.parent!)}>
                <span className="tl-pick-name">..</span>
              </button>
            )}
            {folder.entries
              .filter((e) => e.is_directory && !e.name.startsWith("."))
              .map((e) => (
                <button key={e.path} className="tl-pick" onClick={() => browse(e.path)}>
                  <span className="tl-pick-name">{e.name}/</span>
                </button>
              ))}
          </div>
        )}
    </>
  );
}
