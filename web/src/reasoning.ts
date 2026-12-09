import type { ModelCapabilities } from "./api";

const DEFAULT_LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh"];

export function reasoningChoices(capabilities?: ModelCapabilities, current?: string) {
  const declared = capabilities?.reasoning_efforts;
  const levels = declared?.length ? declared : DEFAULT_LEVELS;
  const choices = levels
    .filter((level) => level !== "none" || capabilities?.can_disable_reasoning !== false)
    .map((level) => ({ level, available: true }));
  if (current && !choices.some((choice) => choice.level === current)) {
    choices.push({ level: current, available: false });
  }
  return choices;
}
