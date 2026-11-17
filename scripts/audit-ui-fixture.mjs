// Disposable manual browser fixture. No real account or usable provider token.
import { spawn } from "node:child_process";
import { freePort } from "./local-convex.mjs";
import { testBackend } from "./test-backend.mjs";
const port = await freePort(),
  origin = `http://localhost:${port}`;
const backend = await testBackend({
  APP_URL: origin,
  OWNER_PASSWORD: "Isolated-ui-test-only-2026!",
  META_APP_ID: "",
  META_APP_SECRET: "unusable-fixture-secret",
  META_WEBHOOK_VERIFY_TOKEN: "unusable-fixture-verify",
  META_API_VERSION: "v27.0",
});
const child = spawn(process.execPath, ["scripts/run.mjs", "start"], {
  env: {
    ...process.env,
    ...backend.env,
    NODE_ENV: "production",
    PORT: String(port),
    CLERK_SECRET_KEY: "",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (data) => {
    logs = (logs + data).slice(-8000);
  });
const stopped = new Promise((resolve) => {
  process.once("SIGTERM", resolve);
  process.once("SIGINT", resolve);
});
try {
  const channel = {
    id: "instagram:ui-fixture",
    platform: "instagram",
    accountId: "ui-fixture",
    pageId: "ui-page",
    name: "UI fixture account",
    username: "fixture",
    connectedAt: new Date().toISOString(),
  };
  await backend.seed("channels", [
    {
      id: channel.id,
      workspace: "owner",
      pageId: channel.pageId,
      data: channel,
      token: "deliberately-unusable-fixture-token",
    },
  ]);
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!ready) throw new Error(`Isolated UI fixture did not start. ${logs}`);
  console.log(`Isolated UI fixture ready: ${origin}`);
  await stopped;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    child.once("exit", resolve);
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 3000);
    timer.unref();
  });
  await backend.close();
}
