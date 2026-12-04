// The plugin's entry, loaded by the dashboard as a classic script. It registers the tab at once
// (the dashboard expects that) and fetches the app itself as an ES module, so the screens used
// now and then (settings, files, schedules, boards) can arrive later in chunks of their own.
// The dashboard sends plugin files uncompressed and uncached: what is left out here is saved on
// every visit.
import { currentLanguage } from "./languages";
import { registry, sdk } from "./sdk";

const React = sdk.React;
const script = document.currentScript as HTMLScriptElement | null;
const base = script?.src ? script.src.replace(/index\.js(\?.*)?$/, "") : "";

type Component = (props: Record<string, unknown>) => unknown;
let loaded: Component | null = null;
let loading: Promise<Component> | null = null;

// English is built into the app; another language is fetched with it, and only that one.
const language = currentLanguage();

type AppModule = { App: Component; setStrings: (table: object) => void };

function load(): Promise<Component> {
  if (!loading) {
    const app = import(/* next to this file */ `${base}app/main.js`) as Promise<AppModule>;
    const strings =
      language === "en"
        ? Promise.resolve(null)
        : (import(`${base}app/locales/${language}.js`) as Promise<{ default: object }>).then((m) => m.default);
    loading = Promise.all([app, strings]).then(([m, table]) => {
      if (table) m.setStrings(table);
      return (loaded = m.App);
    });
    loading.catch(() => (loading = null));
  }
  return loading;
}
// Start at once: the tab is usually opened right away.
load().catch(() => {});

function dark(): boolean {
  try {
    const saved = localStorage.getItem("talaria:theme");
    if (saved === "dark" || saved === "light") return saved === "dark";
  } catch {
    // The system's setting decides.
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function Talaria(props: Record<string, unknown>) {
  const [App, setApp] = React.useState<Component | null>(() => loaded);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (App) return;
    let live = true;
    load()
      .then((c) => live && setApp(() => c))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [App]);
  if (App) return React.createElement(App as any, props);
  return React.createElement(
    "div",
    { className: `tl-root tl-booting ${dark() ? "tl-dark" : ""}` },
    failed
      ? React.createElement(
          "div",
          { className: "tl-boot-failed" },
          "Talaria could not load. ",
          React.createElement("button", { className: "tl-button", onClick: () => (setFailed(false), load().then((c) => setApp(() => c)).catch(() => setFailed(true))) }, "Retry"),
        )
      : React.createElement("div", { className: "tl-boot-bar" }),
  );
}

// The name must match dashboard/manifest.json.
registry?.register("talaria", Talaria);
