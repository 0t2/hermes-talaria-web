// Run the first time a reply holds a formula.
import katex from "katex";

(window as any).__talariaMath = {
  render(tex: string, display: boolean): string {
    // trust:false refuses \href, \url, \includegraphics and raw HTML commands.
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: "ignore" });
  },
};
