import React from "./react";
import { useWidePanel } from "./Artifacts";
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
  const local = /(^|\.)localhost\.?$|^\[::1\]$|^127\.\d+\.\d+\.\d+$/.test(site.hostname);
  const link = { href: site.href, target: "_blank", rel: "noopener noreferrer" };
  return (
    <div className="tl-website-offer tl-viewer-actions">
      <a {...link} className="tl-file-chip tl-file-download tl-file-preview"
        onClick={event => {
          if (!wide || event.metaKey || event.ctrlKey) return;
          event.preventDefault();
          showBesideChat(site);
        }}>
        <span><bdi dir="ltr">{site.host}</bdi>{local && " (" + t.previewLocal + ")"}{label && " · " + label}</span>
        <span>{t.preview}</span>
      </a>
      {wide && <a className="tl-head-icon" {...link}
        title={t.openLink} aria-label={t.openLink}><Icon name="arrow-square-out" /></a>}
    </div>
  );
}
