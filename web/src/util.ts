import { currentLanguage } from "./languages";
import { RpcError } from "./gateway";
import { ApiUnavailable, HttpError, SignedOutError } from "./sdk";
import { t } from "./strings";

/** The UI language, also used for dates and times so they read like the rest of the text. */
export const language = currentLanguage();

/** API failures name the operation and status, without any response text or request parameters. */
export function message(e: unknown): string {
  if (e instanceof SignedOutError) return t.signedOutError;
  if (e instanceof ApiUnavailable) {
    const request = e.responseStatus ? `${e.request} (HTTP ${e.responseStatus})` : e.request;
    return t.apiUnavailable.replace("{request}", request);
  }
  if (e instanceof HttpError || e instanceof RpcError) {
    const request = e instanceof HttpError ? e.request : e.method;
    const status = e instanceof HttpError ? `HTTP ${e.status}` : `RPC ${e.code}`;
    return request ? t.apiRequestFailed.replace("{request}", request).replace("{status}", status) : status;
  }
  return e instanceof Error ? e.message : String(e);
}

export const errorText = message;

/** HTTP status of a failed request (`HttpError.status`). */
export function httpStatus(e: unknown): number | null {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Plain HTTP on a LAN address are not a secure context: no randomUUID there.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function relativeTime(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const diff = Date.now() / 1000 - seconds;
  if (diff < 60) return t.now;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d`;
  return new Date(seconds * 1000).toLocaleDateString(language);
}

// Made once: toLocale*String with options builds a new formatter on every call, and the
// transcript asks for a time on every row. Same locale and options, so the same words.
const clockFormat = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(language, { month: "long", day: "numeric", weekday: "short" });
const dayYearFormat = new Intl.DateTimeFormat(language, { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const shortFormat = new Intl.DateTimeFormat(language, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const shortYearFormat = new Intl.DateTimeFormat(language, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function clockTime(seconds: number): string {
  return clockFormat.format(new Date(seconds * 1000));
}

export function fullTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(language);
}

export function dayKey(seconds: number): string {
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function isYesterday(date: Date, today: Date) {
  // Compare calendar days even across a short or long daylight-saving day.
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  return date.toDateString() === yesterday.toDateString();
}

export function messageTime(seconds: number, today: Date): string {
  const date = new Date(seconds * 1000);
  if (date.toDateString() === today.toDateString()) return clockFormat.format(date);
  if (isYesterday(date, today)) return t.yesterday + " " + clockFormat.format(date);
  return (today.getFullYear() === date.getFullYear() ? shortFormat : shortYearFormat).format(date);
}

export function dayLabel(seconds: number, today = new Date()): string {
  const date = new Date(seconds * 1000);
  if (date.toDateString() === today.toDateString()) return t.today;
  if (isYesterday(date, today)) return t.yesterday;
  return (date.getFullYear() === today.getFullYear() ? dayFormat : dayYearFormat).format(date);
}

export function formatTokens(value: number | undefined | null): string {
  if (value === undefined || value === null) return "–";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

export function prettyJson(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return value;
      }
    }
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function clip(text: string, max = 8000): string {
  return text.length > max ? `${text.slice(0, max)}\n…` : text;
}

export function formatSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** An ISO time or epoch seconds as epoch seconds. */
export function toSeconds(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return value > 1e12 ? value / 1000 : value;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms / 1000;
}

/**
 * A date and time for lists and details alike: the time alone today, the day with it otherwise, the
 * year only when it is not this one. Never seconds.
 */
export function shortDateTime(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  const today = new Date();
  if (today.toDateString() === date.toDateString()) return clockFormat.format(date);
  return (today.getFullYear() === date.getFullYear() ? shortFormat : shortYearFormat).format(date);
}

/**
 * Hands the browser a file to save. Whatever type the bytes came with is dropped: the file is for
 * saving, and nothing should come to open it as a page of this site.
 */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name.split("/").pop() || "download";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
