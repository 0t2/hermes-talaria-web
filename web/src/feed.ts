import type { Bot } from "./bots";
import type { SessionRow } from "./api";
import type { LiveState } from "./ChatList";
import { matchesWords, matchesFilter } from "./workspace";

export type FeedFilter = "" | "waiting" | "unread" | "running";
export interface Topic {
  bot: Bot;
  name: string;
  row?: SessionRow;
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

export function matchTopic(topic: Topic, filter: FeedFilter, query: string) {
  return (!filter || matchesFilter(filter, topic.state, true, topic.unread, false)) &&
    matchesWords(query, topic.bot.name, topic.name, topic.row?.title ?? "",
      topic.row?.preview ?? topic.bot.canonical_session?.preview ?? "", topic.bot.description ?? "");
}

export const topicTime = ({ bot, row }: Topic) =>
  row ? row.last_active ?? row.started_at : bot.canonical_session?.last_active ?? 0;

export function recentTopics(topics: Topic[]) {
  return topics.filter(item => item.row || item.bot.canonical_session)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || topicTime(b) - topicTime(a));
}

/** Keep the original profile when two bots have a session with the same id. */
export function topicTarget(topic: Topic) {
  const own = topic.bot.canonical_session;
  return { profile: topic.bot.name, id: topic.row?.id ?? own?.resolved_id ?? own?.id };
}
