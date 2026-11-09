// Compatibility entry point. Delivery now runs in Convex scheduled actions.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
for (const file of [
  ".env.local",
  process.env.CONVEX_TARGET_ENV || ".env.convex.local",
])
  if (existsSync(file)) process.loadEnvFile(file);
const mode = process.argv[2] === "start" ? "start" : "dev";
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", mode, "--hostname", "0.0.0.0"],
  { stdio: "inherit", env: process.env },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
