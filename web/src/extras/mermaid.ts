// Mermaid, built by build.mjs as ES modules of its own into site/mermaid/ (this file is its entry,
// mermaid.js). app.js imports it the first time a finished reply holds a diagram (src/lazy.ts);
// each kind of diagram is a chunk beside it, fetched when one is drawn. Nothing here is in app.js.
import mermaid from "mermaid";
import type { MermaidRenderer } from "../lazy";

let settings = "";
let next = 0;
let queue: Promise<unknown> = Promise.resolve();

async function draw(source: string, dark: boolean, font: string): Promise<string> {
  const theme = dark ? "dark" : "default";
  if (settings !== `${theme}\0${font}`) {
    mermaid.initialize({
      startOnLoad: false,
      // strict: label text is sanitised and click callbacks are not run. The `secure` keys cannot
      // be changed by a diagram's own directives: Mermaid's own list, the label filter below, and
      // the two that reach the stylesheet unchecked.
      securityLevel: "strict",
      // `themeCSS` is refused too: it is written into the diagram's stylesheet as it comes, where a
      // `url()` makes the browser ask this address for a file. Colours stay open to a diagram
      // through `themeVariables`, whose values Mermaid checks.
      secure: ["secure", "securityLevel", "startOnLoad", "maxTextSize", "suppressErrorRendering", "maxEdges", "dompurifyConfig", "themeCSS", "fontFamily"],
      // Labels may hold a little HTML, but nothing that loads a file: a reply's images are not
      // loaded (markdown.ts), and a diagram's are not either. `style` is refused as Mermaid does
      // by default: in an inline SVG it would restyle the whole page.
      dompurifyConfig: {
        FORBID_TAGS: ["style", "img", "image", "picture", "source", "video", "audio", "track", "iframe", "object", "embed", "link", "input"],
      },
      // dagre unless a diagram asks for `layout: elk`; the elk chunk is fetched only then.
      layout: "dagre",
      theme,
      fontFamily: font,
      // A diagram that does not parse rejects, without Mermaid's error picture.
      suppressErrorRendering: true,
    });
    settings = `${theme}\0${font}`;
  }
  const id = `tl-mermaid-${next++}`;
  try {
    const { svg } = await mermaid.render(id, source);
    return svg;
  } catch (error) {
    // What Mermaid put in the page to measure the diagram, should a failure leave it behind.
    for (const left of [id, `d${id}`, `i${id}`]) document.getElementById(left)?.remove();
    throw error;
  }
}

export const renderer: MermaidRenderer = {
  render(source, dark, font) {
    // One at a time: the settings are Mermaid's own globals, shared by every diagram.
    const result = queue.then(() => draw(source, dark, font));
    queue = result.catch(() => undefined);
    return result;
  },
};
