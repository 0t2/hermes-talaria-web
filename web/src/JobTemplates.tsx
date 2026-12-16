// A new scheduled job from one of Hermes's templates (blueprints.ts): pick one, fill in its few
// fields, and Hermes writes the job. The Jobs tab opens it once it exists.
import { useConnected, useOnRecovery } from "./connection";
import React, { useEffect, useState } from "./react";
import { blueprintInitial, blueprintReady, fieldControl, instantiateBlueprint, listBlueprints, optionLabel, type Blueprint, type BlueprintField } from "./blueprints";
import { sourceName } from "./ChatList";
import type { CronJob } from "./ops";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText, language } from "./util";

export function JobTemplates({ profile, onCancel, onCreated }: { profile: string; onCancel: () => void; onCreated: (job: CronJob) => void }) {
  const [templates, setTemplates] = useState<Blueprint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useOnRecovery(() => { if (!templates) setAttempt((n) => n + 1); });
  const [picked, setPicked] = useState<Blueprint | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    listBlueprints(profile)
      .then((list) => live && setTemplates(list))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [attempt, profile]);

  if (picked) return <TemplateForm profile={profile} key={picked.key} template={picked} onBack={() => setPicked(null)} onCreated={onCreated} />;
  return (
    <div className="tl-detail tl-mgmt-stack">
      {error && (
        <div className="tl-note tl-error">
          {error}{" "}
          <button className="tl-inline-action" onClick={() => setAttempt((n) => n + 1)}>
            {t.retry}
          </button>
        </div>
      )}
      {templates === null && !error && <Skeleton />}
      {templates?.length === 0 && <div className="tl-note">{t.jobTemplatesEmpty}</div>}
      <div className="tl-mgmt-list">
        {templates?.map((template) => (
          <div key={template.key} className="tl-mgmt-item">
            <button className="tl-mgmt-row tl-mgmt-main" onClick={() => setPicked(template)}>
              <span className="tl-mgmt-name">{template.title}</span>
              {template.description && <span className="tl-snippet">{template.description}</span>}
            </button>
          </div>
        ))}
      </div>
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}

function TemplateForm({ profile, template, onBack, onCreated }: { profile: string; template: Blueprint; onBack: () => void; onCreated: (job: CronJob) => void }) {
  const [values, setValues] = useState(() => blueprintInitial(template));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connected = useConnected();
  const create = async () => {
    if (!connected || saving) return;
    setSaving(true);
    setError(null);
    try {
      onCreated(await instantiateBlueprint(template, values, profile));
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  return (
    <div className="tl-detail tl-form">
      <div className="tl-panel-title">{template.title}</div>
      {template.description && <div className="tl-snippet">{template.description}</div>}
      {(template.fields ?? []).map((field) => (
        <TemplateField key={field.name} field={field} value={values[field.name] ?? ""} onChange={(value) => setValues({ ...values, [field.name]: value })} />
      ))}
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={onBack} disabled={saving}>
          {t.goBack}
        </button>
        <button className="tl-button tl-primary" onClick={create} disabled={!connected || saving || !blueprintReady(template, values)}>
          {saving ? t.saving : t.create}
        </button>
      </div>
    </div>
  );
}

function TemplateField({ field, value, onChange }: { field: BlueprintField; value: string; onChange: (value: string) => void }) {
  const id = `tl-template-${field.name}`;
  const label = (option: string) => optionLabel(field, option, t, sourceName, language);
  const options = field.options ?? [];
  const kind = fieldControl(field);
  // Free text with suggestions shows the words for a suggestion that was picked ("Save only" for local).
  const named = kind === "suggest" && options.includes(value) ? label(value) : value;
  const hint = [named !== value ? named : "", field.help ?? ""].filter(Boolean).join(" · ");
  return (
    <>
      <label className="tl-popover-label" htmlFor={id}>
        {field.label || field.name}
      </label>
      {kind === "select" ? (
        <select id={id} className="tl-field" value={value} onChange={(e) => onChange(e.target.value)}>
          {(!value || !options.includes(value)) && <option value={value}>{value}</option>}
          {options.map((option) => (
            <option key={option} value={option}>
              {label(option)}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className="tl-field"
          type={kind === "time" ? "time" : "text"}
          value={value}
          list={kind === "suggest" ? `${id}-options` : undefined}
          spellCheck={kind === "text"}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {kind === "suggest" && (
        <datalist id={`${id}-options`}>
          {options.map((option) => (
            <option key={option} value={option} label={label(option)} />
          ))}
        </datalist>
      )}
      {hint && <div className="tl-form-hint">{hint}</div>}
    </>
  );
}
