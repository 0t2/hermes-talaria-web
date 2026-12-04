// Bundles src/ into ../dashboard/dist/, the plugin at the repository root. Run from web/.
// index.js is the plugin's entry; it loads the app from app/ (ES modules in chunks) with the UI
// language from app/locales/. highlight.js and math.js are loaded on demand (src/lazy.ts).
// React is not bundled: src/react.ts hands out the dashboard's own copy from the plugin SDK.
import * as esbuild from "esbuild";
import { readdirSync, readFileSync } from "node:fs";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";

const watch = process.argv.includes("--watch");

const shared = {
  bundle: true,
  format: "iife",
  target: "es2020",
  legalComments: "none",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  logLevel: "info",
  metafile: true,
};

const jsx = {
  loader: { ".svg": "text" },
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  define: { __TALARIA_VERSION__: JSON.stringify(version) },
};

// index.js: a small classic script that registers the tab and loads the app (src/index.tsx).
const main = {
  ...shared,
  ...jsx,
  entryPoints: ["src/index.tsx"],
  outfile: "../dashboard/dist/index.js",
  plugins: [
    {
      name: "copy-assets",
      setup(build) {
        build.onEnd(async () => {
          // Loaded on every dashboard page (manifest.json "css"), Talaria's tab or not.
          const css = await readFile("src/style.css", "utf8");
          const out = watch ? css : (await esbuild.transform(css, { loader: "css", minify: true })).code;
          await writeFile("../dashboard/dist/style.css", out);
          await mkdir("../dashboard/dist/katex/fonts", { recursive: true });
          await copyFile("node_modules/katex/dist/katex.min.css", "../dashboard/dist/katex/katex.min.css");
          // Only woff2: every browser that runs the dashboard reads it.
          await cp("node_modules/katex/dist/fonts", "../dashboard/dist/katex/fonts", {
            recursive: true,
            filter: (src) => !/\.(woff|ttf)$/.test(src),
          });
        });
      },
    },
  ],
};

// app/: the app as ES modules, with rarely used screens in chunks of their own. English is built
// in; every other language is app/locales/<code>.js, of which index.tsx fetches only the one shown.
const locales = readdirSync("src/locales")
  .filter((f) => f.endsWith(".ts") && f !== "en.ts" && !f.startsWith("._"))
  .map((f) => f.slice(0, -3));
const apps = [{
  ...shared,
  ...jsx,
  entryPoints: [
    { in: "src/main.tsx", out: "main" },
    ...locales.map((code) => ({ in: `src/locales/${code}.ts`, out: `locales/${code}` })),
  ],
  outdir: "../dashboard/dist/app",
  format: "esm",
  splitting: true,
  chunkNames: "chunk-[hash]",
  // ES modules are always read as UTF-8: no need to escape every non-ASCII character.
  charset: "utf8",
  // markdown-it's entity decoding, done by the browser instead of 50 KB of tables. The unit tests
  // (scripts/test.mjs) keep the real package.
  alias: { entities: "./src/entities-shim.ts" },
}];

const extras = [
  { ...shared, entryPoints: ["src/extras/math.ts"], outfile: "../dashboard/dist/math.js" },
  { ...shared, entryPoints: ["src/extras/highlight.ts"], outfile: "../dashboard/dist/highlight.js" },
];

// Chunk names change with their contents: start from empty folders. app-en/, app-zh/, mermaid/ and
// mermaid.js are what earlier versions wrote.
for (const old of ["app", "app-en", "app-zh", "mermaid", "mermaid.js"]) {
  await rm(`../dashboard/dist/${old}`, { recursive: true, force: true });
}

if (watch) {
  for (const options of [main, ...apps, ...extras]) await (await esbuild.context(options)).watch();
} else {
  const results = await Promise.all([main, ...apps, ...extras].map((options) => esbuild.build(options)));
  await writeLicences(results.flatMap((r) => Object.keys(r.metafile.inputs)));
}

// The open-source licences page (src/Licences.tsx) reads dashboard/dist/licenses.json: every npm
// package that has a file in one of the bundles, with its licence text. Nothing is kept by hand.
async function writeLicences(inputs) {
  const dirs = new Set();
  for (const input of inputs) {
    // Greedy up to the last node_modules, so a nested copy (a/node_modules/b) counts
    // as its own package and version rather than as its parent.
    const m = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (m) dirs.add(m[1]);
  }
  const rows = [];
  const seen = new Set();
  for (const dir of dirs) {
    const pkg = JSON.parse(await readFile(`${dir}/package.json`, "utf8"));
    const key = `${pkg.name}@${pkg.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const files = (await readdir(dir)).filter((f) => /^(licen[cs]e|copying|notice)([-.]|$)/i.test(f)).sort();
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
  rows.sort((a, b) => a.name.localeCompare(b.name));
  await writeFile("../dashboard/dist/licenses.json", JSON.stringify(rows));
  console.log(`licenses.json: ${rows.length} packages`);
}
