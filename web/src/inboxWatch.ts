// The scheduled report inbox, read once for the whole app: the Jobs tab's unread count, the Jobs
// screen's list, and a browser notification when a job delivers a report while the tab is hidden.
// Hermes pushes `cron.changed` (no payload) whenever its job store changes, which is only a reason
// to read the inbox again; inboxNews.ts decides what in it is new.
import { useEffect, useRef, useState } from "./react";
import { listInbox, readReport, type InboxEntry, type InboxPage } from "./inbox";
import { inboxNews, isSilence, type NewsState } from "./inboxNews";
import { notify, willNotify } from "./notify";
import { recordNotice } from "./noticeLog";
import { watchPageRefresh } from "./pageRefresh";
import { reportPreview } from "./reports";
import { selectedProfile } from "./sdk";
import { t } from "./strings";
import { gateway } from "./useChat";
import { errorText } from "./util";

export const INBOX_PAGE = 50;
/** `cron.changed` comes in bursts (a run starting, ending, its next run time): read once after them. */
const SETTLE_MS = 1_500;
/** A report is filed a moment before its run is marked ended: look once more soon after seeing one going. */
const RECHECK_MS = 5_000;
/** While a run is known to be going and no push may come for its end. */
const PENDING_EVERY_MS = 60_000;
/** Several jobs ending together do not need a notification each beyond this many. */
const ANNOUNCE_MAX = 3;

export interface InboxState {
  /** Null until the first read for the bot now picked. */
  page: InboxPage | null;
  error: string | null;
}

let current: InboxState = { page: null, error: null };
let profile: string | null = null;
let limit = INBOX_PAGE;
let news: NewsState | null = null;
let reading: Promise<void> | null = null;
let again = false;
let recheck: (() => void) | null = null;
let opener: ((sessionId: string) => void) | null = null;
const listeners = new Set<(state: InboxState) => void>();

function set(next: InboxState) {
  current = next;
  listeners.forEach((listener) => listener(next));
}

export const inboxUnread = (page: InboxPage | null) => (page ? page.unreadCount ?? page.items.filter((i) => i.unread).length : 0);

/**
 * Notes a new report for the notification panel (no word of it), and shows it when `show` allows.
 * A run that had nothing to say is neither: inboxNews drops one by its preview, and an item without
 * a preview is checked here on the report itself.
 */
async function announce(item: InboxEntry, profile: string, show: () => boolean) {
  let text = item.preview ?? "";
  if (!text) text = (await readReport(item.sessionId).catch(() => null)) ?? "";
  if (isSilence(text)) return;
  recordNotice({ kind: "report", where: "report", title: item.title, profile: profile || "default", id: item.sessionId });
  if (!willNotify() || !show()) return;
  notify(item.title, reportPreview(text) || t.notifyReportDone, `talaria-report-${item.sessionId}`, () => opener?.(item.sessionId));
}

async function readOnce() {
  const asked = selectedProfile() ?? "";
  // Another bot's inbox is never shown, or counted, as this one's.
  if (profile !== asked) {
    profile = asked;
    set({ page: null, error: null });
  }
  try {
    const page = await listInbox(limit);
    if ((selectedProfile() ?? "") !== asked) {
      again = true;
      return;
    }
    const { state, fresh } = inboxNews(news, asked, page.items);
    const started = state.pending.some((id) => !news?.pending.includes(id));
    news = state;
    set({ page, error: null });
    // Noted for the notification panel whether or not the browser says anything.
    let shown = 0;
    const show = () => shown++ < ANNOUNCE_MAX;
    for (const item of fresh) void announce(item, asked, show);
    if (started) recheck?.();
  } catch (e) {
    set({ ...current, error: errorText(e) });
  }
}

/** Reads the inbox again. Calls made while a read is under way share one more read after it. */
export function refreshInbox(): Promise<void> {
  if (reading) {
    again = true;
    return reading;
  }
  reading = (async () => {
    try {
      do {
        again = false;
        await readOnce();
      } while (again);
    } finally {
      reading = null;
    }
  })();
  return reading;
}

/** The shared inbox, for a screen that lists it. `want` is how many items it shows. */
export function useInbox(want = INBOX_PAGE): InboxState {
  const [state, setState] = useState(current);
  useEffect(() => {
    setState(current);
    listeners.add(setState);
    return () => void listeners.delete(setState);
  }, []);
  useEffect(() => {
    if (want === limit) return;
    limit = want;
    refreshInbox();
    return () => {
      limit = INBOX_PAGE;
    };
  }, [want]);
  return state;
}

/**
 * Keeps the inbox current while the app is open, and announces reports as they arrive. Mounted once.
 * `onOpen` shows a report whose notification was clicked. Returns the unread count.
 */
export function useInboxWatch(onOpen: (sessionId: string) => void): number {
  const state = useInbox();
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    opener = (id) => open.current(id);
    // The push needs the socket even where the list itself comes over REST.
    gateway.connect().catch(() => {});
    // The selected bot's reports can produce a browser notification, even when hidden.
    const inbox = watchPageRefresh(refreshInbox, { background: willNotify });
    let check = 0;
    recheck = () => {
      window.clearTimeout(check);
      check = window.setTimeout(inbox.now, RECHECK_MS);
    };
    inbox.now();
    const off = gateway.onEvent((event) => {
      if (event.type === "cron.changed") inbox.after(SETTLE_MS);
    });
    // Pushes sent while the socket was down are gone, and a first read may have failed with it.
    const offState = gateway.onState((s, reconnected) => s === "open" && (reconnected || (!current.page && !reading)) && inbox.now());
    const timer = window.setInterval(() => news?.pending.length && inbox.now(), PENDING_EVERY_MS);
    return () => {
      opener = null;
      recheck = null;
      off();
      offState();
      inbox.stop();
      window.clearTimeout(check);
      window.clearInterval(timer);
    };
  }, []);

  return inboxUnread(state.page);
}
