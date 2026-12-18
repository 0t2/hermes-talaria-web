// Markdown for replies. Raw HTML in a message is shown as text, never run: `html: false` escapes
// it, and markdown-it's default link check refuses javascript:, vbscript:, file: and non-image
// data: URLs. Every rule below escapes what it writes, so the output is safe to set as innerHTML.
//
// Formulas come out as placeholders holding their escaped source; MarkdownView.tsx draws them once
// KaTeX has loaded. A closed `mermaid` fence is a code block marked `data-mermaid`: it is shown as
// its source, and once the reply is complete MarkdownView.tsx draws the diagram in its place
// (Mermaid is fetched from site/mermaid/ the first time, see lazy.ts). The source stays in the
// block, hidden, for the copy button and for when a diagram cannot be drawn.
import MarkdownIt from "markdown-it";
import type { StateBlock, StateCore, StateInline } from "markdown-it";
import type { Highlighter } from "./lazy";
import { replyCommand, type Catalog } from "./commands";
import { isPathTarget, looksLikePath, splitPaths } from "./pathLinks";
import { t } from "./strings";

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });
const escape = md.utils.escapeHtml;

// Links open in a new tab and do not hand it a reference back.
const defaultLinkOpen =
  md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  // A link to a plain path in a reply names a file on the Hermes host, not a page beside Talaria.
  const href = tokens[idx].attrGet("href") ?? "";
  if (env?.paths && isPathTarget(safeDecode(href))) {
    return `<a class="tl-path" href="#" data-path="${escape(safeDecode(href))}">`;
  }
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer nofollow");
  return defaultLinkOpen(tokens, idx, options, env, self);
};

// Images are not loaded from replies: a remote image is a request the user did not ask for.
// Show the alt text and the address instead.
md.renderer.rules.image = (tokens, idx) => {
  const token = tokens[idx];
  const alt = escape(token.content || "image");
  const src = escape(token.attrGet("src") ?? "");
  return `<span class="tl-md-image">[${alt}] ${src}</span>`;
};

// Fenced code: a header with the language and a copy button (wired up in MarkdownView.tsx).
// highlight.js is loaded on demand (src/lazy.ts): until it is, a block with a language is written
// escaped and marked `data-lang`, and MarkdownView colours it once the highlighter arrives.
let highlighter: Highlighter | null = null;

/** Called once the highlighter has loaded: later renders colour code at once. */
export function setHighlighter(h: Highlighter) {
  highlighter = h;
}

/**
 * A Map that forgets its least recently used entries past `maxEntries`, or past `maxSize` when
 * entries are given a size. Map keeps insertion order, so delete-then-set moves a key to the end.
 */
export class Lru<V> {
  private readonly entries = new Map<string, { value: V; size: number }>();
  private readonly maxEntries: number;
  private readonly maxSize: number;
  private total = 0;

  constructor(maxEntries: number, maxSize = Infinity) {
    this.maxEntries = maxEntries;
    this.maxSize = maxSize;
  }

  get size(): number {
    return this.entries.size;
  }

  /** The value for `key`, marked as just used. */
  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  /** The value for `key` without marking it used. */
  peek(key: string): V | undefined {
    return this.entries.get(key)?.value;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  set(key: string, value: V, size = 0): void {
    this.delete(key);
    // One entry over the whole budget would only push everything else out, then itself.
    if (size > this.maxSize) return;
    this.entries.set(key, { value, size });
    this.total += size;
    for (const [oldest, entry] of this.entries) {
      if (this.entries.size <= this.maxEntries && this.total <= this.maxSize) break;
      this.entries.delete(oldest);
      this.total -= entry.size;
    }
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.total -= entry.size;
  }
}

// A streaming reply is parsed again on every delta, and every code block in it with it, closed
// ones included. Colouring is the costly part, so the result is kept by language and code.
// Sized in characters too, so a few huge blocks cannot hold many megabytes.
const colourCache = new Lru<string | null>(300, 8_000_000);

/** `h.highlight(code, lang)`, remembered: null (a language not bundled) is remembered too. */
export function highlightCached(h: Highlighter, code: string, lang: string): string | null {
  const key = `${lang}\0${code}`;
  const hit = colourCache.get(key);
  if (hit !== undefined) return hit;
  const html = h.highlight(code, lang);
  colourCache.set(key, html, key.length + (html?.length ?? 0));
  return html;
}

/**
 * Marks a fence that has no closing line yet (`meta.open`): the last block of a streaming reply,
 * whose code grows with every delta. Done here because markdown-it's fence token does not say.
 */
function markOpenFences(state: StateCore) {
  let lines: string[] | null = null;
  for (const token of state.tokens) {
    if (token.type !== "fence" || !token.map) continue;
    lines ??= state.src.split("\n");
    const [start, end] = token.map;
    // The fence's last line, without a list's indent or a quote's `>`.
    const last = end - 1 > start ? (lines[end - 1] ?? "").replace(/^[\s>]*/, "") : "";
    let run = 0;
    while (last[run] === token.markup[0]) run++;
    const closed = run >= token.markup.length && !last.slice(run).trim();
    if (!closed) token.meta = { ...(token.meta ?? {}), open: true };
  }
}

/**
 * A code block. `remember` is false for a fence still open: it changes on every delta, so keeping
 * each version would fill the cache with entries never read again and push useful ones out.
 */
function codeBlock(content: string, lang: string, remember = true, colour = true, diagram = false): string {
  let code = `<code class="hljs">${escape(content)}</code>`;
  if (lang && colour) {
    const coloured = highlighter
      ? remember
        ? highlightCached(highlighter, content, lang)
        : highlighter.highlight(content, lang)
      : null;
    if (coloured !== null) code = `<code class="hljs" data-lit="1">${coloured}</code>`;
    else if (!highlighter) code = `<code class="hljs" data-lang="${escape(lang)}">${escape(content)}</code>`;
  }
  return (
    `<div class="tl-code${diagram ? ' tl-mermaid" data-mermaid="1' : ""}"><div class="tl-code-head"><span>${escape(lang)}</span>` +
    `<button type="button" class="tl-copy" data-copy>${t.copy}</button></div>` +
    `<pre>${code}</pre></div>`
  );
}
const LIVE_FENCE_COLOUR_LIMIT = 4 * 1024;
md.renderer.rules.fence = (tokens, idx, _options, env) => {
  const token = tokens[idx];
  const lang = (token.info.trim().split(/\s+/)[0] ?? "").toLowerCase();
  if (lang === "math") return mathPlaceholder(token.content.trim(), true);
  const open = token.meta?.open === true;
  // highlight.js has no Mermaid grammar: no need to load it for one.
  if (lang === "mermaid") return codeBlock(token.content, lang, false, false, !open);
  const colour = !env?.live || !open || token.content.length <= LIVE_FENCE_COLOUR_LIMIT;
  return codeBlock(token.content, lang, !open, colour);
};
md.core.ruler.after("block", "open_fences", markOpenFences);

// ---- Math ----------------------------------------------------------------------------------

function mathPlaceholder(tex: string, display: boolean): string {
  const source = escape(tex);
  return display
    ? `<div class="tl-math tl-math-block" data-tex="${source}" data-display="1">${escape(`$$${tex}$$`)}</div>`
    : `<span class="tl-math" data-tex="${source}">${escape(`$${tex}$`)}</span>`;
}

md.renderer.rules.math_inline = (tokens, idx) => mathPlaceholder(tokens[idx].content, false);
md.renderer.rules.math_block = (tokens, idx) => mathPlaceholder(tokens[idx].content, true) + "\n";

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);

/**
 * `$…$`, `$$…$$`, `\(…\)` and `\[…\]` inside a paragraph. A dollar that is money is told apart:
 * a formula starts right after its dollar, ends right before a dollar that no digit follows,
 * and has a letter or a command in it.
 */
function mathInline(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  let open: string;
  let close: string;
  if (src.startsWith("\\(", start)) [open, close] = ["\\(", "\\)"];
  else if (src.startsWith("\\[", start)) [open, close] = ["\\[", "\\]"];
  else if (src.startsWith("$$", start)) [open, close] = ["$$", "$$"];
  else if (src[start] === "$") [open, close] = ["$", "$"];
  else return false;

  const from = start + open.length;
  let end = -1;
  if (open === "$") {
    if (isSpace(src[from]) || /\d/.test(src[start - 1] ?? "")) return false;
    for (let i = from; i < state.posMax; i++) {
      if (src[i] === "\\") {
        i++;
        continue;
      }
      if (src[i] === "$") {
        if (isSpace(src[i - 1]) || /\d/.test(src[i + 1] ?? "")) return false;
        end = i;
        break;
      }
    }
  } else {
    end = src.indexOf(close, from);
    if (end + close.length > state.posMax) end = -1;
  }
  if (end <= from) return false;
  const tex = src.slice(from, end);
  if (!/[A-Za-z\\^_]/.test(tex)) return false;
  if (!silent) {
    const display = open !== "$" && open !== "\\(";
    const token = state.push(display ? "math_block" : "math_inline", "math", 0);
    token.content = tex.trim();
  }
  state.pos = end + close.length;
  return true;
}

/** A block that starts with `$$` or `\[` at the start of a line and runs to the closing mark. */
function mathBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const lineText = (line: number) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
  const first = lineText(startLine);
  let open: string;
  let close: string;
  if (first.startsWith("$$")) [open, close] = ["$$", "$$"];
  else if (first.startsWith("\\[")) [open, close] = ["\\[", "\\]"];
  else return false;

  let body = first.slice(open.length);
  let line = startLine;
  let closed = false;
  const closeAt = body.indexOf(close);
  if (closeAt >= 0) {
    if (body.slice(closeAt + close.length).trim()) return false;
    body = body.slice(0, closeAt);
    closed = true;
  }
  const lines = [body];
  while (!closed && ++line < endLine) {
    const text = lineText(line);
    const at = text.indexOf(close);
    if (at >= 0) {
      lines.push(text.slice(0, at));
      closed = true;
    } else {
      lines.push(text);
    }
  }
  if (!closed) return false;
  if (silent) return true;
  const token = state.push("math_block", "math", 0);
  token.block = true;
  token.content = lines.join("\n").trim();
  token.map = [startLine, line + 1];
  state.line = line + 1;
  return true;
}

md.inline.ruler.before("escape", "math_inline", mathInline);
md.block.ruler.before("fence", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });

// ---- Task lists ----------------------------------------------------------------------------

// Last, after text_join has merged the text the `[ ]` was split across.
md.core.ruler.push("task_lists", (state: StateCore) => {
  const tokens = state.tokens;
  for (let i = 2; i < tokens.length; i++) {
    const inline = tokens[i];
    if (inline.type !== "inline" || tokens[i - 1].type !== "paragraph_open" || tokens[i - 2].type !== "list_item_open") {
      continue;
    }
    const match = /^\[([ xX])\][  ]/.exec(inline.content);
    const text = inline.children?.[0];
    if (!match || !text || text.type !== "text" || !text.content.startsWith(match[0])) continue;
    text.content = text.content.slice(match[0].length);
    const box = new state.Token("html_inline", "", 0);
    box.content = `<input type="checkbox" class="tl-task" disabled${match[1] === " " ? "" : " checked"}> `;
    inline.children!.unshift(box);
    tokens[i - 2].attrJoin("class", "tl-task-item");
  }
});

// ---- Small inline HTML ---------------------------------------------------------------------

// A fixed set of tags without attributes is let through; anything else stays text. The browser
// closes an unclosed one at the end of its paragraph, and a stray closing tag is ignored.
const INLINE_TAGS = /^<(\/?)(kbd|mark|sub|sup|b|i|u|s|del|strong|em)>|^<br\s*\/?>/i;

md.inline.ruler.before("html_inline", "small_html", (state, silent) => {
  if (state.src[state.pos] !== "<") return false;
  const match = INLINE_TAGS.exec(state.src.slice(state.pos, state.pos + 12));
  if (!match) return false;
  if (!silent) {
    const token = state.push("html_inline", "", 0);
    token.content = match[2] ? `<${match[1]}${match[2].toLowerCase()}>` : "<br>";
  }
  state.pos += match[0].length;
  return true;
});

// ---- <details> folds -----------------------------------------------------------------------

/** `<details>` on its own line, an optional `<summary>…</summary>`, Markdown, `</details>`. */
md.block.ruler.before("html_block", "details", (state, startLine, endLine, silent) => {
  const lineText = (line: number) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const opening = /^<details( open)?>\s*(.*)$/i.exec(lineText(startLine));
  if (!opening) return false;
  let depth = 1;
  let line = startLine;
  const body: string[] = [opening[2]];
  while (++line < endLine) {
    const text = lineText(line);
    if (/^<details( open)?>/i.test(text)) depth++;
    if (/^<\/details>\s*$/i.test(text) && --depth === 0) break;
    body.push(state.src.slice(state.bMarks[line], state.eMarks[line]));
  }
  if (depth !== 0) return false;
  if (silent) return true;
  let content = body.join("\n").trim();
  let summary = "";
  const summaryMatch = /^<summary>([\s\S]*?)<\/summary>/i.exec(content);
  if (summaryMatch) {
    summary = summaryMatch[1].trim();
    content = content.slice(summaryMatch[0].length);
  }
  const token = state.push("details", "details", 0);
  token.block = true;
  token.content = content;
  token.meta = { summary, open: !!opening[1] };
  token.map = [startLine, line + 1];
  state.line = line + 1;
  return true;
});

/** A fold inside a fold is rendered by a call inside a call: past this many, what is inside is shown as text. */
const MAX_FOLDS = 16;

md.renderer.rules.details = (tokens, idx, _options, env) => {
  const { summary, open } = tokens[idx].meta as { summary: string; open: boolean };
  const head = summary ? md.renderInline(summary, env) : escape(t.details);
  const depth = typeof env?.folds === "number" ? env.folds : 0;
  let inner: string;
  if (depth + 1 >= MAX_FOLDS) inner = plainHtml(tokens[idx].content);
  else {
    // Counted on the shared env, which also carries the reply's link references.
    env.folds = depth + 1;
    try {
      inner = md.render(tokens[idx].content, env);
    } finally {
      env.folds = depth;
    }
  }
  return `<details${open ? " open" : ""}><summary>${head}</summary>${inner}</details>\n`;
};

/** Text as it was written, for what cannot be rendered. */
function plainHtml(text: string): string {
  return `<p>${escape(text).replace(/\n/g, "<br>\n")}</p>\n`;
}

// ---- Agent files: ::preview{file="…"} and MEDIA:/path ---------------------------------------

const wordStart = (state: StateInline) => state.pos === 0 || /\s/.test(state.src[state.pos - 1]);

/** Desktop's directive grammar, for `preview` only. Any other directive stays text. */
md.inline.ruler.before("text", "preview_directive", (state, silent) => {
  if (!state.src.startsWith("::preview{", state.pos) || !wordStart(state)) return false;
  const close = state.src.indexOf("}", state.pos);
  if (close < 0 || close - state.pos > 2048 + 10) return false;
  const body = state.src.slice(state.pos + "::preview{".length, close);
  if (body.includes("{")) return false;
  const attrs: Record<string, string> = {};
  for (const match of body.matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[match[1]] = match[2] ?? match[3] ?? "";
  }
  if (!attrs.file) return false;
  if (!silent) {
    const token = state.push("agent_file", "", 0);
    token.meta = { path: attrs.file, preview: /\.(x?html?|htm)$/i.test(attrs.file) };
  }
  state.pos = close + 1;
  return true;
});

/**
 * `MEDIA:/absolute/path`, the desktop prompt's way of attaching a file to a reply. Done on the
 * finished text tokens: markdown-it's text rule would swallow the word before an inline rule saw it.
 */
md.core.ruler.push("media_tags", (state: StateCore) => {
  for (const block of state.tokens) {
    if (block.type !== "inline" || !block.children) continue;
    const out: typeof block.children = [];
    for (const child of block.children) {
      if (child.type !== "text" || !child.content.includes("MEDIA:")) {
        out.push(child);
        continue;
      }
      const pattern = /(^|\s)MEDIA:\s*(\S+)/g;
      let last = 0;
      for (let match = pattern.exec(child.content); match; match = pattern.exec(child.content)) {
        const path = match[2].replace(/[`'")\].,;]+$/, "");
        if (!path) continue;
        const at = match.index + match[1].length;
        if (at > last) out.push(textToken(state, child.content.slice(last, at)));
        const file = new state.Token("agent_file", "", 0);
        file.meta = { path, preview: false };
        out.push(file);
        last = at + match[0].length - match[1].length - (match[2].length - path.length);
      }
      if (last < child.content.length) out.push(textToken(state, child.content.slice(last)));
    }
    block.children = out;
  }
});

function textToken(state: StateCore, content: string) {
  const token = new state.Token("text", "", 0);
  token.content = content;
  return token;
}

// ---- Paths in a reply: links to files on the Hermes host (pathLinks.ts) ------------------------

function safeDecode(href: string): string {
  try {
    return decodeURI(href);
  } catch {
    return href;
  }
}

/** Inline code and running text that name a path become `path_link` tokens. Not in links, code blocks or other Markdown. */
md.core.ruler.push("path_links", (state: StateCore) => {
  if (!state.env?.paths) return;
  for (const block of state.tokens) {
    if (block.type !== "inline" || !block.children) continue;
    const out: typeof block.children = [];
    let inLink = 0;
    for (const child of block.children) {
      if (child.type === "link_open") inLink++;
      if (child.type === "link_close") inLink--;
      if (inLink === 0 && child.type === "code_inline" && replyCommand(child.content, state.env.catalog)) {
        const link = new state.Token("reply_command", "", 0);
        link.content = child.content;
        out.push(link);
      } else if (inLink === 0 && child.type === "code_inline" && looksLikePath(child.content, true)) {
        const link = new state.Token("path_link", "", 0);
        link.meta = { path: child.content.trim(), text: child.content, code: true };
        out.push(link);
      } else if (inLink === 0 && child.type === "text" && child.content.includes("/")) {
        for (const piece of splitPaths(child.content)) {
          if (!piece.path) {
            out.push(textToken(state, piece.text));
            continue;
          }
          const link = new state.Token("path_link", "", 0);
          link.meta = { path: piece.path, text: piece.text, code: false };
          out.push(link);
        }
      } else out.push(child);
    }
    block.children = out;
  }
});

md.renderer.rules.reply_command = (tokens, idx) => {
  const name = escape(tokens[idx].content);
  return `<button type="button" class="tl-reply-command" data-command="${name}"><code>${name}</code></button>`;
};

md.renderer.rules.path_link = (tokens, idx) => {
  const { path, text, code } = tokens[idx].meta as { path: string; text: string; code: boolean };
  const shown = code ? `<code>${escape(text)}</code>` : escape(text);
  return `<a class="tl-path" href="#" data-path="${escape(path)}">${shown}</a>`;
};

md.renderer.rules.agent_file = (tokens, idx) => {
  const { path, preview } = tokens[idx].meta as { path: string; preview: boolean };
  const name = escape(path.split("/").pop() || path);
  return (
    `<span class="tl-file" data-path="${escape(path)}"${preview ? ' data-preview="1"' : ""}>` +
    `<span class="tl-file-chip">${name}</span></span>`
  );
};

/**
 * A reply the renderer fails on is still shown, as its text: one bad message must not blank the chat.
 * With `paths`, file paths it names are links (a finished reply in a chat).
 */
export function renderMarkdown(text: string, live = false, paths = false, catalog?: Catalog | null): string {
  try {
    return md.render(text, { live, paths, catalog });
  } catch {
    return plainHtml(text);
  }
}

// ---- Room text ------------------------------------------------------------------------------
// Text in a group chat may come from a bot on another machine. It is rendered for reading only:
// no previews, no MEDIA files, no images, no formulas or diagrams, and links carry a marker so
// the view can ask before opening them. The real address sits in data-href, not href, so a
// middle-click or "Open in new tab" has nothing to open and only the guarded click works.
const roomMd = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });
roomMd.renderer.rules.image = md.renderer.rules.image;
roomMd.core.ruler.after("block", "open_fences", markOpenFences);
roomMd.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx];
  const lang = (token.info.trim().split(/\s+/)[0] ?? "").toLowerCase();
  return codeBlock(token.content, lang, !token.meta?.open);
};
const roomLinkOpen =
  roomMd.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
roomMd.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const href = token.attrGet("href") ?? "";
  token.attrSet("data-guard", "1");
  token.attrSet("data-href", href);
  token.attrSet("title", href);
  token.attrSet("href", "#");
  token.attrSet("rel", "noopener noreferrer nofollow");
  return roomLinkOpen(tokens, idx, options, env, self);
};

export function renderRoomMarkdown(text: string): string {
  try {
    return roomMd.render(text);
  } catch {
    return plainHtml(text);
  }
}
