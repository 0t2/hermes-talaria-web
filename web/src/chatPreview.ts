// The event is transient. Rebuild a tap target from the chat's own stored calls, or
// remember the target for an event with no transcript row. Never store the HTML.
import { previewPath } from "./fileText";
import { chatLink } from "./trustedLinks";
import type { Item, ToolItem } from "./transcript";

export interface PreviewMark { path: string; closed?: boolean; label?: string; rowId?: number }

// URL normalizes abbreviated IPv4, expanded IPv6 and IPv4-mapped addresses.
// A browser opens loopback on its own device, even when Hermes runs elsewhere.
export function localPreviewSite(site: URL): boolean {
  const host = site.hostname.replace(/\.+$/, "");
  return host === "localhost" || host.endsWith(".localhost") || /^127\.\d+\.\d+\.\d+$/.test(host) ||
    host === "[::1]" || /^\[::ffff:7f[\da-f]{2}:[\da-f]{1,4}\]$/.test(host) ||
    host === "0.0.0.0" || host === "[::]";
}

/** An explicit preview offer may point at a development server. Never feed it to a file route. */
export function previewSite(value: string): URL | null {
  if (value.length > 4096 || !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || /[\\\x00-\x1f\x7f]/.test(value)) return null;
  return chatLink(value);
}

export function previewTarget(raw: unknown, label?: unknown): PreviewMark | undefined {
  if (typeof raw !== "string") return;
  const value = raw.trim().replace(/^`|`$/g, "");
  const path = previewPath(value);
  if (path) return typeof label === "string" ? { path, label: label.trim().slice(0, 160) } : { path };
  const site = previewSite(value);
  if (site) return { path: site.href, label: typeof label === "string" ? label.trim().slice(0, 160) : "" };
}

export function toolPreview(name: string, args: unknown): PreviewMark | undefined {
  if (!args || typeof args !== "object") return;
  const input = args as Record<string, unknown>;
  const action = name === "desktop_preview" ? input.action : name === "open_preview" ? "open" :
    name === "close_preview" ? "close" : name === "write_file" || name === "patch" ? "write" : null;
  if (action !== "open" && action !== "close" && action !== "write") return;
  const raw = action === "write" ? input.path ?? input.file_path : input.url;
  if (action === "close" && (raw == null || raw === "")) return { path: "", closed: true };
  if (action === "write") {
    const path = previewPath(raw);
    return path ? { path } : undefined;
  }
  const mark = previewTarget(raw, input.label);
  if (mark && action === "close") mark.closed = true;
  return mark;
}

function argumentsOf(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return; }
}

// Hermes can bridge several named calls in one tool_call. Keep their order so a close
// applies to the right page. Only inspect the wrapper itself, never arbitrary nested data.
export function toolPreviews(name: string, args: unknown): PreviewMark[] | undefined {
  const input = argumentsOf(args);
  if (!input || typeof input !== "object") return;
  const calls = "calls" in input && input.calls;
  if ((name === "tool_call" || name === "desktop_preview") && Array.isArray(calls)) {
    const marks: PreviewMark[] = [];
    for (const call of calls) {
      if (call?.name !== "desktop_preview" && call?.name !== "open_preview" && call?.name !== "close_preview") continue;
      const mark = toolPreview(call.name, argumentsOf(call.arguments));
      if (mark) marks.push(mark);
    }
    return marks.length ? marks : undefined;
  }
  const mark = toolPreview(name, input);
  return mark && [mark];
}

export function localOffers(item: ToolItem): PreviewMark[] {
  if (item.running || item.failed || item.name === "write_file" || item.name === "patch") return [];
  return item.previews?.filter(mark => !mark.closed && previewPath(mark.path)) ?? [];
}

export function historyPreview(items: readonly Item[]): PreviewMark | undefined {
  let last: PreviewMark | undefined;
  for (const item of items) {
    if (item.kind === "tool" && item.previews && !item.failed) {
      for (const mark of item.previews) {
        if (!mark.closed || !mark.path || !last || last.path === mark.path) last = mark;
      }
    } else if (item.kind === "assistant" && item.text.includes("::preview")) {
      for (const match of item.text.matchAll(/(?:^|\s)::preview\{[^{}]*?\bfile\s*=\s*(["'])(.*?)\1[^{}]*\}/g)) {
        const path = previewPath(match[2]);
        if (path) last = { path, rowId: item.rowId };
      }
    }
  }
  return last;
}

/** One bounded list per origin; the same id under another profile is a different chat. */
export function previewMemory(profile: string, id: string, update?: PreviewMark): PreviewMark | undefined {
  try {
    const key = "talaria:previews";
    const entries: [string, PreviewMark][] = JSON.parse(localStorage.getItem(key) || "[]");
    const chat = JSON.stringify([profile, id]);
    if (update) {
      const site = previewSite(update.path);
      const next = entries.filter(([k]) => k !== chat).slice(0, 79);
      // Leave signed links in the transcript only.
      if (previewPath(update.path) || (site && !site.search && !site.hash)) next.unshift([chat, update]);
      else if (site && update.closed && update.rowId != null) {
        next.unshift([chat, { path: "", closed: true, rowId: update.rowId }]);
      }
      localStorage.setItem(key, JSON.stringify(next));
    }
    const mark = entries.find(([k]) => k === chat)?.[1];
    if (mark && (previewPath(mark.path) || previewSite(mark.path) ||
        (mark.closed && mark.path === "" && Number.isInteger(mark.rowId)))) return mark;
  } catch { /* The stored transcript still works without local storage. */ }
}
