import type { Bot } from "./bots";
import type { SessionRow } from "./api";
import type { LiveState } from "./ChatList";
import { matchesWords, matchesFilter } from "./workspace";

export type FeedFilter = "" | "waiting" | "unread" | "running";
export interface Topic {
  bot: Bot;
  name: string;
  row?: SessionRow;
  project?: string;
  state?: LiveState;
  unread: boolean;
  pinned: boolean;
}

// A canonical chat may have been compacted. Resolve it through the agent, never by a stale id.
export function sideChats(bot: Bot, rows: SessionRow[]) {
  const own = bot.canonical_session;
  const seen = new Set<string>();
  return rows.filter(row => !row.archived && row.title !== "Bot Chat" && row.id !== own?.id &&
    row.id !== own?.resolved_id && !seen.has(row.id) && seen.add(row.id))
    .sort((a, b) => (b.last_active ?? b.started_at) - (a.last_active ?? a.started_at));
}

// sideChats has already sorted all visible topics, including pins, newest first.
export function agentActivityTime(bot: Bot, side: SessionRow[]) {
  const fixed = bot.canonical_session;
  const at = (fixed?.live_message_count ?? fixed?.message_count) === 0 ? 0 : fixed?.last_active ?? fixed?.started_at ?? 0;
  return Math.max(at, side[0]?.last_active ?? side[0]?.started_at ?? 0);
}

export function matchTopic(topic: Topic, filter: FeedFilter, query: string) {
  return (!filter || matchesFilter(filter, topic.state, true, topic.unread, false)) &&
    matchesWords(query, topic.bot.name, topic.name, topic.row?.title ?? "",
      topic.row?.preview ?? topic.bot.canonical_session?.preview ?? "", topic.bot.description ?? "");
}

export const topicTime = ({ bot, row }: Topic) =>
  row ? row.last_active ?? row.started_at : bot.canonical_session?.last_active ?? 0;

// A reply also changes the order of pins in the API response. Break ties with
// stable identifiers, including when an older roster has no creation time.
type Pin = { id: string; started_at?: number | null };
const byId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const pinOrder = (a: Pin, b: Pin) =>
  (b.started_at ?? 0) - (a.started_at ?? 0) || byId(a.id, b.id);

export function recentTopics(topics: Topic[]) {
  return topics.filter(item => item.row || item.bot.canonical_session)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (!a.pinned) return topicTime(b) - topicTime(a);
      return pinOrder(a.row ?? a.bot.canonical_session!, b.row ?? b.bot.canonical_session!) ||
        byId(a.bot.name, b.bot.name);
    });
}

/** Keep the original profile when two bots have a session with the same id. */
export function topicTarget(topic: Topic) {
  const own = topic.bot.canonical_session;
  return { profile: topic.bot.name, id: topic.row?.id ?? own?.resolved_id ?? own?.id };
}

/** Appended pins can make a page longer than the requested window.
 * Prefer a small overlap to skipping a conversation at the boundary. */
export function nextTopicOffset(rows: SessionRow[], size: number) {
  return Math.max(1, Math.floor(rows.filter(row => !row.pinned).length / size)) * size;
}

/** The caller supplies sorted, unpinned topics with live and selected rows already marked. */
export function hiddenReplies(entries: Topic[], shown: number) {
  return entries.slice(shown).filter(row => row.unread).length;
}

export const TOPIC_WINDOW_SECONDS = 3600;

/** Unpinned topics in newest-first order. Never fill a short active list with older rows. */
export function topicPreviewSize(rows: Topic[], now: number) {
  const cutoff = now - TOPIC_WINDOW_SECONDS;
  const firstOlder = rows.findIndex(row => topicTime(row) < cutoff);
  if (firstOlder < 0) return rows.length;
  return firstOlder || Math.min(3, rows.length);
}
