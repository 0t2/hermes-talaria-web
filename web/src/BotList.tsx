import { draftKey } from "./workspace";
import { searchSessions, updateSession, deleteSession, joinPages, listSessions, LIST_PAGE, type SessionRow } from "./api";
import { RUNNING_STATUSES } from "./activeList";
import { liveStateOf, type ChatListState, type LiveState } from "./ChatList";
import { pickedProfile, type Notices } from "./noticeFeed";
import { topicTarget, matchTopic, recentTopics, sideChats, topicTime, type FeedFilter, type Topic } from "./feed";

import { useConnected } from "./connection";
import React, { useEffect, useState } from "./react";
import { Icon } from "./Icon";
import { avatarInk, botColor, initialSize, botMeta, botName, type Bot, type Roster } from "./bots";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { message, relativeTime } from "./util";
import { RowMenu, rowAnchor, type RowAction } from "./RowMenu";
import { MoveChatDialog, useProjectTree } from "./Projects";
import { moveTargets } from "./projectChats";
import { gateway } from "./useChat";
import { NewEntries, NewEntry } from "./NewEntry";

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

interface Props {
  roster: Roster;
  list: ChatListState;
  notices: Notices;
  readStamp: { key: string; at: number } | null;
  pendingCounts: Map<string, number>;
  manageOnly: boolean;
  selectedBot: string | null;
  selected: string | null;
  owner: string;
  onOpenBot: (bot: Bot) => void;
  onTopic: (bot: Bot, row?: SessionRow) => void;
  onDeleted: (id: string) => void;
  onUnread: (profile: string, id: string, unread: boolean) => void;
  onManage: (bot: Bot) => void;
  onHistory: (create: boolean) => void;
  onSettings: () => void;
  shelf: React.ReactNode;
  head: React.ReactNode;
  footer: React.ReactNode;
  rooms?: (query: string) => React.ReactNode;
  onNew: () => void;
  onNewRoom?: () => void;
}

function preference(key: string) {
  try { return localStorage.getItem("talaria:" + key) === "1"; } catch { return false; }
}
function remember(key: string, value: boolean) {
  try { localStorage.setItem("talaria:" + key, value ? "1" : "0"); } catch { /* session only */ }
}
const statusLabel = (state?: LiveState) => state === "approval" ? t.needsApproval :
  state === "waiting" ? t.needsYou : state === "running" ? t.running : "";

export function BotList({ roster, list, notices, readStamp, pendingCounts, manageOnly, selectedBot, selected, owner, onOpenBot, onTopic,
  onDeleted, onUnread, onManage, onHistory, onSettings, shelf, head, footer, rooms, onNew, onNewRoom }: Props) {
  const connected = useConnected();
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(() => preference("recent"));
  const [hint, setHint] = useState(() => !preference("feedHintSeen"));
  const [filter, setFilter] = useState<FeedFilter>("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const [extra, setExtra] = useState<Map<string, SessionRow[]>>(new Map());
  const [cursors, setCursors] = useState<Map<string, number | null>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [popup, setPopup] = useState<{ topic: Topic; anchor: ReturnType<typeof rowAnchor> } | null>(null);
  const [moving, setMoving] = useState<SessionRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const picked = pickedProfile();

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".tl-menu, .tl-feed-trigger")) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(null); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  useEffect(() => {
    if (!readStamp) return;
    const [profile, id] = JSON.parse(readStamp.key);
    setExtra(prev => prev.has(profile) ? new Map(prev).set(profile, prev.get(profile)!.map(row =>
      row.id === id && (row.last_active ?? 0) <= readStamp.at ? { ...row, unread: false, last_read_at: readStamp.at } : row)) : prev);
  }, [readStamp]);
  const pending = (topic: Topic) => {
    const { profile, id } = topicTarget(topic);
    const count = id && pendingCounts.get(draftKey(profile, id));
    return count ? t.tag_queued + " " + count : "";
  };
  const words = query.trim().toLowerCase();
  const searching = !!words || !!filter;
  const bots = roster.bots ?? [];
  const byAgent = bots.map(bot => {
    const name = botName(bot);
    const mine = bot.name === picked && list.view.kind === "own";
    const rows = mine ? list.rows : notices.otherChats?.get(bot.name);
    const more = extra.get(bot.name) ?? [];
    const all = joinPages([rows ?? [], more]);
    const total = mine ? list.total : notices.totals.get(bot.name) ?? all.length;
    const cursor = cursors.has(bot.name) ? cursors.get(bot.name) : !rows ? 0 :
      rows.length >= LIST_PAGE && total > rows.length ? rows.length : null;
    const live = mine ? list.live : new Map<string, LiveState>();
    if (!mine) for (const entry of notices.otherActive.get(bot.name) ?? []) {
      if (!entry.session_key) continue;
      if (RUNNING_STATUSES.has(entry.status ?? "")) live.set(entry.session_key, "running");
      if (entry.status === "waiting") live.set(entry.session_key, "waiting");
    }
    const own = bot.canonical_session;
    const ownNews = notices.unread.find(n => n.where === "bot" && n.profile === bot.name);
    const fixed: Topic = { bot, name, pinned: !!botMeta(bot).pinned, unread: ownNews?.kind === "reply" ||
      !!all.find(row => row.id === own?.id || row.id === own?.resolved_id)?.unread,
      state: roster.approvals.has(bot.name) ? "approval" : ownNews?.kind === "ask" ? "waiting" :
        roster.running.has(bot.name) ? "running" : own ? live.get(own.resolved_id ?? own.id) : undefined };
    const children = sideChats(bot, all).map(row => ({
      bot, name, row, pinned: !!row.pinned, unread: !!row.unread, state: liveStateOf(live, row),
    })).filter(item => matchTopic(item, filter, words));
    return { bot, fixed, children, matches: matchTopic(fixed, filter, words),
      missing: !rows && !extra.has(bot.name), cursor };
  });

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
    setMenu(null);
    try { await roster.setPinned(bot, !botMeta(bot).pinned); }
    catch (e) { setActionError(t.pinFailed + " " + message(e)); }
  };
  const open = (bot: Bot) => {
    if (manageOnly) return onManage(bot);
    setHint(false);
    remember("feedHintSeen", true);
    onOpenBot(bot);
  };
  function showMenu(e: React.MouseEvent<HTMLElement>, topic: Topic) {
    setMenu(null);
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
        if (!window.confirm(t.deleteConfirm.replace("{title}", row.title || row.preview || t.untitled))) return;
        await deleteSession(id, profile);
        if (profile === owner) onDeleted(id);
      } else {
        const title = action === "rename" && row ? window.prompt(t.rename, row.title ?? "")?.trim() : null;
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
      list.refresh();
      notices.refresh();
    } catch (e) {
      setActionError(action === "copy" ? t.copyFailed : (e as { status?: number }).status === 409 ? t.busyChat : message(e));
    }
  }
  const renderTopic = (item: Topic, nested = false) => {
    const { bot, row, state } = item;
    const active = row ? selected === row.id && owner === bot.name && !selectedBot : selectedBot === bot.name;
    return (
      <button key={JSON.stringify([bot.name, row?.id])}
        className={`tl-row tl-topic ${nested ? "tl-nested" : ""} ${active ? "tl-row-selected" : ""}`}
        disabled={!connected && !row && !bot.canonical_session} aria-haspopup="menu" onContextMenu={e => showMenu(e, item)}
        aria-current={active || undefined} onClick={() => row ? onTopic(bot, row) : open(bot)}>
        {!nested && <BotAvatar bot={bot} avatars={roster.avatars} size={28} />}
        <span className="tl-bot-text">
          <span className="tl-row-title">
            <span className="tl-bot-name">{row ? row.title || row.preview || t.untitled : item.name + " · " + t.feed_fixed}</span>
            {item.unread && <span className="tl-dot" role="img" aria-label={t.unread} />}
          </span>
          <span className="tl-snippet">{[nested || !row ? "" : item.name, pending(item), statusLabel(state), topicTime(item) ? relativeTime(topicTime(item)) : ""].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
    );
  };

  const renderAgent = ({ bot, fixed, children, missing, cursor }: typeof byAgent[number]) => {
    const unfolded = expanded.has(bot.name) || searching;
    const name = botName(bot);
    const topics = children.filter(row => !row.pinned);
    const limit = limits.get(bot.name) ?? 4;
    const preview = bot.canonical_session?.preview?.trim();
    const show = unfolded ? topics.slice(0, searching ? undefined : limit) : topics.filter(t => t.state).slice(0, 1);
    const newLabel = t.newTopic + " · " + name;
    return (
      <div key={bot.name} className="tl-agent-block">
        <div onContextMenu={e => showMenu(e, fixed)} className={`tl-row-wrap tl-agent ${bot.name === selectedBot && !manageOnly ? "tl-row-selected" : ""}`}>
          {!manageOnly && <button className="tl-head-icon" aria-expanded={unfolded} aria-label={t.feed_topics + " · " + name}
            title={t.feed_topics} disabled={searching} onClick={() => {
              const next = new Set(expanded);
              if (unfolded) next.delete(bot.name); else next.add(bot.name);
              setExpanded(next);
              if (!unfolded && missing) void load(bot, 0);
            }}><Icon name={unfolded ? "caret-down" : "caret-right"} /></button>}
          <button className="tl-row tl-bot-row" aria-current={bot.name === selectedBot && !manageOnly || undefined}
            title={manageOnly ? t.manage : t.feed_fixed} onClick={() => open(bot)}>
            <BotAvatar bot={bot} avatars={roster.avatars} />
            <span className="tl-bot-text">
              <span className="tl-row-title">
                <span className="tl-bot-name">{name}</span>
                {pending(fixed) && <small>{pending(fixed)}</small>}
                {(fixed.unread || (!unfolded && topics.some(row => row.unread))) && <span className="tl-dot" aria-label={t.unread} role="img" />}
              </span>
              <span className="tl-snippet">{manageOnly ? bot.description || bot.model || bot.name :
                fixed.state ? <span className={fixed.state === "running" ? "tl-running" : "tl-waiting"}>{statusLabel(fixed.state)}</span> :
                preview || t.feed_fixed}</span>
            </span>
          </button>
          {!manageOnly && <button className="tl-head-icon" title={newLabel} aria-label={newLabel} onClick={() => onTopic(bot)}><Icon name="plus" /></button>}
          <button className="tl-head-icon tl-feed-trigger" aria-label={t.more + " · " + name} title={t.more}
            aria-haspopup="menu" aria-expanded={popup?.topic.bot.name === bot.name && !popup.topic.row}
            onClick={e => showMenu(e, fixed)}><Icon name="dots-three" /></button>
        </div>
        {!manageOnly && show.map(row => renderTopic(row, true))}
        {!manageOnly && unfolded && !searching && !topics.length && !missing && cursor == null && <div className="tl-note">{t.empty}</div>}
        {!manageOnly && unfolded && (missing || show.length < topics.length || cursor != null) &&
          <button className="tl-link tl-feed-more" disabled={!!busy} onClick={() => {
            if (show.length >= topics.length) void load(bot, cursor ?? 0);
            setLimits(new Map(limits).set(bot.name, limit + LIST_PAGE));
          }}>{busy === bot.name ? t.searching : missing ? t.retry : t.loadMore}</button>}
      </div>
    );
  };

  const matches = byAgent.filter(group => group.matches || (!manageOnly && group.children.length));
  const ordered = recentTopics(byAgent.flatMap(g => [...(g.matches ? [g.fixed] : []), ...g.children]));
  const pins = ordered.filter(it => it.pinned && (recent || it.row));
  const section = (label: string, items: React.ReactNode[]) => items.length > 0 && <><div className="tl-group">{label}</div>{items}</>;
  return (
    <aside className="tl-list tl-feed">
      {popup && <RowMenu anchor={popup.anchor} agent={!popup.topic.row} pinned={popup.topic.pinned}
        unread={popup.topic.unread} id={topicTarget(popup.topic).id}
        canMove={!!popup.topic.row && popup.topic.bot.name === picked && !popup.topic.state && gateway.sessionAuthority}
        close={() => setPopup(null)} choose={action => void choose(popup.topic, action)} />}
      {moving && <FeedMove row={moving} close={() => setMoving(null)} refresh={list.refresh} />}
      {head}
      {!manageOnly && <div className="tl-feed-view">
        <div className="tl-segments">
          {[t.feed_agents, t.feed_recent].map((label, i) => <button key={label} aria-pressed={recent === !!i}
            className={recent === !!i ? "tl-segment-on" : ""} onClick={() => { setRecent(!!i); remember("recent", !!i); }}>{label}</button>)}
        </div>
        <button className="tl-head-icon" title={t.feed_history} aria-label={t.feed_history} onClick={() => onHistory(false)}><Icon name="folder" /></button>
        <button className="tl-head-icon tl-feed-trigger" title={t.newChat} aria-label={t.newChat} disabled={!connected} aria-expanded={menu === ":new"}
          onClick={() => setMenu(menu === ":new" ? null : ":new")}><Icon name="plus" /></button>
        {menu === ":new" && <div className="tl-menu" role="menu">
          {bots.map(bot => <button role="menuitem" key={bot.name} onClick={() => { setMenu(null); onTopic(bot); }}>{botName(bot)}</button>)}
          {onNewRoom && <button role="menuitem" onClick={() => { setMenu(null); onNewRoom(); }}>{t.newRoom}</button>}
          <button role="menuitem" onClick={() => { setMenu(null); onNew(); }}>{t.newBot}</button>
          <button role="menuitem" onClick={() => { setMenu(null); onHistory(true); }}>{t.newProject}</button>
        </div>}
      </div>}
      <div className="tl-search">
        <input className="tl-field" type="search" placeholder={manageOnly ? t.searchBots : t.search} aria-label={manageOnly ? t.searchBots : t.search}
          value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === "Escape" && setQuery("")} />
      </div>
      {!manageOnly && <div className="tl-chips tl-feed-filter">
        {([["", t.all], ["waiting", t.needsYou], ["running", t.running], ["unread", t.unread]] as const).map(([id, label]) =>
          <button key={id} className={filter === id ? "tl-chip-on" : ""} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </div>}
      <div className="tl-list-body">
        {!manageOnly && !words && !filter && shelf}
        {!manageOnly && words && <HistoryResults key={words + JSON.stringify(bots.map(bot => bot.name))}
          words={query.trim()} bots={bots} onOpen={onTopic} />}
        {notices.stale.length > 0 && <button className="tl-link tl-feed-more" onClick={notices.refresh}>{t.retry} · {notices.stale.join(", ")}</button>}
        {actionError && <div className="tl-note tl-error" onClick={() => setActionError(null)}>{actionError}</div>}
        {manageOnly ? <NewEntries><NewEntry label={t.newBot} onClick={onNew} /><NewEntry label={t.system} icon="gear-six" onClick={onSettings} /></NewEntries> :
          hint && !recent && <button className="tl-feed-hint" onClick={() => { setHint(false); remember("feedHintSeen", true); }}>{t.feed_hint}<Icon name="x" /></button>}
        {!roster.bots && !roster.error && <Skeleton />}
        {connected && roster.error && !roster.bots && <div className="tl-note tl-error">{roster.error}</div>}
        {manageOnly ? section(t.feed_manage, matches.map(renderAgent)) : <>
          {section(t.pinned, pins.map(row => renderTopic(row)))}
          {recent ? section(t.feed_recent, ordered.filter(row => !row.pinned).map(row => renderTopic(row))) :
            section(t.feed_agents, matches.map(renderAgent))}
          {!filter && rooms?.(words)}
          {recent && byAgent.filter(a => a.cursor != null && (!a.missing || notices.otherChats)).map(a =>
            <button className="tl-link tl-feed-more" key={a.bot.name} disabled={!!busy}
              onClick={() => load(a.bot, a.cursor ?? 0)}>{t.loadMore} · {a.fixed.name}</button>)}
        </>}
        {roster.bots && !(recent && !manageOnly ? ordered.length : matches.length) && <div className="tl-note">{searching ? t.noResults : t.empty}</div>}
      </div>
      <div className="tl-list-foot">{footer}</div>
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

function HistoryResults({ words, bots, onOpen }: { words: string; bots: Bot[]; onOpen: Props["onTopic"] }) {
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<{ bot: Bot; row: SessionRow }[]>();
  const [missed, setMissed] = useState<string[]>([]);
  useEffect(() => {
    if (!attempt) return;
    let live = true;
    const work = bots.values();
    const failed: string[] = [];
    const found = new Map<string, { bot: Bot; row: SessionRow }>();
    setResults(undefined);
    setMissed([]);
    async function worker() {
      for (const bot of work) {
        if (!live) return;
        try {
          const hits = await searchSessions(words, bot.name === pickedProfile() ? undefined : bot.name);
          for (const hit of hits) {
            const id = hit.session_id || hit.id;
            if (!id) continue;
            const key = draftKey(bot.name, id);
            if (!found.has(key)) found.set(key, { bot, row: {
              id, title: hit.title ?? null, preview: hit.snippet || hit.preview || "", source: hit.source || "",
              model: null, last_active: hit.last_active ?? null, started_at: hit.started_at ?? 0, message_count: 0, pinned: false,
            } });
          }
        } catch { failed.push(botName(bot)); }
      }
    }
    void Promise.all(Array.from({ length: 3 }, worker)).then(() => {
      if (live) {
        setResults([...found.values()].sort((a, b) => (b.row.last_active ?? 0) - (a.row.last_active ?? 0)));
        setMissed(failed);
      }
    });
    return () => { live = false; };
  }, [attempt, words]);
  return <>
    <button className="tl-link tl-feed-more" disabled={!bots.length || (!!attempt && !results)}
      onClick={() => setAttempt(a => a + 1)}>{attempt && !results ? t.loading : t.searchHistory}</button>
    {!!missed.length && <div role="alert" className="tl-note tl-error">{t.failed} · {missed.join(", ")}</div>}
    {results?.length === 0 && !missed.length && <div className="tl-note">{t.noResults}</div>}
    {results?.map(({ bot, row }) => <button key={draftKey(bot.name, row.id)} className="tl-row tl-topic" onClick={() => onOpen(bot, row)}>
      <span className="tl-bot-text"><span className="tl-row-title">{row.title || t.untitled}</span>
        <span className="tl-snippet">{botName(bot)} · {row.preview}</span></span>
    </button>)}
  </>;
}
