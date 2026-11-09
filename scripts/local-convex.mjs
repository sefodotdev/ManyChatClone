// An isolated backend for verification. Never reads the project's .env.local,
// Convex login session, deploy keys, or production database.
import { spawn, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  chmodSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { convexCli } from "./convex-cli.mjs";

const version = "precompiled-2026-10-22-1447815";
export async function freePort() {
  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  await new Promise((r) => server.close(r));
  return port;
}
export async function startLocalConvex(settings = {}) {
  if (process.platform !== "linux" || process.arch !== "x64")
    throw new Error(
      "Set up the official local Convex backend for your platform; this smoke harness currently supports Linux x64.",
    );
  const binary = resolve(
    `data/convex-local-binary/${version}/convex-local-backend`,
  );
  if (!existsSync(binary)) {
    const archive = await fetch(
      `https://github.com/convex/convex-backend/releases/download/${version}/convex-local-backend-x86_64-unknown-linux-gnu.zip`,
    );
    if (!archive.ok)
      throw new Error(
        "Could not download the pinned official Convex local backend.",
      );
    const folder = resolve(`data/convex-local-binary/${version}`);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const zip = join(folder, "backend.zip");
    writeFileSync(zip, Buffer.from(await archive.arrayBuffer()), {
      mode: 0o600,
    });
    const extracted = spawnSync(
      "python3",
      ["-m", "zipfile", "-e", zip, folder],
      { encoding: "utf8" },
    );
    if (extracted.status !== 0)
      throw new Error("Could not extract local backend.");
    chmodSync(binary, 0o700);
  }
  const dir = mkdtempSync(join(tmpdir(), "manychat-convex-")),
    port = await freePort(),
    site = await freePort(),
    url = `http://127.0.0.1:${port}`;
  const secret = randomBytes(32).toString("hex"),
    name = `test-${randomBytes(6).toString("hex")}`;
  const generated = spawnSync(
    binary,
    [
      "keygen",
      "admin-key",
      "--instance-name",
      name,
      "--instance-secret",
      secret,
    ],
    { encoding: "utf8" },
  );
  if (generated.status !== 0)
    throw new Error("Could not generate isolated local backend credentials.");
  const admin = generated.stdout.trim();
  const child = spawn(
    binary,
    [
      "--interface",
      "127.0.0.1",
      "--port",
      String(port),
      "--site-proxy-port",
      String(site),
      "--instance-name",
      name,
      "--instance-secret",
      secret,
      "--disable-beacon",
      "--local-storage",
      join(dir, "storage"),
      join(dir, "backend.sqlite"),
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let logs = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (b) => {
      logs = (logs + b.toString()).slice(-8000);
    });
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await new Promise((r) => {
        const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
        child.once("exit", () => {
          clearTimeout(timer);
          r();
        });
      });
    }
    child.stdout?.destroy();
    child.stderr?.destroy();
    rmSync(dir, { recursive: true, force: true });
  };
  try {
    let ready = false;
    for (let i = 0; i < 150; i++) {
      try {
        const r = await fetch(`${url}/version`);
        if (r.ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!ready) throw new Error(`Local backend failed to start: ${logs}`);
    const envFile = join(dir, "target.env");
    writeFileSync(
      envFile,
      `CONVEX_SELF_HOSTED_URL=${url}\nCONVEX_SELF_HOSTED_ADMIN_KEY=${admin}\n`,
      { mode: 0o600 },
    );
    const env = {
      ...process.env,
      CONVEX_DEPLOY_KEY: "",
      CONVEX_DEPLOYMENT_TOKEN: "",
      CONVEX_DEPLOYMENT: "",
      CONVEX_SELF_HOSTED_URL: url,
      CONVEX_SELF_HOSTED_ADMIN_KEY: admin,
    };
    const vars = {
      AUTH_PROVIDER: "legacy",
      CLERK_JWT_ISSUER_DOMAIN: "https://isolated-test.clerk.accounts.dev",
      DELIVERY_MODE: "disabled",
      APP_ENVIRONMENT: "test",
      ...settings,
    };
    const varsFile = join(dir, "settings.env");
    writeFileSync(
      varsFile,
      Object.entries(vars)
        .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
        .join("\n"),
      { mode: 0o600 },
    );
    const cli = async (args) => {
      const r = await convexCli(args, { env, capture: true });
      if (r.code !== 0)
        throw new Error(
          `Local Convex ${args[0]} failed: ${r.stderr.replaceAll(admin, "[redacted]")}`,
        );
      return r.stdout;
    };
    await cli(["env", "set", "--from-file", varsFile, "--env-file", envFile]);
    await cli([
      "dev",
      "--once",
      "--env-file",
      envFile,
      "--typecheck",
      "enable",
    ]);
    const client = new ConvexHttpClient(url);
    client.setAdminAuth(admin);
    const run = (name, args = {}) =>
      client.mutation(makeFunctionReference(name), args);
    const query = (name, args = {}) =>
      client.query(makeFunctionReference(name), args);
    return { dir, url, client, run, query, close };
  } catch (e) {
    await close();
    throw e;
  }
}
