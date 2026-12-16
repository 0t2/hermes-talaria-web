// The notification panel's two lists, put in order: comparison only, no browser or network access
// (tested in test/). noticeFeed.ts gathers what goes in.
import { targetKey, type NoticeEntry, type NoticeKind, type NoticeWhere } from "./noticeLog";
import { RUNNING_STATUSES, type ActiveSession } from "./activeList";
import type { SessionRow } from "./api";

type TabRow = Pick<SessionRow, "id" | "source" | "profile" | "archived" | "unread" | "_lineage_ids" | "last_active" | "last_read_at">;

/** Count unread conversations, independently of the bell's reports, requests and room marks.
 * The sidebar supplies membership. Local reads can be newer than the cached sidebar. */
export function unreadChats({ sidebar, picked, current, others, live, otherActive, open }: {
  sidebar: TabRow[] | null;
  picked: string;
  current: TabRow[];
  others: Map<string, TabRow[]> | null;
  live: ReadonlyMap<string, string>;
  otherActive: Map<string, ActiveSession[]>;
  open: { profile: string; id: string | null };
}) {
  const key = (profile: string, id: string) => JSON.stringify([profile, id]);
  const local = new Map<string, TabRow>();
  for (const row of current) local.set(key(picked, row.id), { ...row, profile: picked });
  for (const [profile, rows] of others ?? []) {
    for (const row of rows) local.set(key(profile, row.id), { ...row, profile });
  }
  const busy = new Set<string>();
  for (const id of live.keys()) busy.add(key(picked, id));
  for (const [profile, sessions] of otherActive) {
    for (const { session_key, status } of sessions) {
      if (session_key && (status === "waiting" || status === "approval" || RUNNING_STATUSES.has(status ?? ""))) busy.add(key(profile, session_key));
    }
  }
  if (open.id) busy.add(key(open.profile, open.id));
  const unread = new Set<string>();
  for (const row of sidebar ?? local.values()) {
    const profile = row.profile || "default";
    const id = key(profile, row.id);
    const latest = local.get(id);
    const state = latest && (latest.last_active ?? 0) >= (row.last_active ?? 0) &&
      (latest.last_read_at ?? 0) >= (row.last_read_at ?? 0) ? latest : row;
    if (!state.unread || state.archived || row.archived || ["cron", "kanban", "oneshot", "tool", "acp", "subagent"].includes(row.source)) continue;
    if (!busy.has(id) && !row._lineage_ids?.some((alias) => busy.has(key(profile, alias)))) unread.add(id);
  }
  return unread.size;
}

/** The tab count and gateway activity are independent. Never put a message preview in the title. */
export function browserTitle({ caption, profile, unread, needsInput, working }: {
  caption?: string | null;
  profile?: string | null;
  unread: number;
  needsInput: boolean;
  working: boolean;
}): string {
  const title = caption?.replace(/\s+/g, " ").trim();
  const owner = title && profile && profile !== "default" ? ` — ${profile}` : "";
  const status = needsInput ? "⚠" : working ? "●" : "";
  return [unread > 0 ? `(${unread})` : "", status, title ? `${title}${owner} · Talaria` : "Talaria"].filter(Boolean).join(" ");
}

/** Something that waits for the user now, as Hermes (or this browser's marks) says at this moment. */
export interface NoticeItem {
  kind: NoticeKind;
  credential?: boolean;
  failed?: boolean;
  where: NoticeWhere;
  title: string;
  /** A line of what it says. Shown, never stored. */
  detail?: string;
  /** When it happened, in seconds; unknown for some. */
  at?: number | null;
  /** The bot it belongs to; empty for a group chat. */
  profile: string;
  id: string;
}

/** What waits for an answer comes first, then all unread items newest first. */
export function withCredential(items: NoticeItem[], target?: { profile: string; id: string; bot: string | null }) {
  if (!target) return items;
  const { profile, id, bot } = target;
  const request: NoticeItem = { kind: "ask", credential: true, where: bot ? "bot" : "chat", title: profile, profile, id: bot || id };
  return [request, ...items.filter(row => row.profile !== profile ||
    !(row.where === "chat" && row.id === id || row.where === "bot" && row.id === bot))];
}

const RANK: Record<NoticeKind, number> = { ask: 0, report: 1, reply: 1, room: 1 };

/** The unread list in the order shown: by urgency and time; one row per kind and target. */
export function orderUnread(items: readonly NoticeItem[]): NoticeItem[] {
  const seen = new Set<string>();
  return items
    .filter((item) => {
      const key = `${item.kind}:${targetKey(item)}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.kind] - RANK[b.item.kind] || (b.item.at ?? 0) - (a.item.at ?? 0) || a.index - b.index)
    .map(({ item }) => item);
}

/** The log without what the unread list already shows: what is left has been dealt with. */
export function recentOf(log: readonly NoticeEntry[], unread: readonly NoticeItem[]): NoticeEntry[] {
  const waiting = new Set(unread.map(targetKey));
  return log.filter((entry) => !waiting.has(targetKey(entry)));
}

/** Keys that were not in `before`. A null `before` is the first look at a source: nothing in it is news. */
export function newKeys(before: ReadonlySet<string> | null, now: readonly string[]): string[] {
  return before ? now.filter((key) => !before.has(key)) : [];
}
