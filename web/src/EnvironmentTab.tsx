import { askConfirm } from "./question";
import React, { useLayoutEffect, useRef, useState } from "./react";
import { deleteEnvVariable, envNames, normalizeEnvName, saveEnvVariable, validEnvName, validEnvValue } from "./mgmt";
import { PrivateFill } from "./PrivateInbox";
import { t } from "./strings";

const ignoreLogin = { "data-1p-ignore": "true", "data-lpignore": "true" };

/** One form per profile. Only the password field holds the value between edits. */
export function EnvironmentTab({ profile, quick }: { profile: string; quick?: {
  name: string; saved?: (name: string) => void; answer?: (value: string) => void; close: () => void;
} }) {
  const compact = !!quick;
  const native = !!quick?.answer;
  const field = useRef<HTMLInputElement>(null);
  const check = useRef<AbortController | null>(null);
  const listing = useRef<AbortController | null>(null);
  const [names, setNames] = useState<string[] | null>(null);
  const [listError, setListError] = useState(false);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState(false);
  const [deletion, setDeletion] = useState("");
  const [name, setName] = useState(quick?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState("");
  const invalidName = !native && !editing && !!name && !validEnvName(name);
  const shown = names?.filter(key => key.toUpperCase().includes(filter.trim().toUpperCase()));

  const reload = React.useCallback(() => {
    if (compact) return;
    listing.current?.abort();
    const request = new AbortController();
    listing.current = request;
    setListError(false);
    setNames(null);
    envNames(profile, request.signal).then(
      keys => { if (!request.signal.aborted) setNames(keys); },
      () => { if (!request.signal.aborted) setListError(true); },
    );
  }, [profile, compact]);

  const startEdit = (key: string) => {
    setNotice("");
    setSaved("");
    setDeletion("");
    setName(key);
    setEditing(!!key);
    if (field.current) {
      field.current.value = "";
      field.current.focus();
    }
  };

  const editName = (input: HTMLInputElement) => {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    input.value = normalizeEnvName(input.value);
    input.setSelectionRange(start, end);
    setName(input.value);
    setNotice("");
    setSaved("");
  };

  useLayoutEffect(() => {
    const input = field.current;
    reload();
    return () => {
      listing.current?.abort();
      check.current?.abort();
      if (input) input.value = "";
    };
  }, [reload]);

  const save = async () => {
    const input = field.current;
    if (!input || check.current || (!name && !native) || invalidName) return;
    setSaved("");
    setDeletion("");
    if (!validEnvValue(input.value)) {
      setNotice(t.envInvalidValue);
      return;
    }
    if (quick?.answer) {
      const value = input.value;
      input.value = "";
      quick.answer(value);
      return;
    }
    const controller = new AbortController();
    check.current = controller;
    setBusy(true);
    setNotice("");
    let cancelled = false;
    try {
      const result = await saveEnvVariable(profile, name, input.value, controller.signal, editing ? "edit" : "add",
        () => askConfirm(t.envOverwrite.replace("{name}", name).replace("{profile}", profile)));
      if (controller.signal.aborted) return;
      cancelled = result === "cancelled";
      if (!cancelled) {
        quick?.saved?.(name);
        setSaved(name);
        setEditing(false);
        setName("");
        setFilter("");
        reload();
      }
    } catch {
      if (!controller.signal.aborted) {
        setNotice(t.envFailed);
        reload();
      }
    } finally {
      if (!cancelled) input.value = "";
      check.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const remove = async (key: string) => {
    if (check.current || !await askConfirm(t.envDelete.replace("{name}", key).replace("{profile}", profile))) return;
    const controller = new AbortController();
    check.current = controller;
    setBusy(true);
    setDeletion("");
    setSaved("");
    try {
      await deleteEnvVariable(profile, key);
      if (!controller.signal.aborted) setDeletion(t.envDeleted.replace("{name}", key));
    } catch {
      if (!controller.signal.aborted) setDeletion(t.envDeleteFailed);
    } finally {
      check.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        reload();
      }
    }
  };

  return (
    <div className="tl-mgmt-stack">
      <section className="tl-panel">
        <div className="tl-panel-title">{native ? t.secretTitle : editing ? t.envEdit : t.envAdd}</div>
        <div className="tl-mgmt-hint">{t.envHint.replace("{profile}", profile)}</div>
        <label className="tl-popover-label" htmlFor="tl-env-name">{t.envName}</label>
        <input className="tl-field" id="tl-env-name" placeholder="MY_API_KEY" autoComplete="off" {...ignoreLogin}
          spellCheck={false} autoCapitalize="characters" disabled={busy} readOnly={editing || native} value={name} aria-invalid={invalidName}
          onChange={e => editName(e.currentTarget)}
          onPaste={e => {
            // Normalize line breaks before the single-line input strips them.
            const text = e.clipboardData.getData("text");
            if (native || editing || !/[\r\n]/.test(text)) return;
            e.preventDefault();
            const input = e.currentTarget;
            input.setRangeText(normalizeEnvName(text), input.selectionStart ?? 0, input.selectionEnd ?? 0, "end");
            editName(input);
          }} />
        {invalidName && <div role="alert" className="tl-mgmt-hint tl-error">{t.envInvalidName}</div>}
        <label className="tl-popover-label" htmlFor="tl-env-value">{editing ? t.envNewValue : t.envValue}</label>
        {/* Keep native masking. Chromium can offer to save a login with "off", but excludes one-time codes. */}
        <input className="tl-field" id="tl-env-value" ref={field} type="password" autoComplete="one-time-code" {...ignoreLogin}
          spellCheck={false} disabled={busy} onInput={() => { setNotice(""); setSaved(""); }}
          onPaste={e => {
            // A password input silently joins lines. Never store a mangled multi-line paste.
            if (/[\r\n\0]/.test(e.clipboardData.getData("text"))) {
              e.preventDefault();
              e.currentTarget.value = "";
              setSaved("");
              setNotice(t.envInvalidValue);
            }
          }} />
        {!busy && <PrivateFill fill={value => {
          if (field.current) field.current.value = value;
          setNotice("");
          setSaved("");
        }} />}
        {notice && <div className="tl-mgmt-hint tl-error" role="alert">{notice}</div>}
        {saved && <div className="tl-mgmt-hint" role="status">{t.saved} · {saved}</div>}
        <div className="tl-panel-actions">
          {quick && <button className="tl-button" onClick={quick.close}>{t.cancel}</button>}
          {editing && <button className="tl-button" disabled={busy} onClick={() => startEdit("")}>{t.cancel}</button>}
          <button className="tl-button tl-primary" disabled={busy || (!name && !native) || invalidName} onClick={save}>
            {native ? t.submit : busy ? t.saving : t.save}
          </button>
        </div>
      </section>
      {!quick && <section className="tl-panel">
        <div className="tl-panel-actions tl-env-heading">
          <span className="tl-panel-title">{t.envConfigured}{names && <span className="tl-tag">{names.length}</span>}</span>
          <button className="tl-inline-action" disabled={busy} onClick={reload}>{t.refresh}</button>
        </div>
        <input type="search" className="tl-field" aria-label={t.envSearch} placeholder={t.envSearch}
          spellCheck={false} autoComplete="off" value={filter} onChange={e => setFilter(e.target.value)} />
        {deletion && <div role="status" className="tl-mgmt-hint">{deletion}</div>}
        {listError ? <div role="alert" className="tl-mgmt-hint tl-error">{t.envLoadFailed}</div> :
          !shown ? <div className="tl-mgmt-hint">{t.loading}</div> :
          !shown.length ? <div className="tl-mgmt-hint">{t.noResults}</div> :
          <div className="tl-mgmt-list">
            {shown.map(key => (
              <div className="tl-mgmt-item" key={key}>
                <div className="tl-mgmt-row">
                  <code className="tl-env-key">{key}</code>
                  <button className="tl-button" disabled={busy || editing} onClick={() => startEdit(key)}>{t.edit}</button>
                  <button className="tl-button tl-danger-text" disabled={busy || editing} onClick={() => remove(key)}>{t.delete}</button>
                </div>
              </div>
            ))}
          </div>}
      </section>}
    </div>
  );
}
