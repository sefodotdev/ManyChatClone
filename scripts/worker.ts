import { db } from "../lib/db";
import { processJobs } from "../lib/jobs";
let stopped = false;
process.on("SIGTERM", () => {
  stopped = true;
});
process.on("SIGINT", () => {
  stopped = true;
});
console.log("Comment automation worker is running.");
while (!stopped) {
  try {
    await processJobs();
    db.prepare(
      "INSERT INTO runtime_state(id,updated) VALUES('delivery-worker',?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated",
    ).run(new Date().toISOString());
  } catch (error) {
    console.error(
      "Worker error:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
