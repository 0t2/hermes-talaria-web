import { useDark } from "./theme";
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "./react";
import { highlightCached, Lru, renderMarkdown, renderRoomMarkdown, setHighlighter } from "./markdown";
import { highlighter, mathRenderer } from "./lazy";
import { drawAgentFiles, forgetDetached, rethemePreviews } from "./agentFiles";
import { t } from "./strings";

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
export function Markdown({ text, className, live, sessionId }: { text: string; className?: string; live?: boolean; sessionId?: string }) {
  const html = useMemo(() => live ? null : renderMarkdown(text), [text, live]);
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

  useEffect(() => {
    const element = root.current;
    if (live || !element) return;
    let cancelled = false;
    decorateMarkdown(element, () => cancelled);
    drawAgentFiles(element, sessionId);
    return () => {
      cancelled = true;
      // The old HTML was replaced or removed: let go of its previews.
      forgetDetached();
    };
  }, [html, live, sessionId]);

  return (
    <div
      ref={root}
      className={`tl-md ${className ?? ""}`}
      onClick={(e) => {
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
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    if (root.current) colourCode(root.current, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [html]);
  return (
    <div
      ref={root}
      className={`tl-md ${className ?? ""}`}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        const link = target.closest("a[data-guard]") as HTMLAnchorElement | null;
        if (link) {
          e.preventDefault();
          openGuarded(link.dataset.href ?? "");
          return;
        }
        copyCode(target);
      }}
      // Safe: renderRoomMarkdown escapes raw HTML, loads no images and marks every link.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** http and https only, never a private address; the whole URL and its host are shown first. */
function openGuarded(href: string) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (privateHost(url.hostname)) {
    window.alert(`${t.linkPrivate}\n\n${url.href}`);
    return;
  }
  if (window.confirm(`${t.linkConfirm.replace("{host}", url.hostname)}\n\n${url.href}`)) {
    window.open(url.href, "_blank", "noopener,noreferrer");
  }
}

function privateHost(host: string): boolean {
  // A trailing dot names the same host ("localhost." is localhost).
  const name = host.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.+$/, "");
  if (name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local") || !name.includes(".") && !name.includes(":")) return true;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(name);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (name.includes(":")) return name === "::1" || name === "::" || name.startsWith("fe80") || name.startsWith("fc") || name.startsWith("fd") || name.startsWith("::ffff:");
  return false;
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
