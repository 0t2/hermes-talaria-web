import React from "./react";
import { Icon } from "./Icon";
import { t } from "./strings";
import { deliverLabel } from "./jobText";
import { shortDateTime, toSeconds } from "./util";
import type { Receipt } from "./toolReceipt";

export const OpenReceipt = React.createContext<((card: Receipt) => void) | null>(null);

export function ReceiptCard({ card }: { card: Receipt }) {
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
      {warning && <strong>{warning}</strong>}
    </div>
  );
}
