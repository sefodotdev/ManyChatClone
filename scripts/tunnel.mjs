import { spawn } from "node:child_process";
import { tunnelSettings, assignedTunnelOrigin } from "./tunnel-config.mjs";
import { createTunnelRelay } from "./tunnel-relay.mjs";
const target = tunnelSettings(
  process.env.APP_URL || "",
  process.env.PORT || "3000",
);
const relay = createTunnelRelay(target);
await new Promise((resolve, reject) => {
  relay.once("error", reject);
  relay.listen(0, "127.0.0.1", resolve);
});
// The tunnel client never needs the app's Meta, Clerk or encryption credentials.
const clientEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    [
      "PATH",
      "HOME",
      "USER",
      "LOGNAME",
      "SHELL",
      "TMPDIR",
      "TMP",
      "TEMP",
      "XDG_CACHE_HOME",
      "XDG_CONFIG_HOME",
      "LANG",
      "LC_ALL",
      "HTTP_PROXY",
      "HTTPS_PROXY",
      "NO_PROXY",
    ].includes(key),
  ),
);
let stopped = false,
  current,
  retryTimer,
  retryResolve;
function stop() {
  stopped = true;
  clearTimeout(retryTimer);
  retryResolve?.();
  relay.closeAllConnections();
  relay.close();
  if (current) {
    try {
      process.kill(-current.pid, "SIGTERM");
    } catch {}
  }
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
console.log(
  `Requesting ${target.origin} for localhost:${target.port}. Names are not permanently reserved.`,
);
while (!stopped) {
  let output = "",
    accepted = false,
    rejected = false;
  const child = spawn(
    "npx",
    [
      "--yes",
      "localtunnel@2.0.2",
      "--port",
      String(relay.address().port),
      "--local-host",
      "127.0.0.1",
      "--subdomain",
      target.subdomain,
    ],
    {
      env: clientEnv,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  current = child;
  const watchdog = setTimeout(() => {
    console.error(
      "Tunnel connection did not become ready; retrying the same hostname.",
    );
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }, 45000);
  child.stdout.on("data", (chunk) => {
    output = (output + chunk.toString()).slice(-4096);
    const assigned = assignedTunnelOrigin(output);
    if (!assigned || accepted || rejected) return;
    clearTimeout(watchdog);
    if (assigned !== target.origin) {
      rejected = true;
      console.error(
        "Requested hostname is unavailable. Refusing the random URL; retrying without changing APP_URL or Meta settings.",
      );
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
      return;
    }
    accepted = true;
    console.log(`Tunnel ready: ${target.origin}`);
  });
  // Suppress dependency diagnostics so credentials/connection details never become app output.
  child.stderr.resume();
  await new Promise((resolve) => {
    child.once("error", (error) => {
      console.error(
        `Tunnel client could not start (${error.code || "error"}).`,
      );
      resolve();
    });
    child.once("exit", resolve);
  });
  clearTimeout(watchdog);
  current = undefined;
  if (stopped) break;
  if (accepted)
    console.error("Tunnel disconnected. Reconnecting to the same hostname.");
  await new Promise((resolve) => {
    retryResolve = resolve;
    retryTimer = setTimeout(resolve, 15000);
  });
  retryResolve = undefined;
}
