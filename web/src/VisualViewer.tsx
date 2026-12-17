import { onPhoto } from "./photoBounds";
import React, { useEffect, useRef, useState } from "./react";
import { readImageDataUrl, type VisualTarget } from "./agentFiles";
import { PreviewBar, usePreviewWindow } from "./PreviewControls";
import { drawMedia, saveFile } from "./mediaView";
import { readDataUrl } from "./ops";
import { t } from "./strings";

const IMAGE_LIMIT = 16 * 1024 * 1024;

/** Keep the same image or PDF frame mounted across size changes, including a native fullscreen exit. */
export function VisualViewer({ target, close }: { target: VisualTarget; close: () => void }) {
  const { path, kind, origin, size, src } = target;
  const name = path.split("/").pop() || path;
  const { dialog, expanded, toggle } = usePreviewWindow(close);
  const [image, setImage] = useState(src);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const zoomLabel = expanded ? t.exitFullscreen : t.enterFullscreen;

  useEffect(() => {
    if (kind === "pdf") return drawMedia(box.current!, path, "pdf", origin, { size });
    if (src) return;
    if (size !== undefined && size > IMAGE_LIMIT) {
      setError(t.tooLargeToPreview);
      return;
    }
    let live = true;
    const read = origin.host ? readDataUrl(path) : readImageDataUrl(path, origin.sessionId, undefined, origin.profile ?? "");
    read.then((url) => {
      if (live) setImage(url);
    }).catch(() => {
      if (live) setError(t.fileUnavailable);
    });
    return () => { live = false; };
  }, [kind, path, origin, size, src]);

  async function download() {
    if (image?.startsWith("data:image/")) {
      const link = document.createElement("a");
      link.href = image;
      link.download = name;
      link.click();
      return;
    }
    setSaving(true);
    setSaveFailed(false);
    try {
      await saveFile(path, origin);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="tl-modal-back tl-visual-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className={`tl-modal tl-visual tl-visual-${kind}${expanded ? " tl-visual-expanded" : ""}`}
        ref={dialog} role="dialog" tabIndex={-1} aria-modal="true" aria-label={name}>
        <PreviewBar name={name} path={path} saving={saving} download={download} close={close} expanded={expanded} toggle={toggle} />
        {saveFailed && <div role="alert" className="tl-note tl-error">{t.fileUnavailable}</div>}
        <div ref={box} className="tl-viewer-content" onClick={e => {
          if (kind === "image" && e.target === e.currentTarget) close();
        }}>
          {kind === "image" && (error ? <div className="tl-note" role="alert">{error}</div>
            : image ? <button className="tl-image-button" aria-label={zoomLabel}
              onPointerDown={e => { press.current = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; }}
              onPointerCancel={() => { press.current = null; }}
              onPointerMove={e => {
                const start = press.current;
                if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) press.current = null;
              }}
              onClick={e => {
                if (!e.detail) return toggle(); // Keyboard activation.
                const start = press.current;
                press.current = null;
                if (!start) return;
                const img = e.currentTarget.querySelector("img")!;
                const end = { x: e.clientX, y: e.clientY };
                const hit = onPhoto(img, end);
                if (onPhoto(img, start) !== hit) return;
                if (hit) toggle();
                else close();
              }}>
              <img className="tl-viewer-image" src={image} alt={name}
                onError={() => setError(t.fileUnavailable)} />
            </button>
            : <div className="tl-note" role="status">{t.loading}</div>)}
        </div>
      </div>
    </div>
  );
}
