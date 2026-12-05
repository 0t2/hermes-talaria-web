// Where a new chat starts: the composer's "Starts in" menu, and the default project behind it.
// The default project is Hermes's own active project (`projects.set_active`, the same pointer as
// `hermes project use` and the desktop app), read back from `projects.list`. Hermes leaves it to the
// client to start new chats in it, as the desktop app does. Shapes: tui_gateway/methods_projects.py.
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { useDismiss } from "./ChatHeader";
import { Icon } from "./Icon";
import { sdk, selectedProfile } from "./sdk";
import { t } from "./strings";
import { gateway } from "./useChat";
import { errorText } from "./util";

export interface StartFolder {
  cwd: string;
  label: string;
}

interface HermesProject {
  id: string;
  name: string;
  archived?: boolean;
  primary_path?: string | null;
  folders?: { path: string; is_primary?: boolean }[];
}

export const profileArg = () => {
  const profile = selectedProfile();
  return profile ? { profile } : {};
};

/** `/Users/me/code/app` → `~/code/app`: the home part says nothing and pushes the useful end out of view. */
export function shortPath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~").replace(/^\/root(?=\/|$)/, "~");
}

const primaryOf = (p: HermesProject) => p.primary_path || p.folders?.find((f) => f.is_primary)?.path || p.folders?.[0]?.path || null;

async function readProjects(): Promise<{ projects: HermesProject[]; activeId: string | null }> {
  await gateway.connect();
  const reply = await gateway.call("projects.list", profileArg(), 30_000);
  const projects = ((reply?.projects ?? []) as HermesProject[]).filter((p) => !p.archived && primaryOf(p));
  return { projects, activeId: (reply?.active_id as string | null) ?? null };
}

/** A row of the menu: a made project, or a repo Hermes found from past chats (`isAuto`, not in projects.db). */
interface Place {
  id: string;
  name: string;
  path: string;
  isAuto: boolean;
}

/** The same projects the Projects tab shows (`projects.tree`), so found repos are offered too. */
async function readPlaces(): Promise<{ places: Place[]; activeId: string | null }> {
  await gateway.connect();
  const reply = await gateway.call("projects.tree", profileArg(), 60_000);
  const rows = (reply?.projects ?? []) as { id: string; label: string; path?: string | null; isAuto?: boolean; isNoProject?: boolean }[];
  const places = rows
    .filter((r) => !r.isNoProject && r.path)
    .map((r) => ({ id: r.id, name: r.label, path: r.path!, isAuto: !!r.isAuto }));
  return { places, activeId: (reply?.active_id as string | null) ?? null };
}

const asFolder = (p: HermesProject | undefined): StartFolder | null => {
  const cwd = p && primaryOf(p);
  return p && cwd ? { cwd, label: p.name } : null;
};

// The last default project seen, per profile, so "Starts in" shows it at once on reload instead of
// flashing "Default folder" until projects.list answers. Hermes stays the source: the reply replaces it.
const cacheKey = () => `talaria:default-project:${selectedProfile() || "default"}`;

function readCached(): StartFolder | null {
  try {
    const raw = window.localStorage.getItem(cacheKey());
    const folder = raw ? (JSON.parse(raw) as StartFolder) : null;
    return folder && typeof folder.cwd === "string" && typeof folder.label === "string" ? folder : null;
  } catch {
    return null;
  }
}

function writeCached(folder: StartFolder | null) {
  try {
    if (folder) window.localStorage.setItem(cacheKey(), JSON.stringify(folder));
    else window.localStorage.removeItem(cacheKey());
  } catch {
    // Storage blocked: the label just loads a moment later.
  }
}

/** Sent on window after the default project changes here, so every view that shows it reads it again. */
export const DEFAULT_PROJECT_CHANGED = "talaria:default-project-changed";

/**
 * Make `project` the default (Hermes's active project), or clear it with null. A repo Hermes only
 * found is not in projects.db: it becomes a project first, active at once (`projects.create` `use`).
 */
export async function setDefaultProject(project: { id: string; name: string; path: string; isAuto?: boolean } | null): Promise<string | null> {
  let id: string | null;
  if (project?.isAuto) {
    const reply = await gateway.call(
      "projects.create",
      { name: project.name, folders: [project.path], primary_path: project.path, use: true, ...profileArg() },
      60_000,
    );
    id = (reply?.project as { id: string } | null)?.id ?? null;
  } else {
    const reply = await gateway.call("projects.set_active", { id: project?.id ?? null, ...profileArg() }, 30_000);
    id = (reply?.active_id as string | null) ?? null;
  }
  window.dispatchEvent(new Event(DEFAULT_PROJECT_CHANGED));
  return id;
}

/** Loads the default project and hands its folder to `apply` (the cached one first); returns a reload. */
export function useDefaultProject(apply: (folder: StartFolder | null) => void) {
  const load = useCallback(async () => {
    try {
      const { projects, activeId } = await readProjects();
      const folder = asFolder(projects.find((p) => p.id === activeId));
      writeCached(folder);
      apply(folder);
    } catch {
      // No projects on an older server: new chats keep the profile's default folder.
    }
  }, [apply]);
  useEffect(() => {
    const cached = readCached();
    if (cached) apply(cached);
    void load();
    const again = () => void load();
    window.addEventListener(DEFAULT_PROJECT_CHANGED, again);
    return () => window.removeEventListener(DEFAULT_PROJECT_CHANGED, again);
  }, [apply, load]);
  return load;
}

export function StartFolderMenu({
  current,
  fallback,
  onPick,
  onBrowse,
}: {
  /** The folder picked for this chat, if any. */
  current: StartFolder | null;
  /** The default project's folder, used when nothing was picked. */
  fallback: StartFolder | null;
  onPick: (folder: StartFolder | null) => void;
  onBrowse: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<Place[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [defaultCwd, setDefaultCwd] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    readPlaces()
      .then((r) => {
        if (!live) return;
        setProjects(r.places);
        setActiveId(r.activeId);
      })
      .catch((e) => live && (setProjects([]), setError(errorText(e))));
    const profile = selectedProfile();
    sdk
      .fetchJSON<{ default_cwd?: string }>(`/api/chat/workspaces${profile ? `?profile=${encodeURIComponent(profile)}` : ""}`)
      .then((w) => live && setDefaultCwd(w.default_cwd ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open]);

  const shown = current ?? fallback;
  // The profile's own folder: nothing picked and no default project, or picked by name.
  const onDefault = !shown || (current?.label === t.defaultFolder && current.cwd === defaultCwd);
  const pick = (folder: StartFolder | null) => {
    onPick(folder);
    setOpen(false);
  };

  return (
    <div className="tl-popover-wrap" ref={ref}>
      <button className="tl-inline-action" title={shown?.cwd ?? defaultCwd ?? undefined} aria-expanded={open} onClick={() => setOpen(!open)}>
        {shown?.label ?? t.defaultFolder} <Icon name="caret-down" />
      </button>
      {open && (
        <div className="tl-popover tl-start-menu" role="menu">
          <div className="tl-popover-section tl-start-section">
            <div className="tl-popover-label">{t.projects}</div>
            {projects === null && <div className="tl-start-note">…</div>}
            {projects?.length === 0 && !error && <div className="tl-start-note">{t.noProjects}</div>}
            {projects?.map((p) => {
              const cwd = p.path;
              const isDefault = p.id === activeId;
              return (
                <button
                  key={p.id}
                  className={`tl-start-pick ${shown?.cwd === cwd ? "tl-start-on" : ""}`}
                  role="menuitem"
                  onClick={() => pick({ cwd, label: p.name })}
                >
                    <Icon name="folder" />
                    <span className="tl-start-text">
                      <span className="tl-start-name">
                        {p.name}
                        {isDefault && <span className="tl-start-tag">{t.defaultProject}</span>}
                      </span>
                      <span className="tl-start-path">{shortPath(cwd)}</span>
                    </span>
                    {!onDefault && shown?.cwd === cwd && <Icon name="check" />}
                </button>
              );
            })}
            {error && <div className="tl-start-note tl-error">{error}</div>}
          </div>
          <div className="tl-popover-section tl-start-section">
            <button
              className={`tl-start-pick ${onDefault ? "tl-start-on" : ""}`}
              role="menuitem"
              // With a default project, the profile's own folder has to be named to be chosen: wait for it.
              disabled={!!fallback && !defaultCwd}
              onClick={() => pick(fallback && defaultCwd ? { cwd: defaultCwd, label: t.defaultFolder } : null)}
            >
              <Icon name="circle-dashed" />
              <span className="tl-start-text">
                <span className="tl-start-name">{t.defaultFolder}</span>
                {defaultCwd && <span className="tl-start-path">{shortPath(defaultCwd)}</span>}
              </span>
              {onDefault && <Icon name="check" />}
            </button>
            <button
              className="tl-start-pick"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onBrowse();
              }}
            >
              <Icon name="folder-open" />
              <span className="tl-start-text">
                <span className="tl-start-name">{t.otherFolder}</span>
              </span>
            </button>
          </div>
          <div className="tl-popover-hint">{t.defaultProjectHint}</div>
        </div>
      )}
    </div>
  );
}

/** Settings: pick the default project, or none (new chats then use the default folder). */
export function DefaultProjectRow() {
  const [projects, setProjects] = useState<HermesProject[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    readProjects()
      .then((r) => {
        setProjects(r.projects);
        setActiveId(r.activeId);
      })
      .catch((e) => (setProjects([]), setError(errorText(e))));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener(DEFAULT_PROJECT_CHANGED, load);
    return () => window.removeEventListener(DEFAULT_PROJECT_CHANGED, load);
  }, [load]);

  const choose = async (id: string) => {
    const project = projects?.find((p) => p.id === id);
    setBusy(true);
    setError(null);
    try {
      setActiveId(await setDefaultProject(project ? { id: project.id, name: project.name, path: primaryOf(project)! } : null));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-mgmt-row tl-row-flat">
      <div className="tl-mgmt-main">
        <span className="tl-mgmt-name">{t.defaultProject}</span>
        <span className="tl-mgmt-sub">{error ?? t.defaultProjectSettingHint}</span>
      </div>
      <select
        className="tl-field tl-language"
        aria-label={t.defaultProject}
        value={activeId ?? ""}
        disabled={busy || projects === null}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">{t.noDefaultProject}</option>
        {projects?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </div>
  );
}
