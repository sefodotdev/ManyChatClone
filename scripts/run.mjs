import { spawn } from "node:child_process";
const mode = process.argv[2] === "start" ? "start" : "dev";
// Next loads .env.local itself. The worker loads the same file through Node.
const children = [
  spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", mode, "--hostname", "0.0.0.0"],
    { stdio: "inherit", env: process.env },
  ),
  spawn(
    process.execPath,
    ["--env-file-if-exists=.env.local", "--import", "tsx", "scripts/worker.ts"],
    { stdio: "inherit", env: process.env },
  ),
];
let closing = false;
function close(code = 0) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 800).unref();
}
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());
for (const child of children) {
  child.on("error", (error) => {
    console.error(error.message);
    close(1);
  });
  child.on("exit", (code) => close(code || 0));
}
