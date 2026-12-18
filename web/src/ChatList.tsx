import { pinOrder } from "./feed";
import { Deleting, type ChatDeletion } from "./ChatDeletion";
import { matchesFilter, type ChatFilter } from "./workspace";
import { useConnected } from "./connection";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { Brand } from "./BrandMark";
import {
  listSessions,
  listSessionPages,
  LIST_PAGE,
  searchSessions,
  updateSession,
  type ListView,
  type SearchHit,
  type SessionRow,
} from "./api";
import { readActiveList, RUNNING_STATUSES } from "./activeList";
import { selectedProfile } from "./sdk";
import { sameMap } from "./poll";
import { Skeleton } from "./Skeleton";
import { MoveChatDialog, ProjectDialog, ProjectGroups, useProjectTree } from "./Projects";
import { moveTargets } from "./projectChats";
import { useDismiss } from "./ChatHeader";
import { t } from "./strings";
import { gateway } from "./useChat";
import { message, relativeTime } from "./util";
import { RowMenu, rowAnchor, type RowAction } from "./RowMenu";
import { NewEntries, NewEntry } from "./NewEntry";

export type LiveState = "running" | "waiting" | "approval";
/** How often to look again while a reply runs, so its mark clears when it ends. */
const LIVE_RECHECK_MS = 4000;
/** A list read older than this is taken as stuck: the next refresh starts its own instead of waiting. */
const STUCK_READ_MS = 8000;
/** A list read that has not answered by now fails, so the error shows and later reads go ahead. */
const READ_TIMEOUT_MS = 20_000;

/** Live sessions in the gateway, by session key: replying, or waiting on the user (approval, question). */
async function readLive(fresh = false): Promise<Map<string, LiveState>> {
  await gateway.connect();
  const live = new Map<string, LiveState>();
  const profile = selectedProfile();
  const sessions = await readActiveList(gateway, { fresh, profile });
  for (const s of sessions) {
    if (!s.session_key) continue;
    if (RUNNING_STATUSES.has(String(s.status))) live.set(s.session_key, "running");
    else if (s.status === "waiting" || s.status === "approval") live.set(s.session_key, s.status);
  }
  // A question and an approval both wait. Confirm the latter with the runtime
  // id, leaving the general waiting mark on an unsupported or slow gateway.
  const waiting = sessions.filter((s) => s.status === "waiting" && s.session_key && s.id);
  const check = async () => {
    while (waiting.length) {
      const session = waiting.shift()!;
      try {
        const reply = await gateway.call<{ approvals?: { request_id?: string }[] }>("approval.pending", {
          session_id: session.id, ...(gateway.sessionAuthority && profile ? { profile } : {}),
        }, 1800);
        if (reply?.approvals?.some((a) => a?.request_id)) live.set(session.session_key!, "approval");
      } catch {
        // The session can also have closed since the list was read.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, waiting.length) }, check));
  return live;
}

/** A chat-list read on its way, and the one queued behind it. */
interface ListRead {
  view: ListView;
  /** When it started (Date.now). */
  at: number;
  done: Promise<void>;
  next: Promise<void> | null;
}

/** `promise`, or a failure once `ms` pass without an answer. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(t.listTimedOut)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timer));
}

export const liveStateOf = (live: Map<string, LiveState>, row: SessionRow): LiveState | undefined =>
  live.get(row.id) ?? row._lineage_ids?.map((id) => live.get(id)).find(Boolean);

const SOURCE_NAMES: Record<string, string> = {
  bluebubbles: "iMessage",
  photon: "iMessage",
  imessage: "iMessage",
  api_server: "API",
  telegram: "Telegram",
  discord: "Discord",
  slack: "Slack",
  whatsapp: "WhatsApp",
  signal: "Signal",
  email: "Email",
  matrix: "Matrix",
  sms: "SMS",
  webhook: "Webhook",
};

export const sourceName = (source: string) =>
  SOURCE_NAMES[source] ?? (source ? source.charAt(0).toUpperCase() + source.slice(1) : "");

export function useChatList() {
  // A late list response can still carry the unread bit we just cleared. Match only
  // the exact revision acknowledged here. A subsequent reply or a manual change wins.
  const reads = useMemo(() => {
    const seen = new Map<string, string>();
    const key = (profile: string, id: string) => JSON.stringify([profile, id]);
    const revision = (r: SessionRow) => JSON.stringify([r.last_active, r.message_count, r.last_read_at]);
    return {
      remember(profile: string, row: SessionRow) {
        if (seen.size >= 256) seen.delete(seen.keys().next().value!);
        seen.set(key(profile, row.id), revision(row));
      },
      forget(profile: string, id: string) { seen.delete(key(profile, id)); },
      apply(profile: string, rows: SessionRow[]) {
        return rows.map(r => {
          const k = key(profile, r.id);
          if (!r.unread) seen.delete(k);
          return r.unread && seen.get(k) === revision(r) ? { ...r, unread: false, last_read_at: r.last_active ?? 0 } : r;
        });
      },
    };
  }, []);
  const [view, setView] = useState<ListView>({ kind: "own" });
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Moves on every list read that lands, so the project groups read again with it. */
  const [stamp, setStamp] = useState(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  const generation = useRef(0);
  // Activity comes from the gateway, not the stored rows: `sessions.changed` (which calls refresh) moves
  // while a reply is written, and a short recheck clears the mark once nothing runs.
  const [liveKnown, setLiveKnown] = useState(false);
  const [live, setLive] = useState<Map<string, LiveState>>(new Map());

  // `fresh` after something changed (a reply ended, say): a reply cached or asked for before the
  // change could still show the chat running. Timed rechecks share the cache with the roster.
  const publishLive = useCallback((next: Map<string, LiveState> | null) => {
    setLiveKnown(next !== null);
    if (next) setLive(prev => sameMap(prev, next) ? prev : next);
  }, []);

  // A hidden tab does not look; it looks again when shown.
  const [shown, setShown] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setShown(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // At most one list read on its way and one queued: a burst of calls costs two reads, and the
  // queued one still sees everything the burst changed. Another view does not wait: its read starts
  // at once and the old one's reply is dropped. Neither does a read behind one that seems stuck
  // (fetchJSON has no timeout of its own), or the list would never update again.
  const reading = useRef<ListRead | null>(null);
  /** How many pages of this view are on screen: one, and one more for each "load more". */
  const pages = useRef(1);
  const refresh = useCallback((): Promise<void> => {
    const current = viewRef.current;
    const busy = reading.current;
    if (busy && busy.view === current && Date.now() - busy.at < STUCK_READ_MS) {
      busy.next ??= busy.done.then(() => {
        if (reading.current === busy) reading.current = null;
        return refresh();
      });
      return busy.next;
    }
    const run = ++generation.current;
    const activity = readLive(true).catch(() => null);
    const entry: ListRead = { view: current, at: Date.now(), done: Promise.resolve(), next: null };
    reading.current = entry;
    entry.done = (async () => {
      try {
        // As far as "load more" had got: reading only the first page would drop the rows below it.
        const page = await withTimeout(listSessionPages(current, pages.current), READ_TIMEOUT_MS);
        // Publish a finished turn together with its latest stored revision.
        const next = await activity;
        if (run !== generation.current) return;
        publishLive(next);
        setRows(reads.apply(selectedProfile() ?? "default", page.sessions));
        setTotal(page.total);
        setError(null);
        setStamp((n) => n + 1);
        if (current.kind === "platforms" && !current.source) {
          setPlatforms([...new Set(page.sessions.map((row) => row.source).filter(Boolean))].sort());
        }
      } catch (e) {
        // Keep what is on screen; a store that is briefly unavailable is not "no chats".
        if (run === generation.current) setError(message(e));
      } finally {
        if (reading.current === entry && !entry.next) reading.current = null;
      }
    })();
    return entry.done;
  }, []);

  useEffect(() => {
    if (!shown || !live.size) return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      if (reading.current) return;
      const run = generation.current;
      const next = await readLive().catch(() => null);
      if (stopped || run !== generation.current) return;
      // A poll may be the only end signal. Fetch the final rows before releasing their dots.
      if (next && [...live.keys()].some(id => !next.has(id))) void refresh();
      else publishLive(next);
    }, LIVE_RECHECK_MS);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [shown, live, publishLive, refresh]);

  const loadMore = useCallback(async () => {
    if (!rows) return;
    const run = generation.current;
    try {
      const page = await listSessions(viewRef.current, rows.length);
      if (run !== generation.current) return;
      if (page.sessions.length > 0) pages.current = Math.max(pages.current, Math.floor(rows.length / LIST_PAGE)) + 1;
      setRows((prev) => {
        const list = prev ?? [];
        const seen = new Set(list.map((row) => row.id));
        return [...list, ...page.sessions.filter((row) => !seen.has(row.id) && seen.add(row.id))];
      });
      setTotal(page.total);
    } catch (e) {
      setError(message(e));
    }
  }, [rows]);

  useEffect(() => {
    setRows(null);
    pages.current = 1;
    refresh();
  }, [view, refresh]);

  /** Keep the badge until the server accepts the write. */
  const markRead = useCallback(async (id: string) => {
    const now = Date.now() / 1000;
    await updateSession(id, { unread: false });
    if (reading.current) { generation.current++; void refresh(); }
    setRows(prev => prev?.map(row => row.id === id && (row.last_active ?? 0) <= now
      ? { ...row, unread: false, last_read_at: now } : row) ?? prev);
  }, [refresh]);

  const removeRow = useCallback((id: string) => {
    generation.current++;
    setRows(prev => prev?.filter(row => row.id !== id) ?? null);
    void refresh();
  }, [refresh]);

  return useMemo(
    () => ({ reads, view, setView, rows, setRows, total, platforms, error, refresh, loadMore, live, liveKnown, markRead, removeRow, stamp }),
    [reads, view, rows, total, platforms, error, refresh, loadMore, live, liveKnown, markRead, removeRow, stamp],
  );
}

export type ChatListState = ReturnType<typeof useChatList>;

interface Props {
  list: ChatListState;
  phase?: string;
  selected: string | null;
  onScreen: boolean;
  addingProject: boolean;
  setAddingProject: (open: boolean) => void;
  draftIds: Set<string>;
  onOpen: (id: string, search?: string) => void;
  onNew: () => void;
  onNewIn: (cwd: string, label: string) => void;
  deletion: ChatDeletion;
  onUnread: (profile: string, id: string, unread: boolean) => void;
  searchButton: React.ReactNode;
  switcher: React.ReactNode;
}

export const ChatList = React.memo(function ChatList({ phase, list, addingProject, setAddingProject, draftIds, selected, onScreen, onOpen, onNew, onNewIn, deletion, onUnread, searchButton, switcher }: Props) {
  const connected = useConnected();
  // Other apps and Archive: other ranges of chats, behind the ⋯ by the search field.
  const [viewsOpen, setViewsOpen] = useState(false);
  const viewsRef = useRef<HTMLDivElement>(null);
  const closeViews = useCallback(() => setViewsOpen(false), []);
  useDismiss(viewsOpen, closeViews, viewsRef);
  // The chats list is grouped by project; Hermes's tree is read again with every list read.
  const projectTree = useProjectTree(list.stamp);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<{ id: string; anchor: ReturnType<typeof rowAnchor> } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [moving, setMoving] = useState<SessionRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Search after a short pause, from two characters on.
  useEffect(() => {
    const words = query.trim();
    if (words.length < 2) {
      setHits(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchSessions(words)
        .then((result) => !cancelled && setHits(result))
        .catch((e) => !cancelled && setActionError(message(e)))
        .finally(() => !cancelled && setSearching(false));
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const act = async (row: SessionRow, action: RowAction) => {
    setActionError(null);
    try {
      if (action === "copy") return await navigator.clipboard.writeText(row.id);
      if (action === "rename") return setRenaming(row.id);
      if (action === "move") return setMoving(row);
      if (action === "unread") {
        const profile = selectedProfile() ?? "default";
        await updateSession(row.id, { unread: !row.unread });
        onUnread(profile, row.id, !row.unread);
      }
      if (action === "pin") await updateSession(row.id, { pinned: !row.pinned });
      if (action === "archive") await updateSession(row.id, { archived: !row.archived });
      if (action === "delete") {
        await deletion.remove(row);
        return;
      }
      list.refresh();
    } catch (e) {
      const status = (e as { status?: number }).status;
      setActionError(status === 409 ? t.busyChat : message(e));
    }
  };

  const rename = async (row: SessionRow, title: string) => {
    setRenaming(null);
    const value = title.trim();
    if (!value || value === row.title) return;
    try {
      list.setRows((prev) => prev?.map((r) => (r.id === row.id ? { ...r, title: value } : r)) ?? prev);
      await updateSession(row.id, { title: value });
    } catch (e) {
      setActionError(message(e));
    }
    list.refresh();
  };

  const { view } = list;
  const [choice, choose] = useState<ChatFilter | "">("");
  const filter = view.kind === "own" ? choice : "";
  const loaded = list.rows ?? [];
  const rows = filter ? loaded.filter((row) => matchesFilter(
    filter, liveStateOf(list.live, row), list.liveKnown, !!row.unread, draftIds.has(row.id),
  )) : loaded;
  const pinned = view.kind === "own" ? rows.filter((row) => row.pinned).sort(pinOrder) : [];
  const others = view.kind === "own" ? rows.filter((row) => !row.pinned) : rows;

  const renderRow = (row: SessionRow) => {
    const deleting = deletion.busy(row.id);
    const state = liveStateOf(list.live, row);
    // A chat moves to a project's folder only through the gateway's session dialect, and not while it runs or waits.
    const canMove = view.kind === "own" && !row.archived && !state && gateway.sessionAuthority && !!projectTree.tree && moveTargets(projectTree.tree, row.id).length > 0;
    return (
    <div key={row.id} onContextMenu={e => {
      if (deleting) return e.preventDefault();
      if (renaming !== row.id) setMenu({ id: row.id, anchor: rowAnchor(e) });
    }} className={`tl-row-wrap ${row.id === selected ? "tl-row-selected" : ""}`}>
      {renaming === row.id ? (
        <form
          className="tl-rename"
          onSubmit={(e) => {
            e.preventDefault();
            rename(row, (e.currentTarget.elements.namedItem("title") as HTMLInputElement).value);
          }}
        >
          <input
            name="title"
            className="tl-field"
            defaultValue={row.title ?? ""}
            autoFocus
            onBlur={(e) => rename(row, e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
          />
        </form>
      ) : (
        <button className="tl-row" disabled={deleting} aria-busy={deleting || undefined} aria-current={row.id === selected ? "true" : undefined} onClick={() => onOpen(row.id)}>
          <span className="tl-row-title">
            {state === "waiting" || state === "approval" ? (
              <span className="tl-dot tl-dot-waiting" role="img" aria-label={t.needsYou} title={t.needsYou} />
            ) : (
              row.unread && !(onScreen && row.id === selected) && state !== "running" && <span className="tl-dot" role="img" aria-label={t.unread} title={t.unread} />
            )}
            {row.title || row.preview || t.untitled}
          </span>
          {deleting ? <Deleting /> : <span className="tl-row-meta">
            {view.kind !== "own" && row.source && !["tui", "gui", "desktop", "cli", "local"].includes(row.source) && (
              <span className="tl-source">{sourceName(row.source)}</span>
            )}
            {state === "running" ? (
              <span className="tl-running">
                <span className="tl-spinner" aria-hidden />
                {row.id === selected && phase || t.replying}
              </span>
            ) : state === "waiting" || state === "approval" ? (
              <span className="tl-waiting">{state === "approval" ? t.needsApproval : t.needsYou}</span>
            ) : (
              relativeTime(row.last_active ?? row.started_at)
            )}
          </span>}
        </button>
      )}
      <button
        disabled={deleting}
        className="tl-row-more"
        aria-label={`${t.more}: ${row.title || row.preview || t.untitled}`}
        title={t.more}
        aria-haspopup="menu"
        aria-expanded={menu?.id === row.id}
        onClick={e => setMenu({ id: row.id, anchor: rowAnchor(e) })}
      >
        <Icon name="dots-three" />
      </button>
      {menu?.id === row.id && <RowMenu anchor={menu.anchor} id={row.id} pinned={row.pinned} unread={row.unread}
        archived={row.archived} canMove={canMove} close={() => setMenu(null)} choose={action => void act(row, action)} />}
    </div>
    );
  };

  return (
    <aside className="tl-list">
      <div className="tl-list-head">
        <Brand />
        {searchButton}
      </div>
      {switcher}
      <div className="tl-search tl-search-row">
        <input
          className="tl-field"
          type="search"
          placeholder={t.search}
          aria-label={t.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
        />
        <div className="tl-views" ref={viewsRef}>
          <button
            className={`tl-views-button ${view.kind !== "own" ? "tl-views-on" : ""}`}
            aria-label={`${t.viewPlatforms} · ${t.viewArchived}`}
            title={`${t.viewPlatforms} · ${t.viewArchived}`}
            aria-haspopup="menu"
            aria-expanded={viewsOpen}
            onClick={() => setViewsOpen(!viewsOpen)}
          >
            <Icon name="dots-three" />
          </button>
          {viewsOpen && (
            <div className="tl-menu tl-views-menu" role="menu">
              {(
                [
                  ["own", t.viewChats],
                  ["platforms", t.viewPlatforms],
                  ["archived", t.viewArchived],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  role="menuitemradio"
                  aria-checked={view.kind === kind}
                  className={view.kind === kind ? "tl-views-current" : ""}
                  onClick={() => {
                    setViewsOpen(false);
                    setQuery("");
                    list.setView({ kind } as ListView);
                  }}
                >
                  {label}
                  {view.kind === kind && <Icon name="check" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {hits === null && view.kind !== "own" && (
        <div className="tl-project-bar tl-view-bar">
          <button className="tl-back" onClick={() => list.setView({ kind: "own" })}>
            <Icon name="caret-left" /> {t.viewChats}
          </button>
          <span className="tl-project-name">{view.kind === "archived" ? t.viewArchived : t.viewPlatforms}</span>
        </div>
      )}
      {hits === null && view.kind === "own" && (
        <div className="tl-chat-filters">
          {loaded.some((row) => matchesFilter("waiting", liveStateOf(list.live, row), list.liveKnown, false, false)) && (
            <button className="tl-inline-action tl-waiting" aria-pressed={filter === "waiting"}
              onClick={() => choose(filter === "waiting" ? "" : "waiting")}>{t.needsYou}</button>
          )}
          <select className="tl-field" aria-label={t.work_filter} value={filter}
            onChange={(e) => choose(e.target.value as ChatFilter | "")}>
            <option value="">{t.all} · {t.viewChats}</option>
            <option value="waiting">{t.needsYou}</option>
            <option value="approval">{t.needsApproval}</option>
            <option value="running">{t.status_running}</option>
            <option value="unread">{t.unread}</option>
            <option value="draft">{t.work_drafts}</option>
            <option value="idle" disabled={!list.liveKnown}>{t.work_idle}</option>
          </select>
          {filter && <button className="tl-head-icon" aria-label={t.close} title={t.close} onClick={() => choose("")}><Icon name="x" /></button>}
        </div>
      )}
      {hits === null && view.kind === "platforms" && list.platforms.length > 1 && (
        <div className="tl-chips">
          <button className={!view.source ? "tl-chip-on" : ""} onClick={() => list.setView({ kind: "platforms" })}>
            {t.all}
          </button>
          {list.platforms.map((source) => (
            <button
              key={source}
              className={view.source === source ? "tl-chip-on" : ""}
              onClick={() => list.setView({ kind: "platforms", source })}
            >
              {sourceName(source)}
            </button>
          ))}
        </div>
      )}
      <div className="tl-list-body">
        {actionError && (
          <div className="tl-note tl-error" onClick={() => setActionError(null)}>
            {actionError}
          </div>
        )}
        {hits !== null ? (
          <>
            {searching && <div className="tl-note">{t.searching}</div>}
            {!searching && hits.length === 0 && <div className="tl-note">{t.noResults}</div>}
            {hits.map((hit) => (
              <button
                key={hit.session_id}
                disabled={deletion.busy(hit.session_id)}
                className={`tl-row tl-hit ${hit.session_id === selected ? "tl-row-selected" : ""}`}
                aria-current={hit.session_id === selected ? "true" : undefined}
                onClick={() => onOpen(hit.session_id, query.trim())}
              >
                <span className="tl-row-title">
                  {hit.title || hit.preview || t.untitled}
                  {hit.archived && <span className="tl-source">{t.archivedTag}</span>}
                </span>
                {hit.snippet && <span className="tl-snippet">{cleanSnippet(hit.snippet)}</span>}
              </button>
            ))}
          </>
        ) : (
          <>
            {view.kind === "own" && (
              <NewEntries>
                <NewEntry label={t.newChat} onClick={onNew} />
                <NewEntry label={t.newProject} icon="folder-plus" pressed={addingProject} onClick={() => setAddingProject(!addingProject)} />
              </NewEntries>
            )}
            {moving && projectTree.tree && (
              <MoveChatDialog
                chatId={moving.id}
                title={moving.title || moving.preview || t.untitled}
                targets={moveTargets(projectTree.tree, moving.id)}
                onClose={() => setMoving(null)}
                onMoved={() => {
                  setMoving(null);
                  projectTree.reload();
                  list.refresh();
                }}
              />
            )}
            {view.kind === "own" && addingProject && (
              <ProjectDialog
                onClose={() => setAddingProject(false)}
                onSaved={() => {
                  setAddingProject(false);
                  projectTree.reload();
                }}
              />
            )}
            {connected && list.error && rows.length === 0 && <div className="tl-note tl-error">{list.error}</div>}
            {list.rows === null && !list.error && <Skeleton />}
            {list.rows && !rows.length && (
              <div className="tl-note">{filter ? t.noResults : view.kind === "archived" ? t.noArchived : view.kind === "platforms" ? t.noPlatforms : t.empty}</div>
            )}
            {pinned.length > 0 && <div className="tl-group">{t.pinned}</div>}
            {pinned.map(renderRow)}
            {!filter && view.kind === "own" && list.rows !== null && projectTree.tree ? (
              <ProjectGroups
                tree={projectTree.tree}
                activeId={projectTree.activeId}
                rows={rows}
                hiddenIds={new Set(pinned.map((row) => row.id))}
                renderRow={renderRow}
                onNewIn={onNewIn}
                onChanged={() => {
                  projectTree.reload();
                  list.refresh();
                }}
              />
            ) : !filter && view.kind === "own" && list.rows !== null && !projectTree.error ? (
              <Skeleton />
            ) : (
              // Other apps, Archive, and an older server without projects: the plain list.
              <>
                {view.kind === "own" && pinned.length > 0 && others.length > 0 && <div className="tl-group">{t.recent}</div>}
                {others.map(renderRow)}
                {loaded.length > 0 && loaded.length < list.total && (
                  <button className="tl-more" onClick={list.loadMore}>
                    {t.loadMore}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
});

/** Search snippets mark matches with `>>>`/`<<<` or similar; show plain text. */
function cleanSnippet(snippet: string): string {
  return snippet.replace(/<\/?mark>|>>>|<<</g, "").replace(/\s+/g, " ").trim();
}
