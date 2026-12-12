// "Files in this chat": what one chat produced, worked out from its stored rows.
// Rules: hermes-talaria docs/features/files-and-artifacts.md, section 8.
import React, { useEffect, useRef, useState } from "./react";
import { openFileViewer } from "./agentFiles";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { loadArtifacts, type Artifact, type Source } from "./chatFiles";
import { mediaKind } from "./media";
import { downloadFile, probeFile } from "./ops";
import { chatProfile } from "./sdk";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { limitReads, nearViewport } from "./nearViewport";
import { errorText, formatSize } from "./util";

type Filter = "all" | "images" | "files" | "links";

export function ArtifactsPanel({
  sessionId,
  onClose,
  onShowInFolder,
}: {
  sessionId: string;
  onClose: () => void;
  onShowInFolder: (folder: string) => void;
}) {
  const profile = chatProfile() ?? "";
  const [scan, setScan] = useState<{ items: Artifact[]; partial: boolean; probe: Probe } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setScan(null);
    setError(null);
    loadArtifacts(sessionId, profile, signal).then(
      (result) => {
        if (signal.aborted) return;
        const limit = limitReads(4);
        // Share one result per path even when a filter unmounts a row during its request.
        const cache = new Map<string, Promise<Fact>>();
        const probe: Probe = (path) => {
          let pending = cache.get(path);
          if (!pending) {
            pending = limit(signal, () => probeFile(path, { sessionId, profile, signal })).catch(() => ({ exists: null }));
            cache.set(path, pending);
          }
          return pending;
        };
        setScan({ ...result, probe });
      },
      (e) => { if (!signal.aborted) setError(errorText(e)); },
    );
    return () => controller.abort();
  }, [sessionId, profile]);

  const shown = (scan?.items ?? []).filter((a) =>
    filter === "all" ? true : filter === "images" ? a.image : filter === "links" ? a.source === "link" : a.source !== "link" && !a.image,
  );
  const dialog = useDialog(onClose);

  const sourceName: Record<Source, string> = {
    delivered: t.artSent,
    preview: t.artPreview,
    written: t.artWritten,
    attached: t.artAttached,
    link: t.artLink,
  };

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-artifacts" role="dialog" aria-modal="true" aria-label={t.chatFiles}>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">{t.chatFiles}</span>
          <button className="tl-mgmt-close" aria-label={t.close} title={t.close} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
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
        <div className="tl-mgmt-body">
          {error && <div className="tl-note tl-error">{error}</div>}
          {!scan && !error && <Skeleton />}
          {scan && shown.length === 0 && <div className="tl-note">{t.noChatFiles}</div>}
          {scan?.partial && <div className="tl-mgmt-hint">{t.artPartial}</div>}
          <div className="tl-mgmt-list">
            {scan && shown.map((a) => (
              <ArtifactRow key={a.path} artifact={a} sourceName={sourceName[a.source]} probe={scan.probe}
                sessionId={sessionId} profile={profile} onShowInFolder={onShowInFolder} setError={setError} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type Fact = { exists: boolean | null; size?: number };
type Probe = (path: string) => Promise<Fact>;

function ArtifactRow({ artifact: a, sourceName, probe, sessionId, profile, onShowInFolder, setError }: {
  artifact: Artifact;
  sourceName: string;
  probe: Probe;
  sessionId: string;
  profile?: string;
  onShowInFolder: (folder: string) => void;
  setError: (error: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fact, setFact] = useState<Fact>();
  useEffect(() => {
    if (!ref.current || a.source === "link") return;
    let live = true;
    const stop = nearViewport(ref.current, () => {
      probe(a.path).then((result) => { if (live) setFact(result); });
    });
    return () => {
      live = false;
      stop();
    };
  }, [a, probe]);

  const gone = fact?.exists === false;
  const kind = a.source === "link" || a.image ? null : mediaKind(a.path);
  return (
    <div ref={ref} className={`tl-mgmt-item ${gone ? "tl-art-gone" : ""}`}>
      <div className="tl-mgmt-row">
        <span className="tl-file-icon" aria-hidden>
          <Icon name={a.source === "link" ? "arrow-square-out" : a.image ? "image" : "file-text"} />
        </span>
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">
            {a.name}
            <span className="tl-tag">{sourceName}</span>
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
                {!gone && kind && (
                  <button
                    className="tl-inline-action"
                    onClick={(e) => openFileViewer(e.currentTarget, a.path, kind, { sessionId, profile }, fact?.size)}
                  >
                    {kind === "pdf" ? t.openFull : t.play}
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
}
