// Run the first time a reply holds a formula.
import katex from "katex";
import type { MathRenderer } from "../lazy";

declare const __KATEX_CSS__: string;
export const css = __KATEX_CSS__;

export const renderer: MathRenderer = {
  render(tex: string, display: boolean): string {
    // trust:false refuses \href, \url, \includegraphics and raw HTML commands.
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: "ignore" });
  },
};
