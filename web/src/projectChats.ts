// A project's whole list of chats, once "Show all" has read it. What was read is a moment's copy:
// the chats list and the tree keep moving under it.
import type { SessionRow } from "./api";

export const chatTime = (row: SessionRow) => row.last_active ?? row.started_at ?? 0;

/**
 * The whole list as it is shown. `full` is what "Show all" read; `current` is what the tree and the
 * chats list say now, so a chat made since is in it. Rows the chats list holds are taken from there
 * (a fresher title, unread and live marks), and chats shown elsewhere are left out. Newest first.
 */
export function expandedChats(full: SessionRow[], current: SessionRow[], byId: Map<string, SessionRow>, hidden: Set<string>): SessionRow[] {
  const seen = new Set<string>();
  const shown: SessionRow[] = [];
  for (const row of [...current, ...full]) {
    if (hidden.has(row.id) || seen.has(row.id)) continue;
    seen.add(row.id);
    shown.push(byId.get(row.id) ?? row);
  }
  return shown.sort((a, b) => chatTime(b) - chatTime(a));
}
