import { Outboxes, type Outbox, type Unconfirmed, type Unsent, type Waiting } from "./outboxes";
export type { Unsent, Waiting } from "./outboxes";
import { useDrafts } from "./useDrafts";
// Everything about the open chat: history, the live reply, sending, prompts from the server,
// model and usage. Protocol: hermes-talaria docs/api/02-chat-streaming.md and
// docs/features/chat-controls.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { loadMessages, PAGE_SIZE, type MessageRow, type Reaction } from "./api";
import { base64Of, type Pending } from "./attachments";
import { isCommand, parseCatalog, routeCommand, type Catalog } from "./commands";
import { ConnectionLost, Gateway, RpcError, type ConnectionState, type GatewayEvent, type ServerRequest } from "./gateway";
import { BotChatUnsure, resolveBotChat, type Bot } from "./bots";
import { Flight } from "./flight";
import { resumeSettingsReady, admittedSubmissions, afterRelease, afterReplay, answeredGeneration, askReplay, HeldFrames, interruptParams, mayRelease, mergeRequests, newestRow, overlayLive, placeKept, queueAction, readOpenRequests, readServerQueue, Recovery, recoveryVerdict, redirectOutcome, rejoinLive, rejoinTarget, ReplayCursor, routeMessage, settleLive, stillAsked, storedSince, unstoredSame, withStartedPrompt, type RecoveryJob, type Sent, type SentMark, type ServerQueue } from "./chatFlow";
import { ownChatOf, readLastChat, saveLastChat } from "./lastChat";
import { addLocalUser, applyEvent, applyEvents, BATCHED_EVENTS, emptyLive, type LiveState } from "./live";
import { recentReply, ReplyPrefixes, restoreReply } from "./replyRecovery";
import { chatProfile, selectedProfile, session, setChatProfile } from "./sdk";
import { recordNotice, type NoticeKind } from "./noticeLog";
import { editAllowed, readRewindSnapshot, reasonOf, rewindMatches, rewindRefusal, turnsFrom, withRestoredTurn } from "./rewind";
import { notify } from "./notify";
import { t } from "./strings";
import { branchSeeds, buildTranscript, type Attachment, type Item, type UserItem } from "./transcript";
import { uploadForChat } from "./hostUploads";
import { formatSize, httpStatus, message, uuid } from "./util";

// One socket for the whole tab, kept for as long as the page is open.
export const gateway = new Gateway();

export interface Usage {
  input?: number;
  output?: number;
  reasoning?: number;
  total?: number;
  calls?: number;
  context_used?: number;
  context_max?: number;
  context_percent?: number;
  context_estimated?: boolean;
  compressions?: number;
  cache_hit_pct?: number;
  avg_tps?: number;
  model?: string;
}

export interface SessionInfo {
  model?: string;
  provider?: string;
  reasoning_effort?: string;
  service_tier?: string | null;
  fast?: boolean;
  title?: string;
  cwd?: string;
  branch?: string;
}

/** An item kept beside the stored transcript (command output, background agents), placed after `after`. */
interface Extra {
  item: Item;
  after: string | null;
  /** A stored row this item already shows: the row is left out and the item stands in its place. */
  covers?: string;
}

let localCounter = 0;
const localKey = (prefix: string) => `${prefix}x${localCounter++}`;

const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";

/**
 * A call about a chat. The gateway keeps every profile's chats behind one socket, so each call names
 * the profile the chat belongs to, the one its create or resume named.
 */
function chatCall<T = any>(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<T> {
  return gateway.call<T>(method, { profile: chatProfile(), ...params }, timeoutMs);
}

/**
 * `chatCall` for work of several steps: the profile is read once, when the work starts, so a step
 * that runs after another bot's chat was opened still names the chat it began in.
 */
function chatCallsFor(profile = chatProfile()): typeof chatCall {
  return (method, params, timeoutMs) => gateway.call(method, { profile, ...params }, timeoutMs);
}

/**
 * Told of each `session.resume` sent outside the chat's own attach (a model change, a compression,
 * an edit): Hermes makes the socket a viewer of the chat with it too.
 */
let resumeSeen: (snapshot: unknown) => void = () => {};

/**
 * A change to a stored chat (its model, a compression). The gateway takes it only for the state the
 * caller last saw: both fences are read from one snapshot, and a conflict goes back to the caller.
 */
async function mutateSession(id: string, operation: string, payload: Record<string, unknown>, timeoutMs = 60_000) {
  const call = chatCallsFor();
  const snapshot = await call("session.resume", { session_id: id, omit_messages: true }, 60_000);
  resumeSeen(snapshot);
  if (!isNumber(snapshot?.revision) || !isNumber(snapshot?.execution_generation)) throw new Error("The gateway did not describe this chat");
  return call(
    "session.mutate",
    {
      session_id: id,
      expected_revision: snapshot.revision,
      expected_generation: snapshot.execution_generation,
      request_id: uuid(),
      operation,
      payload,
    },
    timeoutMs,
  );
}

/**
 * An approval or a question the gateway is waiting on, as the card for it reads one. It is answered
 * by its `prompt_id` for the turn (`generation`) that asked: never for another turn.
 */
export function promptRequest(payload: Record<string, any>, eventGeneration?: number): ServerRequest | null {
  const id = payload.prompt_id;
  const generation = isNumber(payload.execution_generation) ? payload.execution_generation : eventGeneration;
  if (!isString(id) || !id || !isNumber(generation)) return null;
  const choices = Array.isArray(payload.choices) ? payload.choices.filter(isString) : [];
  if (payload.kind === "approval") {
    return { id, method: "approval", params: { prompt_id: id, generation, command: payload.command, description: payload.description, choices } };
  }
  if (payload.kind === "clarify") {
    const question = { qid: id, question: isString(payload.question) ? payload.question : "", choices: choices.length ? choices : null, multi_select: payload.multi_select === true };
    return { id, method: "clarify", params: { prompt_id: id, generation, questions: [question] } };
  }
  return null;
}

/** Events about the gateway or another chat, handled whatever is open: never held for a resume. */
const BROADCASTS = new Set(["sessions.changed", "skills.changed", "approval.cancelled", "session.reclaimed"]);

/** After the tab was hidden longer than this, the chat list is read again when it shows. */
const LIST_AFTER_HIDDEN_MS = 30_000;

/** Waits before each look for a timed-out prompt in stored history: at once, then at ~5 s and ~15 s. */
const RECHECK_AFTER_TIMEOUT_MS = [0, 5_000, 10_000];

/** The word for a stored or announced tier: `priority` is fast, blank or "off" is normal. */
export function speedWord(raw: string | null | undefined): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (["", "normal", "default", "standard", "off", "none"].includes(value)) return "normal";
  if (["fast", "priority", "on"].includes(value)) return "fast";
  if (["ultra", "ultrafast"].includes(value)) return "ultrafast";
  return value;
}

export function useChat(onListChanged: () => void) {
  const { hasNewDraft, current: composer, selected, setSelected: selectDraft, draft, pending, setDraft, setPending, input, draftIds } = useDrafts();
  const [history, setHistory] = useState<Item[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [live, setLive] = useState<LiveState>(emptyLive);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [loading, setLoading] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [compressing, setCompressing] = useState(false);
  /** A message is being taken back (edit): nothing else may change the chat meanwhile. */
  const [rewinding, setRewinding] = useState(false);
  const [requests, setRequests] = useState<ServerRequest[]>([]);
  /** The open chat's turn counter: calls that act on the running turn name it, so they never reach another. */
  const generation = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [connection, setConnection] = useState<ConnectionState>(gateway.state);
  const [info, setInfo] = useState<SessionInfo>({});
  /** The chat's full settings have arrived (not only a lazy resume's partial ones). */
  const [infoComplete, setInfoComplete] = useState(false);
  const [applying, setApplying] = useState<"reasoning" | "speed" | "model" | null>(null);
  const [settingError, setSettingError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  // Tab-local only. The composer key includes the agent and follows session.create.
  const [boxes] = useState(() => new Outboxes());
  const [, repaint] = useState(0);
  const currentBox = useCallback(() => boxes.at(composer.current.key), [boxes]);
  const changed = useCallback(() => repaint(n => n + 1), []);
  const setSelected = useCallback((id: string | null, created = false) => {
    const old = composer.current.key;
    selectDraft(id, created);
    boxes.select(old, composer.current.key, created);
    changed();
  }, [selectDraft, boxes, changed]);
  const { waiting, held: waitingHeld, unsent: undelivered } = currentBox();
  const unsent = undelivered[0];
  const setUnsentItem = useCallback((item: Unsent | null) => {
    const box = currentBox();
    box.unsent = item ? [...box.unsent, item] : box.unsent.slice(1);
    changed();
  }, [currentBox, changed]);
  const setWaiting = useCallback((value: Waiting[] | ((rows: Waiting[]) => Waiting[])) => {
    const box = currentBox();
    box.waiting = typeof value === "function" ? value(box.waiting) : value;
    if (!box.waiting.length) box.held = false;
    changed();
  }, [currentBox, changed]);
  const setWaitingHeld = useCallback((held: boolean) => {
    currentBox().held = held;
    changed();
  }, [currentBox, changed]);
  const pendingCounts = boxes.counts();
  const [serverQueue, setServerQueue] = useState<ServerQueue>({ pending: [] });
  const queueRef = useRef(serverQueue);
  const admitted = useRef(new Set<string>());
  const [actingOnQueue, setActingOnQueue] = useState(false);
  const lostInput = serverQueue.pending.find((input) => input.status === "unknown");
  const [title, setTitle] = useState<string | null>(null);
  const titleRef = useRef<string | null>(null);
  const pendingModel = useRef<{ reasoning?: string; speed?: string }>({});
  titleRef.current = title;
  /** The bot whose own Bot Chat is open. Another chat in a bot's profile (a new topic, a branch, a job's run) is not one. */
  const [bot, setBot] = useState<string | null>(null);
  /** The bot in whose profile the open chat lives, its Bot Chat or not; null for the picked profile's chats. */
  const [ofBot, setOfBot] = useState<string | null>(null);
  const botRef = useRef<string | null>(null);
  const ownRef = useRef(false);

  const runtimeId = useRef<string | null>(null);
  const storedId = useRef<string | null>(null);
  const openToken = useRef(0);
  // Cards leave the screen optimistically. Keep the composer paused until the last RPC
  // finishes and a second tap cannot hit Stop. Legacy response frames have no RPC reply.
  const [answering, setAnswering] = useState(0);
  const [settling, setSettling] = useState(false);
  const asked = requests.length > 0 || answering > 0;
  useEffect(() => {
    if (asked) {
      setSettling(true);
      return;
    }
    if (!settling || connection !== "open") return;
    const timer = window.setTimeout(() => setSettling(false), 500);
    return () => window.clearTimeout(timer);
  }, [asked, settling, connection]);
  const composerPaused = asked || settling;
  const stopGuard = useRef({ paused: false, prompt: "" });
  stopGuard.current = { paused: composerPaused, prompt: requests[0]?.id ?? "" };
  const trackAnswer = useCallback((work: Promise<unknown>) => {
    const token = openToken.current;
    setAnswering((count) => count + 1);
    void work.finally(() => {
      if (openToken.current === token) setAnswering((count) => count - 1);
    });
  }, []);
  /** Notes, for the notification panel, that the open chat was answered or asks something. Refs only: safe from any effect. */
  const noteOpenChat = (kind: NoticeKind) => {
    const own = ownRef.current ? botRef.current : null;
    if (own) recordNotice({ kind, where: "bot", title: own, profile: own, id: own });
    else if (storedId.current) recordNotice({ kind, where: "chat", title: titleRef.current ?? "", profile: chatProfile() ?? "default", id: storedId.current });
  };
  /** Making or attaching the chat's session, shared by everything that needs one while it is under way. */
  const starting = useRef(new Flight<string>()).current;
  /** The message on its way to the gateway, from its uploads to the gateway taking the prompt. */
  const sending = useRef<Promise<unknown> | null>(null);
  const rows = useRef(new Map<number, MessageRow>());
  /** A message whose prompt.submit lost its answer to a dropped connection: sent or not is unknown. */
  const uncertain = useRef<Unconfirmed | null>(null);
  /** The messages this page sent to the open chat, newest last: a reload that began before one must not take its bubble away. */
  const sentLog = useRef<Sent[]>([]);
  /**
   * Reads the open chat again when a read or an attach failed, or the socket came back: one at a
   * time, with growing waits between failed tries while the socket is open (chatFlow.ts `Recovery`).
   * The jobs are read through a ref, so the latest callbacks run.
   */
  const recoveryJobs = useRef<(job: RecoveryJob) => Promise<void>>(async () => {});
  const recovery = useRef<Recovery | null>(null);
  recovery.current ??= new Recovery((job) => recoveryJobs.current(job), () => gateway.state === "open");
  /** The open chat's event numbering: each frame is applied once, replayed, caught up or live (chatFlow.ts `ReplayCursor`). */
  const replayCursor = useRef(new ReplayCursor()).current;
  const prefixes = useRef(new ReplyPrefixes()).current;
  /**
   * The socket's handler for the open chat's events, which a replay goes through as well. A replayed
   * frame (`replayed`) changes the transcript only: it neither settles, nor says whether a reply runs
   * (the resume after it does), nor notifies; approvals and questions it brings are noted in `asks`.
   */
  const chatEvent = useRef<(event: GatewayEvent, replayed?: { asks: ServerRequest[] }) => void>(() => {});
  /** Frames that come while a resume is awaited for a chat whose id is not known yet (chatFlow.ts `HeldFrames`). */
  const heldFrames = useRef(new HeldFrames()).current;
  /** The chats this socket is a viewer of: a resume of one of them may still have frames queued behind its answer. */
  const viewing = useRef(new Set<string>()).current;
  /** Every message.complete is followed by one session.info {running:false} that may come late. */
  const staleInfo = useRef(0);
  const runningRef = useRef(false);
  const infoWaiters = useRef<(() => void)[]>([]);
  const infoSeen = useRef(false);
  const historyRef = useRef<Item[]>([]);
  historyRef.current = history;
  const liveRef = useRef(live);
  liveRef.current = live;
  runningRef.current = running;

  const markRunning = useCallback((value: boolean) => {
    runningRef.current = value;
    // A probe of a silent socket waits once more while a reply runs (gateway.ts `wake`).
    gateway.working = value;
    setRunning(value);
    if (!value) setStopping(false);
  }, []);

  // The list's refresh can change identity; reading it through a ref keeps every callback that
  // calls it (and the socket listeners) stable, so transcript rows are not redrawn for it.
  const onListRef = useRef(onListChanged);
  onListRef.current = onListChanged;
  const listChanged = useCallback(() => onListRef.current(), []);

  // ---- Batched live text --------------------------------------------------------------------

  // Text deltas come many times a second: gather them and draw once a frame. Anything else that
  // touches the live state goes through updateLive, which draws the gathered ones first, so
  // events are always applied in the order they came.
  const deltaQueue = useRef<GatewayEvent[]>([]);
  const deltaFlush = useRef<{ frame: number | null; timer: number | null }>({ frame: null, timer: null });

  const cancelDeltaFlush = useCallback(() => {
    const pending = deltaFlush.current;
    if (pending.frame !== null) cancelAnimationFrame(pending.frame);
    if (pending.timer !== null) window.clearTimeout(pending.timer);
    pending.frame = null;
    pending.timer = null;
  }, []);

  const flushDeltas = useCallback(() => {
    cancelDeltaFlush();
    const queued = deltaQueue.current;
    if (queued.length === 0) return;
    deltaQueue.current = [];
    setLive((prev) => applyEvents(prev, queued));
  }, [cancelDeltaFlush]);

  const queueDelta = useCallback(
    (event: GatewayEvent) => {
      deltaQueue.current.push(event);
      const pending = deltaFlush.current;
      if (pending.frame !== null || pending.timer !== null) return;
      // A hidden tab gets no animation frames: a short timer keeps the text current there.
      if (document.hidden) pending.timer = window.setTimeout(flushDeltas, 100);
      else pending.frame = requestAnimationFrame(flushDeltas);
    },
    [flushDeltas],
  );

  const updateLive = useCallback(
    (update: (prev: LiveState) => LiveState) => {
      flushDeltas();
      setLive(update);
    },
    [flushDeltas],
  );

  // ---- History ------------------------------------------------------------------------------

  const rebuild = useCallback(() => {
    const built = buildTranscript([...rows.current.values()]);
    // Read before the next render by settle(), which places kept live items after the last row.
    historyRef.current = built;
    setHistory(built);
  }, []);

  /** Reloads the newest page and lays it over what is held, as the Android app does. */
  const reloadNewest = useCallback(async (id: string) => {
    const token = openToken.current;
    const page = await loadMessages(id, 0);
    if (token !== openToken.current) return false;
    storedId.current = page.sessionId;
    const held = rows.current;
    if (!page.messages.some((row) => held.has(row.id))) held.clear();
    if (page.messages.length > 0) {
      // A queued prompt's row is rewritten under a new id: drop held rows the page no longer has.
      const oldest = Math.min(...page.messages.map((row) => row.id));
      const ids = new Set(page.messages.map((row) => row.id));
      for (const id of [...held.keys()]) if (id >= oldest && !ids.has(id)) held.delete(id);
    }
    for (const row of page.messages) held.set(row.id, row);
    if (held.size === page.messages.length) setHasOlder(page.messages.length >= PAGE_SIZE);
    rebuild();
    setHistoryReady(true);
    return true;
  }, [rebuild]);

  const loadOlder = useCallback(async () => {
    const id = storedId.current;
    if (!id || loadingOlder) return;
    const token = openToken.current;
    setLoadingOlder(true);
    try {
      const page = await loadMessages(id, rows.current.size);
      if (token !== openToken.current) return;
      const before = rows.current.size;
      for (const row of page.messages) rows.current.set(row.id, row);
      setHasOlder(page.messages.length >= PAGE_SIZE && rows.current.size > before);
      rebuild();
    } catch (e) {
      if (token === openToken.current) setError(message(e));
    } finally {
      if (token === openToken.current) setLoadingOlder(false);
    }
  }, [loadingOlder, rebuild]);

  /**
   * The live overlay of replies that ended goes once the stored rows have it; background agents and
   * outputs stay. A read that fails throws, and `settle` leaves it to recovery to try again.
   */
  const settleOnce = useCallback(async () => {
    flushDeltas();
    const id = storedId.current;
    if (!id) return;
    const token = openToken.current;
    if (!(await reloadNewest(id))) return;
    if (token !== openToken.current) return;
    settleOverlay();
  }, [flushDeltas, reloadNewest]);

  /**
   * The overlay once the rows were read again: what replies that ended left in it goes, and what
   * came after stays, however late this runs (chatFlow.ts `settleLive`). Sub-agent cards and
   * failures are not stored rows, so a reload would make them vanish: they are kept beside the rows,
   * a failure in place of the newest failed row whose words it holds (`placeKept`).
   */
  function settleOverlay() {
    flushDeltas();
    setLive((prev) => {
      const { live: next, kept } = settleLive(prev, historyRef.current, sentLog.current);
      if (kept.length) {
        setExtras((list) => {
          const rest = list.filter((e) => !kept.some((k) => k.key === e.item.key));
          const taken = new Set(rest.flatMap((e) => (e.covers ? [e.covers] : [])));
          const places = placeKept(historyRef.current, kept, taken);
          return [...rest, ...kept.map((item, i): Extra => ({ item, after: places[i].after, ...(places[i].covers ? { covers: places[i].covers } : {}) }))];
        });
      }
      return next;
    });
  }

  const settle = useCallback(async () => {
    try {
      await settleOnce();
    } catch {
      recovery.current!.request("settle");
    }
  }, [settleOnce]);

  const applyQueue = useCallback((value: Record<string, unknown>, reset = false) => {
    if (!gateway.sessionAuthority) return;
    // A resume may be followed by a newer, empty session.info before the history read finishes.
    for (const id of admittedSubmissions(value)) admitted.current.add(id);
    const next = readServerQueue(reset ? { pending: [] } : queueRef.current, value);
    queueRef.current = next;
    setServerQueue(next);
  }, []);

  // ---- Attaching ----------------------------------------------------------------------------

  const applyInfo = useCallback((value: Record<string, unknown> | undefined) => {
    if (!value) return;
    setInfo((prev) => ({
      ...prev,
      ...(isString(value.model) ? { model: value.model } : {}),
      ...(isString(value.provider) ? { provider: value.provider } : {}),
      ...(isString(value.reasoning_effort) ? { reasoning_effort: value.reasoning_effort } : {}),
      ...("service_tier" in value ? { service_tier: (value.service_tier as string | null) ?? null } : {}),
      ...(typeof value.fast === "boolean" ? { fast: value.fast } : {}),
      ...(isString(value.cwd) ? { cwd: value.cwd } : {}),
      ...(isString(value.branch) ? { branch: value.branch } : {}),
    }));
    if (isString(value.title) && value.title) setTitle(value.title);
    if (value.usage && typeof value.usage === "object") setUsage((prev) => mergeUsage(prev, value.usage as Usage));
    if (isString(value.stored_session_id)) storedId.current = value.stored_session_id;
  }, []);

  /** The cards still waiting when a chat is attached: requests on this socket, and the gateway's own prompts. */
  const takeOpenRequests = useCallback((list: unknown, prompts?: unknown) => {
    const asked = (Array.isArray(prompts) ? prompts : []).map((row) => promptRequest(row ?? {})).filter((r): r is ServerRequest => !!r);
    setRequests([...readOpenRequests(list), ...asked]);
  }, []);

  /**
   * Attaches the socket to the stored chat and takes over its live state: a reply still running
   * keeps streaming, and prompts still waiting come back as cards. The rows were just read and hold
   * every step Hermes stored, so they all stay in view (the resume of the session-authority dialect,
   * the only one Hermes 0.23.6 and 1.0.0 speak, carries no partial reply). What the overlay held when
   * the resume was sent goes; what came while it was awaited stays (`rejoinLive`). After a replay
   * (`replayed`) the overlay is the reply as it went on, missed part included, and all of it stays.
   * Every chat frame that comes while the resume is awaited, whether the page knows this chat's id
   * yet or not, is held and applied after its answer (`HeldFrames`). The answer, or false when
   * another chat was opened meanwhile.
   */
  const attach = useCallback(
    async (id: string, token: number, replayed = false): Promise<Record<string, any> | false> => {
      infoSeen.current = false;
      const profile = chatProfile();
      const call = chatCallsFor(profile);
      if (!replayed && runtimeId.current) {
        prefixes.save(profile, storedId.current, runtimeId.current, replayCursor.position(runtimeId.current),
          applyEvents(liveRef.current, deltaQueue.current));
      }
      // The socket is a viewer of the chat before the reply comes: mark what the overlay holds now.
      // Updates run in order, so this one has run by the time the one after the reply does.
      flushDeltas();
      const before = { keys: new Set<string>() };
      if (!replayed) {
        setLive((prev) => {
          before.keys = new Set(prev.items.map((item) => item.key));
          return prev;
        });
      }
      // Hermes reads what its answer describes, makes the socket a viewer, then answers: every chat
      // frame that comes meanwhile, this chat's included, is newer, so it is held and applied after.
      const hold = heldFrames.open();
      let result: Record<string, any>;
      try {
        result = await call("session.resume", { session_id: id, omit_messages: true }, 60_000);
      } catch (e) {
        // Still the chat's frames if the socket was its viewer before: they go on as live ones.
        const frames = heldFrames.take(hold, token === openToken.current ? runtimeId.current : null);
        for (const event of frames) chatEvent.current(event);
        throw e;
      }
      if (token !== openToken.current) {
        heldFrames.take(hold, null);
        return false;
      }
      let recovered: Awaited<ReturnType<typeof recentReply>> | undefined;
      if (!replayed && result.running === true && typeof result.session_id === "string" &&
          typeof result.replay_epoch === "string" && result.replay_epoch &&
          Number.isSafeInteger(result.last_sequence) && result.last_sequence > 0) {
        const at = { epoch: result.replay_epoch, seq: result.last_sequence };
        const saved = prefixes.take(profile, id, result.session_id, at);
        recovered = await recentReply(call, result.session_id, at, saved);
        if (token !== openToken.current) {
          heldFrames.take(hold, null);
          return false;
        }
      }
      const same = runtimeId.current === result.session_id;
      const wasViewer = viewing.has(result.session_id);
      runtimeId.current = result.session_id;
      replayCursor.bind(result.session_id);
      viewing.add(result.session_id);
      // A turn counter never goes back within a chat: a frame may already have named a newer turn.
      generation.current = answeredGeneration(generation.current, result.execution_generation, same);
      if (isString(result.stored_session_id) && result.stored_session_id) storedId.current = result.stored_session_id;
      else if (isString(result.session_key)) storedId.current = result.session_key;
      applyInfo(result.info);
      applyQueue(result, true);
      if (resumeSettingsReady(result)) markInfoSeen();
      markRunning(result.running === true);
      const history = historyRef.current;
      updateLive((prev) => {
        const joined = withStartedPrompt(rejoinLive(prev, before.keys, result.todo_state ?? null), result, history);
        return recovered ? restoreReply(joined, recovered) : joined;
      });
      takeOpenRequests(result.open_requests, result.prompts);
      // Came after the socket became a viewer, before the answer: newer than what it describes (or a
      // replay's catch-up), so applied over it, and counted before the answer's watermark is.
      for (const event of heldFrames.take(hold, result.session_id)) chatEvent.current(event);
      replayCursor.resumed(result.session_id, result.replay_epoch, result.last_sequence, wasViewer);
      // Background agents still working come back as cards.
      call("subagent.list", { session_id: result.session_id }, 30_000)
        .then((reply) => {
          if (token !== openToken.current) return;
          for (const agent of reply?.subagents ?? []) {
            updateLive((prev) =>
              applyEvent(prev, {
                type: "subagent.progress",
                session_id: result.session_id,
                payload: { ...agent, tool_name: agent.last_tool, status: agent.status ?? "running" },
              }),
            );
          }
        })
        .catch(() => {});
      return result;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applyInfo, applyQueue, flushDeltas, markRunning, takeOpenRequests, updateLive],
  );

  function markInfoSeen() {
    infoSeen.current = true;
    setInfoComplete(true);
    infoWaiters.current.splice(0).forEach((resolve) => resolve());
  }

  /** A config.set right after create or a cold resume is overtaken by the build's own info. */
  const waitForInfo = useCallback(
    () =>
      infoSeen.current
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            infoWaiters.current.push(resolve);
            window.setTimeout(resolve, 30_000);
          }),
    [],
  );

  /** After a fresh history load: a message the newest rows lack comes back as "may not have been sent". */
  const decideUncertain = useCallback(() => {
    const box = currentBox();
    const checks = box.unsure.splice(0);
    if (uncertain.current) checks.push(uncertain.current);
    uncertain.current = null;
    let confirmed = true;
    for (const held of checks) {
      if ((held.submissionId && admitted.current.has(held.submissionId)) || isStored(held)) continue;
      if (held.key) updateLive(prev => ({ ...prev, items: prev.items.filter(item => item.key !== held.key) }));
      setUnsentItem(held);
      confirmed = false;
    }
    if (checks.length) changed();
    return confirmed;
  }, [updateLive]);

  /** Whether a stored row newer than the ones held when it was sent is this message: the same words said before are not it. */
  function isStored(held: SentMark) {
    return storedSince(historyRef.current, held);
  }

  /**
   * Reads the newest rows and attaches again. In between, the events missed since the last one
   * applied are asked for (`session.events.since`) and applied as the transcript's own, then the same
   * chat is resumed on the same socket, which writes what came after that answer before the live
   * frames; nothing is applied twice (`ReplayCursor`). A running reply goes on from where this page
   * left it. With no position to ask from, or an answer that cannot be trusted, the resume and the
   * rows alone say where the chat is. Rows stored between the first read and the attach reached
   * neither (a reply that ended meanwhile, a step stored meanwhile), so the rows are read once more
   * after it, and the overlay is settled against them: what replies that ended left in it goes,
   * whichever attempt applied their end (`settleOverlay`). Throws when it failed.
   */
  const resyncOnce = useCallback(async () => {
    const id = storedId.current;
    if (!id) return;
    const token = openToken.current;
    const call = chatCallsFor();
    try {
      if (!(await reloadNewest(id))) return;
      const replay = await askReplay(call, replayCursor, runtimeId.current);
      if (token !== openToken.current) return;
      const asks: ServerRequest[] = [];
      if (replay) {
        for (const event of replay.events) chatEvent.current(event, { asks });
        setRequests((list) => mergeRequests(list, replay.requests));
        // A bubble for a message the rows just read hold is drawn from its row.
        updateLive((prev) => afterReplay(prev, historyRef.current, sentLog.current));
      }
      // The same id as the replay: Hermes writes the catch-up only to a resume naming it.
      const result = await attach(rejoinTarget(replay, storedId.current, id), token, replay !== null);
      if (!result) return;
      if (!(await reloadNewest(storedId.current ?? id))) return;
      if (token !== openToken.current) return;
      settleOverlay();
      if (replay) {
        const prompts = Array.isArray(result.prompts) ? result.prompts : [];
        const open = [...readOpenRequests(result.open_requests), ...prompts.map((row: any) => promptRequest(row ?? {})).filter((r: ServerRequest | null): r is ServerRequest => !!r)];
        for (const ask of stillAsked(asks, open)) {
          noteOpenChat("ask");
          notify(t.notifyNeedsApproval, titleRef.current || "", `talaria-ask-${ask.id}`);
        }
      }
      decideUncertain();
      setError(null);
    } catch (e) {
      if (token === openToken.current && !(e instanceof ConnectionLost)) setError(message(e));
      throw e;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attach, decideUncertain, reloadNewest, updateLive]);

  recoveryJobs.current = (job) => (job === "resync" ? resyncOnce() : settleOnce());

  /** Reads the open chat again and attaches: at once, or after the socket opens, and again until it works. */
  const resync = useCallback(() => recovery.current!.request("resync"), []);

  /** The slash menu is the open chat's: its commands run in that chat's profile, so they are listed from it. */
  const loadCatalog = useCallback(() => {
    const profile = chatProfile();
    gateway
      .call("commands.catalog", { profile }, 60_000)
      .then((reply) => {
        // Another bot's chat was opened meanwhile, and asked for its own.
        if (profile === chatProfile()) setCatalog(parseCatalog(reply));
      })
      .catch(() => {});
  }, []);

  /** Says whose profile the open chat is in (`null`: the switcher's), and reads that profile's commands. */
  const enterProfile = useCallback(
    (profile: string | null) => {
      const before = chatProfile();
      setChatProfile(profile);
      if (chatProfile() !== before) loadCatalog();
    },
    [loadCatalog],
  );

  useEffect(
    () =>
      gateway.onState((state, reconnected) => {
        setConnection(state);
        // The next socket must announce queue holding for itself.
        if (state !== "open" || reconnected) queueRef.current = { ...queueRef.current, held: undefined };
        // Waits between tries count only while the socket is open; its reopening tries again.
        if (state !== "open") recovery.current!.pause();
        // Another socket: a viewer of no chat yet.
        if (state !== "open" || reconnected) viewing.clear();
        // A first connection that opens late is no reconnection, but a chat whose attach failed
        // while it was down still has to be attached.
        if (state === "open" && (reconnected || recovery.current!.wanted)) {
          resync();
          listChanged();
        }
      }),
    [resync, listChanged],
  );

  // A resume sent outside `attach` (a model change, a compression, an edit) makes the socket a viewer
  // of the chat too. On a socket that was not one yet, what Hermes published before it is not
  // coming, and no replay from the count would bring it: the next resync reads the rows instead.
  useEffect(() => {
    resumeSeen = (snapshot) => {
      const sid = (snapshot as { session_id?: unknown } | null)?.session_id;
      if (!isString(sid) || sid !== runtimeId.current || viewing.has(sid)) return;
      viewing.add(sid);
      replayCursor.lost();
    };
    return () => {
      resumeSeen = () => {};
    };
  }, [replayCursor, viewing]);

  // Signed in again: what was refused meanwhile (the chat that was being opened, the list) is read again.
  useEffect(
    () =>
      session.onChange((signedOut) => {
        if (signedOut) return;
        resync();
        listChanged();
      }),
    [resync, listChanged],
  );

  useEffect(() => {
    // The listener is added only after the first connect fails, which can be after cleanup.
    let cancelled = false;
    let off = () => {};
    gateway
      .connect()
      .then(() => {
        if (!cancelled) loadCatalog();
      })
      .catch(() => {
        if (cancelled) return;
        // The gateway keeps retrying a failed first connect: load the catalog once it opens.
        off = gateway.onState((state) => {
          if (state !== "open" || cancelled) return;
          off();
          loadCatalog();
        });
      });
    return () => {
      cancelled = true;
      off();
    };
  }, [loadCatalog]);

  // ---- Opening ------------------------------------------------------------------------------

  /** Where the next new chat starts; null is the profile's default folder. */
  const [startFolder, setStartFolder] = useState<{ cwd: string; label: string } | null>(null);
  const startRef = useRef<{ cwd: string; label: string } | null>(null);
  const chooseStartFolder = useCallback((folder: { cwd: string; label: string } | null) => {
    startRef.current = folder;
    setStartFolder(folder);
  }, []);

  /** The default project's folder: where a new chat starts when none was picked. */
  const [defaultStart, setDefaultStartState] = useState<{ cwd: string; label: string } | null>(null);
  const defaultRef = useRef<{ cwd: string; label: string } | null>(null);
  const setDefaultStart = useCallback((folder: { cwd: string; label: string } | null) => {
    defaultRef.current = folder;
    setDefaultStartState(folder);
  }, []);

  const resetChat = useCallback(() => {
    if (runningRef.current) {
      prefixes.save(chatProfile(), storedId.current, runtimeId.current, replayCursor.position(runtimeId.current),
        applyEvents(liveRef.current, deltaQueue.current));
    }
    openToken.current++;
    setAnswering(0);
    setSettling(false);
    startRef.current = null;
    setStartFolder(null);
    runtimeId.current = null;
    storedId.current = null;
    rows.current = new Map();
    if (uncertain.current) currentBox().unsure.push(uncertain.current);
    uncertain.current = null;
    sentLog.current = [];
    recovery.current!.reset();
    replayCursor.reset();
    heldFrames.clear();
    generation.current = 0;
    // Deltas still gathered belong to the chat being left.
    cancelDeltaFlush();
    deltaQueue.current = [];
    staleInfo.current = 0;
    infoSeen.current = false;
    setInfoComplete(false);
    setApplying(null);
    setSettingError(null);
    setUploading(null);
    setHistory([]);
    setHasOlder(false);
    setLive(emptyLive());
    setExtras([]);
    markRunning(false);
    setCompressing(false);
    setRequests([]);
    setError(null);
    setLoading(false);
    setLoadingOlder(false);
    setHistoryReady(false);
    setInfo({});
    pendingModel.current = {};
    setUsage(null);
    setTitle(null);
    admitted.current.clear();
    queueRef.current = { pending: [] };
    setServerQueue(queueRef.current);
    setActingOnQueue(false);
  }, [cancelDeltaFlush, markRunning]);

  const leaveBot = useCallback(() => {
    enterProfile(null);
    botRef.current = null;
    ownRef.current = false;
    setBot(null);
    setOfBot(null);
  }, [enterProfile]);

  /**
   * Opens a stored chat; `bot` names the bot in whose profile it lives, and `own` says it is that
   * bot's Bot Chat rather than another chat of its (a new topic, a branch, a job's run).
   */
  const openChat = useCallback(
    async (id: string, bot?: string, own = false) => {
      resetChat();
      const token = openToken.current;
      enterProfile(bot ?? null);
      botRef.current = bot ?? null;
      ownRef.current = !!bot && own;
      setBot(bot && own ? bot : null);
      setOfBot(bot ?? null);
      setSelected(id);
      setLoading(true);
      storedId.current = id;
      saveLastChat({ id, bot, ...(bot && !own ? { topic: true } : {}) });
      try {
        try {
          await reloadNewest(id);
        } catch (e) {
          // The remembered chat was deleted: start a new one instead of showing an error.
          if (httpStatus(e) === 404) {
            saveLastChat(null);
            if (token === openToken.current) {
              resetChat();
              leaveBot();
              setSelected(null);
            }
            return;
          }
          throw e;
        }
        if (token === openToken.current) setLoading(false);
        // Attach the socket so a reply already running keeps streaming here.
        if (!(await attach(storedId.current ?? id, token))) return;
        // A reply that ended, or a step stored, between that read and the attach reached neither.
        if (!(await reloadNewest(storedId.current ?? id))) return;
        if (token === openToken.current) { settleOverlay(); decideUncertain(); }
      } catch (e) {
        if (token === openToken.current) {
          if (!(e instanceof ConnectionLost)) setError(message(e));
          // Tried again, now or once the socket opens, until it works or cannot (chatFlow.ts `recoveryVerdict`).
          if (recoveryVerdict(e) === "retry") resync();
        }
      } finally {
        if (token === openToken.current) setLoading(false);
      }
    },
    [attach, enterProfile, reloadNewest, resetChat, leaveBot],
  );

  const newChat = useCallback(
    (folder?: { cwd: string; label: string }) => {
      resetChat();
      leaveBot();
      setSelected(null);
      saveLastChat(null);
      if (folder) chooseStartFolder(folder);
    },
    [resetChat, leaveBot, chooseStartFolder],
  );

  /** A fresh chat in a bot's profile (not its Bot Chat): focus mode's "New topic". */
  const newTopic = useCallback(
    (profile: string, initialDraft?: string) => {
      resetChat();
      enterProfile(profile);
      // Stored with the chat so that reopening it later reads the right profile.
      botRef.current = profile;
      ownRef.current = false;
      setBot(null);
      setOfBot(profile);
      setSelected(null);
      // Write to the newly selected composer, not the one captured by the previous render.
      if (initialDraft) setDraft(initialDraft);
    },
    [enterProfile, resetChat, setSelected, setDraft],
  );

  /** Back to the list on a phone; the chat stays the one to reopen next time. */
  const closeChat = useCallback(() => {
    resetChat();
    leaveBot();
    setSelected(null);
  }, [resetChat, leaveBot]);

  /**
   * Opens a bot's one Bot Chat, found by its name in the bot's profile and made when missing.
   * A failed lookup is never read as "no Bot Chat": that would mint a second one.
   */
  const openBot = useCallback(
    async (bot: Bot) => {
      resetChat();
      const token = openToken.current;
      enterProfile(bot.name);
      botRef.current = bot.name;
      ownRef.current = true;
      setBot(bot.name);
      setOfBot(bot.name);
      setSelected(null);
      setLoading(true);
      try {
        const id = await resolveBotChat(gateway, bot);
        if (token !== openToken.current) return;
        await openChat(id, bot.name, true);
      } catch (e) {
        if (token === openToken.current) {
          setLoading(false);
          setError(e instanceof BotChatUnsure ? t.botChatRetry : message(e));
        }
      }
    },
    [enterProfile, openChat, resetChat],
  );

  useEffect(() => {
    const last = readLastChat();
    if (last && !last.room) openChat(last.id, last.bot, ownChatOf(last));
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Sessions -----------------------------------------------------------------------------

  /**
   * The chat's live session, made or attached when there is none. Callers that ask while that is
   * under way get the same one: a steer or a command sent right after a new chat's first message
   * must not make a second chat.
   */
  const ensureSession = useCallback((): Promise<string> => {
    if (runtimeId.current) return Promise.resolve(runtimeId.current);
    return starting.run(openToken.current, startSession);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyInfo, applyQueue, attach]);

  async function startSession(): Promise<string> {
    if (storedId.current) {
      if (await attach(storedId.current, openToken.current)) {
        // Rows stored between the last read and this attach reached neither: read them, not waiting.
        settle();
      }
      if (!runtimeId.current) throw new ConnectionLost("Chat closed");
      return runtimeId.current;
    }
    const token = openToken.current;
    const call = chatCallsFor();
    infoSeen.current = false;
    // The default project is the picked bot's: a chat with another bot (Bot Chat, a new topic) starts in its own folder.
    const folder = startRef.current ?? (chatProfile() === selectedProfile() ? defaultRef.current : null);
    const params = {
      // A repeat of this call must not make a second chat.
      request_id: uuid(),
      source: "gui",
      ...(folder ? { cwd: folder.cwd, cwd_explicit: true } : {}),
    };
    const result = await call("session.create", params, 60_000);
    if (token !== openToken.current) throw new ConnectionLost("Chat changed");
    runtimeId.current = result.session_id;
    replayCursor.resumed(result.session_id, result.replay_epoch, result.last_sequence, viewing.has(result.session_id));
    viewing.add(result.session_id);
    generation.current = isNumber(result.execution_generation) ? result.execution_generation : 0;
    storedId.current = result.stored_session_id;
    applyInfo(result.info);
    applyQueue(result);
    // A thinking level or speed picked before the chat existed: set before its first message.
    const prefs = pendingModel.current;
    pendingModel.current = {};
    const info = (result.info ?? {}) as Record<string, unknown>;
    const apply = async (key: string, value: string) => {
      try {
        const reply = await call("config.set", { session_id: result.session_id, key, value }, 30_000);
        if (token !== openToken.current) return;
        setInfo((prev) => ({ ...prev, ...(key === "reasoning" ? { reasoning_effort: isString(reply?.value) ? reply.value : value } : { service_tier: isString(reply?.value) ? reply.value : value }) }));
      } catch {
        // The model may not offer it; the chat keeps the server's default.
      }
    };
    if (prefs.reasoning && prefs.reasoning !== info.reasoning_effort) await apply("reasoning", prefs.reasoning);
    if (prefs.speed && prefs.speed !== speedWord(info.service_tier as string | undefined)) await apply("fast", prefs.speed);
    if (token !== openToken.current) throw new ConnectionLost("Chat changed");
    setSelected(result.stored_session_id, true);
    // A chat made here in a bot's profile is a new topic, never its Bot Chat.
    saveLastChat({ id: result.stored_session_id, bot: botRef.current ?? undefined, ...(botRef.current ? { topic: true } : {}) });
    return result.session_id;
  }

  /** Runs a call that needs a live session; resumes once if the server forgot the runtime id. */
  const withSession = useCallback(
    async <T,>(call: (sid: string) => Promise<T>): Promise<T> => {
      const token = openToken.current;
      try {
        return await call(await ensureSession());
      } catch (e) {
        if (e instanceof RpcError && e.code === 4001) {
          // Another chat is open now: a new session would be that chat's, not the one this call was for.
          if (token !== openToken.current) throw new ConnectionLost("Chat changed");
          runtimeId.current = null;
          return call(await ensureSession());
        }
        throw e;
      }
    },
    [ensureSession],
  );

  // ---- Sending ------------------------------------------------------------------------------

  /**
   * Stages attachments, then submits. Pictures ride the prompt; files add `@file:` refs.
   * `progress.submitted` turns true just before prompt.submit goes out: a failure before that
   * means the message cannot have been sent.
   */
  const submit = useCallback(
    (text: string, attachments: Pending[], queued: boolean, progress: { submitted: boolean; id: string }) => {
      // Files can take a while to upload, and another bot's chat may be opened meanwhile.
      const profile = chatProfile();
      const chatCall = chatCallsFor(profile);
      const token = openToken.current;
      return withSession(async (sid) => {
        // A retry after the server forgot the session starts over.
        progress.submitted = false;
        const staged: { path: string; mime: string }[] = [];
        const refs: string[] = [];
        try {
          // Stage large files first so a failed upload cannot leave an image on the next turn.
          for (const file of attachments) {
            if (file.kind !== "host") continue;
            if (token !== openToken.current) throw new ConnectionLost("Chat changed");
            setUploading(file.name);
            try {
              refs.push("`" + await uploadForChat(file.source, profile) + "`");
            } catch (e) {
              throw new Error(file.name + " · " + message(e));
            } finally {
              if (token === openToken.current) setUploading(null);
            }
          }
          if (token !== openToken.current) throw new ConnectionLost("Chat changed");
          for (const file of attachments) {
            if (file.kind === "host") continue;
            if (file.kind === "image") {
              const reply = await chatCall(
                "image.attach_bytes",
                { session_id: sid, content_base64: base64Of(file.dataUrl), filename: file.name },
                120_000,
              );
              if (isString(reply?.path)) staged.push({ path: reply.path, mime: /^data:([^;,]+)/.exec(file.dataUrl)?.[1] ?? "image/png" });
            } else {
              const reply = await chatCall(
                "file.attach",
                { session_id: sid, name: file.name, data_url: file.dataUrl },
                120_000,
              );
              if (isString(reply?.ref_text)) refs.push(reply.ref_text);
            }
          }
          if (token !== openToken.current) throw new ConnectionLost("Chat changed");
          const prompt = [text, ...refs].filter(Boolean).join("\n");
          progress.submitted = true;
          // The gateway takes a submission once: a repeat of this call cannot send the message twice.
          const reply = await chatCall("prompt.submit", {
            session_id: sid,
            text: prompt,
            queued: queued || undefined,
            submission_id: progress.id,
            // Pictures ride the prompt that names them, not whichever prompt comes next.
            attachments: staged.length ? staged : undefined,
          });
          if (token === openToken.current && isNumber(reply?.execution_generation)) generation.current = Math.max(generation.current, reply.execution_generation);
          return reply;
        } catch (e) {
          for (const { path } of staged) chatCall("image.detach", { session_id: sid, path }).catch(() => {});
          throw e;
        }
      });
    },
    [withSession],
  );

  /** Shows a message as sent, and notes what the stored rows held then, to tell it later from the same words said before. */
  const showUser = useCallback((text: string, attachments: Pending[], tag?: UserItem["tag"]) => {
    const key = localKey("u");
    const shown: Attachment[] = attachments.map((a) =>
      a.kind === "image" ? { kind: "image", ref: a.dataUrl } : { kind: "file", ref: a.name },
    );
    const sent = { key, text, afterRow: newestRow(historyRef.current), ahead: unstoredSame(liveRef.current.items, text) };
    sentLog.current = [...sentLog.current.slice(-7), sent];
    updateLive((prev) => addLocalUser(prev, { kind: "user", key, text, attachments: shown, tag, time: Date.now() / 1000 }));
    return sent;
  }, [updateLive]);

  /**
   * Puts a message that did not go back in the composer, text and files together: into an empty
   * composer as it was, else its text below the draft and its files after the pending ones. Never
   * one half alone, which would pair old files with an unrelated draft or drop them.
   */
  const giveBack = useCallback((text: string, attachments: Pending[]) => {
    if (text) setDraft((current) => (current.trim() ? `${current}\n${text}` : text));
    if (attachments.length) setPending((current) => [...current, ...attachments]);
  }, []);

  // Late failures stay with the original composer, even if its first upload was interrupted.
  const recoverMoved = useCallback((box: Outbox, item: Unconfirmed, submitted: boolean) => {
    if (submitted) {
      box.unsure.push(item);
      if (box === currentBox()) resync();
    } else {
      box.waiting = [...box.waiting, { ...item, id: localKey("w") }];
    }
    box.held = true;
    changed();
  }, [changed, currentBox, resync]);

  const dropLocal = useCallback((key: string) => {
    updateLive((prev) => ({ ...prev, items: prev.items.filter((item) => item.key !== key) }));
  }, [updateLive]);

  /**
   * Decides a timed-out prompt from the newest stored rows, without waiting for a reconnect (a
   * timeout leaves the socket open, so none comes). A slow server may not have stored the row yet,
   * so a miss is checked again before the banner offers a Resend that could send it twice.
   */
  const decideAfterTimeout = useCallback(
    async (key: string, token: number) => {
      const held = uncertain.current;
      // Decided elsewhere (a resync, a new send) or another chat is open: not ours any more.
      const stale = () => token !== openToken.current || uncertain.current !== held;
      for (const wait of RECHECK_AFTER_TIMEOUT_MS) {
        if (wait) await new Promise((resolve) => window.setTimeout(resolve, wait));
        if (!held || stale()) return;
        // A reply running for this chat means the prompt arrived, though its row may not be stored yet.
        if (runningRef.current) {
          uncertain.current = null;
          return;
        }
        const id = storedId.current;
        if (!id) return;
        try {
          if (!(await reloadNewest(id))) return;
        } catch {
          // A failed read decides nothing: try again at the next check, or the reconnect's resync will.
          continue;
        }
        if (stale()) return;
        if (isStored(held)) {
          uncertain.current = null;
          // The stored row shows it now; the local bubble would show it twice until the reply ends.
          dropLocal(key);
          return;
        }
        if (runningRef.current) {
          uncertain.current = null;
          return;
        }
      }
      if (!held || stale()) return;
      if (runningRef.current) {
        uncertain.current = null;
        return;
      }
      // Still missing after the last check (or the last read failed: a silent loss is worse than
      // a banner that turns out wrong): say so, and offer the Resend.
      if (!decideUncertain()) dropLocal(key);
    },
    [decideUncertain, dropLocal, reloadNewest],
  );

  /**
   * Sends a message now (nothing running). Gives text and files back if it was refused.
   * "unsure": the connection dropped, and resync decides from stored history whether it went.
   * "moved": another chat was opened meanwhile, so nothing was touched.
   */
  const sendNow = useCallback(
    async (text: string, attachments: Pending[], shownText = text, releasing = false): Promise<"sent" | "refused" | "unsure" | "moved"> => {
      const token = openToken.current;
      setError(null);
      const box = currentBox();
      const shown = showUser(shownText, attachments);
      const key = shown.key;
      markRunning(true);
      const progress = { submitted: false, id: uuid() };
      const flight = submit(text, attachments, false, progress);
      sending.current = flight;
      try {
        await flight;
        listChanged();
      } catch (e) {
        // Another chat is open now: nothing here belongs to it.
        if (token !== openToken.current) {
          recoverMoved(box, { ...shown, attachments, submissionId: progress.id }, e instanceof ConnectionLost && progress.submitted);
          return "moved";
        }
        markRunning(false);
        // Lost before prompt.submit went out (session.create or an upload timed out or dropped):
        // it was never sent, so it is given back like a refusal. Leaving it to a resync would
        // not work for a new chat, which has no stored id to resync from.
        if (e instanceof ConnectionLost && progress.submitted) {
          // It may have reached the server. Decide after the reconnect, from stored history;
          // the files are kept so that a Resend brings them back too.
          uncertain.current = { text: shownText, attachments, afterRow: shown.afterRow, ahead: shown.ahead, key, submissionId: progress.id };
          // A call that timed out leaves the socket open, so no reconnect will come to decide.
          if (e.message.endsWith(" timed out")) decideAfterTimeout(key, token);
          return "unsure";
        }
        dropLocal(key);
        if (!releasing) giveBack(shownText, attachments);
        setError(message(e));
        return "refused";
      } finally {
        if (sending.current === flight) sending.current = null;
      }
      return "sent";
    },
    [decideAfterTimeout, dropLocal, giveBack, listChanged, markRunning, showUser, submit],
  );

  const queueLocal = useCallback((text: string, attachments: Pending[]) => {
    setWaiting((list) => [...list, { id: localKey("w"), text, attachments }]);
  }, []);

  const addOutput = useCallback((command: string, text: string, warning?: string) => {
    const after = historyRef.current[historyRef.current.length - 1]?.key ?? null;
    setExtras((list) => [...list, { item: { kind: "output", key: localKey("o"), command, text, warning }, after }]);
  }, []);

  const stop = useCallback((confirmedPrompt?: string) => {
    const allowed = () => confirmedPrompt ? stopGuard.current.prompt === confirmedPrompt : !stopGuard.current.paused;
    if (!allowed()) return;
    const token = openToken.current;
    // A new chat's first message has no session yet, and no turn until the gateway has taken it.
    const start = runtimeId.current ? null : starting.pending(token);
    if (!runtimeId.current && !start) return;
    setStopping(true);
    const call = chatCallsFor();
    const interrupt = async () => {
      await gateway.connect();
      const id = runtimeId.current;
      if (!id || token !== openToken.current || !runningRef.current) return;
      if (!allowed()) {
        setStopping(false);
        return;
      }
      return call("session.interrupt", interruptParams(id, generation.current));
    };
    const settled = (work: Promise<unknown> | null) => (work ? work.then(() => {}, () => {}) : Promise.resolve());
    (start
      ? settled(start)
          .then(() => settled(sending.current))
          // Nothing to stop when the chat was left, never came to be, or the message was refused.
          .then(() => (token === openToken.current && runtimeId.current && runningRef.current ? interrupt() : undefined))
      : interrupt()
    )?.catch((e) => {
      if (token !== openToken.current) return;
      setStopping(false);
      setError(message(e));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steer = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      setDraft("");
      const token = openToken.current;
      const call = chatCallsFor();
      const key = showUser(text, [], "steered").key;
      try {
        const reply = await withSession((sid) => call("session.steer", { session_id: sid, text, execution_generation: generation.current }));
        if (token !== openToken.current) return;
        if (reply?.status !== "queued") {
          // Refused (idle, or the agent cannot steer): hold it for the next turn instead.
          dropLocal(key);
          if (runningRef.current) queueLocal(text, []);
          else await sendNow(text, []);
        }
      } catch (e) {
        if (token !== openToken.current) return;
        dropLocal(key);
        if (e instanceof RpcError && e.code === 4010) {
          if (runningRef.current) queueLocal(text, []);
          else await sendNow(text, []);
          return;
        }
        setDraft((current) => current || text);
        setError(message(e));
      }
    },
    [dropLocal, queueLocal, sendNow, showUser, withSession],
  );

  /** `session.redirect`: the running reply stops what it is writing and follows this instead. Text only. */
  const redirect = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      setDraft("");
      const token = openToken.current;
      const call = chatCallsFor();
      const key = showUser(text, [], "redirected").key;
      let reply: unknown;
      let failure: unknown = null;
      try {
        reply = await withSession((sid) => call("session.redirect", { session_id: sid, text, execution_generation: generation.current }));
      } catch (e) {
        failure = e;
      }
      if (token !== openToken.current) return;
      const refusal = failure ? reasonOf(failure) : undefined;
      // Lost on the way (not a refusal): the words go back, as for a steer.
      const outcome = failure && refusal === undefined ? "refused" : redirectOutcome(reply, refusal);
      if (outcome === "taken") return;
      if (outcome === "held") {
        updateLive((prev) => ({ ...prev, items: prev.items.map((item) => (item.key === key && item.kind === "user" ? { ...item, tag: "queued" } : item)) }));
        return;
      }
      if (outcome === "unsure") {
        setNotice(t.redirectUnsure);
        return;
      }
      dropLocal(key);
      if (outcome === "resend") {
        // No turn took it: an ordinary message, held if a reply is still running.
        if (runningRef.current) queueLocal(text, []);
        else await sendNow(text, []);
        return;
      }
      setDraft((current) => current || text);
      setError(message(failure));
    },
    [dropLocal, queueLocal, sendNow, showUser, updateLive, withSession],
  );

  const compress = useCallback(
    async (focus = "") => {
      if (runningRef.current || compressing) return;
      const token = openToken.current;
      setCompressing(true);
      setError(null);
      try {
        // A model writes the summary: it can take minutes.
        const reply = await withSession((sid) => mutateSession(storedId.current ?? sid, "compress", focus.trim() ? { focus: focus.trim() } : {}, 660_000));
        // The summary is for the chat it was asked in, not whichever is open now.
        if (token !== openToken.current) return;
        applyInfo(reply?.info);
        const summary = reply?.summary ?? {};
        if (reply?.lock_held) setNotice(String(reply.message ?? t.compressBusy));
        else if (reply?.status === "aborted" || summary.aborted) setNotice(t.compressAborted);
        else if (summary.noop) setNotice(t.compressNothing);
        else {
          const lines = [summary.headline, summary.token_line, summary.note].filter(isString);
          addOutput("/compress", lines.join("\n") || t.compressed);
        }
        await settle();
      } catch (e) {
        if (token === openToken.current) setError(e instanceof RpcError && e.code === 4009 ? t.compressBusy : message(e));
      } finally {
        if (token === openToken.current) setCompressing(false);
      }
    },
    [addOutput, applyInfo, compressing, settle, withSession],
  );

  const openModelPicker = useRef<() => void>(() => {});

  /** Runs a slash command through the server and acts on its result. */
  const runCommand = useCallback(
    async (line: string, hops = 0): Promise<void> => {
      const command = routeCommand(line, catalog);
      switch (command.kind) {
        case "stop":
          stop();
          return;
        case "model":
          openModelPicker.current();
          return;
        case "compress":
          await compress(command.focus);
          return;
        case "queue":
          if (runningRef.current) queueLocal(command.text, []);
          else await sendNow(command.text, []);
          return;
        case "steer":
          await steer(command.text);
          return;
      }
      setError(null);
      const token = openToken.current;
      let result: any;
      try {
        result = await withSession(async (sid) => {
          const dispatch = () =>
            chatCall(
              "command.dispatch",
              { session_id: sid, name: command.name.replace(/^\//, ""), arg: command.arg },
              60_000,
            );
          if (command.skill) return dispatch();
          try {
            return await chatCall("slash.exec", { session_id: sid, command: command.line }, 60_000);
          } catch (e) {
            // Not a slash command the worker knows: the dispatcher may still (once, never a loop).
            if (e instanceof RpcError && e.code === 4018) return dispatch();
            throw e;
          }
        });
      } catch (e) {
        if (token === openToken.current) setError(message(e));
        return;
      }
      // The result belongs to the chat it ran in: never send or show it in another.
      if (token !== openToken.current) return;
      if (isString(result?.notice)) setNotice(result.notice);
      const type = result?.type;
      if (type === "alias" && isString(result.target) && hops < 3) {
        await runCommand(result.target, hops + 1);
        return;
      }
      if ((type === "send" || type === "skill") && isString(result.message)) {
        const shown = type === "skill" ? (result.display ?? command.line) : (result.display ?? result.message);
        if (runningRef.current) queueLocal(result.message, []);
        else await sendNow(result.message, [], String(shown));
        return;
      }
      if (type === "prefill" && isString(result.message)) {
        setDraft(result.message);
        return;
      }
      addOutput(command.line.split(/\s/)[0], isString(result?.output) && result.output ? result.output : "(no output)", result?.warning);
      if (/^\/(undo|retry)\b/.test(command.name)) settle();
    },
    [addOutput, catalog, compress, queueLocal, sendNow, settle, steer, stop, withSession],
  );

  /** The composer's send: a command, a message now, or a message held until the reply ends. */
  const send = useCallback(async () => {
    const text = draft.trim();
    const files = pending;
    if (applying || uploading || (!text && files.length === 0)) return;
    const large = files.filter((file) => file.kind === "host");
    if (large.length && !window.confirm(t.hostUploadAsk + "\n\n" +
      large.map((file) => file.name + " · " + formatSize(file.size)).join("\n"))) return;
    if (isCommand(text) && files.length === 0) {
      setDraft("");
      await runCommand(text);
      return;
    }
    setDraft("");
    setPending([]);
    const route = routeMessage({
      running: runningRef.current,
      compressing,
      hasRuntime: !!runtimeId.current,
      sessionAuthority: gateway.sessionAuthority,
      queue: queueRef.current,
    });
    if (route === "local") {
      queueLocal(text, files);
    } else if (route === "gateway") {
      const token = openToken.current;
      const progress = { submitted: false, id: uuid() };
      const box = currentBox();
      const mark = { text, afterRow: newestRow(historyRef.current), ahead: queueRef.current.pending.filter((input) => input.text === text).length };
      setError(null);
      try {
        await submit(text, files, true, progress);
      } catch (e) {
        if (token !== openToken.current) {
          recoverMoved(box, { ...mark, attachments: files, submissionId: progress.id }, e instanceof ConnectionLost && progress.submitted);
          return;
        }
        if (e instanceof ConnectionLost && progress.submitted) {
          if (uncertain.current) box.unsure.push(uncertain.current);
          uncertain.current = { ...mark, attachments: files, submissionId: progress.id };
          if (gateway.state === "open") resync();
        } else {
          giveBack(text, files);
          setError(message(e));
        }
      }
    } else {
      await sendNow(text, files);
    }
  }, [applying, uploading, compressing, draft, giveBack, pending, queueLocal, resync, runCommand, sendNow, submit]);

  // Waiting messages go one at a time once nothing is running.
  useEffect(() => {
    if (loading || (selected && !runtimeId.current) || currentBox().unsure.length || uncertain.current || unsent || waiting !== currentBox().waiting) return;
    if (!mayRelease({ running, compressing, held: waitingHeld || serverQueue.held === true || !!lostInput || serverQueue.pending.length > 0, open: connection === "open", count: waiting.length })) return;
    const [head, ...rest] = waiting;
    setWaiting(rest);
    const box = currentBox();
    sendNow(head.text, head.attachments, head.text, true).then((outcome) => {
      if (box !== currentBox()) return;
      const { requeue, hold } = afterRelease(outcome);
      if (requeue) setWaiting((list) => [head, ...list]);
      if (hold) setWaitingHeld(true);
    });
  }, [selected, loading, unsent, running, compressing, waitingHeld, connection, waiting, sendNow, serverQueue, lostInput]);

  const removeWaiting = useCallback((id: string) => setWaiting((list) => list.filter((w) => w.id !== id)), []);
  const editWaiting = useCallback(
    (id: string) => {
      const item = waiting.find((w) => w.id === id);
      if (!item) return;
      setWaiting((list) => list.filter((w) => w.id !== id));
      setDraft((current) => (current ? `${current}\n${item.text}` : item.text));
      setPending((current) => [...current, ...item.attachments]);
    },
    [waiting],
  );
  const releaseWaiting = useCallback(() => setWaitingHeld(false), []);
  const actOnQueue = useCallback(async (input?: typeof lostInput) => {
    const id = runtimeId.current;
    if (!id || gateway.state !== "open") return;
    const token = openToken.current;
    const { method, params } = queueAction(id, input);
    setActingOnQueue(true);
    setError(null);
    try {
      await chatCall(method, params);
    } catch (e) {
      if (token === openToken.current) setError(message(e));
    } finally {
      if (token === openToken.current) setActingOnQueue(false);
    }
  }, []);

  // ---- Prompts from the server --------------------------------------------------------------

  const removeRequest = useCallback((id: string) => setRequests((list) => list.filter((r) => r.id !== id)), []);

  /** An answer that never left: the card comes back, so the request is not left waiting with no way to answer it. */
  const keepRequest = useCallback((request: ServerRequest, token = openToken.current) => {
    // Another chat is open now: the card is not its.
    if (token !== openToken.current) return;
    setRequests((list) => (list.some((r) => r.id === request.id) ? list : [...list, request]));
    setError(t.answerNotSent);
  }, []);

  /** After a call that answers a prompt failed: only a lost connection means the answer may not have arrived. */
  const answerFailed = useCallback(
    (request: ServerRequest, e: unknown, token: number) => {
      if (e instanceof ConnectionLost) keepRequest(request, token);
      else if (token === openToken.current) setError(message(e));
    },
    [keepRequest],
  );

  const answerApproval = useCallback(
    (request: ServerRequest, choice: string) => {
      const token = openToken.current;
      removeRequest(request.id);
      if (isString(request.params.prompt_id)) {
        trackAnswer(chatCall("approval.respond", {
          session_id: runtimeId.current,
          prompt_id: request.params.prompt_id,
          execution_generation: request.params.generation,
          choice,
        }).catch((e) => answerFailed(request, e, token)));
        return;
      }
      const respond = () => {
        if (!gateway.respond(request.id, { choice })) keepRequest(request, token);
      };
      const queueId = request.params.request_id;
      if (isString(queueId) && queueId && runtimeId.current) {
        trackAnswer(gateway.call("approval.respond", { session_id: runtimeId.current, request_id: queueId, choice }).catch(respond));
      } else {
        respond();
      }
    },
    [answerFailed, keepRequest, removeRequest, trackAnswer],
  );

  const answerClarify = useCallback(
    (request: ServerRequest, answers: Record<string, string | null> | null) => {
      const token = openToken.current;
      removeRequest(request.id);
      if (isString(request.params.prompt_id)) {
        // One question per prompt; no answer (or a cancel) is the empty answer, which lets the agent go on.
        trackAnswer(chatCall("clarify.respond", {
          session_id: runtimeId.current,
          prompt_id: request.params.prompt_id,
          execution_generation: request.params.generation,
          answer: answers?.[request.params.prompt_id] ?? "",
        }).catch((e) => answerFailed(request, e, token)));
        return;
      }
      if (!gateway.respond(request.id, answers ? { answers, outcome: "submitted" } : { outcome: "cancelled" })) keepRequest(request);
    },
    [answerFailed, keepRequest, removeRequest, trackAnswer],
  );

  /** A key the agent asked for. An empty value declines. The value is sent once and never kept. */
  const answerSecret = useCallback(
    (request: ServerRequest, value: string) => {
      removeRequest(request.id);
      if (!gateway.respond(request.id, { value })) keepRequest(request);
    },
    [keepRequest, removeRequest],
  );

  /** Declines a request Talaria does not answer, so the agent stops waiting for it. */
  const skipRequest = useCallback(
    (request: ServerRequest) => {
      removeRequest(request.id);
      if (!gateway.respondError(request.id, -32000, "skipped in Talaria")) keepRequest(request);
    },
    [keepRequest, removeRequest],
  );

  // ---- Live events --------------------------------------------------------------------------

  // sessions.changed comes several times per reply: refetch the list at most once a second, and
  // not at all while the tab is hidden (once when it shows again).
  const listTimer = useRef<number | null>(null);
  const listDirty = useRef(false);
  const listChangedSoon = useCallback(() => {
    if (document.hidden) {
      listDirty.current = true;
      return;
    }
    if (listTimer.current !== null) return;
    listTimer.current = window.setTimeout(() => {
      listTimer.current = null;
      if (document.hidden) listDirty.current = true;
      else listChanged();
    }, 1000);
  }, [listChanged]);

  useEffect(() => {
    let hiddenAt = document.hidden ? Date.now() : null;
    const onVisibility = () => {
      // Gathered deltas switch between frames and the hidden-tab timer.
      flushDeltas();
      if (document.hidden) {
        hiddenAt ??= Date.now();
        return;
      }
      // Away a while: list events may have been missed (a frozen tab reads nothing), so read it anyway.
      const away = hiddenAt !== null && Date.now() - hiddenAt > LIST_AFTER_HIDDEN_MS;
      hiddenAt = null;
      if (listDirty.current || away) {
        listDirty.current = false;
        listChanged();
      }
      recovery.current!.nudge();
    };
    // Back in the window or on the network: a read that is waiting to be tried again goes now.
    const onReturn = () => recovery.current!.nudge();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      if (listTimer.current !== null) window.clearTimeout(listTimer.current);
      listTimer.current = null;
      cancelDeltaFlush();
    };
  }, [cancelDeltaFlush, flushDeltas, listChanged]);

  useEffect(() => {
    // A frame from the socket. While a resume is awaited, frames of chats are held and applied after
    // its answer (`attach`), which describes the chat as it was before them.
    const onEvent = (event: GatewayEvent) => {
      if (event.session_id && !BROADCASTS.has(event.type) && heldFrames.hold(event)) return;
      applyChatEvent(event);
    };
    const applyChatEvent = (event: GatewayEvent, replayed?: { asks: ServerRequest[] }) => {
      const p = (event.payload ?? {}) as Record<string, any>;
      // Broadcasts first: they are not addressed to the open chat.
      if (event.type === "sessions.changed") {
        listChangedSoon();
        return;
      }
      if (event.type === "skills.changed") {
        loadCatalog();
        return;
      }
      if (event.type === "approval.cancelled") {
        const ids = Array.isArray(p.request_ids) ? p.request_ids : [];
        setRequests((list) => list.filter((r) => !(r.method === "approval" && ids.includes(r.params.request_id))));
        return;
      }
      if (event.type === "session.reclaimed") {
        if (isString(p.session_id)) viewing.delete(p.session_id);
        if (p.session_id === runtimeId.current) {
          runtimeId.current = null;
          markRunning(false);
          resync();
        }
        return;
      }
      if (!event.session_id || event.session_id !== runtimeId.current) return;
      // The server fell too far behind on this socket and ended its subscription to the chat; the
      // socket itself is fine, so no reconnect will come. Read the chat again and attach.
      if (event.type === "session.replay_gap") {
        viewing.delete(event.session_id);
        resync();
        return;
      }
      // Already applied: a replay and the frames after it can carry the same event.
      if (!replayCursor.admit(event)) return;
      if (isNumber(event.execution_generation)) generation.current = Math.max(generation.current, event.execution_generation);

      switch (event.type) {
        case "approval.request":
        case "clarify.request": {
          const request = promptRequest(p, event.execution_generation);
          if (!request) return;
          // A replayed one may have been answered meanwhile: noted only if the resume still has it.
          if (replayed) replayed.asks.push(request);
          else {
            noteOpenChat("ask");
            notify(t.notifyNeedsApproval, titleRef.current || "", `talaria-ask-${request.id}`);
          }
          setRequests((list) => (list.some((r) => r.id === request.id) ? list : [...list, request]));
          return;
        }
        case "approval.settled":
        case "clarify.settled":
          if (isString(p.prompt_id)) removeRequest(p.prompt_id);
          return;
        // Whether a reply runs: a replay leaves that to the resume after it.
        case "message.start":
          staleInfo.current = 0;
          if (!replayed) markRunning(true);
          break;
        case "message.delta":
        case "reasoning.delta":
        case "tool.start":
          if (!replayed && !runningRef.current) markRunning(true);
          break;
        case "message.complete":
          staleInfo.current = 1;
          // A replayed end may be long past and read elsewhere: no notice for it.
          if (!replayed) {
            markRunning(false);
            noteOpenChat("reply");
            notify(titleRef.current || t.notifyReplyDone, isString(p.text) ? p.text : t.notifyReplyDone, `talaria-chat-${event.session_id}`);
          }
          if (p.usage) setUsage((prev) => mergeUsage(prev, p.usage));
          break;
        case "error":
          if (!replayed) markRunning(false);
          break;
        case "session.info": {
          applyInfo(p);
          applyQueue(p);
          if (p.lazy !== true) markInfoSeen();
          if (!replayed && p.running === true) {
            if (!runningRef.current) markRunning(true);
            const history = historyRef.current;
            updateLive((prev) => withStartedPrompt(prev, p, history));
          }
          // An admitted prompt that is about to start is not idle. A held queue or an unknown
          // execution can stay idle with pending inputs until the user acts.
          const blocked = queueRef.current.held || queueRef.current.pending.some((input) => input.status === "unknown");
          if (p.running === false && (blocked || !(Array.isArray(p.pending) && p.pending.length > 0))) {
            if (staleInfo.current > 0) staleInfo.current--;
            else if (!replayed && runningRef.current) {
              markRunning(false);
              flushDeltas();
              settle();
            }
          }
          return;
        }
        case "session.usage":
          if (p.usage) setUsage((prev) => mergeUsage(prev, p.usage));
          return;
        case "session.title":
          if (isString(p.title)) setTitle(p.title);
          listChanged();
          return;
        case "request.cancel":
          if (isString(p.id)) removeRequest(p.id);
          return;
        case "notification.show":
          if (isString(p.text)) setNotice(p.text);
          return;
      }

      if (BATCHED_EVENTS.has(event.type)) queueDelta(event);
      else updateLive((prev) => applyEvent(prev, event));
      // A replay settles once, after it (resyncOnce).
      if (!replayed && (event.type === "message.complete" || event.type === "error")) {
        settle();
        listChanged();
      }
    };
    chatEvent.current = applyChatEvent;
    const offEvent = gateway.onEvent(onEvent);
    const offRequest = gateway.onRequest((request) => {
      // Requests for chats open elsewhere are left for the client that owns them.
      if (request.params.session_id !== runtimeId.current) return;
      noteOpenChat("ask");
      notify(t.notifyNeedsApproval, titleRef.current || "", `talaria-ask-${request.id}`);
      setRequests((list) => (list.some((r) => r.id === request.id) ? list : [...list, request]));
    });
    return () => {
      offEvent();
      offRequest();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyInfo, applyQueue, flushDeltas, listChanged, listChangedSoon, loadCatalog, markRunning, queueDelta, removeRequest, resync, settle, updateLive]);

  // ---- Model and usage ----------------------------------------------------------------------

  const configSet = useCallback(
    (key: string, value: string) => {
      const token = openToken.current;
      const call = chatCallsFor();
      return withSession(async (sid) => {
        await waitForInfo();
        if (token !== openToken.current) throw new ConnectionLost("Chat changed");
        return call("config.set", { session_id: sid, key, value }, 60_000);
      });
    },
    [waitForInfo, withSession],
  );

  const setModel = useCallback(
    async (provider: string, model: string) => {
      setError(null);
      setSettingError(null);
      setApplying("model");
      const token = openToken.current;
      try {
        // The chat must exist (and its agent be built) before its model can change.
        const change = (confirm?: string) =>
          withSession(async (sid) => {
            await waitForInfo();
            if (token !== openToken.current) throw new ConnectionLost("Chat changed");
            return mutateSession(sid, "model", { provider, model, ...(confirm ? { confirm } : {}) });
          });
        let reply = await change();
        if (token !== openToken.current) return;
        if (reply?.confirm_required) {
          if (!window.confirm(String(reply.confirm_message ?? t.confirmModel))) return;
          // The gateway names the consent it wants back.
          reply = await change(isString(reply.confirm) ? reply.confirm : undefined);
          if (token !== openToken.current) return;
        }
        setInfo((prev) => ({ ...prev, model, provider }));
        if (reply?.deferred) setNotice(t.modelNextTurn);
        if (isString(reply?.warning) && reply.warning) setNotice(reply.warning);
      } catch (e) {
        if (token === openToken.current) {
          setError(message(e));
          setSettingError(message(e));
        }
      } finally {
        if (token === openToken.current) setApplying(null);
      }
    },
    [waitForInfo, withSession],
  );

  const setReasoning = useCallback(
    async (level: string) => {
      setError(null);
      setSettingError(null);
      // A chat with no messages yet takes it when it is made; no empty chat is created for it.
      if (!runtimeId.current && !storedId.current) {
        pendingModel.current.reasoning = level;
        setInfo((prev) => ({ ...prev, reasoning_effort: level }));
        return;
      }
      setApplying("reasoning");
      const token = openToken.current;
      try {
        let reply: any;
        try {
          reply = await configSet("reasoning", level);
        } catch (e) {
          // Some gateways refuse the setting verb for this key and take it as a change to the chat.
          const reason = e instanceof RpcError ? ((e.data as { reason?: string } | undefined)?.reason ?? e.message) : "";
          if (token !== openToken.current || reason !== "invalid_params" || !runtimeId.current) throw e;
          await mutateSession(runtimeId.current, "reasoning", { effort: level });
        }
        if (token !== openToken.current) return;
        setInfo((prev) => ({ ...prev, reasoning_effort: isString(reply?.value) ? reply.value : level }));
      } catch (e) {
        if (token === openToken.current) {
          setError(message(e));
          setSettingError(message(e));
        }
      } finally {
        if (token === openToken.current) setApplying(null);
      }
    },
    [configSet],
  );

  /** How fast this chat's replies are served. New chats start with the same speed. */
  const setSpeed = useCallback(
    async (speed: string) => {
      setError(null);
      setSettingError(null);
      if (!runtimeId.current && !storedId.current) {
        pendingModel.current.speed = speed;
        setInfo((prev) => ({ ...prev, service_tier: speed }));
        return;
      }
      setApplying("speed");
      const token = openToken.current;
      try {
        const reply = await configSet("fast", speed);
        if (token !== openToken.current) return;
        setInfo((prev) => ({ ...prev, service_tier: isString(reply?.value) ? reply.value : speed }));
      } catch (e) {
        if (token === openToken.current) {
          setError(message(e));
          setSettingError(message(e));
        }
      } finally {
        if (token === openToken.current) setApplying(null);
      }
    },
    [configSet],
  );

  // ---- Message actions ----------------------------------------------------------------------

  const react = useCallback(
    async (rowId: number, emoji: string | null) => {
      const row = rows.current.get(rowId);
      if (!row || !runtimeId.current) return;
      const before = row.display_metadata?.reactions ?? [];
      const mine = before.find((r) => r.author === "user");
      const optimistic: Reaction[] = before.filter((r) => r.author !== "user");
      if (emoji && mine?.emoji !== emoji) optimistic.push({ emoji, author: "user" });
      const token = openToken.current;
      const put = (reactions: Reaction[]) => {
        // Another chat's rows, or a row a reload replaced: read it again rather than write an old copy.
        if (token !== openToken.current) return;
        const current = rows.current.get(rowId);
        if (!current) return;
        rows.current.set(rowId, { ...current, display_metadata: { ...(current.display_metadata ?? {}), reactions } });
        rebuild();
      };
      put(optimistic);
      try {
        const reply = await withSession((sid) =>
          chatCall("message.react", { session_id: sid, row_id: rowId, emoji: emoji ?? null, author: "user" }),
        );
        if (Array.isArray(reply?.reactions)) put(reply.reactions);
      } catch (e) {
        put(before);
        if (token === openToken.current) setError(message(e));
      }
    },
    [rebuild, withSession],
  );

  const quote = useCallback((text: string) => {
    const quoted = text
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    setDraft((current) => `${current ? `${current}\n\n` : ""}${quoted}\n\n`);
  }, []);

  /** A new chat holding this one's messages up to `rowId`. Opened when it exists. */
  const branch = useCallback(
    async (rowId: number) => {
      const parent = storedId.current;
      if (!parent || runningRef.current) return;
      setError(null);
      setNotice(t.branching);
      const extra = new Gateway();
      try {
        // Every page, so the branch has the whole history up to this message.
        const all = new Map(rows.current);
        for (let offset = all.size; ; ) {
          const page = await loadMessages(parent, offset);
          const before = all.size;
          for (const row of page.messages) all.set(row.id, row);
          if (page.messages.length < PAGE_SIZE || all.size === before) break;
          offset = all.size;
        }
        const seeds = branchSeeds([...all.values()], rowId);
        // session.create attaches its socket to the child, so it gets a socket of its own.
        const params = {
          parent_session_id: parent,
          messages: seeds,
          cols: 80,
          idempotency_key: uuid(),
          source: "desktop",
          profile: chatProfile(),
        };
        let reply;
        try {
          reply = await extra.call("session.create", params, 60_000);
        } catch (e) {
          if (!(e instanceof RpcError && e.code === 4000)) throw e;
          const { source: _drop, ...rest } = params;
          reply = await extra.call("session.create", rest, 60_000);
        }
        setNotice(null);
        listChanged();
        if (isString(reply?.stored_session_id)) await openChat(reply.stored_session_id, botRef.current ?? undefined);
      } catch (e) {
        setNotice(null);
        setError(message(e));
      } finally {
        extra.close();
      }
    },
    [listChanged, openChat],
  );

  /**
   * Edits an earlier message: Hermes takes back that message and everything after it, and its words
   * come back to the message box. The turn is checked in a fresh snapshot first, and the rewind is
   * fenced by that snapshot's revision and turn, so it never takes back something else.
   */
  const editMessage = useCallback(
    async (rowId: number, shown: string): Promise<boolean> => {
      const id = storedId.current;
      if (!id || runningRef.current || compressing || rewinding) return false;
      const count = turnsFrom(historyRef.current, rowId);
      const ask = count > 1 ? t.editConfirmMany.replace("{n}", String(count - 1)) : t.editConfirm;
      if (!window.confirm(ask)) return false;
      const token = openToken.current;
      const call = chatCallsFor();
      setError(null);
      setRewinding(true);
      try {
        const words = await withSession(async () => {
          const resumed = await call("session.resume", { session_id: id }, 60_000);
          resumeSeen(resumed);
          const snapshot = readRewindSnapshot(resumed);
          if (token !== openToken.current) throw new ConnectionLost("Chat changed");
          // The message is not there as shown any more: nothing is taken back.
          if (!snapshot || !rewindMatches(snapshot, rowId, shown)) throw new RpcError(4000, "invalid_params");
          const receipt = await call(
            "session.mutate",
            {
              session_id: snapshot.sessionId,
              expected_revision: snapshot.revision,
              expected_generation: snapshot.generation,
              request_id: uuid(),
              operation: "rewind",
              payload: { target_message_id: rowId },
            },
            60_000,
          );
          if (!isNumber(receipt?.rewound_count) || receipt.rewound_count <= 0) throw new RpcError(4000, "invalid_params");
          return shown.trim();
        });
        if (token !== openToken.current) return false;
        setDraft((current) => withRestoredTurn(words, current));
        // Command output and agent cards placed after a message that is gone go with it.
        await settle();
        if (token !== openToken.current) return true;
        const kept = new Set(historyRef.current.map((item) => item.key));
        setExtras((list) => list.filter((extra) => extra.after === null || kept.has(extra.after)));
        listChanged();
        return true;
      } catch (e) {
        if (token !== openToken.current) return false;
        const known = rewindRefusal(e);
        setError(known ? t[known] : message(e));
        return false;
      } finally {
        if (token === openToken.current) setRewinding(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [compressing, listChanged, rewinding, settle, withSession],
  );

  const canEdit =
    !rewinding &&
    editAllowed({ open: connection === "open", running, compressing, requests: requests.length, waiting: waiting.length, queued: serverQueue.pending.length });

  // A visible transcript: the stored items with the live part laid over them (`overlayLive`), and
  // the extras. Kept as the same array until one of its parts changes, so the view can skip work.
  const liveItems = live.items;
  const items = useMemo(() => {
    const { history: visibleHistory, tail } = overlayLive(history, liveItems, running);
    const list: Item[] = [];
    const placed = new Set<Extra>();
    const extrasAt = (key: string | null) =>
      extras.filter((extra) => extra.after === key && !placed.has(extra) && placed.add(extra));
    const covered = new Set(extras.map((extra) => extra.covers));
    for (const extra of extrasAt(null)) list.push(extra.item);
    for (const item of visibleHistory) {
      if (!covered.has(item.key)) list.push(item);
      for (const extra of extrasAt(item.key)) list.push(extra.item);
    }
    for (const extra of extras) if (!placed.has(extra)) list.push(extra.item);
    list.push(...tail);
    return list;
  }, [history, extras, liveItems, running]);

  /** The banner's Resend: the text and files come back to the composer together. */
  const unsentRef = useRef(unsent);
  unsentRef.current = unsent;
  const resendUnsent = useCallback(() => {
    const held = unsentRef.current;
    setUnsentItem(null);
    if (held) giveBack(held.text, held.attachments);
  }, [giveBack]);
  /** Kept for callers that set or clear the banner by text alone. */
  const setUnsent = useCallback((text: string | null) => setUnsentItem(text === null ? null : { text, attachments: [] }), []);

  return {
    selected,
    title,
    items,
    hasOlder,
    loadingOlder,
    loadOlder,
    loading,
    historyReady,
    running,
    stopping,
    compressing,
    status: live.status,
    todos: live.todos,
    requests,
    composerPaused,
    error,
    setError,
    notice,
    setNotice,
    unsent: unsent ? unsent.text || unsent.attachments[0]?.name || "…" : null,
    setUnsent,
    resendUnsent,
    connection,
    info,
    infoComplete,
    applying,
    settingError,
    uploading,
    usage,
    catalog,
    draft,
    pending,
    draftIds,
    pendingCounts,
    ...input,
    waiting,
    waitingHeld,
    serverQueue,
    lostInput,
    actingOnQueue,
    actOnQueue,
    removeWaiting,
    editWaiting,
    releaseWaiting,
    bot,
    ofBot,
    openChat,
    openBot,
    newTopic,
    hasNewDraft,
    newChat,
    startFolder,
    defaultStart,
    setDefaultStart,
    chooseStartFolder,
    closeChat,
    send,
    steer,
    redirect,
    stop,
    compress,
    answerApproval,
    answerClarify,
    answerSecret,
    skipRequest,
    setModel,
    setReasoning,
    setSpeed,
    react,
    quote,
    branch,
    editMessage,
    canEdit,
    openModelPicker,
    storedId,
  };
}

export type Chat = ReturnType<typeof useChat>;

/** Usage updates can lack the context numbers: absent means unknown, so keep the last ones. */
function mergeUsage(prev: Usage | null, next: Usage): Usage {
  return { ...(prev ?? {}), ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== null)) };
}

