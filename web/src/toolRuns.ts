import { localOffers } from "./chatPreview";
import { toolReceipt } from "./toolReceipt";
import type { AssistantItem, Item, ToolItem } from "./transcript";

const inline = (item: ToolItem) => item.name === "clarify" || !!toolReceipt(item) || !!localOffers(item).length;

export interface ToolRun {
  kind: "tools";
  key: string;
  time?: number;
  steps: (ToolItem | AssistantItem)[];
  count: number;
  failures: number;
  foldable: boolean;
  seconds?: number;
}

// Group adjacent calls without swallowing commentary, replies or user messages. A tool.complete
// ends one step, not the turn. Require an answer as well so interrupted runs remain inspectable.
export function groupTools(items: Item[], running: boolean): (Exclude<Item, ToolItem> | ToolRun)[] {
  const rows: (Exclude<Item, ToolItem> | ToolRun)[] = [];
  let turn = 0;
  if (running) {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.kind === "user" && !item.tag) {
        turn = i;
        break;
      }
    }
  }
  let start: number | undefined;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind !== "tool") {
      rows.push(item);
      if (item.kind === "user" && !item.tag) start = item.time;
      if (item.kind === "assistant" && item.text) start = undefined;
      continue;
    }
    const steps: ToolRun["steps"] = [item];
    let count = 1;
    // Keep questions and answers in the transcript, outside collapsed tool runs.
    while (!inline(item) && i + 1 < items.length) {
      const next = items[i + 1];
      if (next.kind === "tool" && inline(next)) break;
      if (next.kind === "tool") count++;
      else if (next.kind !== "assistant" || next.text || next.failed || next.streaming || items[i + 2]?.kind !== "tool") break;
      steps.push(next);
      i++;
    }
    const answer = items[i + 1];
    const failures = steps.filter(step => step.kind === "tool" && step.failed).length;
    const foldable = count > 1 && failures < count && (!running || i < turn) &&
      answer?.kind === "assistant" && !!answer.text && !answer.failed && !answer.streaming &&
      !steps.some((s) => s.kind === "tool" && s.running);
    const from = start ?? item.time;
    const seconds = foldable && from && answer.time && answer.time > from ? Math.round(answer.time - from) : undefined;
    rows.push({ kind: "tools", key: item.key, time: item.time, steps, count, failures, foldable, seconds });
  }
  return rows;
}
