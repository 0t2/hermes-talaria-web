// Open-source licences: every npm package bundled into app.js or into the folders beside it
// (mermaid/, terminal/), with its licence text. build.mjs makes the list from the bundles'
// metafiles; nothing is kept by hand.
import React, { useEffect, useMemo, useState } from "./react";
import { Icon } from "./Icon";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText } from "./util";

interface Licence {
  name: string;
  version: string;
  license: string;
  homepage?: string;
  text: string;
}

declare const __TALARIA_VERSION__: string;
export const appVersion = typeof __TALARIA_VERSION__ === "string" ? __TALARIA_VERSION__ : "";

// Each licence text is written once; a row names its text by its place in `texts`.
declare const __TALARIA_LICENCES__: { lines: string[]; texts: number[][]; rows: (Omit<Licence, "text"> & { text: number })[] };
async function loadLicences(): Promise<Licence[]> {
  if (typeof __TALARIA_LICENCES__ === "undefined") return [];
  const { lines, texts, rows } = __TALARIA_LICENCES__;
  const content = texts.map(text => text.map(i => lines[i]).join("\n"));
  return rows.map(row => ({ ...row, text: content[row.text] ?? "" }));
}

export function LicencesView({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<Licence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Licence | null>(null);

  useEffect(() => {
    loadLicences().then(setRows).catch((e) => setError(errorText(e)));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => !q || `${r.name} ${r.license}`.toLowerCase().includes(q));
  }, [rows, query]);

  if (open) {
    return (
      <div className="tl-licences">
        <button className="tl-back" onClick={() => setOpen(null)}>
          <Icon name="caret-left" /> {t.licences}
        </button>
        <div className="tl-licence-head">
          <span className="tl-mgmt-name">{open.name}</span>
          <span className="tl-mgmt-sub">
            {open.version} · {open.license || t.licenceUnknown}
          </span>
          {open.homepage && /^https?:\/\//.test(open.homepage) && (
            <a className="tl-link" href={open.homepage} target="_blank" rel="noreferrer noopener">
              {open.homepage}
            </a>
          )}
        </div>
        {open.text ? <pre className="tl-licence-text">{open.text}</pre> : <div className="tl-note">{t.licenceNoText}</div>}
      </div>
    );
  }

  return (
    <div className="tl-licences">
      <button className="tl-back" onClick={onBack}>
        <Icon name="caret-left" /> {t.settingsGeneral}
      </button>
      <div className="tl-mgmt-hint">{t.licencesHint}</div>
      <div className="tl-search">
        <input className="tl-field" placeholder={t.licencesSearch} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {!rows && !error && <Skeleton />}
      {rows && shown.length === 0 && <div className="tl-note">{t.empty}</div>}
      <div className="tl-licence-list">
        {shown.map((r) => (
          <button key={`${r.name}@${r.version}`} className="tl-mgmt-row tl-licence-row" onClick={() => setOpen(r)}>
            <span className="tl-mgmt-main">
              <span className="tl-mgmt-name">{r.name}</span>
              <span className="tl-mgmt-sub">{r.version}</span>
            </span>
            <span className="tl-tag">{r.license || t.licenceUnknown}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
