import type { Pending } from "./attachments";

export type ChatFilter = "waiting" | "approval" | "running" | "unread" | "draft" | "idle";

export function matchesFilter(filter: ChatFilter, live: "waiting" | "approval" | "running" | undefined, known: boolean, unread: boolean, draft: boolean) {
  switch (filter) {
    case "waiting": return live === "waiting" || live === "approval";
    case "unread": return unread && !live;
    case "draft": return draft;
    case "idle": return known && !live;
    default: return live === filter;
  }
}

export function matchesWords(query: string, ...fields: string[]) {
  const text = fields.join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

// Keep unsent text and files together in memory. The browser tab owns their lifetime.
type Draft = { draft: string; pending: Pending[] };
export type Drafts = Map<string, Draft>;
export const emptyDraft: Draft = { draft: "", pending: [] };
export const draftKey = (profile: string | undefined, id: string | null) => JSON.stringify([profile ?? "default", id]);

/** A setup draft must never absorb text or attachments from an unfinished new topic. */
export function hasTopicDraft(drafts: Drafts, profile: string) {
  return drafts.has(draftKey(profile, null));
}

export function editDraft(drafts: Drafts, key: string, change: (current: Draft) => Draft): Drafts {
  const next = new Map(drafts);
  const value = change(next.get(key) ?? emptyDraft);
  if (value.draft || value.pending.length) next.set(key, value);
  else next.delete(key);
  return next;
}

export function draftsFor(drafts: Drafts, profile: string | undefined) {
  const ids = new Set<string>();
  for (const [key, value] of drafts) {
    const [owner, id] = JSON.parse(key);
    if (owner === (profile ?? "default") && id && (value.draft.trim() || value.pending.length)) ids.add(id);
  }
  return ids;
}

/** The inbox belongs to one profile. Job lists can include every profile. */
export function reportJob<T extends { id: string; profile?: string }>(jobs: T[], jobId: string | null | undefined, owner?: string) {
  if (!jobId) return undefined;
  const matches = jobs.filter((job) => job.id === jobId && (job.profile ?? owner ?? "default") === (owner ?? "default"));
  return matches.length === 1 ? matches[0] : undefined;
}
