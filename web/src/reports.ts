// Scheduled reports put into a chat: parsing only, no browser or network access (tested in test/).
// Android: chat/ScheduledReport.kt.

/** Talaria's Bot Chat delivery (`cron/scheduler_delivery.py`, `bot_chat_message`). */
const BOT_CHAT_PREFIX = '[Cronjob "';
const BOT_CHAT_NAME_END = '" output — ';
/** Stock Hermes, `attach_to_session` / `cron.mirror_delivery`: a copy put in the target chat. */
const MIRROR_PREFIX = "[Cron delivery: ";

export interface ScheduledReport {
  job: string;
  body: string;
}

/** The job and body of a delivered report, or null when `text` is not one. */
export function parseReport(text: string): ScheduledReport | null {
  const header = text.split("\n", 1)[0].replace(/\r$/, "");
  let job: string | null = null;
  if (text.startsWith(BOT_CHAT_PREFIX) && header.endsWith("]")) {
    const rest = header.slice(BOT_CHAT_PREFIX.length);
    const end = rest.lastIndexOf(BOT_CHAT_NAME_END);
    job = end > 0 ? rest.slice(0, end) : null;
  } else if (text.startsWith(MIRROR_PREFIX) && header.endsWith("]")) {
    job = header.slice(MIRROR_PREFIX.length, -1);
  }
  if (!job) return null;
  const nl = text.indexOf("\n");
  return { job, body: (nl < 0 ? "" : text.slice(nl + 1)).replace(/\r\n/g, "\n").trim() };
}

/** A few plain lines of a report for a collapsed card: Markdown marks and blank lines removed. */
export function reportPreview(body: string, lines = 3): string {
  return body
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/, "")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/(\*\*|__|\*|_|`)/g, "")
        .trim(),
    )
    .filter((line) => line && !/^(```|---+|\|?[-:| ]+\|?)$/.test(line))
    .slice(0, lines)
    .join("\n");
}
