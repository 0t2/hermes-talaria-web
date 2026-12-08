// Runs the unit tests in test/: each *.test.ts is bundled by esbuild (as the plugin is) and run by
// Node's own test runner. The plugin takes React from its host, so a small stand-in takes its
// place (test/react-stub.ts); tests cover logic that needs no browser.
import * as esbuild from "esbuild";
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";

const out = ".test-out";
rmSync(out, { recursive: true, force: true });
const tests = readdirSync("test").filter((f) => f.endsWith(".test.ts") && !f.startsWith("._")).map((f) => `test/${f}`);

const stub = `
const __store = new Map();
globalThis.window ??= globalThis;
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k) => (__store.has(k) ? __store.get(k) : null),
  setItem: (k, v) => void __store.set(k, String(v)),
  removeItem: (k) => void __store.delete(k),
  clear: () => __store.clear(),
} });
globalThis.location ??= { search: "", pathname: "/talaria" };
globalThis.document ??= { scripts: [], currentScript: null };
`;

await esbuild.build({
  entryPoints: tests,
  outdir: out,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  logLevel: "warning",
  banner: { js: stub },
  define: { __TALARIA_VERSION__: '"test"' },
  alias: { react: "./test/react-stub.ts" },
  loader: { ".svg": "text" },
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
});

const files = readdirSync(out).filter((f) => !f.startsWith("._")).map((f) => `${out}/${f}`);
const run = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit", env: { ...process.env, TZ: "UTC", LANG: "en_US.UTF-8" } });
process.exit(run.status ?? 1);
