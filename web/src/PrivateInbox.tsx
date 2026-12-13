import React, { useEffect, useRef, useState } from "./react";
import { privateInbox } from "./lazy";
import { sdk } from "./sdk";
import { t } from "./strings";
import type { Letter, Mailbox, Row } from "./extras/inbox";

export function PrivateInbox({ close, insert }: { close: () => void; insert?: (text: string) => void }) {
  const [box, setBox] = useState<Mailbox>();
  const [rows, setRows] = useState<Row[]>([]);
  const [opened, setOpened] = useState<{ row: Row; letter: Letter }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLInputElement>(null);
  const alive = useRef(false);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    setCopied(false);
    try { await action(); }
    catch { setError(true); }
    finally { setBusy(false); }
  };

  const refresh = async () => {
    setOpened(undefined);
    setRows([]);
    const next = await (await privateInbox()).connect(sdk);
    setBox(next);
    setRows(await next.list());
  };

  useEffect(() => {
    alive.current = true;
    void run(refresh);
    const hide = () => { if (document.hidden) close(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", close);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const letter = opened?.letter;
  useEffect(() => {
    if (!letter) return;
    const id = setTimeout(() => { setOpened(undefined); void run(refresh); }, Math.max(0, letter.exp * 1000 - Date.now()));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter]);

  const button = (label: string, action: () => void) =>
    <button type="button" className="tl-button" disabled={busy} onClick={action}>{label}</button>;

  return (
    <div className="tl-private">
      <div className="tl-notices-section">{t.privateInbox}</div>
      {error && <div role="alert" className="tl-error">{t.privateError}</div>}
      {busy && <div role="status">{t.loading}</div>}
      {!box ? error && button(t.retry, () => run(refresh)) : !box.fingerprint ? (
        <>
          <span>{t.privateHint}</span>
          <input ref={code} type="password" autoComplete="off" aria-label={t.privateCode} placeholder={t.privateCode} />
          {button(t.add, () => run(async () => {
            const value = code.current!.value;
            code.current!.value = "";
            await box.pair(value);
            await refresh();
          }))}
        </>
      ) : opened && letter ? (
        <>
          <strong>{letter.title || t.privateMessage}</strong>
          <time>{new Date(letter.exp * 1000).toLocaleString()}</time>
          {letter.text !== undefined && (
            <>
              <pre>{letter.text}</pre>
              {button(copied ? t.copied : t.copy, () => run(async () => {
                await navigator.clipboard.writeText(letter.text!);
                setCopied(true);
              }))}
              {insert && button(t.privateDraft, () => {
                if (confirm(t.privateWarn)) { insert(letter.text!); close(); }
              })}
            </>
          )}
          {button(t.download, () => box.save(letter))}
          {!letter.once && button(t.delete, () => {
            if (confirm(t.privateDelete)) void run(async () => { await box.remove(opened.row); await refresh(); });
          })}
          {button(t.close, () => run(refresh))}
        </>
      ) : (
        <>
          <div>{t.privateCompare}<code>talaria confirm NAME {box.fingerprint}</code></div>
          {rows.length === 0 && !busy && !error && <span>{t.privateEmpty}</span>}
          {rows.map((row) => (
            <button type="button" key={row.id} className="tl-button" disabled={busy} onClick={() => run(async () => {
              const message = await box.open(row);
              if (alive.current) setOpened({ row, letter: message });
            })}>
              {t.privateMessage} · {new Date(row.time * 1000).toLocaleString()}
            </button>
          ))}
          {button(t.refresh, () => run(refresh))}
          {button(t.disconnect, () => {
            if (confirm(t.privateForget)) void run(async () => { await box.forget(); await refresh(); });
          })}
        </>
      )}
    </div>
  );
}
