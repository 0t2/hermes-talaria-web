// Scheduled report inbox: the runs that scheduled jobs delivered, newest first, read and unread.
// The gateway serves it as `inbox.list` / `inbox.read`. Android:
// management/ScheduledInbox.kt and ui/management/ScheduledInboxPanel.kt.
import type { MessageRow } from "./api";
import { sdk, selectedProfile } from "./sdk";
import { contentText } from "./transcript";
import { parseReport } from "./reports";
import { gateway } from "./useChat";

export interface InboxEntry {
  sessionId: string;
  jobId?: string | null;
  title: string;
  preview?: string | null;
  deliveredAt?: number | null;
  running?: boolean | null;
  unread: boolean;
}

export interface InboxPage {
  items: InboxEntry[];
  unreadCount: number | null;
}

export const INBOX_MAX = 200;

/** `of` names another bot's inbox than the picked one's (the notification panel reads every bot's). */
const profileArg = (of?: string) => {
  const profile = of ?? selectedProfile();
  return profile ? { profile } : {};
};

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(key, String(value));
  return search.toString();
}

export async function listInbox(limit: number, of?: string): Promise<InboxPage> {
  await gateway.connect();
  const page = await gateway.call("inbox.list", { limit, ...profileArg(of) }, 30_000);
  const items: InboxEntry[] = [];
  for (const item of (page?.items ?? []) as Record<string, unknown>[]) {
    const id = typeof item?.session_id === "string" ? item.session_id : null;
    if (!id || items.some((i) => i.sessionId === id)) continue;
    const job = typeof item.job_id === "string" ? item.job_id : null;
    const name = typeof item.job_name === "string" && item.job_name.trim() ? item.job_name : null;
    items.push({
      sessionId: id,
      jobId: job,
      title: name ?? job ?? id,
      preview: typeof item.preview === "string" ? item.preview : null,
      deliveredAt: typeof item.delivered_at === "number" ? item.delivered_at : null,
      running: typeof item.running === "boolean" ? item.running : null,
      unread: item.unread === true,
    });
  }
  return { items, unreadCount: typeof page?.unread_count === "number" ? page.unread_count : null };
}

export async function markInbox(entry: Pick<InboxEntry, "sessionId">, read: boolean, of?: string) {
  await gateway.call("inbox.read", { session_id: entry.sessionId, read, ...profileArg(of) }, 30_000);
}

/** The report a run delivered: its last answer, read from stored history without attaching to it. */
export async function readReport(sessionId: string, of?: string): Promise<string | null> {
  const reply = await sdk.fetchJSON<{ messages: MessageRow[] }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages?${query({
      limit: 80,
      order: "latest",
      inline_images: "false",
      profile: of ?? selectedProfile(),
    })}`,
  );
  const rows = reply.messages ?? [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    const text = contentText(row.content);
    if (!text) continue;
    if (row.role === "system" || row.role === "user") {
      const report = parseReport(text);
      if (report) return report.body;
    } else if (row.role === "assistant" && text.trim()) {
      return text;
    }
  }
  return null;
}
