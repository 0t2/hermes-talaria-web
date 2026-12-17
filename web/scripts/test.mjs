// Runs the unit tests in test/: each *.test.ts is bundled by esbuild (as the app is) and run by
// Node's own test runner. Nothing is drawn in a test, so a small stand-in takes React's place
// (test/react-stub.ts); tests cover logic that needs no browser.
import * as esbuild from "esbuild";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";

const coverage = process.argv.includes("--coverage");
const out = ".test-out";
rmSync(out, { recursive: true, force: true });
const tests = readdirSync("test").filter((f) => f.endsWith(".test.ts") && !f.startsWith("._")).map((f) => `test/${f}`);

const stub = `
globalThis.window ??= globalThis;
const __store = globalThis.__talariaTestStore ??= new Map();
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
  // Node drops *.test.mjs from coverage before applying source maps. Give each
  // bundle a neutral name so it can trace executed code back to src/ instead.
  entryPoints: coverage ? tests.map((input) => ({ in: input, out: input.replace(/^test\/|\.test\.ts$/g, "") })) : tests,
  sourcemap: coverage ? "inline" : false,
  // Keep library source maps (including remote sources) out of the app report.
  packages: coverage ? "external" : "bundle",
  // A shared module should have one URL even if several suites import it.
  splitting: coverage,
  chunkNames: "chunks/[hash]",
  outdir: out,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  logLevel: "warning",
  banner: { js: stub },
  define: { __TALARIA_VERSION__: '"test"' },
  // Even with external packages, SVG imports must pass through the text loader.
  // Node cannot load an external .svg when a test reaches the shared icons.
  alias: { react: "./test/react-stub.ts", "@phosphor-icons/core": "./node_modules/@phosphor-icons/core" },
  loader: { ".svg": "text" },
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
});

const files = readdirSync(out).filter((f) => f.endsWith(".mjs") && !f.startsWith("._")).map((f) => `${out}/${f}`);
const flags = coverage ? [
  "--enable-source-maps", "--experimental-test-coverage", "--test-concurrency=2",
  "--test-reporter=spec", "--test-reporter-destination=stdout",
  "--test-reporter=lcov", "--test-reporter-destination=.test-out/coverage.info",
] : [];
const run = spawnSync(process.execPath, ["--test", ...flags, ...files], { stdio: "inherit", env: { ...process.env, TZ: "UTC", LANG: "en_US.UTF-8" } });
if (coverage && run.status === 0) {
  const report = readFileSync(out + "/coverage.info", "utf8");
  if (!/^SF:src\/chatFlow\.ts$/m.test(report)) throw new Error("Missing TypeScript coverage for chatFlow.ts");
}
process.exit(run.status ?? 1);
