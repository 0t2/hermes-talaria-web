import React, { useEffect, useMemo, useState } from "./react";
import { VisualViewer } from "./VisualViewer";
import { OPEN_DOCUMENT, type VisualTarget, type DocumentTarget } from "./agentFiles";
import { PreviewBar, usePreviewWindow } from "./PreviewControls";
import { CodeView, TableView } from "./DocumentContent";
import { languageOf, MARKDOWN, tableRows } from "./fileText";
import { RoomMarkdown } from "./MarkdownView";
import { downloadFile, readChatText, type ChatText } from "./ops";
import { t } from "./strings";
import { formatSize, httpStatus } from "./util";

/** Also opened from the non-React chips in a rendered reply. Mounted above the chat file list. */
export function DocumentViewer() {
  const [target, setTarget] = useState<DocumentTarget | VisualTarget | null>(null);
  useEffect(() => {
    const open = (event: Event) => setTarget((event as CustomEvent<DocumentTarget | VisualTarget>).detail);
    window.addEventListener(OPEN_DOCUMENT, open);
    return () => window.removeEventListener(OPEN_DOCUMENT, open);
  }, []);
  if (!target) return null;
  const close = () => setTarget(null);
  if ("kind" in target) return <VisualViewer target={target} close={close} />;
  return (
    <div className="tl-modal-back tl-document-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <Reader key={JSON.stringify(target)} target={target} close={close} />
    </div>
  );
}

function Reader({ target, close }: { target: DocumentTarget; close: () => void }) {
  const { dialog, expanded, toggle } = usePreviewWindow(close);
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

  useEffect(() => {
    const request = new AbortController();
    setError(null);
    readChatText(path, { profile, sessionId }, request.signal).then(
      (result) => {
        if (!request.signal.aborted) setFile(result);
      },
      (e) => {
        if (!request.signal.aborted) setError(httpStatus(e) === 413 ? t.tooLargeToPreview : t.fileUnavailable);
      },
    );
    return () => request.abort();
  }, [path, profile, sessionId, attempt]);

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
    <div className={`tl-modal tl-document${expanded ? " tl-document-expanded" : ""}`} role="dialog" tabIndex={-1} ref={dialog} aria-modal="true" aria-label={name}>
      <PreviewBar name={name} path={path} saving={saving} download={save} close={close} expanded={expanded} toggle={toggle} />
      {saveFailed && <div className="tl-note tl-error" role="alert">{t.fileUnavailable}</div>}
      {file && (
        <div className="tl-document-tools">
          {!file.binary && (markdown || rows) && (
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
    </div>
  );
}
