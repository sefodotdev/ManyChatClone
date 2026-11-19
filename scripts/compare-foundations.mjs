import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
// Reuse the PNG decoder shipped with our installed Playwright test dependency.
const require = createRequire(import.meta.url);
const { PNG } = require(
  join(
    require.resolve("playwright-core/package.json"),
    "../lib/utilsBundle.js",
  ),
);
const [before, after] = process.argv.slice(2);
assert.ok(
  before && after,
  "Provide baseline and verification evidence directories.",
);
const baseline = JSON.parse(readFileSync(join(before, "report.json")));
const results = [];
for (const { name } of baseline.captures) {
  const a = PNG.sync.read(readFileSync(join(before, name + ".png"))),
    b = PNG.sync.read(readFileSync(join(after, name + ".png")));
  let changedPixels = null;
  if (a.width === b.width && a.height === b.height) {
    changedPixels = 0;
    for (let i = 0; i < a.data.length; i += 4)
      if (a.data.subarray(i, i + 4).compare(b.data.subarray(i, i + 4)) !== 0)
        changedPixels++;
  }
  results.push({
    name,
    before: { width: a.width, height: a.height },
    after: { width: b.width, height: b.height },
    changedPixels,
  });
}
writeFileSync(
  join(after, "comparison.json"),
  JSON.stringify(results, null, 2) + "\n",
);
console.log(JSON.stringify(results, null, 2));
