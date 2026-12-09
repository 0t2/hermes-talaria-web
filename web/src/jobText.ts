// What a scheduled job's fields say in plain words: its schedule, the status of its last run, where
// it delivers, and the line under a run. Nothing here reads the page or the network; the words and
// the language are handed in, so the unit tests can name them (test/jobText.test.ts).
//
// The values are the ones Hermes writes (0.23.6 and 1.0.0 alike):
//   schedule     cron/jobs.py `parse_schedule`: {kind: "cron", expr} | {kind: "interval", minutes} |
//                {kind: "once", run_at}, each with the `display` the job list repeats as
//                `schedule_display`.
//   last_status  cron/jobs.py `_record_run_outcome` and cron/scheduler_bookkeeping.py: "ok", "error",
//                "delivery_failed", "delivery_queued", "blocked_config", "cancelled".
//   runs         hermes_cli/web_routers/cron.py `_list_cron_job_runs_sync`: a session row whose
//                `preview` is the start of the run's first message, which is the scheduler's own
//                wrapper (cron/scheduler_prompt.py `_CRON_HINT`), or a script run's output.
import type { Strings } from "./strings";

export type ScheduleWords = Pick<
  Strings,
  | "schedEveryMinute"
  | "schedEveryMinutes"
  | "schedEveryHour"
  | "schedEveryHours"
  | "schedEveryDay"
  | "schedEveryDays"
  | "schedHourlyAt"
  | "schedDailyAt"
  | "schedWeekdaysAt"
  | "schedWeekendsAt"
  | "schedWeeklyAt"
  | "schedMonthlyAt"
  | "schedOnce"
>;

export interface ScheduleShape {
  kind?: string;
  expr?: string;
  minutes?: number;
  run_at?: string;
}

export interface DescribeOptions {
  words: ScheduleWords;
  /** A BCP 47 tag: weekday names, lists and clock times follow it. */
  locale: string;
  /** An instant (epoch seconds) as the page writes dates. */
  when: (seconds: number) => string;
  /** Named after a clock time that is not in the browser's zone (see `scheduleZone`). */
  zone?: string | null;
}

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

const WEEKDAY_NAMES: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

const whole = (text: string, min: number, max: number): number | null => {
  if (!/^\d{1,2}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

/** The N of a "*" + "/N" step field, or null. */
const step = (text: string): number | null => {
  const match = /^\*\/(\d{1,3})$/.exec(text);
  const value = match ? Number(match[1]) : 0;
  return value > 0 ? value : null;
};

/** One weekday of a cron field: 0 to 7 (both ends Sunday) or a three-letter English name. */
function weekday(text: string): number | null {
  const named = WEEKDAY_NAMES[text.toLowerCase()];
  if (named !== undefined) return named;
  return whole(text, 0, 7);
}

/** The days a cron weekday field names (0 is Sunday), Monday first; null when it is not a plain list. */
export function cronWeekdays(field: string): number[] | null {
  const days = new Set<number>();
  for (const part of field.split(",")) {
    const range = part.split("-");
    if (range.length > 2) return null;
    const from = weekday(range[0]);
    let to = range.length === 2 ? weekday(range[1]) : from;
    if (from === null || to === null) return null;
    // "1-0" is not a range cron reads; "5-7" ends on the Sunday written as 7.
    if (to < from) return null;
    if (range.length === 1) to = from;
    for (let day = from; day <= to; day++) days.add(day % 7);
  }
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

function clock(hour: number, minute: number, locale: string): string {
  // The same hour and minute style as every other time on the page (util.ts `clockTime`).
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(2001, 0, 1, hour, minute));
}

type ListFormatter = new (locale: string, options: { style: "long"; type: "conjunction" }) => { format: (items: string[]) => string };

function dayNames(days: number[], locale: string): string {
  const name = new Intl.DateTimeFormat(locale, { weekday: "long" });
  // 2023-01-01 was a Sunday.
  const names = days.map((day) => name.format(new Date(2023, 0, 1 + day)));
  const Lists = (Intl as unknown as { ListFormat?: ListFormatter }).ListFormat;
  return Lists ? new Lists(locale, { style: "long", type: "conjunction" }).format(names) : names.join(", ");
}

/** The first letter as a capital, where the language has them. */
const sentence = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

function describeInterval(minutes: number, words: ScheduleWords): string | null {
  if (!Number.isInteger(minutes) || minutes <= 0) return null;
  if (minutes % 1440 === 0) return minutes === 1440 ? words.schedEveryDay : fill(words.schedEveryDays, { n: minutes / 1440 });
  if (minutes % 60 === 0) return minutes === 60 ? words.schedEveryHour : fill(words.schedEveryHours, { n: minutes / 60 });
  return minutes === 1 ? words.schedEveryMinute : fill(words.schedEveryMinutes, { n: minutes });
}

function describeCron(expr: string, { words, locale, zone }: DescribeOptions): string | null {
  const fields = expr.trim().split(/\s+/);
  // Six fields carry seconds or a year; a month other than "every" is rare enough to show as written.
  if (fields.length !== 5 || fields[3] !== "*") return null;
  const [minuteField, hourField, dayField, , weekdayField] = fields;
  const minute = whole(minuteField, 0, 59);
  const hour = whole(hourField, 0, 23);
  const anyDay = dayField === "*" && weekdayField === "*";

  if (anyDay && hourField === "*") {
    if (minuteField === "*") return words.schedEveryMinute;
    const every = step(minuteField);
    if (every) return every === 1 ? words.schedEveryMinute : every < 60 ? fill(words.schedEveryMinutes, { n: every }) : null;
    if (minute === 0) return words.schedEveryHour;
    if (minute !== null) return fill(words.schedHourlyAt, { mm: String(minute).padStart(2, "0") });
    return null;
  }
  if (anyDay && minute === 0) {
    const every = step(hourField);
    if (every) return every === 1 ? words.schedEveryHour : every < 24 ? fill(words.schedEveryHours, { n: every }) : null;
  }
  if (minute === null || hour === null) return null;

  // From here on the schedule names a time of day, which is Hermes's clock and not always the browser's.
  const time = zone ? `${clock(hour, minute, locale)} (${zone})` : clock(hour, minute, locale);
  if (anyDay) return fill(words.schedDailyAt, { time });
  if (dayField === "*") {
    const days = cronWeekdays(weekdayField);
    if (!days || days.length === 0) return null;
    const key = days.join(",");
    if (days.length === 7) return fill(words.schedDailyAt, { time });
    if (key === "1,2,3,4,5") return fill(words.schedWeekdaysAt, { time });
    if (key === "6,0") return fill(words.schedWeekendsAt, { time });
    return sentence(fill(words.schedWeeklyAt, { days: dayNames(days, locale), time }), locale);
  }
  if (weekdayField === "*") {
    const day = whole(dayField, 1, 31);
    if (day !== null) return fill(words.schedMonthlyAt, { day, time });
  }
  return null;
}

/**
 * A job's schedule in plain words, or null when it is a shape this does not know: the caller then
 * shows what Hermes wrote (`schedule_display`) and nothing else.
 */
export function describeSchedule(schedule: ScheduleShape | null | undefined, options: DescribeOptions): string | null {
  if (!schedule || typeof schedule !== "object") return null;
  if (schedule.kind === "interval" && typeof schedule.minutes === "number") return describeInterval(schedule.minutes, options.words);
  if (schedule.kind === "once" && typeof schedule.run_at === "string") {
    const ms = Date.parse(schedule.run_at);
    return Number.isNaN(ms) ? null : fill(options.words.schedOnce, { when: options.when(ms / 1000) });
  }
  if (schedule.kind === "cron" && typeof schedule.expr === "string") return describeCron(schedule.expr, options);
  return null;
}

/** The offset an ISO time ends with, in minutes east of UTC; null when it names none. */
export function isoOffsetMinutes(iso: string | null | undefined): number | null {
  if (!iso || !iso.includes("T")) return null;
  if (/[zZ]$/.test(iso)) return 0;
  const match = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : null;
}

const offsetName = (minutes: number) => {
  if (minutes === 0) return "UTC";
  const size = Math.abs(minutes);
  return `UTC${minutes < 0 ? "−" : "+"}${Math.floor(size / 60)}${size % 60 ? `:${String(size % 60).padStart(2, "0")}` : ""}`;
};

/**
 * The zone a job's clock times are in, when that is not the browser's: the job's own `timezone` if
 * it has one, else the offset Hermes wrote its next (or last) time with. Null when both clocks
 * agree or Hermes named neither, so a schedule read on the server's own machine stays plain.
 * `local` is the browser's zone name and its offset, in minutes east of UTC, at an instant.
 */
export function scheduleZone(
  job: { timezone?: unknown; next_run_at?: string | null; last_run_at?: string | null; created_at?: string | null },
  local: { zone: string | null; offset: (ms: number) => number },
): string | null {
  const pinned = typeof job.timezone === "string" ? job.timezone.trim() : "";
  if (pinned) return pinned === local.zone ? null : pinned;
  for (const iso of [job.next_run_at, job.last_run_at, job.created_at]) {
    const theirs = isoOffsetMinutes(iso);
    if (theirs === null) continue;
    return theirs === local.offset(Date.parse(iso as string)) ? null : offsetName(theirs);
  }
  return null;
}

export type LastStatusWords = Pick<
  Strings,
  "jobLastOk" | "jobLastFailed" | "jobLastDeliveryFailed" | "jobLastDelivering" | "jobLastBlocked" | "jobLastStopped"
>;

/** A job's `last_status` as a short label. A value Hermes adds later is shown as it is written. */
export function lastStatusLabel(status: string | null | undefined, words: LastStatusWords): string {
  switch (status) {
    case "ok":
      return words.jobLastOk;
    case "error":
    // Not written by 0.23.6 or 1.0.0; the Android app reads them as a failed run too.
    case "failed":
    case "model_unreachable":
      return words.jobLastFailed;
    case "delivery_failed":
      return words.jobLastDeliveryFailed;
    case "delivery_queued":
      return words.jobLastDelivering;
    case "blocked_config":
      return words.jobLastBlocked;
    case "cancelled":
      return words.jobLastStopped;
    default:
      return status ?? "";
  }
}

export type JobStateWords = Pick<Strings, "jobScheduled" | "jobPaused" | "jobDone" | "jobError">;

/** A job's `state` (cron/jobs.py: scheduled, paused, completed, error) as a label; anything else as written. */
export function jobStateLabel(state: string | null | undefined, words: JobStateWords): string {
  switch (state) {
    case "scheduled":
    case "":
    case null:
    case undefined:
      return words.jobScheduled;
    case "paused":
      return words.jobPaused;
    case "completed":
      return words.jobDone;
    case "error":
      return words.jobError;
    default:
      return state;
  }
}

export type DeliverWords = Pick<Strings, "deliverLocal" | "deliverBot" | "inbox">;

/**
 * Where a job delivers, from its `deliver` id: the ids with a meaning of their own ("local", the
 * report inbox, a bot's own chat) in words, a platform by its name, anything else as written.
 * `platform` names a chat platform ("telegram" to "Telegram").
 */
export function deliverLabel(deliver: string | null | undefined, words: DeliverWords, platform: (id: string) => string): string {
  const id = (deliver ?? "").trim();
  if (!id) return "";
  if (id === "local") return words.deliverLocal;
  if (id === "inbox") return words.inbox;
  if (id.startsWith("bot-chat:") && id.length > 9) return fill(words.deliverBot, { name: id.slice(9) });
  return /^[a-z][a-z0-9_]*$/.test(id) ? platform(id) : id;
}

/**
 * The line under a run in a job's history. A run that delivered a report shows that report's first
 * words, which the app already holds for the inbox (`reports`, by session id): no request per run.
 * Without one, an agent run's own `preview` is the scheduler's wrapper around the prompt and is
 * left out; a script run's `preview` is its output and stays.
 */
export function runPreview(
  run: { id: string; source?: string | null; preview?: string | null },
  reports: ReadonlyMap<string, string>,
): string | null {
  const report = reports.get(run.id)?.trim();
  if (report) return report;
  const text = run.preview?.trim();
  if (!text) return null;
  if (run.source !== "cron_output" && /^\[(IMPORTANT|CURRENT RUN TIME):/.test(text)) return null;
  return text;
}
