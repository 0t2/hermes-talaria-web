import { useChatDeletion } from "./ChatDeletion";
import { useTheme } from "./theme";
import { fontStyle, useFontChoice } from "./fontChoice";
import { textSizeStyle, useTextSize } from "./textSize";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { Brand, setBrandHome, setSideCollapse } from "./BrandMark";
import { BotAvatar, BotList, useProjectTags } from "./BotList";
import { FILES_OPEN } from "./ops";
import { botName, useRoster, type Roster } from "./bots";
import { ChatList, liveStateOf, useChatList } from "./ChatList";
import { useRooms } from "./groups";
import { readLastChat, saveLastChat } from "./lastChat";
import { canCreateRoom, NewRoomDialog, RoomsSection } from "./RoomsList";
import { ModelMenu, UsageMenu } from "./ChatHeader";
import { Composer, useAddFiles } from "./Composer";
import { OpenReceipt } from "./ReceiptCard";
import { Conversation, type ReadingPlace } from "./Conversation";
import { sideChats } from "./feed";
import { GlobalSearch } from "./GlobalSearch";
import type { BotTab } from "./ProfileDialog";
import type { JobJump } from "./JobsView";
import { ArtifactsPanel } from "./Artifacts";
import type { SettingsTab } from "./SystemDialog";
import { Connection, connectionState, installLink, useConnected, useOnRecovery } from "./connection";
import { currentLanguage } from "./languages";
import { availability, sdk, selectedProfile, setSelectedProfile, session, setChatProfile } from "./sdk";
import { t } from "./strings";
import { nextGreeting } from "./greetings";
import { credentialRequest } from "./credentials";
import { gateway, useChat, useTabMessages } from "./useChat";
import { readReport } from "./inbox";
import { Markdown } from "./MarkdownView";
import { useDocumentViewer } from "./DocumentViewer";
import { useDialog } from "./dialog";
import { INBOX_PAGE, useInboxWatch } from "./inboxWatch";
import { NoticePanel, setBell, setBellToggle, type NoticeTarget } from "./Notices";
import { browserTitle } from "./noticeList";
import { RUNNING_STATUSES } from "./activeList";
import { pickedProfile, useNotices } from "./noticeFeed";
import { readFocusTarget, saveFocusTarget, useFocusMode, type FocusTarget } from "./focus";
import { FocusMore, FocusSide, FocusSwitcher, useSideCollapsed, useSidePeek } from "./FocusChrome";
import { Skeleton } from "./Skeleton";
import { ProfileSwitch } from "./ProfileSwitch";
import { StartFolderMenu, useDefaultProject } from "./startFolder";
import { lazyScreen, ScreenBoundary } from "./lazyScreen";

// Screens opened now and then are started the first time they are opened. They are in the same
// app.js as everything else (build.mjs makes one file): the import only puts off running them.
const SystemDialog = lazyScreen(() => import("./SystemDialog").then((m) => m.SystemDialog));
const FilesView = lazyScreen(() => import("./FilesView").then((m) => m.FilesView));
const JobsView = lazyScreen(() => import("./JobsView").then((m) => m.JobsView));
const TaskPreview = lazyScreen(() => import("./BoardView").then((m) => m.TaskPreview));
const BoardView = lazyScreen(() => import("./BoardView").then((m) => m.BoardView));
const RoomView = lazyScreen(() => import("./RoomView").then((m) => m.RoomView));
const NewBotDialog = lazyScreen(() => import("./BotAdmin").then((m) => m.NewBotDialog));
const FolderPicker = lazyScreen(() => import("./Projects").then((m) => m.FolderPicker));

// Preserve the existing Alt+1…4 shortcuts independently of tab order.
const MODES = ["chats", "files", "jobs", "boards", "inbox"] as const;
type Mode = (typeof MODES)[number] | "history";
const TOOLS: Mode[] = ["files", "jobs", "boards", "inbox"];

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

/**
 * A single recovery action for every screen. A sign-in opens in another tab so a message
 * being written or a file being edited stays here.
 */
function ConnectionBanner() {
  const link = React.useContext(Connection);
  const target = session.signedOut;
  const outage = link === "offline" || link === "socket";
  const [showSetup, setShowSetup] = useState(true);
  // A previously working site is often just waiting for a gateway restart.
  useEffect(() => {
    if (link === "ready") setShowSetup(false);
  }, [link]);
  useEffect(() => {
    if (!outage || showSetup) return;
    const timer = window.setTimeout(() => setShowSetup(true), 30_000);
    return () => window.clearTimeout(timer);
  }, [outage, showSetup]);
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    gateway.wake();
    try {
      await sdk.checkSession();
    } finally {
      setRetrying(false);
    }
  };
  const bar = useRef<HTMLDivElement>(null);
  const visible = usePageVisible();
  // The socket retries independently. HTTP can still be down after gateway.ready,
  // or fail on its own. Probe only the signed-in read, never replay a write.
  useEffect(() => {
    if (link !== "offline" || !visible) return;
    let stopped = false;
    let delay = 1_000;
    const probe = async () => {
      if (!availability.offline || session.signedOut) return;
      await sdk.checkSession();
      delay = Math.min(delay * 2, 15_000);
      if (!stopped) timer = window.setTimeout(probe, delay);
    };
    let timer = window.setTimeout(probe, delay);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [link, visible]);
  // The chat and the lists run on the socket, which outlives the sign-in: ask over HTTP now and
  // then while the tab is shown, and at once on coming back to it while signed out (from the
  // sign-in tab, most likely).
  useEffect(() => {
    let asked = Date.now();
    const ask = () => {
      asked = Date.now();
      void sdk.checkSession();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && (session.signedOut || availability.offline || Date.now() - asked >= SESSION_CHECK_MS)) ask();
    };
    const unsubscribe = gateway.onState((state) => {
      if (state === "open" && availability.offline) ask();
    });
    const timer = window.setInterval(() => document.visibilityState === "visible" && (!availability.offline || session.signedOut) && ask(), SESSION_CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, []);
  // The bar takes room at the top of the window: everything else starts below it (style.css,
  // `--tl-signed-out`), however many lines its text takes.
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node) return;
    const page = document.documentElement;
    const measure = () => page.style.setProperty("--tl-signed-out", `${node.offsetHeight}px`);
    measure();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(node);
    return () => {
      watch?.disconnect();
      page.style.removeProperty("--tl-signed-out");
    };
  }, [link, target, showSetup]);
  if (link === "ready" || link === "starting") return null;
  if (!target) return (
    <div ref={bar} className="tl-signed-out tl-disconnected" role={showSetup ? "alert" : "status"}>
      <span><strong>{showSetup ? t.notConnected : t.reconnecting}</strong> {showSetup && (link === "socket" ? t.checkSocket : t.checkProxy)}</span>
      <span>
        {showSetup && <a className="tl-inline-action" href={installLink(currentLanguage())} target="_blank" rel="noopener noreferrer">{t.installStep}</a>}
        <button className="tl-inline-action" onClick={retry} disabled={retrying}>{t.retry}</button>
      </span>
    </div>
  );
  return (
    <div ref={bar} className="tl-signed-out" role="alert">
      {t.signedOut}
      <a className="tl-inline-action" href={target} target="_blank" rel="noopener">
        {t.signIn}
      </a>
    </div>
  );
}

function ChatWelcome({ profile, roster }: { profile?: string; roster: Roster }) {
  const bot = profile
    ? roster.bots?.find(b => b.name === profile) ?? { name: profile }
    : roster.bots?.find(b => b.is_default) ?? roster.bots?.find(b => b.name === "default");
  const name = bot && botName(bot);
  const [greeting] = useState(() => nextGreeting(new Date().getHours()));
  return (
    <div className="tl-welcome">
      {bot && <>
        <BotAvatar bot={bot} avatars={roster.avatars} size={48} />
        <div className="tl-welcome-profile">
          <bdi>{name}</bdi>{name !== bot.name && <span> · <bdi>@{bot.name}</bdi></span>}
        </div>
      </>}
      <h2>{greeting}</h2>
    </div>
  );
}

type Settings = { tab: SettingsTab; credentials?: boolean; section?: BotTab; bot?: string | null };

/** How often the sign-in is checked over HTTP while the tab is shown. */
const SESSION_CHECK_MS = 60_000;

/**
 * The screens under a key: a new key builds them all again, so every list is read for the bot now
 * picked, as a page reload would do, without leaving the page. Settings stay open across it.
 */
export function App() {
  const socket = React.useSyncExternalStore(subscribeSocket, () => gateway.state);
  const offline = React.useSyncExternalStore(subscribeApi, () => availability.offline);
  const signedOut = React.useSyncExternalStore(subscribeSession, () => session.signedOut);
  const messages = useTabMessages();
  const [run, setRun] = useState<{ key: number; settings: Settings | null }>({ key: 0, settings: null });
  return (
    <Connection.Provider value={connectionState(socket, offline, signedOut)}>
      <Screens
        key={run.key}
        messages={messages}
        initialSettings={run.settings}
        onRestart={(settings) => {
          setChatProfile(null);
          setRun((prev) => ({ key: prev.key + 1, settings }));
        }}
      />
    </Connection.Provider>
  );
}

const subscribeSocket = (notify: () => void) => gateway.onState(notify);
const subscribeApi = (notify: () => void) => availability.onChange(notify);
const subscribeSession = (notify: () => void) => session.onChange(notify);

function Screens({ messages, initialSettings, onRestart }: {
  messages: ReturnType<typeof useTabMessages>;
  initialSettings: Settings | null;
  onRestart: (settings: Settings | null) => void;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const theme = useTheme();
  // How large the text is and which font it is set in: two properties on the root that style.css
  // hangs every font size and the text's family on.
  const font = useFontChoice();
  const textStyle = { ...textSizeStyle(useTextSize()), ...fontStyle(font) };
  // The monospace preset is a third wider than the others; style.css gives its tab labels room.
  const fontClass = font.face === "mono" ? "tl-font-mono" : "";
  const connected = useConnected();
  const stored = useChatList();
  const chat = useChat(stored.refresh, messages);
  // Live events can precede the next active_list poll. Never announce that gap as a reply.
  const activeOwner = chat.ofBot ?? pickedProfile();
  const list = useMemo(() => {
    if (!chat.selected || !chat.running || activeOwner !== pickedProfile() || stored.live.has(chat.selected)) return stored;
    return { ...stored, live: new Map(stored.live).set(chat.selected, "running" as const) };
  }, [stored, chat.selected, chat.running, activeOwner]);
  useDefaultProject(chat.setDefaultStart);
  const addFiles = useAddFiles(chat);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<Mode>(() => {
    const saved = readMode();
    return (MODES as readonly string[]).includes(saved ?? "") ? (saved as Mode) : "chats";
  });
  const [createProject, setCreateProject] = useState(false);
  const [browsingHistory, setBrowsingHistory] = useState(false);
  const [toolDetail, setToolDetail] = useState(false);
  // A new chat asked for from the list: on a phone, where one pane shows at a time, this is what
  // brings the empty conversation and its composer forward before anything is selected.
  const [composing, setComposing] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(() => {
    const last = readLastChat();
    return last?.room ? last.id : null;
  });
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(initialSettings);
  const setManaging = (bot: string | null) => setSettings(bot ? { tab: "bot", bot } : null);
  const [creatingBot, setCreatingBot] = useState(false);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const searchOpen = searchQuery !== null;
  const [previewTask, setPreviewTask] = useState<{ board?: string; id: string } | null>(null);
  const [taskJump, setTaskJump] = useState<{ board?: string; id: string } | null>(null);
  const [jobJump, setJobJump] = useState<JobJump | null>(null);
  const [showingFiles, setShowingFiles] = useState(false);
  const focus = useFocusMode();
  // A tab opened from focus mode's side panel; null shows the focused conversation.
  const [away, setAway] = useState<Mode | null>(null);
  const inFocus = focus && !away;
  const [sideOpen, setSideOpen] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useSideCollapsed();
  const [sidePeek, onPeekOver] = useSidePeek(sideCollapsed);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(readFocusTarget);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const roster = useRoster(gateway, true);
  const [filesProfile, setFilesProfile] = useState(pickedProfile);
  const [jobsProfile, setJobsProfile] = useState(pickedProfile);
  // A hidden profile remains valid. A deleted one must no longer scope any requests.
  useEffect(() => {
    const names = roster.names;
    const fallback = roster.bots?.find(bot => bot.is_default)?.name;
    if (!names || !fallback) return;
    if (selectedProfile() && !names.has(pickedProfile())) {
      messages.clear();
      setSelectedProfile(fallback);
      onRestart(settings ? { tab: settings.tab } : null);
      return;
    }
    if (!names.has(filesProfile)) setFilesProfile(pickedProfile());
    if (!names.has(jobsProfile)) setJobsProfile(pickedProfile());
  }, [roster.names, roster.bots, filesProfile, jobsProfile, onRestart, settings]);
  // Read on every screen: the notification bell counts the group chats that moved.
  const rooms = useRooms(true);
  useOnRecovery(() => {
    if (!document.hidden) void roster.refresh();
  });
  // Who can be seated in a group follows the bots: a new one can join, a deleted one cannot.
  const knownBots = useRef(roster.names);
  useEffect(() => {
    if (knownBots.current && roster.names && knownBots.current !== roster.names) rooms.recheck();
    knownBots.current = roster.names;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster.names]);
  const shown: Mode = focus ? away ?? "chats" : mode;
  const showTool = TOOLS.includes(shown);
  // A scheduled report whose notification was clicked: the Jobs screen opens on it.
  const [openReport, setOpenReport] = useState<string | null>(null);

  // The conversation focus mode shows: the last one chosen, or the bot in use when that one is gone.
  const fallbackBot: FocusTarget = { kind: "bot", profile: selectedProfile() ?? "default" };
  const target: FocusTarget = (() => {
    const want = focusTarget ?? fallbackBot;
    if (want.kind === "bot" && roster.bots && !roster.bots.some((b) => b.name === want.profile)) return fallbackBot;
    if (want.kind === "room" && rooms.rooms && !rooms.rooms.some((r) => r.room_id === want.id && !r.disbanded_at)) return fallbackBot;
    return want;
  })();
  const targetBot = target.kind === "bot" ? roster.bots?.find((b) => b.name === target.profile) : undefined;
  const targetKey = target.kind === "bot" ? `bot:${target.profile}` : `room:${target.id}`;
  const botHasChat = !!targetBot?.canonical_session;
  const rosterReady = !!roster.bots;

  useEffect(() => {
    if (!inFocus) return;
    if (target.kind === "room") {
      chat.closeChat();
      setRoomId(target.id);
      return;
    }
    setRoomId(null);
    if (!targetBot) return;
    // Never makes a bot's chat by looking at it: a bot without one shows "Start chatting".
    if (!botHasChat) {
      if (chat.bot !== targetBot.name) chat.closeChat();
      return;
    }
    if (chat.bot !== targetBot.name) chat.openBot(targetBot);
    // Reopen only when what is focused changes, not on every roster poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFocus, targetKey, rosterReady, botHasChat]);

  const pickFocus = (next: FocusTarget) => {
    saveFocusTarget(next);
    setFocusTarget(next);
  };

  const openRoom = (id: string) => {
    chat.closeChat();
    setRoomId(id);
    saveLastChat({ id, room: true });
  };

  const changeMode = useCallback((next: Mode) => {
    setMode(next);
    if (next !== "history") { setCreateProject(false); setBrowsingHistory(false); }
    setToolDetail(false);
    try {
      window.localStorage.setItem("talaria:mode", next);
    } catch {
      // Not remembered.
    }
  }, []);

  /** Opens a folder of the Hermes host in the Files tab. */
  const showFolder = useCallback(
    (folder: string) => {
      try {
        window.localStorage.setItem(FILES_OPEN, folder);
      } catch {
        // Opens where it last was.
      }
      // Focus mode shows a tab only as the one stepped away to.
      if (focus) setAway("files");
      changeMode("files");
    },
    [focus, changeMode],
  );

  const newFromList = useCallback(() => {
    setBrowsingHistory(false);
    setHeld(null);
    setRoomId(null);
    setComposing(true);
    chat.newChat();
    window.requestAnimationFrame(() => root.current?.querySelector<HTMLTextAreaElement>(".tl-composer textarea")?.focus());
  }, [chat.newChat]);

  // Keyboard shortcuts. Ctrl on Windows and Linux, ⌘ on a Mac.
  //   ⌘⇧O new chat · ⌘K search · Alt+1…5 switch tabs · Esc leaves the search field.
  const keys = useRef({ newChat: () => {}, changeMode });
  keys.current = {
    newChat: () => {
      if (!connected) return;
      if (focus) setAway("chats");
      changeMode("chats");
      newFromList();
    },
    changeMode: (next: Mode) => (focus ? setAway(next) : changeMode(next)),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".tl-modal-back, .tl-files-expanded, .tl-question-dialog")) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && e.shiftKey && !e.altKey && key === "o") {
        e.preventDefault();
        keys.current.newChat();
      } else if (mod && !e.shiftKey && !e.altKey && key === "k") {
        e.preventDefault();
        e.stopPropagation();
        setSearchQuery(e.target instanceof HTMLInputElement && e.target.closest(".tl-search") ? e.target.value : "");
      } else if (e.altKey && !mod && !e.shiftKey && /^Digit[1-5]$/.test(e.code)) {
        e.preventDefault();
        if (e.code === "Digit5") setSettings({ tab: "general" });
        else keys.current.changeMode(MODES[Number(e.code.slice(5)) - 1] as Mode);
      } else if (key === "escape" && (e.target as HTMLElement)?.closest?.(".tl-search")) {
        (e.target as HTMLElement).blur();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // A notice is a one-line message that goes away by itself.
  useEffect(() => {
    if (!chat.notice) return;
    const timer = window.setTimeout(() => chat.setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [chat.notice, chat.setNotice]);

  const owner = activeOwner;
  // A manual unread mark lasts until the user opens the chat again, even while it stays visible.
  const [held, setHeld] = useState<{ profile: string; id: string } | null>(null);
  const keepUnread = !!held && held.profile === owner && held.id === chat.selected && !roomId;
  useEffect(() => { if (!keepUnread) setHeld(null); }, [keepUnread, held]);
  const onUnread = useCallback((profile: string, id: string, unread: boolean) => {
    stored.reads.forget(profile, id);
    if (profile === owner && id === chat.selected) setHeld(unread ? { profile, id } : null);
  }, [stored.reads, owner, chat.selected]);

  const row = !chat.ofBot || chat.ofBot === pickedProfile() ? list.rows?.find((r) => r.id === chat.selected) : undefined;

  // A chat on screen is read, including a reply that lands while it is open. Not while the tab is hidden.
  const pageVisible = usePageVisible();
  const [foreignReport, setForeignReport] = useState<NoticeTarget | null>(null);
  const [failedRead, setFailedRead] = useState<string | null>(null);
  const [readStamp, setReadStamp] = useState<{ key: string; at: number } | null>(null);
  const [retryRead, setRetryRead] = useState(0);
  const positions = useRef(new Map<string, ReadingPlace>());
  const key = JSON.stringify([owner, chat.selected]);
  useEffect(() => setPreviewTask(null), [key, shown, roomId, foreignReport]);
  const visibleChat = !(shown === "history" && browsingHistory && window.matchMedia("(max-width: 720px)").matches) && !showTool && !roomId && !foreignReport && !keepUnread && pageVisible &&
    chat.historyReady && !chat.loading && chat.itemCount > 0;

  // Scheduled reports: read for the whole app, so one arriving on any screen is counted and announced.
  useInboxWatch((sessionId) => showReport(sessionId));

  const documentView = useDocumentViewer(JSON.stringify([key, shown, roomId, foreignReport?.id]), chat.preview, visibleChat);
  const filesVisible = showingFiles && !documentView.docked;

  // The notification bell: what waits for the user, on any bot, and what this browser saw happen.
  const onScreen = visibleChat && failedRead !== key;
  const needsCredentials = chat.requests.some(request => credentialRequest(request.method));
  const credential = useMemo(() => needsCredentials && chat.selected
    ? { profile: chat.ofBot || pickedProfile(), bot: chat.bot, id: chat.selected } : undefined,
    [needsCredentials, chat.selected, chat.ofBot, chat.bot]);
  const [inboxLimit, setInboxLimit] = useState(INBOX_PAGE);
  useEffect(() => { if (shown !== "inbox") setInboxLimit(INBOX_PAGE); }, [shown]);
  const notices = useNotices({
    inboxLimit: shown === "inbox" ? inboxLimit : 0,
    credential,
    list,
    roster,
    rooms,
    runningOther: chat.running && chat.ofBot ? chat.selected : null,
    openChat: onScreen && owner === pickedProfile() ? chat.selected : null,
    // Only a bot's own chat counts as that bot being on screen: another chat of its is `openOther`.
    openBot: onScreen && !roomId ? chat.bot : null,
    otherProfile: chat.ofBot,
    openOther: onScreen && !roomId && chat.ofBot ? chat.selected : null,
    openRoom: !showTool && pageVisible ? roomId : null,
    pageVisible,
  });
  const projects = useProjectTags(connected && (shown === "chats" || searchOpen), roster.bots ?? [], list, notices);
  useEffect(() => {
    if (shown === "chats" && list.view.kind !== "own") list.setView({ kind: "own" });
  }, [shown, list.view.kind, list.setView]);
  setBellToggle(() => setNoticesOpen((open) => !open));
  const hasRequests = notices.unread.some((item) => item.kind === "ask");
  useEffect(() => setBell(notices.total, noticesOpen, hasRequests), [notices.total, noticesOpen, hasRequests]);
  const showReport = (sessionId: string) => {
    setOpenReport(sessionId);
    // A terminal window stays open: leaving Files would close it and leave its shell running out
    // of reach. The report opens when Inbox is next shown.
    if (document.querySelector(".tl-terminal")) return;
    if (focus) setAway("inbox");
    else changeMode("inbox");
  };
  const otherRow = notices.otherChats?.get(owner)?.find(r => r.id === chat.selected);
  const currentRow = row ?? otherRow;
  const waiting = chat.requests.length > 0 || (owner === pickedProfile()
    ? !!row && ["waiting", "approval"].includes(liveStateOf(list.live, row) ?? "")
    : notices.otherActive.get(owner)?.some(active => active.session_key === chat.selected && (active.status === "waiting" || active.status === "approval")));
  const running = chat.running || (owner === pickedProfile()
    ? !!row && liveStateOf(list.live, row) === "running"
    : notices.otherActive.get(owner)?.some(s => s.session_key === chat.selected && RUNNING_STATUSES.has(s.status ?? "")));
  const needsRead = !waiting && (!currentRow || currentRow.last_read_at == null || (!running && !!currentRow.unread));
  const lastActive = running ? undefined : currentRow?.last_active;
  const mark = useRef(notices.markRead);
  mark.current = notices.markRead;
  useEffect(() => {
    const id = chat.selected;
    if (!id || !visibleChat) return;
    if (!needsRead) {
      setFailedRead(null);
      return;
    }
    let live = true;
    const at = Date.now() / 1000;
    mark.current({ kind: "reply", where: "chat", profile: owner, id, title: "" }).then(() => {
      if (live) {
        setReadStamp({ key, at });
        setFailedRead(null);
      }
    }).catch(() => { if (live) setFailedRead(key); });
    return () => { live = false; };
  }, [key, owner, chat.selected, visibleChat, needsRead, lastActive, retryRead]);

  const openNotice = (target: NoticeTarget) => {
    setNoticesOpen(false);
    setSideOpen(false);
    if (target.where === "chat" || target.where === "bot") setHeld(null);
    if (credential && onScreen && target.profile === credential.profile &&
        (target.where === "bot" ? credential.bot === target.id : target.where === "chat" && credential.id === target.id)) {
      document.querySelector(".tl-credential")?.scrollIntoView({ block: "center" });
      return;
    }
    const mine = target.profile === pickedProfile();
    if (target.where === "report") {
      if (mine) return showReport(target.id);
      setForeignReport(target);
      return;
    }
    if (target.where === "room") {
      if (!rooms.rooms?.some((room) => room.room_id === target.id)) return;
      if (focus) {
        pickFocus({ kind: "room", id: target.id, name: target.title });
        setAway(null);
      } else {
        changeMode("chats");
        openRoom(target.id);
      }
      return;
    }
    if (target.where === "bot") {
      const ofBot = roster.bots?.find((b) => b.name === target.profile);
      if (!ofBot) return;
      if (focus) {
        pickFocus({ kind: "bot", profile: ofBot.name });
        setAway(null);
      } else {
        changeMode("chats");
        setRoomId(null);
        chat.openBot(ofBot);
      }
      return;
    }
    if (focus) setAway("chats");
    changeMode("chats");
    setRoomId(null);
    chat.openChat(target.id, mine ? undefined : target.profile);
  };

  const caption = showTool ? null : roomId ? rooms.rooms?.find((room) => room.room_id === roomId)?.name
    : chat.bot ? t.feed_fixed : chat.selected ? chat.title || row?.title || otherRow?.title : null;
  const tabTitle = useMemo(() => {
    const states = [...list.live.values()];
    const others = [...notices.otherActive.values()].flat();
    return browserTitle({
      caption,
      profile: roomId ? null : owner,
      unread: notices.tabUnread,
      needsInput: chat.requests.length > 0 || roster.approvals.size > 0 || states.some((s) => s === "waiting" || s === "approval") ||
        others.some((s) => s.status === "waiting"),
      working: chat.running || roster.running.size > 0 || states.includes("running") ||
        others.some((s) => RUNNING_STATUSES.has(s.status ?? "")),
    });
  }, [caption, roomId, owner, notices.tabUnread, chat.requests.length, chat.running, roster.approvals, roster.running, list.live, notices.otherActive]);
  useEffect(() => {
    const original = document.title;
    return () => { document.title = original; };
  }, []);
  useEffect(() => { document.title = tabTitle; }, [tabTitle]);
  const bot = chat.bot ? roster.bots?.find((b) => b.name === chat.bot) : undefined;
  const title = chat.bot
    ? bot ? botName(bot) : chat.bot
    : chat.title || row?.title || row?.preview || (chat.selected ? "" : t.newChat);

  const activeTab = shown === "history" ? "chats" : shown;
  const switcher = useMemo(() => (
    <>
    {focus && away && (
      <button className="tl-focus-return" onClick={() => setAway(null)}>
        <Icon name="caret-left" /> {t.backToFocus}
      </button>
    )}
    <div className="tl-mode" role="tablist">
      {(
        [
          // The word on the tab, its icon, and the view's whole name where the tab's word is a shorter one.
          ["chats", t.tabChats, "chats", t.viewChats],
          ["inbox", t.tabInbox, "envelope", t.inbox],
          ["files", t.viewFiles, "folder", t.viewFiles],
          ["jobs", t.feed_routines, "clock", t.feed_routines],
          ["boards", t.viewBoards, "kanban", t.viewBoards],
          ["settings", t.tabSettings, "gear-six", t.system],
        ] as const
      ).map(([kind, label, icon, name]) => {
        // A tab says only that something in it is unread: the number is the bell's (style.css, "What waits for the reader").
        const unread = (kind === "chats" && notices.tabUnread > 0) || (kind === "inbox" && notices.countedReports > 0);
        return (
          <button
            key={kind}
            role={kind === "settings" ? "button" : "tab"}
            aria-selected={kind === "settings" ? undefined : activeTab === kind}
            aria-label={unread ? t.tabHasUnread.replace("{tab}", name) : name}
            className={activeTab === kind ? "tl-mode-on" : ""}
            title={name}
            onClick={() => kind === "settings" ? setSettings({ tab: "general" }) : focus ? setAway(kind) : changeMode(kind)}
          >
            <span className="tl-tab-icon">
              <Icon name={icon} />
              {unread && <span className="tl-tab-dot" />}
            </span>
            <span className="tl-tab-label">{label}</span>
          </button>
        );
      })}
    </div>
    </>
  ), [focus, away, activeTab, notices.tabUnread, notices.countedReports, changeMode]);
  const openFromList = useCallback((id: string, search?: string) => {
    setBrowsingHistory(false);
    setHeld(null);
    setRoomId(null);
    void chat.openChat(id, undefined, false, search);
  }, [chat.openChat]);
  const newInProject = useCallback((cwd: string, label: string) => {
    setBrowsingHistory(false);
    setRoomId(null);
    setComposing(true);
    chat.newChat({ cwd, label });
  }, [chat.newChat]);
  const deletion = useChatDeletion((profile, id) => {
    if (roomId || owner !== profile || chat.selected !== id) return;
    setBrowsingHistory(false);
    setHeld(null);
    setComposing(true);
    if (profile === pickedProfile()) chat.newChat();
    else {
      chat.newTopic(profile);
      saveLastChat(null);
    }
    requestAnimationFrame(() => root.current?.querySelector<HTMLTextAreaElement>(".tl-composer textarea")?.focus());
  }, (profile, id) => {
    if (profile === pickedProfile()) stored.removeRow(id);
    notices.removeChat(profile, id);
    notices.refresh();
  });

  const jumpTo = (next: Mode) => {
    setSideOpen(false);
    if (focus) setAway(next);
    else changeMode(next);
  };
  const jumpJob = (target: JobJump) => {
    if (target.kind === "job") setJobsProfile(target.profile ?? pickedProfile());
    setJobJump(target);
    jumpTo(target.kind === "inbox" ? "inbox" : "jobs");
  };
  const history = (create = false, kind: "own" | "platforms" | "archived" = "own") => {
    setCreateProject(create);
    list.setView({ kind });
    jumpTo("history");
    setBrowsingHistory(true);
    if (sideCollapsed) setSideCollapsed(false);
  };
  const dialogs = (
    <>
      {documentView.viewer}
      {previewTask && (
        <React.Suspense fallback={null}>
          <TaskPreview {...previewTask} close={() => setPreviewTask(null)} view={(board) => {
            setTaskJump({ board, id: previewTask.id });
            setPreviewTask(null);
            jumpTo("boards");
          }} />
        </React.Suspense>
      )}
      {searchOpen && (
        <GlobalSearch initial={searchQuery}
          bots={roster.bots}
          onClose={() => setSearchQuery(null)}
          recent={(roster.bots ?? []).flatMap(bot => {
            const rows = bot.name === pickedProfile() && list.view.kind === "own" ? list.rows : notices.otherChats?.get(bot.name);
            return sideChats(bot, rows ?? []).map(row => ({ ...row, profile: bot.name, session_id: row.id, project: projects.tags.get(bot.name)?.get(row.id) }));
          })}
          onChat={(id, profile, search) => {
            jumpTo("chats");
            setHeld(null);
            setRoomId(null);
            setComposing(false);
            void chat.openChat(id, profile === pickedProfile() ? undefined : profile, false, search);
          }}
          onJob={(job) => jumpJob({ kind: "job", id: job.id, profile: job.profile })}
          onBot={bot => { jumpTo("chats"); setHeld(null); setRoomId(null); chat.openBot(bot); }}
          commands={[
            { group: t.work_go, icon: "folder-open" as const, label: t.feed_history, keywords: "projects history folder " + t.projectFolderTitle, open: () => history() },
            { group: t.work_go, icon: "chat-plus" as const, label: t.newChat, keywords: t.add, open: () => { jumpTo("chats"); newFromList(); } },
            { group: t.work_go, icon: "folder-plus" as const, label: t.newProject, keywords: t.add, open: () => history(true) },
            { group: t.work_go, icon: "robot" as const, label: t.newBot, keywords: "new bot agent " + t.add, open: () => setCreatingBot(true) },
            ...(canCreateRoom(rooms) ? [{ group: t.work_go, icon: "users-three" as const, label: t.newRoom, keywords: t.add, open: () => { jumpTo("chats"); setCreatingRoom(true); } }] : []),
            { group: t.work_go, icon: "clock" as const, label: t.newJob, keywords: t.add, open: () => jumpJob({ kind: "new" }) },
            { group: t.work_go, icon: "plus" as const, label: t.envAdd, keywords: ".env api key " + t.add, open: () => setSettings({ tab: "bot", section: "environment" }) },
            { group: t.work_go, icon: "gear-six" as const, label: t.feed_manage, keywords: "bots profiles agents", open: () => setSettings({ tab: "bot" }) },
            { group: t.work_go, icon: "chats" as const, label: t.viewChats, open: () => jumpTo("chats") },
            { group: t.viewChats, label: t.viewArchived, open: () => history(false, "archived") },
            { group: t.viewChats, label: t.viewPlatforms, open: () => history(false, "platforms") },
            ...(rooms.rooms ?? []).filter(room => !room.disbanded_at).map(room => ({
              group: t.groupChats, label: room.name, open: () => { jumpTo("chats"); openRoom(room.room_id); },
            })),
            { group: t.work_go, icon: "files" as const, label: t.viewFiles, open: () => jumpTo("files") },
            { group: t.work_go, icon: "kanban" as const, label: t.viewBoards, open: () => jumpTo("boards") },
            { group: t.viewJobs, label: t.schedules, keywords: "schedules cron routines", open: () => jumpJob({ kind: "jobs" }) },
            { group: t.viewJobs, label: t.inbox, keywords: "inbox", open: () => jumpJob({ kind: "inbox" }) },
            { group: t.system, icon: "arrow-left" as const, label: t.dashboard, keywords: "Hermes dashboard", open: () => window.location.assign(dashboardHref()) },
            { group: t.system, label: t.settingsGeneral, keywords: [t.appearance, t.language, t.notifications, t.defaultAgent].join(" "), open: () => setSettings({ tab: "general" }) },
            { group: t.system, label: t.settingsStats, keywords: t.usage, open: () => setSettings({ tab: "usage" }) },
            { group: t.system, label: t.advanced, keywords: [t.plugins, t.shortcuts, t.gateway].join(" "), open: () => setSettings({ tab: "advanced" }) },
            ...([[ "info", t.tabInfo ], [ "providers", t.tabModel ], [ "environment", t.envTab ], [ "skills", t.tabSkills ], [ "hub", t.tabHub ], [ "tools", t.tabTools ], [ "mcp", t.tabMcp ]] as const)
              .map(([section, label]) => ({ group: t.system + " · " + t.settingsBots, label, open: () => setSettings({ tab: "bot", section }) })),
          ]}
        />
      )}
      {foreignReport && <ReportOverlay target={foreignReport} mark={notices.markRead} close={() => setForeignReport(null)} />}
      {noticesOpen && <NoticePanel notices={notices} roster={roster} onOpen={openNotice} onClose={() => setNoticesOpen(false)}
        setup={(profile, text) => {
          if (chat.hasNewDraft(profile)) return false;
          setNoticesOpen(false);
          setSideOpen(false);
          setHeld(null);
          if (focus) setAway("chats");
          changeMode("chats");
          setRoomId(null);
          setComposing(true);
          chat.newTopic(profile, text);
          return true;
        }}
        insert={onScreen && !roomId ? (text) => {
          chat.setDraft((old) => old ? old + "\n" + text : text);
          setSideOpen(false);
        } : undefined} />}
      <ConnectionBanner />
      {creatingBot && (
        <ScreenBoundary>
        <React.Suspense fallback={null}>
        <NewBotDialog
          roster={roster}
          onClose={() => setCreatingBot(false)}
          onCreated={(id) => {
            setCreatingBot(false);
            jumpTo("chats");
            setHeld(null);
            roster.refresh();
            setRoomId(null);
            chat.openBot({ name: id });
          }}
        />
        </React.Suspense>
        </ScreenBoundary>
      )}
      {settings && (
        <ScreenBoundary>
        <React.Suspense fallback={null}>
        <SystemDialog
          onNewBot={() => { setSettings(null); setCreatingBot(true); }}
          roster={roster}
          dashboardHref={dashboardHref()}
          onDefault={name => {
            chat.leaveComposer();
            setSelectedProfile(name);
            onRestart({ tab: "general" });
          }}
          initialTab={settings.tab}
          initialBot={settings.bot}
          initialSection={settings.section}
          credentials={settings.credentials}
          onClose={() => setSettings(null)}
          onDeleted={(name) => {
            // Any chat of its, its Bot Chat or another: nothing of it can stay open.
            if (chat.ofBot === name || name === selectedProfile()) chat.newChat();
            // Deleted from the bot tab: should the screens be rebuilt (it was the bot picked), settings reopen there.
            setSettings((open) => open && { tab: "bot" });
            roster.forget(name);
          }}
        />
        </React.Suspense>
        </ScreenBoundary>
      )}
      {filesVisible && chat.selected && !showTool && !roomId && (
        <ArtifactsPanel
          key={JSON.stringify([owner, chat.selected])}
          running={chat.running}
          summary={<>
            <button className="tl-inline-action" onClick={() => setManaging(owner)}>{t.work_scope} · {owner}</button>
            {chat.info.model && <span>{t.model} · {chat.info.model}</span>}
            {chat.info.cwd && <code>{chat.info.cwd}</code>}
            {chat.info.branch && <code>{chat.info.branch}</code>}
            {chat.usage?.input != null && <span>{t.usageInput} · {chat.usage.input.toLocaleString()}</span>}
            {chat.usage?.output != null && <span>{t.usageOutput} · {chat.usage.output.toLocaleString()}</span>}
          </>}
          sessionId={chat.selected}
          onClose={() => setShowingFiles(false)}
          onShowInFolder={(folder) => {
            setShowingFiles(false);
            showFolder(folder);
          }}
        />
      )}
      {pickingFolder && (
        <ScreenBoundary>
        <React.Suspense fallback={null}>
        <FolderPicker
          current={chat.startFolder?.cwd ?? null}
          onClose={() => setPickingFolder(false)}
          onPick={(cwd, label) => {
            setPickingFolder(false);
            chat.chooseStartFolder(cwd ? { cwd, label } : null);
          }}
        />
        </React.Suspense>
        </ScreenBoundary>
      )}
    </>
  );
  // The name in each header goes back to the chats: in focus mode, to the focused conversation.
  setBrandHome(() => {
    setSideOpen(false);
    if (focus) setAway(null);
    else changeMode("chats");
  });
  setSideCollapse(() => setSideCollapsed(!sideCollapsed), sideCollapsed);
  // Full mode's way back to a folded list: a button over the start of the right pane's header.
  const sideExpand = (
    <button className="tl-head-icon tl-side-expand" title={t.expandSidebar} aria-label={t.expandSidebar} onClick={() => setSideCollapsed(false)}>
      <Icon name="sidebar-simple" />
      {/* The bell is folded away with the list: say here that something waits. */}
      {notices.total > 0 && <span className="tl-side-expand-dot" role="img" aria-label={`${notices.total} ${t.unread}`} />}
    </button>
  );
  const folded = sideCollapsed ? `tl-side-collapsed ${sidePeek ? "tl-side-peek" : ""}` : "";
  const searchButton = (
    <button className="tl-head-icon" title={t.work_search} aria-label={t.work_search}
      aria-keyshortcuts="Control+k Meta+k" onClick={() => setSearchQuery("")}><Icon name="search" /></button>
  );
  const toolHead = (
    <>
      <div className="tl-list-head">
        <Brand />
        {searchButton}
      </div>
      {switcher}
      {(shown === "files" || shown === "jobs") && (
        <ProfileSwitch roster={roster} profile={shown === "files" ? filesProfile : jobsProfile}
          onPick={name => {
            setToolDetail(false);
            if (shown === "files") setFilesProfile(name);
            else setJobsProfile(name);
          }} />
      )}
    </>
  );

  /** The open conversation. `lead` replaces the way back and the title (focus mode's switcher). */
  const conversation = (lead: React.ReactNode | null) => (
    <>
      {roomId ? (
        <ScreenBoundary resetKey={roomId}>
        <React.Suspense fallback={<RoomLoading />}>
        <RoomView
          // One per room: notification marks, the composer and late uploads stay with their room.
          key={roomId}
          roomId={roomId}
          caps={rooms.caps}
          roster={roster}
          onBack={() => (setRoomId(null), changeMode("chats"))}
          onGone={() => rooms.refresh()}
          lead={lead ?? undefined}
        />
        </React.Suspense>
        </ScreenBoundary>
      ) : (
      <section
        className={`tl-chat ${dragging ? "tl-dragging" : ""}`}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="tl-chat-head">
          {lead ?? (
            <>
              <button className="tl-back" onClick={() => (setComposing(false), chat.closeChat())}>
                <Icon name="caret-left" /> {t.back}
              </button>
              {bot && chat.bot ? (
                // The bot's avatar and name open its settings, like the gear.
                <button className="tl-chat-who" title={t.manage} onClick={() => setManaging(chat.bot)}>
                  <BotAvatar bot={bot} avatars={roster.avatars} size={24} />
                  <span className="tl-chat-title">{title} · {t.feed_fixed}</span>
                </button>
              ) : (
                <span className="tl-chat-title">{title}</span>
              )}
            </>
          )}
          <div className="tl-head-controls">
            {chat.selected && (
              <button className="tl-head-icon" title={t.chatFiles} aria-label={t.chatFiles} aria-pressed={filesVisible} onClick={() => { documentView.close(); setShowingFiles(!filesVisible); }}>
                <Icon name="files" />
              </button>
            )}
            {chat.bot && (
              <button className="tl-head-icon" title={t.manage} aria-label={t.manage} onClick={() => setManaging(chat.bot)}>
                <Icon name="gear-six" />
              </button>
            )}
            <UsageMenu chat={chat} />
            <ModelMenu chat={chat} credentials={bot => setSettings({ tab: "bot", bot, credentials: true })} />
            {((lead && target.kind === "bot") || (chat.running && chat.requests.length > 0)) && (
              <FocusMore key={chat.requests[0]?.id}
                onNewTopic={lead && target.kind === "bot" ? () => chat.newTopic(target.profile) : undefined}
                onStop={chat.running && chat.requests.length && !chat.stopping ? () => chat.stop(chat.requests[0].id) : undefined}
              />
            )}
          </div>
        </div>
        {failedRead === key && visibleChat && <div className="tl-banner" role="alert">{t.markFailed}{" "}
          <button className="tl-link" onClick={() => { setFailedRead(null); setRetryRead(n => n + 1); }}>{t.retry}</button>
        </div>}
        {chat.notice && (
          <div className="tl-toast" role="status" onClick={() => chat.setNotice(null)}>
            {chat.notice}
          </div>
        )}
        {lead && !rosterReady ? (
          <Skeleton kind="chat" />
        ) : lead && target.kind === "bot" && targetBot && !botHasChat && !chat.bot && !chat.selected && chat.itemCount === 0 ? (
          <div className="tl-focus-start">
            <BotAvatar bot={targetBot} avatars={roster.avatars} size={56} />
            <div className="tl-focus-start-name">{botName(targetBot)}</div>
            <button className="tl-button tl-primary" disabled={!connected} onClick={() => chat.openBot(targetBot)}>
              {t.startChatting}
            </button>
          </div>
        ) : (
          // One message that cannot be drawn must not take the whole tab down with it.
          <ScreenBoundary resetKey={chat.selected} note={t.chatShowFailed}>
            <OpenReceipt.Provider value={card => {
              if (card.kind === "job") jumpJob({ kind: "job", id: card.id, profile: activeOwner });
              if (card.kind === "task") setPreviewTask({ board: card.board, id: card.id });
            }}>
              <Conversation chat={chat} positions={positions.current} readingKey={key} unread={!!currentRow?.unread} onOpenFolder={showFolder}
                welcome={<ChatWelcome key={chat.openKey} profile={chat.ofBot ?? selectedProfile()} roster={roster} />} />
            </OpenReceipt.Provider>
          </ScreenBoundary>
        )}
        {!lead && !chat.selected && !chat.bot && chat.itemCount === 0 && (
          <div className="tl-start-folder">
            {t.startsIn}{" "}
            <StartFolderMenu
              current={chat.startFolder}
              fallback={chat.defaultStart}
              onPick={chat.chooseStartFolder}
              onBrowse={() => setPickingFolder(true)}
            />
          </div>
        )}
        {chat.preview && !documentView.showing && (
          <button type="button" className="tl-file-chip tl-file-download tl-file-preview" title={chat.preview.path}
            onClick={() => documentView.open(chat.preview)}>
            <span>{chat.preview.path.split("/").pop()}</span><span>{t.preview}</span>
          </button>
        )}
        {!(lead && target.kind === "bot" && targetBot && !botHasChat && !chat.bot && !chat.selected && chat.itemCount === 0) && <Composer chat={chat} />}
        {dragging && <div className="tl-drop">{t.dropHere}</div>}
      </section>
      )}
    </>
  );

  if (inFocus) {
    const lead = (
      <FocusSwitcher
        target={target}
        roster={roster}
        rooms={rooms}
        onPick={pickFocus}
        // A wide screen unfolds the panel in place; a narrow one slides it in over the chat.
        onMenu={() => (sideCollapsed && window.matchMedia("(min-width: 840px)").matches ? setSideCollapsed(false) : setSideOpen(true))}
      />
    );
    return (
      <div ref={root} onMouseOver={onPeekOver} style={textStyle} className={`tl-root tl-focus ${folded} ${theme.dark ? "tl-dark" : ""} ${fontClass} tl-has-chat`}>
        <FocusSide
          open={sideOpen}
          onClose={() => setSideOpen(false)}
          onChats={() => setAway("chats")}
          onBoards={() => setAway("boards")}
          onSettings={() => setSettings({ tab: "general" })}
        />
        {conversation(lead)}
        {dialogs}
      </div>
    );
  }

  if (showTool && !inFocus) {
    return (
      <div ref={root} onMouseOver={onPeekOver} style={textStyle} className={`tl-root ${folded} ${theme.dark ? "tl-dark" : ""} ${fontClass} tl-tool-${shown} ${toolDetail ? "tl-has-chat" : ""}`}>
        {sideExpand}
        <ScreenBoundary resetKey={shown}>
        <React.Suspense fallback={<ToolLoading head={toolHead} />}>
        {shown === "files" && <FilesView key={filesProfile} profile={filesProfile} head={toolHead} onDetail={setToolDetail} />}
        {(shown === "jobs" || shown === "inbox") && (
          <JobsView key={shown + ":" + jobsProfile} pane={shown} profile={shown === "inbox" ? pickedProfile() : jobsProfile} onShowJob={jumpJob}
            roster={roster} notices={notices} limit={inboxLimit} setLimit={setInboxLimit}
            head={toolHead}
            onDetail={setToolDetail}
            jump={jobJump}
            onJumped={() => setJobJump(null)}
            openReport={shown === "inbox" ? openReport : null}
            onReportOpened={() => setOpenReport(null)}
            onOpenRun={(id, profile) => {
              if (focus) setAway("chats");
              changeMode("chats");
              setRoomId(null);
              chat.openChat(id, profile && profile !== (selectedProfile() ?? "default") ? profile : undefined);
            }}
          />
        )}
        {shown === "boards" && <BoardView head={toolHead} onDetail={setToolDetail} jump={taskJump} onJumped={() => setTaskJump(null)} />}
        </React.Suspense>
        </ScreenBoundary>
        {dialogs}
      </div>
    );
  }

  return (
    <div
      ref={root}
      onMouseOver={onPeekOver}
      style={textStyle}
      className={`tl-root ${folded} ${theme.dark ? "tl-dark" : ""} ${fontClass} ${!(shown === "history" && browsingHistory) && (roomId || chat.selected || chat.bot || chat.itemCount || composing) ? "tl-has-chat" : ""}`}
    >
      {sideExpand}
      {shown === "history" ? (
        <ChatList
          phase={chat.phase}
          addingProject={createProject}
          setAddingProject={setCreateProject}
          draftIds={chat.draftIds}
          list={list}
          selected={chat.bot || owner !== pickedProfile() ? null : chat.selected}
          onScreen={onScreen}
          onOpen={openFromList}
          onNew={newFromList}
          onNewIn={newInProject}
          deletion={deletion}
          onUnread={onUnread}
          searchButton={searchButton}
          switcher={<>{switcher}<button className="tl-history-return" onClick={() => jumpTo("chats")}><Icon name="caret-left" />{t.viewChats}</button></>}
        />
      ) : (
        <BotList
          phase={chat.phase}
          projects={projects}
          onSearch={setSearchQuery}
          key={shown}
          roster={roster}
          list={list}
          notices={notices}
          readStamp={readStamp}
          pendingCounts={chat.pendingCounts}
          owner={owner}
          selected={roomId ? null : chat.selected}
          onScreen={onScreen}
          deletion={deletion}
          onUnread={onUnread}
          onTopic={(bot, row) => {
            setHeld(null);
            setRoomId(null);
            setComposing(!row);
            if (!row) chat.newTopic(bot.name);
            else {
              const mine = bot.name === pickedProfile();
              void chat.openChat(row.id, mine ? undefined : bot.name);
            }
          }}
          selectedBot={roomId ? null : chat.bot}
          onOpenBot={(bot) => (setHeld(null), setRoomId(null), chat.openBot(bot))}
          onManage={(bot) => setManaging(bot.name)}
          rooms={(query) => (
            <RoomsSection
              rooms={rooms}
              roster={roster}
              query={query}
              selected={roomId}
              onOpen={(room) => openRoom(room.room_id)}
            />
          )}
          head={
            <>
              <div className="tl-list-head">
                <Brand />
              </div>
              {switcher}
            </>
          }
        />
      )}

      {conversation(null)}
      {creatingRoom && rooms.caps && (
        <NewRoomDialog
          caps={rooms.caps}
          roster={roster}
          onClose={() => setCreatingRoom(false)}
          onCreated={(room) => {
            setCreatingRoom(false);
            rooms.refresh();
            openRoom(room.room_id);
          }}
        />
      )}
      {dialogs}
    </div>
  );
}

/** A tool screen's list column while its code loads. */
function ToolLoading({ head }: { head: React.ReactNode }) {
  return (
    <>
      <aside className="tl-list">
        {head}
        <div className="tl-list-body">
          <Skeleton />
        </div>
      </aside>
      <section className="tl-chat" />
    </>
  );
}

function readMode(): string | null {
  try {
    return window.localStorage.getItem("talaria:mode");
  } catch {
    return null;
  }
}

/** The Hermes Webapp, at the root of the address Talaria is served from. */
function dashboardHref(): string {
  return "/";
}

/** While RoomView is being started: the empty conversation, as RoomView shows it while loading. */
function RoomLoading() {
  return (
    <section className="tl-chat tl-room">
      <Skeleton kind="chat" />
    </section>
  );
}

/** Read the exact run without changing either the active chat profile or the page. */
function ReportOverlay({ target, close, mark }: {
  target: NoticeTarget;
  close: () => void;
  mark: ReturnType<typeof useNotices>["markRead"];
}) {
  const dialog = useDialog(close);
  const [attempt, retry] = useState(0);
  const [body, setBody] = useState<string>();
  const [error, setError] = useState("");
  const markRef = useRef(mark);
  markRef.current = mark;
  useEffect(() => {
    let live = true;
    setError("");
    readReport(target.id, target.profile).then(text => {
      if (!live) return;
      if (text) setBody(text);
      else setError(t.reportEmpty);
    }).catch(() => { if (live) setError(t.failed); });
    return () => { live = false; };
  }, [target, attempt]);
  useEffect(() => {
    if (!body) return;
    let live = true;
    markRef.current({ ...target, kind: "report" }).catch(() => { if (live) setError(t.markFailed); });
    return () => { live = false; };
  }, [target, body, attempt]);
  return <div className="tl-modal-back" onMouseDown={e => e.target === e.currentTarget && close()}>
    <div ref={dialog} tabIndex={-1} className="tl-modal tl-run-report" role="dialog" aria-modal="true" aria-label={t.scheduledReport}>
      <div className="tl-modal-title"><bdi>@{target.profile}</bdi> · {target.title || t.scheduledReport}</div>
      {body ? <Markdown text={body} className="tl-report-body" /> : !error && t.loading}
      {error && <div role="alert">{error} <button className="tl-link" onClick={() => retry(n => n + 1)}>{t.retry}</button></div>}
      <div className="tl-modal-actions"><button className="tl-button" onClick={close}>{t.close}</button></div>
    </div>
  </div>;
}
