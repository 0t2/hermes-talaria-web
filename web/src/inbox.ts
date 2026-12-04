// Scheduled report inbox: the runs that scheduled jobs delivered, newest first, read and unread.
// Hermes builds after v0.23.5 serve `inbox.list` / `inbox.read` on the gateway; older ones answer
// -32601 and the list falls back to the stored cron sessions over REST. Android:
// management/ScheduledInbox.kt and ui/management/ScheduledInboxPanel.kt.
import { updateSession, type MessageRow, type SessionRow } from "./api";
import { RpcError } from "./gateway";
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
  /** True when the gateway has no inbox and the list comes from stored cron sessions. */
  fallback: boolean;
}

export const INBOX_MAX = 200;
let gatewayInbox: boolean | null = null;

const profileArg = () => {
  const profile = selectedProfile();
  return profile ? { profile } : {};
};

const unknownMethod = (e: unknown) => e instanceof RpcError && e.code === -32601;

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(key, String(value));
  return search.toString();
}

export async function listInbox(limit: number): Promise<InboxPage> {
  if (gatewayInbox !== false) {
    try {
      await gateway.connect();
      const page = await gateway.call("inbox.list", { limit, ...profileArg() }, 30_000);
      gatewayInbox = true;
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
      return { items, unreadCount: typeof page?.unread_count === "number" ? page.unread_count : null, fallback: false };
    } catch (e) {
      if (!unknownMethod(e)) throw e;
      gatewayInbox = false;
    }
  }
  const reply = await sdk.fetchJSON<{ sessions: SessionRow[] }>(
    `/api/sessions?${query({ source: "cron", limit, order: "recent", min_messages: 1, archived: "exclude", profile: selectedProfile() })}`,
  );
  const items = reply.sessions.map<InboxEntry>((row) => ({
    sessionId: row.id,
    title: (row.title || "").replace(/^Cron(job)?:\s*/i, "") || row.preview || row.id,
    // A stored run's preview is its first message, the job's prompt, not the report.
    preview: null,
    deliveredAt: row.last_active ?? row.started_at,
    running: null,
    unread: !!row.unread,
  }));
  return { items, unreadCount: items.filter((i) => i.unread).length, fallback: true };
}

export async function markInbox(entry: InboxEntry, read: boolean, fallback: boolean) {
  if (!fallback) {
    await gateway.call("inbox.read", { session_id: entry.sessionId, read, ...profileArg() }, 30_000);
    return;
  }
  await updateSession(entry.sessionId, { unread: !read });
}

/** The report a run delivered: its last answer, read from stored history without attaching to it. */
export async function readReport(sessionId: string): Promise<string | null> {
  const reply = await sdk.fetchJSON<{ messages: MessageRow[] }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages?${query({
      limit: 80,
      order: "latest",
      inline_images: "false",
      profile: selectedProfile(),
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
