import { NoticePanel, inboxDay, type InboxControls, type NoticeTarget } from "./Notices";
import { askConfirm } from "./question";
import { watchPageRefresh } from "./pageRefresh";
import { useConnected, useListRecovery } from "./connection";
import React, { useCallback, useEffect, useState } from "./react";
import { botName, type Roster } from "./bots";
import { BotAvatar } from "./BotList";
import type { Notices } from "./noticeFeed";
import { reportJob } from "./workspace";
import { sourceName } from "./ChatList";
import { Icon } from "./Icon";
import { JobTemplates } from "./JobTemplates";
import { deliverLabel, describeSchedule, jobStateLabel, lastStatusLabel, runPreview, scheduleZone } from "./jobText";
import { modelChoices, type ProviderModels } from "./mgmt";
import { NewEntries, NewEntry } from "./NewEntry";
import { selectedProfile } from "./sdk";
import { gateway } from "./useChat";
import {
  createJob,
  deleteJob,
  deliveryTargets,
  jobAction, jobIsRunning,
  jobRuns,
  listJobs,
  updateJob,
  type CronJob,
  type CronRun,
  type JobFields,
} from "./ops";
import { Skeleton } from "./Skeleton";
import { INBOX_MAX, listInbox, markInbox, readReport, type InboxEntry, type InboxPage } from "./inbox";
import { INBOX_PAGE, inboxUnread, refreshInbox, useInbox } from "./inboxWatch";
import { Markdown } from "./MarkdownView";
import { t } from "./strings";
import { errorText, relativeTime, shortDateTime, toSeconds, language } from "./util";

interface Props {
  pane: Pane;
  roster: Roster;
  notices: Notices;
  limit: number;
  setLimit: React.Dispatch<React.SetStateAction<number>>;
  onShowJob: (target: JobJump) => void;
  profile: string;
  head: React.ReactNode;
  onDetail: (open: boolean) => void;
  /** Opens an agent run as a chat. */
  onOpenRun: (sessionId: string, profile?: string) => void;
  /** A report to show in the inbox (its notification was clicked); `onReportOpened` once it is shown. */
  jump?: JobJump | null;
  onJumped?: () => void;
  openReport?: NoticeTarget | null;
  controls?: InboxControls;
  conversation?: React.ReactNode;
  onReportOpened?: () => void;
}

/** The browser's own clock, to tell when a job's times are another zone's. */
const localClock = {
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
  offset: (ms: number) => -new Date(ms).getTimezoneOffset(),
};

/** A job's schedule in words; null when its shape is not one jobText knows, and Hermes's own line is shown. */
const scheduleWords = (job: CronJob) =>
  describeSchedule(job.schedule, { words: t, locale: language, when: shortDateTime, zone: scheduleZone(job, localClock) });

/** A thinking level as the model menu names it; one this app has no word for as written. */
const effortLabel = (level: string) => String(t[`level_${level}` as keyof typeof t] ?? level);

export type JobJump = { kind: "job"; id: string; profile?: string; note?: string } | { kind: "new" } | { kind: "inbox" | "jobs" };
type Selection = Exclude<JobJump, { kind: "inbox" | "jobs" }> | { kind: "template" } | { kind: "report"; id: string; owner: string } | null;
type Pane = "jobs" | "inbox";

function ReportProfile({ profile }: { profile: string }) {
  return <bdi className="tl-badge tl-report-profile" title={profile}>@{profile}</bdi>;
}

export function JobsView({ controls, conversation, pane, roster, notices, limit, setLimit, onShowJob, profile, head, onDetail, onOpenRun, jump, onJumped, openReport, onReportOpened }: Props) {
  const [jobs, setJobs] = useState<CronJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [filter, setFilter] = useState("");
  const selected = selection?.kind === "report" ? selection : null;
  const jobOwner = selected?.owner ?? profile;
  const bots = new Map(roster.bots?.map(bot => [bot.name, bot]));
  const names = [...new Set([profile, ...bots.keys()])];
  const active = names.includes(filter) ? filter : "";
  // Reuse the notification feed for the default agent. Browsing another inbox must not
  // redirect background notifications or share read state between identically named runs.
  const shared = profile === (selectedProfile() ?? "default");
  const feed = useInbox(shared ? limit : INBOX_PAGE);
  const [other, setOther] = useState<{ page: InboxPage | null; error: string | null }>({ page: null, error: null });
  const { page: inbox, error: readError } = shared ? feed : other;
  const request = React.useRef(0);
  const reloadInbox = useCallback(async () => {
    if (shared) return refreshInbox();
    const id = ++request.current;
    try {
      const page = await listInbox(limit, profile);
      if (request.current === id) setOther({ page, error: null });
    } catch (e) {
      if (request.current === id) setOther(old => ({ ...old, error: errorText(e) }));
    }
  }, [shared, limit, profile]);
  const [markError, setMarkError] = useState<string | null>(null);
  const inboxError = markError ?? readError;
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    // The app reads the inbox when Hermes says the jobs changed; this timer covers a missed push
    // while the screen is being looked at.
    const inbox = watchPageRefresh(reloadInbox);
    inbox.now();
    const off = shared ? undefined : gateway.onEvent(e => e.type === "cron.changed" && inbox.soon(1000));
    const timer = window.setInterval(() => document.visibilityState === "visible" && inbox.now(), 30_000);
    return () => {
      off?.();
      inbox.stop();
      window.clearInterval(timer);
    };
  }, [reloadInbox, shared]);

  useEffect(() => {
    if (!openReport) return;
    select({ kind: "report", id: openReport.id, owner: openReport.profile });
    onReportOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openReport]);

  const mark = async (entry: InboxEntry & { owner: string }, read: boolean) => {
    if (marking) return;
    setMarking(true);
    setMarkError(null);
    try {
      await markInbox(entry, read, entry.owner);
      if (entry.owner === profile) await reloadInbox();
      else await notices.refreshReports();
    } catch (e) {
      setMarkError(errorText(e));
    } finally {
      setMarking(false);
    }
  };

  const connected = useConnected();
  const refresh = useCallback(async () => {
    try {
      setJobs(await listJobs(jobOwner));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [jobOwner]);

  const recovery = useListRecovery();
  useEffect(() => {
    const jobs = watchPageRefresh(refresh, { afterHiddenMs: 60_000 });
    recovery.current = jobs;
    jobs.now();
    // `cron.changed` is pushed on the chat socket when the job store changes; the slow timer only
    // covers a missed push (a socket that was down) and next-run times moving on.
    const off = gateway.onEvent((event) => event.type === "cron.changed" && jobs.soon(1000));
    const timer = window.setInterval(jobs.now, 60_000);
    return () => {
      recovery.current = null;
      jobs.stop();
      off();
      window.clearInterval(timer);
    };
  }, [refresh, recovery]);

  const hasRunningJob = jobs?.some(jobIsRunning);
  useEffect(() => {
    if (!hasRunningJob) return;
    const timer = window.setInterval(() => document.visibilityState === "visible" && refresh(), 1500);
    return () => window.clearInterval(timer);
  }, [hasRunningJob, refresh]);

  const select = (next: Selection) => {
    setSelection(next);
    onDetail(!!next);
  };

  useEffect(() => {
    if (!jump) return;
    select(jump.kind === "job" || jump.kind === "new" ? jump : null);
    onJumped?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  const job = selection?.kind === "job" ? jobs?.find((j) => j.id === selection.id && j.profile === (selection.profile ?? profile)) : undefined;
  const page = (name: string) => name === profile ? inbox : notices.reportPages.get(name) ?? null;
  const visible = active ? [active] : names;
  const rows = pane === "inbox" ? visible.flatMap(owner => (page(owner)?.items ?? []).map(entry => ({ ...entry, owner })))
    .sort((a, b) => (b.deliveredAt ?? 0) - (a.deliveredAt ?? 0)) : [];
  const listed = selected && page(selected.owner)?.items.find(entry => entry.sessionId === selected.id);
  const report = selected && (listed
    ? { ...listed, owner: selected.owner }
    : { sessionId: selected.id, title: t.inbox, unread: false, owner: selected.owner, jobId: null });
  const filtered = onlyUnread ? rows.filter(row => row.unread) : rows;
  const related = reportJob(jobs ?? [], report?.jobId, jobOwner);
  const unread = active ? inboxUnread(page(active)) : notices.countedReports;
  const failed = notices.reportErrors.filter(name => visible.includes(name));
  // What each delivered run reported, for the run list of a job: the inbox is already held here.
  const reports = new Map((inbox?.items ?? []).filter((entry) => entry.preview).map((entry) => [entry.sessionId, entry.preview ?? ""] as const));
  const sorted = [...(jobs ?? [])].sort(
    (a, b) => (toSeconds(a.next_run_at) ?? Infinity) - (toSeconds(b.next_run_at) ?? Infinity) || a.name.localeCompare(b.name),
  );

  return (
    <>
      <aside className="tl-list">
        {head}
        {controls ? (
          <NoticePanel reportFilter={active} controls={{ ...controls,
            switchTab: tab => { select(null); controls.switchTab(tab); },
            onOpen: target => { if (target.where !== "report") select(null); controls.onOpen(target); },
          }} notices={notices} roster={roster}>
          <div className="tl-section-bar">
            <label><input type="checkbox" checked={onlyUnread} onChange={e => setOnlyUnread(e.currentTarget.checked)} /> {t.unread}</label>
            {unread > 0 && <span className="tl-count" aria-label={`${unread} ${t.unread}`}>{unread}</span>}
            <select className="tl-field" aria-label={t.switchBot} value={active}
              onChange={event => { setFilter(event.currentTarget.value); select(null); setMarkError(null); }}>
              <option value="">{t.allBots}</option>
              {names.map(name => {
                const bot = bots.get(name);
                const count = inboxUnread(page(name));
                return <option key={name} value={name}>{bot ? botName(bot) : name}{count ? " · " + count + " " + t.unread : ""}</option>;
              })}
            </select>
          </div>
          <div className="tl-list-body">
            {connected && inboxError && <div className="tl-note tl-error">{inboxError}</div>}
            {failed.length > 0 && <button className="tl-inline-action" onClick={() => notices.refreshReports()}>{t.retry} · {failed.join(", ")}</button>}
            {!filtered.length && !inboxError && !failed.length && (visible.some(name => !page(name))
              ? <Skeleton /> : <div className="tl-note">{t.inboxEmpty}</div>)}
            {filtered.map((entry, index) => (
              <React.Fragment key={JSON.stringify([entry.owner, entry.sessionId])}>
              {(!index || inboxDay(entry.deliveredAt) !== inboxDay(filtered[index - 1].deliveredAt)) &&
                <div className="tl-notices-section">{inboxDay(entry.deliveredAt)}</div>}
              <div
                key={JSON.stringify([entry.owner, entry.sessionId])}
                className={`tl-row-wrap ${entry.sessionId === selected?.id && entry.owner === selected.owner ? "tl-row-selected" : ""}`}
              >
                <button
                  className="tl-row tl-bot-row"
                  aria-current={entry.sessionId === selected?.id && entry.owner === selected.owner ? "true" : undefined}
                  onClick={() => select({ kind: "report", id: entry.sessionId, owner: entry.owner })}
                >
                  <span className="tl-bot-text">
                    <span className="tl-row-title">
                      <span className="tl-bot-name">
                        {entry.unread && <span className="tl-dot" role="img" aria-label={t.unread} />}
                        {entry.title}
                      </span>
                      {entry.running && <span className="tl-badge tl-badge-live">{t.jobRunning}</span>}
                      <span className="tl-row-meta">{relativeTime(entry.deliveredAt)}</span>
                    </span>
                    <span className="tl-report-summary">
                      {!active && bots.has(entry.owner) && <BotAvatar bot={bots.get(entry.owner)!} avatars={roster.avatars} size={16} />}
                      {!active && <ReportProfile profile={entry.owner} />}
                      {entry.preview && <span className="tl-snippet">{entry.preview}</span>}
                    </span>
                  </span>
                </button>
              </div>
              </React.Fragment>
            ))}
            {limit < INBOX_MAX && visible.some(name => (page(name)?.items.length ?? 0) >= limit) && (
              <button className="tl-inline-action tl-more" onClick={() => setLimit((n) => Math.min(INBOX_MAX, n + 50))}>
                {t.inboxMore}
              </button>
            )}
          </div>
          </NoticePanel>
        ) : (
        <div className="tl-list-body">
          <NewEntries>
            <NewEntry label={t.newJob} pressed={selection?.kind === "new"} onClick={() => select(selection?.kind === "new" ? null : { kind: "new" })} />
            <NewEntry
              label={t.jobFromTemplate}
              icon="files"
              pressed={selection?.kind === "template"}
              onClick={() => select(selection?.kind === "template" ? null : { kind: "template" })}
            />
          </NewEntries>
          {connected && error && <div className="tl-note tl-error">{error}</div>}
          {jobs === null && !error && <Skeleton />}
          {jobs?.length === 0 && <div className="tl-note">{t.noJobs}</div>}
          {sorted.map((j) => (
            <div key={JSON.stringify([j.profile, j.id])} className={`tl-row-wrap ${job === j ? "tl-row-selected" : ""}`}>
              <button
                className="tl-row tl-bot-row"
                aria-current={job === j ? "true" : undefined}
                onClick={() => select({ kind: "job", id: j.id, profile: j.profile })}
              >
                <span className="tl-bot-text">
                  <span className="tl-row-title">
                    <span className="tl-bot-name">{j.name}</span>
                    <JobState job={j} />
                  </span>
                  <span className="tl-snippet">{scheduleWords(j) ?? j.schedule_display}</span>
                  {j.profile && <span className="tl-snippet">{t.work_scope} · {j.profile}</span>}
                  {(j.last_status || toSeconds(j.last_run_at)) && (
                    <span className="tl-snippet">
                      {[t.lastRun, lastStatusLabel(j.last_status, t), toSeconds(j.last_run_at) && shortDateTime(toSeconds(j.last_run_at))].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  {/* On a line of its own: a schedule in words leaves no room for it beside. */}
                  {j.next_run_at && j.enabled && (
                    <span className="tl-snippet">{`${t.nextRun} ${shortDateTime(toSeconds(j.next_run_at))}`}</span>
                  )}
                </span>
              </button>
            </div>
          ))}
        </div>
        )}
      </aside>
      {conversation ?? <section className="tl-chat">
        <div className="tl-chat-head">
          <button className="tl-back" onClick={() => select(null)}>
            <Icon name="caret-left" /> {pane === "inbox" ? t.inbox : t.schedules}
          </button>
          <span className="tl-chat-title">
            {selection?.kind === "new" ? t.newJob : selection?.kind === "template" ? t.jobTemplates : selection?.kind === "report" ? report?.title ?? t.inbox : job?.name ?? (pane === "inbox" ? t.inbox : t.schedules)}
          </span>
        </div>
        <div className="tl-scroll">
          {selection?.kind === "new" ? (
            <JobEditor profile={profile}
              onCancel={() => select(null)}
              onSaved={(saved, note) => {
                refresh();
                select({ kind: "job", id: saved.id, profile: saved.profile, note });
              }}
            />
          ) : selection?.kind === "template" ? (
            <JobTemplates profile={profile}
              onCancel={() => select(null)}
              onCreated={(saved) => {
                refresh();
                select({ kind: "job", id: saved.id, profile: saved.profile });
              }}
            />
          ) : report ? (
            <ReportDetail profile={report.owner}
              key={JSON.stringify([report.owner, report.sessionId])}
              entry={report}
              busy={marking || !listed}
              onMark={(read) => mark(report, read)}
              onJob={related && (() => onShowJob({ kind: "job", id: related.id, profile: related.profile }))}
              onOpen={() => onOpenRun(report.sessionId, report.owner)}
            />
          ) : pane === "inbox" ? (
            <div className="tl-hint">{controls?.tab === "reports" ? t.pickReport : t.inbox}</div>
          ) : job ? (
            <JobDetail
              key={JSON.stringify([job.profile, job.id])}
              job={job}
              note={selection?.kind === "job" ? selection.note : undefined}
              onChanged={refresh}
              onDeleted={() => (select(null), refresh())}
              onOpenRun={onOpenRun}
              reports={reports}
            />
          ) : (
            <div className="tl-hint">{t.pickJob}</div>
          )}
        </div>
      </section>}
    </>
  );
}

function ReportDetail({ profile, entry, busy, onMark, onOpen, onJob }: { profile: string; onJob?: () => void; entry: InboxEntry; busy: boolean; onMark: (read: boolean) => void; onOpen: () => void }) {
  const [body, setBody] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError(null);
    readReport(entry.sessionId, profile)
      .then((text) => live && setBody(text))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [profile, entry.sessionId, entry.deliveredAt, entry.running, attempt]);

  const shown = body ?? (body === null ? entry.preview : null);
  // Only the first successful display consumes the notification. The reader can mark it unread again.
  const displayed = React.useRef(false);
  useEffect(() => {
    if (displayed.current || !body?.trim() || entry.running || busy) return;
    const read = () => {
      if (document.hidden || displayed.current) return;
      displayed.current = true;
      if (entry.unread) onMark(true);
    };
    read();
    if (displayed.current) return;
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [body, entry.running, entry.unread, busy, onMark]);
  return (
    <div className="tl-detail tl-report">
      <div className="tl-detail-actions">
        <ReportProfile profile={profile} />
        <span className="tl-mgmt-sub">
          {entry.deliveredAt ? shortDateTime(entry.deliveredAt) : ""}
          {entry.running === true ? ` · ${t.jobRunning}` : entry.running === false ? ` · ${t.inboxFinished}` : ""}
        </span>
        <button className="tl-button" disabled={busy} onClick={() => onMark(entry.unread)}>
          {entry.unread ? t.markRead : t.markUnread}
        </button>
        {onJob && <button className="tl-button" onClick={onJob}>{t.schedules}</button>}
        <button className="tl-button" onClick={onOpen}>
          {t.openAsChat}
        </button>
      </div>
      {error && (
        <div className="tl-note tl-error">
          {error}{" "}
          <button className="tl-inline-action" onClick={() => setAttempt((n) => n + 1)}>
            {t.retry}
          </button>
        </div>
      )}
      {body === undefined && !error && <Skeleton kind="text" />}
      {body !== undefined && (shown ? <Markdown text={shown} className="tl-report-body" /> : <div className="tl-note">{t.reportEmpty}</div>)}
    </div>
  );
}

function JobState({ job }: { job: CronJob }) {
  if (jobIsRunning(job)) return <span className="tl-badge tl-badge-live">{t.jobRunning}</span>;
  return <span className={`tl-badge tl-badge-${job.state}`}>{jobStateLabel(job.state, t)}</span>;
}

function JobDetail({
  job,
  note,
  onChanged,
  onDeleted,
  onOpenRun,
  reports,
}: {
  job: CronJob;
  /** The first words of the reports the inbox holds, by the session of the run that wrote them. */
  reports: ReadonlyMap<string, string>;
  /** A problem from creating the job, shown until the next action. */
  note?: string;
  onChanged: () => void;
  onDeleted: () => void;
  onOpenRun: (sessionId: string, profile?: string) => void;
}) {
  const [runs, setRuns] = useState<CronRun[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(note ?? null);
  const [editing, setEditing] = useState(false);

  const loadRuns = useCallback(() => {
    jobRuns(job)
      .then((reply) => setRuns(reply.runs))
      .catch(() => setRuns([]));
  }, [job]);

  useEffect(loadRuns, [job.id, job.last_run_at, jobIsRunning(job)]);

  const act = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      onChanged();
      loadRuns();
    }
  };

  // Older servers keep this request open until the job ends. The Stop button is available
  // as soon as the job list shows the run, including when the trigger request is still open.
  const [triggering, setTriggering] = useState(false);
  const active = jobIsRunning(job);
  const trigger = async () => {
    setTriggering(true);
    setError(null);
    // The list says the job is running, and so offers Stop, only once it is read again.
    const soon = window.setTimeout(onChanged, 1500);
    try {
      await jobAction(job, "trigger");
    } catch (e) {
      // A long run can outlast the request (a proxy's limit, a dropped connection): that is no
      // failure while the job is still running.
      const now = await listJobs(job.profile)
        .then((list) => list.find((j) => j.id === job.id && j.profile === job.profile))
        .catch(() => undefined);
      if (!now || !jobIsRunning(now)) setError(errorText(e));
    } finally {
      window.clearTimeout(soon);
      setTriggering(false);
      onChanged();
      loadRuns();
    }
  };

  if (editing) {
    return <JobEditor profile={job.profile ?? "default"} job={job} onCancel={() => setEditing(false)} onSaved={() => (setEditing(false), onChanged())} />;
  }

  const lastRun = toSeconds(job.last_run_at);
  const nextRun = toSeconds(job.next_run_at);
  const schedule = scheduleWords(job);
  return (
    <div className="tl-detail">
      <div className="tl-detail-actions">
        <button
          className="tl-button tl-primary"
          disabled={!!busy || triggering || active}
          onClick={trigger}
        >
          {triggering || active ? t.runningNow : t.runNow}
        </button>
        {active && (
          <button className="tl-button" disabled={!!busy} onClick={() => act(t.stop, () => jobAction(job, "cancel"))}>
            {t.stop}
          </button>
        )}
        {job.state !== "completed" && (
          <button
            className="tl-button"
            disabled={!!busy || triggering}
            onClick={() => act(t.pause, () => jobAction(job, job.enabled ? "pause" : "resume"))}
          >
            {job.enabled ? t.pause : t.resume}
          </button>
        )}
        <button className="tl-button" disabled={!!busy || triggering} onClick={() => setEditing(true)}>
          {t.edit}
        </button>
        <button
          className="tl-button tl-danger-button"
          disabled={!!busy || triggering}
          onClick={async () => {
            if (!await askConfirm(t.deleteJobConfirm.replace("{name}", job.name))) return;
            act(t.delete, async () => {
              await deleteJob(job);
              onDeleted();
            });
          }}
        >
          {t.delete}
        </button>
      </div>
      {(busy || triggering) && <div className="tl-note">{busy ?? t.runningNow}</div>}
      {error && <div className="tl-note tl-error">{error}</div>}

      <dl className="tl-fields">
        <dt>{t.state}</dt>
        <dd>
          <JobState job={job} />
          {job.paused_reason ? ` ${job.paused_reason}` : ""}
        </dd>
        <dt>{t.schedule}</dt>
        <dd>
          {schedule ?? job.schedule_display}
          {/* A cron line keeps its own text beside the words: it is what the editor takes. */}
          {schedule && job.schedule.kind === "cron" && job.schedule.expr && <code className="tl-field-raw">{job.schedule.expr}</code>}
        </dd>
        {nextRun && job.enabled && (
          <>
            <dt>{t.nextRun}</dt>
            <dd>{shortDateTime(nextRun)}</dd>
          </>
        )}
        {lastRun && (
          <>
            <dt>{t.lastRun}</dt>
            <dd>
              {shortDateTime(lastRun)}
              {job.last_status ? ` · ${lastStatusLabel(job.last_status, t)}` : ""}
            </dd>
          </>
        )}
        <dt>{t.deliverTo}</dt>
        <dd>{deliverLabel(job.deliver, t, sourceName)}</dd>
        {job.repeat && (
          <>
            <dt>{t.repeat}</dt>
            <dd>
              {job.repeat.times === null ? t.forever : `${job.repeat.completed} / ${job.repeat.times}`}
            </dd>
          </>
        )}
        {(job.model || job.provider) && (
          <>
            <dt>{t.model}</dt>
            <dd>{[job.provider, job.model].filter(Boolean).join(" / ")}</dd>
          </>
        )}
        {job.reasoning_effort && (
          <>
            <dt>{t.thinkingLevel}</dt>
            <dd>{effortLabel(job.reasoning_effort)}</dd>
          </>
        )}
        {job.skills && job.skills.length > 0 && (
          <>
            <dt>{t.skill}</dt>
            <dd>{job.skills.join(", ")}</dd>
          </>
        )}
        {job.script && (
          <>
            <dt>{t.script}</dt>
            <dd>{job.script}</dd>
          </>
        )}
        {job.profile && (
          <>
            <dt>{t.jobProfile}</dt>
            <dd>{job.profile}</dd>
          </>
        )}
      </dl>
      {(job.last_error || job.last_delivery_error) && (
        <div className="tl-note tl-error">{job.last_error || job.last_delivery_error}</div>
      )}
      {job.prompt && (
        <>
          <div className="tl-popover-label">{t.prompt}</div>
          <pre className="tl-prompt">{job.prompt}</pre>
        </>
      )}

      <div className="tl-popover-label">{t.runs}</div>
      {runs === null && <Skeleton />}
      {runs?.length === 0 && <div className="tl-note">{t.noRuns}</div>}
      <div className="tl-runs">
        {runs?.map((run) => {
          const openable = run.source !== "cron_output";
          const preview = runPreview(run, reports);
          return (
            <button
              key={run.id}
              className={`tl-run ${openable ? "" : "tl-run-plain"}`}
              disabled={!openable}
              onClick={() => openable && onOpenRun(run.id, run.profile ?? job.profile)}
            >
              <span className="tl-run-title">
                {run.is_active && <span className="tl-spinner" />} {run.title || shortDateTime(run.started_at)}
              </span>
              <span className="tl-run-meta">{relativeTime(run.last_active ?? run.started_at)}</span>
              {preview && <span className="tl-snippet">{preview}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function JobEditor({
  profile, job,
  onCancel,
  onSaved,
}: {
  profile: string;
  job?: CronJob;
  onCancel: () => void;
  /** A note says the job was saved but something after it failed. */
  onSaved: (job: CronJob, note?: string) => void;
}) {
  const [fields, setFields] = useState<JobFields>({
    name: job?.name ?? "",
    schedule: job ? job.schedule.expr ?? job.schedule_display : "",
    prompt: job?.prompt ?? "",
    deliver: job?.deliver ?? "local",
    repeat: job?.repeat?.times ? String(job.repeat.times) : "",
  });
  const [targets, setTargets] = useState<{ id: string; name: string }[]>([{ id: "local", name: t.deliverLocal }]);
  // The model pin: empty provider and model run the job on the bot's own model.
  const [provider, setProvider] = useState(job?.model ? job.provider ?? "" : "");
  const [model, setModel] = useState(job?.model ?? "");
  const [effort, setEffort] = useState(job?.reasoning_effort ?? "");
  const [choices, setChoices] = useState<ProviderModels[]>([]);
  useEffect(() => {
    modelChoices(profile)
      .then((r) => setChoices(r.providers ?? []))
      .catch(() => {});
  }, [profile]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    deliveryTargets(profile)
      .then((reply) => setTargets(reply.targets))
      .catch(() => {});
  }, [profile]);

  const set = (key: keyof JobFields) => (e: { target: { value: string } }) => setFields({ ...fields, [key]: e.target.value });

  const connected = useConnected();
  const save = async () => {
    if (!connected || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (job) {
        const updates: Partial<JobFields> = {};
        for (const key of ["name", "prompt", "deliver"] as const) if (fields[key] !== (job[key] ?? "")) updates[key] = fields[key];
        if (fields.schedule !== (job.schedule.expr ?? job.schedule_display)) updates.schedule = fields.schedule;
        if (fields.repeat !== (job.repeat?.times ? String(job.repeat.times) : "")) updates.repeat = fields.repeat || "forever";
        const pin: Record<string, unknown> = {};
        if (model.trim() !== (job.model ?? "") || (model.trim() && provider !== (job.provider ?? ""))) {
          Object.assign(pin, { model: model.trim(), provider: model.trim() ? provider : "", base_url: "" });
        }
        if (effort !== (job.reasoning_effort ?? "")) pin.reasoning_effort = effort;
        const all = { ...updates, ...pin };
        onSaved(Object.keys(all).length ? await updateJob(job, all) : job);
      } else {
        const created = await createJob(fields, profile);
        // A new job takes its model and thinking level in a second step: create does not accept them all.
        const pin: Record<string, unknown> = {};
        if (model.trim()) Object.assign(pin, { model: model.trim(), provider, base_url: "" });
        if (effort) pin.reasoning_effort = effort;
        // The job exists now, so leave the new-job form whatever the pin does; Create again would make a twin.
        let pinned = created;
        let note: string | undefined;
        if (Object.keys(pin).length) {
          try {
            pinned = await updateJob({ ...created, profile }, pin);
          } catch (e) {
            note = `${t.jobPinFailed} ${errorText(e)}`;
          }
        }
        onSaved(pinned, note);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const valid = (!provider || model.trim()) && fields.schedule.trim() && (fields.prompt.trim() || job?.script || job?.skills?.length);
  return (
    <div className="tl-detail tl-form">
      <label className="tl-popover-label">{t.jobName}</label>
      <input className="tl-field" value={fields.name} onChange={set("name")} placeholder={t.jobNameHint} />
      <label className="tl-popover-label">{t.schedule}</label>
      <input className="tl-field" value={fields.schedule} onChange={set("schedule")} placeholder="0 9 * * *" />
      <div className="tl-form-hint">{t.scheduleHint}</div>
      <label className="tl-popover-label">{t.prompt}</label>
      <textarea className="tl-field tl-form-area" value={fields.prompt} onChange={set("prompt")} rows={6} />
      <label className="tl-popover-label">{t.deliverTo}</label>
      <select className="tl-field" value={fields.deliver} onChange={set("deliver")}>
        {!targets.some((target) => target.id === fields.deliver) && <option value={fields.deliver}>{fields.deliver}</option>}
        {targets.map((target) => (
          <option key={target.id} value={target.id}>
            {target.name}
          </option>
        ))}
      </select>
      <label className="tl-popover-label">{t.repeat}</label>
      <input className="tl-field" value={fields.repeat} onChange={set("repeat")} placeholder={t.repeatHint} />
      <label className="tl-popover-label">{t.model}</label>
      <select
        className="tl-field"
        value={provider}
        onChange={(e) => {
          setProvider(e.target.value);
          setModel(e.target.value ? choices.find((c) => c.slug === e.target.value)?.models?.[0] ?? "" : "");
        }}
      >
        <option value="">{t.botsOwnModel}</option>
        {choices.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name || c.slug}
          </option>
        ))}
        {provider && !choices.some((c) => c.slug === provider) && <option value={provider}>{provider}</option>}
      </select>
      {provider && (
        <>
          <input className="tl-field" value={model} spellCheck={false} list="tl-job-models" onChange={(e) => setModel(e.target.value)} placeholder={t.model} />
          <datalist id="tl-job-models">
            {(choices.find((c) => c.slug === provider)?.models ?? []).map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </>
      )}
      <label className="tl-popover-label">{t.thinkingLevel}</label>
      <select className="tl-field" value={effort} onChange={(e) => setEffort(e.target.value)}>
        <option value="">{t.thinkingDefault}</option>
        {EFFORTS.map((level) => (
          <option key={level} value={level}>
            {effortLabel(level)}
          </option>
        ))}
        {effort && !EFFORTS.includes(effort) && <option value={effort}>{effortLabel(effort)}</option>}
      </select>
      {error && <div className="tl-note tl-error">{error}</div>}
      <div className="tl-modal-actions">
        <button className="tl-button" onClick={onCancel} disabled={saving}>
          {t.cancel}
        </button>
        <button className="tl-button tl-primary" onClick={save} disabled={!connected || saving || !valid}>
          {saving ? t.saving : job ? t.save : t.create}
        </button>
      </div>
    </div>
  );
}

const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
