// Bots: every profile is a bot with one Bot Chat, found by its name in that profile's store.
// Protocol: hermes-talaria docs/api/06-bots-groups.md, sections 1-2; layout: docs/features/bots-tab.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { getSession } from "./api";
import { RpcError, type Gateway } from "./gateway";
import { readActiveList, RUNNING_STATUSES, type ActiveSession } from "./activeList";
import { sameJson, sameSet } from "./poll";
import { httpStatus, message } from "./util";

export const BOT_CHAT = "Bot Chat";
const META = "hermes-bots";

export interface BotMeta {
  title?: string;
  color?: string;
  hidden?: boolean;
  pinned?: boolean;
  [key: string]: unknown;
}

export interface Bot {
  name: string;
  /** The profile the gateway launched with (no `?profile=`). */
  is_default?: boolean;
  display_name?: string;
  description?: string;
  model?: string;
  has_avatar?: boolean;
  ui_meta?: Record<string, unknown>;
  ui_meta_revisions?: Record<string, number>;
  canonical_session?: { id: string; message_count?: number; live_message_count?: number; resolved_id?: string; preview?: string; started_at?: number | null; last_active?: number | null } | null;
  worker_session?: { id: string; last_active?: number | null } | null;
}

export const botMeta = (bot: Bot): BotMeta => (bot.ui_meta?.[META] as BotMeta | undefined) ?? {};
export const botName = (bot: Bot) => botMeta(bot).title?.trim() || bot.display_name?.trim() || bot.name;
export const botActive = (bot: Bot) => bot.canonical_session?.last_active ?? 0;

/** A lookup answered nothing while the roster still reports a Bot Chat: never create on that. */
export class BotChatUnsure extends Error {}

interface ListedRow {
  id?: string;
  session_id?: string;
  resolved_id?: string;
  title?: string;
  root_title?: string;
}

async function findBotChat(gateway: Gateway, profile: string): Promise<string | null> {
  // Throws on failure: the caller must not read an error as "no Bot Chat".
  const reply = await gateway.call(
    "session.list",
    { profile, title: BOT_CHAT, include_hidden: true, limit: 200 },
    30_000,
  );
  const rows = ((reply?.sessions ?? []) as ListedRow[]).filter((row) => (row.root_title ?? row.title) === BOT_CHAT);
  const row = rows[0];
  return row ? row.resolved_id || row.session_id || row.id || null : null;
}

// One create in flight per bot, so a double click cannot mint two.
const creating = new Map<string, Promise<string>>();

/** The stored id to open for a bot's Bot Chat; made (hidden, titled) when the bot has none yet. */
export async function resolveBotChat(gateway: Gateway, bot: Bot): Promise<string> {
  const found = await findBotChat(gateway, bot.name);
  if (found) return found;
  const known = bot.canonical_session?.id;
  if (known) {
    // The roster still names one: maybe the store is mid-restart. Create only if it is really gone.
    let row: Awaited<ReturnType<typeof getSession>> | null = null;
    try {
      row = await getSession(known, bot.name);
    } catch (e) {
      if (httpStatus(e) !== 404) throw new BotChatUnsure();
    }
    if (row && row.title === BOT_CHAT && !row.archived) throw new BotChatUnsure();
  }
  let pending = creating.get(bot.name);
  if (!pending) {
    pending = createBotChat(gateway, bot.name).finally(() => creating.delete(bot.name));
    creating.set(bot.name, pending);
  }
  return pending;
}

async function createBotChat(gateway: Gateway, profile: string): Promise<string> {
  // Adopt before mint: another client may have just made it.
  const again = await findBotChat(gateway, profile);
  if (again) return again;
  const created = await gateway.call(
    "session.create",
    { profile, title: BOT_CHAT, hidden: true, follow_profile_config: true, cols: 96 },
    60_000,
  );
  try {
    // Writes the row now, before the auto-titler or a second click can.
    await gateway.call("session.title", { session_id: created.session_id, title: BOT_CHAT }, 30_000);
  } catch (e) {
    if (e instanceof RpcError && e.code === 4022) {
      const winner = await findBotChat(gateway, profile);
      if (winner) return winner;
    }
    throw e;
  }
  return created.stored_session_id as string;
}

// ---- Roster ---------------------------------------------------------------------------------

const WORKER_FRESH_S = 150;
/** The roster's poll while a bot runs or waits on the user, so its mark clears soon after. */
export const ROSTER_BUSY_MS = 5000;
/** Otherwise: activity shows up through the chat socket and visits to the tab. */
export const ROSTER_IDLE_MS = 45_000;

export interface Roster {
  bots: Bot[] | null;
  /** Every profile's name, the hidden bots' too. */
  names: Set<string> | null;
  error: string | null;
  avatars: Record<string, string>;
  /** Bot names whose chat or a background worker is running. */
  running: Set<string>;
  /** Bot names whose Bot Chat waits for the user to approve something. */
  approvals: Set<string>;
  refresh: () => void;
  /** Drops a bot that was just deleted, at once and from reads already under way. */
  forget: (name: string) => void;
  setPinned: (bot: Bot, pinned: boolean) => Promise<void>;
  patchMeta: (bot: Bot, patch: Record<string, unknown>) => Promise<void>;
  setAvatar: (name: string, data: string | null) => Promise<void>;
}

const avatarCache: Record<string, string> = {};

/**
 * Bot Chats that wait, by bot name, each with a key that changes when its wait may have: a new
 * runtime or new activity. Only a changed key needs `approval.pending` asked again.
 */
export function waitingChats(bots: Bot[], active: ActiveSession[]): Map<string, { id: string; key: string }> {
  const out = new Map<string, { id: string; key: string }>();
  for (const bot of bots) {
    const chat = bot.canonical_session;
    if (!chat) continue;
    const live = active.find(
      (s) => s.status === "waiting" && s.id && s.session_key && (s.session_key === chat.id || s.session_key === chat.resolved_id),
    );
    if (live?.id) out.set(bot.name, { id: live.id, key: `${live.id}:${live.last_active ?? ""}` });
  }
  return out;
}

/** The roster: polled every 5 s while some bot runs or waits on the user, else every 45 s, while `visible`. */
export function useRoster(gateway: Gateway, visible: boolean): Roster {
  const [bots, setBots] = useState<Bot[] | null>(null);
  const [names, setNames] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Record<string, string>>({ ...avatarCache });
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [approvals, setApprovals] = useState<Set<string>>(new Set());
  const busy = useRef(false);
  // Whether the last read saw a bot running or waiting: sets the poll's pace.
  const hot = useRef(false);
  // The last `approval.pending` answer per waiting Bot Chat, under its waitingChats key.
  const asked = useRef(new Map<string, { key: string; asking: boolean }>());
  // A refresh asked for while one runs: that one may have read before the change, so read again after it.
  const again = useRef(false);
  const reads = useRef(0);
  // Bots deleted here, each with the read count at that moment: a read that began earlier may still list them.
  const gone = useRef(new Map<string, number>());

  const refresh: () => Promise<void> = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    const read = ++reads.current;
    try {
      const [reply, active] = await Promise.all([
        gateway.call("profiles.list", {}, 30_000),
        readActiveList(gateway).catch(() => null),
      ]);
      const listed = (reply?.profiles ?? []) as Bot[];
      for (const [name, at] of gone.current) {
        if (read > at && !listed.some((bot) => bot.name === name)) gone.current.delete(name);
      }
      const every = listed.filter((bot) => !gone.current.has(bot.name));
      const list = every.filter((bot) => !botMeta(bot).hidden);
      setNames((prev) => {
        const next = new Set(every.map((bot) => bot.name));
        return prev && prev.size === next.size && [...next].every((n) => prev.has(n)) ? prev : next;
      });
      // Same rows: keep the old array, so the whole app does not re-render every poll.
      setBots((prev) => (prev && sameJson(prev, list) ? prev : list));
      setError(null);
      const now = Date.now() / 1000;
      const liveKeys = new Set<string>(
        (active ?? []).filter((s) => s.session_key && RUNNING_STATUSES.has(String(s.status))).map((s) => s.session_key as string),
      );
      const names = new Set<string>();
      for (const bot of list) {
        const chat = bot.canonical_session;
        const worker = bot.worker_session?.last_active;
        if ((chat && (liveKeys.has(chat.id) || (chat.resolved_id && liveKeys.has(chat.resolved_id)))) ||
            (worker && now - worker < WORKER_FRESH_S)) {
          names.add(bot.name);
        }
      }
      setRunning((prev) => (sameSet(prev, names) ? prev : names));
      // A Bot Chat that waits may be waiting for an approval (Android: BotsViewModel.readActivity).
      // The gateway has no call for every session's approvals, so ask per chat, only when its wait is new.
      const waiting = waitingChats(list, active ?? []);
      const before = asked.current;
      const after = new Map<string, { key: string; asking: boolean }>();
      await Promise.all(
        [...waiting].map(async ([name, live]) => {
          const known = before.get(name);
          if (known?.key === live.key) return void after.set(name, known);
          try {
            const reply = await gateway.call("approval.pending", { session_id: live.id }, 5_000);
            const asking = ((reply?.approvals ?? []) as { request_id?: string }[]).some((a) => a?.request_id);
            after.set(name, { key: live.key, asking });
          } catch {
            // Unknown: no mark, and ask again next time.
          }
        }),
      );
      asked.current = after;
      const asking = new Set([...after].filter(([, v]) => v.asking).map(([name]) => name));
      setApprovals((prev) => (sameSet(prev, asking) ? prev : asking));
      hot.current = names.size > 0 || waiting.size > 0;
      for (const bot of list) {
        if (!bot.has_avatar || avatarCache[bot.name] !== undefined) continue;
        avatarCache[bot.name] = "";
        gateway
          .call("profiles.get_asset", { name: bot.name, asset: "avatar" }, 30_000)
          .then((asset) => {
            if (asset?.found && typeof asset.data === "string" && asset.data.startsWith("data:image/")) {
              avatarCache[bot.name] = asset.data;
              setAvatars({ ...avatarCache });
            }
          })
          .catch(() => delete avatarCache[bot.name]);
      }
    } catch (e) {
      // Keep the rows on screen; a short outage is not "no bots".
      setError(message(e));
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }, [gateway]);

  const forget = useCallback(
    (name: string) => {
      gone.current.set(name, reads.current);
      // A later bot of the same id must not wear this one's picture.
      delete avatarCache[name];
      setAvatars({ ...avatarCache });
      setBots((list) => (list?.some((b) => b.name === name) ? list.filter((b) => b.name !== name) : list));
      setNames((prev) => (prev?.has(name) ? new Set([...prev].filter((n) => n !== name)) : prev));
      void refresh();
    },
    [refresh],
  );

  useEffect(() => {
    if (!visible) return;
    let timer = 0;
    let stopped = false;
    // One read, then the next after a pause that suits what it saw. Hidden tabs do not read.
    const later = (ms: number) => {
      // Clears first: a tick from the tab coming back may overlap one already running.
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(tick, ms);
    };
    const tick = async () => {
      // connect() can settle after cleanup: a stopped roster does not read.
      if (stopped) return;
      if (document.visibilityState === "visible") await refresh();
      later(hot.current ? ROSTER_BUSY_MS : ROSTER_IDLE_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    gateway.connect().then(tick, () => later(ROSTER_BUSY_MS));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [visible, gateway, refresh]);

  /**
   * Writes the whole namespace from the server's current value with `patch` applied, retrying when
   * another client wrote. A null, false or empty value removes the key.
   */
  const patchMeta = useCallback(
    async (bot: Bot, patch: Record<string, unknown>) => {
      // Written to, so it exists: an id deleted earlier on this page was made again.
      gone.current.delete(bot.name);
      const apply = (meta: BotMeta): BotMeta => {
        const next: BotMeta = { ...meta, ...patch };
        for (const [key, value] of Object.entries(patch)) {
          if (value === null || value === false || value === "" || value === undefined) delete next[key];
        }
        return next;
      };
      setBots((list) =>
        list?.map((b) => (b.name === bot.name ? { ...b, ui_meta: { ...b.ui_meta, [META]: apply(botMeta(b)) } } : b)) ??
        list,
      );
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const reply = await gateway.call("profiles.list", { include_sessions: false }, 30_000);
          const row = ((reply?.profiles ?? []) as Bot[]).find((b) => b.name === bot.name);
          if (!row) throw new Error(bot.name);
          const result = await gateway.call(
            "profiles.configure",
            {
              name: bot.name,
              ui_meta: { [META]: apply(botMeta(row)) },
              ui_meta_expected_revisions: { [META]: row.ui_meta_revisions?.[META] ?? 0 },
            },
            30_000,
          );
          if (result?.applied?.ui_meta !== false) return;
          if (!result?.applied?.ui_meta_conflicts) throw new Error("ui_meta not applied");
        }
        throw new Error("ui_meta conflict");
      } finally {
        refresh();
      }
    },
    [gateway, refresh],
  );

  const setPinned = useCallback((bot: Bot, pinned: boolean) => patchMeta(bot, { pinned }), [patchMeta]);

  /** `data` is a data:image/ URL, or null to remove the picture. */
  const setAvatar = useCallback(
    async (name: string, data: string | null) => {
      await gateway.call(
        "profiles.set_asset",
        data ? { name, asset: "avatar", data } : { name, asset: "avatar", clear: true },
        60_000,
      );
      if (data) avatarCache[name] = data;
      else delete avatarCache[name];
      setAvatars({ ...avatarCache });
      refresh();
    },
    [gateway, refresh],
  );

  return useMemo(
    () => ({ bots, names, error, avatars, running, approvals, refresh, forget, setPinned, patchMeta, setAvatar }),
    [bots, names, error, avatars, running, approvals, refresh, forget, setPinned, patchMeta, setAvatar],
  );
}

/** Pinned, then talked to in the last 30 days, then the rest; each in roster order (newest first). */
export function botSections(bots: Bot[]): { pinned: Bot[]; recent: Bot[]; others: Bot[] } {
  const sorted = [...bots].sort((a, b) => botActive(b) - botActive(a) || a.name.localeCompare(b.name));
  const cutoff = Date.now() / 1000 - 30 * 86400;
  const pinned = sorted.filter((bot) => botMeta(bot).pinned);
  const rest = sorted.filter((bot) => !botMeta(bot).pinned);
  return {
    pinned,
    recent: rest.filter((bot) => botActive(bot) >= cutoff),
    others: rest.filter((bot) => botActive(bot) < cutoff),
  };
}

/** A stable colour per bot when it has no picture. */
export function botColor(bot: Bot): string {
  const chosen = botMeta(bot).color;
  if (typeof chosen === "string" && /^#[0-9a-f]{3,8}$/i.test(chosen)) return chosen;
  let hash = 0;
  for (const ch of bot.name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  // Same hue as before, darkened until its white initial reads at 4.5:1 (yellows and greens need most).
  const hue = Math.abs(hash) % 360;
  for (let light = 50; light > 20; light -= 2) {
    const hex = hslHex(hue, 45, light);
    if (contrast(hex, "#ffffff") >= 4.5) return hex;
  }
  return hslHex(hue, 45, 20);
}

/** The size of the initial in an avatar `size` px across: 42% of it, and never under the page's 12px. */
export function initialSize(size: number): number {
  return Math.max(12, Math.round(size * 0.42));
}

/** The initial's colour on an avatar: white, or near-black when the colour is too light for white. */
export function avatarInk(background: string): string {
  if (!/^#[0-9a-f]{3,8}$/i.test(background)) return "#ffffff";
  return contrast(background, "#ffffff") >= 4.5 || contrast(background, "#ffffff") >= contrast(background, "#15161a")
    ? "#ffffff"
    : "#15161a";
}

function hslHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function luminance(hex: string): number {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two #rgb / #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
