// The official CLI writes URL settings to .env.local even with --env-file.
// Run it in a temporary source view so the user's .env.local is never touched.
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  symlinkSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export async function convexCli(
  args,
  { env = process.env, capture = false } = {},
) {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const at = args.indexOf("--env-file");
  if (at < 0 || !args[at + 1])
    throw new Error("Pass --env-file with a dedicated verified target file.");
  const target = resolve(args[at + 1]);
  args = [...args];
  args[at + 1] = target;
  const from = args.indexOf("--from-file");
  if (from >= 0) args[from + 1] = resolve(args[from + 1]);
  const dir = mkdtempSync(join(tmpdir(), "manychat-convex-cli-"));
  for (const name of [
    "convex",
    "lib",
    "node_modules",
    "package.json",
    "tsconfig.json",
    "convex.json",
  ]) {
    if (existsSync(join(root, name)))
      symlinkSync(join(root, name), join(dir, name));
  }
  let stdout = "",
    stderr = "";
  try {
    const child = spawn(
      process.execPath,
      [join(root, "node_modules/convex/bin/main.js"), ...args],
      {
        cwd: dir,
        env: { ...env, CONVEX_DEPLOY_KEY: "", CONVEX_DEPLOYMENT_TOKEN: "" },
        stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
      },
    );
    if (capture) {
      child.stdout.on("data", (b) => (stdout += b));
      child.stderr.on("data", (b) => (stderr += b));
    }
    const code = await new Promise((res, rej) => {
      child.once("error", rej);
      child.once("exit", res);
    });
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.stdin?.destroy();
    const generated = join(dir, ".env.local");
    if (existsSync(generated)) {
      const values = parseEnv(readFileSync(target, "utf8")),
        fresh = parseEnv(readFileSync(generated, "utf8"));
      for (const key of [
        "CONVEX_DEPLOYMENT",
        "NEXT_PUBLIC_CONVEX_URL",
        "NEXT_PUBLIC_CONVEX_SITE_URL",
      ])
        if (fresh[key]) values[key] = fresh[key];
      writeFileSync(
        target,
        Object.entries(values)
          .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
          .join("\n") + "\n",
        { mode: 0o600 },
      );
    }
    return { code, stdout, stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await convexCli(process.argv.slice(2));
  process.exitCode = result.code ?? 1;
}
