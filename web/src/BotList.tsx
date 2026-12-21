import { Deleting, type ChatDeletion } from "./ChatDeletion";
import { askText } from "./question";
import { draftKey } from "./workspace";
import { updateSession, joinPages, listSessions, LIST_PAGE, type SessionRow } from "./api";
import { RUNNING_STATUSES } from "./activeList";
import { liveStateOf, type ChatListState, type LiveState } from "./ChatList";
import { pickedProfile, type Notices } from "./noticeFeed";
import { agentActivityTime, hiddenReplies, nextTopicOffset, topicPreviewSize, topicTarget, matchTopic, recentTopics, sideChats, topicTime, type FeedFilter, type Topic } from "./feed";

import { useConnected } from "./connection";
import React, { useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { avatarInk, botColor, initialSize, botMeta, botName, type Bot, type Roster } from "./bots";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { message, relativeTime } from "./util";
import { RowMenu, rowAnchor, type RowAction } from "./RowMenu";
import { MoveChatDialog, useProjectTree, type Project } from "./Projects";
import { moveTargets } from "./projectChats";
import { gateway } from "./useChat";

export function BotAvatar({ bot, avatars, size = 32 }: { bot: Bot; avatars: Record<string, string>; size?: number }) {
  const src = avatars[bot.name];
  const style = { width: size, height: size, fontSize: initialSize(size) };
  return src ? (
    <img className="tl-avatar" src={src} alt="" style={style} />
  ) : (
    <span className="tl-avatar" style={{ ...style, background: botColor(bot), color: avatarInk(botColor(bot)) }} aria-hidden>
      {Array.from(botName(bot))[0]?.toUpperCase()}
    </span>
  );
}

/** Share the gateway's membership with the feed and search. Changes to titles,
 * unread state or the order of chats do not need another tree request. */
export function useProjectTags(enabled: boolean, bots: Bot[], list: ChatListState, notices: Notices) {
  const [revision, refresh] = useState(0);
  const [tags, setTags] = useState(new Map<string, Map<string, string>>());
  const loaded = useRef(new Map<string, string>());
  const profiles = JSON.stringify(enabled ? bots.map(({ name }) => {
    const rows = name === pickedProfile() ? list.rows : notices.otherChats?.get(name);
    return [name, JSON.stringify([revision, rows?.map(row => row.id).sort()])];
  }) : []);
  useEffect(() => {
    if (!enabled) { loaded.current.clear(); return; }
    let live = true;
    const work = (JSON.parse(profiles) as [string, string][]).values();
    async function worker() {
      for (const [profile, stamp] of work) {
        if (!live) return;
        if (loaded.current.get(profile) === stamp) continue;
        try {
          const result = await gateway.call("projects.tree", { profile, preview_limit: 1 }, 30000);
          if (!live) return;
          const labels = new Map<string, string>();
          for (const project of (result?.projects ?? []) as Project[]) {
            if (project.isNoProject || !project.label) continue;
            for (const id of project.sessionIds ?? []) if (!labels.has(id)) labels.set(id, project.label);
          }
          loaded.current.set(profile, stamp);
          setTags(prev => new Map(prev).set(profile, labels));
        } catch { /* Missing project data never hides a conversation. */ }
      }
    }
    void worker();
    void worker();
    return () => { live = false; };
  }, [profiles, enabled]);
  return { tags, reload: () => refresh(n => n + 1) };
}

interface Props {
  projects: ReturnType<typeof useProjectTags>;
  roster: Roster;
  list: ChatListState;
  notices: Notices;
  readStamp: { key: string; at: number } | null;
  pendingCounts: Map<string, number>;
  phase?: string;
  selectedBot: string | null;
  selected: string | null;
  onScreen: boolean;
  owner: string;
  onOpenBot: (bot: Bot) => void;
  onTopic: (bot: Bot, row?: SessionRow) => void;
  deletion: ChatDeletion;
  onUnread: (profile: string, id: string, unread: boolean) => void;
  onManage: (bot: Bot) => void;
  onSearch: (query: string) => void;
  head: React.ReactNode;
  rooms?: (query: string) => React.ReactNode;
}

function preference(key: string) {
  try { return localStorage.getItem("talaria:" + key) === "1"; } catch { return false; }
}
function remember(key: string, value: boolean) {
  try { localStorage.setItem("talaria:" + key, value ? "1" : "0"); } catch { /* session only */ }
}
const statusLabel = (state?: LiveState, phase?: string) => state === "approval" ? t.needsApproval :
  state === "waiting" ? t.needsYou : phase || (state === "running" ? t.running : "");

export function BotList({ phase, projects, roster, list, notices, readStamp, pendingCounts, selectedBot, selected, onScreen, owner, onOpenBot, onTopic,
  deletion, onUnread, onManage, onSearch, head, rooms }: Props) {
  const connected = useConnected();
  const [recent, setRecent] = useState(() => preference("recent"));
  const [hint, setHint] = useState(() => !preference("feedHintSeen"));
  const [filter, setFilter] = useState<FeedFilter>("");
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [folded, setFolded] = useState(() => {
    try { return new Set<string>(JSON.parse(localStorage.getItem("talaria:foldedAgents") || "[]")); }
    catch { return new Set<string>(); }
  });
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const [older, setOlder] = useState(new Map<string, SessionRow[]>());
  const [extra, setExtra] = useState<Map<string, SessionRow[]>>(new Map());
  const [cursors, setCursors] = useState<Map<string, number | null>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [popup, setPopup] = useState<{ topic: Topic; anchor: ReturnType<typeof rowAnchor> } | null>(null);
  const [moving, setMoving] = useState<SessionRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const picked = pickedProfile();

  useEffect(() => {
    if (!viewOpen) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".tl-menu, .tl-feed-trigger")) setViewOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setViewOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [viewOpen]);

  useEffect(() => {
    if (!readStamp) return;
    const [profile, id] = JSON.parse(readStamp.key);
    setOlder(prev => prev.has(profile) ? new Map(prev).set(profile, prev.get(profile)!.filter(row =>
      row.id !== id || (row.last_active ?? 0) > readStamp.at)) : prev);
    setExtra(prev => prev.has(profile) ? new Map(prev).set(profile, prev.get(profile)!.map(row =>
      row.id === id && (row.last_active ?? 0) <= readStamp.at ? { ...row, unread: false, last_read_at: readStamp.at } : row)) : prev);
  }, [readStamp]);
  const pending = (topic: Topic) => {
    const { profile, id } = topicTarget(topic);
    const count = id && pendingCounts.get(draftKey(profile, id));
    return count ? t.tag_queued + " " + count : "";
  };
  const searching = !!filter;
  const bots = roster.bots ?? [];
  // Age out quiet chats even if the server returns an unchanged list.
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(Date.now() / 1000); };
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  // The first page can contain extra pins. Scan remaining windows in the
  // background and retain only unread rows, never changing the visible list.
  const scans: [string, number, number][] = [];
  const byAgent = bots.map(bot => {
    const name = botName(bot);
    const mine = bot.name === picked && list.view.kind === "own";
    const rows = mine ? list.rows : notices.otherChats?.get(bot.name);
    const more = extra.get(bot.name) ?? [];
    const all = joinPages([rows ?? [], more]);
    const total = mine ? list.total : notices.totals.get(bot.name) ?? all.length;
    // Pins appended to a full page do not advance the next offset.
    const cursor = cursors.has(bot.name) ? cursors.get(bot.name) : !rows ? 0 :
      rows.length >= LIST_PAGE && total > rows.length ? nextTopicOffset(rows, LIST_PAGE) : null;
    const live = mine ? list.live : new Map<string, LiveState>();
    if (!mine) for (const entry of notices.otherActive.get(bot.name) ?? []) {
      if (!entry.session_key) continue;
      if (RUNNING_STATUSES.has(entry.status ?? "")) live.set(entry.session_key, "running");
      if (entry.status === "waiting" || entry.status === "approval") live.set(entry.session_key, entry.status);
    }
    const own = bot.canonical_session;
    const ownNews = notices.unread.find(n => n.where === "bot" && n.profile === bot.name);
    const fixed: Topic = { bot, name, pinned: !!botMeta(bot).pinned, unread: ownNews?.kind === "reply" ||
      !!all.find(row => row.id === own?.id || row.id === own?.resolved_id)?.unread,
      state: roster.approvals.has(bot.name) ? "approval" : ownNews?.kind === "ask" ? "waiting" :
        roster.running.has(bot.name) ? "running" : own ? live.get(own.resolved_id ?? own.id) : undefined };
    if (fixed.state || (onScreen && selectedBot === bot.name)) fixed.unread = false;
    const side = sideChats(bot, all);
    const tags = projects.tags.get(bot.name);
    const children: Topic[] = side.map(row => {
      const state = liveStateOf(live, row);
      return { bot, name, row, project: tags?.get(row.id), pinned: !!row.pinned, unread: !state && !!row.unread && !(onScreen && owner === bot.name && selected === row.id), state };
    }).filter(item => matchTopic(item, filter, ""));
    const entries = children.filter(t => !t.pinned);
    let unseen = 0;
    if (!recent && !searching && cursor != null && rows && all.length < total) {
      scans.push([bot.name, cursor, total]);
      const loaded = new Set(all.map(row => row.id));
      unseen = sideChats(bot, older.get(bot.name) ?? []).filter(row =>
        !loaded.has(row.id) && !liveStateOf(live, row) && !(onScreen && owner === bot.name && selected === row.id)).length;
    }
    const count = side.length + (cursor == null ? 0 : Math.max(0, total - all.length));
    return { bot, fixed, children, entries, count, unseen, activityAt: agentActivityTime(bot, side), matches: matchTopic(fixed, filter, ""),
      missing: !rows && !extra.has(bot.name), cursor };
  });

  // Recheck older replies on a visible page, less often than the live list.
  const scanKey = JSON.stringify(scans);
  const scanWindow = Math.floor(now / 120);
  useEffect(() => {
    let cancelled = false;
    if (!connected) return;
    void (async () => {
      for (const [name, start, total] of scans) {
        const found: SessionRow[] = [];
        try {
          for (let offset = start; offset < total; offset += LIST_PAGE) {
            if (cancelled) return;
            const page = await listSessions({ kind: "own" }, offset, name);
            found.push(...page.sessions.filter(row => row.unread && !row.pinned));
            if (page.sessions.length < LIST_PAGE || offset + LIST_PAGE >= page.total) break;
          }
          if (!cancelled) setOlder(prev => new Map(prev).set(name, found));
        } catch { /* Keep the previous count when the older pages are unavailable. */ }
      }
    })();
    return () => { cancelled = true; };
  }, [scanKey, picked, connected, scanWindow]);

  async function load(bot: Bot, offset: number) {
    if (busy) return;
    setBusy(bot.name);
    try {
      const page = await listSessions({ kind: "own" }, offset, bot.name);
      setCursors(prev => new Map(prev).set(bot.name,
        page.sessions.length >= LIST_PAGE && offset + LIST_PAGE < page.total ? offset + LIST_PAGE : null));
      setExtra(prev => new Map(prev).set(bot.name, joinPages([prev.get(bot.name) ?? [], page.sessions])));
    } catch (e) { setActionError(message(e)); }
    finally { setBusy(null); }
  }

  const pin = async (bot: Bot) => {
    setViewOpen(false);
    try { await roster.setPinned(bot, !botMeta(bot).pinned); }
    catch (e) { setActionError(t.pinFailed + " " + message(e)); }
  };
  const open = (bot: Bot) => {
    setHint(false);
    remember("feedHintSeen", true);
    onOpenBot(bot);
  };
  function showMenu(e: React.MouseEvent<HTMLElement>, topic: Topic) {
    setViewOpen(false);
    setPopup({ topic, anchor: rowAnchor(e) });
  }
  async function choose(topic: Topic, action: RowAction) {
    const { profile, id } = topicTarget(topic);
    const { bot, row } = topic;
    setActionError(null);
    if (action === "new") return onTopic(bot);
    if (action === "manage") return onManage(bot);
    if (!row && action === "pin") return pin(bot);
    if (!id) return;
    try {
      if (action === "copy") return await navigator.clipboard.writeText(id);
      if (action === "move" && row && profile === picked) return setMoving(row);
      if (action === "delete" && row) {
        if (!await deletion.remove(row, profile)) return;
      } else {
        const title = action === "rename" && row ? (await askText(t.rename, row.title ?? ""))?.trim() : null;
        const change = action === "unread" ? { unread: !topic.unread } :
          action === "pin" ? { pinned: !topic.pinned } : action === "archive" && row ? { archived: true } :
          title && title !== row?.title ? { title } : null;
        if (!change) return;
        await updateSession(id, change, profile);
        if (action === "unread") onUnread(profile, id, !topic.unread);
        setExtra(prev => new Map(prev).set(profile, (prev.get(profile) ?? []).map(r => r.id === id ? { ...r, ...change } : r)));
      }
      if (action === "delete" || action === "archive") {
        setExtra(prev => new Map(prev).set(profile, (prev.get(profile) ?? []).filter(r => r.id !== id)));
      }
      if (action !== "delete") { list.refresh(); notices.refresh(); }
    } catch (e) {
      setActionError(action === "copy" ? t.copyFailed : (e as { status?: number }).status === 409 ? t.busyChat : message(e));
    }
  }
  const renderTopic = (item: Topic, nested = false) => {
    const { bot, row, state } = item;
    const waiting = state === "waiting" || state === "approval";
    const failed = item.unread && notices.unread.some(n => n.failed && n.profile === bot.name &&
      (row ? n.where === "chat" && n.id === row.id : n.where === "bot" || n.id === bot.canonical_session?.id));
    const dot = waiting ? <span className="tl-dot tl-dot-waiting" role="img" aria-label={t.needsYou} /> :
      item.unread && <span className="tl-dot" role="img" aria-label={t.unread} />;
    const deleting = !!row && deletion.busy(row.id, bot.name);
    const active = row ? selected === row.id && owner === bot.name && !selectedBot : selectedBot === bot.name;
    return (
      <button key={JSON.stringify([bot.name, row?.id])}
        className={`tl-row tl-topic ${nested ? "tl-nested" : ""} ${active ? "tl-row-selected" : ""}`}
        disabled={deleting || (!connected && !row && !bot.canonical_session)} aria-busy={deleting || undefined}
        aria-haspopup="menu" onContextMenu={e => deleting ? e.preventDefault() : showMenu(e, item)}
        aria-current={active || undefined} onClick={() => row ? onTopic(bot, row) : open(bot)}>
        {nested && dot}
        {!nested && <BotAvatar bot={bot} avatars={roster.avatars} size={28} />}
        <span className="tl-bot-text">
          <span className="tl-row-title">
            <span className="tl-bot-name">{row ? row.title || row.preview || t.untitled : item.name + " · " + t.feed_fixed}</span>
            {!nested && dot}
          </span>
          {!nested && <span className="tl-snippet">{[row && item.name, pending(item), statusLabel(state, active ? phase : undefined)].filter(Boolean).join(" · ")}</span>}
        </span>
        {!deleting && item.project && <span className="tl-project-tag" title={item.project}>{item.project}</span>}
        {deleting ? <Deleting /> : <span className={nested && state ? state === "running" ? "tl-running" : "tl-waiting" : "tl-row-meta"}>
          {failed ? t.agent_failed : (nested && (statusLabel(state, active ? phase : undefined) || pending(item))) || (topicTime(item) ? relativeTime(topicTime(item)) : "")}
        </span>}
      </button>
    );
  };

  const renderAgent = ({ bot, fixed, children, entries, count, unseen, activityAt, missing, cursor }: typeof byAgent[number]) => {
    const unfolded = !folded.has(bot.name) || searching;
    const name = botName(bot);
    const limit = Math.max(topicPreviewSize(entries, now), limits.get(bot.name) ?? 0);
    const show = unfolded ? entries.slice(0, searching ? undefined : limit) : [];
    const urgent = [fixed, ...entries.slice(show.length)].some(row => row.state === "waiting" || row.state === "approval");
    const hiddenUnread = unseen + hiddenReplies(entries, show.length);
    const badge = hiddenUnread > 0 && <span className="tl-topic-count">{hiddenUnread}</span>;
    const unreadLabel = hiddenUnread ? " · " + t.unread + " " + hiddenUnread : "";
    const newLabel = t.newTopic + " · " + name;
    return (
      <div key={bot.name} className="tl-agent-block">
        <div onContextMenu={e => showMenu(e, fixed)} className={`tl-row-wrap tl-agent ${bot.name === selectedBot ? "tl-row-selected" : ""}`}>
          <button className="tl-row tl-bot-row" aria-current={bot.name === selectedBot || undefined}
            title={t.feed_fixed} onClick={() => open(bot)}>
            <BotAvatar bot={bot} avatars={roster.avatars} />
            <span className="tl-bot-text">
              <span className="tl-row-title">
                <span className="tl-bot-name">{name}</span>
                {pending(fixed) && <small>{pending(fixed)}</small>}
                {urgent ? <span className="tl-dot tl-dot-waiting" aria-label={t.needsYou} role="img" /> :
                  fixed.unread && <span className="tl-dot" aria-label={t.unread} role="img" />}
              </span>
              <span className="tl-snippet">{fixed.state ? <span className={fixed.state === "running" ? "tl-running" : "tl-waiting"}>{statusLabel(fixed.state, selectedBot === bot.name ? phase : undefined)}</span> :
                missing ? t.feed_fixed : t.chatCount.replace("{n}", String(count))}{activityAt > 0 && " · " + relativeTime(activityAt)}</span>
            </span>
          </button>
          <button className="tl-head-icon tl-agent-add" title={newLabel} aria-label={newLabel} onClick={() => onTopic(bot)}><Icon name="chat-plus" /></button>
          <button className="tl-head-icon tl-feed-trigger" aria-label={t.more + " · " + name} title={t.more}
            aria-haspopup="menu" aria-expanded={popup?.topic.bot.name === bot.name && !popup.topic.row}
            onClick={e => showMenu(e, fixed)}><Icon name="dots-three" /></button>
          <button className="tl-head-icon" aria-expanded={unfolded} aria-label={t.feed_topics + " · " + name + (unfolded ? "" : unreadLabel)}
            title={t.feed_topics} disabled={searching} onClick={() => {
              const next = new Set(folded);
              if (unfolded) next.add(bot.name); else next.delete(bot.name);
              setFolded(next);
              try { localStorage.setItem("talaria:foldedAgents", JSON.stringify([...next])); } catch { /* session only */ }
              if (!unfolded && missing) void load(bot, 0);
            }}>{!unfolded && badge}<Icon name={unfolded ? "caret-down" : "caret-right"} /></button>
        </div>
        {show.map(row => renderTopic(row, true))}
        {unfolded && (missing || show.length < entries.length || cursor != null) &&
          <button className="tl-link tl-feed-more" disabled={!!busy} onClick={() => {
            if (show.length >= entries.length) void load(bot, cursor ?? 0);
            setLimits(new Map(limits).set(bot.name, limit + 10));
          }}>{busy === bot.name ? t.searching : missing ? t.retry : t.loadMore}{hiddenUnread > 0 && <span className="tl-topic-unread">{t.unread} {badge}</span>}</button>}
      </div>
    );
  };

  const matches = byAgent.filter(group => group.matches || group.children.length);
  const ordered = recentTopics(byAgent.flatMap(g => [...(g.matches ? [g.fixed] : []), ...g.children]));
  const filters = [["", t.all], ["waiting", t.needsYou], ["running", t.running], ["unread", t.unread]] as const;
  const pins = ordered.filter(it => it.pinned && (recent || it.row));
  const section = (label: string, items: React.ReactNode[]) => items.length > 0 && <><div className="tl-group">{label}</div>{items}</>;
  return (
    <aside className="tl-list tl-feed">
      {popup && <RowMenu anchor={popup.anchor} agent={!popup.topic.row} pinned={popup.topic.pinned}
        unread={popup.topic.unread} id={topicTarget(popup.topic).id}
        canMove={!!popup.topic.row && popup.topic.bot.name === picked && !popup.topic.state && gateway.sessionAuthority}
        close={() => setPopup(null)} choose={action => void choose(popup.topic, action)} />}
      {moving && <FeedMove row={moving} close={() => setMoving(null)} refresh={() => { list.refresh(); projects.reload(); }} />}
      {head}
      <div className="tl-search">
        <button className="tl-field tl-command-search" aria-label={t.work_search}
          aria-keyshortcuts="Control+k Meta+k" onClick={() => onSearch("")}>
          <Icon name="search" /><span>{t.work_search}</span><kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
      </div>
      <div className="tl-feed-view">
        <button className="tl-feed-trigger tl-mode-choice" title={t.work_filter} aria-haspopup="menu" aria-expanded={viewOpen}
          onClick={() => setViewOpen(!viewOpen)}>
          {recent ? t.feed_recent : t.feed_agents}<Icon name="caret-down" />
        </button>
        {viewOpen && <div className="tl-menu" role="menu">
          {[t.feed_agents, t.feed_recent].map((label, i) => <button key={label} role="menuitemradio" aria-checked={recent === !!i}
            onClick={() => { setRecent(!!i); remember("recent", !!i); setViewOpen(false); }}>{label} {recent === !!i && <Icon name="check" />}</button>)}
          <hr />
          {filters.map(([id, label]) => <button key={id} role="menuitemradio" aria-checked={filter === id}
            onClick={() => { setFilter(id); setViewOpen(false); }}>{label} {filter === id && <Icon name="check" />}</button>)}
        </div>}
        {filter && <button className="tl-link" onClick={() => setFilter("")}>{filters.find(([id]) => id === filter)?.[1]} <Icon name="x" /></button>}
      </div>
      <div className="tl-list-body">
        {notices.stale.length > 0 && <button className="tl-link tl-feed-more" onClick={notices.refresh}>{t.retry} · {notices.stale.join(", ")}</button>}
        {actionError && <div className="tl-note tl-error" onClick={() => setActionError(null)}>{actionError}</div>}
        {hint && !recent && <button className="tl-feed-hint" onClick={() => { setHint(false); remember("feedHintSeen", true); }}>{t.feed_hint}<Icon name="x" /></button>}
        {!roster.bots && !roster.error && <Skeleton />}
        {connected && roster.error && !roster.bots && <div className="tl-note tl-error">{roster.error}</div>}
        {section(t.pinned, pins.map(row => renderTopic(row)))}
        {recent ? section(t.feed_recent, ordered.filter(row => !row.pinned).map(row => renderTopic(row))) :
          matches.map(renderAgent)}
        {!filter && rooms?.("")}
        {recent && byAgent.filter(a => a.cursor != null && (!a.missing || notices.otherChats)).map(a =>
          <button className="tl-link tl-feed-more" key={a.bot.name} disabled={!!busy}
            onClick={() => load(a.bot, a.cursor ?? 0)}>{t.loadMore} · {a.fixed.name}</button>)}
        {roster.bots && !(recent ? ordered.length : matches.length) && <div className="tl-note">{searching ? t.noResults : t.empty}</div>}
      </div>
    </aside>
  );
}

/** Read the picked profile's project tree only when a move was requested. */
function FeedMove({ row, close, refresh }: { row: SessionRow; close: () => void; refresh: () => void }) {
  const { tree, error } = useProjectTree(row.id);
  if (!tree) return <button className="tl-note" onClick={close}>{error || t.searching} · {t.cancel}</button>;
  return <MoveChatDialog chatId={row.id} title={row.title || row.preview || t.untitled}
    targets={moveTargets(tree, row.id)} onClose={close} onMoved={() => { close(); refresh(); }} />;
}
