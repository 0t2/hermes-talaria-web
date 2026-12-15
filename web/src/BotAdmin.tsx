// Making a bot: a new profile, cloned from the default one or blank, with the name people see.
import { useConnected } from "./connection";
import React, { useState } from "./react";
import { useDialog } from "./dialog";
import type { Roster } from "./bots";
import { botIdFrom, createProfile, isValidBotId } from "./mgmt";
import { t } from "./strings";
import { errorText } from "./util";

export function NewBotDialog({ roster, onClose, onCreated }: { roster: Roster; onClose: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [id, setId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [soul, setSoul] = useState("");
  const [blank, setBlank] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taken = !!roster.bots?.some((b) => b.name === id);
  const valid = useConnected() && title.trim().length > 0 && isValidBotId(id) && !taken;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await createProfile(id, soul, blank);
      try {
        await roster.patchMeta({ name: id }, { title: title.trim() });
      } catch {
        // The bot exists; its name can be set again from its page.
      }
      onCreated(id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const dialog = useDialog(() => !busy && onClose());
  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal" role="dialog" aria-modal="true" aria-label={t.newBot}>
        <div className="tl-modal-title">{t.newBot}</div>
        <label className="tl-popover-label">{t.displayName}</label>
        <input
          className="tl-field"
          autoFocus
          maxLength={80}
          value={title}
          placeholder="Research Bot"
          onChange={(e) => {
            setTitle(e.target.value);
            if (!idTouched) setId(e.target.value.trim() ? botIdFrom(e.target.value) : "");
          }}
        />
        <label className="tl-popover-label">{t.botId}</label>
        <input
          className="tl-field"
          value={id}
          spellCheck={false}
          onChange={(e) => {
            setId(e.target.value.toLowerCase());
            setIdTouched(true);
          }}
        />
        <div className="tl-mgmt-hint">{taken ? t.botIdTaken : id && !isValidBotId(id) ? t.botIdInvalid : t.botIdHint}</div>
        <div className="tl-popover-label" id="tl-new-bot-from">{t.newBotFrom}</div>
        <div className="tl-segments" role="radiogroup" aria-labelledby="tl-new-bot-from">
          <button type="button" role="radio" aria-checked={!blank} className={blank ? "" : "tl-segment-on"} onClick={() => setBlank(false)}>
            {t.newBotCopy}
          </button>
          <button type="button" role="radio" aria-checked={blank} className={blank ? "tl-segment-on" : ""} onClick={() => setBlank(true)}>
            {t.newBotBlank}
          </button>
        </div>
        <div className="tl-mgmt-hint">{blank ? t.newBotBlankHint : t.newBotHint}</div>
        <label className="tl-popover-label">SOUL.md</label>
        <textarea
          className="tl-field tl-form-area"
          rows={4}
          value={soul}
          placeholder={blank ? t.newBotBlankSoulHint : t.newBotSoulHint}
          onChange={(e) => setSoul(e.target.value)}
        />
        {error && <div className="tl-note tl-error">{error}</div>}
        <div className="tl-modal-actions">
          <button className="tl-button" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button className="tl-button tl-primary" onClick={submit} disabled={!valid || busy}>
            {busy ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}
