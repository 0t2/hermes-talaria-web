// What the inbox counts and lists. "Unread" is read from Hermes each time:
// chats that wait for an answer (the picked bot's, and the other bots' where the gateway serves
// them too), unread scheduled reports of the picked bot and of every other bot
// shown, unread chats of the picked bot and of the others, and group chats that moved since they
// were last looked at (Hermes keeps no unread mark for those, so this browser does: seenMarks.ts;
// the same goes for a bot's own chat when its list of chats does not hold it).
// "Recent" is this browser's log of what happened while the tab was open (noticeLog.ts).
// Android: ui/notifications/.
import { withCredential } from "./noticeList";
import { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { failedReply } from "./transcript";
import { t } from "./strings";
import { loadMessages, listSessionPages, sidebarChats, updateSession, type SessionRow } from "./api";
import { botName, type Bot, type Roster } from "./bots";
import { liveStateOf, type ChatListState } from "./ChatList";
import { readActiveList, RUNNING_STATUSES, type ActiveSession } from "./activeList";
import { RpcError } from "./gateway";
import type { RoomsState } from "./groups";
import { INBOX_MAX, listInbox, markInbox, type InboxPage } from "./inbox";
import { inboxNews, type NewsState } from "./inboxNews";
import { inboxUnread, refreshInbox, useInbox } from "./inboxWatch";
import { newKeys, orderUnread, recentOf, unreadChats, type NoticeItem } from "./noticeList";
import { onNotices, readNotices, recordNotice, targetKey, type NoticeEntry } from "./noticeLog";
import { watchPageRefresh } from "./pageRefresh";
import { botKey, markSeen, onMarks, readMarks, roomKey, unseen, writeMarks } from "./seenMarks";
import { selectedProfile } from "./sdk";
import { gateway } from "./useChat";

/** Each bot's inbox is one call, and its chats another: as many bots as the Android app's background check reads. */
const BOTS_MAX = 12;
const OTHERS_PAGE = 50;
/** `cron.changed` comes in bursts; the picked bot's inbox is read first (inboxWatch.ts). */
const SETTLE_MS = 2_500;

/** The name the picked bot goes by where one is needed: Hermes calls the one it runs as `default`. */
export const pickedProfile = () => selectedProfile() ?? "default";

// Keep only current owners. A partial refresh must not erase other agents' unread rows.
function merged<T>(asked: string[], fresh: Map<string, T>, previous: Map<string, T> | null) {
  const next = new Map(fresh);
  for (const name of asked) if (!next.has(name) && previous?.has(name)) next.set(name, previous.get(name)!);
  return next;
}

export interface Notices {
  reportPages: Map<string, InboxPage>;
  reportErrors: string[];
  countedReports: number;
  refreshReports: () => Promise<void>;
  stale: string[];
  otherChats: Map<string, SessionRow[]> | null;
  otherActive: Map<string, ActiveSession[]>;
  totals: Map<string, number>;
  unread: NoticeItem[];
  recent: NoticeEntry[];
  tabUnread: number;
  /** What the inbox counts, including reports beyond the ones listed. */
  total: number;
  /** Whether "mark as read" means anything for `item`: not for something that waits for an answer. */
  canMark: (item: NoticeItem) => boolean;
  markRead: (item: NoticeItem) => Promise<void>;
  profiles: string[];
  collect: (owner: string, reportsOnly: boolean) => Promise<NoticeItem[]>;
  markAll: (items: NoticeItem[]) => Promise<NoticeItem[]>;
  removeChat: (profile: string, id: string) => void;
  /** Reads again what is not pushed: the bots and the other bots' inboxes. */
  refresh: () => void;
}

interface Input {
  inboxLimit: number;
  credential?: Parameters<typeof withCredential>[1];
  list: ChatListState;
  roster: Roster;
  rooms: RoomsState;
  /** What is on screen now, and so not news: a chat, a bot's own chat, a group chat. */
  openChat: string | null;
  openBot: string | null;
  /** The chat on screen when it lives in another bot's profile: its own chat (`openBot` then names the bot) or any other chat of its. */
  runningOther: string | null;
  openOther: string | null;
  otherProfile?: string | null;
  openRoom: string | null;
  pageVisible: boolean;
}

const firstLine = (text: string | null | undefined) => text?.split("\n").find((line) => line.trim())?.trim().slice(0, 160) || undefined;

export function useNotices({ inboxLimit, credential, list, roster, rooms, openChat, openBot, openOther, runningOther, otherProfile, openRoom, pageVisible }: Input): Notices {
  const picked = pickedProfile();
  const inbox = useInbox();
  const [reportErrors, setReportErrors] = useState<string[]>([]);
  const [others, setOthers] = useState<Map<string, InboxPage>>(new Map());
  // The other bots' chats, as far as they were read; null before the first read.
  const [sidebar, setSidebar] = useState<SessionRow[] | null>(null);
  const [otherChats, setOtherChats] = useState<Map<string, SessionRow[]> | null>(null);
  // The other bots' live chats where the agent waits for the user. Taken as the gateway lists
  // them: a chat in its first turn is not yet among the bot's chats.
  const [totals, setTotals] = useState(new Map<string, number>());
  const [polled, setOtherActive] = useState<Map<string, ActiveSession[]>>(new Map());
  const otherActive = useMemo(() => {
    if (!otherProfile || !runningOther) return polled;
    const sessions = polled.get(otherProfile) ?? [];
    if (sessions.some(s => s.session_key === runningOther && s.status !== "idle")) return polled;
    return new Map(polled).set(otherProfile, [...sessions, { session_key: runningOther, status: "working" }]);
  }, [polled, otherProfile, runningOther]);
  const [log, setLog] = useState<NoticeEntry[]>(readNotices);
  const [marks, setMarks] = useState(readMarks);
  useEffect(() => onNotices(setLog), []);
  useEffect(() => onMarks(() => setMarks(readMarks())), []);

  // ---- Other bots' inboxes ---------------------------------------------------------------------
  const otherBots = useMemo(
    () => (roster.bots ?? []).filter((bot) => bot.name !== picked).slice(0, BOTS_MAX),
    [roster.bots, picked],
  );
  const otherNames = otherBots.map((bot) => bot.name).join("\n");
  const names = useRef<string[]>([]);
  names.current = otherNames ? otherNames.split("\n") : [];
  const news = useRef(new Map<string, NewsState>());
  const sidebarRead = useRef(0);
  const reading = useRef(false);
  const again = useRef(false);
  // No inbox on this server (a Hermes before it): asked once.
  const noInbox = useRef(false);

  const [stale, setStale] = useState<string[]>([]);
  // Reading the full inbox must not expand the background chat poll to every bot.
  const reportNames = inboxLimit ? (roster.bots ?? []).filter(b => b.name !== picked).map(b => b.name).join("\n") : otherNames;
  const needInbox = useRef(false);
  const reports = useRef({ reportNames, inboxLimit });
  reports.current = { reportNames, inboxLimit };
  const readOthers = useCallback(async (withInbox = true) => {
    needInbox.current ||= withInbox;
    if (reading.current) {
      again.current = true;
      return;
    }
    reading.current = true;
    try {
      do {
        again.current = false;
        if (document.hidden) return;
        const asked = names.current;
        const includeInbox = needInbox.current;
        needInbox.current = false;
        const missed = new Set<string>();
        const chats = new Map<string, SessionRow[]>();
        const sizes = new Map<string, number>();
        const waiting = new Map<string, ActiveSession[]>();
        // Do not delay inbox updates on the sidebar. Late responses cannot undo a newer read.
        const request = ++sidebarRead.current;
        void sidebarChats().then((rows) => {
          if (request === sidebarRead.current) setSidebar(rows);
        }).catch(() => { /* Keep the last complete read, or use the loaded lists. */ });
        const readAgent = async (name: string) => {
            try {
              const page = await listSessionPages({ kind: "own" }, 1, name);
              chats.set(name, list.reads.apply(name, page.sessions));
              sizes.set(name, page.total);
            } catch {
              missed.add(name);
              return;
            }
            if (document.hidden) return;
            try {
              const reply = await gateway.call("session.active_list", { profile: name }, 15_000);
              const live = ((reply?.sessions ?? []) as ActiveSession[]).filter((s) => !!s?.session_key);
              waiting.set(name, live);
            } catch {
              // A gateway that does not serve this bot (`profile_mismatch`): its chats go by their unread flag.
            }
        };
        const work = asked.values();
        await Promise.all(Array.from({ length: Math.min(3, asked.length) }, async () => {
          for (const name of work) await readAgent(name);
        }));
        if (request !== sidebarRead.current) {
          again.current = true;
          needInbox.current ||= includeInbox;
          continue;
        }
        setOtherChats(prev => merged(asked, chats, prev));
        setTotals(prev => merged(asked, sizes, prev));
        setOtherActive(prev => merged(asked, waiting, prev));
        setStale([...missed]);
        if (!includeInbox || noInbox.current) continue;
        const next = new Map<string, InboxPage>();
        const failed: string[] = [];
        const { reportNames, inboxLimit } = reports.current;
        const owners = reportNames ? reportNames.split("\n") : [];
        for (const name of owners) {
          if (document.hidden) return;
          try {
            const page = await listInbox(inboxLimit || OTHERS_PAGE, name);
            next.set(name, page);
            const { state, fresh } = inboxNews(news.current.get(name) ?? null, name, page.items);
            news.current.set(name, state);
            for (const item of fresh) recordNotice({ kind: "report", where: "report", title: item.title, profile: name, id: item.sessionId });
          } catch (e) {
            if (e instanceof RpcError && e.code === -32601) {
              noInbox.current = true;
              break;
            }
            missed.add(name);
            failed.push(name);
          }
        }
        setReportErrors(failed);
        if (!noInbox.current) setOthers(prev => merged(owners, next, prev));
        setStale([...missed]);
      } while (again.current);
    } finally {
      reading.current = false;
    }
  }, []);

  // Other profiles may not send a final sessions.changed event.
  useEffect(() => {
    if (!pageVisible || ![...polled.values()].some(rows => rows.some(s =>
      s.status === "waiting" || s.status === "approval" || RUNNING_STATUSES.has(s.status ?? "")))) return;
    const timer = window.setTimeout(() => void readOthers(false), 6000);
    return () => window.clearTimeout(timer);
  }, [pageVisible, polled, readOthers]);

  // Nothing tells of another bot's chat moving: read when the bots change and when the page is looked at again.
  useEffect(() => {
    let reports = true;
    const other = watchPageRefresh(() => {
      void readOthers(reports);
      reports = false;
    }, { afterHiddenMs: 0 });
    other.now();
    const includeReports = () => { reports = true; };
    document.addEventListener("visibilitychange", includeReports, true);
    window.addEventListener("pagehide", includeReports);
    const off = gateway.onEvent((event) => {
      if (event.type !== "cron.changed" && event.type !== "sessions.changed") return;
      reports ||= event.type === "cron.changed";
      other.after(SETTLE_MS);
    });
    const offState = gateway.onState((state, reconnected) => {
      if (state === "open" && reconnected) {
        includeReports();
        other.now();
      }
    });
    return () => {
      off();
      offState();
      document.removeEventListener("visibilitychange", includeReports, true);
      window.removeEventListener("pagehide", includeReports);
      other.stop();
    };
  }, [otherNames, readOthers, reportNames, inboxLimit]);

  // ---- Bots' own chats and group chats: this browser's marks ------------------------------------
  const botSight = useMemo(
    () =>
      roster.bots
        ? roster.bots
            .filter((bot) => typeof bot.canonical_session?.last_active === "number")
            .map((bot) => ({ key: botKey(bot.name), mark: bot.canonical_session!.last_active as number }))
        : null,
    [roster.bots],
  );
  const roomSight = useMemo(
    () => (rooms.rooms ? rooms.rooms.map((room) => ({ key: roomKey(room.room_id, room.authority_epoch), mark: room.latest_seq ?? 0 })) : null),
    [rooms.rooms],
  );
  const botNews = useMemo(() => (botSight ? unseen(marks, "bot:", botSight) : null), [marks, botSight]);
  const roomNews = useMemo(() => (roomSight ? unseen(marks, "room:", roomSight) : null), [marks, roomSight]);
  // First sights and chats that are gone, written after the render that found them.
  useEffect(() => {
    if (botNews?.changed) writeMarks(botNews.next);
    else if (roomNews?.changed) writeMarks(roomNews.next);
  }, [botNews, roomNews]);

  // What is on screen is seen as far as it goes.
  const openBotAt = openBot ? roster.bots?.find((bot) => bot.name === openBot)?.canonical_session?.last_active : null;
  useEffect(() => {
    if (openBot && pageVisible && typeof openBotAt === "number") markSeen(botKey(openBot), openBotAt);
  }, [openBot, openBotAt, pageVisible]);
  const openRoomRow = openRoom ? rooms.rooms?.find((room) => room.room_id === openRoom) : undefined;
  const openRoomKey = openRoomRow ? roomKey(openRoomRow.room_id, openRoomRow.authority_epoch) : null;
  const openRoomAt = openRoomRow?.latest_seq ?? 0;
  useEffect(() => {
    if (openRoomKey && pageVisible) markSeen(openRoomKey, openRoomAt);
  }, [openRoomKey, openRoomAt, pageVisible]);

  // ---- The unread list ---------------------------------------------------------------------------
  // The chats list (not archived, not other apps'); another view keeps the last one read.
  const ownRows = useRef<SessionRow[] | null>(null);
  if (list.view.kind === "own" && list.rows) ownRows.current = list.rows;
  const rows = ownRows.current;

  const tabUnread = useMemo(() => unreadChats({
    sidebar, picked, current: list.view.kind === "platforms" ? [...(rows ?? []), ...(list.rows ?? [])] : rows ?? [],
    others: otherChats, live: list.live, otherActive,
    open: { profile: otherProfile ?? picked, id: openOther ?? openChat },
  }), [sidebar, picked, list.view.kind, rows, list.rows, otherChats, list.live, otherActive, otherProfile, openOther, openChat]);

  const { unread: serverUnread, sources } = useMemo(() => {
    const canonical = roster.bots?.find(bot => bot.name === picked)?.canonical_session;
    const asks: NoticeItem[] = [];
    const replies: NoticeItem[] = [];
    for (const row of rows ?? []) {
      const title = row.title || row.preview || "";
      const state = liveStateOf(list.live, row);
      if (state === "running" || row.archived) continue;
      if (canonical && (row.id === canonical.id || row.id === canonical.resolved_id) &&
          (roster.approvals.has(picked) || (!state && roster.running.has(picked)))) continue;
      if (state === "waiting" || state === "approval") asks.push({ kind: "ask", where: "chat", title, at: row.last_active, profile: picked, id: row.id });
      else if (row.unread && row.id !== openChat) replies.push({ kind: "reply", where: "chat", title, detail: row.title ? firstLine(row.preview) : undefined, at: row.last_active, profile: picked, id: row.id });
    }
    const byName = new Map<string, Bot>((roster.bots ?? []).map((bot) => [bot.name, bot]));
    const botItem = (kind: "ask" | "reply", bot: Bot): NoticeItem => ({
      kind,
      where: "bot",
      title: botName(bot),
      detail: kind === "reply" ? firstLine(bot.canonical_session?.preview) : undefined,
      at: bot.canonical_session?.last_active,
      profile: bot.name,
      id: bot.name,
    });
    const botAsks: NoticeItem[] = [];
    for (const name of roster.approvals) {
      const bot = byName.get(name);
      if (bot) botAsks.push(botItem("ask", bot));
    }
    const botReplies: NoticeItem[] = [];
    const otherReplies: NoticeItem[] = [];
    const otherAsks: NoticeItem[] = [];
    // The bots whose own chat Hermes marks: its mark counts, not this browser's.
    const marked = new Set<string>();
    for (const [name, chats] of otherChats ?? []) {
      const bot = byName.get(name);
      if (!bot || name === picked) continue;
      const own = bot.canonical_session;
      const asking = new Set<string>();
      const running = new Set<string>();
      for (const live of otherActive.get(name) ?? []) {
        const id = live.session_key!;
        if (RUNNING_STATUSES.has(live.status ?? "")) running.add(id);
        if (live.status !== "waiting" && live.status !== "approval") continue;
        asking.add(id);
        if (own && (id === own.id || id === own.resolved_id)) {
          if (!roster.approvals.has(name)) botAsks.push(botItem("ask", bot));
        } else {
          const row = chats.find((chat) => chat.id === id);
          otherAsks.push({ kind: "ask", where: "chat", title: row?.title || live.title || row?.preview || "", detail: botName(bot), at: live.last_active, profile: name, id });
        }
      }
      for (const row of chats) {
        const isOwn = !!own && (row.id === own.id || row.id === own.resolved_id);
        if (isOwn) marked.add(name);
        if (row.archived || !row.unread || asking.has(row.id) || running.has(row.id) ||
            row._lineage_ids?.some(id => asking.has(id) || running.has(id))) continue;
        if (isOwn) {
          if (name !== openBot && !roster.running.has(name) && !roster.approvals.has(name)) botReplies.push(botItem("reply", bot));
        } else if (name !== otherProfile || row.id !== openOther) {
          otherReplies.push({
            kind: "reply",
            where: "chat",
            title: row.title || row.preview || "",
            detail: [botName(bot), row.title ? firstLine(row.preview) : undefined].filter(Boolean).join(" · "),
            at: row.last_active,
            profile: name,
            id: row.id,
          });
        }
      }
    }
    for (const key of botNews?.fresh ?? []) {
      const bot = byName.get(key.slice("bot:".length));
      if (!bot || bot.name === openBot || marked.has(bot.name)) continue;
      const own = bot.canonical_session;
      if (own && (bot.name === picked
        ? rows?.some(r => r.id === own.id || r.id === own.resolved_id) || list.live.has(own.resolved_id ?? own.id)
        : otherActive.get(bot.name)?.some(s => (s.session_key === own.id || s.session_key === own.resolved_id) &&
          (s.status === "waiting" || s.status === "approval" || RUNNING_STATUSES.has(s.status ?? ""))))) continue;
      // A reply still being written is not one to read yet, and a chat that asks is listed as that.
      if (!roster.running.has(bot.name) && !roster.approvals.has(bot.name)) botReplies.push(botItem("reply", bot));
    }
    const reports: NoticeItem[] = [];
    const addReports = (profile: string, page: InboxPage | null | undefined) => {
      for (const item of page?.items ?? []) {
        if (!item.unread || item.running === true) continue;
        const preview = firstLine(item.preview);
        reports.push({
          kind: "report",
          where: "report",
          title: item.title,
          detail: preview,
          at: item.deliveredAt,
          profile,
          id: item.sessionId,
        });
      }
    };
    addReports(picked, inbox.page);
    for (const [name, page] of others) if (byName.has(name) && name !== picked) addReports(name, page);
    const moved: NoticeItem[] = [];
    for (const key of roomNews?.fresh ?? []) {
      const room = rooms.rooms?.find((r) => roomKey(r.room_id, r.authority_epoch) === key);
      if (room && room.room_id !== openRoom) moved.push({ kind: "room", where: "room", title: room.name, at: room.updated_at, profile: "", id: room.room_id });
    }
    return {
      unread: orderUnread([...asks, ...otherAsks, ...botAsks, ...reports, ...replies, ...otherReplies, ...botReplies, ...moved]),
      // What each source holds now, for telling what is new in it. Null: not read yet.
      sources: {
        chats: rows ? [...asks, ...replies] : null,
        bots: roster.bots ? [...botAsks, ...botReplies] : null,
        others: otherChats ? [...otherAsks, ...otherReplies] : null,
        rooms: rooms.rooms ? moved : null,
      },
    };
  }, [rows, list.live, roster.bots, roster.approvals, roster.running, botNews, roomNews, rooms.rooms, inbox.page, others, otherChats, otherActive, openChat, openBot, openOther, otherProfile, openRoom, picked]);

  // What turns up in a source after its first read happened while the tab was open: noted in the
  // log. (Reports are noted where their inbox is read; the open chat notes its own.)
  // The session list has no failure flag. Inspect only the last message of new
  // replies, never the entire backlog or intermediate tool results.
  const [failures, setFailures] = useState(new Set<string>());
  const revision = (item: NoticeItem) => JSON.stringify([targetKey(item), item.at]);
  const known = useRef<Record<string, Set<string> | null>>({ chats: null, bots: null, others: null, rooms: null });
  useEffect(() => {
    for (const [source, items] of Object.entries(sources)) {
      if (!items) continue;
      const keys = items.map((item) => `${item.kind}:${targetKey(item)}`);
      for (const key of newKeys(known.current[source], keys)) {
        const item = items[keys.indexOf(key)];
        // A chat without a name is listed by its first words: those are not kept.
        const named = item.profile === picked ? rows : otherChats?.get(item.profile);
        // A live chat of another bot carries a title only once Hermes named it.
        const liveTitle = item.profile === picked ? undefined : otherActive.get(item.profile)?.find((live) => live.session_key === item.id)?.title;
        const title = item.where === "chat" ? named?.find((row) => row.id === item.id)?.title ?? liveTitle ?? "" : item.title;
        if (item.kind === "reply") {
          const id = item.where === "chat" ? item.id : roster.bots?.find(b => b.name === item.profile)?.canonical_session?.id;
          if (id) void loadMessages(id, 0, undefined, item.profile, 1).then(({ messages }) => {
            if (failedReply(messages.at(-1))) setFailures(prev => new Set([...prev].slice(-99)).add(revision(item)));
          }).catch(() => { /* Optional label. Keep the unread reply. */ });
        }
        recordNotice({ kind: item.kind, where: item.where, title, profile: item.profile, id: item.id });
      }
      known.current[source] = new Set(keys);
    }
  }, [sources, rows, otherChats, otherActive, picked]);

  // Reports beyond the ones an inbox page listed are counted, not shown.
  const unread = useMemo(() => withCredential(serverUnread.map(item =>
    item.kind === "reply" && failures.has(revision(item)) ? { ...item, failed: true, detail: t.agent_failed } : item
  ), credential), [serverUnread, credential, failures]);
  const listedReports = unread.filter((item) => item.kind === "report").length;
  let countedReports = inboxUnread(inbox.page);
  for (const [name, page] of others) if (name !== picked && roster.bots?.some((bot) => bot.name === name)) countedReports += inboxUnread(page);
  const total = unread.filter(item => item.kind !== "room").length + Math.max(0, countedReports - listedReports);

  const canMark = (item: NoticeItem) => item.kind !== "ask";
  // The clicked row may come from a later page or a history search.
  const readChat = async (name: string, id: string) => {
    const at = Date.now() / 1000;
    if (name === picked) await list.markRead(id);
    else await updateSession(id, { unread: false }, name);
    const read = (name === picked ? rows : otherChats?.get(name))?.find(r => r.id === id);
    if (read?.unread) list.reads.remember(name, read);
    sidebarRead.current++;
    const mark = (row: SessionRow) => row.id === id && (row.last_active ?? 0) <= at
      ? { ...row, unread: false, last_read_at: at } : row;
    setSidebar(now => now?.map(row => (row.profile || "default") === name ? mark(row) : row) ?? null);
    setOtherChats(now => now?.has(name) ? new Map(now).set(name, now.get(name)!.map(mark)) : now);
  };
  const markOne = async (item: NoticeItem) => {
    if (item.where === "report") await markInbox({ sessionId: item.id }, true, item.profile === picked ? undefined : item.profile);
    else if (item.where === "chat") {
      await readChat(item.profile, item.id);
    } else if (item.where === "bot") {
      const own = roster.bots?.find((bot) => bot.name === item.id)?.canonical_session;
      if (own) {
        const row = otherChats?.get(item.id)?.find(r => r.id === own.id || r.id === own.resolved_id);
        await readChat(item.id, row?.id ?? own.resolved_id ?? own.id);
        if (typeof own.last_active === "number") markSeen(botKey(item.id), own.last_active);
      }
    } else {
      const room = rooms.rooms?.find((r) => r.room_id === item.id);
      if (room) markSeen(roomKey(room.room_id, room.authority_epoch), room.latest_seq ?? 0);
    }
  };
  const afterReports = (items: NoticeItem[]) => {
    if (items.some((item) => item.where === "report" && item.profile === picked)) void refreshInbox();
    if (items.some((item) => item.where === "report" && item.profile !== picked)) void readOthers();
  };
  const markRead = async (item: NoticeItem) => {
    if (!canMark(item)) return;
    try {
      await markOne(item);
    } finally {
      afterReports([item]);
    }
  };
  // The badge counts reports beyond the visible page. Hermes counts exactly the
  // newest INBOX_MAX per profile. Chats have independent, offset-based pages.
  const profiles = [...new Set([picked, ...(roster.bots ?? []).map(b => b.name)])];
  const collect = async (owner: string, reportsOnly: boolean) => {
    const batch: NoticeItem[] = [];
    if (!owner && !roster.bots) throw Error();
    for (const profile of owner ? [owner] : profiles) {
      const of = profile === picked ? undefined : profile;
      if (picked !== pickedProfile()) throw Error();
      try {
        const page = await listInbox(INBOX_MAX, of);
        for (const item of page.items) if (item.unread && !item.running)
          batch.push({ kind: "report", where: "report", title: item.title, id: item.sessionId, profile });
      } catch (e) {
        if (reportsOnly || !(e instanceof RpcError && e.code === -32601)) throw e;
      }
      if (reportsOnly) continue;
      const { sessions } = await listSessionPages({ kind: "own" }, "all", of);
      const blocked = new Set(unread.filter(i => i.kind === "ask" && i.profile === profile).map(i => i.id));
      if (credential?.profile === profile) blocked.add(credential.id);
      if (otherProfile === profile && runningOther) blocked.add(runningOther);
      if (profile === picked) for (const id of list.live.keys()) blocked.add(id);
      try {
        for (const live of await readActiveList(gateway, { profile: of ?? selectedProfile(), fresh: true }))
          if (live.session_key && (live.status === "waiting" || live.status === "approval" || RUNNING_STATUSES.has(live.status ?? "")))
            blocked.add(live.session_key);
      } catch (e) {
        // An older gateway may not serve another profile's live sessions.
        if (!(e instanceof RpcError && (e.code === -32601 || JSON.stringify(e.data ?? e.message).includes("profile_mismatch")))) throw e;
      }
      const own = roster.bots?.find(b => b.name === profile)?.canonical_session;
      const isOwn = (row: SessionRow) => row.id === own?.id || row.id === own?.resolved_id;
      if (own && (blocked.has(own.id) || blocked.has(own.resolved_id ?? "") || roster.approvals.has(profile) || roster.running.has(profile))) {
        blocked.add(own.id);
        if (own.resolved_id) blocked.add(own.resolved_id);
      }
      for (const row of sessions) {
        if (!row.unread || row.archived || blocked.has(row.id) || row._lineage_ids?.some(id => blocked.has(id))) continue;
        if (own && isOwn(row) && profile !== picked)
          batch.push({ kind: "reply", where: "bot", title: "", profile, id: profile });
        else batch.push({ kind: "reply", where: "chat", title: row.title || "", profile, id: row.id });
      }
      // A bot's own chat can be absent from the session list.
      const bot = unread.find(i => i.profile === profile && i.kind === "reply" && i.where === "bot");
      if (bot && own && !blocked.has(own.id) && !sessions.some(isOwn)) batch.push(bot);
    }
    return orderUnread(batch);
  };
  const markAll = async (items: NoticeItem[]) => {
    const failed: NoticeItem[] = [];
    for (const item of items) {
      if (!canMark(item) || item.kind === "room") continue;
      try { if (picked !== pickedProfile()) throw Error(); await markOne(item); } catch { failed.push(item); }
    }
    afterReports(items);
    return failed;
  };
  const removeChat = (profile: string, id: string) => {
    sidebarRead.current++;
    list.reads.forget(profile, id);
    setSidebar(now => now?.filter(row => (row.profile || "default") !== profile || row.id !== id) ?? null);
    setOtherChats(now => now?.has(profile)
      ? new Map(now).set(profile, now.get(profile)!.filter(row => row.id !== id)) : now);
  };
  const refresh = () => {
    roster.refresh();
    rooms.refresh();
    void refreshInbox();
    void readOthers();
  };

  return { profiles, collect, reportPages: others, reportErrors, countedReports, refreshReports: readOthers, stale, tabUnread, otherChats, otherActive, totals, unread, recent: useMemo(() => recentOf(log, unread), [log, unread]), total, canMark, markRead, markAll, removeChat, refresh };
}
