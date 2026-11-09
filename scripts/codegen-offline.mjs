// Generate the standard Convex utility files using the installed CLI templates.
// No account, deployment URL, network request, or cloud schema sync is involved.
import { mkdir, readdir, writeFile, readFile } from "node:fs/promises";
import { apiCodegen } from "../node_modules/convex/src/cli/codegen_templates/api.ts";
import { serverCodegen } from "../node_modules/convex/src/cli/codegen_templates/server.ts";
import { header } from "../node_modules/convex/src/cli/codegen_templates/common.ts";
const modules = (await readdir("convex")).filter(
  (f) =>
    f.endsWith(".ts") &&
    !f.endsWith(".config.ts") &&
    f !== "schema.ts" &&
    f !== "crons.ts",
);
await mkdir("convex/_generated", { recursive: true });
for (const [name, result] of [
  ["api", apiCodegen(modules)],
  ["server", serverCodegen({ useTypeScript: false, envVars: undefined })],
]) {
  await writeFile(`convex/_generated/${name}.js`, result.JS);
  await writeFile(`convex/_generated/${name}.d.ts`, result.DTS);
}
// Importing dataModel.ts loads deployment-only CLI dependencies. Evaluate just
// its checked-in dynamic template to keep this operation entirely offline.
const source = await readFile(
  "node_modules/convex/src/cli/codegen_templates/dataModel.ts",
  "utf8",
);
const template = source.match(
  /const dynamicDataModelContent = (`[\s\S]*?`);/,
)?.[1];
if (!template)
  throw new Error(
    "Installed Convex CLI data-model template changed. Use official codegen against the isolated local backend.",
  );
await writeFile(
  "convex/_generated/dataModel.d.ts",
  new Function("header", `return ${template};`)(header),
);
