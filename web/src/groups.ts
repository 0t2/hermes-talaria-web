// Group chats ("rooms"): two to six bots and the user, run by the gateway. This page only views a
// room and appends to it. Protocol: hermes-talaria docs/api/06-bots-groups.md §3-7; behaviour:
// docs/features/group-chats.md. Every refusal is 4001-ish with the reason in `data.reason`: read the
// reason, never the code, and never repeat a refused call on its own.
import { useCallback, useEffect, useRef, useState } from "./react";
import { RpcError } from "./gateway";
import { sameJson, sameSet } from "./poll";
import { gateway } from "./useChat";
import { t } from "./strings";
import { message, uuid } from "./util";

// ---- Shapes ---------------------------------------------------------------------------------

export interface Member {
  member_id: string;
  profile: string;
  handle: string;
  display_name?: string;
  target?: { kind: string; profile?: string };
}

export interface Room {
  room_id: string;
  name: string;
  members: Member[];
  authority_epoch: number;
  /** Bumped by every change to the room row; `groups.members.update` sends it back as `expected_revision`. */
  revision?: number;
  created_at?: number;
  updated_at?: number;
  disbanded_at?: number | null;
  latest_seq?: number | null;
}

export interface RoomEvent {
  seq: number;
  event_id: string;
  kind: string;
  actor: { kind: string; id: string; profile?: string; display_name?: string };
  payload: Record<string, unknown>;
  created_at: number;
}

export interface Activity {
  member_id: string;
  status: "queued" | "running" | "stopping" | string;
  tool?: string;
  thread_id?: string;
}

export interface PendingAction {
  kind: string;
  member_id: string;
  task_id: string;
  execution_generation: number;
  request_id?: string;
  approval?: { command?: string; description?: string; choices?: string[]; request_id?: string };
}

export interface DriverStatus {
  running?: boolean;
  working?: boolean;
  blocked?: boolean;
  counts?: Record<string, number>;
  pending_actions?: PendingAction[];
  member_activity?: Activity[];
  last_error?: string | null;
  max_rounds?: number;
}

export interface RoomContext {
  purpose?: string;
  notes?: string;
  routing?: string;
  lead_member_id?: string;
}

export interface Capabilities {
  driver: boolean;
  methods: Set<string>;
  seatable: string[];
}

// ---- Refusals in words ------------------------------------------------------------------------

export function refusalReason(error: unknown): string {
  if (!(error instanceof RpcError)) return "";
  const data = error.data as { reason?: unknown } | undefined;
  if (typeof data?.reason === "string") return data.reason;
  return /^[a-z_]+$/.test(error.message) ? error.message : "";
}

const admittedNothing = (error: unknown) =>
  error instanceof RpcError && (error.data as { admitted?: unknown } | undefined)?.admitted === false;

const REFUSALS: Record<string, keyof typeof t> = {
  permission_denied: "roomGone",
  not_found: "roomGone",
  room_history_expired: "roomExpired",
  runtime_coordination_required: "roomNoWorker",
  room_stop_pending: "roomStopPending",
  room_disbanding_retry: "roomDisbandRetry",
  member_home_unknown: "roomMemberHome",
  peer_unreachable: "roomPeerUnreachable",
  peer_revoke_unsupported: "roomPeerOld",
  session_busy: "roomBusy",
  authority_conflict: "roomAuthority",
  storage_unavailable: "roomStorage",
  unknown_method: "roomTooOld",
};

export function roomError(error: unknown): string {
  const reason = refusalReason(error);
  if (error instanceof RpcError) {
    const detail = (error.data as { detail?: unknown } | undefined)?.detail;
    if (reason === "invalid_params") return `${t.roomInvalid}${typeof detail === "string" ? ` ${detail}` : ""}`;
    if (REFUSALS[reason]) return t[REFUSALS[reason]] as string;
    if (/still stopping/i.test(error.message)) return t.roomStopPending;
    if (error.code === -32601) return t.roomTooOld;
    if (!reason && error.code === 5124) return t.roomNoAnswer;
    if (reason && reason !== "request_failed") return t.roomRefused.replace("{reason}", reason);
  }
  return message(error).slice(0, 300);
}

const MEMBER_REFUSALS: Record<string, keyof typeof t> = {
  room_membership_busy: "roomMembersBusy",
  room_membership_conflict: "roomMembersConflict",
  room_membership_identity: "roomMembersIdentity",
  room_membership_lead: "roomMembersLead",
  room_membership_peer: "roomMembersPeer",
};

/**
 * A refused `groups.members.update` in words. A bot Hermes will not seat is refused with the
 * roster as the field (`members`, or the `hosted_rooms.profiles` entry that names it), also when
 * the reason is `permission_denied`, which elsewhere means the room is gone.
 */
export function membersError(error: unknown): string {
  const reason = refusalReason(error);
  if (MEMBER_REFUSALS[reason]) return t[MEMBER_REFUSALS[reason]] as string;
  if (error instanceof RpcError && (reason === "invalid_params" || reason === "permission_denied")) {
    const data = error.data as { field?: unknown; detail?: unknown } | undefined;
    const field = typeof data?.field === "string" ? data.field : "";
    if (field === "members" || field.startsWith("hosted_rooms.profiles")) {
      return `${t.roomMembersSeat}${typeof data?.detail === "string" ? ` ${data.detail}` : ""}`;
    }
  }
  return roomError(error);
}

// Known reason codes become a sentence; an unknown code adds nothing; free text is shown as is.
const REASON_TEXT: Record<string, keyof typeof t> = {
  provider_rate_limit: "reasonRateLimit",
  missing_config: "reasonMissingConfig",
  model_unavailable: "reasonModelUnavailable",
  superseded_by_newer_user_event: "reasonSuperseded",
  provider_auth: "reasonProviderAuth",
  timeout: "reasonTimeout",
};

function reasonWords(payload: Record<string, unknown>): string {
  for (const key of ["reason_code", "reason", "error"]) {
    const value = payload[key];
    if (typeof value !== "string" || !value.trim()) continue;
    if (REASON_TEXT[value]) return t[REASON_TEXT[value]] as string;
    if (/^[a-z0-9_]+$/.test(value)) continue;
    return value.trim().slice(0, 300);
  }
  return "";
}

// ---- Events to rows -----------------------------------------------------------------------------

export interface RoomMessage {
  kind: "message";
  key: string;
  seq: number;
  mine: boolean;
  memberId?: string;
  label: string;
  text: string;
  threadId?: string;
  eventId: string;
  attachments: RoomFile[];
  time: number;
  /** First of a run by the same author: draws the disc and name. */
  head: boolean;
  /** The first words of the thread this message continues, when it differs from the one before. */
  replyTo?: string;
}

export interface RoomNotice {
  kind: "notice";
  key: string;
  text: string;
  detail?: string;
  /** A capped discussion that may be given one more round: the id `groups.continue` takes. */
  continueId?: string;
}

/** A file on a room message, as `groups.send` carried it. */
export interface RoomFile {
  attachment_id?: string;
  kind?: string;
  name: string;
  size?: number;
  mime?: string;
}

export type RoomRow = RoomMessage | RoomNotice;

const clipName = (name: string) => (name.length > 40 ? `${name.slice(0, 39)}…` : name);

export function memberLabel(room: Room | null, memberId: string | undefined, names: (profile: string) => string | undefined): string {
  const member = room?.members.find((m) => m.member_id === memberId);
  if (!member) return clipName(memberId ?? "");
  return clipName(member.display_name?.trim() || names(member.profile) || member.handle || member.member_id);
}

/** A seat's name from the seat itself: one that left is no longer in the room to look up. */
function seatLabel(member: Member, names: (profile: string) => string | undefined): string {
  return clipName(member.display_name?.trim() || names(member.profile) || member.handle || member.member_id || "?");
}

const seatList = (value: unknown): Member[] =>
  Array.isArray(value) ? (value as Member[]).filter((m) => typeof m?.member_id === "string") : [];

/** `room.members_changed` in words: who joined and who left, by member id. */
export function membersChangedText(payload: Record<string, unknown>, names: (profile: string) => string | undefined): string {
  const before = seatList(payload.previous_members);
  const after = seatList(payload.members);
  const had = new Set(before.map((m) => m.member_id));
  const has = new Set(after.map((m) => m.member_id));
  const joined = after.filter((m) => !had.has(m.member_id)).map((m) => seatLabel(m, names));
  const left = before.filter((m) => !has.has(m.member_id)).map((m) => seatLabel(m, names));
  const words = [
    joined.length ? t.roomMembersAdded.replace("{names}", joined.join(", ")) : "",
    left.length ? t.roomMembersRemoved.replace("{names}", left.join(", ")) : "",
  ].filter(Boolean);
  return words.length ? words.join(" ") : t.roomMembersChanged;
}

/**
 * A seat as `groups.members.update` takes it back: its own fields only, none left empty. Hermes
 * compares a kept seat with the stored one, and refuses a `display_name` that is not a string.
 */
export function seatOf(member: Member): Member {
  return {
    member_id: member.member_id,
    profile: member.profile,
    handle: member.handle,
    ...(typeof member.display_name === "string" && member.display_name.trim() ? { display_name: member.display_name } : {}),
    ...(member.target && typeof member.target === "object" ? { target: member.target } : {}),
  };
}

export const isPeerSeat = (member: Member) => member.target?.kind === "peer";

/**
 * Seats that were in the room once and are not now, from the `room.members_changed` events read
 * so far. A bot that comes back takes its old seat: Hermes refuses a former member's id or handle
 * for anything else.
 */
export function formerSeats(events: RoomEvent[], room: Room): Member[] {
  const seated = new Set(room.members.map((m) => m.member_id));
  const former = new Map<string, Member>();
  for (const event of events) {
    if (event.kind !== "room.members_changed") continue;
    for (const member of seatList(event.payload?.previous_members)) {
      if (!seated.has(member.member_id) && !former.has(member.member_id)) former.set(member.member_id, member);
    }
  }
  return [...former.values()];
}

/**
 * The whole roster `groups.members.update` takes: the seats kept, unchanged and in their order,
 * then the bots added. An added bot takes its former seat when it had one here, else the shape
 * `groups.create` gives a local member.
 */
export function rosterRequest(
  room: Room,
  removed: ReadonlySet<string>,
  added: { profile: string; title?: string }[],
  former: Member[] = [],
): Member[] {
  const kept = room.members.filter((m) => !removed.has(m.member_id)).map(seatOf);
  const fresh = added.map(({ profile, title }): Member => {
    const old = former.find((m) => m.profile === profile && !isPeerSeat(m));
    if (old) return seatOf(old);
    return {
      member_id: profile,
      profile,
      handle: profile,
      ...(title && title !== profile ? { display_name: title } : {}),
      target: { kind: "local", profile },
    };
  });
  return [...kept, ...fresh];
}

export function buildRoomRows(events: RoomEvent[], room: Room | null, names: (profile: string) => string | undefined): RoomRow[] {
  const rows: RoomRow[] = [];
  const label = (id?: string) => memberLabel(room, id, names);
  const firstOfThread = new Map<string, string>();
  let lastAuthor = "";
  let lastThread = "";
  for (const event of events) {
    const p = event.payload ?? {};
    const text = typeof p.text === "string" ? p.text : "";
    const key = `e${event.seq}`;
    const notice = (value: string, detail?: string) => {
      rows.push({ kind: "notice", key, text: value, detail });
      lastAuthor = "";
    };
    switch (event.kind) {
      case "message.user":
      case "message.member": {
        const actorId = event.actor?.id ?? "";
        if (event.kind === "message.user" && actorId.startsWith("cron-notice:")) {
          notice(text);
          break;
        }
        const member = event.kind === "message.member";
        const memberId = member ? String(p.member_id ?? event.actor?.id ?? "") : undefined;
        const mine = !member && actorId === "desktop" && !event.actor?.display_name;
        const name = member
          ? label(memberId)
          : mine
            ? t.you
            : actorId.startsWith("cron:")
              ? `${t.scheduled}: ${clipName(event.actor?.display_name ?? actorId.slice(5))}`
              : clipName(event.actor?.display_name || actorId);
        const author = member ? `m:${memberId}` : mine ? "me" : `u:${actorId}`;
        const threadId = typeof p.thread_id === "string" ? p.thread_id : undefined;
        if (threadId && !firstOfThread.has(threadId)) firstOfThread.set(threadId, text.split("\n")[0].slice(0, 60));
        const replyTo =
          threadId && lastThread && threadId !== lastThread && threadId !== event.event_id && firstOfThread.get(threadId) !== undefined &&
          firstOfThread.get(threadId) !== text.split("\n")[0].slice(0, 60)
            ? firstOfThread.get(threadId)
            : undefined;
        const attachments: RoomFile[] = Array.isArray(p.attachments)
          ? (p.attachments as RoomFile[]).map((a) => ({
              attachment_id: typeof a?.attachment_id === "string" ? a.attachment_id : undefined,
              kind: a?.kind,
              name: String(a?.name ?? "file"),
              size: a?.size,
              mime: a?.mime,
            }))
          : [];
        rows.push({
          kind: "message",
          key,
          seq: event.seq,
          mine,
          memberId,
          label: name,
          text,
          threadId,
          eventId: event.event_id,
          attachments,
          time: event.created_at,
          head: author !== lastAuthor,
          replyTo,
        });
        lastAuthor = author;
        if (threadId) lastThread = threadId;
        break;
      }
      case "turn.failed": {
        const words = reasonWords(p);
        notice(
          `${t.turnFailed.replace("{name}", label(String(p.member_id ?? "")))}${words ? ` ${words}` : ""}`,
          typeof p.error === "string" ? p.error : undefined,
        );
        break;
      }
      case "turn.cancelled":
        notice(t.turnCancelled.replace("{name}", label(String(p.member_id ?? ""))));
        break;
      case "turn.deferred": {
        const words = reasonWords(p);
        notice(`${t.turnDeferred.replace("{name}", label(String(p.member_id ?? "")))}${words ? ` ${words}` : ""}`);
        break;
      }
      case "member.unavailable":
        notice(typeof p.error === "string" ? p.error.slice(0, 300) : t.memberUnavailable);
        break;
      case "room.activity":
        if (p.status === "bounded") {
          for (const row of rows) if (row.kind === "notice") delete row.continueId;
          notice(t.roomBounded);
          const id = typeof p.discussion_event_id === "string" ? p.discussion_event_id : event.event_id;
          (rows[rows.length - 1] as RoomNotice).continueId = id;
        }
        break;
      case "room.routed": {
        const ids = Array.isArray(p.member_ids) ? (p.member_ids as string[]) : [];
        notice(ids.length ? t.roomRouted.replace("{names}", ids.map((id) => label(id)).join(", ")) : t.roomRoutedAll);
        break;
      }
      case "room.continued":
        // Only the newest capped round can be continued.
        for (const row of rows) if (row.kind === "notice") delete row.continueId;
        notice(t.roomContinued);
        break;
      case "room.stop_requested":
        notice(t.stopRequested);
        break;
      case "room.created":
        notice(t.roomCreated);
        break;
      case "room.renamed":
        notice(t.roomRenamed);
        break;
      case "room.members_changed":
        notice(membersChangedText(p, names));
        break;
      case "room.disbanded":
        notice(t.roomDisbanded);
        break;
      case "authority.lost":
        notice(t.roomAuthorityLost);
        break;
      default:
        break;
    }
  }
  return rows;
}

// ---- Send journal -------------------------------------------------------------------------------

export interface SendIntent {
  eventId: string;
  text: string;
  threadId: string;
  /** Staged with `groups.attachment.upload`; the same manifest goes out on every retry. */
  attachments?: RoomFile[];
  /** Requests that may have posted it. */
  attempts: number;
}

const journalKey = (roomId: string) => `talaria:room-send:${roomId}`;

function readIntent(roomId: string): SendIntent | null | "unreadable" {
  try {
    const value = window.localStorage.getItem(journalKey(roomId));
    if (!value) return null;
    const parsed = JSON.parse(value) as SendIntent;
    return typeof parsed?.eventId === "string" && typeof parsed.text === "string" ? parsed : "unreadable";
  } catch {
    return "unreadable";
  }
}

/** Throws when storage refuses: a message whose intent could not be kept is not sent. */
function writeIntent(roomId: string, intent: SendIntent | null) {
  if (intent) window.localStorage.setItem(journalKey(roomId), JSON.stringify(intent));
  else window.localStorage.removeItem(journalKey(roomId));
}

export async function storedUserEventId(eventId: string): Promise<string> {
  const bytes = new TextEncoder().encode(eventId);
  // Plain HTTP on a LAN address are not a secure context: no crypto.subtle there.
  const digest = globalThis.crypto?.subtle ? new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)) : sha256(bytes);
  return `user:${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const ror = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** SHA-256 by hand (FIPS 180-4), for where crypto.subtle is missing. Must match it byte for byte. */
export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(data.length / 0x20000000));
  view.setUint32(padded.length - 4, (data.length * 8) >>> 0);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + SHA256_K[i] + w[i]) >>> 0;
      const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += k;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, h[i]);
  return out;
}

/** Events by seq, each once, oldest first. */
function mergeEvents(...lists: RoomEvent[][]): RoomEvent[] {
  const bySeq = new Map<number, RoomEvent>();
  for (const list of lists) for (const event of list) if (!bySeq.has(event.seq)) bySeq.set(event.seq, event);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

// ---- One open room ------------------------------------------------------------------------------

export interface RoomSnapshot {
  room: Room | null;
  context: RoomContext | null;
  driver: DriverStatus | null;
  events: RoomEvent[];
  hasEarlier: boolean;
  loading: boolean;
  /** The last read failed; what is shown is the last good read. */
  stale: string | null;
  /** The room is not here any more; final. */
  gone: string | null;
  pending: SendIntent | null;
  journalBroken: boolean;
  sending: boolean;
  /** Discard is checking the log first: Retry must not start meanwhile. */
  discarding: boolean;
  stop: "none" | "requesting" | "requested";
  answering: string[];
  /** Words (and staged files) handed back to the composer, with why. */
  returned: { text: string; attachments?: RoomFile[]; reason?: string } | null;
  notice: string | null;
}

const LIVE_COUNTS = ["queued", "running", "stopping"];

function liveWork(driver: DriverStatus | null): boolean {
  if (!driver) return false;
  if (driver.working || (driver.member_activity?.length ?? 0) > 0) return true;
  if (driver.pending_actions?.some((a) => a.kind === "approval")) return true;
  return LIVE_COUNTS.some((key) => (driver.counts?.[key] ?? 0) > 0);
}

export class RoomConnection {
  state: RoomSnapshot;
  private cursor = 0;
  private epoch: number | null = null;
  private fresh = true;
  private reading = false;
  private again = false;
  private loadingEarlier = false;
  /** Bumped whenever a read throws its events away: an older page loaded before then no longer fits. */
  private generation = 0;
  private timer = 0;
  private hotUntil = 0;
  private closed = false;
  private cancelId: string | null = null;
  private offs: (() => void)[] = [];
  private waiters: (() => void)[] = [];

  constructor(
    readonly roomId: string,
    private readonly onChange: (state: RoomSnapshot) => void,
  ) {
    const saved = readIntent(roomId);
    let pending: SendIntent | null = null;
    let returned: RoomSnapshot["returned"] = null;
    if (saved === "unreadable") {
      pending = null;
    } else if (saved && saved.attempts <= 0) {
      // Nothing left this browser: give the words back.
      returned = { text: saved.text, attachments: saved.attachments };
      try {
        writeIntent(roomId, null);
      } catch {
        // stays; read again next time
      }
    } else {
      pending = saved;
    }
    this.state = {
      room: null,
      context: null,
      driver: null,
      events: [],
      hasEarlier: false,
      loading: true,
      stale: null,
      gone: null,
      pending,
      journalBroken: saved === "unreadable",
      sending: false,
      discarding: false,
      stop: "none",
      answering: [],
      returned,
      notice: null,
    };
  }

  private set(patch: Partial<RoomSnapshot>) {
    this.state = { ...this.state, ...patch };
    if (!this.closed) this.onChange(this.state);
  }

  start() {
    this.offs.push(
      gateway.onEvent((event) => {
        if (event.type !== "groups.changed") return;
        const ids = (event.payload as { room_ids?: string[] } | undefined)?.room_ids;
        if (!ids || ids.length === 0 || ids.includes(this.roomId)) this.wake();
      }),
      gateway.onState((state, reconnected) => {
        if (state === "open" && reconnected) this.wake();
      }),
    );
    // A hidden tab stops polling (schedule) and catches up once when shown.
    const onVisible = () => {
      if (document.visibilityState === "visible") void this.wake();
    };
    document.addEventListener("visibilitychange", onVisible);
    this.offs.push(() => document.removeEventListener("visibilitychange", onVisible));
    this.wake();
  }

  close() {
    this.closed = true;
    window.clearTimeout(this.timer);
    this.offs.forEach((off) => off());
  }

  /** Reads now; a wake during a read queues exactly one more. Resolves when that read ends. */
  wake(): Promise<void> {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      if (this.reading) {
        this.again = true;
        return;
      }
      void this.read();
    });
  }

  private schedule() {
    window.clearTimeout(this.timer);
    // Hidden: groups.changed, a reconnect and the tab coming back still wake it.
    if (this.closed || this.state.gone || document.visibilityState !== "visible") return;
    const hot =
      liveWork(this.state.driver) || !!this.state.pending || this.state.stop !== "none" || Date.now() < this.hotUntil;
    const delay = hot ? 2000 : 15000;
    this.timer = window.setTimeout(() => void this.wake(), delay);
  }

  private async read() {
    this.reading = true;
    const waiters = this.waiters.splice(0);
    try {
      await gateway.connect();
      const state = await gateway.call("groups.state", { room_id: this.roomId, include_disbanded: true }, 30_000);
      const room = state.room as Room;
      const latest = room.latest_seq ?? 0;
      // Only what this read adds; merged into the events as they are when it ends, since "Load older"
      // may have changed them meanwhile. A reset replaces them instead.
      let events: RoomEvent[] = [];
      let reset = false;
      // Where this read stands, kept beside the events it gathered and written back with them when
      // it ends: a read that fails after some pages must not leave the cursor past events it dropped.
      let cursor = this.cursor;
      let fresh = this.fresh;
      const epoch = room.authority_epoch;
      if ((this.epoch !== null && epoch !== this.epoch) || latest < cursor) {
        reset = true;
        this.generation++;
        cursor = 0;
        fresh = true;
      }
      // Set only when this read starts the list over; otherwise "Load older" owns it, and writing back
      // the value from the start of the read would undo a hasEarlier: false it set meanwhile.
      let hasEarlier: boolean | undefined;
      if (fresh) {
        // A room never read here starts at its last 300 events.
        cursor = Math.max(0, latest - 300);
        hasEarlier = cursor > 0;
        fresh = false;
      }
      let moved = false;
      let restarted = false;
      while (latest > cursor) {
        let page;
        try {
          page = await gateway.call(
            "groups.log",
            { room_id: this.roomId, since_seq: cursor, limit: 200, include_disbanded: true },
            30_000,
          );
        } catch (e) {
          if (refusalReason(e) === "invalid_params" && cursor > 0 && !restarted) {
            restarted = true;
            events = [];
            reset = true;
            this.generation++;
            cursor = 0;
            hasEarlier = false;
            continue;
          }
          throw e;
        }
        const added = ((page.events ?? []) as RoomEvent[]).filter((e) => e.seq > cursor).sort((a, b) => a.seq - b.seq);
        const gap = added.some((e, i) => e.seq !== (i === 0 ? cursor + 1 : added[i - 1].seq + 1));
        if ((gap && !restarted) || (page.has_more && added.length === 0)) {
          if (restarted) break;
          restarted = true;
          events = [];
          reset = true;
          this.generation++;
          cursor = 0;
          hasEarlier = false;
          continue;
        }
        if (added.length === 0) break;
        events = [...events, ...added];
        cursor = added[added.length - 1].seq;
        moved = true;
        if (!page.has_more) break;
      }
      if (reset) {
        // Again at commit: a "Load older" that started after the reset began read the old list.
        this.generation++;
      } else {
        events = mergeEvents(this.state.events, events);
      }
      const driver = room.disbanded_at ? null : ((state.driver_status ?? null) as DriverStatus | null);
      const patch: Partial<RoomSnapshot> = {
        room,
        context: (state.context ?? null) as RoomContext | null,
        driver,
        events,
        ...(hasEarlier === undefined ? {} : { hasEarlier }),
        loading: false,
        stale: null,
      };
      // The message we could not confirm may be in the log: then it was posted.
      const pending = this.state.pending;
      if (pending && pending.attempts > 0) {
        try {
          const id = await storedUserEventId(pending.eventId);
          if (events.some((e) => e.event_id === id)) {
            this.clearIntent();
            patch.pending = null;
          }
        } catch {
          // Not knowing must not stop the room updating: it stays "not confirmed" for now.
        }
      }
      if (this.state.stop === "requested" && !liveWork(driver)) patch.stop = "none";
      if (moved || liveWork(driver)) this.hotUntil = Date.now() + 15_000;
      this.cursor = cursor;
      this.fresh = fresh;
      this.epoch = epoch;
      this.set(patch);
    } catch (e) {
      const reason = refusalReason(e);
      if (reason === "permission_denied" || reason === "not_found" || reason === "room_history_expired") {
        this.set({ gone: roomError(e), loading: false });
      } else {
        this.set({ stale: roomError(e), loading: false });
      }
    } finally {
      this.reading = false;
      waiters.forEach((resolve) => resolve());
      if (this.again) {
        this.again = false;
        void this.read();
      } else {
        this.schedule();
      }
    }
  }

  private clearIntent() {
    try {
      writeIntent(this.roomId, null);
    } catch {
      // The next read finds it in the log again.
    }
  }

  async loadEarlier() {
    // A second click while a page is on its way would add the same page twice.
    if (this.loadingEarlier) return;
    const first = this.state.events[0]?.seq;
    if (!first || first <= 1) return this.set({ hasEarlier: false });
    const since = Math.max(0, first - 1 - 200);
    const generation = this.generation;
    this.loadingEarlier = true;
    try {
      let cursor = since;
      const earlier: RoomEvent[] = [];
      for (;;) {
        const page = await gateway.call(
          "groups.log",
          { room_id: this.roomId, since_seq: cursor, limit: 200, include_disbanded: true },
          30_000,
        );
        const kept = ((page.events ?? []) as RoomEvent[]).filter((e) => e.seq > cursor && e.seq < first);
        earlier.push(...kept);
        if (kept.length === 0 || !page.has_more || kept[kept.length - 1].seq >= first - 1) break;
        cursor = kept[kept.length - 1].seq;
      }
      // The log was reset meanwhile: these belong to the events that were thrown away.
      if (this.generation !== generation || this.state.events[0]?.seq !== first) return;
      this.set({ events: mergeEvents(earlier, this.state.events), hasEarlier: since > 0 });
    } catch (e) {
      this.set({ notice: roomError(e) });
    } finally {
      this.loadingEarlier = false;
    }
  }

  async send(text: string, threadId?: string, attachments: RoomFile[] = []) {
    const words = text.trim();
    if ((!words && !attachments.length) || this.state.pending || this.state.sending) return;
    const eventId = uuid();
    const intent: SendIntent = {
      eventId,
      text: words,
      threadId: threadId ?? eventId,
      attempts: 0,
      ...(attachments.length ? { attachments } : {}),
    };
    try {
      writeIntent(this.roomId, intent);
    } catch {
      return this.set({ returned: { text: words, attachments, reason: t.roomJournalFailed } });
    }
    await this.post(intent);
  }

  retrySend() {
    const intent = this.state.pending;
    if (intent && !this.state.sending && !this.state.discarding) void this.post(intent);
  }

  private async post(base: SendIntent) {
    const intent = { ...base, attempts: base.attempts + 1 };
    try {
      writeIntent(this.roomId, intent);
    } catch {
      return this.set({ returned: { text: intent.text, attachments: intent.attachments, reason: t.roomJournalFailed } });
    }
    this.set({ pending: intent, sending: true });
    try {
      const reply = await gateway.call(
        "groups.send",
        {
          room_id: this.roomId,
          event_id: intent.eventId,
          payload: {
            text: intent.text,
            thread_id: intent.threadId,
            ...(intent.attachments?.length ? { attachments: intent.attachments } : {}),
          },
        },
        30_000,
      );
      if (reply?.client_event_id === intent.eventId && reply?.accepted !== false) {
        this.clearIntent();
        this.set({ pending: null });
      }
    } catch (e) {
      if (admittedNothing(e)) {
        // That request posted nothing.
        const left = { ...intent, attempts: intent.attempts - 1 };
        if (left.attempts <= 0) {
          this.clearIntent();
          this.set({ pending: null, returned: { text: intent.text, attachments: intent.attachments, reason: roomError(e) } });
        } else {
          try {
            writeIntent(this.roomId, left);
          } catch {
            // keep the higher count: it only makes Retry more careful
          }
          this.set({ pending: left, notice: roomError(e) });
        }
      }
      // Anything else may have posted: it stays as "not confirmed" until the log shows it or the user decides.
    } finally {
      this.hotUntil = Date.now() + 15_000;
      this.set({ sending: false });
      void this.wake();
    }
  }

  async discardSend() {
    const intent = this.state.pending;
    if (!intent || this.state.sending || this.state.discarding) return;
    this.set({ discarding: true });
    try {
      await this.wake();
    } finally {
      this.set({ discarding: false });
    }
    // Posted after all, or sent again meanwhile: discarding now could send it twice.
    const now = this.state.pending;
    if (!now || this.state.sending || now.eventId !== intent.eventId || now.attempts !== intent.attempts) return;
    this.clearIntent();
    this.set({ pending: null, returned: { text: intent.text, attachments: intent.attachments, reason: t.roomDiscarded } });
  }

  discardBroken() {
    this.clearIntent();
    this.set({ journalBroken: false });
  }

  takeReturned() {
    this.set({ returned: null });
  }

  clearNotice() {
    this.set({ notice: null });
  }

  async stop() {
    if (this.state.stop === "requesting") return;
    this.cancelId ??= uuid();
    this.set({ stop: "requesting" });
    try {
      await gateway.call("groups.stop", { room_id: this.roomId, cancel_id: this.cancelId }, 30_000);
      this.cancelId = null;
      this.set({ stop: "requested" });
    } catch (e) {
      this.set({ stop: "none", notice: roomError(e) });
    } finally {
      this.hotUntil = Date.now() + 15_000;
      void this.wake();
    }
  }

  async approve(action: PendingAction, choice: string) {
    const key = `${action.task_id}:${action.request_id ?? action.approval?.request_id}`;
    if (this.state.answering.includes(key)) return;
    this.set({ answering: [...this.state.answering, key] });
    try {
      await gateway.call(
        "groups.approve",
        {
          room_id: this.roomId,
          member_id: action.member_id,
          task_id: action.task_id,
          execution_generation: action.execution_generation,
          choice,
          request_id: action.request_id ?? action.approval?.request_id,
        },
        30_000,
      );
    } catch (e) {
      // Somebody else answered, or it timed out: the next read drops the card.
      if (refusalReason(e) !== "room approval is no longer pending") this.set({ notice: roomError(e) });
    } finally {
      this.set({ answering: this.state.answering.filter((k) => k !== key) });
      void this.wake();
    }
  }

  /** Each call is its own idempotent change; `event_id` makes a retried request land once. */
  async rename(name: string) {
    await gateway.call("groups.rename", { room_id: this.roomId, event_id: uuid(), name: name.trim().slice(0, 200) }, 30_000);
    void this.wake();
  }

  /**
   * Replaces the roster with `members`, the whole of it. `eventId` is the caller's, the same on a
   * retry of the same change. A refusal is thrown; the room is read again either way, so one that
   * changed meanwhile shows its new revision and members.
   */
  async updateMembers(members: Member[], eventId: string, expectedRevision: number) {
    try {
      await gateway.call(
        "groups.members.update",
        { room_id: this.roomId, event_id: eventId, expected_revision: expectedRevision, members },
        30_000,
      );
    } finally {
      void this.wake();
    }
  }

  async setContext(context: { purpose: string; notes: string; routing?: string; lead_member_id?: string }) {
    await gateway.call(
      "groups.context",
      {
        room_id: this.roomId,
        event_id: uuid(),
        purpose: context.purpose,
        notes: context.notes,
        ...(context.routing ? { routing: context.routing } : {}),
        ...(context.routing === "lead" && context.lead_member_id ? { lead_member_id: context.lead_member_id } : {}),
      },
      30_000,
    );
    void this.wake();
  }

  /** Retry or discard a member turn that ended without a known outcome. Never automatic. */
  async settle(action: PendingAction, how: "retry" | "discard") {
    try {
      await gateway.call(
        how === "retry" ? "groups.retry" : "groups.discard",
        {
          room_id: this.roomId,
          member_id: action.member_id,
          task_id: action.task_id,
          execution_generation: action.execution_generation,
        },
        30_000,
      );
    } catch (e) {
      this.set({ notice: roomError(e) });
    } finally {
      this.hotUntil = Date.now() + 15_000;
      void this.wake();
    }
  }

  async continueDiscussion(discussionEventId: string) {
    try {
      await gateway.call("groups.continue", { room_id: this.roomId, discussion_event_id: discussionEventId }, 30_000);
    } catch (e) {
      this.set({ notice: roomError(e) });
    } finally {
      this.hotUntil = Date.now() + 15_000;
      void this.wake();
    }
  }

  /** Stages one file for the next send. 15 MB at most, as the server allows. */
  async upload(file: File): Promise<RoomFile> {
    const data = await fileBase64(file);
    const kind = file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "pdf" : "file";
    const mime = file.type || "application/octet-stream";
    const reply = await gateway.call(
      "groups.attachment.upload",
      { room_id: this.roomId, upload_id: uuid(), kind, name: file.name.slice(0, 255), mime, data_base64: data },
      120_000,
    );
    return { attachment_id: reply.attachment_id, kind: reply.kind, name: reply.name, size: reply.size, mime: reply.mime };
  }

  async download(eventId: string, file: RoomFile): Promise<Blob> {
    const reply = await gateway.call(
      "groups.attachment.download",
      { room_id: this.roomId, event_id: eventId, attachment_id: file.attachment_id },
      120_000,
    );
    const bytes = Uint8Array.from(atob(String(reply.data_base64 ?? "")), (c) => c.charCodeAt(0));
    // Served as a download, never rendered: the type is not trusted.
    return new Blob([bytes], { type: "application/octet-stream" });
  }

  /** Ends the room for every client. Only a tombstone for this room counts as done. */
  async disband(): Promise<void> {
    const reply = await gateway.call("groups.disband", { room_id: this.roomId, cancel_id: uuid() }, 60_000);
    const tomb = reply?.tombstone;
    if (tomb?.room_id !== this.roomId || typeof tomb?.disbanded_at !== "number") throw new Error(t.failed);
    void this.wake();
  }
}

export function useRoom(roomId: string | null) {
  const [state, setState] = useState<RoomSnapshot | null>(null);
  const connection = useRef<RoomConnection | null>(null);
  useEffect(() => {
    if (!roomId) {
      setState(null);
      return;
    }
    const conn = new RoomConnection(roomId, setState);
    connection.current = conn;
    setState(conn.state);
    conn.start();
    return () => {
      conn.close();
      if (connection.current === conn) connection.current = null;
    };
  }, [roomId]);
  return { state, conn: connection.current };
}

// ---- The room list --------------------------------------------------------------------------------

export interface RoomsState {
  /** null: the server has no group chats (or has not said yet). */
  caps: Capabilities | null;
  unsupported: boolean;
  rooms: Room[] | null;
  error: string | null;
  refresh: () => void;
  /** Asks again which bots can be seated: a bot was made or deleted. */
  recheck: () => void;
}

// `groups.capabilities` is asked once per connection, and again when the bots change (`recheck`).
let capsAsked: Promise<Capabilities> | null = null;
let capsWatched = false;

function readCapabilities(): Promise<Capabilities> {
  if (!capsWatched) {
    capsWatched = true;
    // A new socket may be a restarted (upgraded) gateway.
    gateway.onState((state, reconnected) => {
      if (state !== "open" || reconnected) capsAsked = null;
    });
  }
  if (!capsAsked) {
    const asking: Promise<Capabilities> = gateway.call("groups.capabilities", {}, 30_000).then((reply) => ({
      driver: reply?.driver === true,
      methods: new Set<string>(reply?.methods ?? []),
      seatable: (reply?.seatable_profiles ?? []) as string[],
    }));
    capsAsked = asking;
    // A failure is not kept, except "no such method", which holds for the whole connection too.
    asking.catch((e) => {
      if (capsAsked === asking && !(e instanceof RpcError && e.code === -32601)) capsAsked = null;
    });
  }
  return capsAsked;
}

export function useRooms(visible: boolean): RoomsState {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const again = useRef(false);

  const refresh: () => Promise<void> = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      await gateway.connect();
      try {
        const next = await readCapabilities();
        // The same answer keeps its object, so the screens using it do not re-render.
        setCaps((prev) => (prev && sameCaps(prev, next) ? prev : next));
      } catch (e) {
        if (e instanceof RpcError && e.code === -32601) {
          setUnsupported(true);
          return;
        }
        throw e;
      }
      const all: Room[] = [];
      let offset: number | null = 0;
      while (offset !== null) {
        const page: { rooms?: Room[]; next_offset?: number | null } = await gateway.call("groups.list", { limit: 100, offset }, 30_000);
        all.push(...((page?.rooms ?? []) as Room[]));
        offset = typeof page?.next_offset === "number" && page.next_offset > offset ? page.next_offset : null;
      }
      const next = all.filter((room) => !room.disbanded_at);
      setRooms((prev) => (prev && sameJson(prev, next) ? prev : next));
      setError(null);
    } catch (e) {
      // A failure here must not fail the bots: it only changes this section.
      setError(roomError(e));
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }, []);

  const recheck = useCallback(() => {
    capsAsked = null;
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!visible) return;
    refresh();
    let settle = 0;
    const offEvent = gateway.onEvent((event) => {
      if (event.type !== "groups.changed") return;
      window.clearTimeout(settle);
      settle = window.setTimeout(refresh, 1000);
    });
    const offState = gateway.onState((state, reconnected) => {
      if (state === "open" && reconnected) refresh();
    });
    // The events above carry changes; this only covers a missed one, and not while hidden.
    const timer = window.setInterval(() => document.visibilityState === "visible" && refresh(), 30_000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      offEvent();
      offState();
      window.clearInterval(timer);
      window.clearTimeout(settle);
    };
  }, [visible, refresh]);

  return { caps, unsupported, rooms, error, refresh, recheck };
}

const sameCaps = (a: Capabilities, b: Capabilities) =>
  a.driver === b.driver && sameSet(a.methods, b.methods) && sameJson(a.seatable, b.seatable);

/** Local members only: member id, profile and handle are all the profile name. */
export async function createRoom(roomId: string, name: string, members: { profile: string; title?: string }[]): Promise<Room> {
  const reply = await gateway.call(
    "groups.create",
    {
      room_id: roomId,
      name,
      members: members.map((m) => ({
        member_id: m.profile,
        profile: m.profile,
        handle: m.profile,
        ...(m.title && m.title !== m.profile ? { display_name: m.title } : {}),
        target: { kind: "local", profile: m.profile },
      })),
    },
    60_000,
  );
  return reply.room as Room;
}

async function fileBase64(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(",") + 1);
}

export const ROOM_FILE_MAX = 15 * 1024 * 1024;
export const ROOM_FILES_TOTAL = 25 * 1024 * 1024;
