import { askConfirm } from "./question";
// One bot's (profile's) settings: its look and personality, skills, the skill hub, toolsets and
// MCP servers. Every call names `profile`, fixed when the window opens.
// Rules: hermes-talaria docs/features/capabilities-and-providers.md. Stored secrets are never read
// back; a typed token stays in one uncontrolled field and is cleared once sent.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { BotAvatar } from "./BotList";
import { ScreenPanel } from "./BotScreen";
import { botMeta, botName, type Bot, type Roster } from "./bots";
import { Markdown, RoomMarkdown } from "./MarkdownView";
import * as m from "./mgmt";
import { severityLabel, type ConfigIssue } from "./problemText";
import { ProvidersTab } from "./Providers";
import { EnvironmentTab } from "./EnvironmentTab";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";
import { errorText, httpStatus } from "./util";

export type BotTab = "info" | "providers" | "environment" | "skills" | "hub" | "tools" | "mcp";
/** What most people change. The rest waits behind "More". Built when drawn: the labels are in the language picked by then. */
const tabs = (): [BotTab, string][] => [
  ["info", t.tabInfo],
  ["providers", t.tabModel],
  ["environment", t.envTab],
  ["skills", t.tabSkills],
];
const moreTabs = (): [BotTab, string][] => [
  ["hub", t.tabHub],
  ["tools", t.tabTools],
  ["mcp", t.tabMcp],
];
const MORE_KEYS = new Set<BotTab>(["hub", "tools", "mcp"]);
const MORE_KEY = "talaria:more-tabs";

/** One bot's settings, shown in the Settings window's Bots tab. */
export function ProfilePanel({ bot, roster, credentials, initialTab = "info", onDeleted }: { credentials?: boolean; initialTab?: BotTab; bot: Bot; roster: Roster; onDeleted: (name: string) => void }) {
  const [tab, setTab] = useState<BotTab>(credentials ? "providers" : initialTab);
  const [more, setMore] = useState(() => {
    if (MORE_KEYS.has(initialTab)) return true;
    try {
      return localStorage.getItem(MORE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleMore = (on: boolean) => {
    setMore(on);
    if (!on && MORE_KEYS.has(tab)) setTab("info");
    try {
      localStorage.setItem(MORE_KEY, on ? "1" : "0");
    } catch {
      // Not remembered.
    }
  };
  const profile = bot.name;
  // The roster row follows refreshes, so a saved title or picture shows at once.
  const live = roster.bots?.find((b) => b.name === profile) ?? bot;

  return (
    <>
      <div className="tl-segments tl-bot-tabs" role="tablist">
        {[...tabs(), ...(more ? moreTabs() : [])].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "tl-segment-on" : ""} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
        <button className="tl-tab-more" aria-expanded={more} onClick={() => toggleMore(!more)}>
          {more ? t.less : t.more}
        </button>
      </div>
      <div className="tl-mgmt-body">
        <ConfigIssues profile={profile} />
        {tab === "info" && <BotSummary bot={live} onPick={(key) => {
          if (MORE_KEYS.has(key)) setMore(true);
          setTab(key);
        }} />}
        <div className="tl-scope tl-bot-section">
          {tab === "info" ? t.work_identity : tab === "providers" ? t.work_thinking :
            tab === "environment" ? t.envTab : t.work_abilities}
          {tab === "providers" && live.model && <span className="tl-tag">{live.model}</span>}
        </div>
        {tab === "info" && <InfoTab bot={live} roster={roster} onDeleted={onDeleted} />}
        {tab === "providers" && <ProvidersTab profile={profile} onModelSaved={roster.refresh} />}
        {tab === "environment" && <EnvironmentTab key={profile} profile={profile} />}
        {tab === "skills" && <SkillsTab profile={profile} />}
        {tab === "hub" && <HubTab profile={profile} />}
        {tab === "tools" && <ToolsTab profile={profile} />}
        {tab === "mcp" && <McpTab profile={profile} />}
      </div>
    </>
  );
}

/** These counts are settings, not a promise that the underlying services are reachable. */
function BotSummary({ bot, onPick }: { bot: Bot; onPick: (tab: BotTab) => void }) {
  const [counts, setCounts] = useState<Partial<Record<BotTab, string>>>({});
  useEffect(() => {
    let live = true;
    const count = async (key: BotTab, read: Promise<{ enabled: boolean }[]>) => {
      let label: string;
      try {
        const items = await read;
        label = `${items.filter((item) => item.enabled).length}/${items.length}`;
      } catch {
        label = t.unavailable;
      }
      if (live) setCounts((known) => ({ ...known, [key]: label }));
    };
    void count("skills", m.listSkills(bot.name));
    void count("tools", m.listToolsets(bot.name));
    void count("mcp", m.listMcp(bot.name).then((reply) => reply.servers));
    return () => { live = false; };
  }, [bot.name]);
  return (
    <div className="tl-bot-overview">
      <button className="tl-jump-row" onClick={() => onPick("providers")}>
        <span>{t.work_thinking}</span><small>{bot.model || t.tabModel}</small>
      </button>
      {([["skills", t.tabSkills], ["tools", t.tabTools], ["mcp", t.tabMcp]] as const).map(([key, label]) => (
        <button key={key} className="tl-jump-row" onClick={() => onPick(key)}>
          <span>{label}</span><small>{counts[key] ?? "…"}</small>
        </button>
      ))}
    </div>
  );
}

/** What Hermes 1.0.0 warns about in this bot's config. Nothing at all when there is none, or no such route. */
function ConfigIssues({ profile }: { profile: string }) {
  const [issues, setIssues] = useState<ConfigIssue[]>([]);
  useEffect(() => {
    let live = true;
    setIssues([]);
    m.configIssues(profile).then((list) => live && setIssues(list));
    return () => void (live = false);
  }, [profile]);
  if (issues.length === 0) return null;
  return (
    <ul className="tl-config-issues" aria-label={t.configIssues}>
      {issues.map((issue, i) => (
        <li key={i} className="tl-config-issue">
          <span className={`tl-tag ${issue.severity === "error" ? "tl-tag-error" : "tl-tag-warn"}`}>{severityLabel(issue.severity)}</span>
          <span className="tl-config-issue-text">
            {issue.message}
            {issue.hint && <span className="tl-mgmt-sub">{issue.hint}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---- Shared bits ---------------------------------------------------------------------------------

export function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="tl-switch"
      aria-label={label}
      checked={on}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** Lines from a host job, shown while it runs and after it ends. */
function ActionLog({ lines, done }: { lines: string[]; done: string | null }) {
  return (
    <div className="tl-action-log">
      {done && <div className="tl-action-done">{done}</div>}
      {lines.length > 0 && <pre>{lines.join("\n")}</pre>}
    </div>
  );
}

/** Runs a host job and follows it; `run` answers the action's name. */
function useAction(after: () => void) {
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const stop = useRef({ stop: false });
  useEffect(() => () => void (stop.current.stop = true), []);
  const start = useCallback(
    async (run: () => Promise<string | null | undefined>) => {
      setLines([]);
      setDone(null);
      setRunning(true);
      // True only when the job ran and reported success, so callers can wait for it.
      let ok = false;
      try {
        const name = await run();
        if (name) {
          const status = await m.followAction(name, setLines, stop.current);
          ok = status?.exit_code === 0;
          setDone(status === null ? t.actionEnded : status.exit_code === 0 ? t.actionOk : `${t.actionFailed} (${status.exit_code})`);
        }
      } catch (e) {
        setDone(errorText(e));
      } finally {
        setRunning(false);
        after();
      }
      return ok;
    },
    [after],
  );
  return { lines, running, done, start, clear: () => (setLines([]), setDone(null)) };
}

/** A SKILL.md: the YAML header as plain text, then the body as Markdown. */
function SkillDoc({ text, untrusted }: { text: string; untrusted?: boolean }) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const body = match ? text.slice(match[0].length) : text;
  return (
    <>
      {match && <pre className="tl-frontmatter">{match[1]}</pre>}
      {untrusted ? <RoomMarkdown text={body} /> : <Markdown text={body} />}
    </>
  );
}

async function toJpeg(file: File, max = 512): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}

// ---- Info ----------------------------------------------------------------------------------------

function InfoTab({ bot, roster, onDeleted }: { bot: Bot; roster: Roster; onDeleted: (name: string) => void }) {
  const profile = bot.name;
  const storedTitle = botMeta(bot).title ?? "";
  const storedDescription = bot.description ?? "";
  const [title, setTitle] = useState(storedTitle);
  const [description, setDescription] = useState(storedDescription);
  // Settings can open before the roster loads; follow the stored text until the user types,
  // so saving never blanks what was there.
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    if (edited) return;
    setTitle(storedTitle);
    setDescription(storedDescription);
  }, [storedTitle, storedDescription, edited]);
  const [savingText, setSavingText] = useState(false);
  const [textNote, setTextNote] = useState<string | null>(null);
  const [avatarNote, setAvatarNote] = useState<string | null>(null);
  const file = useRef<HTMLInputElement | null>(null);

  const [soul, setSoul] = useState<string | null>(null);
  const [soulSaved, setSoulSaved] = useState("");
  const [soulOpen, setSoulOpen] = useState(false);
  const [soulNote, setSoulNote] = useState<string | null>(null);

  useEffect(() => {
    m.getSoul(profile)
      .then((r) => {
        setSoul(r.content ?? "");
        setSoulSaved(r.content ?? "");
      })
      .catch((e) => setSoulNote(errorText(e)));
  }, [profile]);

  const textChanged = title.trim() !== storedTitle || description.trim() !== storedDescription;
  const saveText = async () => {
    setSavingText(true);
    setTextNote(null);
    try {
      if (title.trim() !== storedTitle) await roster.patchMeta(bot, { title: title.trim() || null });
      if (description.trim() !== storedDescription) await m.putDescription(profile, description.trim());
      roster.refresh();
      setTextNote(t.saved);
    } catch (e) {
      setTextNote(errorText(e));
    } finally {
      setSavingText(false);
    }
  };

  const changeAvatar = async (picked: File | undefined) => {
    if (!picked) return;
    setAvatarNote(null);
    try {
      await roster.setAvatar(profile, await toJpeg(picked));
    } catch (e) {
      setAvatarNote(errorText(e));
    }
  };
  const removeAvatar = async () => {
    setAvatarNote(null);
    try {
      await roster.setAvatar(profile, null);
    } catch (e) {
      setAvatarNote(errorText(e));
    }
  };

  const saveSoul = async () => {
    if (soul === null) return;
    setSoulNote(null);
    try {
      await m.putSoul(profile, soul);
      setSoulSaved(soul);
      setSoulNote(t.saved);
    } catch (e) {
      setSoulNote(errorText(e));
    }
  };

  return (
    <div className="tl-mgmt-stack">
      <section className="tl-panel">
        <div className="tl-avatar-edit">
          <BotAvatar bot={bot} avatars={roster.avatars} size={64} />
          <div className="tl-avatar-actions">
            <button className="tl-button" onClick={() => file.current?.click()}>
              {t.changePicture}
            </button>
            {bot.has_avatar && (
              <button className="tl-button" onClick={removeAvatar}>
                {t.removePicture}
              </button>
            )}
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                changeAvatar(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>
        {avatarNote && <div className="tl-note tl-error">{avatarNote}</div>}
        <label className="tl-popover-label">{t.displayName}</label>
        <input
          className="tl-field"
          value={title}
          placeholder={bot.display_name || profile}
          maxLength={80}
          onChange={(e) => {
            setEdited(true);
            setTitle(e.target.value);
          }}
        />
        <label className="tl-popover-label">{t.descriptionLabel}</label>
        <textarea
          className="tl-field tl-form-area"
          rows={2}
          value={description}
          onChange={(e) => {
            setEdited(true);
            setDescription(e.target.value);
          }}
        />
        <div className="tl-panel-actions">
          {textNote && <span className="tl-mgmt-hint">{textNote}</span>}
          <button className="tl-button tl-primary" disabled={!textChanged || savingText} onClick={saveText}>
            {t.save}
          </button>
        </div>
      </section>

      <section className="tl-panel">
        <button className="tl-disclosure" aria-expanded={soulOpen} onClick={() => setSoulOpen(!soulOpen)}>
          <span className="tl-panel-title">{t.personality}</span>
          <span className="tl-mgmt-sub">{t.soulHint}</span>
          <span className="tl-chevron"><Icon name={soulOpen ? "caret-down" : "caret-right"} /></span>
        </button>
        {soulOpen && (
          <>
            {soul === null && !soulNote && <Skeleton kind="text" />}
            {soul !== null && <textarea className="tl-field tl-soul" spellCheck={false} value={soul} onChange={(e) => setSoul(e.target.value)} />}
            <div className="tl-panel-actions">
              {soulNote && <span className="tl-mgmt-hint">{soulNote}</span>}
              <button className="tl-button tl-primary" disabled={soul === null || soul === soulSaved} onClick={saveSoul}>
                {t.save}
              </button>
            </div>
          </>
        )}
      </section>

      <ScreenPanel profile={profile} title={botName(bot)} />

      <DeleteBot bot={bot} onDeleted={profile === "default" ? null : onDeleted} />
    </div>
  );
}

function DeleteBot({ bot, onDeleted }: { bot: Bot; onDeleted: ((name: string) => void) | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Typing the id is the confirmation: this removes the profile and everything in it.
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === bot.name;
  const cancel = () => {
    setAsking(false);
    setTyped("");
    setError(null);
  };
  const remove = async () => {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await m.deleteProfile(bot.name);
      onDeleted?.(bot.name);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const [open, setOpen] = useState(false);
  return (
    <section className="tl-panel">
      <button className="tl-disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="tl-panel-title">{t.advanced}</span>
        <span className="tl-mgmt-sub">{t.botIdIs.replace("{id}", bot.name)}</span>
        <span className="tl-chevron"><Icon name={open ? "caret-down" : "caret-right"} /></span>
      </button>
      {open && (
        <div className="tl-danger-zone tl-danger-box">
          {!onDeleted && <div className="tl-mgmt-hint">{t.defaultBotKept}</div>}
          {onDeleted && <div className="tl-mgmt-hint">{t.deleteBotHint}</div>}
          {asking && (
            <>
              <label className="tl-popover-label" htmlFor="tl-delete-bot-id">
                {t.deleteBotType.replace("{id}", bot.name)}
              </label>
              <input
                id="tl-delete-bot-id"
                className="tl-field"
                autoFocus
                spellCheck={false}
                autoComplete="off"
                value={typed}
                disabled={busy}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void remove();
                  if (e.key === "Escape") {
                    // Not the whole settings window: only this question.
                    e.stopPropagation();
                    e.nativeEvent.stopImmediatePropagation();
                    cancel();
                  }
                }}
              />
            </>
          )}
          {error && <div className="tl-note tl-error">{error}</div>}
          <div className="tl-panel-actions">
            {asking && (
              <button className="tl-button" disabled={busy} onClick={cancel}>
                {t.cancel}
              </button>
            )}
            <button
              className="tl-button tl-danger-text"
              disabled={busy || !onDeleted || (asking && !matches)}
              onClick={() => (asking ? void remove() : setAsking(true))}
            >
              {busy ? t.deleting : t.deleteBot}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ---- Skills --------------------------------------------------------------------------------------

function SkillsTab({ profile }: { profile: string }) {
  const [skills, setSkills] = useState<m.Skill[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const load = useCallback(() => {
    m.listSkills(profile)
      .then((list) => (setSkills(list), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  const action = useAction(load);
  useEffect(load, [load]);

  const toggle = async (skill: m.Skill, enabled: boolean) => {
    setSkills((list) => list?.map((s) => (s.name === skill.name ? { ...s, enabled } : s)) ?? list);
    try {
      await m.toggleSkill(profile, skill.name, enabled);
    } catch (e) {
      setError(errorText(e));
    }
    load();
  };

  /** The skill last asked to be shown: a slower answer for one opened before it is not shown under its name. */
  const viewing = useRef<string | null>(null);
  const view = async (name: string) => {
    if (open === name) {
      viewing.current = null;
      return setOpen(null);
    }
    viewing.current = name;
    setOpen(name);
    setContent(null);
    let text: string;
    try {
      text = (await m.skillContent(profile, name)).content;
    } catch (e) {
      text = errorText(e);
    }
    if (viewing.current === name) setContent(text);
  };

  const uninstall = async (skill: m.Skill) => {
    if (!await askConfirm(t.uninstallConfirm.replace("{name}", skill.name))) return;
    action.start(async () => (await m.hubUninstall(profile, skill.name)).name);
  };

  const words = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const map = new Map<string, m.Skill[]>();
    for (const skill of skills ?? []) {
      if (words && ![skill.name, skill.description, skill.category].some((x) => (x ?? "").toLowerCase().includes(words))) continue;
      const key = skill.category || t.uncategorized;
      map.set(key, [...(map.get(key) ?? []), skill]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [skills, words]);

  return (
    <div className="tl-mgmt-stack">
      <input className="tl-field" type="search" placeholder={t.searchSkills} value={query} onChange={(e) => setQuery(e.target.value)} />
      {(action.running || action.done) && <ActionLog lines={action.lines} done={action.running ? t.working : action.done} />}
      {error && <div className="tl-note tl-error">{error}</div>}
      {skills === null && !error && <Skeleton />}
      {skills && groups.length === 0 && <div className="tl-note">{words ? t.noResults : t.noSkills}</div>}
      {groups.map(([category, list]) => (
        <div key={category}>
          <div className="tl-group">{category}</div>
          <div className="tl-mgmt-list">
            {list.map((skill) => (
              <div key={skill.name} className="tl-mgmt-item">
                <div className="tl-mgmt-row">
                  <button className="tl-mgmt-main" onClick={() => view(skill.name)}>
                    <span className="tl-mgmt-name">
                      {skill.name}
                      {skill.provenance === "hub" && <span className="tl-tag">{t.fromHub}</span>}
                      {skill.locked && <span className="tl-tag">{t.locked}</span>}
                    </span>
                    <span className="tl-snippet">{skill.description}</span>
                  </button>
                  <Switch on={skill.enabled} disabled={skill.locked} label={skill.name} onChange={(on) => toggle(skill, on)} />
                </div>
                {open === skill.name && (
                  <div className="tl-mgmt-detail">
                    {content === null ? <Skeleton kind="text" /> : <SkillDoc text={content} />}
                    {skill.provenance === "hub" && (
                      <div className="tl-panel-actions">
                        <button className="tl-button tl-danger-text" disabled={action.running} onClick={() => uninstall(skill)}>
                          {t.uninstall}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- Skill hub -----------------------------------------------------------------------------------

function HubTab({ profile }: { profile: string }) {
  const [featured, setFeatured] = useState<m.HubSkill[] | null>(null);
  const [installed, setInstalled] = useState<m.Installed>({});
  const [official, setOfficial] = useState<m.HubSkill[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<m.HubSkill[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<m.HubSkill | null>(null);
  // The skills with an update, once asked for: the check asks every source and can take minutes.
  const [updates, setUpdates] = useState<m.HubUpdate[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const checkingFor = useRef(profile);

  const loadSources = useCallback(() => {
    m.hubSources(profile)
      .then((r) => {
        setFeatured(r.featured ?? []);
        setInstalled(r.installed ?? {});
      })
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(loadSources, [loadSources]);
  useEffect(() => {
    checkingFor.current = profile;
    setUpdates(null);
    setChecking(false);
    setUpdateError(null);
  }, [profile]);
  // Once the update job ends the list is out of date: it is asked for again only when wanted.
  const updated = useAction(useCallback(() => (setUpdates(null), loadSources()), [loadSources]));

  const checkUpdates = async () => {
    setChecking(true);
    setUpdateError(null);
    updated.clear();
    try {
      const found = await m.hubUpdates(profile);
      if (checkingFor.current === profile) setUpdates(found);
    } catch (e) {
      if (checkingFor.current === profile) setUpdateError(errorText(e));
    } finally {
      if (checkingFor.current === profile) setChecking(false);
    }
  };

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const r = await m.hubSearch(profile, q);
        if (!live) return;
        setResults(r.results ?? []);
        if (r.installed) setInstalled(r.installed);
        setError(r.timed_out?.length ? `${t.hubTimedOut} ${r.timed_out.join(", ")}` : null);
      } catch (e) {
        if (live) setError(errorText(e));
      } finally {
        if (live) setSearching(false);
      }
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, profile]);

  const showOfficial = async () => {
    try {
      setOfficial((await m.hubOfficial(profile)).skills ?? []);
    } catch (e) {
      setError(errorText(e));
    }
  };

  // The lock file is keyed by identifier; its entry names the installed skill.
  const installedName = (s: m.HubSkill) => installed[s.identifier]?.name ?? (s.installed ? s.name : null);
  const isInstalled = (s: m.HubSkill) => installedName(s) !== null;

  if (picked) {
    return (
      <HubDetail
        profile={profile}
        skill={picked}
        installedAs={installedName(picked)}
        onBack={() => setPicked(null)}
        onChanged={loadSources}
      />
    );
  }

  const list = (rows: m.HubSkill[]) => (
    <div className="tl-mgmt-list">
      {rows.map((s) => (
        <div key={s.identifier} className="tl-mgmt-item">
          <button className="tl-mgmt-row tl-mgmt-main" onClick={() => setPicked(s)}>
            <span className="tl-mgmt-name">
              {s.name}
              <span className="tl-tag">{s.trust_level}</span>
              {isInstalled(s) && <span className="tl-tag tl-tag-on">{t.installed}</span>}
            </span>
            <span className="tl-snippet">{s.description}</span>
            <span className="tl-mgmt-sub">{s.source}{s.repo ? ` · ${s.repo}` : ""}</span>
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div className="tl-mgmt-stack">
      <input className="tl-field" type="search" placeholder={t.searchHub} value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && <div className="tl-note tl-error">{error}</div>}
      {results !== null ? (
        <>
          {searching && <div className="tl-note">{t.searching}</div>}
          {!searching && results.length === 0 && <div className="tl-note">{t.noResults}</div>}
          {list(results)}
        </>
      ) : (
        <>
          <div className="tl-group">
            {t.hubUpdates}
            {updates === null && !checking && !updated.running && (
              <button className="tl-inline-action" onClick={checkUpdates}>
                {t.hubCheckUpdates}
              </button>
            )}
          </div>
          {checking && <div className="tl-note">{t.hubUpdatesChecking}</div>}
          {updateError && <div className="tl-note tl-error">{updateError}</div>}
          {updates?.length === 0 && <div className="tl-note">{t.hubUpdatesNone}</div>}
          {updates && updates.length > 0 && (
            <>
              {/* A row opens the skill's page, whose scan reads the new version. */}
              <div className="tl-mgmt-list">
                {updates.map((u) => (
                  <div key={u.identifier || u.name} className="tl-mgmt-item">
                    <button
                      className="tl-mgmt-row tl-mgmt-main"
                      onClick={() => setPicked({ name: u.name, identifier: u.identifier, source: u.source, description: "", trust_level: "" })}
                    >
                      <span className="tl-mgmt-name">
                        {u.name}
                        <span className="tl-tag tl-tag-on">{t.hubUpdateAvailable}</span>
                      </span>
                      <span className="tl-mgmt-sub">{u.identifier}</span>
                    </button>
                  </div>
                ))}
              </div>
              <div className="tl-form-hint">{t.hubUpdateHint}</div>
              <div className="tl-panel-actions">
                <button className="tl-button tl-primary" disabled={updated.running} onClick={() => updated.start(async () => (await m.hubUpdateAll(profile)).name)}>
                  {t.hubUpdateAll}
                </button>
              </div>
            </>
          )}
          {(updated.running || updated.done) && <ActionLog lines={updated.lines} done={updated.running ? t.working : updated.done} />}
          {featured === null && !error && <Skeleton />}
          {featured && featured.length > 0 && (
            <>
              <div className="tl-group">{t.featured}</div>
              {list(featured)}
            </>
          )}
          <div className="tl-group">
            {t.officialCatalog}
            {official === null && (
              <button className="tl-inline-action" onClick={showOfficial}>
                {t.show}
              </button>
            )}
          </div>
          {official && list(official)}
        </>
      )}
    </div>
  );
}

function HubDetail({
  profile,
  skill,
  installedAs,
  onBack,
  onChanged,
}: {
  profile: string;
  skill: m.HubSkill;
  installedAs: string | null;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [preview, setPreview] = useState<m.HubPreview | null>(null);
  const [scan, setScan] = useState<m.Scan | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What the last successful job did; until one succeeds the refreshed lock file decides.
  const [outcome, setOutcome] = useState<"installed" | "removed" | null>(null);
  // The lock file's name wins over the hub name, which can differ.
  const installedName = outcome === "removed" ? null : outcome === "installed" ? (installedAs ?? skill.name) : installedAs;
  const isInstalled = installedName !== null;
  const action = useAction(onChanged);

  useEffect(() => {
    m.hubPreview(profile, skill.identifier).then(setPreview).catch((e) => setError(errorText(e)));
    // The scan comes first: Install shows only once the server's policy says allow.
    m.hubScan(profile, skill.identifier).then(setScan).catch((e) => setScanError(errorText(e)));
  }, [profile, skill.identifier]);

  // Mark the change only once the job succeeds, so a failed install never shows as installed.
  const install = async () => {
    if (await action.start(async () => (await m.hubInstall(profile, skill.identifier)).name)) setOutcome("installed");
  };

  const uninstall = async () => {
    if (!installedName || !await askConfirm(t.uninstallConfirm.replace("{name}", installedName))) return;
    if (await action.start(async () => (await m.hubUninstall(profile, installedName)).name)) setOutcome("removed");
  };

  const counts = scan?.severity_counts ?? {};
  return (
    <div className="tl-mgmt-stack">
      <button className="tl-back tl-mgmt-back" onClick={onBack}>
        <Icon name="caret-left" /> {t.goBack}
      </button>
      <div className="tl-panel">
        <div className="tl-panel-title">
          {skill.name}
          {(skill.trust_level || preview?.trust_level) && <span className="tl-tag">{skill.trust_level || preview?.trust_level}</span>}
        </div>
        <div className="tl-snippet">{skill.description || preview?.description}</div>
        <div className="tl-mgmt-sub">{skill.identifier}</div>
      </div>
      <div className={`tl-panel tl-scan tl-scan-${scan?.policy ?? "pending"}`}>
        <div className="tl-panel-title">{t.securityScan}</div>
        {!scan && !scanError && <div className="tl-note">{t.scanning}</div>}
        {scanError && <div className="tl-note tl-error">{scanError}</div>}
        {scan && (
          <>
            <div>
              <strong>{scan.verdict}</strong>
              {scan.summary ? ` · ${scan.summary}` : ""}
            </div>
            {Object.keys(counts).length > 0 && (
              <div className="tl-model-facts">
                {Object.entries(counts).map(([level, n]) => (
                  <span key={level} className="tl-tag">
                    {level} {n}
                  </span>
                ))}
              </div>
            )}
            {scan.policy !== "allow" && <div className="tl-note tl-error">{scan.policy_reason || t.scanBlocked}</div>}
            {scan.findings.length > 0 && (
              <details>
                <summary>{t.findings.replace("{n}", String(scan.findings.length))}</summary>
                <ul className="tl-findings">
                  {scan.findings.map((f, i) => (
                    <li key={i}>
                      <span className="tl-tag">{f.severity}</span> {f.description}{" "}
                      <span className="tl-mgmt-sub">
                        {f.file}
                        {f.line ? `:${f.line}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        <div className="tl-panel-actions">
          {isInstalled ? (
            <>
              <span className="tl-mgmt-hint">{t.installed}</span>
              <button className="tl-button tl-danger-text" disabled={action.running} onClick={uninstall}>
                {t.uninstall}
              </button>
            </>
          ) : (
            scan?.policy === "allow" && (
              <button className="tl-button tl-primary" disabled={action.running} onClick={install}>
                {action.running ? t.installing : t.install}
              </button>
            )
          )}
        </div>
        {(action.running || action.done) && <ActionLog lines={action.lines} done={action.running ? null : action.done} />}
      </div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {preview?.skill_md && (
        <div className="tl-panel">
          <div className="tl-panel-title">SKILL.md</div>
          <SkillDoc text={preview.skill_md} untrusted />
        </div>
      )}
    </div>
  );
}

// ---- Toolsets ------------------------------------------------------------------------------------

function ToolsTab({ profile }: { profile: string }) {
  const [sets, setSets] = useState<m.Toolset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    m.listToolsets(profile)
      .then((list) => (setSets(list), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  const action = useAction(load);
  useEffect(load, [load]);

  const toggle = async (set: m.Toolset, enabled: boolean) => {
    setSets((list) => list?.map((s) => (s.name === set.name ? { ...s, enabled } : s)) ?? list);
    try {
      const result = await m.toggleToolset(profile, set.name, enabled);
      if (result.post_setup_started) {
        action.start(async () => "tools-post-setup");
        return;
      }
    } catch (e) {
      setError(errorText(e));
    }
    load();
  };

  return (
    <div className="tl-mgmt-stack">
      <div className="tl-mgmt-hint">{t.toolsHint}</div>
      {(action.running || action.done) && <ActionLog lines={action.lines} done={action.running ? t.settingUp : action.done} />}
      {error && <div className="tl-note tl-error">{error}</div>}
      {sets === null && !error && <Skeleton />}
      <div className="tl-mgmt-list">
        {sets?.map((set) => (
          <div key={set.name} className="tl-mgmt-item">
            <div className="tl-mgmt-row">
              <div className="tl-mgmt-main">
                <span className="tl-mgmt-name">
                  {set.label || set.name}
                  {!set.configured && <span className="tl-tag tl-tag-warn">{t.needsSetup}</span>}
                  {set.available === false && <span className="tl-tag">{t.unavailable}</span>}
                </span>
                <span className="tl-snippet">{set.description}</span>
                {set.tools.length > 0 && <span className="tl-mgmt-sub">{set.tools.join(", ")}</span>}
              </div>
              <Switch on={set.enabled} disabled={action.running} label={set.label || set.name} onChange={(on) => toggle(set, on)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- MCP servers ---------------------------------------------------------------------------------

function McpTab({ profile }: { profile: string }) {
  const [servers, setServers] = useState<m.McpServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  // Tools a Test listed, by server, where Hermes stores tool filters; and the server being saved.
  const [listed, setListed] = useState<Record<string, { name: string; description?: string }[]>>({});
  const [saving, setSaving] = useState<string | null>(null);
  // The profile is the one the flow was started for: polling and cancelling must name it.
  const [flow, setFlow] = useState<{ server: string; id: string; profile: string; url?: string } | null>(null);

  const load = useCallback(() => {
    m.listMcp(profile)
      .then((r) => (setServers(r.servers ?? []), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [profile]);
  useEffect(load, [load]);

  const note = (name: string, text: string) => setNotes((n) => ({ ...n, [name]: text }));

  const toggle = async (server: m.McpServer, enabled: boolean) => {
    setServers((list) => list?.map((s) => (s.name === server.name ? { ...s, enabled } : s)) ?? list);
    try {
      await m.toggleMcp(profile, server.name, enabled);
    } catch (e) {
      note(server.name, errorText(e));
    }
    load();
  };

  const test = async (server: m.McpServer) => {
    note(server.name, t.testing);
    try {
      const r = await m.testMcp(profile, server.name);
      note(server.name, r.ok ? t.mcpToolsFound.replace("{n}", String(r.tools.length)) : r.error || t.failed);
      // Hermes routes `{name}` without slashes: a name with one cannot reach the filter route.
      const tools = r.ok && !server.name.includes("/") && r.tools.length > 0 && (await m.canFilterTools()) ? r.tools : null;
      setListed(({ [server.name]: _, ...rest }) => (tools ? { ...rest, [server.name]: tools } : rest));
    } catch (e) {
      note(server.name, errorText(e));
    }
  };

  const setServerTools = (name: string, tools: unknown) =>
    setServers((list) => list?.map((s) => (s.name === name ? { ...s, tools } : s)) ?? list);

  const setTool = async (server: m.McpServer, tool: string, on: boolean) => {
    const filter = m.toolFilterChange(m.readToolFilter(server.tools), tool, on);
    setServerTools(server.name, filter);
    setSaving(server.name);
    try {
      const saved = await m.putToolFilter(profile, server.name, filter);
      setServerTools(server.name, saved.tools);
    } catch (e) {
      setServerTools(server.name, server.tools);
      note(server.name, httpStatus(e) === 403 ? t.mcpToolsManaged : errorText(e));
    } finally {
      setSaving(null);
    }
  };

  const remove = async (server: m.McpServer) => {
    if (!await askConfirm(t.removeMcpConfirm.replace("{name}", server.name))) return;
    try {
      await m.removeMcp(profile, server.name);
    } catch (e) {
      note(server.name, errorText(e));
    }
    load();
  };

  // Polls an OAuth sign-in every 2 s; a closed window or tab cancels it.
  useEffect(() => {
    if (!flow) return;
    let live = true;
    const timer = window.setInterval(async () => {
      try {
        const state = await m.mcpFlow(flow.profile, flow.id);
        if (!live) return;
        if (state.status === "approved" || state.status === "error" || state.status === "expired") {
          note(flow.server, state.status === "approved" ? t.signedIn : state.error || t.failed);
          setFlow(null);
          load();
        }
      } catch (e) {
        if (!live) return;
        note(flow.server, errorText(e));
        setFlow(null);
      }
    }, 2000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [flow, load]);
  const flowRef = useRef<{ id: string; profile: string } | null>(null);
  flowRef.current = flow;
  useEffect(() => () => void (flowRef.current && m.cancelMcpFlow(flowRef.current.profile, flowRef.current.id).catch(() => {})), []);

  const signIn = async (server: m.McpServer) => {
    // Opened now, inside the click, so a popup blocker lets it through.
    const win = window.open("about:blank", "_blank");
    note(server.name, t.signingIn);
    try {
      const started = await m.startMcpSignIn(profile, server.name);
      const url = /^https?:\/\//i.test(started.authorization_url ?? "") ? started.authorization_url! : undefined;
      if (url && win) {
        win.opener = null;
        win.location.href = url;
      } else {
        win?.close();
      }
      if (started.status === "approved") {
        note(server.name, t.signedIn);
        load();
      } else if (started.status === "error") {
        note(server.name, started.error || t.failed);
      } else {
        // Kept for a link: a blocked pop-up, or a tab closed by mistake, would leave no way to the page.
        setFlow({ server: server.name, id: started.flow_id, profile, url });
      }
    } catch (e) {
      win?.close();
      note(server.name, errorText(e));
    }
  };

  const cancelFlow = () => {
    if (!flow) return;
    m.cancelMcpFlow(flow.profile, flow.id).catch(() => {});
    note(flow.server, t.cancelled);
    setFlow(null);
  };

  return (
    <div className="tl-mgmt-stack">
      {error && <div className="tl-note tl-error">{error}</div>}
      {servers === null && !error && <Skeleton />}
      {servers && servers.length === 0 && <div className="tl-note">{t.noMcp}</div>}
      <div className="tl-mgmt-list">
        {servers?.map((server) => {
          const fromPlugin = !!server.plugin || (server.source && server.source !== "config");
          return (
            <div key={server.name} className="tl-mgmt-item">
              <div className="tl-mgmt-row">
                <div className="tl-mgmt-main">
                  <span className="tl-mgmt-name">
                    {server.name}
                    <span className="tl-tag">{server.transport}</span>
                    {server.auth && server.auth !== "none" && <span className="tl-tag">{server.auth}</span>}
                    {server.plugin && <span className="tl-tag">{server.plugin}</span>}
                  </span>
                  <span className="tl-mgmt-sub">{server.url || [server.command, ...(server.args ?? [])].filter(Boolean).join(" ")}</span>
                  <span className="tl-mgmt-links">
                    <button className="tl-inline-action" onClick={() => test(server)}>
                      {t.test}
                    </button>
                    {server.auth === "oauth" && server.transport === "http" && (
                      <button className="tl-inline-action" disabled={!!flow} onClick={() => signIn(server)}>
                        {t.signIn}
                      </button>
                    )}
                    {flow?.server === server.name && flow.url && (
                      <a className="tl-inline-action" href={flow.url} target="_blank" rel="noopener noreferrer">
                        {t.openSignInPage}
                      </a>
                    )}
                    {flow?.server === server.name && (
                      <button className="tl-inline-action" onClick={cancelFlow}>
                        {t.cancel}
                      </button>
                    )}
                    {!fromPlugin && (
                      <button className="tl-inline-action tl-danger-text" onClick={() => remove(server)}>
                        {t.remove}
                      </button>
                    )}
                  </span>
                  {notes[server.name] && <span className="tl-mgmt-hint">{notes[server.name]}</span>}
                </div>
                <Switch on={server.enabled} label={server.name} onChange={(on) => toggle(server, on)} />
              </div>
              {listed[server.name] && (
                <McpTools
                  server={server}
                  tools={listed[server.name]}
                  busy={saving === server.name}
                  onChange={(tool, on) => setTool(server, tool, on)}
                />
              )}
            </div>
          );
        })}
      </div>
      {adding ? (
        <AddMcp profile={profile} onDone={() => (setAdding(false), load())} onCancel={() => setAdding(false)} />
      ) : (
        <div>
          <button className="tl-button" onClick={() => setAdding(true)}>
            <Icon name="plus" /> {t.addMcp}
          </button>
        </div>
      )}
    </div>
  );
}

/** One switch per tool a Test listed. A tool decided by a glob in the config cannot be switched by name. */
function McpTools({
  server,
  tools,
  busy,
  onChange,
}: {
  server: m.McpServer;
  tools: { name: string; description?: string }[];
  busy: boolean;
  onChange: (tool: string, on: boolean) => void;
}) {
  const filter = m.readToolFilter(server.tools);
  return (
    <ul className="tl-mcp-tools" aria-label={t.mcpToolsOf.replace("{name}", server.name)}>
      {tools.map((tool) => {
        const pattern = m.toolPattern(filter, tool.name);
        return (
          <li key={tool.name} className="tl-mcp-tool">
            <span className="tl-mgmt-main">
              <span className="tl-mcp-tool-name">{tool.name}</span>
              {tool.description && <span className="tl-mgmt-sub">{tool.description}</span>}
              {pattern && <span className="tl-mgmt-sub">{t.mcpToolPattern.replace("{pattern}", pattern)}</span>}
            </span>
            <Switch on={m.toolOn(filter, tool.name)} disabled={busy || !!pattern} label={tool.name} onChange={(on) => onChange(tool.name, on)} />
          </li>
        );
      })}
    </ul>
  );
}

function AddMcp({ profile, onDone, onCancel }: { profile: string; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [auth, setAuth] = useState("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Uncontrolled on purpose: the token never sits in React state, and is wiped once sent.
  const token = useRef<HTMLInputElement | null>(null);

  const valid = /^[A-Za-z0-9_.-]{1,64}$/.test(name.trim()) && /^https?:\/\/\S+$/i.test(url.trim());
  const submit = async () => {
    if (!valid || busy) return;
    const secret = auth === "header" ? token.current?.value ?? "" : undefined;
    if (auth === "header" && !secret) {
      setError(t.tokenRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await m.addMcpUrl(profile, name.trim(), url.trim(), auth, secret);
      if (token.current) token.current.value = "";
      onDone();
    } catch (e) {
      // A refused token may be echoed back in the error, so it is never shown.
      setError(e instanceof m.SecretRefused ? t.keyRefused : errorText(e));
    } finally {
      if (token.current) token.current.value = "";
      setBusy(false);
    }
  };

  return (
    <div className="tl-panel">
      <div className="tl-panel-title">{t.addMcp}</div>
      <label className="tl-popover-label">{t.mcpName}</label>
      <input className="tl-field" value={name} placeholder="github" onChange={(e) => setName(e.target.value)} />
      <label className="tl-popover-label">URL</label>
      <input className="tl-field" value={url} placeholder="https://…/mcp" onChange={(e) => setUrl(e.target.value)} />
      <label className="tl-popover-label">{t.mcpAuth}</label>
      <select className="tl-field" value={auth} onChange={(e) => setAuth(e.target.value)}>
        <option value="none">{t.authNone}</option>
        <option value="oauth">OAuth</option>
        <option value="header">{t.authHeader}</option>
      </select>
      {auth === "header" && (
        <>
          <label className="tl-popover-label">{t.bearerToken}</label>
          <input ref={token} className="tl-field" type="password" autoComplete="off" spellCheck={false} />
          <div className="tl-mgmt-hint">{t.tokenHint}</div>
        </>
      )}
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={onCancel} disabled={busy}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={submit} disabled={!valid || busy}>
          {busy ? t.adding : t.add}
        </button>
      </div>
    </div>
  );
}
