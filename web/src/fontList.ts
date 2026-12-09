// What the Font menu in Settings offers besides the three presets: the fonts found on this device,
// and a fixed list of families from Google Fonts. Showing the menu asks the network for nothing:
//
//   fonts on this device   a list of well-known names, each tried by measuring a line of text
//                          on a canvas, in this page, with and without the font. Where the browser
//                          offers `queryLocalFonts`, the reader may ask for every installed font;
//                          the browser shows its own permission prompt first.
//   Google Fonts families  written out below. Picking one loads it only while the reader has the
//                          "Load a font from Google Fonts" switch on (googleFont.ts).
//
// A pick is one of the menu's values ("system", "device:Georgia", "google:Inter", …). It is turned
// into the same stored choice as before (fontChoice.ts), so a choice made before the menu existed
// still shows as the right entry.
import { cssString, fontName, googleFamilyOf, type FontChoice } from "./fontChoice";

/** What a font is mostly for, so that a reader's own script comes first in the menu. */
export type Script = "latin" | "zh-Hant" | "zh-Hans" | "ja" | "ko";

export interface ListedFont {
  name: string;
  script: Script;
}

const of = (script: Script, names: string[]): ListedFont[] => names.map((name) => ({ name, script }));

/**
 * Names tried on this device: what macOS, Windows, Linux and Android come with, and a few fonts
 * people often install. Only those found are shown. Each must pass `fontName`.
 */
export const DEVICE_CANDIDATES: readonly ListedFont[] = [
  ...of("latin", [
    // Sans
    "Helvetica Neue",
    "Helvetica",
    "Avenir Next",
    "Avenir",
    "Optima",
    "Gill Sans",
    "Futura",
    "Segoe UI",
    "Calibri",
    "Candara",
    "Corbel",
    "Bahnschrift",
    "Arial",
    "Verdana",
    "Tahoma",
    "Trebuchet MS",
    "Roboto",
    "Noto Sans",
    "Ubuntu",
    "Cantarell",
    "DejaVu Sans",
    "Liberation Sans",
    "Droid Sans",
    "Inter",
    "Fira Sans",
    "IBM Plex Sans",
    // Serif
    "Charter",
    "Palatino",
    "Baskerville",
    "Hoefler Text",
    "Georgia",
    "Times New Roman",
    "Cambria",
    "Constantia",
    "Sitka Text",
    "Noto Serif",
    "DejaVu Serif",
    "Liberation Serif",
    // Fixed width
    "Menlo",
    "Monaco",
    "SF Mono",
    "Consolas",
    "Cascadia Code",
    "Cascadia Mono",
    "Courier New",
    "Roboto Mono",
    "Noto Sans Mono",
    "Ubuntu Mono",
    "DejaVu Sans Mono",
    "Liberation Mono",
    "Droid Sans Mono",
    "JetBrains Mono",
    "Fira Code",
    "Source Code Pro",
  ]),
  ...of("zh-Hant", [
    "PingFang TC",
    "PingFang HK",
    "Heiti TC",
    "Songti TC",
    "Kaiti TC",
    "Microsoft JhengHei",
    "Microsoft JhengHei UI",
    "PMingLiU",
    "MingLiU",
    "DFKai-SB",
    "Noto Sans CJK TC",
    "Noto Serif CJK TC",
    "Noto Sans TC",
    "Noto Serif TC",
    "Source Han Sans TC",
    "Source Han Serif TC",
    "LXGW WenKai TC",
  ]),
  ...of("zh-Hans", [
    "PingFang SC",
    "Heiti SC",
    "Songti SC",
    "Kaiti SC",
    "Microsoft YaHei",
    "Microsoft YaHei UI",
    "DengXian",
    "SimSun",
    "SimHei",
    "KaiTi",
    "FangSong",
    "Noto Sans CJK SC",
    "Noto Serif CJK SC",
    "Noto Sans SC",
    "Noto Serif SC",
    "Source Han Sans SC",
    "Source Han Serif SC",
    "WenQuanYi Micro Hei",
    "WenQuanYi Zen Hei",
    "LXGW WenKai",
  ]),
  ...of("ja", [
    "Hiragino Sans",
    "Hiragino Kaku Gothic ProN",
    "Hiragino Maru Gothic ProN",
    "Hiragino Mincho ProN",
    "Yu Gothic",
    "Yu Gothic UI",
    "Yu Mincho",
    "Meiryo",
    "BIZ UDGothic",
    "BIZ UDMincho",
    "Noto Sans CJK JP",
    "Noto Serif CJK JP",
    "Noto Sans JP",
    "Noto Serif JP",
  ]),
  ...of("ko", [
    "Apple SD Gothic Neo",
    "AppleMyungjo",
    "Malgun Gothic",
    "Batang",
    "Noto Sans CJK KR",
    "Noto Serif CJK KR",
    "Noto Sans KR",
    "Noto Serif KR",
    "Nanum Gothic",
  ]),
];

/**
 * Families offered from Google Fonts, by the name Google lists them under. Each was asked of
 * fonts.googleapis.com/css2 with the address the page uses (googleFontsUrl) and answered with the
 * stylesheet; a name Google does not know is answered with an error. Check a name the same way
 * before adding it. Google answers also for a family with no medium weight: it sends the regular.
 */
export const GOOGLE_FAMILIES: readonly ListedFont[] = [
  ...of("latin", [
    // Sans
    "Inter",
    "Roboto",
    "Open Sans",
    "Noto Sans",
    "Lato",
    "Source Sans 3",
    "IBM Plex Sans",
    "Work Sans",
    "Nunito",
    "Figtree",
    "Atkinson Hyperlegible",
    "Lexend",
    // Serif
    "Noto Serif",
    "Source Serif 4",
    "Merriweather",
    "Lora",
    "EB Garamond",
    "Literata",
    // Fixed width
    "JetBrains Mono",
    "Roboto Mono",
    "Source Code Pro",
    "IBM Plex Mono",
  ]),
  ...of("zh-Hant", ["Noto Sans TC", "Noto Serif TC", "Noto Sans HK", "LXGW WenKai TC", "Chiron Hei HK", "Huninn", "Iansui"]),
  ...of("zh-Hans", ["Noto Sans SC", "Noto Serif SC"]),
  ...of("ja", ["Noto Sans JP", "Noto Serif JP", "Zen Maru Gothic", "M PLUS Rounded 1c", "BIZ UDPGothic", "Shippori Mincho", "Klee One"]),
  ...of("ko", ["Noto Sans KR", "Noto Serif KR", "Nanum Gothic", "Gowun Dodum"]),
];

export const isGoogleListed = (family: string) => GOOGLE_FAMILIES.some((f) => f.name === family);

/** The script a UI language reads in. */
export function scriptOf(language: string): Script {
  const code = language.toLowerCase();
  if (code.startsWith("zh")) return /^zh-(cn|sg|hans)/.test(code) ? "zh-Hans" : "zh-Hant";
  if (code.startsWith("ja")) return "ja";
  if (code.startsWith("ko")) return "ko";
  return "latin";
}

const base = (script: Script) => script.split("-")[0];
/** 0 for the reader's own script, 1 for its sibling (the other Chinese), 2 for the rest. */
const distance = (script: Script, own: Script) => (script === own ? 0 : base(script) === base(own) ? 1 : 2);

/** The list with the reader's own script first, then its sibling, then the rest as written. */
export function ownScriptFirst<T extends { script: Script }>(list: readonly T[], own: Script): T[] {
  return [...list].sort((a, b) => distance(a.script, own) - distance(b.script, own));
}

/** The Google families as the menu's groups: one for Latin and one per language, the reader's own first. */
export function googleGroups(own: Script): { label: string; families: string[] }[] {
  const groups = [
    { script: "latin" as Script, label: "", scripts: ["latin"] },
    { script: (own === "zh-Hans" ? "zh-Hans" : "zh-Hant") as Script, label: "中文", scripts: ["zh-Hant", "zh-Hans"] },
    { script: "ja" as Script, label: "日本語", scripts: ["ja"] },
    { script: "ko" as Script, label: "한국어", scripts: ["ko"] },
  ];
  return ownScriptFirst(groups, own).map((group) => ({
    label: group.label,
    families: ownScriptFirst(
      GOOGLE_FAMILIES.filter((f) => group.scripts.includes(f.script)),
      own,
    ).map((f) => f.name),
  }));
}

// ---- Finding fonts on this device ----------------------------------------------------------------

/** A line with narrow and wide Latin letters and one character each of Chinese, Japanese and Korean. */
const SAMPLE = "mmmmmmmmmmlli10 永國あ한";
const GENERICS = ["monospace", "sans-serif", "serif"] as const;
/** A name no device has: if this one "is found", the measurements cannot be trusted. */
const NO_SUCH_FONT = "Talaria No Such Font 7c1e";

/**
 * Which of `names` are on this device, given `measure`, the width of the sample line in a CSS font
 * list. A font is there when putting it in front of one of the generic families changes the width.
 * (Three generics, so a font that is itself the device's serif or monospace is still found.) When
 * a made-up name seems to be there too, the browser is blurring its measurements, and nothing is
 * reported rather than everything.
 */
export function presentFonts(names: readonly string[], measure: (families: string) => number): string[] {
  const plain = GENERICS.map((generic) => measure(generic));
  const present = (name: string) => GENERICS.some((generic, i) => measure(`${cssString(name)}, ${generic}`) !== plain[i]);
  if (present(NO_SUCH_FONT)) return [];
  return names.filter(present);
}

let found: string[] | null = null;

/** The candidates present on this device, measured once on a canvas. Empty where that is not possible. */
export function deviceFonts(): string[] {
  if (found) return found;
  found = [];
  try {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      const measure = (families: string) => {
        context.font = `72px ${families}`;
        return context.measureText(SAMPLE).width;
      };
      found = presentFonts(
        DEVICE_CANDIDATES.map((f) => f.name),
        measure,
      );
    }
  } catch {
    // No list; any font can still be named under "Other".
  }
  return found;
}

/** The candidates found, the reader's own script first. */
export function deviceFontsFor(own: Script, names: readonly string[] = deviceFonts()): string[] {
  return ownScriptFirst(
    DEVICE_CANDIDATES.filter((f) => names.includes(f.name)),
    own,
  ).map((f) => f.name);
}

/** Names as the menu can offer them: usable as a font name, no hidden system faces, each once, in order. */
export function cleanFontNames(names: readonly unknown[]): string[] {
  const clean = new Set<string>();
  for (const raw of names) {
    const name = fontName(raw);
    if (name && !name.startsWith(".")) clean.add(name);
  }
  return [...clean].sort((a, b) => a.localeCompare(b));
}

type LocalFontQuery = () => Promise<{ family: string }[]>;
const localFontQuery = (): LocalFontQuery | undefined => (window as unknown as { queryLocalFonts?: LocalFontQuery }).queryLocalFonts;

/** Whether the browser can list every installed font (after asking the reader itself). */
export const canListLocalFonts = () => typeof window !== "undefined" && typeof localFontQuery() === "function";

/**
 * Every installed family, from the browser's Local Font Access. The browser asks the reader first;
 * null when they say no, or the browser refuses for any other reason.
 */
export async function allLocalFonts(): Promise<string[] | null> {
  try {
    const fonts = await localFontQuery()!.call(window);
    const names = cleanFontNames(fonts.map((f) => f.family));
    return names.length ? names : null;
  } catch {
    return null;
  }
}

// ---- The menu's values ---------------------------------------------------------------------------

/** "other": a name typed for an installed font. "google-other": a name typed for a Google family. */
export const PICK_OTHER = "other";
export const PICK_GOOGLE_OTHER = "google-other";
export const devicePick = (name: string) => `device:${name}`;
export const googlePick = (family: string) => `google:${family}`;
export const isGooglePick = (pick: string) => pick === PICK_GOOGLE_OTHER || pick.startsWith("google:");

/** The menu entry that stands for a stored choice, given the device fonts the menu lists. */
export function fontPickOf(choice: FontChoice, device: readonly string[]): string {
  const google = googleFamilyOf(choice);
  if (google) return isGoogleListed(google) ? googlePick(google) : PICK_GOOGLE_OTHER;
  if (choice.face !== "custom") return choice.face;
  return choice.custom && device.includes(choice.custom) ? devicePick(choice.custom) : PICK_OTHER;
}

/**
 * The choice after an entry is picked. A Google entry is taken only while the reader has the switch
 * on: with it off the answer is null, nothing changes, and the switch is theirs to turn. Picking
 * anything that is not from Google lets go of the Google family, so nothing more is asked of Google.
 */
export function applyFontPick(choice: FontChoice, pick: string): FontChoice | null {
  if (pick === "system" || pick === "serif" || pick === "mono") return { ...choice, face: pick, googleFamily: "" };
  if (pick === PICK_OTHER) return { ...choice, face: "custom", googleFamily: "" };
  if (pick.startsWith("device:")) {
    const name = fontName(pick.slice("device:".length));
    return name ? { ...choice, face: "custom", custom: name, googleFamily: "" } : choice;
  }
  if (isGooglePick(pick)) {
    if (!choice.google) return null;
    const family = pick === PICK_GOOGLE_OTHER ? null : fontName(pick.slice("google:".length));
    return family ? { ...choice, googleFamily: family } : choice;
  }
  return choice;
}
