import { askConfirm } from "./question";
// One profile's model providers: API keys, accounts, custom endpoints and helper models.
// Rules: hermes-talaria docs/features/capabilities-and-providers.md. A typed key lives only in one
// uncontrolled password field, is cleared after saving or closing, and is never read back.
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { PrivateFill } from "./PrivateInbox";
import { WebsiteLogins } from "./WebsiteLogins";
import { ModelCatalog } from "./ModelCatalog";
import { Icon } from "./Icon";
import * as m from "./mgmt";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText } from "./util";
import { speedWord } from "./useChat";

const THINKING = ["none", "low", "medium", "high", "xhigh"];
const SPEEDS = ["normal", "fast"];

const failure = (e: unknown) => (e instanceof m.SecretRefused ? t.keyRefused : errorText(e));

// Even HTTP 200 validation replies may echo a rejected key. Only use the status flags.
const checkedText = (c: m.Checked) =>
  c.ok && c.reachable ? t.keyWorks : c.ok ? t.keyUnchecked : c.reachable ? t.keyWarning : t.unreachable;

export function ProvidersTab({ profile, onModelSaved }: { profile: string; onModelSaved: () => void }) {
  const [advanced, setAdvanced] = useState(false);
  return (
    <div className="tl-mgmt-stack">
      <DefaultModel profile={profile} onSaved={onModelSaved} />
      <WebsiteLogins key={profile} profile={profile} />
      <KeysSection profile={profile} />
      <AccountsSection profile={profile} />
      <button className="tl-disclosure tl-disclosure-bare" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
        <span className="tl-panel-title">{t.advanced}</span>
        <span className="tl-mgmt-sub">{t.providersAdvancedHint}</span>
        <span className="tl-chevron"><Icon name={advanced ? "caret-down" : "caret-right"} /></span>
      </button>
      {advanced && (
        <>
          <EndpointsSection profile={profile} />
          <HelpersSection profile={profile} />
        </>
      )}
    </div>
  );
}

// ---- Default model -------------------------------------------------------------------------------

function DefaultModel({ profile, onSaved }: { profile: string; onSaved: () => void }) {
  const [choices, setChoices] = useState<m.ProviderModels[] | null>(null);
  const [current, setCurrent] = useState<{ provider: string; model: string } | null>(null);
  const [pick, setPick] = useState<typeof current>(null);
  const [choosing, setChoosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closePicker = () => {
    setChoosing(false);
    trigger.current?.focus();
  };
  const [note, setNote] = useState<string | null>(null);
  const [defaults, setDefaults] = useState<m.AgentDefaults | null>(null);
  const [defaultsNote, setDefaultsNote] = useState<string | null>(null);

  useEffect(() => {
    m.agentDefaults(profile)
      .then(setDefaults)
      .catch((e) => setDefaultsNote(errorText(e)));
  }, [profile]);

  const saveDefault = async (key: "reasoning_effort" | "service_tier", value: string) => {
    if (!defaults) return;
    const before = defaults;
    setDefaults(key === "reasoning_effort" ? { ...defaults, reasoning: value } : { ...defaults, speed: value });
    setDefaultsNote(null);
    try {
      await m.setAgentDefault(profile, key, value);
      setDefaultsNote(t.defaultsSaved);
    } catch (e) {
      setDefaults(before);
      setDefaultsNote(errorText(e));
    }
  };

  const load = useCallback(() => {
    m.modelChoices(profile)
      .then((r) => {
        const { provider, model } = r;
        const saved = provider && model ? { provider, model } : null;
        setCurrent(saved);
        setPick(saved);
        // Keep an unlisted default available to undo a draft choice before saving.
        const providers = r.providers.slice();
        if (provider && model) {
          const index = providers.findIndex(p => p.slug === provider);
          if (index < 0) providers.unshift({ slug: provider, name: provider, models: [model] });
          else if (!providers[index].models.includes(model)) {
            providers[index] = { ...providers[index], models: [model, ...providers[index].models] };
          }
        }
        setChoices(providers);
      })
      .catch((e) => setNote(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);

  const save = async () => {
    if (!pick) return;
    const { provider, model } = pick;
    setNote(null);
    try {
      await m.putModel(profile, provider, model);
      setNote(t.saved);
      load();
      onSaved();
    } catch (e) {
      setNote(errorText(e));
    }
  };

  // Fast is a tier of some routes only; a model without it refuses a chat that asks for it.
  const selected = choices?.find(p => p.slug === pick?.provider);
  const route = selected?.capabilities ? selected : choices?.find(p => p.slug === pick?.provider.replace(/^custom:/, ""));
  const fastOffered = !!pick && route?.capabilities?.[pick.model]?.fast === true;
  const unchanged = !pick || (pick.provider === current?.provider && pick.model === current.model);
  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.defaultModel}</div>
      {choices === null && !note && <Skeleton kind="line" />}
      {choices && (
        <div className="tl-default-model" onKeyDown={e => {
          if (choosing && e.key === "Escape" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            e.stopPropagation();
            closePicker();
          }
        }}>
          <button className="tl-field" ref={trigger} aria-expanded={choosing}
            aria-label={[t.findModel, pick?.model, selected?.name || pick?.provider].filter(Boolean).join(" · ")}
            onClick={() => setChoosing(!choosing)}>
            <Icon name="search" />
            <span>{pick?.model || t.findModel}</span>
            {pick && <span className="tl-tag">{selected?.name || pick.provider}</span>}
            <Icon name="caret-down" />
          </button>
          {choosing && (
            <ModelCatalog options={{ providers: choices }} current={selected} model={pick?.model}
              onPick={(provider, model) => {
                setPick({ provider, model });
                setNote(null);
                closePicker();
              }} />
          )}
        </div>
      )}
      <div className="tl-panel-actions">
        {note && <span className="tl-mgmt-hint">{note}</span>}
        <button className="tl-button tl-primary" disabled={unchanged} onClick={save}>
          {t.save}
        </button>
      </div>
      <label className="tl-popover-label">{t.defaultThinking}</label>
      <div className="tl-segments">
        {THINKING.map((level) => (
          <button
            key={level}
            disabled={!defaults}
            className={defaults?.reasoning === level ? "tl-segment-on" : ""}
            onClick={() => saveDefault("reasoning_effort", level)}
          >
            {t[`level_${level}` as keyof typeof t] ?? level}
          </button>
        ))}
      </div>
      {fastOffered && (
      <>
      <label className="tl-popover-label">{t.defaultSpeed}</label>
      <div className="tl-segments">
        {SPEEDS.map((speed) => (
          <button
            key={speed}
            disabled={!defaults}
            className={speedWord(defaults?.speed) === speed ? "tl-segment-on" : ""}
            onClick={() => saveDefault("service_tier", speed)}
          >
            {speed === "fast" ? t.speedFast : t.speedNormal}
          </button>
        ))}
      </div>
      </>
      )}
      <div className="tl-mgmt-hint">{defaultsNote ?? t.defaultsHint}</div>
    </section>
  );
}

// ---- API keys ------------------------------------------------------------------------------------

function KeysSection({ profile }: { profile: string }) {
  const [rows, setRows] = useState<m.KeyProvider[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const note = (variable: string, text: string) => setNotes((n) => ({ ...n, [variable]: text }));

  const load = useCallback(() => {
    m.keyProviders(profile)
      .then((r) => (setRows(r), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);

  const remove = async (row: m.KeyProvider) => {
    if (!await askConfirm(t.removeKeyConfirm.replace("{name}", row.label))) return;
    try {
      await m.removeKey(profile, row.variable);
      note(row.variable, t.keyRemovedRestart);
    } catch (e) {
      note(row.variable, errorText(e));
    }
    load();
  };

  const [adding, setAdding] = useState(false);
  const q = filter.trim().toLowerCase();
  // Keys already added always show; the full list of providers only while adding one.
  const shown = rows?.filter(
    (r) =>
      r.isSet ||
      editing === r.variable ||
      (adding && (!q || r.label.toLowerCase().includes(q) || r.slug.includes(q) || r.variable.toLowerCase().includes(q))),
  );
  const none = rows !== null && !rows.some((r) => r.isSet);

  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.apiKeys}</div>
      <div className="tl-mgmt-hint">{t.apiKeysHint}</div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {rows === null && !error && <Skeleton />}
      {none && !adding && <div className="tl-mgmt-sub">{t.noKeysYet}</div>}
      {adding && <input className="tl-field" placeholder={t.searchProviders} value={filter} autoFocus onChange={(e) => setFilter(e.target.value)} />}
      {shown && shown.length > 0 && (
      <div className="tl-mgmt-list tl-key-list">
        {shown?.map((row) => (
          <div key={row.variable} className="tl-mgmt-item">
            <div className="tl-mgmt-row">
              <div className="tl-mgmt-main">
                <span className="tl-mgmt-name">
                  {row.label}
                  <span className={`tl-tag ${row.isSet ? "tl-tag-on" : ""}`}>{row.isSet ? t.keySet : t.keyNotSet}</span>
                </span>
                <span className="tl-mgmt-sub">{row.variable}</span>
                <span className="tl-mgmt-links">
                  <button className="tl-inline-action" onClick={() => setEditing(editing === row.variable ? null : row.variable)}>
                    {row.isSet ? t.replaceKey : t.setKey}
                  </button>
                  {row.url && (
                    <a className="tl-inline-action" href={row.url} target="_blank" rel="noopener noreferrer">
                      {t.getKey}
                    </a>
                  )}
                  {row.isSet && (
                    <button className="tl-inline-action tl-danger-text" onClick={() => remove(row)}>
                      {t.remove}
                    </button>
                  )}
                </span>
                {notes[row.variable] && <span className="tl-mgmt-hint">{notes[row.variable]}</span>}
              </div>
            </div>
            {editing === row.variable && (
              <KeyEntry
                profile={profile}
                row={row}
                onClose={() => setEditing(null)}
                onSaved={() => (setEditing(null), setAdding(false), setFilter(""), note(row.variable, t.keySaved), load())}
              />
            )}
          </div>
        ))}
      </div>
      )}
      <div>
        <button className="tl-button" onClick={() => (setAdding(!adding), setFilter(""))}>
          {adding ? t.done : `+ ${t.setKey}`}
        </button>
      </div>
    </section>
  );
}

function KeyEntry({ profile, row, onClose, onSaved }: { profile: string; row: m.KeyProvider; onClose: () => void; onSaved: () => void }) {
  // Uncontrolled on purpose: the key never sits in React state, and is wiped once sent or closed.
  const field = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    const hide = () => { if (document.hidden && field.current) field.current.value = ""; };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  const value = () => field.current?.value.trim() ?? "";
  const wipe = () => field.current && (field.current.value = "");

  const check = async () => {
    if (!value() || busy) return;
    setBusy(true);
    setStatus(t.testing);
    try {
      setStatus(checkedText(await m.checkKey(row.variable, value())));
    } catch (e) {
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!value() || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await m.setKey(profile, row.variable, value());
      wipe();
      onSaved();
    } catch (e) {
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-key-entry">
      <strong>{profile} · {row.variable}</strong>
      <PrivateFill fill={text => { if (field.current) field.current.value = text.trim(); }} />
      <input
        ref={field}
        className="tl-field"
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder={row.variable}
        autoFocus
        onKeyDown={(e) => e.key === "Enter" && save()}
      />
      <div className="tl-mgmt-hint">{t.tokenHint}</div>
      {status && <div className="tl-mgmt-hint">{status}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={() => (wipe(), onClose())} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button" onClick={check} disabled={busy}>
          {t.test}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={busy}>
          {t.save}
        </button>
      </div>
    </div>
  );
}

// ---- Accounts ------------------------------------------------------------------------------------

interface Pending {
  id: string;
  session: string;
  code: string;
  url: string;
  pkce: boolean;
}

function AccountsSection({ profile }: { profile: string }) {
  const [rows, setRows] = useState<m.Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const note = (id: string, text: string) => setNotes((n) => ({ ...n, [id]: text }));
  const pastedCode = useRef<HTMLInputElement | null>(null);

  const load = useCallback(() => {
    m.accounts(profile)
      .then((r) => (setRows(r), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);

  // Long-polls the server (15 s per round) until the sign-in ends; closing gives it up.
  useEffect(() => {
    if (!pending || pending.pkce) return;
    let live = true;
    (async () => {
      while (live) {
        try {
          const r = await m.pollSignIn(profile, pending.id, pending.session);
          if (!live) return;
          if (r.status === "pending") continue;
          note(pending.id, r.status === "approved" ? t.signedIn : r.error_message || t.signInEnded.replace("{status}", r.status));
        } catch (e) {
          if (live) note(pending.id, errorText(e));
        }
        if (live) {
          setPending(null);
          load();
        }
        return;
      }
    })();
    return () => {
      live = false;
    };
  }, [pending, profile, load]);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;
  useEffect(() => () => void (pendingRef.current && m.cancelSignIn(profile, pendingRef.current.session).catch(() => {})), [profile]);

  const start = async (row: m.Account) => {
    const win = window.open("about:blank", "_blank");
    note(row.id, t.signingIn);
    try {
      const s = await m.startSignIn(profile, row.id);
      const pkce = s.flow === "pkce";
      const url = (pkce ? s.auth_url : s.verification_url) ?? "";
      if (/^https?:\/\//i.test(url) && win) {
        win.opener = null;
        win.location.href = url;
      } else win?.close();
      note(row.id, "");
      setPending({ id: row.id, session: s.session_id, code: s.user_code ?? "", url, pkce });
    } catch (e) {
      win?.close();
      note(row.id, errorText(e));
    }
  };

  const cancel = () => {
    if (!pending) return;
    m.cancelSignIn(profile, pending.session).catch(() => {});
    note(pending.id, t.cancelled);
    setPending(null);
  };

  const submit = async () => {
    const code = pastedCode.current?.value.trim() ?? "";
    if (!pending || !code) return;
    try {
      const r = await m.submitSignIn(profile, pending.id, pending.session, code);
      note(pending.id, r.status === "approved" ? t.signedIn : t.signInEnded.replace("{status}", r.status));
      setPending(null);
      load();
    } catch {
      note(pending.id, t.codeRefused);
    } finally {
      if (pastedCode.current) pastedCode.current.value = "";
    }
  };

  const disconnect = async (row: m.Account) => {
    if (!await askConfirm(t.disconnectConfirm.replace("{name}", row.name))) return;
    try {
      await m.disconnectAccount(profile, row.id);
      note(row.id, t.disconnected);
    } catch (e) {
      note(row.id, errorText(e));
    }
    load();
  };

  const [showAll, setShowAll] = useState(false);
  if (rows && rows.length === 0 && !error) return null;
  const visible = rows?.filter((r) => showAll || r.loggedIn || pending?.id === r.id || notes[r.id]);
  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.accounts}</div>
      {rows && !rows.some((r) => r.loggedIn) && !showAll && <div className="tl-mgmt-sub">{t.noAccountsYet}</div>}
      {error && <div className="tl-note tl-error">{error}</div>}
      {rows === null && !error && <Skeleton />}
      {visible && visible.length > 0 && (
      <div className="tl-mgmt-list">
        {visible.map((row) => (
          <div key={row.id} className="tl-mgmt-item">
            <div className="tl-mgmt-row">
              <div className="tl-mgmt-main">
                <span className="tl-mgmt-name">
                  {row.name}
                  <span className={`tl-tag ${row.loggedIn ? "tl-tag-on" : ""}`}>{row.loggedIn ? t.signedIn : t.notSignedIn}</span>
                  {row.sourceLabel && <span className="tl-tag">{row.sourceLabel}</span>}
                </span>
                {row.error && <span className="tl-mgmt-sub tl-danger-text">{row.error}</span>}
                {row.flow === "external" && !row.loggedIn && row.cliCommand && (
                  <span className="tl-mgmt-sub">
                    {t.signInOnHost} <code>{row.cliCommand}</code>
                  </span>
                )}
                <span className="tl-mgmt-links">
                  {row.flow !== "external" && !row.loggedIn && pending?.id !== row.id && (
                    <button className="tl-inline-action" disabled={!!pending} onClick={() => start(row)}>
                      {t.signIn}
                    </button>
                  )}
                  {row.loggedIn && row.disconnectable && (
                    <button className="tl-inline-action tl-danger-text" onClick={() => disconnect(row)}>
                      {t.disconnect}
                    </button>
                  )}
                  {row.loggedIn && !row.disconnectable && row.disconnectHint && <span className="tl-mgmt-sub">{row.disconnectHint}</span>}
                  {row.docsUrl && (
                    <a className="tl-inline-action" href={row.docsUrl} target="_blank" rel="noopener noreferrer">
                      {t.docs}
                    </a>
                  )}
                </span>
                {notes[row.id] && <span className="tl-mgmt-hint">{notes[row.id]}</span>}
              </div>
            </div>
            {pending?.id === row.id && (
              <div className="tl-key-entry">
                {pending.code && (
                  <div className="tl-device-code">
                    <span className="tl-mgmt-hint">{t.enterThisCode}</span>
                    <code>{pending.code}</code>
                  </div>
                )}
                {pending.url && (
                  <a className="tl-inline-action" href={pending.url} target="_blank" rel="noopener noreferrer">
                    {t.openSignInPage}
                  </a>
                )}
                {pending.pkce ? (
                  <>
                    <div className="tl-mgmt-hint">{t.pasteCodeHint}</div>
                    <input ref={pastedCode} className="tl-field" type="password" autoComplete="off" spellCheck={false} onKeyDown={(e) => e.key === "Enter" && submit()} />
                  </>
                ) : (
                  <div className="tl-mgmt-hint">{t.waitingForSignIn}</div>
                )}
                <div className="tl-modal-actions">
                  <button className="tl-button" onClick={cancel}>
                    {t.cancel}
                  </button>
                  {pending.pkce && (
                    <button className="tl-button tl-primary" onClick={submit}>
                      {t.signIn}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      )}
      {rows && rows.some((r) => !r.loggedIn) && (
        <div>
          <button className="tl-button" onClick={() => setShowAll(!showAll)}>
            {showAll ? t.done : `+ ${t.signInAccount}`}
          </button>
        </div>
      )}
    </section>
  );
}

// ---- Custom endpoints ----------------------------------------------------------------------------

function EndpointsSection({ profile }: { profile: string }) {
  const [list, setList] = useState<m.Endpoint[] | null>(null);
  const [current, setCurrent] = useState<{ provider: string; model: string; base_url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const note = (id: string, text: string) => setNotes((n) => ({ ...n, [id]: text }));

  const load = useCallback(() => {
    m.endpoints(profile)
      .then((r) => (setList(r.endpoints ?? []), setCurrent(r.current ?? null), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);

  const activate = async (ep: m.Endpoint) => {
    try {
      await m.activateEndpoint(profile, ep.id);
      note(ep.id, t.endpointActive);
    } catch (e) {
      note(ep.id, errorText(e));
    }
    load();
  };
  const remove = async (ep: m.Endpoint) => {
    if (!await askConfirm(t.removeEndpointConfirm.replace("{name}", ep.name || ep.id))) return;
    try {
      await m.removeEndpoint(profile, ep.id);
    } catch (e) {
      note(ep.id, errorText(e));
    }
    load();
  };

  const isCurrent = (ep: m.Endpoint) => ep.is_current || (!!current && current.base_url === ep.base_url && current.model === ep.model);

  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.customEndpoints}</div>
      <div className="tl-mgmt-hint">{t.customEndpointsHint}</div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {list === null && !error && <Skeleton />}
      <div className="tl-mgmt-list">
        {list?.map((ep) => (
          <div key={ep.id} className="tl-mgmt-item">
            <div className="tl-mgmt-row">
              <div className="tl-mgmt-main">
                <span className="tl-mgmt-name">
                  {ep.name || ep.id}
                  {isCurrent(ep) && <span className="tl-tag tl-tag-on">{t.inUse}</span>}
                  {ep.has_api_key && <span className="tl-tag">{t.keySet}</span>}
                </span>
                <span className="tl-mgmt-sub">
                  {ep.base_url} · {ep.model}
                </span>
                <span className="tl-mgmt-links">
                  {!isCurrent(ep) && (
                    <button className="tl-inline-action" onClick={() => activate(ep)}>
                      {t.useAsDefault}
                    </button>
                  )}
                  <button className="tl-inline-action tl-danger-text" onClick={() => remove(ep)}>
                    {t.remove}
                  </button>
                </span>
                {notes[ep.id] && <span className="tl-mgmt-hint">{notes[ep.id]}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
      {adding ? (
        <AddEndpoint profile={profile} onDone={() => (setAdding(false), load())} onCancel={() => setAdding(false)} />
      ) : (
        <div>
          <button className="tl-button" onClick={() => setAdding(true)}>
            <Icon name="plus" /> {t.addEndpoint}
          </button>
        </div>
      )}
    </section>
  );
}

function AddEndpoint({ profile, onDone, onCancel }: { profile: string; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const key = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => void (key.current && (key.current.value = "")), []);

  const valid = !!name.trim() && /^https?:\/\/\S+$/i.test(url.trim()) && !!model.trim();

  const check = async () => {
    if (!/^https?:\/\/\S+$/i.test(url.trim()) || busy) return;
    setBusy(true);
    setStatus(t.testing);
    try {
      const c = await m.checkEndpoint(url.trim(), model.trim(), key.current?.value ?? "");
      setStatus(checkedText(c));
      if (c.models?.length) setModels(c.models);
      if (c.resolved_base_url) setUrl(c.resolved_base_url);
      if (!model.trim() && c.models?.[0]) setModel(c.models[0]);
    } catch (e) {
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await m.addEndpoint(profile, name.trim(), url.trim(), model.trim(), key.current?.value ?? "");
      if (key.current) key.current.value = "";
      onDone();
    } catch (e) {
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-key-entry">
      <label className="tl-popover-label">{t.endpointName}</label>
      <input className="tl-field" value={name} placeholder="Local Ollama" onChange={(e) => setName(e.target.value)} />
      <label className="tl-popover-label">Base URL</label>
      <input className="tl-field" value={url} spellCheck={false} placeholder="http://localhost:11434/v1" onChange={(e) => setUrl(e.target.value)} />
      <label className="tl-popover-label">{t.model}</label>
      <input className="tl-field" value={model} spellCheck={false} list="tl-endpoint-models" onChange={(e) => setModel(e.target.value)} />
      <datalist id="tl-endpoint-models">
        {models.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <label className="tl-popover-label">{t.apiKeyOptional}</label>
      <input ref={key} className="tl-field" type="password" autoComplete="off" spellCheck={false} />
      <div className="tl-mgmt-hint">{t.endpointProbeHint}</div>
      {status && <div className="tl-mgmt-hint">{status}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={() => (key.current && (key.current.value = ""), onCancel())} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button" onClick={check} disabled={busy}>
          {t.test}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={!valid || busy}>
          {busy ? t.adding : t.add}
        </button>
      </div>
    </div>
  );
}

// ---- Helper models -------------------------------------------------------------------------------

function HelpersSection({ profile }: { profile: string }) {
  const [slots, setSlots] = useState<m.HelperSlot[] | null>(null);
  const [main, setMain] = useState<{ provider: string; model: string } | null>(null);
  const [choices, setChoices] = useState<m.ProviderModels[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    m.helperModels(profile)
      .then((r) => (setSlots(r.tasks ?? []), setMain(r.main ?? null), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);
  useEffect(() => {
    m.modelChoices(profile)
      .then((r) => setChoices(r.providers ?? []))
      .catch(() => setChoices([]));
  }, [profile]);

  const resetAll = async () => {
    if (!await askConfirm(t.resetHelpersConfirm)) return;
    try {
      await m.resetHelperModels(profile);
      setNote(t.helpersReset);
    } catch (e) {
      setNote(errorText(e));
    }
    load();
  };

  const pinned = slots?.some((s) => s.provider && s.provider !== "auto");

  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.helperModels}</div>
      <div className="tl-mgmt-hint">
        {t.helperModelsHint}
        {main?.model ? ` ${t.mainModelIs.replace("{model}", `${main.provider} / ${main.model}`)}` : ""}
      </div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {slots === null && !error && <Skeleton />}
      <div className="tl-mgmt-list">
        {slots?.map((slot) => {
          const auto = !slot.provider || slot.provider === "auto";
          return (
            <div key={slot.task} className="tl-mgmt-item">
              <div className="tl-mgmt-row">
                <div className="tl-mgmt-main">
                  <span className="tl-mgmt-name">
                    {slot.label || helperLabel(slot.task)}
                    {slot.plugin && <span className="tl-tag">{slot.plugin}</span>}
                  </span>
                  <span className="tl-mgmt-sub">{auto ? t.helperAuto : `${slot.provider} / ${slot.model || "?"}`}</span>
                  {slot.hint && <span className="tl-mgmt-sub">{slot.hint}</span>}
                </div>
                <button className="tl-inline-action" onClick={() => setEditing(editing === slot.task ? null : slot.task)}>
                  {t.change}
                </button>
              </div>
              {editing === slot.task && (
                <HelperEditor
                  profile={profile}
                  slot={slot}
                  choices={choices}
                  onDone={() => (setEditing(null), load())}
                  onCancel={() => setEditing(null)}
                />
              )}
            </div>
          );
        })}
      </div>
      {note && <div className="tl-mgmt-hint">{note}</div>}
      {pinned && (
        <div>
          <button className="tl-button" onClick={resetAll}>
            {t.resetHelpers}
          </button>
        </div>
      )}
    </section>
  );
}

const HELPER_LABELS: Record<string, keyof typeof t> = {
  vision: "helperVision",
  compression: "helperCompression",
  approval: "helperApproval",
  mcp: "helperMcp",
  title_generation: "helperTitle",
  review: "helperReview",
  voice_chat: "helperVoice",
  triage_specifier: "helperTriage",
  kanban_decomposer: "helperKanban",
  profile_describer: "helperDescriber",
  curator: "helperCurator",
};
const helperLabel = (task: string) => (HELPER_LABELS[task] ? (t[HELPER_LABELS[task]] as string) : task);

function HelperEditor({
  profile,
  slot,
  choices,
  onDone,
  onCancel,
}: {
  profile: string;
  slot: m.HelperSlot;
  choices: m.ProviderModels[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [provider, setProvider] = useState(slot.provider || "auto");
  const [model, setModel] = useState(slot.model || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const models = choices.find((c) => c.slug === provider)?.models ?? [];
  const auto = provider === "auto";

  const save = async () => {
    if (busy || (!auto && !model.trim())) return;
    setBusy(true);
    setError(null);
    try {
      await m.setHelperModel(profile, slot.task, provider, model.trim());
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tl-key-entry">
      <label className="tl-popover-label">{t.provider}</label>
      <select
        className="tl-field"
        value={provider}
        onChange={(e) => {
          setProvider(e.target.value);
          setModel(choices.find((c) => c.slug === e.target.value)?.models?.[0] ?? "");
        }}
      >
        <option value="auto">{t.helperAuto}</option>
        {choices.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name || c.slug}
          </option>
        ))}
        {!auto && !choices.some((c) => c.slug === provider) && <option value={provider}>{provider}</option>}
      </select>
      {!auto && (
        <>
          <label className="tl-popover-label">{t.model}</label>
          <input className="tl-field" value={model} spellCheck={false} list={`tl-helper-${slot.task}`} onChange={(e) => setModel(e.target.value)} />
          <datalist id={`tl-helper-${slot.task}`}>
            {models.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </>
      )}
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={onCancel} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={busy || (!auto && !model.trim())}>
          {t.save}
        </button>
      </div>
    </div>
  );
}
