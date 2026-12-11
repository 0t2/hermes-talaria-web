// Bundles src/ into ../site/, the static site at the repository root: index.html, app.js and the
// mermaid/ folder. Run from web/.
//
// app.js holds the app: every language, the stylesheet, KaTeX with its fonts, highlight.js and the
// licence texts. Mermaid is the exception. It is several megabytes, so it is a second build of its
// own (src/extras/mermaid.ts) into mermaid/: ES modules split per kind of diagram, which app.js
// imports only when a finished reply holds a diagram (src/lazy.ts). A page that shows no diagram
// asks for nothing from that folder.
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";

const version = JSON.parse(await readFile("package.json", "utf8")).version;
const watch = process.argv.includes("--watch");
const out = "../site/app.js";
const mermaidDir = "../site/mermaid";

const minified = async (css) => (watch ? css : (await esbuild.transform(css, { loader: "css", minify: true })).code);

// KaTeX's stylesheet with its fonts inside it. Only woff2: every current browser reads it.
async function katexCss() {
  const dir = "node_modules/katex/dist";
  let css = await readFile(`${dir}/katex.min.css`, "utf8");
  css = css.replace(/,url\([^)]*\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g, "");
  // Generic device fonts keep typewriter and sans-serif formulas readable. Math alphabets
  // such as Fraktur and calligraphic need their own glyphs, so keep those faces embedded.
  css = css
    .replace(/@font-face\{[^}]*font-family:"?KaTeX_(?:SansSerif|Typewriter)"?(?=[;}])[^}]*\}/g, "")
    .replace(/font-family:"?KaTeX_SansSerif"?/g, "font-family:sans-serif")
    .replace(/font-family:"?KaTeX_Typewriter"?/g, "font-family:monospace");
  const fonts = new Set([...css.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map((m) => m[1]));
  for (const font of fonts) {
    const data = (await readFile(`${dir}/${font}`)).toString("base64");
    css = css.replaceAll(`url(${font})`, `url(data:font/woff2;base64,${data})`);
  }
  if (/url\(fonts\//.test(css)) throw new Error("katex.min.css names a font that was not put inside it");
  return css;
}

const options = async (licenceList, mermaidStamp) => ({
  entryPoints: ["src/main.tsx"],
  outfile: out,
  bundle: true,
  format: "esm",
  target: "es2020",
  legalComments: "none",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  logLevel: "info",
  metafile: true,
  // ES modules are always read as UTF-8: no need to escape every non-ASCII character.
  charset: "utf8",
  loader: { ".svg": "text" },
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  define: {
    __TALARIA_VERSION__: JSON.stringify(version),
    "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production"),
    __TALARIA_CSS__: JSON.stringify(await minified(await readFile("src/style.css", "utf8"))),
    __KATEX_CSS__: JSON.stringify(await katexCss()),
    __TALARIA_LICENCES__: JSON.stringify(licenceList),
    __MERMAID_STAMP__: JSON.stringify(mermaidStamp),
  },
  // markdown-it's entity decoding, done by the browser instead of 50 KB of tables. The unit tests
  // (scripts/test.mjs) keep the real package.
  alias: { entities: "./src/entities-shim.ts" },
});

// mermaid/: the entry mermaid.js and its chunks, named by their contents, so a build of the same
// source gives the same files on every machine. The folder is emptied first: chunks of an older
// build are not left behind.
async function buildMermaid() {
  await rm(mermaidDir, { recursive: true, force: true });
  const result = await esbuild.build({
    entryPoints: ["src/extras/mermaid.ts"],
    outdir: mermaidDir,
    entryNames: "[name]",
    chunkNames: "chunk-[hash]",
    bundle: true,
    format: "esm",
    splitting: true,
    target: "es2020",
    legalComments: "none",
    minify: true,
    charset: "utf8",
    logLevel: "warning",
    metafile: true,
  });
  // app.js imports mermaid.js with this stamp, so a browser holding an older copy fetches the new one.
  const files = (await readdir(mermaidDir)).filter((f) => !f.startsWith(".")).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(await readFile(`${mermaidDir}/${f}`)).update("\0");
  const stamp = hash.digest("hex").slice(0, 12);
  console.log(`mermaid: ${files.length} files`);
  return { inputs: Object.keys(result.metafile.inputs), stamp };
}

// The page names app.js by what is in it. A browser that has an older app.js then fetches the new
// one as soon as it has the new page, release or not; the page itself should be served with
// `Cache-Control: no-cache` (README, "Install").
//
// The page's own policy lets no frame in it load an address on any network. The previews of pages
// an agent wrote are built from text (`srcdoc`), which that does not stop; what it stops is such a
// page taking its frame to another address, and carrying what it holds along (agentFiles.ts). The
// one address a frame may load is `blob:`, made in this browser: a PDF read from Hermes, shown in
// the browser's own viewer (mediaView.ts). A `blob:` address a preview made itself opens with the
// preview's policy and sandbox, so it reaches nothing more than the preview could.
// A preview's frame inherits this policy. Keep inline styles for previews and KaTeX, and
// leave scripts to the preview's own sandbox policy. The two Google origins are used only
// when the reader opts into Google Fonts.
const policy = [
  "frame-src blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "font-src data: https://fonts.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");

// The tab's icon is the app icon (docs/images/icon.svg, the artwork BrandMark.tsx draws), written
// into the page itself, so a proxy has no further address to serve; the policy's `img-src` allows
// a `data:` address. The app icon leaves a launcher's margin around the wing, which at a tab's 16
// pixels leaves the wing a few pixels: here it is drawn 1.7 times as large about the tile's centre.
const appIcon = (await readFile("../docs/images/icon.svg", "utf8")).replace(/>\s+</g, "><").trim();
const tabIcon = appIcon.replace('<g transform="', '<g transform="translate(54 54) scale(1.7) translate(-54 -54) ');
if (tabIcon === appIcon) throw new Error("docs/images/icon.svg: the wing's group was not found");
const icon = `data:image/svg+xml,${encodeURIComponent(tabIcon)}`;
const page = (stamp) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Talaria</title>
<link rel="icon" type="image/svg+xml" sizes="any" href="${icon}">
</head>
<body>
<div id="root"></div>
<script type="module" src="app.js?v=${stamp}"></script>
</body>
</html>
`;

await mkdir("../site", { recursive: true });
const mermaid = await buildMermaid();
if (watch) {
  // Rebuilt in place while watching: reload with the cache off. mermaid/ is built once.
  await writeFile("../site/index.html", page("watch"));
  await (await esbuild.context(await options({ texts: [], rows: [] }, mermaid.stamp))).watch();
} else {
  // Twice: the first pass only says which packages are in the bundle, the second has their licences
  // in it, those of mermaid/ included.
  const dry = await esbuild.build({ ...(await options({ texts: [], rows: [] }, mermaid.stamp)), write: false, logLevel: "silent" });
  const inputs = Object.keys(dry.metafile.inputs);
  if (inputs.some((input) => /node_modules\/mermaid\//.test(input))) throw new Error("Mermaid ended up in app.js");
  const list = await licences([...inputs, ...mermaid.inputs]);
  await esbuild.build(await options(list, mermaid.stamp));
  console.log(`licences: ${list.rows.length} packages, ${list.texts.length} texts`);
  const stamp = createHash("sha256").update(await readFile(out)).digest("hex").slice(0, 12);
  await writeFile("../site/index.html", page(stamp));
}

// The open-source licences page (src/Licences.tsx): every npm package that has a file in app.js
// or in mermaid/, with its licence text. Nothing is kept by hand. Each text is written once and
// rows name it by its place in `texts`: many packages ship the very same file (Mermaid's
// dependencies carry five copies of the Apache licence, and the d3 modules one ISC text each).
async function licences(inputs) {
  const dirs = new Set();
  for (const input of inputs) {
    // Greedy up to the last node_modules, so a nested copy (a/node_modules/b) counts
    // as its own package and version rather than as its parent.
    const m = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (m) dirs.add(m[1]);
  }
  const rows = [];
  const shared = [];
  const textIndex = new Map();
  const seen = new Set();
  for (const dir of dirs) {
    const pkg = JSON.parse(await readFile(`${dir}/package.json`, "utf8"));
    const key = `${pkg.name}@${pkg.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Not a script that happens to be named license-something (cytoscape has license-update.mjs).
    const files = (await readdir(dir))
      .filter((f) => /^(licen[cs]e|copying|notice)([-.]|$)/i.test(f) && !/\.(?:[cm]?js|ts|json)$/i.test(f))
      .sort();
    const texts = [];
    for (const f of files) texts.push((await readFile(`${dir}/${f}`, "utf8")).trim());
    let license = typeof pkg.license === "string" ? pkg.license : pkg.license?.type ?? (pkg.licenses ?? []).map((l) => l.type).join(" OR ");
    // A few packages carry the text but name no licence in package.json.
    if (!license && /MIT License|Permission is hereby granted, free of charge/.test(texts.join(""))) license = "MIT";
    const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    rows.push({
      name: pkg.name,
      version: pkg.version,
      license,
      homepage: pkg.homepage || (repo ? repo.replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:/, "https:") : undefined),
      text: texts.join("\n\n"),
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  for (const row of rows) {
    if (!textIndex.has(row.text)) {
      textIndex.set(row.text, shared.length);
      shared.push(row.text);
    }
    row.text = textIndex.get(row.text);
  }
  return { texts: shared, rows };
}
