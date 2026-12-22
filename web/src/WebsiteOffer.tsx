import React, { useState } from "./react";
import { useWidePanel } from "./Artifacts";
import { localPreviewSite } from "./chatPreview";
import { useDialog } from "./dialog";
import { copyText } from "./MarkdownView";
import { Icon } from "./Icon";
import { t } from "./strings";

// Keep the chat's frame-src policy intact. The browser decides whether to honor window placement.
function showBesideChat(site: URL) {
  const width = Math.round(window.outerWidth * 0.45);
  const left = window.screenX + window.outerWidth - width;
  window.open(site.href, "_blank",
    `popup,noopener,noreferrer,left=${left},top=${window.screenY},width=${width},height=${window.outerHeight}`);
}

export function WebsiteOffer({ site, label }: { site: URL; label?: string }) {
  const wide = useWidePanel();
  const [asking, setAsking] = useState(false);
  const icon = <><Icon name="eye" /><span>{t.preview}</span></>;
  if (localPreviewSite(site)) {
    return (
      <div className="tl-preview-offer tl-website-offer">
        <button type="button" className="tl-preview-link" aria-haspopup="dialog" onClick={() => setAsking(true)}>
          {icon}
          <bdi>{label || site.host}</bdi>
          <span className="tl-preview-local">{t.previewLocal}</span>
        </button>
        {asking && <LocalPreviewDialog site={site} wide={wide} close={() => setAsking(false)} />}
      </div>
    );
  }
  const link = { href: site.href, target: "_blank", rel: "noopener noreferrer" };
  return (
    <div className="tl-preview-offer tl-website-offer tl-viewer-actions">
      <a {...link} className="tl-preview-link"
        onClick={event => {
          if (!wide || event.metaKey || event.ctrlKey) return;
          event.preventDefault();
          showBesideChat(site);
        }}>
        {icon}
        <bdi dir="ltr">{site.host}{label && " · " + label}</bdi>
      </a>
      {wide && <a className="tl-head-icon" {...link}
        title={t.openLink} aria-label={t.openLink}><Icon name="arrow-square-out" /></a>}
    </div>
  );
}

function LocalPreviewDialog({ site, wide, close }: { site: URL; wide: boolean; close: () => void }) {
  const dialog = useDialog(close);
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div className="tl-modal-back" onMouseDown={event => event.target === event.currentTarget && close()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-link-dialog" role="dialog" aria-modal="true"
        aria-label={t.previewLocal} aria-describedby="tl-preview-hint">
        <div className="tl-modal-title">{t.previewLocal}</div>
        <div id="tl-preview-hint">{t.previewLocalHint}</div>
        <div className="tl-link-address" dir="ltr">{site.href}</div>
        <div className="tl-modal-actions tl-preview-actions">
          <button className="tl-button" onClick={close}>{t.cancel}</button>
          <button className="tl-button" onClick={() => copyText(site.href).then(setCopied)}>
            <span aria-live="polite">{copied === null ? t.previewCopy : copied ? t.copied : t.copyFailed}</span>
          </button>
          <button className="tl-button tl-primary" onClick={() => {
            if (wide) showBesideChat(site);
            else window.open(site.href, "_blank", "noopener,noreferrer");
            close();
          }}>{t.previewOpenHere}</button>
        </div>
      </div>
    </div>
  );
}
