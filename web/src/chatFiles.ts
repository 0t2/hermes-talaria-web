import { previewSite } from "./chatPreview";
import { loadMessages, PAGE_SIZE } from "./api";
import { buildTranscript, type Item } from "./transcript";

export type Source = "delivered" | "preview" | "written" | "attached" | "link";

export interface Artifact {
  path: string;
  source: Source;
  name: string;
  image: boolean;
}

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i;
const WRITERS = new Set(["write_file", "patch", "image_generate"]);
const MAX_PAGES = 8;

function add(list: Map<string, Artifact>, path: string, source: Source) {
  const clean = path.trim().replace(/^["'`]+|["'`).,;]+$/g, "");
  if (!clean || list.has(clean)) return;
  const name = source === "link" ? clean.replace(/^https?:\/\//, "").slice(0, 80) : clean.split("/").pop() || clean;
  list.set(clean, { path: clean, source, name, image: source !== "link" && IMAGE.test(clean) });
}

/** Newest first; one path is listed once, at its newest mention. */
function collect(found: Map<string, Artifact>, items: Item[]) {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "user") {
      for (const a of item.attachments) if (a.kind !== "marker") add(found, a.ref, "attached");
    } else if (item.kind === "assistant") {
      for (const m of item.text.matchAll(/(?:^|\s)\**MEDIA:\s*([^\s*]+)/g)) add(found, m[1], "delivered");
      for (const m of item.text.matchAll(/::preview\{[^}]*file\s*=\s*"([^"]+)"/g)) add(found, m[1], "preview");
      for (const m of item.text.matchAll(/https?:\/\/[^\s)<>\]"']+/g)) add(found, m[0], "link");
    } else if (item.kind === "tool" && item.preview && !item.preview.closed && !WRITERS.has(item.name)) {
      if (!previewSite(item.preview.path)) add(found, item.preview.path, "preview");
    } else if (item.kind === "tool" && WRITERS.has(item.name) && item.args) {
      try {
        const args = JSON.parse(item.args) as Record<string, unknown>;
        const path = args.path ?? args.file_path ?? args.output_path;
        if (typeof path === "string") add(found, path, "written");
      } catch {
        // Arguments that are not JSON name no file.
      }
    }
  }
}

/** Only the references outlive a page. A tool's arguments are on its call, never its result. */
export async function loadArtifacts(sessionId: string, profile: string | undefined, signal: AbortSignal) {
  const found = new Map<string, Artifact>();
  let partial = true;
  for (let page = 0; page < MAX_PAGES; page++) {
    signal.throwIfAborted();
    const { messages } = await loadMessages(sessionId, page * PAGE_SIZE, signal, profile);
    signal.throwIfAborted();
    collect(found, buildTranscript(messages.filter((row) => row.role === "user" || row.role === "assistant")));
    if (messages.length < PAGE_SIZE) {
      partial = false;
      break;
    }
  }
  return { items: [...found.values()], partial };
}
