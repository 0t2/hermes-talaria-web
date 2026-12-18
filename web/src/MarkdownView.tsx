import { showNotice } from "./question";
import { useDark } from "./theme";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "./react";
import { highlightCached, Lru, renderMarkdown, renderRoomMarkdown, setHighlighter } from "./markdown";
import { highlighter, mathRenderer, mermaidRenderer } from "./lazy";
import { drawAgentFiles, rethemePreviews } from "./agentFiles";
import { chatProfile } from "./sdk";
import { t } from "./strings";
import type { Catalog } from "./commands";
import { useDialog } from "./dialog";
import { chatLink, linkAction, setTrusted, trustableHost } from "./trustedLinks";

/** Colours code blocks written before highlight.js had loaded. */
function colourCode(element: HTMLElement, cancelled: () => boolean) {
  const blocks = Array.from(element.querySelectorAll<HTMLElement>("code[data-lang]"));
  if (blocks.length === 0) return;
  highlighter()
    .then((h) => {
      setHighlighter(h);
      if (cancelled()) return;
      for (const node of blocks) {
        if (!node.isConnected || !node.dataset.lang) continue;
        const html = highlightCached(h, node.textContent ?? "", node.dataset.lang);
        delete node.dataset.lang;
        // Safe: hljs escapes the code it colours.
        if (html !== null) node.innerHTML = html;
      }
    })
    .catch(() => {
      // The code stays on screen uncoloured.
    });
}

// KaTeX output is kept by display mode and source, including when the same reply is drawn again.
const formulasDrawn = new Lru<string>(300);

function decorateMarkdown(element: HTMLElement, cancelled: () => boolean) {
  colourCode(element, cancelled);

  const formulas = Array.from(element.querySelectorAll<HTMLElement>(".tl-math:not([data-drawn])"));
  if (formulas.length > 0) {
    mathRenderer()
      .then((math) => {
        if (cancelled()) return;
        for (const node of formulas) {
          if (!node.isConnected) continue;
          // KaTeX escapes the source and, with trust off, writes no links or raw HTML.
          const tex = node.dataset.tex ?? "";
          const display = node.dataset.display === "1";
          const key = `${display ? "d" : "i"}:${tex}`;
          let drawn = formulasDrawn.get(key);
          if (drawn === undefined) {
            drawn = math.render(tex, display);
            formulasDrawn.set(key, drawn);
          }
          node.innerHTML = drawn;
          node.dataset.drawn = "1";
        }
      })
      .catch(() => {
        // The source stays on screen as text.
      });
  }
}

// ---- Mermaid ------------------------------------------------------------------------------

/** Drawn diagrams by theme, font and source, so a reply drawn again (a chat opened again) is a lookup. */
const diagrams = new Lru<string>(100, 8_000_000);
/** Sources Mermaid could not read: not parsed again on every theme change or redraw. */
const unreadable = new Lru<true>(100, 2_000_000);

/** The nearest box around `node` that scrolls. */
function scrollBox(node: HTMLElement): HTMLElement | null {
  for (let box = node.parentElement; box; box = box.parentElement) {
    const overflow = getComputedStyle(box).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && box.scrollHeight > box.clientHeight) return box;
  }
  return null;
}

/**
 * Runs `change`, which resizes `node`, without moving what the reader sees: when the node starts
 * above the top of its scrolling box, the box scrolls by as much as the content below it moved.
 * Where the browser's own scroll anchoring has already done that, nothing is left to do.
 */
function keepPlace(node: HTMLElement, change: () => void) {
  const box = scrollBox(node);
  if (!box || node.getBoundingClientRect().top >= box.getBoundingClientRect().top) {
    change();
    return;
  }
  const height = box.scrollHeight;
  const top = box.scrollTop;
  change();
  const moved = box.scrollHeight - height - (box.scrollTop - top);
  if (moved) box.scrollTop += moved;
}

/** Puts a drawn diagram in its code block. The source stays in the block, hidden, for the copy button. */
function showDiagram(block: HTMLElement, svg: string, drawn: string) {
  keepPlace(block, () => {
    let chart = block.querySelector<HTMLElement>(":scope > .tl-mermaid-chart");
    if (!chart) {
      chart = document.createElement("div");
      chart.className = "tl-mermaid-chart";
      block.append(chart);
    }
    // Safe: Mermaid's strict security level sanitises the SVG it writes.
    chart.innerHTML = svg;
    // A link in a diagram opens like a link in a reply: in a new tab, with no way back to this one.
    for (const link of Array.from(chart.querySelectorAll("a"))) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer nofollow");
    }
    const source = block.querySelector<HTMLElement>(":scope > pre");
    if (source) source.hidden = true;
    block.dataset.drawn = drawn;
  });
}

/**
 * Draws the closed `mermaid` fences of a finished reply (markdown.ts `data-mermaid`) in the current
 * theme, and draws again those drawn in another. Diagrams already drawn are put in at once; the
 * others wait for Mermaid, which is fetched the first time. When Mermaid cannot be fetched or a
 * diagram does not parse, the code block stays as it is.
 */
function drawDiagrams(element: HTMLElement, dark: boolean, cancelled: () => boolean) {
  const blocks = Array.from(element.querySelectorAll<HTMLElement>(".tl-mermaid[data-mermaid]"));
  const waiting: { block: HTMLElement; source: string; font: string; drawn: string; key: string }[] = [];
  for (const block of blocks) {
    const source = block.querySelector(":scope > pre > code")?.textContent ?? "";
    if (!source.trim() || unreadable.has(source)) continue;
    // The page's font, so labels are measured in the face they are shown in.
    const font = getComputedStyle(block).fontFamily;
    const drawn = `${dark ? "dark" : "light"} ${font}`;
    if (block.dataset.drawn === drawn) continue;
    const key = `${drawn}\0${source}`;
    const svg = diagrams.get(key);
    if (svg !== undefined) showDiagram(block, svg, drawn);
    else waiting.push({ block, source, font, drawn, key });
  }
  if (waiting.length === 0) return;
  mermaidRenderer()
    .then(async (mermaid) => {
      for (const { block, source, font, drawn, key } of waiting) {
        if (cancelled()) return;
        if (!block.isConnected) continue;
        let svg = diagrams.get(key);
        if (svg === undefined) {
          try {
            svg = await mermaid.render(source, dark, font);
          } catch (error) {
            // Not a diagram Mermaid can read: the source stays, as a code block. A chunk that could
            // not be fetched (a TypeError in every browser) is not the diagram's fault: try again later.
            if (!(error instanceof TypeError)) unreadable.set(source, true, source.length);
            continue;
          }
          diagrams.set(key, svg, key.length + svg.length);
        }
        if (cancelled()) return;
        if (block.isConnected) showDiagram(block, svg, drawn);
      }
    })
    .catch(() => {
      // Mermaid could not be fetched: the sources stay, and the next reply tries again.
    });
}

/** Keep the longest unchanged prefix of top-level nodes, including any selection inside it. */
function replaceLiveMarkdown(element: HTMLElement, html: string, previous: string[]): string[] {
  // Only renderMarkdown output enters this template.
  const template = document.createElement("template");
  template.innerHTML = html;
  const nodes = Array.from(template.content.childNodes);
  const parts = nodes.map((node) => node instanceof Element ? node.outerHTML : node.textContent ?? "");
  let prefix = 0;
  while (prefix < parts.length && parts[prefix] === previous[prefix]) prefix++;
  while (element.childNodes.length > prefix) element.lastChild?.remove();
  for (let index = 0; index < prefix; index++) nodes[index].remove();
  element.append(template.content);
  return parts;
}

const LONG_REPLY = 8 * 1024;
const LIVE_MARKDOWN_MS = 125;

/**
 * A reply as Markdown. While streaming, keep unchanged blocks in the DOM and update long replies
 * at most every 125 ms. At completion, render the entire reply normally, including files.
 */
export function Markdown({
  text,
  className,
  live,
  sessionId,
  onPath,
  catalog,
  onCommand,
}: {
  catalog?: Catalog | null;
  onCommand?: (name: string) => void;
  text: string;
  className?: string;
  live?: boolean;
  sessionId?: string;
  /** Given, the file paths a finished reply names are links, and a click on one comes here. */
  onPath?: (path: string, link: HTMLElement) => void;
}) {
  const paths = !!onPath;
  const profile = chatProfile() ?? "";
  const html = useMemo(() => live ? null : renderMarkdown(text, false, paths, catalog), [text, live, paths, catalog]);
  const root = useRef<HTMLDivElement>(null);
  const stream = useRef({ parts: [] as string[], last: 0 });
  const dark = useDark();
  const drawnDark = useRef(dark);

  useLayoutEffect(() => {
    const element = root.current;
    if (!live || !element) {
      stream.current = { parts: [], last: 0 };
      return;
    }
    let timer: number | undefined;
    let cancelled = false;
    const draw = () => {
      const next = renderMarkdown(text, true);
      stream.current = { parts: replaceLiveMarkdown(element, next, stream.current.parts), last: performance.now() };
      decorateMarkdown(element, () => cancelled);
    };
    const delay = stream.current.last + LIVE_MARKDOWN_MS - performance.now();
    if (text.length >= LONG_REPLY && stream.current.last > 0 && delay > 0) timer = window.setTimeout(draw, delay);
    else draw();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [live, text]);

  useEffect(() => {
    const element = root.current;
    if (element && drawnDark.current !== dark) {
      drawnDark.current = dark;
      rethemePreviews(element);
    }
  }, [dark]);

  // Diagrams once the reply is complete (half a diagram does not parse), drawn again in the new
  // theme when it changes. Before paint, so a diagram drawn before is in place at once.
  useLayoutEffect(() => {
    const element = root.current;
    if (live || !element) return;
    let cancelled = false;
    drawDiagrams(element, dark, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [html, live, dark, profile, sessionId]);

  useEffect(() => {
    const element = root.current;
    if (live || !element) return;
    let cancelled = false;
    decorateMarkdown(element, () => cancelled);
    const cancelFiles = drawAgentFiles(element, sessionId, profile);
    return () => {
      cancelled = true;
      // The old HTML was replaced or removed: let go of its previews.
      cancelFiles();
    };
  }, [html, live, sessionId, profile]);

  return (
    <div
      key={live ? "live" : `${profile}\0${sessionId ?? ""}`}
      ref={root}
      className={`tl-md ${className ?? ""}`}
      onClick={(e) => {
        const command = (e.target as HTMLElement).closest<HTMLElement>("button.tl-reply-command");
        if (command) {
          onCommand?.(command.dataset.command ?? "");
          return;
        }
        const path = (e.target as HTMLElement).closest<HTMLElement>("a.tl-path");
        if (path) {
          e.preventDefault();
          onPath?.(path.dataset.path ?? "", path);
          return;
        }
        copyCode(e.target as HTMLElement);
      }}
      // Safe: renderMarkdown escapes raw HTML and refuses unsafe link protocols (see markdown.ts).
      dangerouslySetInnerHTML={html === null ? undefined : { __html: html }}
    />
  );
}

/** Untrusted text from a group chat: inert Markdown, links opened only after the user agrees. */
export function RoomMarkdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => renderRoomMarkdown(text), [text]);
  const [asked, ask] = useState<URL | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    if (root.current) colourCode(root.current, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [html]);
  return (
    <>
      <div
        ref={root}
        className={`tl-md ${className ?? ""}`}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          const link = target.closest("a[data-guard]") as HTMLAnchorElement | null;
          if (link) {
            e.preventDefault();
            const url = chatLink(link.dataset.href ?? "");
            if (!url) return;
            switch (linkAction(url)) {
              case "block": void showNotice(t.linkPrivate + "\n\n" + url.href); break;
              case "open": openChatLink(url); break;
              case "ask": ask(url); break;
            }
            return;
          }
          copyCode(target);
        }}
        // Safe: renderRoomMarkdown escapes raw HTML, loads no images and marks every link.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {asked && <ChatLinkDialog url={asked} close={() => ask(null)} />}
    </>
  );
}

function openChatLink(url: URL) {
  window.open(url.href, "_blank", "noopener,noreferrer");
}

function ChatLinkDialog({ url, close }: { url: URL; close: () => void }) {
  const dialog = useDialog<HTMLDialogElement>(close);
  const host = trustableHost(url);
  const [trust, setTrust] = useState(false);
  const question = t.linkConfirm.replace("{host}", url.host);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, [dialog]);
  return (
    <dialog className="tl-modal tl-link-dialog" ref={dialog} aria-label={question} onCancel={close}
      onClick={(event) => event.stopPropagation()}>
      <div className="tl-modal-title">{question}</div>
      <div className="tl-link-address" dir="ltr">{url.href}</div>
      {host && (
        <label className="tl-link-trust">
          <input type="checkbox" checked={trust} onChange={(event) => setTrust(event.target.checked)} />
          {t.linkTrust.replace("{host}", host)}
        </label>
      )}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={close}>{t.cancel}</button>
        <button className="tl-button tl-primary" onClick={() => {
          if (host && trust) setTrusted(host, true);
          openChatLink(url);
          close();
        }}>{t.openLink}</button>
      </div>
    </dialog>
  );
}

/** A click on a code block's copy button (markdown.ts `data-copy`): copies the block and says how it went. */
function copyCode(target: HTMLElement) {
  const button = target.closest("[data-copy]") as HTMLButtonElement | null;
  if (!button) return;
  const code = button.closest(".tl-code")?.querySelector("code")?.textContent ?? "";
  copyText(code).then((ok) => {
    button.textContent = ok ? t.copied : t.copyFailed;
    window.setTimeout(() => (button.textContent = t.copy), 1500);
  });
}

/** The async clipboard is refused on plain-HTTP addresses and by some browsers: fall back. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}
