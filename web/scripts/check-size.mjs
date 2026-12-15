// The initial script contains the UI, translations and fonts. Optional renderers load separately.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const bundle = readFileSync(new URL("../../site/app.js", import.meta.url));

function check(label, bytes, limitKiB) {
  const limit = limitKiB * 1024;
  console.log(`app.js ${label} uses ${bytes} of ${limit} bytes (${(100 * bytes / limit).toFixed(1)}%)`);
  if (bytes > limit) {
    console.error(`Over the ${label} budget by ${bytes - limit} bytes. Check imports and embedded assets before raising the limit.`);
    process.exitCode = 1;
  }
}

check("uncompressed", bundle.length, 2048);
check("gzip", gzipSync(bundle, { level: 6 }).length, 768);
