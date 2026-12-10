// Words for problems Hermes reports in a structured way: the `error_surface` of a failed turn and
// the warnings in a bot's config. Shapes: agent/error_surface.py and hermes_cli/config_issues.py.
import { t } from "./strings";
import type { Strings } from "./locales/en";
import { shortDateTime } from "./util";

/** What picks the hint under a failed turn. */
export interface ErrorSurface {
  layer?: string;
  code?: string;
  /** Epoch seconds when a rate limit or usage window lifts. */
  resetsAt?: number;
}

const str = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/**
 * The classification a `message.complete` with status `error`, or an `error` event, carries:
 * `error_surface` with its layer and code, else the payload's `failure_reason` or `code`.
 * Undefined when the payload has none of them.
 */
export function readSurface(payload: Record<string, unknown>): ErrorSurface | undefined {
  const raw = payload.error_surface;
  const surface = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const layer = str(surface.layer);
  const code = str(surface.code) ?? str(payload.failure_reason) ?? str(payload.code);
  const resets = surface.resets_at;
  const resetsAt = typeof resets === "number" && Number.isFinite(resets) && resets > 0 ? resets : undefined;
  if (!layer && !code) return undefined;
  return { ...(layer ? { layer } : {}), ...(code ? { code } : {}), ...(resetsAt ? { resetsAt } : {}) };
}

const LAYER_HINTS = new Map<string, keyof Strings>([
  ["auth", "errHintAuth"],
  ["billing", "errHintBilling"],
  ["endpoint", "errHintEndpoint"],
  ["streaming", "errHintStreaming"],
  ["gateway", "errHintGateway"],
  ["disk", "errHintDisk"],
  ["provider", "errHintProvider"],
]);

const CONTEXT_CODES = new Set(["context_overflow", "payload_too_large"]);

/** One short sentence on what to do about a failed turn; undefined for a layer this page does not know. */
export function errorHint(surface: ErrorSurface | undefined, now = Date.now() / 1000): string | undefined {
  if (!surface) return undefined;
  if (surface.code && CONTEXT_CODES.has(surface.code)) return t.errHintContext;
  if (surface.resetsAt && surface.resetsAt > now) return t.errHintRetryAfter.replace("{time}", shortDateTime(surface.resetsAt));
  if (surface.code === "provider_not_configured") return t.errHintNoProvider;
  const key = surface.layer ? LAYER_HINTS.get(surface.layer) : undefined;
  return key ? t[key] : undefined;
}

export interface ConfigIssue {
  severity: string;
  message: string;
  hint: string;
}

/** The `issues` of `GET /api/config/issues`, keeping the entries that have a message. */
export function readIssues(value: unknown): ConfigIssue[] {
  const list = (value as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && !!str(item.message))
    .map((item) => ({ severity: str(item.severity) ?? "warning", message: String(item.message), hint: str(item.hint) ?? "" }));
}

/** A config issue's severity in words; Hermes sends `error` or `warning`, anything else is shown as sent. */
export function severityLabel(severity: string): string {
  if (severity === "error") return t.configError;
  if (severity === "warning") return t.configWarning;
  return severity;
}
