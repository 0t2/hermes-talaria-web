import React, { useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { getSession, modelOptions, type ModelOptions, type SessionRow } from "./api";
import { reasoningChoices } from "./reasoning";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { speedWord, type Chat } from "./useChat";
import type { AgentDefaults } from "./mgmt";
import { chatProfile, selectedProfile } from "./sdk";
import { formatTokens, message } from "./util";

/** Closes a popover on a click outside it or Escape. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

/** How long the model chip keeps the previous chat's settings while the next chat's load. */
const CHIP_HOLD_MS = 3000;

export function ModelMenu({ chat, credentials }: { chat: Chat; credentials: (profile: string) => void }) {
  const [open, setOpen] = useState(false);
  /** The list last read, with the bot it was read for: another bot's is not offered while this one's loads. */
  const [loaded, setLoaded] = useState<{ profile: string; options: ModelOptions } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, () => setOpen(false), ref);

  /** The newest request for the list: a slower answer to an earlier one is not shown over it. */
  const asked = useRef(0);
  const load = (refresh = false) => {
    const mine = ++asked.current;
    // `modelOptions` asks for the open chat's bot.
    const profile = chatProfile() ?? selectedProfile() ?? "default";
    setError(null);
    modelOptions(refresh)
      .then((reply) => mine === asked.current && setLoaded({ profile, options: reply }))
      .catch((e) => mine === asked.current && setError(message(e)));
  };

  // The models are the open chat's bot's: read for the default shown before the chat has a session,
  // and again when a chat in another bot's profile is opened. `/model` opens the menu.
  const optionsProfile = chatProfile() ?? selectedProfile() ?? "default";
  const options = loaded?.profile === optionsProfile ? loaded.options : null;
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsProfile]);
  useEffect(() => {
    chat.openModelPicker.current = () => { setSearch(""); setOpen(true); };
  }, [chat.openModelPicker]);

  const model = chat.info.model ?? options?.model;
  const providerSlug = chat.info.provider ?? options?.provider;
  const matchesProvider = (slug: string, aliases?: string[]) =>
    !!providerSlug &&
    (slug === providerSlug ||
      (aliases ?? []).includes(providerSlug) ||
      slug.replace(/^custom:/, "") === providerSlug.replace(/^custom:/, ""));
  const current = options?.providers.find((p) => p.slug === providerSlug)
    ?? options?.providers.find((p) => matchesProvider(p.slug, p.aliases));
  const capabilities = current?.capabilities?.[model ?? ""];
  // A chat not made yet shows the bot's defaults, which it will start with.
  const [defaults, setDefaults] = useState<AgentDefaults | null>(null);
  const [defaultsFor, setDefaultsFor] = useState<string | null>(null);
  const fresh = !chat.selected;
  // Read as soon as a new chat shows, so the chip names them before the menu opens; again on opening,
  // in case they changed in the bot's settings.
  const defaultsProfile = chatProfile() ?? selectedProfile() ?? "default";
  useEffect(() => {
    if (!fresh) return;
    let live = true;
    // mgmt.ts (the settings screens' API) is run only when something first needs it.
    import("./mgmt")
      .then((m) => m.agentDefaults(defaultsProfile))
      .then((value) => live && (setDefaults(value), setDefaultsFor(defaultsProfile)))
      .catch(() => live && (setDefaults(null), setDefaultsFor(defaultsProfile)));
    return () => {
      live = false;
    };
  }, [open, fresh, defaultsProfile]);
  const effort = chat.info.reasoning_effort ?? (fresh ? defaults?.reasoning : undefined);
  const efforts = reasoningChoices(capabilities, effort);
  const hasMax = efforts.some(({ level }) => level === "max");
  const effortLabel = (level: string) => {
    if (level === "xhigh" && !hasMax) return t.level_max;
    return String(t[`level_${level}` as keyof typeof t] ?? level);
  };
  const tier = speedWord(chat.info.service_tier ?? (fresh ? defaults?.speed : undefined));
  const showThinking = capabilities?.reasoning !== false;
  const showSpeed = capabilities?.fast === true;
  const speed = showSpeed && (tier !== "ultrafast" || capabilities.ultrafast) ? tier : "normal";
  const speeds = ["normal", "fast", ...(capabilities?.ultrafast ? ["ultrafast"] : [])]
    .map(level => ({ level, available: true }));

  function controls(
    kind: "reasoning" | "speed", choices: typeof efforts, selected: string | undefined,
    format: (level: string) => string, apply: (level: string) => void,
  ) {
    const compact = kind === "speed";
    const label = compact ? t.replySpeed : t.thinkingLevel;
    return (
      <div className={compact ? "tl-popover-section tl-model-speed" : "tl-popover-section"}>
        <div className="tl-popover-label">
          <Icon name={compact ? "lightning" : "brain"} />{label}
          {chat.applying === kind && <span role="status">{t.saving}</span>}
        </div>
        <div className="tl-segments" role="group" aria-label={label}>
          {choices.map(({ level, available }) => (
            <button key={level} aria-pressed={selected === level} disabled={!available || !!chat.applying}
              className={selected === level ? "tl-segment-on" : ""}
              onClick={() => { if (level !== selected) apply(level); }}>
              {format(level)}
            </button>
          ))}
        </div>
      </div>
    );
  }

  useEffect(() => {
    if (!open) {
      setSearch(null);
      setExpanded(null);
    }
  }, [open]);
  const filter = search?.trim().toLowerCase();
  const providers = search === null ? [] : (options?.providers ?? [])
    .map(p => ({ provider: p, names: !filter || (p.name + " " + p.slug).toLowerCase().includes(filter)
      ? p.models : p.models.filter(name => name.toLowerCase().includes(filter)) }))
    .filter(group => group.names.length)
    .sort((a, b) => Number(b.provider === current) - Number(a.provider === current));

  // Switching chats clears the settings until the new chat's arrive, which made the chip change twice
  // (model, then effort and speed). Keep showing the last settled chip until then, at most a few seconds.
  const settled = fresh ? defaultsFor === defaultsProfile && !!options : chat.infoComplete;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    setGaveUp(false);
    if (settled) return;
    const timer = window.setTimeout(() => setGaveUp(true), CHIP_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [settled, chat.selected]);
  const chipNow = {
    label: model ? shortModel(model) : t.model,
    effort: effort && effort !== "none" ? effortLabel(effort) : null,
    speed,
  };
  const chipShown = useRef(chipNow);
  if (settled || gaveUp || !loaded) chipShown.current = chipNow;
  const chip = chipShown.current;

  return (
    <div className="tl-popover-wrap" ref={ref}>
      <button className="tl-chip" onClick={() => setOpen(!open)} aria-expanded={open} title={chipSummary(chip)} aria-label={chipSummary(chip)}>
        {chat.applying && <span className="tl-spinner" role="status" aria-label={t.saving} />}
        <span className="tl-chip-label">{chip.label}</span>
        {/* The brain marks the word after it as the thinking level; the tooltip says so in full. */}
        {chip.effort && <span className="tl-chip-sub tl-chip-effort"><Icon name="brain" />{chip.effort}</span>}
        {chip.speed !== "normal" && <span className="tl-chip-sub tl-chip-speed"><Icon name="lightning" /></span>}
        <span className="tl-chevron"><Icon name="caret-down" /></span>
      </button>
      {open && (
        <div className="tl-popover tl-model-menu">
          {chat.settingError && <div className="tl-note tl-error" role="alert">{chat.settingError}</div>}
          {search === null ? (
            <>
              <div className="tl-popover-section">
                <div className="tl-popover-label">{t.model}<span title={t.chatSettingScope}>{t.modelPrefsHint}</span></div>
                <button className="tl-provider-head tl-model-pick" ref={trigger} onClick={() => setSearch("")}>
                  <Icon name="robot" />
                  <span><strong>{model || t.model}</strong><span className="tl-tag">{current?.name || providerSlug}</span></span>
                  <Icon name="caret-up-down" />
                </button>
              </div>
              {showThinking && controls("reasoning", efforts, effort, effortLabel, chat.setReasoning)}
              {showSpeed && controls("speed", speeds, speed, speedLabel, chat.setSpeed)}
              <button className="tl-provider-head tl-model-keys" onClick={() => { setOpen(false); credentials(defaultsProfile); }}>
                <Icon name="gear-six" />
                <span>{t.credentialsTitle} · {defaultsProfile}</span>
                <Icon name="caret-right" />
              </button>
            </>
          ) : (
            <>
              <div className="tl-popover-section">
                <div className="tl-popover-label">
                  <button className="tl-provider-head" onClick={() => {
                    setSearch(null);
                    requestAnimationFrame(() => trigger.current?.focus());
                  }}><Icon name="caret-left" />{t.model}</button>
                  <button className="tl-inline-action" onClick={() => load(true)}>{t.refresh}</button>
                </div>
                <input type="search" className="tl-field" value={search} autoFocus={!window.matchMedia("(pointer: coarse)").matches}
                  aria-label={t.findModel} placeholder={t.findModel} onChange={e => setSearch(e.target.value)} />
              </div>
              <div className="tl-model-list" key={filter}>
                {error && <div className="tl-note tl-error" role="alert">{error}</div>}
                {!options && !error && <Skeleton />}
                {options && !providers.length && <div className="tl-note" role="status">{t.noResults}</div>}
                {providers.map(({ provider, names }) => {
                  const shown = !!filter || (expanded ?? current?.slug) === provider.slug;
                  return (
                    <div key={provider.slug} className="tl-provider">
                      <button className="tl-provider-head" aria-expanded={shown} disabled={!!filter}
                        onClick={() => setExpanded(shown ? "" : provider.slug)}>
                        <span>{provider.name || provider.slug}</span>
                        {!filter && <Icon name={shown ? "caret-down" : "caret-right"} className="tl-chevron" />}
                      </button>
                      {shown && names.map(name => {
                        const on = name === model && provider === current;
                        return (
                          <button key={name} aria-pressed={on} disabled={!!chat.applying}
                            className={on ? "tl-model tl-model-on" : "tl-model"}
                            onClick={() => {
                              setOpen(false);
                              if (!on) chat.setModel(provider.slug, name);
                            }}>
                            {name}
                            {on && <Icon name="check" className="tl-check" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function speedLabel(speed: string): string {
  return speed === "fast" ? t.speedFast : speed === "ultrafast" ? t.speedUltrafast : speed === "normal" ? t.speedNormal : speed;
}

function shortModel(model: string): string {
  return model.split("/").pop() ?? model;
}

export function UsageMenu({ chat }: { chat: Chat }) {
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<SessionRow | null>(null);
  const [focus, setFocus] = useState("");
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, () => setOpen(false), ref);
  const usage = chat.usage;

  useEffect(() => {
    if (!open || !chat.storedId.current) return;
    getSession(chat.storedId.current)
      .then(setRow)
      .catch(() => setRow(null));
  }, [open, chat.storedId]);

  if (!chat.selected) return null;
  const percent = usage?.context_percent;
  // One shape whether or not Hermes has reported the context yet: the word, the meter, the figure.
  const known = percent !== undefined && percent !== null;
  const figure = known ? `${usage?.context_estimated ? "~" : ""}${Math.round(percent)}%` : "–";
  const said = labelValue(t.contextUsed, known ? figure : t.unknownYet);
  const cost = row?.actual_cost_usd ?? row?.estimated_cost_usd;

  return (
    <div className="tl-popover-wrap tl-usage-menu" ref={ref}>
      <button className="tl-chip tl-usage-chip" onClick={() => setOpen(!open)} aria-expanded={open} title={said} aria-label={said}>
        <span className="tl-chip-label">{t.usage}</span>
        <span className="tl-meter" style={{ ["--tl-meter" as string]: `${known ? Math.min(100, percent) : 0}%` }} />
        <span className="tl-chip-sub tl-usage-figure">{figure}</span>
      </button>
      {open && (
        <div className="tl-popover tl-usage">
          <div className="tl-popover-section">
            <div className="tl-popover-label">{t.contextUsed}</div>
            <div className="tl-usage-big">
              {usage?.context_used !== undefined
                ? `${formatTokens(usage.context_used)} / ${formatTokens(usage.context_max)}`
                : t.unknownYet}
            </div>
          </div>
          <dl className="tl-usage-grid">
            <dt>{t.usageInput}</dt>
            <dd>{formatTokens(usage?.input)}</dd>
            <dt>{t.usageOutput}</dt>
            <dd>{formatTokens(usage?.output)}</dd>
            {usage?.reasoning ? (
              <>
                <dt>{t.usageReasoning}</dt>
                <dd>{formatTokens(usage.reasoning)}</dd>
              </>
            ) : null}
            <dt>{t.usageCalls}</dt>
            <dd>{usage?.calls ?? "–"}</dd>
            {usage?.cache_hit_pct !== undefined && (
              <>
                <dt>{t.usageCache}</dt>
                <dd>{Math.round(usage.cache_hit_pct)}%</dd>
              </>
            )}
            {usage?.avg_tps !== undefined && (
              <>
                <dt>{t.usageSpeed}</dt>
                <dd>{usage.avg_tps.toFixed(1)} tok/s</dd>
              </>
            )}
            {usage?.compressions ? (
              <>
                <dt>{t.usageCompressions}</dt>
                <dd>{usage.compressions}</dd>
              </>
            ) : null}
            {row && (
              <>
                <dt>{t.usageCost}</dt>
                <dd>{cost && row.cost_status !== "unknown" ? `$${cost.toFixed(4)}` : "–"}</dd>
              </>
            )}
          </dl>
          <form
            className="tl-popover-section tl-compress"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              chat.compress(focus);
              setFocus("");
            }}
          >
            <input
              className="tl-field"
              placeholder={t.compressFocus}
              aria-label={t.compressFocus}
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            />
            <button className="tl-button" type="submit" disabled={chat.running || chat.compressing}>
              {t.compressNow}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** "Label: value", with the punctuation of the page's language. */
const labelValue = (label: string, value: string) => t.labelValue.replace("{label}", label).replace("{value}", value);

/** The model chip in full, for its tooltip and for a screen reader: the chip itself shows the level as a bare word. */
function chipSummary(chip: { label: string; effort: string | null; speed: string }): string {
  return [
    labelValue(t.model, chip.label),
    chip.effort ? labelValue(t.thinkingLevel, chip.effort) : "",
    chip.speed !== "normal" ? labelValue(t.replySpeed, speedLabel(chip.speed)) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
