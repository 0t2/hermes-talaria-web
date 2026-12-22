import React, { useEffect, useLayoutEffect, useMemo, useState } from "./react";
import { VisualViewer } from "./VisualViewer";
import { hasPanelSpace, useWidePanel } from "./Artifacts";
import { decodeText, readDataUrl, OPEN_DOCUMENT, type VisualTarget, type DocumentTarget } from "./agentFiles";
import { PreviewBar, usePreviewWindow } from "./PreviewControls";
import { CodeView, HtmlPage, TableView } from "./DocumentContent";
import { HTML, HTML_MAX, languageOf, MARKDOWN, pageText, tableRows } from "./fileText";
import { RoomMarkdown } from "./MarkdownView";
import { downloadFile, readChatText, type ChatText } from "./ops";
import { t } from "./strings";
import { formatSize, httpStatus } from "./util";

type Target = DocumentTarget | VisualTarget;

/** Only an offer arriving in the foreground can open beside the chat. Phones offer a tap. */
export function useDocumentViewer(scope: string, offer: (DocumentTarget & { restored?: boolean }) | null, visible: boolean) {
  const wide = useWidePanel();
  const [target, setTarget] = useState<Target | null>(null);
  useLayoutEffect(() => setTarget(null), [scope]);
  useEffect(() => {
    const open = (event: Event) => setTarget((event as CustomEvent<Target>).detail);
    window.addEventListener(OPEN_DOCUMENT, open);
    return () => window.removeEventListener(OPEN_DOCUMENT, open);
  }, []);
  useEffect(() => {
    if (!offer) return;
    if (!offer.restored && hasPanelSpace() && visible && !document.querySelector(".tl-modal-back")) setTarget(offer);
    return () => setTarget(current => current === offer ? null : current);
  }, [offer]);
  const close = () => setTarget(null);
  const docked = wide && !!target && !("kind" in target) && HTML.test(target.path);
  // Opening the same file from its tool card creates a separate target object.
  const showing = !!offer && !!target && !("kind" in target) && target.path === offer.path &&
    target.sessionId === offer.sessionId && (target.profile ?? "") === (offer.profile ?? "");
  return { docked, close, open: setTarget, showing, viewer: !target ? null
    : "kind" in target ? <VisualViewer target={target} close={close} />
    : <Reader key={JSON.stringify(target)} target={target} close={close} docked={docked} /> };
}

async function readDocument(target: DocumentTarget, signal: AbortSignal) {
  const file = await readChatText(target.path, target, signal);
  // Never run a partial script. Use the same bounded complete read as an inline preview.
  if (HTML.test(target.path) && file.truncated && !file.binary && file.byteSize <= HTML_MAX) {
    try {
      const data = await readDataUrl(target.path, true, target.sessionId, signal, target.profile ?? "");
      const text = decodeText(data);
      if (!text.includes("\0")) return { ...file, text, truncated: false };
    } catch { /* The source excerpt stays available. */ }
  }
  return file;
}

function Reader({ target, close, docked }: { target: DocumentTarget; close: () => void; docked: boolean }) {
  const { dialog, expanded, toggle } = usePreviewWindow(close, docked);
  const [file, setFile] = useState<ChatText | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const { path, profile, sessionId } = target;
  const name = path.split("/").pop() || path;
  const rows = useMemo(() => file && !file.binary ? tableRows(path, file.text, file.truncated) : null, [path, file]);
  const markdown = MARKDOWN.test(path);
  const html = HTML.test(path);
  const page = html && pageText(file);
  const modal = !docked || expanded;

  useEffect(() => {
    const request = new AbortController();
    setError(null);
    setFile(null);
    readDocument(target, request.signal).then(
      (result) => {
        if (!request.signal.aborted) setFile(result);
      },
      (e) => {
        if (!request.signal.aborted) setError(httpStatus(e) === 413 ? t.tooLargeToPreview : t.fileUnavailable);
      },
    );
    return () => request.abort();
  }, [target, attempt]);

  async function save() {
    setSaving(true);
    setSaveFailed(false);
    try {
      // An omitted launch profile must not pick up a later change in the bot switcher.
      await downloadFile(path, { profile: profile ?? "", sessionId });
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={docked ? "tl-workspace tl-html-pane" : "tl-modal-back tl-document-back"}
      onClick={(e) => modal && e.target === e.currentTarget && close()}>
      <div className={`tl-modal tl-document${expanded || html ? " tl-document-expanded" : ""}${docked && expanded ? " tl-files-expanded" : ""}`}
        role={modal ? "dialog" : "region"} tabIndex={-1} ref={dialog} aria-modal={modal || undefined} aria-label={name}>
        <PreviewBar name={name} path={path} saving={saving} download={save} close={close} expanded={expanded} toggle={toggle} />
        {saveFailed && <div className="tl-note tl-error" role="alert">{t.fileUnavailable}</div>}
        {file && (
          <div className="tl-document-tools">
            {!file.binary && (page || markdown || rows) && (
              <div className="tl-segments">
                {[false, true].map((raw) => (
                  <button key={String(raw)} aria-pressed={source === raw} className={source === raw ? "tl-segment-on" : ""}
                    onClick={() => setSource(raw)}>{raw ? t.source : t.preview}</button>
                ))}
              </div>
            )}
            <span className="tl-file-sub">{formatSize(file.byteSize)}{file.truncated && !file.binary ? ` · ${t.truncatedFile}` : ""}</span>
          </div>
        )}
        {page && !source ? <HtmlPage text={page} title={name} /> : (
          <div className="tl-document-scroll" key={String(source)} tabIndex={0}>
            <div className="tl-document-body">
              {error ? (
                <div className="tl-note" role="alert">{error} <button className="tl-inline-action" onClick={() => setAttempt(attempt + 1)}>{t.retry}</button></div>
              ) : !file ? <div className="tl-note" role="status">{t.loading}</div>
                : file.binary ? <div className="tl-note">{t.binaryFile}</div>
                : !file.text ? <div className="tl-note">{t.emptyDocument}</div>
                : markdown && !source ? <RoomMarkdown text={file.text} className="tl-file-md" />
                : rows && !source ? <TableView rows={rows} />
                : <CodeView text={file.text} language={languageOf(path)} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
