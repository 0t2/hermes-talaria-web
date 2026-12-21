import { askConfirm } from "./question";
// Focus mode's chrome: the title switcher (bots and group chats, never single chats), the side
// panel and the conversation menu. App.tsx decides what conversation is on screen.
// Android: docs/fork-ui.md "Minimal mode".
import { useConnected } from "./connection";
import React, { useEffect, useRef, useState } from "./react";
import { Icon, type IconName } from "./Icon";
import { Brand } from "./BrandMark";
import { BotAvatar } from "./BotList";
import { botName, type Bot, type Roster } from "./bots";
import type { FocusTarget } from "./focus";
import type { Room, RoomsState } from "./groups";
import { t } from "./strings";

// Whether the side column (either mode) is folded away on a wide screen: a view preference, kept in this browser.
const SIDE_KEY = "talaria:side-collapsed";

// Hovering the button that unfolds a folded side column slides it out for a moment, over the chat:
// its content can be used, and it hides again once the pointer leaves it (a click still pins it open).
const PEEK_KEEP = ".tl-list, .tl-focus-side, .tl-side-expand, .tl-focus-menu-button, .tl-modal-back, .tl-notices";
const PEEK_START = ".tl-side-expand, .tl-focus-menu-button";

export function useSidePeek(collapsed: boolean): [boolean, (e: React.MouseEvent) => void] {
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!collapsed) setPeek(false);
  }, [collapsed]);
  useEffect(() => {
    if (!peek) return;
    let timer: number | undefined;
    const move = (e: PointerEvent) => {
      const inside = e.target instanceof Element && e.target.closest(PEEK_KEEP);
      if (inside) {
        window.clearTimeout(timer);
        timer = undefined;
      } else if (timer === undefined) {
        timer = window.setTimeout(() => setPeek(false), 250);
      }
    };
    const leave = () => setPeek(false);
    document.addEventListener("pointermove", move);
    document.documentElement.addEventListener("mouseleave", leave);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("mouseleave", leave);
    };
  }, [peek]);
  const onMouseOver = (e: React.MouseEvent) => {
    if (!collapsed || peek || !window.matchMedia("(hover: hover)").matches) return;
    if (e.target instanceof Element && e.target.closest(PEEK_START)) setPeek(true);
  };
  return [peek, onMouseOver];
}

export function useSideCollapsed(): [boolean, (collapsed: boolean) => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setCollapsed(next);
    try {
      if (next) window.localStorage.setItem(SIDE_KEY, "1");
      else window.localStorage.removeItem(SIDE_KEY);
    } catch {
      // Storage blocked: the fold lasts until reload.
    }
  };
  return [collapsed, set];
}

/** Closes `open` on a click outside `ref` or on Escape. */
function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, close]);
}

export function FocusSwitcher({
  target,
  roster,
  rooms,
  onPick,
  onMenu,
}: {
  target: FocusTarget;
  roster: Roster;
  rooms: RoomsState;
  onPick: (target: FocusTarget) => void;
  onMenu: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  useDismiss(wrap, open, () => setOpen(false));
  const bot = target.kind === "bot" ? roster.bots?.find((b) => b.name === target.profile) : undefined;
  const room = target.kind === "room" ? rooms.rooms?.find((r) => r.room_id === target.id) : undefined;
  const title = target.kind === "bot" ? (bot ? botName(bot) : target.profile) : room?.name || target.name;
  // Another bot's chat waits for an approval.
  const elsewhere = [...roster.approvals].some((name) => target.kind !== "bot" || name !== target.profile);
  const liveRooms = (rooms.rooms ?? []).filter((r) => !r.disbanded_at);
  const pick = (next: FocusTarget) => {
    setOpen(false);
    onPick(next);
  };

  return (
    <>
      <button className="tl-head-icon tl-focus-menu-button" title={t.menu} aria-label={t.menu} onClick={onMenu}>
        <Icon name="list" />
      </button>
      <div className="tl-popover-wrap tl-focus-switch" ref={wrap}>
        <button className="tl-focus-title" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
          {target.kind === "bot" ? (
            <BotAvatar bot={bot ?? { name: target.profile }} avatars={roster.avatars} size={24} />
          ) : (
            <span className="tl-focus-room-icon" aria-hidden>
              <Icon name="hash" />
            </span>
          )}
          <span className="tl-chat-title">{title}</span>
          <span className="tl-chevron"><Icon name="caret-down" /></span>
          {elsewhere && <span className="tl-approval-dot" aria-label={t.needsApproval} />}
        </button>
        {open && (
          <div className="tl-popover tl-focus-popover" role="listbox">
            <div className="tl-popover-label">{t.viewBots}</div>
            {(roster.bots ?? []).map((b: Bot) => (
              <button
                key={b.name}
                role="option"
                aria-selected={target.kind === "bot" && target.profile === b.name}
                className={`tl-pick tl-focus-pick ${target.kind === "bot" && target.profile === b.name ? "tl-pick-on" : ""}`}
                onClick={() => pick({ kind: "bot", profile: b.name })}
              >
                <BotAvatar bot={b} avatars={roster.avatars} size={24} />
                <span className="tl-pick-name">{botName(b)}</span>
                {roster.approvals.has(b.name) && <span className="tl-tag tl-tag-warn">{t.needsApproval}</span>}
              </button>
            ))}
            {liveRooms.length > 0 && (
              <>
                <div className="tl-popover-label">{t.groupChats}</div>
                {liveRooms.map((r: Room) => (
                  <button
                    key={r.room_id}
                    role="option"
                    aria-selected={target.kind === "room" && target.id === r.room_id}
                    className={`tl-pick tl-focus-pick ${target.kind === "room" && target.id === r.room_id ? "tl-pick-on" : ""}`}
                    onClick={() => pick({ kind: "room", id: r.room_id, name: r.name })}
                  >
                    <span className="tl-focus-room-icon" aria-hidden>
                      <Icon name="hash" />
                    </span>
                    <span className="tl-pick-name">{r.name}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** The conversation menu: a fresh chat with the same bot. */
export function FocusMore({ onNewTopic, onStop }: { onNewTopic?: () => void; onStop?: () => void }) {
  const connected = useConnected();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  useDismiss(wrap, open, () => setOpen(false));
  return (
    <div className="tl-popover-wrap" ref={wrap}>
      <button className="tl-head-icon" title={t.more} aria-label={t.more} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="dots-three" />
      </button>
      {open && (
        <div className="tl-menu" role="menu">
          {onStop && (
            <button className="tl-menu-item" role="menuitem" onClick={async () => {
              setOpen(false);
              if (await askConfirm(t.promptStopConfirm)) onStop();
            }}>{t.stop}</button>
          )}
          {onNewTopic && <button
            className="tl-menu-item"
            disabled={!connected}
            onClick={() => {
              setOpen(false);
              onNewTopic();
            }}
          >
            {t.newTopic}
          </button>}
        </div>
      )}
    </div>
  );
}

export function FocusSide({
  open,
  onClose,
  onChats, onInbox, count,
  onBoards,
  onSettings,
}: {
  open: boolean;
  onClose: () => void;
  onChats: () => void;
  onInbox: () => void;
  count: number;
  onBoards: () => void;
  onSettings: () => void;
  /** Pinned to the panel's foot (the bot switcher). */
}) {
  const item = (label: string, icon: IconName, act: () => void) => (
    <button
      className="tl-focus-side-item"
      onClick={() => {
        onClose();
        act();
      }}
    >
      <span className="tl-focus-side-icon" aria-hidden>
        <Icon name={icon} />
      </span>
      {label}
    </button>
  );
  return (
    <>
      {open && <div className="tl-focus-scrim" onClick={onClose} />}
      <nav className={`tl-focus-side ${open ? "tl-focus-side-open" : ""}`} aria-label={t.menu}>
        <div className="tl-list-head">
          <Brand />
        </div>
        {item(t.allChats, "chats", onChats)}
        {item(count ? t.inbox + " · " + count : t.inbox, "envelope", onInbox)}
        {item(t.viewBoards, "kanban", onBoards)}
        {item(t.system, "gear-six", onSettings)}
      </nav>
    </>
  );
}
