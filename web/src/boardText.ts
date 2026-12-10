// The Boards tab's plain functions: how a worker's run of a task ended, in words, and the rules for a
// board's slug. Nothing here reads the page: the words are handed in (tested in test/boardText.test.ts).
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

// ---- Boards ------------------------------------------------------------------------------------
// A board's slug is its folder: Hermes lower-cases and trims it, then wants 1 to 64 of a-z, 0-9,
// "-" and "_", not starting with "-" or "_" (kanban_db.py `_BOARD_SLUG_RE`, 0.23.6 and 1.0.0).

export const DEFAULT_BOARD = "default";
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** A slug made from a board's name, as the Android app makes it; empty when the name has no a-z or 0-9. */
export function boardSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
}

/** Why a typed slug cannot make a new board: not one Hermes takes, or one in the list already. */
export function slugProblem(slug: string, boards: readonly { slug: string }[]): "invalid" | "taken" | null {
  const normed = slug.trim().toLowerCase();
  if (!SLUG.test(normed)) return "invalid";
  return normed === DEFAULT_BOARD || boards.some((b) => b.slug === normed) ? "taken" : null;
}

/** Every task on a board, the archived ones too: `total` leaves those out. */
export function boardTaskCount(board: { total: number; counts?: Record<string, number> }): number {
  const counts = Object.values(board.counts ?? {});
  return counts.length ? counts.reduce((sum, n) => sum + (Number(n) || 0), 0) : board.total;
}

/** The board to show once `gone` is archived: the server's current one, else the default. */
export function boardAfterArchive(gone: string, current: string | null | undefined): string {
  return current && current !== gone ? current : DEFAULT_BOARD;
}
