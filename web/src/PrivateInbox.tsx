import { askConfirm } from "./question";
import React, { useEffect, useRef, useState } from "./react";
import { privateInbox } from "./lazy";
import { validEnvValue } from "./mgmt";
import { botName, type Roster } from "./bots";
import { inboxSkillUrl } from "./inboxSkill";
import { sdk } from "./sdk";
import { t } from "./strings";
import type { Choice, Letter, Mailbox, Row } from "./extras/inbox";

/** Explicitly fills one masked field. No clipboard, draft, automatic submit or persisted selection. */
export function PrivateFill({ fill }: { fill: (text: string) => void }) {
  const [show, setShow] = useState(false);
  return <>
    <button type="button" className="tl-button" aria-expanded={show} onClick={() => setShow(!show)}>
      {show ? t.cancel : t.envPick}
    </button>
    {show && <PrivateInbox close={() => setShow(false)} pick={text => { setShow(false); fill(text); }} />}
  </>;
}

interface Setup {
  roster: Roster;
  open: (profile: string, text: string) => boolean;
}

function SetupBots({ setup, cancel }: { setup: Setup; cancel: () => void }) {
  const [conflict, setConflict] = useState(false);
  const { bots, error, refresh } = setup.roster;
  return <>
    <strong>{t.privateChoose}</strong>
    <span>{t.privatePreview}</span>
    {conflict && <div role="alert" className="tl-error">{t.privateConflict}</div>}
    {error ? <button type="button" className="tl-button" onClick={refresh}>{t.retry}</button>
      : !bots ? <span role="status">{t.loading}</span>
      : !bots.length ? <span>{t.botsEmpty}</span>
      : bots.map(bot => <button type="button" key={bot.name} className="tl-button"
          onClick={() => setConflict(!setup.open(bot.name, t.privateRequest + "\n\n" + inboxSkillUrl))}>
          {botName(bot) === bot.name ? bot.name : botName(bot) + " · " + bot.name}
        </button>)}
    <button type="button" className="tl-button" onClick={cancel}>{t.cancel}</button>
  </>;
}

export function PrivateInbox({ close, insert, pick, setup }: {
  close: () => void;
  insert?: (text: string) => void;
  pick?: (text: string) => void;
  setup?: Setup;
}) {
  const [choosing, setChoosing] = useState(false);
  const [manual, setManual] = useState(false);
  const [box, setBox] = useState<Mailbox>();
  const [rows, setRows] = useState<Row[]>([]);
  const [choice, setChoice] = useState<Choice>();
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
    setManual(false);
    setChoice(undefined);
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
  const expiry = choice?.exp ?? letter?.exp;
  useEffect(() => {
    if (!expiry) return;
    const id = setTimeout(() => { setOpened(undefined); setChoice(undefined); void run(refresh); }, Math.max(0, expiry * 1000 - Date.now()));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiry]);

  const button = (label: string, action: () => void) =>
    <button type="button" className="tl-button" disabled={busy} onClick={action}>{label}</button>;

  return (
    <div className="tl-private">
      <div className="tl-notices-section">{t.privateInbox}</div>
      {error && <div role="alert" className="tl-error">{t.privateError}</div>}
      {busy && <div role="status">{t.loading}</div>}
      {choosing && setup ? <SetupBots setup={setup} cancel={() => setChoosing(false)} />
        : !box ? error && button(t.retry, () => run(refresh))
        : !box.fingerprint && setup && !manual ? (
        <>
          <span>{t.privateIntro}</span>
          <span>{t.privateCli}</span>
          <button type="button" className="tl-button tl-primary" disabled={busy} onClick={() => setChoosing(true)}>{t.privateAssist}</button>
          {button(t.privateManual, () => setManual(true))}
        </>
      ) : !box.fingerprint ? (
        <>
          <span>{t.privateCli}</span>
          <details>
            <summary>{t.privateGuide}</summary>
            <p><a href="https://github.com/0t2/talaria-cli#install" target="_blank" rel="noopener noreferrer">Talaria CLI · GitHub</a></p>
            <p>{t.privateInstall}</p>
            <code>make install</code>
            <p>{t.privateHint}</p>
            <p>{t.privateAlias}</p>
            <code>talaria pair NAME</code>
            <p>{t.privateKeep}</p>
            <p>{t.privateLogin} {t.privateLoginDetails}</p>
          </details>
          <input ref={code} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} type="password" autoComplete="off" aria-label={t.privateCode} placeholder={t.privateCode} />
          {button(t.add, () => run(async () => {
            const value = code.current!.value;
            code.current!.value = "";
            await box.pair(value);
            await refresh();
          }))}
          {setup && button(t.cancel, () => { setManual(false); setError(false); })}
        </>
      ) : pick && choice ? (
        <>
          {choice.use ? button(t.envUse, () => run(async () => {
            const value = await choice.use!();
            if (alive.current) pick(value);
          })) : <span role="alert">{t.envInvalidValue}</span>}
          {button(t.close, () => run(refresh))}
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
              {insert && button(t.privateDraft, async () => {
                if (await askConfirm(t.privateWarn)) { insert(letter.text!); close(); }
              })}
            </>
          )}
          {button(t.download, () => box.save(letter))}
          {!letter.once && button(t.delete, async () => {
            if (await askConfirm(t.privateDelete)) void run(async () => { await box.remove(opened.row); await refresh(); });
          })}
          {button(t.close, () => run(refresh))}
        </>
      ) : (
        <>
          <div>{t.privateCompare}<code>talaria confirm NAME {box.fingerprint}</code></div>
          <details>
            <summary>{t.privateGuide}</summary>
            {setup && button(t.privateTeach, () => setChoosing(true))}
            <p>{t.privateCli} {t.privateAlias}</p>
            <p>{t.privateLogin} {t.privateLoginDetails}</p>
            <code>echo Test | talaria send --to NAME</code>
          </details>
          {rows.length === 0 && !busy && !error && <span>{t.privateEmpty}</span>}
          {rows.map((row) => (
            <button type="button" key={row.id} className="tl-button" disabled={busy} onClick={() => run(async () => {
              if (pick) {
                const next = await box.choose(row, validEnvValue);
                if (alive.current) setChoice(next);
                return;
              }
              if (!await askConfirm(t.inbox_open_confirm) || !alive.current) return;
              const message = await box.open(row);
              if (alive.current) setOpened({ row, letter: message });
            })}>
              {t.privateMessage} · {new Date(row.time * 1000).toLocaleString()}
            </button>
          ))}
          {button(t.refresh, () => run(refresh))}
          {button(t.disconnect, async () => {
            if (await askConfirm(t.privateForget)) void run(async () => { await box.forget(); await refresh(); });
          })}
        </>
      )}
    </div>
  );
}
