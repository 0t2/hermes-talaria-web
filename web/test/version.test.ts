import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// The tests run from web/, so these are the files a release changes (AGENTS.md, "Releasing").
const read = (path: string) => readFileSync(path, "utf8");

test("the version is the same everywhere it is written", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.match(version, /^\d+\.\d+\.\d+$/);

  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version, "package-lock.json");
  assert.equal(lock.packages[""].version, version, "package-lock.json, the root package");
});

test("the built page names the app.js beside it", () => {
  // By what is in it, so a browser fetches the new app.js after any update (build.mjs).
  const stamp = createHash("sha256").update(readFileSync("../site/app.js")).digest("hex").slice(0, 12);
  assert.ok(read("../site/index.html").includes(`app.js?v=${stamp}"`), "site/index.html: build after changing the source");
});

test("the built page lets no frame in it load an address on a network", () => {
  // What keeps an agent-written preview from leaving for another site (build.mjs, agentFiles.ts).
  // `blob:` is made in the browser: a PDF shown in its own viewer (mediaView.ts).
  const page = read("../site/index.html");
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1];
  assert.ok(policy);
  assert.deepEqual(policy.split("; "), [
    "frame-src blob:",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "font-src data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "object-src 'none'",
    "base-uri 'none'",
  ]);
  // A policy in the page counts only from where it stands: it must come before the script.
  assert.ok(page.indexOf("Content-Security-Policy") < page.indexOf("<script"));
});

test("app.js references the matching math module and keeps its fonts out of the initial download", () => {
  const app = read("../site/app.js");
  const math = read("../site/math/math.js");
  const stamp = createHash("sha256").update("math.js\0").update(math).update("\0").digest("hex").slice(0, 12);
  assert.ok(app.includes("math/math.js") && app.includes(`"${stamp}"`));
  assert.doesNotMatch(app, /KaTeX_Fraktur|data:font\/woff2;base64,/);
  const version = JSON.parse(read("node_modules/katex/package.json")).version;
  assert.ok(app.includes(`name:"katex",version:"${version}"`));
});

test("KaTeX embeds the math alphabets and uses device fonts for its generic families", () => {
  const bundle = read("../site/math/math.js");
  const faces = bundle.match(/@font-face\{[^}]+\}/g) ?? [];
  assert.ok(faces.some((face) => face.includes("KaTeX_Fraktur") && face.includes("data:font/woff2;base64,")));
  assert.ok(faces.some((face) => face.includes("KaTeX_Caligraphic") && face.includes("data:font/woff2;base64,")));
  assert.ok(faces.some((face) => face.includes("KaTeX_Script") && face.includes("data:font/woff2;base64,")));
  assert.ok(faces.every((face) => !/KaTeX_(?:SansSerif|Typewriter)|url\(fonts\//.test(face)));
});

test("the built page carries the app icon as its tab icon", () => {
  // Inside the page, so a proxy has nothing more to serve (build.mjs). The same wing as the app's
  // own mark, drawn larger on the tile so that it can be made out at a tab's size.
  const page = read("../site/index.html");
  const href = /<link rel="icon" type="image\/svg\+xml" sizes="any" href="(data:image\/svg\+xml,[^"]*)">/.exec(page)?.[1];
  assert.ok(href, "site/index.html has no icon");
  const drawn = decodeURIComponent(href.slice("data:image/svg+xml,".length));
  const appIcon = read("../docs/images/icon.svg").replace(/>\s+</g, "><").trim();
  assert.equal(drawn, appIcon.replace('<g transform="', '<g transform="translate(54 54) scale(1.7) translate(-54 -54) '));
  assert.notEqual(drawn, appIcon);
  const wing = /const WING =\s*"([^"]+)"/.exec(read("src/BrandMark.tsx"))?.[1];
  assert.ok(wing && drawn.includes(`d="${wing}"`), "docs/images/icon.svg and BrandMark.tsx draw different wings");
});

test("the changelog has a section for the version", () => {
  const version = JSON.parse(read("package.json")).version;
  assert.ok(read("../CHANGELOG.md").includes(`## [${version}]`), `CHANGELOG.md has no "## [${version}]"`);
});
