// The app's entry: site/app.js, loaded by site/index.html. Talaria is a web app of its own, served
// from the same address as a Hermes gateway (a reverse proxy puts the two together, see README),
// and talks to that gateway the way the Android app does.
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startGoogleFont } from "./googleFont";
import { currentLanguage, type Language } from "./languages";
import { addStyle } from "./lazy";
import de from "./locales/de";
import es from "./locales/es";
import fr from "./locales/fr";
import it from "./locales/it";
import ja from "./locales/ja";
import ko from "./locales/ko";
import ptBR from "./locales/pt-BR";
import zhCN from "./locales/zh-CN";
import zhTW from "./locales/zh-TW";
import React from "./react";
import { setStrings } from "./strings";

declare const __TALARIA_CSS__: { css: string; tokens: string[]; codes: string };

// English is what strings.ts starts with.
const tables: Partial<Record<Language, object>> = { de, es, fr, it, ja, ko, "pt-BR": ptBR, "zh-CN": zhCN, "zh-TW": zhTW };
const language = currentLanguage();
const table = tables[language];
if (table) setStrings(table);
document.documentElement.lang = language;
const { css, tokens, codes } = __TALARIA_CSS__;
addStyle("app", css.replace(/[\x01-\x08\x0e-\x1f]/g, c => tokens[codes.indexOf(c)]));
// A font from Google Fonts, only if the reader turned that on in Settings: the link goes in before
// the first drawing, and the page does not wait for it.
startGoogleFont();
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
