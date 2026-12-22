import React, { useEffect, useState } from "./react";
import { jobRuns, listJobs } from "./ops";
import { readReport } from "./inbox";
import { Markdown } from "./MarkdownView";
import { Icon } from "./Icon";
import { t } from "./strings";
import { deliverLabel } from "./jobText";
import { message, shortDateTime, toSeconds } from "./util";
import type { Receipt } from "./toolReceipt";

export const OpenReceipt = React.createContext<((card: Receipt) => void) | null>(null);

export const ReceiptProfile = React.createContext<string | null>(null);

function LatestReport({ id, profile }: { id: string; profile: string }) {
  const [expanded, toggle] = useState(false);
  const [report, setReport] = useState<{ text: string; name?: string; time?: number; error?: string }>();
  useEffect(() => {
    if (!expanded) return;
    let disposed = false;
    void (async () => {
      try {
        const jobs = await listJobs(profile);
        if (disposed) return;
        const job = jobs.find(j => j.id === id && j.profile === profile);
        if (!job) return setReport({ text: "" });
        const { runs } = await jobRuns(job);
        // The profile query is a hint. Only open a finished session owned by this job and bot.
        const run = runs.find(r => r.source === "cron" && r.cron_job_id === id && r.profile === profile &&
          r.scheduler_owned !== true && (r.ended_at ?? 0) > 0 && r.id);
        if (disposed) return;
        const text = run && await readReport(run.id, profile);
        if (!disposed) setReport({ text: text || "", name: job.name || id, time: run?.ended_at ?? undefined });
      } catch (e) {
        if (!disposed) setReport({ text: "", error: message(e) });
      }
    })();
    return () => { disposed = true; };
  }, [expanded, id, profile]);
  return <section>
    <button className="tl-action" aria-expanded={expanded} onClick={() => { setReport(undefined); toggle(!expanded); }}>
      {expanded ? t.reportLess : t.latestReport}
    </button>
    {expanded && <section aria-live="polite">
      {!report ? t.loading : report.error || (report.text ? <>
        <small><bdi>{report.name}</bdi> · {shortDateTime(report.time)}</small>
        <Markdown text={report.text} className="tl-report-body" />
      </> : t.latestReportEmpty)}
    </section>}
  </section>;
}

export function ReceiptCard({ card }: { card: Receipt }) {
  const profile = React.useContext(ReceiptProfile);
  const open = React.useContext(OpenReceipt);
  const rows: [string, string | undefined][] = [];
  let heading, title, warning;
  if (card.kind === "job") {
    heading = { create: t.jobCreated, update: t.jobUpdated, pause: t.jobSuspended, resume: t.jobResumed, remove: t.jobRemoved }[card.action];
    title = card.name;
    rows.push([t.schedule, card.schedule]);
    if (card.offline) warning = t.schedulerOffline;
    else if (card.paused && card.action !== "pause") rows.push([t.status, t.jobPaused]);
    else if (card.next) rows.push([t.nextRun, shortDateTime(toSeconds(card.next))]);
    rows.push([t.deliverTo, card.delivery.map(id => deliverLabel(id, t, v => v === "origin" ? t.deliverOrigin : v)).join(", ")]);
  } else if (card.kind === "task") {
    heading = t.taskCreated;
    title = card.title;
    const key = "status_" + card.status;
    const status = (t as Record<string, string>)[key] ?? card.status;
    rows.push([t.status, [card.board, card.id, status].filter(Boolean).join(" · ")],
      [t.assignee, card.assignee], [t.waitingOnTask, card.parent]);
  } else {
    heading = card.pending ? t.memoryPending : card.unchanged ? t.memoryUnchanged : t.memorySaved;
    rows.push([card.user ? t.memoryUser : t.memoryAgent, Array.from(card.actions, ([action, n]) =>
      (action === "patch" ? t.edit : t[action]) + (n > 1 ? " × " + n : "")).join(" · ")]);
  }
  const link = card.kind === "task" || (card.kind === "job" && card.action !== "remove");
  return (
    <div className="tl-receipt">
      <div className="tl-receipt-head">
        <Icon name={card.kind === "task" ? "kanban" : card.kind === "job" || card.pending ? "clock" : "check"} />
        <strong>{heading}</strong>
        {open && link && <button className="tl-action" onClick={() => open(card)}>{card.kind === "task" ? t.preview : t.openFull}</button>}
      </div>
      {title && <b>{title}</b>}
      {rows.map(([label, value]) => value && <div key={label}><span>{label}</span><bdi>{value}</bdi></div>)}
      {profile && card.kind === "job" && link &&
        <LatestReport key={JSON.stringify([profile, card.id])} id={card.id} profile={profile} />}
      {warning && <strong>{warning}</strong>}
    </div>
  );
}
