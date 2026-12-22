import { splitQuotes } from "./Quote";
import { restartGateway } from "./mgmt";
import { askConfirm } from "./question";
import { Outboxes, type Outbox, type Unconfirmed, type Unsent, type Waiting } from "./outboxes";
export type { Unsent, Waiting } from "./outboxes";
import { useDrafts, useTabDrafts } from "./useDrafts";
// Everything about the open chat: history, the live reply, sending, prompts from the server,
// model and usage. Protocol: hermes-talaria docs/api/02-chat-streaming.md and
// docs/features/chat-controls.md.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import type { Reaction } from "./api";
import { branchRows, useChatHistory } from "./useChatHistory";
import type { Pending } from "./attachments";
import { submitPrompt, type Submission } from "./chatSend";
import { typedCommand, routeCommand } from "./commands";
import { useChatUpdates } from "./useChatUpdates";
import { useChatQueue } from "./useChatQueue";
import { ConnectionLost, Gateway, RpcError, type ConnectionState, type GatewayEvent, type ServerRequest } from "./gateway";
import { BotChatUnsure, resolveBotChat, type Bot } from "./bots";
import { Flight } from "./flight";
import { admittedSubmissions, withResumedSteers, resumeSettingsReady, afterRelease, afterReplay, interruptParams, mayRelease, mergeRequests, newestRow, overlayLive, toolIndex, withExtras, placeKept, Recovery, recoveryVerdict, redirectOutcome, rejoinLive, rejoinTarget, routeMessage, settleLive, stillAsked, storedSince, unstoredSame, withStartedPrompt, type RecoveryJob, type Sent, type SentMark } from "./chatFlow";
import { ownChatOf, readLastChat, saveLastChat } from "./lastChat";
import { historyPreview, previewMemory, previewTarget, previewSite, type PreviewMark } from "./chatPreview";
import { addLocalUser, replyPhase, applyEvent, applyEvents, BATCHED_EVENTS, emptyLive, type LiveState } from "./live";
import { recentReply, ReplyPrefixes, restoreReply, settlesQueueOnly } from "./replyRecovery";
import { chatProfile, selectedProfile, session, setChatProfile } from "./sdk";
import { credentialRequest } from "./credentials";
import { recordNotice, type NoticeKind } from "./noticeLog";
import { interruptedRow, editAllowed, readRewindSnapshot, reasonOf, rewindMatches, rewindRefusal, turnsFrom, withRestoredTurn } from "./rewind";
import { notify } from "./notify";
import { t } from "./strings";
import { branchSeeds, type Attachment, type Item, type UserItem } from "./transcript";
import { uploadForChat } from "./hostUploads";
import { formatSize, httpStatus, message, uuid } from "./util";
import { ChatSession } from "./chatSession";
import { promptRequest, resumeRequests, useChatPrompts } from "./useChatPrompts";
import { mergeUsage, type Usage } from "./chatUsage";

// One socket for the whole tab, kept for as long as the page is open.
export const gateway = new Gateway();

export type { Usage } from "./chatUsage";
export { promptRequest } from "./useChatPrompts";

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
function chatCallsFor(profile = chatProfile(), socket = gateway): typeof chatCall {
  return (method, params, timeoutMs) => socket.call(method, { profile, ...params }, timeoutMs);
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
async function mutateSession(id: string, operation: string, payload: Record<string, unknown>, timeoutMs = 60_000, socket = gateway, signal?: AbortSignal) {
  const call = chatCallsFor(chatProfile(), socket);
  const snapshot = await call("session.resume", { session_id: id, omit_messages: true }, 60_000);
  signal?.throwIfAborted();
  if (socket === gateway) resumeSeen(snapshot);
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


/** Events about the gateway or another chat, handled whatever is open: never held for a resume. */
const BROADCASTS = new Set(["sessions.changed", "skills.changed", "approval.cancelled", "session.reclaimed"]);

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

const settingScope = (label: string) => label + " · " + t.chatSettingScope;

export function useTabMessages() {
  const drafts = useTabDrafts();
  const [boxes, setBoxes] = useState(() => new Outboxes());
  return { drafts, boxes, clear: () => { drafts[1](new Map()); setBoxes(new Outboxes()); } };
}

// The original input belongs to this tab. Never reconstruct files from expanded chat text.
type EditableSend = Unsent & { id: string; admitted?: boolean; generation?: number };

export function useChat(onListChanged: () => void, { drafts, boxes }: ReturnType<typeof useTabMessages>) {
  const { hasNewDraft, current: composer, selected, setSelected: selectDraft, draft, pending, setDraft, setPending, input, draftIds } = useDrafts(drafts);
  const [livePreview, setPreview] = useState<PreviewMark & { sessionId: string; profile: string; restored?: boolean } | null>();
  const [dismissed, setDismissed] = useState<PreviewMark>();
  const offered = useRef<string | undefined>(undefined);
  const [live, setLive] = useState<LiveState>(emptyLive);
  const [extras, setExtras] = useState<Extra[]>([]);
  // A replay or a stored receipt can replace the last row. Only an explicit
  // submission or a local command should take a reader back to the bottom.
  const [scrollRequest, requestLatest] = useState(0);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [pendingBranch, setPendingBranch] = useState<{ parent: string; rowId: number; retries: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [compressing, setCompressing] = useState(false);
  /** A message is being taken back (edit): nothing else may change the chat meanwhile. */
  const [rewinding, setRewinding] = useState(false);
  const originals = useRef(new Map<string, EditableSend>());
  const activeSend = useRef<EditableSend | undefined>(undefined);
  const [restored, setRestored] = useState(0);
  const [editRequest, requestEdit] = useState<EditableSend>();
  const editing = useRef<EditableSend | undefined>(undefined);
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
const { catalog, listChanged, listChangedSoon, loadCatalog } = useChatUpdates(gateway, onListChanged);
  // Tab-local only. The composer key includes the agent and follows session.create.
  const [, repaint] = useState(0);
  const currentBox = useCallback(() => boxes.at(composer.current.key), [boxes]);
  const changed = useCallback(() => repaint(n => n + 1), []);
  const setSelected = useCallback((id: string | null, created = false) => {
    const old = composer.current.key;
    selectDraft(id, created);
    boxes.select(old, composer.current.key, created);
    changed();
  }, [selectDraft, boxes, changed]);
  const { waiting, steering, held: waitingHeld, unsent: undelivered } = currentBox();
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
  const leaveComposer = () => {
    const box = currentBox();
    if (box.waiting.length) box.held = true;
    if (uncertain.current) box.unsure.push(uncertain.current);
  };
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

  const [chatSession] = useState(() => new ChatSession());
  const storedId = useRef<string | null>(null);
  const openToken = useRef(0);
  const openSearch = useRef<string | undefined>(undefined);
  const restoreQueued = useCallback((text: string, attachments?: Pending[]) => {
    if (attachments?.length) input.setPending(current => [...current, ...attachments]);
    if (!text) return;
    input.setDraft(current => {
      const a = splitQuotes(current, true);
      const b = splitQuotes(text);
      return a.prefix + b.blocks.map(block => block + "\n\n").join("") + [a.body, b.body].filter(Boolean).join("\n");
    });
  }, [input]);
  const { admitted, queueRef, serverQueue, applyQueue, resetQueue, lostInput, actingOnQueue, actOnQueue } =
    useChatQueue(gateway, chatCall, chatSession, storedId, openToken, setError, restoreQueued, currentBox);
  const trackAnswer = useCallback((work: Promise<unknown>) => {
    const token = openToken.current;
    setAnswering((count) => count + 1);
    void work.finally(() => {
      if (openToken.current === token) setAnswering((count) => count - 1);
    });
  }, []);
  const { requests, setRequests, removeRequest, answerApproval, answerClarify, answerSecret, skipRequest } =
    useChatPrompts(gateway, chatCall, chatSession, openToken, setError, trackAnswer);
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
  /** Notes, for the notification panel, that the open chat was answered or asks something. Refs only: safe from any effect. */
  const noticeTarget = (): import("./Notices").NoticeTarget | undefined => {
    const own = ownRef.current ? botRef.current : null;
    if (own) return { where: "bot", title: own, profile: own, id: own };
    if (storedId.current) return { where: "chat", title: titleRef.current ?? "", profile: chatProfile() ?? "default", id: storedId.current };
  };
  const noteOpenChat = (kind: NoticeKind) => {
    const target = noticeTarget();
    if (target) recordNotice({ kind, ...target });
    return target;
  };
  const announced = useRef(new Set<string>());
  const announceRequest = (request: ServerRequest) => {
    const seen = announced.current;
    const key = JSON.stringify([chatProfile(), storedId.current, request.id]);
    if (seen.has(key)) return;
    if (seen.size >= 100) seen.delete(seen.values().next().value!);
    seen.add(key);
    if (credentialRequest(request.method)) notify(t.credentialsPending, "", "talaria-credential", noticeTarget());
    else {
      notify(t.notifyNeedsApproval, titleRef.current || "", `talaria-ask-${request.id}`, noteOpenChat("ask"));
    }
  };
  /** Making or attaching the chat's session, shared by everything that needs one while it is under way. */
  const starting = useRef(new Flight<string>()).current;
  /** The message on its way to the gateway, from its uploads to the gateway taking the prompt. */
  const sending = useRef<Promise<unknown> | null>(null);
  const { historyReady, history, historyRef, rows, hasOlder, loadingOlder, loadOlder, reloadNewest, resetHistory, rebuild, historySignal } = useChatHistory(storedId, setError);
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
  const prefixes = useRef(new ReplyPrefixes()).current;
  /**
   * The socket's handler for the open chat's events, which a replay goes through as well. A replayed
   * frame (`replayed`) changes the transcript only: it neither settles, nor says whether a reply runs
   * (the resume after it does), nor notifies; approvals and questions it brings are noted in `asks`.
   */
  const chatEvent = useRef<(event: GatewayEvent, replayed?: { asks: ServerRequest[] }) => void>(() => {});
  /** Every message.complete is followed by one session.info {running:false} that may come late. */
  const staleInfo = useRef(0);
  const finishEdit = useRef<(sent: EditableSend, ready: Promise<void>) => void>(() => {});
  const runningRef = useRef(false);
  const notifiedEnd = useRef(false);
  const infoWaiters = useRef<(() => void)[]>([]);
  const infoSeen = useRef(false);
  const liveRef = useRef(live);
  liveRef.current = live;
  runningRef.current = running;

  const markRunning = useCallback((value: boolean) => {
    if (value) notifiedEnd.current = false;
    runningRef.current = value;
    // A probe of a silent socket waits once more while a reply runs (gateway.ts `wake`).
    gateway.working = value;
    setRunning(value);
    if (!value) {
      if (activeSend.current) originals.current.delete(activeSend.current.id);
      activeSend.current = editing.current = undefined;
      requestEdit(undefined);
      setStopping(false);
    }
  }, []);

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
    const token = openToken.current;
    try {
      await settleOnce();
    } catch {
      if (token === openToken.current) recovery.current!.request("settle");
    }
  }, [settleOnce]);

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
      if (!replayed && chatSession.runtimeId) {
        prefixes.save(profile, storedId.current, chatSession.runtimeId, chatSession.cursor.position(chatSession.runtimeId),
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
      let recovered: Awaited<ReturnType<typeof recentReply>> | undefined;
      const result = await chatSession.resume(call, id, () => token === openToken.current, (result) => {
        if (isString(result.stored_session_id) && result.stored_session_id) storedId.current = result.stored_session_id;
        else if (isString(result.session_key)) storedId.current = result.session_key;
        applyInfo(result.info);
        applyQueue(result, true);
        if (resumeSettingsReady(result)) markInfoSeen();
        markRunning(result.running === true);
        const history = historyRef.current;
        const box = currentBox();
        if (!result.running) delete box.steers;
        const steers = box.steers;
        updateLive((prev) => {
          const joined = withStartedPrompt(rejoinLive(prev, before.keys, result.todo_state ?? null), result, history);
          return withResumedSteers(recovered ? restoreReply(joined, recovered) : joined, result, steers);
        });
        setRequests(resumeRequests(result));
      }, event => chatEvent.current(event), async result => {
        if (!replayed && result.running === true && typeof result.session_id === "string" &&
            typeof result.replay_epoch === "string" && result.replay_epoch &&
            Number.isSafeInteger(result.last_sequence) && result.last_sequence > 0) {
          const at = { epoch: result.replay_epoch, seq: result.last_sequence };
          const saved = prefixes.take(profile, id, result.session_id, at);
          recovered = await recentReply(call, result.session_id, at, saved);
        }
      });
      if (!result || token !== openToken.current) return false;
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
    [applyInfo, applyQueue, chatSession, currentBox, flushDeltas, markRunning, setRequests, updateLive],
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
      if (token !== openToken.current) return;
      const replay = await chatSession.replay(call);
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
        for (const ask of stillAsked(asks, resumeRequests(result))) {
          announceRequest(ask);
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
        if (state !== "open") {
          requestEdit(undefined);
          editing.current = undefined;
          recovery.current!.pause();
        }
        // Another socket: a viewer of no chat yet.
        if (state !== "open" || reconnected) chatSession.viewing.clear();
        // A first connection that opens late is no reconnection, but a chat whose attach failed
        // while it was down still has to be attached.
        if (state === "open" && (reconnected || recovery.current!.wanted)) {
          resync();
        }
      }),
    [resync],
  );

  // A resume sent outside `attach` (a model change, a compression, an edit) makes the socket a viewer
  // of the chat too. On a socket that was not one yet, what Hermes published before it is not
  // coming, and no replay from the count would bring it: the next resync reads the rows instead.
  useEffect(() => {
    resumeSeen = (snapshot) => chatSession.sawResume(snapshot);
    return () => {
      resumeSeen = () => {};
    };
  }, [chatSession]);

  // Signed in again: what was refused meanwhile (the chat that was being opened, the list) is read again.
  useEffect(
    () =>
      session.onChange((signedOut) => {
        if (signedOut) return;
        resync();
      }),
    [resync],
  );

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

  // A deleted profile remounts Screens without going through openChat. Invalidate
  // callbacks before history cleanup aborts a read and its rejection reaches recovery.
  const endChat = useCallback(() => {
    openToken.current++;
    openSearch.current = undefined;
    storedId.current = null;
    chatSession.reset();
    originals.current.clear();
    recovery.current!.reset();
  }, [chatSession]);
  useLayoutEffect(() => endChat, [endChat]);

  const resetChat = useCallback(() => {
    if (runningRef.current) {
      prefixes.save(chatProfile(), storedId.current, chatSession.runtimeId, chatSession.cursor.position(chatSession.runtimeId),
        applyEvents(liveRef.current, deltaQueue.current));
    }
    endChat();
    setRewinding(false);
    setPendingBranch(null);
    offered.current = undefined;
    setPreview(undefined);
    setDismissed(undefined);
    setAnswering(0);
    setSettling(false);
    startRef.current = null;
    setStartFolder(null);
    if (uncertain.current) currentBox().unsure.push(uncertain.current);
    setNotice(null);
    resetHistory();
    uncertain.current = null;
    sentLog.current = [];
    // Deltas still gathered belong to the chat being left.
    cancelDeltaFlush();
    deltaQueue.current = [];
    staleInfo.current = 0;
    infoSeen.current = false;
    setInfoComplete(false);
    setApplying(null);
    setSettingError(null);
    setUploading(null);
    setLive(emptyLive());
    setExtras([]);
    notifiedEnd.current = false;
    markRunning(false);
    setCompressing(false);
    setRequests([]);
    setError(null);
    setLoading(false);
    setInfo({});
    pendingModel.current = {};
    setUsage(null);
    setTitle(null);
    resetQueue();
  }, [cancelDeltaFlush, markRunning, resetQueue]);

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
    async (id: string, bot?: string, own = false, search?: string) => {
      resetChat();
      openSearch.current = search;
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
          if (!(await reloadNewest(id))) return;
        } catch (e) {
          // The remembered chat was deleted: start a new one instead of showing an error.
          if (httpStatus(e) === 404) {
            if (token === openToken.current) {
              saveLastChat(null);
              resetChat();
              leaveBot();
              setSelected(null);
            }
            return;
          }
          throw e;
        }
        if (token !== openToken.current) return;
        setLoading(false);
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
    if (chatSession.runtimeId) return Promise.resolve(chatSession.runtimeId);
    return starting.run(openToken.current, startSession);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyInfo, applyQueue, attach]);

  async function startSession(): Promise<string> {
    if (storedId.current) {
      if (await attach(storedId.current, openToken.current)) {
        // Rows stored between the last read and this attach reached neither: read them, not waiting.
        settle();
      }
      if (!chatSession.runtimeId) throw new ConnectionLost("Chat closed");
      return chatSession.runtimeId;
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
    chatSession.created(result);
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
          chatSession.runtimeId = null;
          return call(await ensureSession());
        }
        throw e;
      }
    },
    [ensureSession],
  );

  // ---- Sending ------------------------------------------------------------------------------

  const submit = useCallback(
    (text: string, attachments: Pending[], queued: boolean, progress: Submission, original = text) => {
      const profile = chatProfile();
      const call = chatCallsFor(profile);
      const token = openToken.current;
      const current = () => token === openToken.current;
      const sent = { id: progress.id, text: original, attachments };
      originals.current.set(sent.id, sent);
      if (!queued) activeSend.current = sent;
      return withSession(async (session) => {
        const reply = await submitPrompt(call, { session, text, attachments, queued, progress, current, upload: async (file) => {
          setUploading(file.name);
          try { return await uploadForChat(file, profile); }
          catch (error) { throw new Error(file.name + " · " + message(error)); }
          finally { if (current()) setUploading(null); }
        } });
        if (current() && isNumber(reply?.execution_generation)) chatSession.generation = Math.max(chatSession.generation, reply.execution_generation);
        return reply;
      }).catch(error => {
        originals.current.delete(sent.id);
        throw error;
      });
    },
    [withSession],
  );

  /** Shows a message as sent, and notes what the stored rows held then, to tell it later from the same words said before. */
  const showUser = useCallback((text: string, attachments: Pending[], tag?: UserItem["tag"]) => {
    requestLatest(n => n + 1);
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
    async (text: string, attachments: Pending[], shownText = text, releasing = false, original = shownText): Promise<"sent" | "refused" | "unsure" | "moved"> => {
      const token = openToken.current;
      setError(null);
      const box = currentBox();
      const shown = showUser(shownText, attachments);
      const key = shown.key;
      markRunning(true);
      const progress = { submitted: false, id: uuid() };
      const flight = submit(text, attachments, false, progress, original);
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
  }, [setWaiting]);

  const addOutput = useCallback((command: string, text: string, warning?: string) => {
    requestLatest(n => n + 1);
    const after = historyRef.current[historyRef.current.length - 1]?.key ?? null;
    setExtras((list) => [...list, { item: { kind: "output", key: localKey("o"), command, text, warning }, after }]);
  }, []);

  const stop = useCallback((confirmedPrompt?: string, edit?: EditableSend) => {
    const allowed = () => confirmedPrompt ? stopGuard.current.prompt === confirmedPrompt : !stopGuard.current.paused;
    if (!allowed()) return;
    const token = openToken.current;
    // A new chat's first message has no session yet, and no turn until the gateway has taken it.
    const start = chatSession.runtimeId ? null : starting.pending(token);
    if (!chatSession.runtimeId && !start) return;
    setStopping(true);
    const call = chatCallsFor();
    const interrupt = async () => {
      await gateway.connect();
      const id = chatSession.runtimeId;
      if (!id || token !== openToken.current || !runningRef.current) return;
      if (!allowed() || (edit && (activeSend.current !== edit || edit.generation !== chatSession.generation))) {
        requestEdit(undefined);
        setStopping(false);
        return;
      }
      editing.current = edit;
      return call("session.interrupt", interruptParams(id, chatSession.generation));
    };
    const settled = (work: Promise<unknown> | null) => (work ? work.then(() => {}, () => {}) : Promise.resolve());
    (start
      ? settled(start)
          .then(() => settled(sending.current))
          // Nothing to stop when the chat was left, never came to be, or the message was refused.
          .then(() => (token === openToken.current && chatSession.runtimeId && runningRef.current ? interrupt() : undefined))
      : interrupt()
    )?.catch((e) => {
      if (token !== openToken.current) return;
      if (edit && editing.current !== edit) return;
      editing.current = undefined;
      requestEdit(undefined);
      setStopping(false);
      setError(message(e));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape may arrive even before the first upload or session.create finishes.
  // Wait for Hermes to name this exact submission as the running input.
  const generation = editRequest?.generation;
  useEffect(() => {
    if (editRequest && (activeSend.current !== editRequest || composerPaused)) requestEdit(undefined);
    else if (editRequest && generation && !stopping) {
      stop(undefined, editRequest);
    }
  }, [editRequest, generation, stopping, composerPaused, stop]);

  // Capture the destination before awaiting the acknowledgement, even if the user leaves.
  const rememberSteer = useCallback((text: string) => {
    const box = currentBox();
    const { runtimeId: runtime, generation, cursor } = chatSession;
    const epoch = cursor.position(runtime)?.epoch;
    return () => {
      if (!runtime || !epoch || !generation) return;
      const old = box.steers;
      const texts = old && old.runtime === runtime && old.generation === generation && old.epoch === epoch ? old.texts : [];
      box.steers = { runtime, generation, epoch, texts: [...texts, text] };
    };
  }, [chatSession, currentBox]);

  const steer = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      setDraft("");
      const token = openToken.current;
      const call = chatCallsFor();
      const key = showUser(text, [], "steered").key;
      const accepted = rememberSteer(text);
      try {
        const reply = await withSession((sid) => call("session.steer", { session_id: sid, text, execution_generation: chatSession.generation }));
        if (reply?.status === "queued") accepted();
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
    [dropLocal, queueLocal, rememberSteer, sendNow, showUser, withSession],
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
        reply = await withSession((sid) => call("session.redirect", { session_id: sid, text, execution_generation: chatSession.generation }));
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

  // This local command targets the same gateway as Settings. Never send it as a
  // prompt, defer it to a later turn, or retry the POST on a lost connection.
  const restarting = useRef(false);
  const restart = useCallback(async (typed = false) => {
    if (restarting.current) return;
    const target = composer.current;
    restarting.current = true;
    try {
      if (!await askConfirm(t.restartConfirm, t.restartGateway) || target !== composer.current) return;
      if (gateway.state !== "open") return setNotice(t.notConnected);
      setNotice(t.restarting);
      const result = await restartGateway();
      if (target !== composer.current) return;
      if (result.ok !== true) return setNotice(t.actionFailed);
      if (typed) setDraft(value => value.trim().toLowerCase() === "/restart" ? "" : value);
      setNotice(t.restartRequested);
    } catch (e) {
      if (target === composer.current) setNotice(message(e));
    } finally {
      restarting.current = false;
    }
  }, [setDraft]);

  /** The composer's send: a command, a message now, or a message held until the reply ends. */
  const send = useCallback(async () => {
    const text = draft.trim();
    const files = pending;
    if (rewinding || editRequest || applying || uploading || (!text && files.length === 0)) return;
    const large = files.filter((file) => file.kind === "host");
    const target = composer.current;
    if (large.length && !await askConfirm(t.hostUploadAsk + "\n\n" +
      large.map((file) => file.name + " · " + formatSize(file.size)).join("\n"))) return;
    if (target !== composer.current) return;
    const command = typedCommand(text, catalog);
    if (command === "/restart") {
      if (files.length || text.toLowerCase() !== "/restart") return setNotice(t.commandUnavailable);
      return restart(true);
    }
    if (command && files.length === 0) {
      setDraft("");
      await runCommand(text);
      return;
    }
    setDraft("");
    setPending([]);
    const route = routeMessage({
      running: runningRef.current,
      compressing,
      hasRuntime: !!chatSession.runtimeId,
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
      const images = files.filter(f => f.kind === "image");
      const entry = { images, submitted: false };
      if (images.length) box.photos.set(progress.id, entry);
      try {
        const reply = await submit(text, files, true, progress, draft);
        entry.submitted = true;
        if (reply?.status && reply.status !== "queued") box.photos.delete(progress.id);
      } catch (e) {
        entry.submitted = true;
        if (!(e instanceof ConnectionLost && progress.submitted)) box.photos.delete(progress.id);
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
      await sendNow(text, files, text, false, draft);
    }
  }, [rewinding, editRequest, applying, catalog, restart, uploading, compressing, draft, giveBack, pending, queueLocal, resync, runCommand, sendNow, submit]);

  // Waiting messages go one at a time once nothing is running.
  useEffect(() => {
    if (currentBox().steering || loading || (selected && !chatSession.runtimeId) || currentBox().unsure.length || uncertain.current || unsent || waiting !== currentBox().waiting) return;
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
  }, [steering, selected, loading, unsent, running, compressing, waitingHeld, connection, waiting, sendNow, serverQueue, lostInput]);

  // A local row stays in place until acknowledged. Block automatic release if the
  // current turn ends while the RPC is in flight, including across chat switches.
  const steerWaiting = useCallback(async (id: string) => {
    const box = currentBox();
    const item = box.waiting.find(row => row.id === id);
    const session_id = chatSession.runtimeId;
    if (!session_id || box.held || !item?.text.trim() || item.attachments.length || box.steering ||
        !runningRef.current || gateway.state !== "open") return;
    const accepted = rememberSteer(item.text);
    box.steering = id;
    changed();
    setError(null);
    try {
      const reply = await chatCall("session.steer", { session_id, text: item.text, execution_generation: chatSession.generation });
      if (reply?.status === "queued") {
        accepted();
        box.waiting = box.waiting.filter(row => row !== item);
        if (!box.waiting.length) box.held = false;
        if (box === currentBox()) showUser(item.text, [], "steered");
      } else if (box === currentBox()) setNotice(t.historyChanged);
    } catch (e) {
      if (!(e instanceof RpcError)) box.held = true;
      if (box === currentBox()) setError(e instanceof RpcError ? message(e) : t.steerUnsure);
    } finally {
      delete box.steering;
      changed();
    }
  }, [changed, chatSession, currentBox, rememberSteer, showUser]);

  const takeBackWaiting = useCallback(
    (id: string) => {
      if (currentBox().steering) return;
      const item = currentBox().waiting.find(w => w.id === id);
      if (!item) return;
      setWaiting(list => list.filter(w => w.id !== id));
      restoreQueued(item.text, item.attachments);
    },
    [currentBox, setWaiting, restoreQueued],
  );
  const releaseWaiting = useCallback(() => setWaitingHeld(false), []);
  // ---- Live events --------------------------------------------------------------------------

  useEffect(() => {
    const onVisibility = () => {
      // Gathered deltas switch between frames and the hidden-tab timer.
      flushDeltas();
      if (document.hidden) return;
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
      cancelDeltaFlush();
    };
  }, [cancelDeltaFlush, flushDeltas]);

  useEffect(() => {
    // A frame from the socket. While a resume is awaited, frames of chats are held and applied after
    // its answer (`attach`), which describes the chat as it was before them.
    const onEvent = (event: GatewayEvent) => {
      if (event.session_id && !BROADCASTS.has(event.type) && chatSession.frames.hold(event)) return;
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
        if (isString(p.session_id)) chatSession.viewing.delete(p.session_id);
        if (p.session_id === chatSession.runtimeId) {
          chatSession.runtimeId = null;
          markRunning(false);
          resync();
        }
        return;
      }
      if (!event.session_id || event.session_id !== chatSession.runtimeId) return;
      // The server fell too far behind on this socket and ended its subscription to the chat; the
      // socket itself is fine, so no reconnect will come. Read the chat again and attach.
      if (event.type === "session.replay_gap") {
        chatSession.viewing.delete(event.session_id);
        resync();
        return;
      }
      // Already applied: a replay and the frames after it can carry the same event.
      if (!chatSession.cursor.admit(event) || settlesQueueOnly(event)) return;
      if (isNumber(event.execution_generation)) chatSession.generation = Math.max(chatSession.generation, event.execution_generation);

      let interrupted: EditableSend | undefined;
      switch (event.type) {
        case "preview.open": {
          const mark = previewTarget(p.url, p.label);
          const sessionId = storedId.current;
          if (mark && sessionId) {
            const profile = chatProfile() ?? "";
            if (replayed) {
              const saved = previewMemory(profile, sessionId);
              if (saved?.closed && (!saved.path || saved.path === mark.path)) return;
            }
            setDismissed(undefined);
            offered.current = mark.path;
            previewMemory(profile, sessionId, mark);
            setPreview({ ...mark, sessionId, profile, restored: !!replayed });
          }
          return;
        }
        case "preview.close":
          if (!p.url || (offered.current && offered.current === previewTarget(p.url)?.path)) {
            if (storedId.current && offered.current)
              previewMemory(chatProfile() ?? "", storedId.current, { path: offered.current, closed: true });
            offered.current = undefined;
            setPreview(null);
          }
          return;
        case "approval.request":
        case "clarify.request": {
          const request = promptRequest(p, event.execution_generation);
          if (!request) return;
          // A replayed one may have been answered meanwhile: noted only if the resume still has it.
          if (replayed) replayed.asks.push(request);
          else announceRequest(request);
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
        case "error": {
          const complete = event.type === "message.complete";
          if (complete) staleInfo.current = 1;
          // A replay changes the transcript only. An error and its matching end are one turn.
          if (!replayed) {
            if (!notifiedEnd.current && (complete || runningRef.current) && p.status !== "interrupted") {
              notifiedEnd.current = true;
              const failed = !complete || p.status === "error";
              notify(titleRef.current || t.notifyReplyDone, failed ? t.agent_failed : isString(p.text) ? p.text : t.notifyReplyDone, `talaria-chat-${event.session_id}`, document.hidden ? noteOpenChat("reply") : undefined);
            }
            const edit = editing.current;
            if (edit && complete && p.status === "interrupted" && edit.generation === event.execution_generation) {
              interrupted = edit;
            }
            delete currentBox().steers;
            markRunning(false);
          }
          if (complete && p.usage) setUsage((prev) => mergeUsage(prev, p.usage));
          break;
        }
        case "session.info": {
          applyInfo(p);
          applyQueue(p);
          if (!replayed && Array.isArray(p.pending)) {
            const ids = new Set(admittedSubmissions(p));
            for (const [id, sent] of originals.current) {
              if (ids.has(id)) sent.admitted = true;
              else if (sent.admitted) originals.current.delete(id);
            }
            const started = p.pending.find((row: any) => row?.status === "started" && !row.steering && !row.automation);
            if (started && p.running === true) {
              const sent = originals.current.get(started.input_id);
              if (sent) sent.generation = event.execution_generation;
              activeSend.current = sent;
              changed();
            }
          }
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
          listChangedSoon();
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
        const ready = settle();
        if (interrupted) finishEdit.current(interrupted, ready);
        listChanged();
      }
    };
    chatEvent.current = applyChatEvent;
    const offEvent = gateway.onEvent(onEvent);
    const offRequest = gateway.onRequest((request) => {
      // Requests for chats open elsewhere are left for the client that owns them.
      if (request.params.session_id !== chatSession.runtimeId) return;
      announceRequest(request);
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
      setNotice(null);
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
          if (!await askConfirm(String(reply.confirm_message ?? t.confirmModel))) return;
          // The gateway names the consent it wants back.
          reply = await change(isString(reply.confirm) ? reply.confirm : undefined);
          if (token !== openToken.current) return;
        }
        if (reply?.confirm_required) return;
        setInfo((prev) => ({ ...prev, model, provider }));
        const scope = reply?.deferred ? t.modelNextTurn : settingScope(t.model);
        setNotice(isString(reply?.warning) && reply.warning ? scope + " " + reply.warning : scope);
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
      setNotice(null);
      // A chat with no messages yet takes it when it is made; no empty chat is created for it.
      if (!chatSession.runtimeId && !storedId.current) {
        pendingModel.current.reasoning = level;
        setInfo((prev) => ({ ...prev, reasoning_effort: level }));
        setNotice(settingScope(t.thinkingLevel));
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
          if (token !== openToken.current || reason !== "invalid_params" || !chatSession.runtimeId) throw e;
          await mutateSession(chatSession.runtimeId, "reasoning", { effort: level });
        }
        if (token !== openToken.current) return;
        setInfo((prev) => ({ ...prev, reasoning_effort: isString(reply?.value) ? reply.value : level }));
        setNotice(settingScope(t.thinkingLevel));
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

  /** Reply speed for this chat only. */
  const setSpeed = useCallback(
    async (speed: string) => {
      setError(null);
      setSettingError(null);
      setNotice(null);
      if (!chatSession.runtimeId && !storedId.current) {
        pendingModel.current.speed = speed;
        setInfo((prev) => ({ ...prev, service_tier: speed }));
        setNotice(settingScope(t.replySpeed));
        return;
      }
      setApplying("speed");
      const token = openToken.current;
      try {
        const reply = await configSet("fast", speed);
        if (token !== openToken.current) return;
        setInfo((prev) => ({ ...prev, service_tier: isString(reply?.value) ? reply.value : speed }));
        setNotice(settingScope(t.replySpeed));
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
      if (!row || !chatSession.runtimeId) return;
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
    const quoted = text.trim()
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    setDraft((current) => {
      const { prefix, body } = splitQuotes(current, true);
      return prefix + quoted + "\n\n" + body;
    });
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".tl-composer .tl-input")?.focus());
  }, []);

  const branching = useRef(false);
  /** A new chat holding this one's messages up to `rowId`. Opened when it exists. */
  const createBranch = useCallback(
    async (parent: string, rowId: number, retries: number) => {
      if (parent !== storedId.current || runningRef.current || branching.current) return;
      setPendingBranch(null);
      branching.current = true;
      setError(null);
      setNotice(t.branching);
      const extra = new Gateway();
      const signal = historySignal();
      const profile = chatProfile();
      try {
        let child: unknown;
        if (gateway.sessionAuthority) {
          const reply = await mutateSession(parent, "branch", { through_message_id: rowId }, 60_000, extra, signal);
          child = reply?.branched_session_id;
        } else {
          const all = await branchRows(parent, rows.current, signal, profile ?? "");
          if (signal.aborted) return;
          const seeds = branchSeeds(all, rowId);
          // session.create attaches its socket to the child, so it gets a socket of its own.
          const params = {
            parent_session_id: parent,
            messages: seeds,
            cols: 80,
            idempotency_key: uuid(),
            source: "desktop",
            profile,
          };
          let reply;
          try {
            reply = await extra.call("session.create", params, 60_000);
          } catch (e) {
            if (signal.aborted || !(e instanceof RpcError && e.code === 4000)) throw e;
            const { source: _drop, ...rest } = params;
            reply = await extra.call("session.create", rest, 60_000);
          }
          child = reply?.stored_session_id;
        }
        if (signal.aborted) return;
        if (!isString(child) || !child || child === parent) throw Error(t.failed);
        listChanged();
        await openChat(child, botRef.current ?? undefined);
        if (storedId.current === child) setNotice(t.branchCreated);
      } catch (e) {
        if (signal.aborted) return;
        setNotice(null);
        // The gateway may still be settling the turn, or have started a queued one.
        // Only retry an explicit refusal, never a lost response to a creation request.
        if (e instanceof RpcError && e.code === 4001 && e.message === "session_busy" && retries < 3) {
          setPendingBranch({ parent, rowId, retries: retries + 1 });
        } else setError(message(e));
      } finally {
        branching.current = false;
        extra.close();
      }
    },
    [historySignal, listChanged, openChat],
  );

  const branch = useCallback((rowId: number) => {
    const parent = storedId.current;
    if (!parent || branching.current || pendingBranch) return;
    if (runningRef.current) setPendingBranch({ parent, rowId, retries: 0 });
    else void createBranch(parent, rowId, 0);
  }, [createBranch, pendingBranch]);

  // Wait across back-to-back turns. Changing chats drops the request in resetChat.
  useEffect(() => {
    if (!pendingBranch || running || connection !== "open" || loading || compressing || composerPaused) return;
    const { parent, rowId, retries } = pendingBranch;
    const timer = window.setTimeout(() => void createBranch(parent, rowId, retries), 350 * 2 ** retries);
    return () => window.clearTimeout(timer);
  }, [pendingBranch, running, connection, loading, compressing, composerPaused, createBranch]);

  /**
   * Edits an earlier message: Hermes takes back that message and everything after it, and its words
   * come back to the message box. The turn is checked in a fresh snapshot first, and the rewind is
   * fenced by that snapshot's revision and turn, so it never takes back something else.
   */
  const rewind = useCallback(
    async (target: { rowId: number; shown: string } | { sent: EditableSend; ready: Promise<void> }): Promise<boolean> => {
      const id = storedId.current;
      if (!id || runningRef.current || compressing || rewinding) return false;
      const token = openToken.current;
      if ("rowId" in target) {
        const count = turnsFrom(historyRef.current, target.rowId);
        const ask = count > 1 ? t.editConfirmMany.replace("{n}", String(count - 1)) : t.editConfirm;
        if (!await askConfirm(ask) || token !== openToken.current || runningRef.current) return false;
      }
      const call = chatCallsFor();
      setError(null);
      setRewinding(true);
      try {
        // Let the interrupted reply settle before reading the revision to mutate.
        if ("ready" in target) await target.ready;
        if (token !== openToken.current) return false;
        await withSession(async () => {
          const resumed = await call("session.resume", { session_id: id }, 60_000);
          resumeSeen(resumed);
          const snapshot = readRewindSnapshot(resumed);
          if (token !== openToken.current) throw new ConnectionLost("Chat changed");
          // The message is not there as shown any more: nothing is taken back.
          const rowId = snapshot && ("sent" in target
            ? interruptedRow(snapshot, target.sent.id, target.sent.generation)
            : rewindMatches(snapshot, target.rowId, target.shown) ? target.rowId : undefined);
          if (!snapshot || rowId == null || runningRef.current || resumed.running || ("sent" in target && resumed.pending?.length))
            throw new RpcError(4000, "invalid_params");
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
        });
        if (token !== openToken.current) return false;
        if ("shown" in target) setDraft((current) => withRestoredTurn(target.shown.trim(), current));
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

  finishEdit.current = (sent, ready) => {
    // Give the local input back even if a newer turn prevents a safe rewind.
    setDraft(current => {
      if (!current) return sent.text;
      const a = splitQuotes(sent.text, true);
      const b = splitQuotes(current, true);
      return a.prefix + b.prefix + withRestoredTurn(a.body, b.body);
    });
    setRestored(n => n + 1);
    if (sent.attachments.length) setPending(files => [...sent.attachments, ...files]);
    if (waiting.length || queueRef.current.pending.length) setError(t.busyChat);
    else void rewind({ sent, ready });
  };

  const canEdit =
    !rewinding &&
    editAllowed({ open: connection === "open", running, compressing, requests: requests.length, waiting: waiting.length, queued: serverQueue.pending.length });

  // Most live deltas leave the stored rows alone. Keep their indexes and rendered rows then.
  const tools = useMemo(() => toolIndex(history), [history]);
  const { history: visibleHistory, tail } = useMemo(
    () => overlayLive(history, live.items, running, tools),
    [history, live.items, running, tools],
  );
  const storedItems = useMemo(() => withExtras(visibleHistory, extras), [visibleHistory, extras]);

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

  // Restored offers are links, never an instruction to run a page. Keep the target stable
  // while paging older messages so the open document stays attached to its button.
  const profile = chatProfile() ?? "";
  const storedPreview = useMemo(() => historyPreview(history), [history]);
  const cached = useMemo(() => selected ? previewMemory(profile, selected) : undefined, [profile, selected, openToken.current]);
  const last = storedPreview ?? cached;
  // Closing a shortcut applies only to that occurrence. A later row may reuse the URL.
  const closed = dismissed ?? cached;
  const hidden = closed?.closed && (closed.rowId != null ? closed.rowId === last?.rowId : closed.path === last?.path);
  const path = last && !last.closed && !hidden ? last.path : undefined;
  const preview = useMemo(() => livePreview !== undefined ? livePreview :
    selected && path && historyReady ? { path, label: last?.label, sessionId: selected, profile, restored: true } : null,
    [livePreview, selected, path, last?.label, profile, historyReady]);
  offered.current = preview?.path;
  const site = preview && previewSite(preview.path);
  const dismissPreview = () => {
    if (!preview) return;
    const mark = { path: preview.path, closed: true, rowId: storedPreview?.path === preview.path ? storedPreview.rowId : undefined };
    previewMemory(preview.profile, preview.sessionId, mark);
    offered.current = undefined;
    // Do not uncover an older history shortcut underneath a dismissed live event.
    setDismissed(last ? { path: last.path, closed: true, rowId: last.rowId } : mark);
    setPreview(undefined);
  };

  return {
    dismissPreview,
    preview: site ? null : preview,
    website: site && { site, label: preview?.label },
    selected,
    title,
    scrollRequest,
    storedItems,
    tail,
    itemCount: storedItems.length + tail.length,
    hasOlder,
    historyReady,
    loadingOlder,
    loadOlder,
    loading,
    running,
    restored,
    stopping: stopping || !!editRequest,
    rewinding,
    stopEdit: running && activeSend.current && !editRequest && !stopping && !composerPaused && !compressing && connection === "open"
      ? () => requestEdit(activeSend.current) : undefined,
    compressing,
    phase: connection === "open" && (running || requests.length) ? replyPhase(live.items, !!requests.length) : undefined,
    status: live.status,
    todos: live.todos,
    requests,
    composerPaused,
    error,
    setError,
    notice,
    setNotice,
    restart,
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
    leaveComposer,
    ...input,
    waiting,
    waitingHeld,
    queuedPhotos: currentBox().photos,
    serverQueue,
    lostInput,
    actingOnQueue,
    actOnQueue,
    steerQueued: async (input: typeof serverQueue.pending[number]) => {
      if (await actOnQueue(input, "steer")) showUser(input.text, [], "steered");
    },
    steerWaiting,
    steering,
    canSteerWaiting: !!chatSession.runtimeId && !waitingHeld && !stopping && !compressing,
    takeBackWaiting,
    releaseWaiting,
    bot,
    ofBot,
    openKey: openToken.current,
    openSearch: openSearch.current,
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
    branchPending: !!pendingBranch,
    cancelBranch: () => setPendingBranch(null),
    editMessage: (rowId: number, shown: string) => rewind({ rowId, shown }),
    canEdit,
    openModelPicker,
    storedId,
  };
}

export type Chat = ReturnType<typeof useChat>;
