// Ready-made scheduled jobs ("blueprints"): `GET /api/cron/blueprints` lists them as forms, and
// `POST /api/cron/blueprints/instantiate` fills one and creates the job. Shapes: hermes-talaria
// docs/api/05-tasks-ops.md. Hermes 0.23.6 and 1.0.0 answer alike (1.0.0 adds a `prefill` this
// app does not need). The titles, labels and help come from Hermes, in English.
import { deliverLabel, type DeliverWords } from "./jobText";
import type { CronJob } from "./ops";
import { sdk, selectedProfile } from "./sdk";
import type { Strings } from "./strings";

export interface BlueprintField {
  name: string;
  /** "time" (HH:MM), "enum", "weekdays" (a preset) or "text". */
  type: string;
  label: string;
  default?: unknown;
  options?: string[];
  optional?: boolean;
  /** False when the options are suggestions and any value is accepted (the `deliver` field). */
  strict?: boolean;
  help?: string;
}

export interface Blueprint {
  key: string;
  title: string;
  description?: string;
  category?: string;
  fields?: BlueprintField[];
}

/**
 * The bot whose templates and jobs these are. Unlike the other cron routes, instantiate takes
 * `default` when no profile is named, not the gateway's own, so it is always sent; the list is
 * asked for the same one, since a profile's plugins add templates of their own.
 */
const owner = () => selectedProfile() ?? "default";

export const listBlueprints = () =>
  sdk
    .fetchJSON<{ blueprints?: Blueprint[] }>(`/api/cron/blueprints?profile=${encodeURIComponent(owner())}`)
    .then((r) => r.blueprints ?? []);

/** The created job. A field Hermes refuses is a 422 whose detail names it. */
export const instantiateBlueprint = (blueprint: Blueprint, values: Record<string, string>) =>
  sdk.fetchJSON<CronJob>(`/api/cron/blueprints/instantiate?profile=${encodeURIComponent(owner())}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blueprint: blueprint.key, values: blueprintValues(blueprint, values) }),
  });

/** What each field starts as: its default as text, or empty. */
export function blueprintInitial(blueprint: Blueprint): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of blueprint.fields ?? []) {
    const value = field.default;
    values[field.name] = value === null || value === undefined || typeof value === "object" ? "" : String(value);
  }
  return values;
}

/** The filled fields to send. A blank one is left out, so Hermes uses its default or says it is missing. */
export function blueprintValues(blueprint: Blueprint, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of blueprint.fields ?? []) {
    const value = values[field.name]?.trim();
    if (value) out[field.name] = value;
  }
  return out;
}

/** Whether every field that is not optional has a value. */
export const blueprintReady = (blueprint: Blueprint, values: Record<string, string>) =>
  (blueprint.fields ?? []).every((field) => field.optional || !!values[field.name]?.trim());

/** How a field is filled in: a closed list, free text with suggestions, a time of day, or text. */
export function fieldControl(field: BlueprintField): "select" | "suggest" | "time" | "text" {
  if (field.options?.length) return field.strict === false ? "suggest" : "select";
  return field.type === "time" ? "time" : "text";
}

export type OptionWords = DeliverWords & Pick<Strings, "deliverOrigin" | "schedEveryDay" | "tplWeekdays" | "tplWeekends">;

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** An option in words: where to deliver, the weekday presets and single days (in `locale`); anything else as Hermes wrote it. */
export function optionLabel(field: BlueprintField, option: string, words: OptionWords, platform: (id: string) => string, locale = "en"): string {
  if (field.name === "deliver") return option === "origin" ? words.deliverOrigin : deliverLabel(option, words, platform) || option;
  if (field.type === "weekdays") {
    const preset = ({ everyday: words.schedEveryDay, weekdays: words.tplWeekdays, weekends: words.tplWeekends } as Record<string, string>)[option];
    if (preset) return preset;
  }
  const day = DAYS.indexOf(option.toLowerCase());
  // 2023-01-01 was a Sunday.
  if (day >= 0) return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(new Date(2023, 0, 1 + day));
  return option;
}
