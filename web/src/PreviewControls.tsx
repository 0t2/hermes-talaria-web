import React, { useEffect, useState } from "./react";
import { useDialog } from "./dialog";
import { Icon } from "./Icon";
import { t } from "./strings";

/** File panes only take over the keyboard while expanded. Dialogs also handle Escape at normal size. */
export function usePreviewWindow(close?: () => void, docked = false) {
  const [expanded, setExpanded] = useState(false);
  const modal = !docked || expanded;
  const dialog = useDialog(() => expanded ? restore() : close?.(), { enabled: !!close || expanded, modal, focus: modal });

  useEffect(() => {
    const changed = () => setExpanded(document.fullscreenElement === dialog.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [dialog]);

  function restore() {
    setExpanded(false);
    if (dialog.current && document.fullscreenElement === dialog.current) void document.exitFullscreen().catch(() => {});
  }

  function toggle() {
    if (expanded) return restore();
    // Keep the viewport-sized layout even on mobile browsers that refuse fullscreen.
    setExpanded(true);
    if (document.fullscreenEnabled) void dialog.current?.requestFullscreen?.().catch(() => {});
  }

  return { dialog, expanded, toggle };
}

type Zoom = Pick<ReturnType<typeof usePreviewWindow>, "expanded" | "toggle">;

export function FullscreenButton({ expanded, toggle }: Zoom) {
  const label = expanded ? t.exitFullscreen : t.enterFullscreen;
  return (
    <button type="button" className="tl-head-icon tl-preview-zoom" title={label} aria-label={label} onClick={toggle}>
      <Icon name={expanded ? "arrows-in" : "arrows-out"} />
    </button>
  );
}

export function PreviewBar({ name, path, saving, download, close, expanded, toggle }: Zoom & {
  name: string;
  path: string;
  saving: boolean;
  download: () => void;
  close: () => void;
}) {
  return (
    <header className="tl-viewer-bar">
      <span className="tl-document-name" title={path}>{name}</span>
      <div className="tl-viewer-actions">
        <button className="tl-head-icon" title={saving ? t.loading : t.download} aria-label={t.download} onClick={download} disabled={saving} aria-busy={saving}>
          <Icon name="download-simple" />
        </button>
        <FullscreenButton expanded={expanded} toggle={toggle} />
        <button className="tl-head-icon" title={t.close} aria-label={t.close} onClick={close}><Icon name="x" /></button>
      </div>
    </header>
  );
}
