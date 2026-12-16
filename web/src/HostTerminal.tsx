import { askConfirm } from "./question";
// A terminal on the Hermes host, opened from the Files tab in the folder it shows. The link to the
// shell is terminalLink.ts; the screen is xterm.js, fetched from site/terminal/ the first time a
// terminal opens (lazy.ts). Closing the window ends the shell, as on Android; a shell whose window
// went away without that (a reload, a lost connection) is kept by Hermes for 15 minutes.
import React, { useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { useDialog } from "./dialog";
import { cleanPaste, linkQuestion, TerminalLink, terminalNote, type LinkState, type NoteAction, type TerminalMeta } from "./terminalLink";
import { terminalScreens, type TerminalLook, type TerminalScreen } from "./lazy";
import { sdk } from "./sdk";
import { t } from "./strings";

interface Props {
  /** The folder a new shell starts in. */
  cwd?: string;
  profile?: string;
  onClose: () => void;
}

/** The keys a phone's keyboard lacks, under the terminal on a touch screen. */
const KEYS: { send: string; label: () => string; text: string }[] = [
  { send: "\u001b", label: () => "Esc", text: "Esc" },
  { send: "\t", label: () => "Tab", text: "Tab" },
  { send: "\u0003", label: () => "Ctrl+C", text: "Ctrl+C" },
  { send: "\u001b[D", label: () => t.terminalKeyLeft, text: "←" },
  { send: "\u001b[A", label: () => t.terminalKeyUp, text: "↑" },
  { send: "\u001b[B", label: () => t.terminalKeyDown, text: "↓" },
  { send: "\u001b[C", label: () => t.terminalKeyRight, text: "→" },
  { send: "\r", label: () => t.terminalKeyEnter, text: "↵" },
];

/** Asks in the page's language, then opens the link with no opener and no referrer. */
async function openLink(uri: string) {
  const link = linkQuestion(uri);
  if (link && await askConfirm(link.question)) window.open(link.url, "_blank", "noopener,noreferrer");
}

/**
 * Keeps the window inside what a phone's on-screen keyboard leaves visible. Most mobile browsers
 * draw the keyboard over the page without resizing it, which would cover the key row.
 */
function followKeyboard(element: HTMLElement): () => void {
  const view = window.visualViewport;
  if (!view) return () => {};
  const place = () => {
    const covered = document.documentElement.clientHeight - (view.offsetTop + view.height);
    element.style.setProperty("--tl-terminal-top", `${Math.max(0, view.offsetTop)}px`);
    element.style.setProperty("--tl-terminal-covered", `${Math.max(0, covered)}px`);
  };
  place();
  view.addEventListener("resize", place);
  view.addEventListener("scroll", place);
  return () => {
    view.removeEventListener("resize", place);
    view.removeEventListener("scroll", place);
  };
}

/** Font, size and colours as style.css gives them to the terminal's element. */
function lookOf(element: HTMLElement): TerminalLook {
  const style = window.getComputedStyle(element);
  return {
    fontFamily: style.fontFamily,
    fontSize: parseFloat(style.fontSize) || 13,
    background: style.backgroundColor,
    foreground: style.color,
  };
}

export function HostTerminalDialog({ cwd, profile, onClose }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const back = useRef<HTMLDivElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const link = useRef<TerminalLink | null>(null);
  const screen = useRef<TerminalScreen | null>(null);
  const [state, setState] = useState<LinkState>({ kind: "connecting" });
  const [meta, setMeta] = useState<TerminalMeta | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [load, setLoad] = useState(0);
  // Escape belongs to the shell, and Shift+Escape takes the keyboard out to the close button
  // (extras/terminal.ts). An Escape that reaches the dialog (focus on a button) puts the keyboard
  // back in the terminal; only the close button ends the shell.
  const dialog = useDialog(() => screen.current?.focus());

  useEffect(() => (back.current ? followKeyboard(back.current) : undefined), []);

  useEffect(() => {
    let live = true;
    let made: TerminalScreen | null = null;
    let mine: TerminalLink | null = null;
    setLoadFailed(false);
    terminalScreens().then(
      (screens) => {
        const element = host.current;
        if (!live || !element) return;
        const view = screens.open(element, lookOf(element), {
          label: t.terminalInput,
          leave: () => closeButton.current?.focus(),
          paste: cleanPaste,
          openLink,
        });
        made = view;
        screen.current = view;
        const shell = new TerminalLink(
          {
            dial: (params) => sdk.buildWsUrl("/api/host-terminal", params, "host-terminal").then((url) => new WebSocket(url)),
            later: (ms, run) => {
              const timer = window.setTimeout(run, ms);
              return () => window.clearTimeout(timer);
            },
          },
          {
            state: (next) => live && setState(next),
            attached: (shown) => live && setMeta(shown),
            output: (data, drawn) => view.write(data, drawn),
          },
          { profile, cwd },
        );
        mine = shell;
        link.current = shell;
        view.onData((data) => shell.input(data));
        view.onBinary((data) => shell.binary(data));
        view.onResize((cols, rows) => shell.resize(cols, rows));
        shell.resize(view.cols, view.rows);
        void shell.connect();
        view.focus();
      },
      () => live && setLoadFailed(true),
    );
    return () => {
      live = false;
      mine?.dispose();
      made?.dispose();
      link.current = null;
      screen.current = null;
    };
    // The place is fixed for the window's life: Files opens a new window for another folder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const close = async () => {
    const shell = link.current;
    if (!shell || (await shell.end())) onClose();
  };

  const act = (action: NoteAction) => {
    const shell = link.current;
    if (action === "leave") {
      shell?.dispose();
      onClose();
      return;
    }
    if (!shell) return;
    if (action === "end") void close();
    else if (action === "new") void shell.connect(true);
    else void shell.tryAgain();
    screen.current?.focus();
  };

  const note = loadFailed ? { text: "terminalLoadFailed" as const, actions: [] as NoteAction[], error: true } : terminalNote(state);
  const actionLabel: Record<NoteAction, string> = {
    new: t.terminalNew,
    attach: t.terminalShowHere,
    retry: t.retry,
    end: t.terminalEndAgain,
    leave: t.terminalLeave,
  };
  const place = meta?.cwd || cwd || "";

  return (
    <div className="tl-modal-back tl-terminal-back" ref={back}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-modal-wide tl-terminal" role="dialog" aria-modal="true" aria-label={t.terminalTitle}>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">{t.terminalTitle}</span>
          {place && (
            <span className="tl-terminal-place" title={meta?.shell ? `${meta.shell} · ${place}` : place}>
              {place}
            </span>
          )}
          <button
            ref={closeButton}
            className="tl-mgmt-close"
            aria-label={t.terminalEnd}
            title={t.terminalEnd}
            onClick={() => void close()}
            disabled={state.kind === "closing"}
          >
            <Icon name="x" />
          </button>
        </div>
        <div className={`tl-terminal-note ${note?.error ? "tl-error" : ""}`} role="status">
          {note && (
            <>
              <span>{t[note.text]}</span>
              {note.actions.map((action) => (
                <button key={action} className="tl-link" onClick={() => act(action)}>
                  {actionLabel[action]}
                </button>
              ))}
              {loadFailed && (
                <button className="tl-link" onClick={() => setLoad((n) => n + 1)}>
                  {t.retry}
                </button>
              )}
              {state.kind === "closeFailed" && <span className="tl-terminal-sub">{t.terminalLeaveHint}</span>}
            </>
          )}
          <span className="tl-terminal-keyhint">{t.terminalLeaveKeys}</span>
        </div>
        {/* Every key typed in the terminal is the shell's, but Shift+Escape: none reaches the page's own shortcuts. */}
        <div className="tl-terminal-screen" ref={host} onKeyDown={(e) => e.stopPropagation()} />
        <div className="tl-terminal-keys">
          {KEYS.map((key) => (
            <button
              key={key.text}
              className="tl-button"
              aria-label={key.label()}
              title={key.label()}
              disabled={state.kind !== "open"}
              onClick={() => {
                link.current?.input(key.send);
                screen.current?.focus();
              }}
            >
              {key.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
