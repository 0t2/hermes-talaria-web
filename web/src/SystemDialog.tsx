import { askConfirm } from "./question";
import { useConnected } from "./connection";
// The host: version, gateway and platforms, disk and memory, restarting the gateway, and usage.
// Shapes: hermes-talaria docs/api/05-tasks-ops.md (status, gateway restart, analytics).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "./react";
import { Icon } from "./Icon";
import { setTrusted, trustedDomains } from "./trustedLinks";
import * as m from "./mgmt";
import { notifyPermission, requestNotify, notifyEnabled, setNotifyEnabled } from "./notify";
import { ProfilePanel, Switch, type BotTab } from "./ProfileDialog";
import { MenuEditor } from "./MainMenu";
import { ProfileSwitch } from "./ProfileSwitch";
import { BotAvatar } from "./BotList";
import { botName, type Bot, type Roster } from "./bots";
import { dashboardProfile, selectedProfile } from "./sdk";
import { browserLanguage, currentLanguage, LANGUAGE_KEY, LANGUAGES, pickedLanguage } from "./languages";
import { setThemeChoice, useTheme, themeLabel, type ThemeChoice } from "./theme";
import { setTextSize, TEXT_SIZES, textSizeLabel, useTextSize } from "./textSize";
import { cssString, FONT_NAME_MAX, fontName, googleFamilyOf, setFontChoice, useFontChoice } from "./fontChoice";
import {
  allLocalFonts,
  applyFontPick,
  canListLocalFonts,
  deviceFontsFor,
  devicePick,
  fontPickOf,
  googleGroups,
  googlePick,
  isGooglePick,
  PICK_GOOGLE_OTHER,
  PICK_OTHER,
  scriptOf,
} from "./fontList";
import { useGoogleFontState } from "./googleFont";
import { Skeleton } from "./Skeleton";
import { LicencesView, appVersion } from "./Licences";
import { BrandMark } from "./BrandMark";
import { bugReportUrl } from "./bugReport";
import { setFocusOn, useFocusMode } from "./focus";
import { t } from "./strings";
import { errorText, formatTokens } from "./util";
import { DefaultProjectRow } from "./startFolder";
import { useDialog } from "./dialog";
import { gateway } from "./useChat";

const RANGES = [7, 30, 90];

export type SettingsTab = "general" | "bot" | "usage" | "advanced";
/** Built when drawn: the labels are in the language picked by then. */
const settingsTabs = (): [SettingsTab, string][] => [
  ["general", t.settingsGeneral],
  ["bot", t.settingsBots],
  ["usage", t.settingsStats],
  ["advanced", t.advanced],
];

/** One window for the app, the bots and the host. */
export function SystemDialog({
  onDefault, dashboardHref,
  onNewBot,
  onClose,
  roster,
  initialTab = "general",
  initialBot,
  initialSection,
  credentials,
  onDeleted,
}: {
  onDefault: (name: string) => void;
  dashboardHref: string;
  onNewBot: () => void;
  onClose: () => void;
  roster: Roster;
  initialTab?: SettingsTab;
  initialBot?: string | null;
  initialSection?: BotTab;
  credentials?: boolean;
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
    return () => window.clearInterval(timer);
  }, [loadStatus]);

  // Following a restart ends only when the window closes: `onClose` is a new function on every
  // draw of the page behind, and an effect that depended on it would end the follow at once.
  useEffect(() => {
    const following = stop.current;
    following.stop = false;
    return () => void (following.stop = true);
  }, []);

  // Escape in a field only leaves the field: the forms here are long, and a slip would lose them.
  const connected = useConnected();
  const dialog = useDialog(onClose, { guardFields: true });

  useEffect(() => {
    if (tab !== "usage") return;
    // A slower answer for the range picked before must not replace this one's.
    let live = true;
    setUsage(null);
    setUsageError(null);
    m.usage(days)
      .then((reply) => live && setUsage(reply))
      .catch((e) => live && setUsageError(errorText(e)));
    return () => void (live = false);
  }, [days, tab]);

  const restartGateway = async () => {
    if (!await askConfirm(t.restartConfirm)) return;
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
  const daily = m.fillDays(usage?.daily ?? [], days);
  const peak = Math.max(1, ...daily.map((d) => d.input_tokens + d.output_tokens));
  const cost = (n?: number) => (n ? `$${n.toFixed(n < 1 ? 3 : 2)}` : "–");

  return (
    <div className="tl-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} className="tl-modal tl-modal-wide" role="dialog" aria-modal="true" aria-label={t.system}>
        <div className="tl-mgmt-head">
          <span className="tl-modal-title">{t.system}</span>
          <button className="tl-mgmt-close" aria-label={t.close} title={t.close} onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="tl-tabs tl-mgmt-tabs" role="tablist">
          {settingsTabs().map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "tl-tab-on" : ""} onClick={() => (setTab(key), setLicences(false))}>
              {label}
            </button>
          ))}
        </div>
        {tab === "bot" ? (
          <>
            <div className="tl-bot-picker">
              <span className="tl-scope">{t.work_scope}</span>
              <BotAvatar bot={managed} avatars={roster.avatars} size={28} />
              <select className="tl-field" value={botId} onChange={(e) => setBotId(e.target.value)} aria-label={t.viewBots}>
                {!(roster.bots ?? []).some((b) => b.name === botId) && <option value={botId}>{botId}</option>}
                {(roster.bots ?? []).map((b) => (
                  <option key={b.name} value={b.name}>
                    {botName(b)}
                  </option>
                ))}
              </select>
              <button className="tl-head-icon" aria-label={t.newBot} title={t.newBot} disabled={!connected}
                onClick={onNewBot}><Icon name="plus" /></button>
            </div>
            <ProfilePanel
              key={botId}
              initialTab={initialSection}
              credentials={credentials}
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
                    <div className="tl-scope">{t.work_browser}</div>
                    <section className="tl-panel">
                      <ProfileSwitch roster={roster} profile={selectedProfile() ?? "default"} label={t.defaultAgent} onPick={onDefault} />
                      <a className="tl-profile-dashboard" href={dashboardHref}><Icon name="arrow-left" /> {t.dashboard}</a>
                    </section>
                    <AppearancePanel />
                    <InterfacePanel />
                    <MenuEditor />
                    <NotificationsPanel />
                    <TrustedDomainsPanel />
                    <div className="tl-scope">{t.work_scope} · {selectedProfile() ?? "default"}</div>
                    <section className="tl-panel">
                      <DefaultProjectRow />
                    </section>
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
            <div className="tl-scope">{t.work_host}</div>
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
                  <div className="tl-scope">{t.work_browser}</div>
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

/** The plugin calls take no profile: they act on the gateway's own, which can differ from the bot picked in Talaria. */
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
  const [rows, setRows] = useState<m.PluginRow[]>([]);
  const saves = useRef(0);

  const load = useCallback(() => {
    m.plugins()
      .then(async (r) => {
        setList(r);
        setError(null);
        let before: number, read: m.PluginRow[];
        // A list read while a setting was saved may still hold its old value.
        do {
          before = saves.current;
          read = await m.pluginRows(gateway);
        } while (before !== saves.current);
        setRows(read);
      })
      .catch((e) => setError(errorText(e)));
  }, []);
  useEffect(load, [load]);

  const toggle = async (plugin: m.Plugin, enabled: boolean) => {
    // Enabling runs the plugin's code inside the server at once.
    if (enabled && !await askConfirm(t.enablePluginConfirm.replace("{name}", plugin.name))) return;
    setBusy(plugin.name);
    try {
      const reply = await m.setPluginEnabled(plugin.name, enabled);
      setNotes((n) => ({ ...n, [plugin.name]: m.pluginNote(enabled, reply) }));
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
            {m.pluginSwitches(plugin, rows).map((setting) => (
              <PluginSetting
                key={setting.key}
                setting={setting}
                onSaved={(saved) => {
                  saves.current++;
                  setRows((r) => m.withPluginSwitch(r, saved));
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function PluginSetting({ setting, onSaved }: { setting: m.PluginSwitch; onSaved: (saved: m.PluginSwitch) => void }) {
  const [writing, setWriting] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="tl-mgmt-row tl-plugin-setting">
      <div className="tl-mgmt-main">
        <span className="tl-mgmt-name">{setting.label}</span>
        {setting.description && <span className="tl-mgmt-sub">{setting.description}</span>}
        {error && <span className="tl-mgmt-hint" role="alert">{error}</span>}
      </div>
      <Switch
        on={writing ?? setting.on}
        disabled={writing !== null}
        label={setting.label}
        onChange={(on) => {
          setError(null);
          m.setPluginSwitch(gateway, setting, on, setWriting, onSaved).catch((e) => setError(errorText(e)));
        }}
      />
    </div>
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
      <a className="tl-mgmt-row tl-row-flat tl-row-link tl-link" href={bugReportUrl(appVersion)} target="_blank" rel="noopener noreferrer">
        <span className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.reportBug}</span>
        </span>
        <Icon name="arrow-square-out" />
      </a>
      <button className="tl-mgmt-row tl-row-flat tl-row-link" onClick={onLicences}>
        <span className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.licences}</span>
        </span>
        <Icon name="caret-right" />
      </button>
    </section>
  );
}

function TrustedDomainsPanel() {
  const [hosts, setHosts] = useState(trustedDomains);
  useEffect(() => {
    const refresh = () => setHosts(trustedDomains());
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  return (
    <section className="tl-panel">
      <div className="tl-mgmt-row">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.trustedDomains}</span>
          <span className="tl-mgmt-sub">{t.trustedDomainsHint}</span>
        </div>
      </div>
      {hosts.map((host) => (
        <div className="tl-mgmt-row" key={host}>
          <bdi className="tl-mgmt-main tl-link-host">{host}</bdi>
          <button className="tl-button" onClick={() => {
            setTrusted(host, false);
            setHosts(trustedDomains());
          }}>{t.remove}</button>
        </div>
      ))}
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
    [`${mod}K`, t.work_search],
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
  const size = useTextSize();
  const choices: ThemeChoice[] = ["system", "light", "dark"];
  return (
    <section className="tl-panel">
      <div className="tl-mgmt-row tl-row-flat">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.appearance}</span>
        </div>
        <span className="tl-segments tl-theme-segments" role="group" aria-label={t.appearance}>
          {choices.map((c) => (
            <button key={c} className={choice === c ? "tl-segment-on" : ""} aria-pressed={choice === c} onClick={() => setThemeChoice(c)}>
              {themeLabel(c)}
            </button>
          ))}
        </span>
      </div>
      <div className="tl-mgmt-row tl-row-flat">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.textSize}</span>
        </div>
        <span className="tl-segments tl-theme-segments" role="group" aria-label={t.textSize}>
          {TEXT_SIZES.map((s) => (
            <button key={s} className={size === s ? "tl-segment-on" : ""} aria-pressed={size === s} onClick={() => setTextSize(s)}>
              {textSizeLabel(s)}
            </button>
          ))}
        </span>
      </div>
      <FontRows />
      <LanguageRow />
    </section>
  );
}

const GOOGLE_FONTS = "Google Fonts";
/** The menu's entry that asks the browser for every installed font. It is an action, never a choice. */
const PICK_ALL_LOCAL = "all-local";

/**
 * The font, as one menu: the three presets, the fonts found on this device, families from Google
 * Fonts, and two entries that open a field for a name the menu does not list. An entry shows in its
 * own face where the browser draws a menu's entries itself.
 *
 * Nothing is asked of Google until the reader turns on the switch under the menu, whose notice says
 * what that means. Picking a Google family while it is off changes nothing: the menu keeps the pick,
 * a line says the switch has to be on, and turning the switch on is the reader's own step.
 */
function FontRows() {
  const choice = useFontChoice();
  const google = useGoogleFontState();
  const own = scriptOf(currentLanguage());
  // Every installed font, once the reader asked the browser for the list. Not kept after the page.
  const [local, setLocal] = useState<string[] | null>(null);
  const [canList, setCanList] = useState(canListLocalFonts);
  // A pick the stored choice cannot say by itself: a field that is open before a name is typed, or
  // a Google entry picked while the switch is off.
  const [open, setOpen] = useState<string | null>(null);
  const device = useMemo(() => local ?? deviceFontsFor(own), [local, own]);

  const waiting = open && isGooglePick(open) && !choice.google ? open : null;
  let value = fontPickOf(choice, device);
  if (waiting) value = waiting;
  else if (open === PICK_OTHER && choice.face === "custom" && !googleFamilyOf(choice)) value = PICK_OTHER;
  else if (open === PICK_GOOGLE_OTHER && choice.google) value = PICK_GOOGLE_OTHER;

  const pick = async (picked: string) => {
    if (picked === PICK_ALL_LOCAL) {
      // The browser asks the reader itself. A "no", or a browser that refuses, takes the entry away.
      const names = await allLocalFonts();
      if (names) setLocal(names);
      else setCanList(false);
      return;
    }
    const next = applyFontPick(choice, picked);
    setOpen(picked === PICK_OTHER || picked === PICK_GOOGLE_OTHER || !next ? picked : null);
    if (next && next !== choice) setFontChoice(next);
  };
  const turnGoogle = (on: boolean) => {
    // Turned on with a Google entry waiting: that entry is what the reader turned it on for.
    const allowed = { ...choice, google: on };
    setFontChoice((on && waiting && applyFontPick(allowed, waiting)) || allowed);
    // The field for an installed font's name stays open; a Google entry that was waiting is settled.
    setOpen(on && waiting === PICK_GOOGLE_OTHER ? PICK_GOOGLE_OTHER : open === PICK_OTHER ? open : null);
  };

  const asked = !waiting ? "" : waiting === PICK_GOOGLE_OTHER ? t.fontGoogleTurnOnOther : t.fontGoogleTurnOn.replace("{font}", waiting.slice("google:".length));
  const failed = google === "failed" ? t.fontGoogleFailed : "";
  const loaded = google === "loaded" ? googleFamilyOf(choice) : null;
  return (
    <>
      <div className="tl-mgmt-row tl-row-flat">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.font}</span>
        </div>
        <select className="tl-field tl-font-select" aria-label={t.font} value={value} onChange={(e) => void pick(e.target.value)}>
          <option value="system" style={{ fontFamily: "var(--tl-font-system)" }}>
            {t.fontSystem}
          </option>
          <option value="serif" style={{ fontFamily: "var(--tl-font-serif), var(--tl-font-system)" }}>
            {t.fontSerif}
          </option>
          <option value="mono" style={{ fontFamily: "var(--tl-font-mono)" }}>
            {t.fontMono}
          </option>
          {(device.length > 0 || canList) && (
            <optgroup label={t.fontGroupDevice}>
              {device.map((name) => (
                <option key={name} value={devicePick(name)} style={{ fontFamily: `${cssString(name)}, var(--tl-font-system)` }}>
                  {name}
                </option>
              ))}
              {canList && !local && <option value={PICK_ALL_LOCAL}>{t.fontAllLocal}</option>}
            </optgroup>
          )}
          {googleGroups(own).map((group) => (
            <optgroup key={group.label} label={group.label ? `${GOOGLE_FONTS} · ${group.label}` : GOOGLE_FONTS}>
              {group.families.map((family) => (
                // Not in its own face unless it is the one loaded: showing the others would mean asking Google for them.
                <option key={family} value={googlePick(family)} style={{ fontFamily: family === loaded ? `${cssString(family)}, var(--tl-font-system)` : "var(--tl-font-system)" }}>
                  {family}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={PICK_OTHER} style={{ fontFamily: "var(--tl-font-system)" }}>
            {t.fontOther}
          </option>
          <option value={PICK_GOOGLE_OTHER} style={{ fontFamily: "var(--tl-font-system)" }}>
            {t.fontGoogleOther}
          </option>
        </select>
      </div>
      {value === PICK_OTHER && (
        <FontNameField label={t.fontCustomName} hint={t.fontCustomHint} example="LXGW WenKai" value={choice.custom} onCommit={(custom) => setFontChoice({ ...choice, custom })} />
      )}
      {asked && (
        <div className="tl-font-name">
          <span className="tl-mgmt-sub tl-font-say">{asked}</span>
        </div>
      )}
      <div className="tl-mgmt-row tl-row-flat tl-font-google">
        <div className="tl-mgmt-main">
          <span className="tl-mgmt-name">{t.fontGoogle}</span>
          <span className="tl-mgmt-sub">{t.fontGoogleNotice}</span>
        </div>
        <Switch on={choice.google} label={t.fontGoogle} onChange={turnGoogle} />
      </div>
      {value === PICK_GOOGLE_OTHER && choice.google && (
        <FontNameField
          label={t.fontGoogleFamily}
          hint={t.fontGoogleHint}
          example="Noto Serif TC"
          value={choice.googleFamily}
          onCommit={(googleFamily) => setFontChoice({ ...choice, googleFamily })}
        />
      )}
      {failed && (
        <div className="tl-font-name">
          <span className="tl-mgmt-sub tl-font-say">{failed}</span>
        </div>
      )}
      {/* Said to a screen reader when it appears: the switch is wanted, or the font did not load. */}
      <span className="tl-sr" role="status">
        {asked || failed}
      </span>
    </>
  );
}

/**
 * A font's name, taken when the field is left or Enter is pressed, so a half-typed name is never
 * used (or asked of Google). A name with anything but letters, digits, spaces, hyphens, apostrophes
 * and periods is not taken, and the line under the field says why.
 */
function FontNameField({ label, hint, example, value, onCommit }: { label: string; hint: string; example: string; value: string; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  // The stored name changed elsewhere (another tab): show that one.
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (!draft.trim()) {
      setInvalid(false);
      if (value) onCommit("");
      return;
    }
    const name = fontName(draft);
    setInvalid(!name);
    if (name && name !== value) onCommit(name);
    if (name) setDraft(name);
  };
  return (
    <div className="tl-font-name">
      <input
        className="tl-field"
        aria-label={label}
        aria-invalid={invalid}
        placeholder={example}
        maxLength={FONT_NAME_MAX * 2}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        value={draft}
        onChange={(e) => (setDraft(e.target.value), setInvalid(false))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {invalid ? (
        <span className="tl-mgmt-sub tl-danger-text" role="alert">
          {t.fontNameInvalid}
        </span>
      ) : (
        <span className="tl-mgmt-sub">{hint}</span>
      )}
    </div>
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
