// Projects: Hermes groups chats by the folder they ran in. Browse them, and start a chat in a
// project or any folder on the host. Shapes: hermes-talaria ui/chats/ChatProjectsViewModel.kt
// (`projects.tree`, `projects.project_sessions`) and docs/api/02 (`GET /api/chat/workspaces`).
import React, { useCallback, useEffect, useState } from "./react";
import { Icon } from "./Icon";
import type { SessionRow } from "./api";
import { listFolder, type Folder } from "./ops";
import { sdk, selectedProfile } from "./sdk";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { gateway } from "./useChat";
import { errorText, relativeTime } from "./util";

interface Lane {
  sessions?: SessionRow[];
}

export interface Project {
  id: string;
  label: string;
  path?: string | null;
  isNoProject?: boolean;
  sessionCount?: number;
  lastActive?: number | null;
  repos?: { path?: string | null; groups?: Lane[] }[];
}

/** Where a new chat in this project starts; none for the "no project" bucket. */
export const projectFolder = (p: Project): string | null =>
  p.isNoProject ? null : p.path?.trim() || p.repos?.find((r) => r.path?.trim())?.path || null;

function chatsOf(p: Project): SessionRow[] {
  const seen = new Set<string>();
  const rows: SessionRow[] = [];
  for (const repo of p.repos ?? [])
    for (const lane of repo.groups ?? [])
      for (const row of lane.sessions ?? []) if (row?.id && !seen.has(row.id) && seen.add(row.id)) rows.push(row);
  return rows.sort((a, b) => (b.last_active ?? b.started_at) - (a.last_active ?? a.started_at));
}

const profileArg = () => {
  const profile = selectedProfile();
  return profile ? { profile } : {};
};

export function ProjectsPanel({
  selected,
  onOpen,
  onNewIn,
}: {
  selected: string | null;
  onOpen: (id: string) => void;
  onNewIn: (cwd: string, label: string) => void;
}) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [opened, setOpened] = useState<Project | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPath, setNewPath] = useState("");
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!newName.trim() || !newPath.trim().startsWith("/") || saving) return;
    setSaving(true);
    setError(null);
    try {
      const path = newPath.trim();
      await gateway.call("projects.create", { name: newName.trim(), folders: [path], primary_path: path, ...profileArg() }, 60_000);
      setAdding(false);
      setNewName("");
      setNewPath("");
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      await gateway.connect();
      const reply = await gateway.call("projects.tree", profileArg(), 60_000);
      setProjects((reply?.projects ?? []) as Project[]);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!openedId) return setOpened(null);
    let live = true;
    setOpened(null);
    gateway
      .call("projects.project_sessions", { project_id: openedId, ...profileArg() }, 60_000)
      .then((reply) => live && setOpened((reply?.project ?? null) as Project | null))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [openedId]);

  if (openedId) {
    const summary = projects?.find((p) => p.id === openedId);
    const project = opened ?? summary ?? null;
    const folder = project ? projectFolder(project) : null;
    const rows = opened ? chatsOf(opened) : null;
    return (
      <>
        <div className="tl-project-bar">
          <button className="tl-back" onClick={() => setOpenedId(null)}>
            <Icon name="caret-left" /> {t.projects}
          </button>
          <span className="tl-project-name">{project?.label ?? ""}</span>
        </div>
        {folder && (
          <div className="tl-project-folder">
            <span className="tl-mgmt-sub">{folder}</span>
            <button className="tl-inline-action" onClick={() => onNewIn(folder, project?.label ?? folder)}>
              <Icon name="plus" /> {t.newChatHere}
            </button>
          </div>
        )}
        {error && <div className="tl-note tl-error">{error}</div>}
        {rows === null && !error && <Skeleton />}
        {rows?.length === 0 && <div className="tl-note">{t.empty}</div>}
        {rows?.map((row) => (
          <div key={row.id} className={`tl-row-wrap ${row.id === selected ? "tl-row-selected" : ""}`}>
            <button className="tl-row" onClick={() => onOpen(row.id)}>
              <span className="tl-row-title">{row.title || row.preview || t.untitled}</span>
              <span className="tl-row-meta">{relativeTime(row.last_active ?? row.started_at)}</span>
            </button>
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {adding ? (
        <div className="tl-project-form">
          <input className="tl-field" placeholder={t.projectName} value={newName} autoFocus onChange={(e) => setNewName(e.target.value)} />
          <input
            className="tl-field"
            placeholder="/path/on/host"
            spellCheck={false}
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
          <div className="tl-modal-actions">
            <button className="tl-button" onClick={() => setAdding(false)} disabled={saving}>
              {t.cancel}
            </button>
            <button className="tl-button tl-primary" onClick={create} disabled={saving || !newName.trim() || !newPath.trim().startsWith("/")}>
              {t.create}
            </button>
          </div>
        </div>
      ) : (
        <div className="tl-group">
          {t.projects}
          <button className="tl-inline-action" onClick={() => setAdding(true)}>
            <Icon name="plus" /> {t.newProject}
          </button>
        </div>
      )}
      {error && <div className="tl-note tl-error">{error}</div>}
      {projects === null && !error && <Skeleton />}
      {projects?.length === 0 && <div className="tl-note">{t.noProjects}</div>}
      {projects?.map((p) => (
        <div key={p.id} className="tl-row-wrap">
          <button className="tl-row tl-project-row" onClick={() => setOpenedId(p.id)}>
            <span className="tl-row-title">
              <span className="tl-project-icon" aria-hidden>
                <Icon name={p.isNoProject ? "circle-dashed" : "folder"} />
              </span>
              {p.isNoProject ? t.noProject : p.label}
            </span>
            <span className="tl-row-meta">
              {p.sessionCount ? t.chatCount.replace("{n}", String(p.sessionCount)) : ""}
              {p.lastActive ? ` · ${relativeTime(p.lastActive)}` : ""}
            </span>
          </button>
        </div>
      ))}
    </>
  );
}

// ---- Choosing where a new chat starts ---------------------------------------------------------------

interface Workspaces {
  projects: { id: string; name: string; primary_path?: string | null; folders?: { path: string; is_primary?: boolean }[] }[];
  repos: { root: string; label: string }[];
  default_cwd: string;
  home: string;
}

export function FolderPicker({ current, onPick, onClose }: { current: string | null; onPick: (cwd: string | null, label: string) => void; onClose: () => void }) {
  const [spaces, setSpaces] = useState<Workspaces | null>(null);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [path, setPath] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const profile = selectedProfile();
    sdk
      .fetchJSON<Workspaces>(`/api/chat/workspaces${profile ? `?profile=${encodeURIComponent(profile)}` : ""}`)
      .then((w) => {
        setSpaces(w);
        browse(current || w.default_cwd);
      })
      .catch((e) => {
        setError(errorText(e));
        browse(current ?? undefined);
      });
    // Once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const browse = (to?: string) => {
    listFolder(to)
      .then((f) => {
        setFolder(f);
        setPath(f.path);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  };

  const choices: { label: string; path: string }[] = [];
  for (const p of spaces?.projects ?? []) {
    const primary = p.primary_path || p.folders?.find((f) => f.is_primary)?.path || p.folders?.[0]?.path;
    if (primary) choices.push({ label: p.name, path: primary });
  }
  for (const r of spaces?.repos ?? []) if (!choices.some((c) => c.path === r.root)) choices.push({ label: r.label, path: r.root });

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tl-modal tl-folder-picker" role="dialog" aria-label={t.chooseFolder}>
        <div className="tl-modal-title">{t.chooseFolder}</div>
        <div className="tl-mgmt-hint">{t.chooseFolderHint}</div>
        <button className="tl-pick" onClick={() => onPick(null, t.defaultFolder)}>
          <span className="tl-pick-name">{t.defaultFolder}</span>
          {spaces?.default_cwd && <span className="tl-pick-sub">{spaces.default_cwd}</span>}
        </button>
        {choices.length > 0 && (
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
        <div className="tl-popover-label">{t.browseFolders}</div>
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
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            className="tl-button tl-primary"
            disabled={!folder}
            onClick={() => folder && onPick(folder.path, folder.path.split("/").filter(Boolean).pop() || folder.path)}
          >
            {t.useThisFolder}
          </button>
        </div>
      </div>
    </div>
  );
}
