// The UI languages, the same as the Android app's. Shared by main.tsx (which applies one) and
// Settings (which picks one). The browser's preferences decide unless one is picked here.

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "zh-TW", name: "繁體中文" },
  { code: "zh-CN", name: "简体中文" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
  { code: "es", name: "Español" },
  { code: "pt-BR", name: "Português (Brasil)" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
] as const;

export type Language = (typeof LANGUAGES)[number]["code"];

/** Where a language picked in Settings is kept, in this browser only. Absent: follow the browser. */
export const LANGUAGE_KEY = "talaria:language";

const isLanguage = (code: string | null): code is Language => LANGUAGES.some((l) => l.code === code);

/** The first of the browser's languages Talaria has, else English. */
export function browserLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const lower = tag.toLowerCase();
    const base = lower.split("-")[0];
    if (base === "zh") return /^zh-(tw|hk|mo)\b|^zh-hant\b/.test(lower) ? "zh-TW" : "zh-CN";
    if (base === "pt") return "pt-BR";
    const match = LANGUAGES.find((l) => l.code === base);
    if (match) return match.code;
  }
  return "en";
}

/** The language picked in Settings, or null to follow the browser. */
export function pickedLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return isLanguage(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** The language to show now. */
export function currentLanguage(): Language {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const languages = nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
  return pickedLanguage() ?? browserLanguage(languages);
}
