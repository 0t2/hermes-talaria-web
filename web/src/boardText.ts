// How a worker's run of a board task ended, in words. Nothing here reads the page: the words are
// handed in (tested in test/boardText.test.ts).
//
// The values are Hermes's (hermes_cli/kanban_db.py, table task_runs; 0.23.6 and 1.0.0 alike):
//   outcome  completed | blocked | crashed | timed_out | spawn_failed | gave_up | reclaimed
//   status   running | done | blocked | crashed | timed_out | failed | released, shown while a run
//            has no outcome yet
import type { Strings } from "./strings";

export type RunWords = Pick<
  Strings,
  | "outcome_completed"
  | "outcome_crashed"
  | "outcome_timed_out"
  | "outcome_spawn_failed"
  | "outcome_gave_up"
  | "outcome_reclaimed"
  | "outcome_released"
  | "status_running"
  | "status_done"
  | "status_blocked"
  | "actionFailed"
>;

/** A run's outcome, or its status while it has none; a value this app has no word for as written. */
export function runOutcomeLabel(value: string | null | undefined, words: RunWords): string {
  switch (value) {
    case "completed":
      return words.outcome_completed;
    case "crashed":
      return words.outcome_crashed;
    case "timed_out":
      return words.outcome_timed_out;
    case "spawn_failed":
      return words.outcome_spawn_failed;
    case "gave_up":
      return words.outcome_gave_up;
    case "reclaimed":
      return words.outcome_reclaimed;
    case "released":
      return words.outcome_released;
    case "running":
      return words.status_running;
    case "done":
      return words.status_done;
    case "blocked":
      return words.status_blocked;
    case "failed":
      return words.actionFailed;
    default:
      return value ?? "";
  }
}
