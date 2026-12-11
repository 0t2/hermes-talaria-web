// A bot's screen on its settings page: its state, Start and Stop, and a viewer that watches it and,
// after "Take control", sends the pointer and keys to it. Over display.ts.
import React, { useEffect, useRef, useState } from "./react";
import { useDialog } from "./dialog";
import { RpcError } from "./gateway";
import { Icon } from "./Icon";
import { keysymFor } from "./rfb";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { gateway } from "./useChat";
import { errorText } from "./util";
import {
  buttonMask,
  holderText,
  leavesScreen,
  pressAtOnce,
  startView,
  wheelSteps,
  humanHolds,
  leaseHolder,
  screenKind,
  screenSummary,
  watchScreen,
  type ScreenCanvas,
  type ScreenLease,
  type ScreenSession,
  type ScreenStatus,
  type ScreenView,
  type WheelSum,
} from "./display";

const mac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * The screen's section of a bot's Info tab, closed until opened: asking for the state can mean
 * looking into the bot's sandbox. It goes away on a Hermes without `display.status`.
 */
export function ScreenPanel({ profile, title }: { profile: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ScreenStatus | null>(null);
  const [absent, setAbsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"start" | "stop" | null>(null);
  const [watching, setWatching] = useState(false);
  /** The viewer's own hash while it is open: a lease naming it is this page's. */
  const [mine, setMine] = useState<string | null>(null);
  const key = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setStatus(null);
    setError(null);
    setAbsent(false);
    key.current = null;
    gateway
      .call<ScreenStatus>("display.status", { profile }, 30_000)
      .then((reply) => {
        if (!live) return;
        key.current = reply?.profile_key ?? null;
        setStatus(reply ?? {});
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof RpcError && e.code === -32601) setAbsent(true);
        else setError(errorText(e));
      });
    // Started or stopped elsewhere (the agent's own tools start it), or taken over.
    const off = gateway.onEvent((event) => {
      const payload = event.payload as (ScreenStatus & { lease?: ScreenLease }) | undefined;
      if (!payload || !key.current || payload.profile_key !== key.current) return;
      if (event.type === "display.status") setStatus((before) => ({ ...before, ...payload }));
      if (event.type === "display.lease") setStatus((before) => (before ? { ...before, lease: payload.lease } : before));
    });
    return () => {
      live = false;
      off();
    };
  }, [profile, open]);

  const act = async (what: "start" | "stop") => {
    setBusy(what);
    setError(null);
    try {
      // Starting waits for the desktop to come up (Hermes allows it 15 seconds).
      const reply = await gateway.call<ScreenStatus>(what === "start" ? "display.start" : "display.stop", { profile }, 60_000);
      key.current = reply?.profile_key ?? key.current;
      setStatus((before) => ({ ...before, ...reply }));
    } catch (e) {
      setError(humanHolds(e) ? t.screenHeld : errorText(e));
    } finally {
      setBusy(null);
    }
  };

  if (absent) return null;
  const kind = status ? screenKind(status) : null;
  const holder = leaseHolder(status?.lease, watching ? mine : null);
  return (
    <section className="tl-panel">
      <button className="tl-disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="tl-panel-title">{t.screenTitle}</span>
        <span className="tl-mgmt-sub">{t.screenAbout}</span>
        <span className="tl-chevron">
          <Icon name={open ? "caret-down" : "caret-right"} />
        </span>
      </button>
      {open && !status && !error && <Skeleton kind="line" />}
      {open && status && kind && (
        <div className="tl-mgmt-hint">
          {screenSummary(status)}
          {kind === "running" && ` ${holderText(holder)}`}
        </div>
      )}
      {open && kind === "missing" && status?.install_command && (
        <>
          <div className="tl-mgmt-hint">{t.screenInstallHint}</div>
          <pre className="tl-approval-command">{status.install_command}</pre>
        </>
      )}
      {open && error && <div className="tl-note tl-error">{error}</div>}
      {open && (kind === "running" || kind === "stopped") && (
        <div className="tl-panel-actions">
          {kind === "stopped" && (
            <button className="tl-button" disabled={busy !== null} onClick={() => act("start")}>
              {busy === "start" ? t.screenStarting : t.screenStart}
            </button>
          )}
          {kind === "running" && (
            <button className="tl-button" disabled={busy !== null || holder === "other"} onClick={() => act("stop")}>
              {busy === "stop" ? t.screenStopping : t.screenStop}
            </button>
          )}
          {kind === "running" && (
            <button className="tl-button tl-primary" disabled={busy !== null} onClick={() => setWatching(true)}>
              {t.screenWatch}
            </button>
          )}
        </div>
      )}
      {watching && (
        <ScreenViewer
          profile={profile}
          title={title}
          onMine={setMine}
          onClose={() => {
            setWatching(false);
            setMine(null);
          }}
        />
      )}
    </section>
  );
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const union = (a: Box | null, b: Box): Box => {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/**
 * A bot's screen, watched. It is a view while the page is shown: when the tab is hidden the view
 * ends (handing control back, as closing it does) and a new one starts when the tab shows again.
 */
export function ScreenViewer({
  profile,
  title,
  onMine,
  onClose,
}: {
  profile: string;
  title: string;
  /** This view's own lease hash, for the page beside it. */
  onMine?: (hash: string | null) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<ScreenView>(startView);
  const session = useRef<ScreenSession | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [taken, setTaken] = useState(false);
  const [shown, setShown] = useState(() => document.visibilityState !== "hidden");
  const [text, setText] = useState("");
  const pressed = useRef(new Map<string, number>());
  /** Where the pointer last was on the screen, for a let-go the browser reports without a place. */
  const lastPoint = useRef<[number, number]>([0, 0]);
  const wheelSum = useRef<WheelSum>({ x: 0, y: 0 });
  const dialog = useDialog(onClose);
  const mine = useRef(onMine);
  mine.current = onMine;

  useEffect(() => {
    const follow = () => setShown(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", follow);
    return () => document.removeEventListener("visibilitychange", follow);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!shown || !canvas) return;
    let image: ImageData | null = null;
    let dirty: Box | null = null;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const context = canvas.getContext("2d");
      if (context && image && dirty) context.putImageData(image, 0, 0, dirty.x, dirty.y, dirty.w, dirty.h);
      dirty = null;
    };
    const paint = (box: Box) => {
      dirty = union(dirty, box);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const surface: ScreenCanvas = {
      resize(width, height, pixels) {
        canvas.width = width;
        canvas.height = height;
        image = new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height);
        dirty = null;
        paint({ x: 0, y: 0, w: width, h: height });
      },
      update: (x, y, w, h) => paint({ x, y, w, h }),
    };
    setView(startView);
    const current = watchScreen(profile, surface);
    session.current = current;
    const off = current.onChange((next) => {
      setView(next);
      mine.current?.(next.mine);
      // Someone else took control: watch again, saying so. A view whose gateway socket was replaced
      // starts again on the new one.
      if (next.phase === "ended" && (next.taken || next.renew)) {
        setTaken(next.taken);
        setAttempt((n) => n + 1);
      }
      // Said until it is no longer so.
      if (next.phase === "live" && next.holder !== "other") setTaken(false);
    });
    // Leaving the page closes the socket the way closing the viewer does.
    const leave = () => current.stop();
    window.addEventListener("pagehide", leave);
    return () => {
      off();
      window.removeEventListener("pagehide", leave);
      current.stop();
      cancelAnimationFrame(frame);
      pressed.current.clear();
      if (session.current === current) session.current = null;
    };
  }, [profile, attempt, shown]);

  const controls = view.phase === "live" && view.holder === "you";

  // The wheel, outside React: its listener there cannot keep the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !controls) return;
    wheelSum.current = { x: 0, y: 0 };
    const wheel = (event: WheelEvent) => {
      const current = session.current;
      if (!current || (event.deltaX === 0 && event.deltaY === 0)) return;
      event.preventDefault();
      const [x, y] = at(canvas, event);
      const mask = buttonMask(event.buttons);
      for (const step of wheelSteps(wheelSum.current, event.deltaX, event.deltaY, event.deltaMode)) {
        current.pointer(x, y, mask | step);
        current.pointer(x, y, mask);
      }
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [controls]);

  const pointer = (event: React.PointerEvent<HTMLCanvasElement>, kind: "down" | "move" | "up") => {
    const current = session.current;
    if (!controls || !current) return;
    const canvas = event.currentTarget;
    if (kind === "down") {
      canvas.focus();
      canvas.setPointerCapture?.(event.pointerId);
    }
    if (kind !== "move") event.preventDefault();
    const [x, y] = at(canvas, event);
    lastPoint.current = [x, y];
    current.pointer(x, y, buttonMask(event.buttons));
  };

  /** The browser took the pointer away (a gesture, an alert): let go of every button. */
  const pointerGone = () => {
    if (controls) session.current?.pointer(lastPoint.current[0], lastPoint.current[1], 0);
  };

  const key = (event: React.KeyboardEvent<HTMLCanvasElement>, down: boolean) => {
    const current = session.current;
    if (!controls || !current || event.nativeEvent.isComposing) return;
    if (down && leavesScreen(event.key, event.shiftKey)) {
      // The way out for the keyboard: the dialog takes focus, and Tab and Escape work there again.
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      dialog.current?.focus();
      return;
    }
    const keysym = down ? keysymFor(event.key, event.code) : (pressed.current.get(event.code) ?? null);
    if (keysym === null) return;
    // Every other key goes to the screen while it has focus, Escape and Tab too.
    event.preventDefault();
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    if (!down) {
      pressed.current.delete(event.code);
      current.key(keysym, false);
    } else if (pressAtOnce(event.key, event.metaKey, mac())) {
      current.press(keysym);
    } else {
      pressed.current.set(event.code, keysym);
      current.key(keysym, true);
    }
  };

  /** Keys still down when focus leaves are let go of, or the screen would think them held. */
  const letGo = () => {
    for (const keysym of pressed.current.values()) session.current?.key(keysym, false);
    pressed.current.clear();
  };

  const sendText = () => {
    if (!text) return;
    session.current?.type(text);
    setText("");
  };

  const line =
    view.phase === "connecting"
      ? t.screenConnecting
      : view.phase === "ended"
        ? (view.error ?? t.screenClosed)
        : taken && view.holder === "other"
          ? t.screenTaken
          : holderText(view.holder);

  const retry = () => {
    if (view.resumable && session.current) session.current.resume();
    else {
      setTaken(false);
      setAttempt((n) => n + 1);
    }
  };

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-screen-modal" role="dialog" aria-modal="true" aria-label={`${t.screenTitle}: ${title}`}>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">
            {t.screenTitle}: {title}
          </span>
          <button className="tl-mgmt-close" aria-label={t.close} title={t.close} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="tl-screen-body">
          <div className={`tl-mgmt-hint ${view.phase === "ended" && view.error ? "tl-error" : ""}`} role="status">
            {line}
            {view.phase === "ended" && (
              <>
                {" "}
                <button className="tl-link" onClick={retry}>
                  {t.retry}
                </button>
              </>
            )}
          </div>
          {view.error && view.phase !== "ended" && <div className="tl-note tl-error">{view.error}</div>}
          <div className="tl-screen-frame">
            {view.phase === "connecting" && <Skeleton kind="line" />}
            <canvas
              ref={canvasRef}
              className={`tl-screen ${controls ? "tl-screen-control" : ""}`}
              hidden={view.phase !== "live"}
              tabIndex={controls ? 0 : -1}
              role={controls ? "application" : "img"}
              aria-label={`${t.screenTitle}: ${title}`}
              aria-describedby={controls ? "tl-screen-hint" : undefined}
              onPointerDown={(e) => pointer(e, "down")}
              onPointerMove={(e) => pointer(e, "move")}
              onPointerUp={(e) => pointer(e, "up")}
              onPointerCancel={pointerGone}
              onLostPointerCapture={pointerGone}
              onContextMenu={(e) => controls && e.preventDefault()}
              onKeyDown={(e) => key(e, true)}
              onKeyUp={(e) => key(e, false)}
              onBlur={letGo}
            />
          </div>
          {controls && (
            <div className="tl-screen-keys">
              <input
                className="tl-field"
                value={text}
                maxLength={256}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t.screenKeyboard}
                aria-label={t.screenKeyboard}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendText();
                  }
                }}
              />
              <button className="tl-button" disabled={!text} onClick={sendText}>
                {t.send}
              </button>
              <button className="tl-button" aria-label={t.screenEnter} title={t.screenEnter} onClick={() => session.current?.press(0xff0d)}>
                ↵
              </button>
              <button className="tl-button" aria-label={t.screenBackspace} title={t.screenBackspace} onClick={() => session.current?.press(0xff08)}>
                ⌫
              </button>
            </div>
          )}
        </div>
        <div className="tl-modal-actions tl-screen-actions">
          {controls && (
            <span className="tl-mgmt-hint" id="tl-screen-hint">
              {t.screenControlHint}
            </span>
          )}
          {view.phase === "live" && (
            <button
              className={`tl-button ${controls ? "" : "tl-primary"}`}
              disabled={view.switching}
              onClick={() => void (controls ? session.current?.giveBack() : session.current?.take())}
            >
              {controls ? t.screenRelease : t.screenTake}
            </button>
          )}
          <button className="tl-button" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Where an event falls on the screen, in the screen's own pixels. */
function at(canvas: HTMLCanvasElement, event: { clientX: number; clientY: number }): [number, number] {
  const box = canvas.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return [-1, -1];
  return [((event.clientX - box.left) * canvas.width) / box.width, ((event.clientY - box.top) * canvas.height) / box.height];
}
