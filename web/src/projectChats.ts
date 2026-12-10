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

/** A project a chat can be moved to. */
export interface MoveTarget {
  id: string;
  label: string;
  path: string;
}

interface TreeProject {
  id: string;
  label: string;
  path?: string | null;
  isNoProject?: boolean;
  sessionIds?: string[];
  repos?: { path?: string | null }[];
}

/**
 * Where a chat can be moved (`session.mutate` `workspace`, which takes a folder): every project
 * with a folder, made or found by Hermes, as Android offers them. The project the chat is in is
 * left out, and a folder is offered once.
 */
export function moveTargets(tree: readonly TreeProject[], chatId: string): MoveTarget[] {
  const here = tree.find((p) => p.sessionIds?.includes(chatId));
  const hereFolder = here ? folderOf(here) : null;
  const seen = new Set<string>();
  const targets: MoveTarget[] = [];
  for (const p of tree) {
    const path = folderOf(p);
    if (!path || p === here || path === hereFolder || seen.has(path)) continue;
    seen.add(path);
    targets.push({ id: p.id, label: p.label, path });
  }
  return targets;
}

function folderOf(p: TreeProject): string | null {
  if (p.isNoProject) return null;
  return p.path?.trim() || p.repos?.find((r) => r.path?.trim())?.path?.trim() || null;
}
