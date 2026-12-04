// The host: version, gateway and platforms, disk and memory, restarting the gateway, and usage.
// Shapes: hermes-talaria docs/api/05-tasks-ops.md (status, gateway restart, analytics).
import React, { useCallback, useEffect, useRef, useState } from "./react";
import { Icon } from "./Icon";
import * as m from "./mgmt";
import { notifyPermission, requestNotify, notifyEnabled, setNotifyEnabled } from "./notify";
import { ProfilePanel, Switch } from "./ProfileDialog";
import { BotAvatar } from "./BotList";
import { botName, type Bot, type Roster } from "./bots";
import { dashboardProfile, selectedProfile } from "./sdk";
import { browserLanguage, LANGUAGE_KEY, LANGUAGES, pickedLanguage } from "./languages";
import { setThemeChoice, useTheme, themeLabel, type ThemeChoice } from "./theme";
import { Skeleton } from "./Skeleton";
import { LicencesView, appVersion } from "./Licences";
import { BrandMark } from "./BrandMark";
import { setFocusOn, useFocusMode } from "./focus";
import { t } from "./strings";
import { errorText, formatTokens } from "./util";
import { DefaultProjectRow } from "./startFolder";

const RANGES = [7, 30, 90];

export type SettingsTab = "general" | "bot" | "usage" | "advanced";
const SETTINGS_TABS: [SettingsTab, string][] = [
  ["general", t.settingsGeneral],
  ["bot", t.settingsBots],
  ["usage", t.settingsStats],
  ["advanced", t.advanced],
];

/** One window for the app, the bots and the host. */
export function SystemDialog({
  onClose,
  roster,
  initialTab = "general",
  initialBot,
  onDeleted,
}: {
  onClose: () => void;
  roster: Roster;
  initialTab?: SettingsTab;
  initialBot?: string | null;
  onDeleted: (name: string) => void;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [licences, setLicences] = useState(false);
  const [botId, setBotId] = useState(initialBot ?? selectedProfile() ?? "default");
  const managed: Bot = roster.bots?.find((b) => b.name === botId) ?? { name: botId };
  const [status, setStatus] = useState<m.HostStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(7);
  const [usage, setUsage] = useState<m.Usage | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [restart, setRestart] = useState<{ running: boolean; lines: string[]; done: string | null } | null>(null);
  const stop = useRef({ stop: false });

  const loadStatus = useCallback(() => {
    m.hostStatus()
      .then((s) => (setStatus(s), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, []);

  useEffect(() => {
    loadStatus();
    const timer = window.setInterval(() => document.visibilityState === "visible" && loadStatus(), 10_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("keydown", onKey);
      stop.current.stop = true;
    };
  }, [loadStatus, onClose]);

  useEffect(() => {
    if (tab !== "usage") return;
    setUsage(null);
    setUsageError(null);
    m.usage(days).then(setUsage).catch((e) => setUsageError(errorText(e)));
  }, [days, tab]);

  const restartGateway = async () => {
    if (!window.confirm(t.restartConfirm)) return;
    setRestart({ running: true, lines: [], done: null });
    try {
      const started = await m.restartGateway();
      const result = await m.followAction(started.name || "gateway-restart", (lines) =>
        setRestart((r) => (r ? { ...r, lines } : r)),
        stop.current,
      );
      const done = result === null ? t.actionEnded : result.exit_code === 0 ? t.actionOk : `${t.actionFailed} (${result.exit_code})`;
      setRestart((r) => (r ? { ...r, running: false, done } : r));
    } catch (e) {
      setRestart((r) => ({ lines: r?.lines ?? [], running: false, done: errorText(e) }));
    }
    loadStatus();
  };

  const platforms = Object.entries(status?.gateway_platforms ?? {});
  const totals = usage?.totals;
  const daily = fillDays(usage?.daily ?? [], days);
  const peak = Math.max(1, ...daily.map((d) => d.input_tokens + d.output_tokens));
  const cost = (n?: number) => (n ? `$${n.toFixed(n < 1 ? 3 : 2)}` : "–");

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tl-modal tl-modal-wide" role="dialog" aria-label={t.system}>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">{t.system}</span>
          <button className="tl-mgmt-close" aria-label={t.close} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="tl-tabs tl-mgmt-tabs" role="tablist">
          {SETTINGS_TABS.map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "tl-tab-on" : ""} onClick={() => (setTab(key), setLicences(false))}>
              {label}
            </button>
          ))}
        </div>
        {tab === "bot" ? (
          <>
            <div className="tl-bot-picker">
              <BotAvatar bot={managed} avatars={roster.avatars} size={28} />
              <select className="tl-field" value={botId} onChange={(e) => setBotId(e.target.value)} aria-label={t.viewBots}>
                {!(roster.bots ?? []).some((b) => b.name === botId) && <option value={botId}>{botId}</option>}
                {(roster.bots ?? []).map((b) => (
                  <option key={b.name} value={b.name}>
                    {botName(b)}
                  </option>
                ))}
              </select>
            </div>
            <ProfilePanel
              key={botId}
              bot={managed}
              roster={roster}
              onDeleted={(name) => {
                onDeleted(name);
                setBotId("default");
              }}
            />
          </>
        ) : (
          <div className="tl-mgmt-body">
            <div className="tl-mgmt-stack">
              {tab === "general" &&
                (licences ? (
                  <LicencesView onBack={() => setLicences(false)} />
                ) : (
                  <>
                    <AppearancePanel />
                    <InterfacePanel />
                    <section className="tl-panel">
                      <DefaultProjectRow />
                    </section>
                    <NotificationsPanel />
                    <AboutPanel onLicences={() => setLicences(true)} />
                  </>
                ))}
              {tab === "usage" && (
                <>
            <section className="tl-panel">
              <div className="tl-panel-title">
                {t.usage}
                <span className="tl-segments tl-soul-mode">
                  {RANGES.map((n) => (
                    <button key={n} className={days === n ? "tl-segment-on" : ""} onClick={() => setDays(n)}>
                      {t.lastDays.replace("{n}", String(n))}
                    </button>
                  ))}
                </span>
              </div>
              {usageError && <div className="tl-note tl-error">{usageError}</div>}
              {!usage && !usageError && <Skeleton kind="stats" />}
              {usage && (
                <>
                  <div className="tl-stat-grid">
                    <Stat label={t.inputTokens} value={formatTokens(totals?.total_input ?? 0)} />
                    <Stat label={t.outputTokens} value={formatTokens(totals?.total_output ?? 0)} />
                    <Stat label={t.cacheRead} value={formatTokens(totals?.total_cache_read ?? 0)} />
                    <Stat label={t.sessionsCount} value={String(totals?.total_sessions ?? 0)} sub={`${t.apiCalls} ${totals?.total_api_calls ?? 0}`} />
                    <Stat label={t.cost} value={cost(totals?.total_actual_cost || totals?.total_estimated_cost)} sub={totals?.total_actual_cost ? undefined : t.estimated} />
                  </div>
                  {daily.length > 0 ? (
                    <div className="tl-bars" role="img" aria-label={t.usage}>
                      {daily.map((d) => {
                        const total = d.input_tokens + d.output_tokens;
                        return (
                          <div key={d.day} className="tl-bar" title={`${d.day} · ${formatTokens(total)} · ${d.sessions} ${t.sessionsCount}`}>
                            <div className="tl-bar-fill" style={{ height: total ? `${Math.max(2, (total / peak) * 100)}%` : 0 }} />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="tl-note">{t.noUsage}</div>
                  )}
                  {daily.length > 0 && (
                    <div className="tl-bars-axis">
                      <span>{daily[0].day}</span>
                      <span>{daily[daily.length - 1].day}</span>
                    </div>
                  )}
                  {usage.by_model.length > 0 && (
                    <table className="tl-table">
                      <thead>
                        <tr>
                          <th>{t.model}</th>
                          <th>{t.inputTokens}</th>
                          <th>{t.outputTokens}</th>
                          <th>{t.sessionsCount}</th>
                          <th>{t.cost}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usage.by_model.map((row) => (
                          <tr key={row.model}>
                            <td>{row.model}</td>
                            <td>{formatTokens(row.input_tokens)}</td>
                            <td>{formatTokens(row.output_tokens)}</td>
                            <td>{row.sessions}</td>
                            <td>{cost(row.estimated_cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </section>
                </>
              )}
              {tab === "advanced" && (
                <>
            {error && <div className="tl-note tl-error">{error}</div>}
            {!status && !error && <Skeleton />}
            {status && (
              <section className="tl-panel">
                <div className="tl-stat-grid">
                  <Stat label={t.version} value={status.version ?? "–"} sub={status.release_date} />
                  <Stat
                    label={t.gateway}
                    value={status.gateway_running ? t.gatewayRunning : t.gatewayStopped}
                    sub={[status.gateway_state, status.gateway_mode].filter(Boolean).join(" · ")}
                    tone={status.gateway_running ? "ok" : "bad"}
                  />
                  <Stat label={t.activeSessions} value={String(status.active_sessions ?? 0)} sub={status.active_agents ? `${t.agents} ${status.active_agents}` : undefined} />
                  {status.disk && (
                    <Stat
                      label={t.disk}
                      value={status.disk.used_percent !== undefined ? `${Math.round(status.disk.used_percent)}%` : "–"}
                      sub={status.disk.free_mb !== undefined ? `${t.free} ${gb(status.disk.free_mb)}` : undefined}
                      tone={status.disk.pressure && status.disk.pressure !== "ok" ? "bad" : undefined}
                    />
                  )}
                  {status.memory && (
                    <Stat
                      label={t.memory}
                      value={status.memory.gateway_rss_mb !== undefined ? `${Math.round(status.memory.gateway_rss_mb)} MB` : "–"}
                      sub={status.memory.system_available_mb !== undefined ? `${t.free} ${gb(status.memory.system_available_mb)}` : undefined}
                      tone={status.memory.pressure && status.memory.pressure !== "ok" ? "bad" : undefined}
                    />
                  )}
                </div>
                {platforms.length > 0 && (
                  <>
                    <div className="tl-popover-label">{t.platforms}</div>
                    <div className="tl-model-facts">
                      {platforms.map(([name, p]) => (
                        <span key={name} className={`tl-tag ${p.needs_attention || p.error_message ? "tl-tag-warn" : ""}`} title={p.error_message ?? ""}>
                          {name} · {p.state ?? "?"}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                <div className="tl-panel-actions">
                  <span className="tl-mgmt-hint">{t.restartHint}</span>
                  <button className="tl-button" disabled={restart?.running} onClick={restartGateway}>
                    {restart?.running ? t.restarting : t.restartGateway}
                  </button>
                </div>
                {restart && (restart.done || restart.lines.length > 0) && (
                  <div className="tl-action-log">
                    {restart.done && <div className="tl-action-done">{restart.done}</div>}
                    {restart.lines.length > 0 && <pre>{restart.lines.join("\n")}</pre>}
                  </div>
                )}
              </section>
            )}

                  <PluginsPanel roster={roster} />
                  <ShortcutsPanel />
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "bad" }) {
  return (
    <div className="tl-stat">
      <div className="tl-stat-label">{label}</div>
      <div className={`tl-stat-value ${tone ? `tl-tone-${tone}` : ""}`}>{value}</div>
      {sub && <div className="tl-stat-sub">{sub}</div>}
    </div>
  );
}

const gb = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

/** One bar per calendar day of the range, so a quiet day shows as a gap rather than vanishing. */
function fillDays(rows: m.UsageDay[], days: number): m.UsageDay[] {
  if (!rows.length) return rows;
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: m.UsageDay[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push(byDay.get(key) ?? { day: key, input_tokens: 0, output_tokens: 0, sessions: 0, api_calls: 0 });
  }
  // Rows outside the local calendar (a server in another time zone) are kept rather than dropped.
  const missing = rows.filter((r) => !out.some((o) => o.day === r.day));
  return missing.length ? rows : out;
}

/** The plugin calls take no profile: they act on the dashboard's own, which can differ from the bot picked in Talaria. */
function pluginsHint(roster: Roster): string {
  const dashboard = dashboardProfile();
  const picked = selectedProfile();
  if (!dashboard || !picked || dashboard === picked) return t.pluginsHint;
  const label = (name: string) => {
    const bot = roster.bots?.find((b) => b.name === name);
    return bot ? botName(bot) : name;
  };
  return t.pluginsHintOther.replace("{dashboard}", label(dashboard)).replace("{bot}", label(picked));
}

function PluginsPanel({ roster }: { roster: Roster }) {
  const [list, setList] = useState<m.Plugin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    m.plugins()
      .then((r) => (setList(r), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, []);
  useEffect(load, [load]);

  const toggle = async (plugin: m.Plugin, enabled: boolean) => {
    // Enabling runs the plugin's code inside the server at once.
    if (enabled && !window.confirm(t.enablePluginConfirm.replace("{name}", plugin.name))) return;
    setBusy(plugin.name);
    try {
      await m.setPluginEnabled(plugin.name, enabled);
      setNotes((n) => ({ ...n, [plugin.name]: enabled ? t.pluginEnabled : t.pluginDisabled }));
    } catch (e) {
      setNotes((n) => ({ ...n, [plugin.name]: errorText(e) }));
    } finally {
      setBusy(null);
    }
    load();
  };

  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.plugins}</div>
      <div className="tl-mgmt-hint">{pluginsHint(roster)}</div>
      {error && <div className="tl-note tl-error">{error}</div>}
      {!list && !error && <Skeleton />}
      <div className="tl-mgmt-list tl-key-list">
        {list?.map((plugin, index) => (
          <div key={`${plugin.source ?? ""}:${plugin.name}:${index}`} className="tl-mgmt-item">
            <div className="tl-mgmt-row">
              <div className="tl-mgmt-main">
                <span className="tl-mgmt-name">
                  {plugin.name}
                  {plugin.version && <span className="tl-tag">{plugin.version}</span>}
                  {plugin.source && <span className="tl-tag">{plugin.source}</span>}
                  {plugin.runtime_status === "inactive" && <span className="tl-tag tl-tag-warn">{t.pluginInactive}</span>}
                </span>
                {plugin.description && <span className="tl-mgmt-sub">{plugin.description}</span>}
                {notes[plugin.name] && <span className="tl-mgmt-hint">{notes[plugin.name]}</span>}
              </div>
              <Switch
                on={plugin.runtime_status === "enabled"}
                disabled={busy === plugin.name}
                label={plugin.name}
                onChange={(on) => toggle(plugin, on)}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function InterfacePanel() {
  const focus = useFocusMode();
  return (
    <section className="tl-panel">
      <div className="tl-mgmt-row tl-row-flat">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.interfaceMode}</span>
          <span className="tl-mgmt-sub">{focus ? t.focusModeHint : t.fullModeHint}</span>
        </div>
        <span className="tl-segments tl-theme-segments">
          <button className={focus ? "" : "tl-segment-on"} onClick={() => setFocusOn(false)}>
            {t.fullMode}
          </button>
          <button className={focus ? "tl-segment-on" : ""} onClick={() => setFocusOn(true)}>
            {t.focusMode}
          </button>
        </span>
      </div>
    </section>
  );
}

function AboutPanel({ onLicences }: { onLicences: () => void }) {
  return (
    <section className="tl-panel">
      <div className="tl-panel-title">
        {t.about}
        <span className="tl-mgmt-sub tl-about-version">
          <BrandMark size={16} />
          Talaria {appVersion}
        </span>
      </div>
      <button className="tl-mgmt-row tl-row-flat tl-row-link" onClick={onLicences}>
        <span className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.licences}</span>
        </span>
        <Icon name="caret-right" />
      </button>
    </section>
  );
}

function NotificationsPanel() {
  const [permission, setPermission] = useState(notifyPermission());
  const [on, setOn] = useState(notifyEnabled());
  const change = async (want: boolean) => {
    if (want && permission !== "granted") {
      const answer = await requestNotify();
      setPermission(answer);
      if (answer !== "granted") return;
    }
    setNotifyEnabled(want);
    setOn(want);
  };
  return (
    <section className="tl-panel">
      <div className="tl-mgmt-row">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.notifications}</span>
          <span className="tl-mgmt-sub">
            {permission === "unsupported" ? t.notifyUnsupported : permission === "denied" ? t.notifyDenied : t.notifyHint}
          </span>
        </div>
        <Switch
          on={on && permission === "granted"}
          disabled={permission === "unsupported" || permission === "denied"}
          label={t.notifications}
          onChange={change}
        />
      </div>
    </section>
  );
}

function ShortcutsPanel() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  const rows: [string, string][] = [
    [`${mod}${mod === "⌘" ? "⇧" : "Shift+"}O`, t.shortcutNewChat],
    [`${mod}K`, t.shortcutSearch],
    ["Alt+1 … 5", t.shortcutTabs],
    ["Enter / Shift+Enter", t.shortcutSend],
    ["Esc", t.shortcutClose],
  ];
  return (
    <section className="tl-panel">
      <div className="tl-panel-title">{t.shortcuts}</div>
      <dl className="tl-shortcuts">
        {rows.map(([keys, what]) => (
          <React.Fragment key={keys}>
            <dt>
              <kbd>{keys}</kbd>
            </dt>
            <dd>{what}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}

function AppearancePanel() {
  const { choice } = useTheme();
  const choices: ThemeChoice[] = ["system", "light", "dark"];
  return (
    <section className="tl-panel">
      <div className="tl-mgmt-row tl-row-flat">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.appearance}</span>
        </div>
        <span className="tl-segments tl-theme-segments">
          {choices.map((c) => (
            <button key={c} className={choice === c ? "tl-segment-on" : ""} onClick={() => setThemeChoice(c)}>
              {themeLabel(c)}
            </button>
          ))}
        </span>
      </div>
      <LanguageRow />
    </section>
  );
}

/** The UI language: the browser's unless one is picked. Changing it reloads the page. */
function LanguageRow() {
  const picked = pickedLanguage();
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  const fromBrowser = LANGUAGES.find((l) => l.code === browserLanguage(languages))?.name ?? "English";
  return (
    <div className="tl-mgmt-row tl-row-flat">
      <div className="tl-mgmt-main">
        <span className="tl-mgmt-name">{t.language}</span>
      </div>
      <select
        className="tl-field tl-language"
        aria-label={t.language}
        value={picked ?? ""}
        onChange={(e) => {
          try {
            if (e.target.value) localStorage.setItem(LANGUAGE_KEY, e.target.value);
            else localStorage.removeItem(LANGUAGE_KEY);
          } catch {
            return;
          }
          window.location.reload();
        }}
      >
        <option value="">{t.languageBrowser.replace("{name}", fromBrowser)}</option>
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </div>
  );
}
