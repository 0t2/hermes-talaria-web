// The notification panel's two lists, put in order: comparison only, no browser or network access
// (tested in test/). noticeFeed.ts gathers what goes in.
import { targetKey, type NoticeEntry, type NoticeKind, type NoticeWhere } from "./noticeLog";

/** Something that waits for the user now, as Hermes (or this browser's marks) says at this moment. */
export interface NoticeItem {
  kind: NoticeKind;
  credential?: boolean;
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
