// The event is transient. Rebuild a tap target from the chat's own stored calls, or
// remember the target for an event with no transcript row. Never store the HTML.
import { previewPath } from "./fileText";
import { chatLink } from "./trustedLinks";
import type { Item } from "./transcript";

export interface PreviewMark { path: string; closed?: boolean; label?: string }

/** An explicit preview offer may point at a development server. Never feed it to a file route. */
export function previewSite(value: string): URL | null {
  if (value.length > 4096 || !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || /[\\\x00-\x1f\x7f]/.test(value)) return null;
  return chatLink(value);
}

export function previewTarget(raw: unknown, label?: unknown): PreviewMark | undefined {
  if (typeof raw !== "string") return;
  const value = raw.trim().replace(/^`|`$/g, "");
  const path = previewPath(value);
  if (path) return { path };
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

export function historyPreview(items: readonly Item[]): PreviewMark | undefined {
  let last: PreviewMark | undefined;
  for (const item of items) {
    if (item.kind === "tool" && item.preview) {
      const mark = item.preview;
      if (!mark.closed || !mark.path || !last || last.path === mark.path) last = mark;
    } else if (item.kind === "assistant" && item.text.includes("::preview")) {
      for (const match of item.text.matchAll(/(?:^|\s)::preview\{[^{}]*?\bfile\s*=\s*(["'])(.*?)\1[^{}]*\}/g)) {
        const path = previewPath(match[2]);
        if (path) last = { path };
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
      localStorage.setItem(key, JSON.stringify(next));
    }
    const mark = entries.find(([k]) => k === chat)?.[1];
    if (mark && (previewPath(mark.path) || previewSite(mark.path))) return mark;
  } catch { /* The stored transcript still works without local storage. */ }
}
