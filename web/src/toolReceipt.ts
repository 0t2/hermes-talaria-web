import type { ToolItem } from "./transcript";

export type Receipt =
  | { kind: "job"; action: "create" | "update" | "pause" | "resume" | "remove"; id: string; name: string;
      schedule?: string; paused: boolean; offline: boolean; next?: string; delivery: string[] }
  | { kind: "task"; id: string; title: string; board?: string; assignee?: string; status?: string; parent?: string }
  | { kind: "memory"; user: boolean; pending: boolean; unchanged: boolean; actions: Map<"add" | "patch" | "remove", number> };

const field = (value: unknown) => typeof value === "string" && value.trim() || undefined;
const valid = (id: string | undefined): id is string => !!id && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

export function noticeTask(text: string): Receipt | undefined {
  const id = /^\[kanban\] Task (t_[a-zA-Z0-9_-]{1,126})(?=\s|$)/.exec(text.trimStart())?.[1];
  if (!id) return;
  const boards = text.split(/\r?\n/).map(line => line.trim()).filter(line => line.startsWith("Board:"));
  const board = boards.length === 1 ? boards[0].slice(6).trim() : undefined;
  if (valid(board)) return { kind: "task", id, board, title: id };
}

// Only recognized writes become transcript rows. List calls, partial results and errors keep their tool view.
export function toolReceipt(item: ToolItem): Receipt | undefined {
  if (item.running || item.failed || !item.result || !item.args ||
      !["cronjob_manage", "kanban_create", "memory", "tool_call"].includes(item.name)) return;
  try {
    let args = JSON.parse(item.args);
    // Hermes also stores a single wrapped call with the raw job result.
    if (item.name === "tool_call") {
      if (!Array.isArray(args?.calls) || args.calls.length !== 1 || args.calls[0]?.name !== "cronjob_manage") return;
      args = args.calls[0].arguments;
    }
    const data = JSON.parse(item.result);
    if (!args || !data || data.error != null) return;
    if (item.name === "kanban_create") {
      const id = field(data.task_id), title = field(args.title), board = field(args.board);
      if (data.ok !== true || !valid(id) || !title || (board && !valid(board))) return;
      return { kind: "task", id, title, board, assignee: field(args.assignee), status: field(data.status),
        parent: data.gated === true ? field(data.gated_by) : undefined };
    }
    if (data.success !== true) return;
    if (item.name === "memory") {
      // Staging is itself successful. Never copy proposed text, old entries or the store into the summary.
      const pending = data.staged === true || data.proposal_staged === true || !!field(data.pending_id);
      if (!pending && (data.done !== true || "staged" in data || "proposal_staged" in data)) return;
      const target = field(data.target) ?? field(args.target);
      if (target !== "user" && target !== "memory") return;
      const actions = new Map<"add" | "patch" | "remove", number>();
      for (const { action } of Array.isArray(args.operations) && args.operations.length ? args.operations : [args]) {
        if (action !== "add" && action !== "patch" && action !== "remove") return;
        actions.set(action, (actions.get(action) ?? 0) + 1);
      }
      return { kind: "memory", actions, user: target === "user", pending,
        unchanged: !!field(data.message)?.startsWith("Entry already exists") };
    }
    const action = args.action;
    if (!["create", "update", "pause", "resume", "remove"].includes(action)) return;
    const removed = action === "remove";
    const job = removed ? data.removed_job : data.job;
    const id = field(removed ? job?.id : job?.job_id);
    if (!valid(id) || (data.job_id != null && data.job_id !== id) ||
        (args.job_id != null && args.job_id !== id)) return;
    const paused = action === "pause" || job.enabled === false || job.state === "paused";
    const targets: unknown[] = Array.isArray(job.deliver) ? job.deliver : [job.deliver];
    return { kind: "job", action, id, name: field(job.name) ?? id, schedule: field(job.schedule),
      paused, offline: data.gateway_running === false, next: paused || removed ? undefined : field(job.next_run_at),
      delivery: targets.flatMap(target => field(target) || []) };
  } catch {
    return;
  }
}
