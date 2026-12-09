import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cronWeekdays,
  deliverLabel,
  describeSchedule,
  isoOffsetMinutes,
  jobStateLabel,
  lastStatusLabel,
  runPreview,
  scheduleZone,
  type DescribeOptions,
} from "../src/jobText";
import de from "../src/locales/de";
import en from "../src/locales/en";
import es from "../src/locales/es";
import fr from "../src/locales/fr";
import it from "../src/locales/it";
import ja from "../src/locales/ja";
import ko from "../src/locales/ko";
import ptBR from "../src/locales/pt-BR";
import zhCN from "../src/locales/zh-CN";
import zhTW from "../src/locales/zh-TW";

const when = (seconds: number) => `<${new Date(seconds * 1000).toISOString()}>`;
const english: DescribeOptions = { words: en, locale: "en", when };
// The page writes a time of day this way (util.ts `clockTime`), whatever the engine puts between the digits and AM.
const at = (hour: number, minute: number, locale = "en") =>
  new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(2001, 0, 1, hour, minute));
const cron = (expr: string, options = english) => describeSchedule({ kind: "cron", expr }, options);

test("an interval is said in the largest unit that divides it", () => {
  const every = (minutes: number) => describeSchedule({ kind: "interval", minutes }, english);
  assert.equal(every(1), "Every minute");
  assert.equal(every(30), "Every 30 minutes");
  assert.equal(every(60), "Every hour");
  assert.equal(every(90), "Every 90 minutes");
  assert.equal(every(120), "Every 2 hours");
  assert.equal(every(1440), "Every day");
  assert.equal(every(4320), "Every 3 days");
  assert.equal(every(0), null);
  assert.equal(every(2.5), null);
});

test("a one-shot names its time through the page's own date", () => {
  assert.equal(describeSchedule({ kind: "once", run_at: "2026-02-03T14:00:00+00:00" }, english), "Once, <2026-02-03T14:00:00.000Z>");
  assert.equal(describeSchedule({ kind: "once", run_at: "soon" }, english), null);
});

test("cron: every N minutes and hours", () => {
  assert.equal(cron("* * * * *"), "Every minute");
  assert.equal(cron("*/1 * * * *"), "Every minute");
  assert.equal(cron("*/15 * * * *"), "Every 15 minutes");
  assert.equal(cron("0 * * * *"), "Every hour");
  assert.equal(cron("30 * * * *"), "Every hour at :30");
  assert.equal(cron("5 * * * *"), "Every hour at :05");
  assert.equal(cron("0 */2 * * *"), "Every 2 hours");
  assert.equal(cron("0 */1 * * *"), "Every hour");
});

test("cron: a time of day, daily and by weekday", () => {
  assert.equal(cron("0 9 * * *"), `Every day at ${at(9, 0)}`);
  assert.equal(cron("30 18 * * *"), `Every day at ${at(18, 30)}`);
  assert.equal(cron("0 9 * * 1-5"), `Weekdays at ${at(9, 0)}`);
  assert.equal(cron("0 9 * * mon-fri"), `Weekdays at ${at(9, 0)}`);
  assert.equal(cron("0 9 * * 1,2,3,4,5"), `Weekdays at ${at(9, 0)}`);
  assert.equal(cron("0 10 * * 0,6"), `Weekends at ${at(10, 0)}`);
  assert.equal(cron("0 10 * * 6,7"), `Weekends at ${at(10, 0)}`);
  assert.equal(cron("0 10 * * SAT,SUN"), `Weekends at ${at(10, 0)}`);
  assert.equal(cron("0 9 * * 0-6"), `Every day at ${at(9, 0)}`);
  assert.equal(cron("0 9 * * 1"), `Monday at ${at(9, 0)}`);
  assert.equal(cron("0 9 * * 1,3,5"), `Monday, Wednesday, and Friday at ${at(9, 0)}`);
  assert.equal(cron("15 7 * * 0"), `Sunday at ${at(7, 15)}`);
  assert.equal(cron("0 8 * * 2-4"), `Tuesday, Wednesday, and Thursday at ${at(8, 0)}`);
});

test("cron: a day of the month", () => {
  assert.equal(cron("0 9 1 * *"), `Day 1 of every month at ${at(9, 0)}`);
  assert.equal(cron("30 6 15 * *"), `Day 15 of every month at ${at(6, 30)}`);
});

test("cron: shapes it does not know give null, so what Hermes wrote is shown alone", () => {
  for (const expr of [
    "0 9 1 1 *", // a month
    "0 9 1 * 1", // a day of the month and a weekday
    "0 9,18 * * *", // two hours
    "0-30 9 * * *", // a range of minutes
    "*/90 * * * *", // a step cron does not have
    "0 */30 * * *",
    "0 9 * * 5-1", // a backwards range
    "0 9 * * 8",
    "0 9 * * funday",
    "0 9 32 * *",
    "0 9 L * *",
    "0 0 9 * * *", // six fields
    "@daily",
    "",
  ]) {
    assert.equal(cron(expr), null, expr);
  }
  assert.equal(describeSchedule({ kind: "something_new", expr: "0 9 * * *" }, english), null);
  assert.equal(describeSchedule({ kind: "cron" }, english), null);
  assert.equal(describeSchedule(null, english), null);
  assert.equal(describeSchedule(undefined, english), null);
});

test("a time of day names its zone when that is not the browser's", () => {
  const abroad = { ...english, zone: "Asia/Taipei" };
  assert.equal(cron("0 9 * * *", abroad), `Every day at ${at(9, 0)} (Asia/Taipei)`);
  assert.equal(cron("0 9 * * 1-5", abroad), `Weekdays at ${at(9, 0)} (Asia/Taipei)`);
  // No clock time, no zone.
  assert.equal(cron("*/15 * * * *", abroad), "Every 15 minutes");
  assert.equal(describeSchedule({ kind: "interval", minutes: 60 }, abroad), "Every hour");
});

test("every language has the words, and weekdays come in that language", () => {
  const tables = { en, de, es, fr, it, ja, ko, "pt-BR": ptBR, "zh-CN": zhCN, "zh-TW": zhTW };
  for (const [locale, words] of Object.entries(tables)) {
    const options = { words, locale, when };
    for (const schedule of [
      { kind: "interval", minutes: 45 },
      { kind: "interval", minutes: 180 },
      { kind: "once", run_at: "2026-02-03T14:00:00Z" },
      { kind: "cron", expr: "*/10 * * * *" },
      { kind: "cron", expr: "20 * * * *" },
      { kind: "cron", expr: "0 9 * * *" },
      { kind: "cron", expr: "0 9 * * 1-5" },
      { kind: "cron", expr: "0 9 * * 0,6" },
      { kind: "cron", expr: "0 9 * * 1,3" },
      { kind: "cron", expr: "0 9 5 * *" },
    ]) {
      const text = describeSchedule(schedule, options);
      assert.ok(text, `${locale} ${JSON.stringify(schedule)}`);
      assert.ok(!/[{}]/.test(text), `${locale}: a placeholder was left in "${text}"`);
    }
    const monday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(new Date(2023, 0, 2));
    const listed = describeSchedule({ kind: "cron", expr: "0 9 * * 1,3" }, options) ?? "";
    assert.ok(listed.toLocaleLowerCase(locale).includes(monday.toLocaleLowerCase(locale)), `${locale}: ${listed}`);
    assert.ok(listed.includes(at(9, 0, locale)), `${locale}: ${listed}`);
  }
  assert.equal(describeSchedule({ kind: "cron", expr: "0 9 * * 1,3" }, { words: fr, locale: "fr", when }), `Lundi et mercredi à ${at(9, 0, "fr")}`);
});

test("cronWeekdays reads lists, ranges and names, Monday first", () => {
  assert.deepEqual(cronWeekdays("1-5"), [1, 2, 3, 4, 5]);
  assert.deepEqual(cronWeekdays("0,6"), [6, 0]);
  assert.deepEqual(cronWeekdays("7"), [0]);
  assert.deepEqual(cronWeekdays("5-7"), [5, 6, 0]);
  assert.deepEqual(cronWeekdays("sun,TUE"), [2, 0]);
  assert.deepEqual(cronWeekdays("3,1,3"), [1, 3]);
  assert.equal(cronWeekdays("1-0"), null);
  assert.equal(cronWeekdays("*/2"), null);
  assert.equal(cronWeekdays("1-3-5"), null);
  assert.equal(cronWeekdays(""), null);
});

test("isoOffsetMinutes reads the offset a time ends with", () => {
  assert.equal(isoOffsetMinutes("2026-02-03T09:00:00+08:00"), 480);
  assert.equal(isoOffsetMinutes("2026-02-03T09:00:00.123456-05:30"), -330);
  assert.equal(isoOffsetMinutes("2026-02-03T09:00:00Z"), 0);
  assert.equal(isoOffsetMinutes("2026-02-03T09:00:00+0200"), 120);
  assert.equal(isoOffsetMinutes("2026-02-03T09:00:00"), null);
  assert.equal(isoOffsetMinutes("2026-02-03"), null);
  assert.equal(isoOffsetMinutes(null), null);
});

test("scheduleZone names the job's clock only when the browser's differs", () => {
  const utc = { zone: "UTC", offset: () => 0 };
  const taipei = { zone: "Asia/Taipei", offset: () => 480 };
  // The job's own zone wins.
  assert.equal(scheduleZone({ timezone: "Asia/Taipei", next_run_at: "2026-02-03T09:00:00+08:00" }, utc), "Asia/Taipei");
  assert.equal(scheduleZone({ timezone: "Asia/Taipei" }, taipei), null);
  // Otherwise the offset Hermes wrote its times with.
  assert.equal(scheduleZone({ next_run_at: "2026-02-03T09:00:00+08:00" }, utc), "UTC+8");
  assert.equal(scheduleZone({ next_run_at: "2026-02-03T09:00:00+08:00" }, taipei), null);
  assert.equal(scheduleZone({ next_run_at: "2026-02-03T09:00:00+00:00" }, taipei), "UTC");
  assert.equal(scheduleZone({ next_run_at: null, last_run_at: "2026-02-03T09:00:00-03:30" }, utc), "UTC−3:30");
  // Nothing to go by: say nothing.
  assert.equal(scheduleZone({ next_run_at: "2026-02-03T09:00:00" }, taipei), null);
  assert.equal(scheduleZone({}, taipei), null);
  assert.equal(scheduleZone({ timezone: 8 }, taipei), null);
});

test("lastStatusLabel names every status Hermes writes and leaves a new one as written", () => {
  assert.equal(lastStatusLabel("ok", en), "Succeeded");
  assert.equal(lastStatusLabel("error", en), "Failed");
  assert.equal(lastStatusLabel("failed", en), "Failed");
  assert.equal(lastStatusLabel("model_unreachable", en), "Failed");
  assert.equal(lastStatusLabel("delivery_failed", en), "Delivery failed");
  assert.equal(lastStatusLabel("delivery_queued", en), "Delivering");
  assert.equal(lastStatusLabel("blocked_config", en), "Needs setup");
  assert.equal(lastStatusLabel("cancelled", en), "Stopped");
  assert.equal(lastStatusLabel("something_new", en), "something_new");
  assert.equal(lastStatusLabel(null, en), "");
  assert.equal(lastStatusLabel(undefined, en), "");
});

test("jobStateLabel names the four states and leaves a new one as written", () => {
  assert.equal(jobStateLabel("scheduled", en), "Scheduled");
  assert.equal(jobStateLabel(undefined, en), "Scheduled");
  assert.equal(jobStateLabel("paused", en), en.jobPaused);
  assert.equal(jobStateLabel("completed", en), en.jobDone);
  assert.equal(jobStateLabel("error", en), en.jobError);
  assert.equal(jobStateLabel("retrying", en), "retrying");
});

test("deliverLabel says where a job delivers", () => {
  const platform = (id: string) => (id === "telegram" ? "Telegram" : id);
  assert.equal(deliverLabel("local", en, platform), "Save only");
  assert.equal(deliverLabel("inbox", en, platform), "Inbox");
  assert.equal(deliverLabel("bot-chat:coder", en, platform), "The bot chat of coder");
  assert.equal(deliverLabel("telegram", en, platform), "Telegram");
  assert.equal(deliverLabel("telegram:-100123:7", en, platform), "telegram:-100123:7");
  assert.equal(deliverLabel("bot-chat:", en, platform), "bot-chat:");
  assert.equal(deliverLabel("", en, platform), "");
  assert.equal(deliverLabel(null, en, platform), "");
});

test("runPreview shows the delivered report, never the scheduler's wrapper", () => {
  const none = new Map<string, string>();
  const wrapper = "[IMPORTANT: You are running as a scheduled cron job. DELIVERY: Your final response will be automatically";
  assert.equal(runPreview({ id: "a", source: "cron", preview: wrapper }, none), null);
  assert.equal(runPreview({ id: "a", source: "cron", preview: `  ${wrapper}` }, none), null);
  assert.equal(runPreview({ id: "a", source: "cron", preview: '[IMPORTANT: The user has invoked the "daily" skill' }, none), null);
  // The report the inbox already holds for that run.
  assert.equal(runPreview({ id: "a", source: "cron", preview: wrapper }, new Map([["a", " Three new issues today. "]])), "Three new issues today.");
  assert.equal(runPreview({ id: "b", source: "cron", preview: wrapper }, new Map([["a", "Three new issues today."]])), null);
  // A script's output is the run's own words.
  assert.equal(runPreview({ id: "c", source: "cron_output", preview: "[IMPORTANT] disk is 91% full" }, none), "[IMPORTANT] disk is 91% full");
  assert.equal(runPreview({ id: "c", source: "cron", preview: "Summarise the open pull requests" }, none), "Summarise the open pull requests");
  assert.equal(runPreview({ id: "c", preview: "" }, none), null);
  assert.equal(runPreview({ id: "c", preview: null }, none), null);
});
