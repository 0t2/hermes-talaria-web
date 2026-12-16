import { askConfirm } from "./question";
import React, { useEffect, useRef, useState } from "./react";
import { gateway } from "./useChat";
import { loginParams, websiteLogins } from "./credentials";
import { PrivateFill } from "./PrivateInbox";
import { t } from "./strings";

export function WebsiteLogins({ profile }: { profile: string }) {
  const [open, setOpen] = useState(false);
  return <section>
    <button className="tl-disclosure tl-disclosure-bare" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="tl-panel-title">{t.credentialsTitle} · {profile}</span>
      <span aria-hidden="true">{open ? "−" : "+"}</span>
    </button>
    {open && <Vault profile={profile} />}
  </section>;
}

function Vault({ profile }: { profile: string }) {
  const [items, setItems] = useState<ReturnType<typeof websiteLogins>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const site = useRef<HTMLInputElement>(null);
  const user = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  const refresh = async (change?: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (change) await change();
      setItems(websiteLogins((await gateway.call("vault.list", { profile })).items));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    void refresh();
    const hide = () => { if (document.hidden) setAdding(false); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  return <div className="tl-mgmt-stack">
    {busy && <div role="status">{t.loading}</div>}
    {failed && <div role="alert" className="tl-error">{t.credentialsFailed}</div>}
    {items?.length === 0 && <div>{t.credentialsEmpty}</div>}
    {items?.map(item => <div key={item.id} className="tl-mgmt-row">
      <bdi>{item.origin || item.label}</bdi>
      <button className="tl-button" disabled={busy} onClick={async () => {
        if (await askConfirm(t.credentialsRemove + "\n" + profile + " · " + item.origin)) void refresh(async () => {
          const reply = await gateway.call("vault.remove", { profile, id: item.id });
          if (!reply?.removed) throw Error();
        });
      }}>{t.remove}</button>
    </div>)}
    <div className="tl-modal-actions">
      <button className="tl-button" disabled={busy} onClick={() => refresh()}>{t.refresh}</button>
      {items && !adding && <button className="tl-button" disabled={busy} onClick={() => setAdding(true)}>{t.credentialsSave}</button>}
    </div>
    {adding && <form autoComplete="off" className="tl-mgmt-stack" onSubmit={event => {
      event.preventDefault();
      void refresh(async () => {
        const payload = loginParams(profile, site.current!.value, user.current!.value, password.current!.value);
        password.current!.value = "";
        const reply = await gateway.call("vault.add", payload);
        if (!reply?.id) throw Error();
        setAdding(false);
      });
    }}>
      <div>{t.credentialsHint}</div>
      <input className="tl-field" placeholder={t.credentialsSite} aria-label={t.credentialsSite} ref={site} type="url" required spellCheck={false}/>
      <input className="tl-field" placeholder={t.credentialsUser} aria-label={t.credentialsUser} ref={user} required spellCheck={false}/>
      <input className="tl-field" placeholder={t.credentialsPassword} aria-label={t.credentialsPassword} ref={password} type="password" required autoComplete="new-password"/>
      <PrivateFill fill={text => { if (password.current) password.current.value = text.replace(/\r?\n$/, ""); }} />
      <div className="tl-modal-actions">
        <button className="tl-button" type="button" disabled={busy} onClick={() => setAdding(false)}>{t.cancel}</button>
        <button className="tl-button tl-primary" disabled={busy}>{t.credentialsSave}</button>
      </div>
    </form>}
  </div>;
}
