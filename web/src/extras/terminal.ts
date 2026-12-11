// xterm.js, built by build.mjs as an ES module of its own into site/terminal/ (this file is its
// entry, terminal.js). app.js imports it the first time a terminal on the Hermes host opens
// (src/lazy.ts, HostTerminal.tsx); nothing here is in app.js. xterm's stylesheet comes with it, as
// text, and is added to the page then. It names no font file and no other address: the terminal
// draws in the page's own monospace font (style.css, `.tl-terminal-screen`). Words, and what to do
// with pastes and links, come from the page (`TerminalHooks`).
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import css from "@xterm/xterm/css/xterm.css";
import type { TerminalScreens } from "../lazy";

function addStyle() {
  if (document.querySelector('style[data-talaria="terminal"]')) return;
  const style = document.createElement("style");
  style.dataset.talaria = "terminal";
  style.textContent = css;
  document.head.appendChild(style);
}

export const screens: TerminalScreens = {
  open(host, look, hooks) {
    addStyle();
    // The name a screen reader gives the input, set before the input is made.
    Terminal.strings.promptLabel = hooks.label;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: look.fontFamily,
      fontSize: look.fontSize,
      scrollback: 5000,
      theme: { background: look.background, foreground: look.foreground, cursor: look.foreground },
      // Not xterm's own: it asks in English and lets the new tab see this page's address.
      linkHandler: { activate: (_event, uri) => hooks.openLink(uri) },
    });
    // Tab, Shift+Tab and Escape belong to the shell. Shift+Escape, which reaches a program as the
    // same ESC as Escape, takes the keyboard out of the terminal instead.
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.key !== "Escape" || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return true;
      if (event.type === "keydown") {
        event.preventDefault();
        hooks.leave();
      }
      return false;
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    // A paste goes through the page first, before xterm's own listeners below this element.
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text/plain");
      if (text === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      const clean = hooks.paste(text);
      if (clean) terminal.paste(clean);
    };
    host.addEventListener("paste", onPaste, true);
    const refit = () => {
      // A host that is not laid out yet (hidden, no size) has nothing to fit to.
      if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit();
    };
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refit);
    });
    observer.observe(host);
    refit();
    return {
      get cols() {
        return terminal.cols;
      },
      get rows() {
        return terminal.rows;
      },
      write: (data, drawn) => terminal.write(data, drawn),
      focus: () => terminal.focus(),
      onData: (listener) => void terminal.onData(listener),
      onBinary: (listener) => void terminal.onBinary(listener),
      onResize: (listener) => void terminal.onResize(({ cols, rows }) => listener(cols, rows)),
      dispose: () => {
        host.removeEventListener("paste", onPaste, true);
        observer.disconnect();
        cancelAnimationFrame(frame);
        terminal.dispose();
      },
    };
  },
};
