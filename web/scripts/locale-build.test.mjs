import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { localeBuild } from "./locale-build.mjs";
import { readdir } from "node:fs/promises";

test("packed tables match the original translation of every key", async () => {
  const files = (await readdir("src/locales")).filter(name => !name.startsWith(".") && name.endsWith(".ts"));
  async function tables(plugins) {
    const contents = files.map((name, i) => 'export {default as lang' + i + '} from "./src/locales/' + name + '"').join("\n");
    const result = await build({ stdin: { contents, resolveDir: process.cwd() }, write: false, bundle: true, format: "esm", minify: true, plugins });
    return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
  }
  assert.deepEqual({ ...await tables([localeBuild]) }, { ...await tables([]) });
});
