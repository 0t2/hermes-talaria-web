// "Files in this chat": what one chat produced, worked out from its stored rows.
// Rules: hermes-talaria docs/features/files-and-artifacts.md, section 8.
import React, { useEffect, useMemo, useRef, useState } from "./react";
import { isTextPath } from "./pathLinks";
import { openDocument, openFileViewer, openVisual } from "./agentFiles";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { loadMessages, PAGE_SIZE, type MessageRow } from "./api";
import { matchesWords } from "./workspace";
import { mediaKind } from "./media";
import { downloadFile, probeFile } from "./ops";
import { chatProfile } from "./sdk";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { buildTranscript, type Item } from "./transcript";
import { errorText, formatSize } from "./util";

type Source = "delivered" | "preview" | "written" | "attached" | "link";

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
export function artifactsOf(items: Item[]): Artifact[] {
  const found = new Map<string, Artifact>();
  for (const item of [...items].reverse()) {
    if (item.kind === "user") {
      for (const a of item.attachments) if (a.kind !== "marker") add(found, a.ref, "attached");
    } else if (item.kind === "assistant") {
      for (const m of item.text.matchAll(/(?:^|\s)\**MEDIA:\s*([^\s*]+)/g)) add(found, m[1], "delivered");
      for (const m of item.text.matchAll(/::preview\{[^}]*file\s*=\s*"([^"]+)"/g)) add(found, m[1], "preview");
      for (const m of item.text.matchAll(/https?:\/\/[^\s)<>\]"']+/g)) add(found, m[0], "link");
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
  return [...found.values()];
}

type Filter = "all" | "images" | "files" | "links";

export function ArtifactsPanel({
  sessionId,
  summary,
  running,
  onClose,
  onShowInFolder,
}: {
  sessionId: string;
  summary: React.ReactNode;
  running: boolean;
  onClose: () => void;
  onShowInFolder: (folder: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1100px)").matches);
  useEffect(() => {
    const screen = window.matchMedia("(min-width: 1100px)");
    const resize = () => setWide(screen.matches);
    screen.addEventListener("change", resize);
    return () => screen.removeEventListener("change", resize);
  }, []);
  const [items, setItems] = useState<Item[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [facts, setFacts] = useState<Record<string, { exists: boolean | null; size?: number }>>({});
  const profile = chatProfile();
  const [revision, refresh] = useState(0);
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running) refresh((n) => n + 1);
    wasRunning.current = running;
  }, [running]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const rows: MessageRow[] = [];
        let page = 0;
        for (; page < MAX_PAGES; page++) {
          const got = await loadMessages(sessionId, page * PAGE_SIZE, profile);
          if (!live) return;
          rows.unshift(...got.messages);
          if (got.messages.length < PAGE_SIZE) break;
        }
        if (!live) return;
        setError(null);
        setPartial(page === MAX_PAGES);
        setItems(buildTranscript(rows));
      } catch (e) {
        if (live) setError(errorText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [sessionId, profile, revision]);

  const all = useMemo(() => (items ? artifactsOf(items) : []), [items]);
  const shown = all.filter((a) => matchesWords(query, a.path, a.name) && (
    filter === "all" ? true : filter === "images" ? a.image : filter === "links" ? a.source === "link" : a.source !== "link" && !a.image
  ));

  // Whether each file is still there, for the rows on screen. Each path is asked about once per
  // chat, and its answer is kept whichever filter is picked by the time it comes: dropping it
  // would leave the row without one for good.
  const asked = useRef({ session: sessionId, paths: new Set<string>() });
  useEffect(() => {
    if (asked.current.session !== sessionId) {
      asked.current = { session: sessionId, paths: new Set() };
      setFacts({});
    }
    const mine = asked.current;
    for (const a of shown) {
      if (a.source === "link" || mine.paths.has(a.path)) continue;
      mine.paths.add(a.path);
      const keep = (fact: { exists: boolean | null; size?: number }) => asked.current === mine && setFacts((f) => ({ ...f, [a.path]: fact }));
      keep({ exists: null });
      probeFile(a.path, { sessionId, profile })
        .then(keep)
        .catch(() => keep({ exists: null }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.map((a) => a.path).join("\n"), sessionId]);


  const sourceName: Record<Source, string> = {
    delivered: t.artSent,
    preview: t.artPreview,
    written: t.artWritten,
    attached: t.artAttached,
    link: t.artLink,
  };

  const content = (
    <>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">{wide ? t.work_panel : t.chatFiles}</span>
          <button className="tl-mgmt-close" aria-label={t.close} title={t.close} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="tl-mgmt-body">
        {wide && <div className="tl-work-info">{summary}<strong>{t.chatFiles}</strong></div>}
        <input className="tl-field tl-art-search" type="search" aria-label={t.work_find} placeholder={t.work_find}
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="tl-chips">
          {(
            [
              ["all", t.all],
              ["images", t.artImages],
              ["files", t.artFiles],
              ["links", t.artLinks],
            ] as const
          ).map(([key, label]) => (
            <button key={key} className={filter === key ? "tl-chip-on" : ""} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
          {error && <div className="tl-note tl-error">{error}</div>}
          {!items && !error && <Skeleton />}
          {items && shown.length === 0 && <div className="tl-note">{all.length ? t.noResults : t.noChatFiles}</div>}
          {partial && <div className="tl-mgmt-hint">{t.artPartial}</div>}
          <div className="tl-mgmt-list">
            {shown.map((a) => {
              const fact = facts[a.path];
              const gone = fact?.exists === false;
              const kind = a.source === "link" || a.image ? null : mediaKind(a.path);
              return (
                <div key={a.path} className={`tl-mgmt-item ${gone ? "tl-art-gone" : ""}`}>
                  <div className="tl-mgmt-row">
                    <span className="tl-file-icon" aria-hidden>
                      <Icon name={a.source === "link" ? "arrow-square-out" : a.image ? "image" : "file-text"} />
                    </span>
                    <div className="tl-mgmt-main">
                      <span className="tl-mgmt-name">
                        {a.name}
                        <span className="tl-tag">{sourceName[a.source]}</span>
                        {gone && <span className="tl-tag tl-tag-warn">{t.artGone}</span>}
                      </span>
                      <span className="tl-mgmt-sub">
                        {a.path}
                        {fact?.size !== undefined ? ` · ${formatSize(fact.size)}` : ""}
                      </span>
                      <span className="tl-mgmt-links">
                        {a.source === "link" ? (
                          <a className="tl-inline-action" href={a.path} target="_blank" rel="noopener noreferrer">
                            {t.openLink}
                          </a>
                        ) : (
                          <>
                            {!gone && !kind && (a.image || isTextPath(a.path)) && (
                              <button className="tl-inline-action" onClick={(e) => a.image
                                ? openVisual(e.currentTarget, { kind: "image", path: a.path, origin: { sessionId, profile }, size: fact?.size })
                                : openDocument(e.currentTarget, a.path, sessionId, profile)}>
                                {t.preview}
                              </button>
                            )}
                            {!gone && kind && (
                              <button
                                className="tl-inline-action"
                                onClick={(e) => openFileViewer(e.currentTarget, a.path, kind, { sessionId, profile }, fact?.size)}
                              >
                                {kind === "pdf" ? t.preview : t.play}
                              </button>
                            )}
                            {!gone && (
                              <button
                                className="tl-inline-action"
                                onClick={() => downloadFile(a.path, { sessionId, profile }).catch((e) => setError(errorText(e)))}
                              >
                                {t.download}
                              </button>
                            )}
                            {a.path.startsWith("/") && (
                              <button
                                className="tl-inline-action"
                                onClick={() => onShowInFolder(a.path.slice(0, a.path.lastIndexOf("/")) || "/")}
                              >
                                {t.showInFolder}
                              </button>
                            )}
                            <button className="tl-inline-action" onClick={() => navigator.clipboard?.writeText(a.path)}>
                              {t.copyPath}
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
    </>
  );
  return wide
    ? <aside className="tl-workspace tl-artifacts" aria-label={t.work_panel}>{content}</aside>
    : <FilesDialog onClose={onClose}>{content}</FilesDialog>;
}

function FilesDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const dialog = useDialog(onClose);
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-artifacts" role="dialog" aria-modal="true" aria-label={t.chatFiles}>
        {children}
      </div>
    </div>
  );
}
