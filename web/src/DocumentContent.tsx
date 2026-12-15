import React, { useLayoutEffect, useState } from "./react";
import { frameDocument } from "./agentFiles";
import { highlighter } from "./lazy";
import { canHighlightFile } from "./fileText";

/** The same isolated, offline document as a ::preview card. Keep the frame alive on resize. */
export function HtmlPage({ text, title }: { text: string; title: string }) {
  const page = React.useMemo(() => frameDocument(text, false), [text]);
  return <iframe className="tl-viewer-frame" title={title} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={page} />;
}

/** Render plain cells only. Formulae, URLs and markup in a spreadsheet are data. */
export function TableView({ rows }: { rows: string[][] }) {
  return (
    <div className="tl-document-table" tabIndex={0}>
      <table>
        <thead><tr>{rows[0].map((cell, j) => <th key={j} scope="col">{cell}</th>)}</tr></thead>
        <tbody>
          {rows.slice(1).map((row, i) => (
            <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CodeView({ text, language }: { text: string; language: string }) {
  const [coloured, setColoured] = useState<{ text: string; language: string; html: string } | null>(null);
  useLayoutEffect(() => {
    if (!language || !canHighlightFile(text)) return;
    let live = true;
    let timer: number | undefined;
    const colour = () => {
      highlighter().then((h) => {
        if (!live) return;
        const html = h.highlight(text, language);
        if (html) setColoured({ text, language, html });
      }).catch(() => {});
    };
    // Leave time for the browser to present the plain frame before colouring on the main thread.
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        timer = window.setTimeout(colour, 50);
      });
    });
    return () => {
      live = false;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [text, language]);
  const html = coloured?.text === text && coloured.language === language ? coloured.html : null;
  return (
    <pre className={`tl-file-code${language === "text" ? " tl-text-wrap" : ""}`}>
      {html ? <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /> : <code>{text}</code>}
    </pre>
  );
}
