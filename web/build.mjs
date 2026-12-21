// Bundles src/ into ../site/, the static site at the repository root: index.html, app.js and the
// folders beside it (`folders` below). Run from web/.
//
// app.js holds the app: every language, the stylesheet, KaTeX with its fonts, highlight.js and the
// licence texts. The folders are the exceptions: large and rarely used, each is a build of its own
// from one entry under src/extras/, which app.js imports only on first use (src/lazy.ts). Mermaid
// is several megabytes and drawn only for a finished reply that holds a diagram; xterm.js is drawn
// only when a terminal on the Hermes host opens. A page that uses neither asks for nothing from
// either folder.
import { localeBuild } from "./scripts/locale-build.mjs";
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";

const version = JSON.parse(await readFile("package.json", "utf8")).version;
const watch = process.argv.includes("--watch");
const out = "../site/app.js";

// The folders beside app.js. Each is built from `entry` into ../site/<name>/, whose entry module is
// <name>.js. `packages` names what must stay out of app.js: the build fails if any of it ends up
// there. `stamp` is the name app.js knows the folder's hash by (src/lazy.ts).
const folders = [
  { name: "inbox", entry: "src/extras/inbox.ts", packages: /^$/, stamp: "__INBOX_STAMP__" },
  { name: "mermaid", entry: "src/extras/mermaid.ts", packages: /node_modules\/mermaid\//, stamp: "__MERMAID_STAMP__" },
  { name: "terminal", entry: "src/extras/terminal.ts", packages: /node_modules\/@xterm\//, stamp: "__TERMINAL_STAMP__" },
];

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

// Keep recurring declarations compact in the initial bundle. Replace longer
// phrases before shared prefixes and send the dictionary alongside the CSS.
const cssTokens = [
  "border:1px solid var(--tl-border)", "border-radius:var(--tl-radius-", "font-size:var(--tl-text-",
  "background:var(--tl-", "color:var(--tl-", "var(--tl-", ".tl-", "display:flex", "align-items:center",
  "flex-direction:column", "background:transparent", "overflow:hidden", "text-overflow:ellipsis",
  "white-space:nowrap", "position:relative", "position:absolute", "cursor:pointer", "min-width:0",
  "justify-content:", "grid-template-columns:", "padding:", "flex:none", "line-height:", "font-weight:",
];

async function packedStyles() {
  let css = await minified(await readFile("src/style.css", "utf8"));
  // Never treat whitespace or an escape in the stylesheet as a dictionary code.
  const codes = Array.from({ length: 31 }, (_, i) => String.fromCharCode(i + 1)).filter(c => !/\s/.test(c));
  if (cssTokens.length > codes.length || codes.some(c => css.includes(c))) throw new Error("Invalid CSS dictionary");
  cssTokens.forEach((token, i) => { css = css.replaceAll(token, codes[i]); });
  return { css, tokens: cssTokens, codes: codes.slice(0, cssTokens.length).join("") };
}

const options = async (licenceList, stamps) => ({
  entryPoints: ["src/main.tsx"],
  outfile: out,
  plugins: [localeBuild],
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
  inject: ["src/jsx.ts"],
  // Keep the classic transform, with a shared local name instead of repeating React.createElement.
  tsconfigRaw: { compilerOptions: { jsxFactory: "__tlElement", jsxFragmentFactory: "React.Fragment" } },
  define: {
    __TALARIA_VERSION__: JSON.stringify(version),
    "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production"),
    __TALARIA_CSS__: JSON.stringify(await packedStyles()),
    __KATEX_CSS__: JSON.stringify(await katexCss()),
    __TALARIA_LICENCES__: JSON.stringify(licenceList),
    ...Object.fromEntries(folders.map((folder) => [folder.stamp, JSON.stringify(stamps[folder.name])])),
  },
  // markdown-it's entity decoding, done by the browser instead of 50 KB of tables. The unit tests
  // (scripts/test.mjs) keep the real package.
  alias: { entities: "./src/entities-shim.ts" },
});

// One folder: its entry and the chunks it imports, named by their contents, so a build of the same
// source gives the same files on every machine (Mermaid splits per kind of diagram). The folder is
// emptied first: chunks of an older build are not left behind. A stylesheet a package ships is
// imported as text and added to the page by the entry when it runs.
async function buildFolder({ name, entry }) {
  const dir = `../site/${name}`;
  await rm(dir, { recursive: true, force: true });
  const result = await esbuild.build({
    entryPoints: [entry],
    outdir: dir,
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
    loader: { ".css": "text" },
  });
  if (!(await readdir(dir)).includes(`${name}.js`)) throw new Error(`${entry} did not build to ${name}/${name}.js`);
  // app.js imports the entry with this stamp, so a browser holding an older copy fetches the new one.
  const files = (await readdir(dir)).filter((f) => !f.startsWith(".")).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(await readFile(`${dir}/${f}`)).update("\0");
  const stamp = hash.digest("hex").slice(0, 12);
  console.log(`${name}: ${files.length} files`);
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
const built = {};
for (const folder of folders) built[folder.name] = await buildFolder(folder);
const stamps = Object.fromEntries(folders.map((folder) => [folder.name, built[folder.name].stamp]));
const folderInputs = folders.flatMap((folder) => built[folder.name].inputs);
if (watch) {
  // Rebuilt in place while watching: reload with the cache off. The folders are built once.
  await writeFile("../site/index.html", page("watch"));
  await (await esbuild.context(await options({ lines: [], texts: [], rows: [] }, stamps))).watch();
} else {
  // Twice: the first pass only says which packages are in the bundle, the second has their licences
  // in it, those of the folders included.
  const dry = await esbuild.build({ ...(await options({ lines: [], texts: [], rows: [] }, stamps)), write: false, logLevel: "silent" });
  const inputs = Object.keys(dry.metafile.inputs);
  for (const folder of folders) {
    if (inputs.some((input) => input === folder.entry || folder.packages.test(input))) throw new Error(`${folder.entry} ended up in app.js: it belongs in ${folder.name}/`);
  }
  const list = await licences([...inputs, ...folderInputs]);
  await esbuild.build(await options(list, stamps));
  console.log(`licences: ${list.rows.length} packages, ${list.texts.length} texts`);
  const stamp = createHash("sha256").update(await readFile(out)).digest("hex").slice(0, 12);
  await writeFile("../site/index.html", page(stamp));
}

// The open-source licences page (src/Licences.tsx): every npm package that has a file in app.js
// or in one of the folders, with its licence text. Nothing is kept by hand. Each text is written once and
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
  // Identical licences often differ only in the copyright line. Keep all text
  // verbatim, but only include each line once in the initial download.
  const lines = [...new Set(shared.flatMap(text => text.split("\n")))];
  const index = new Map(lines.map((line, i) => [line, i]));
  const texts = shared.map(text => text.split("\n").map(line => index.get(line)));
  return { lines, texts, rows };
}
