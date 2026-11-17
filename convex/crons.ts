import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.interval(
  "delivery recovery and queue",
  { seconds: 30 },
  internal.delivery.pump,
  {},
);
crons.interval(
  "expired credentials and limits",
  { minutes: 15 },
  internal.maintenance.expire,
  {},
);
crons.interval(
  "reporting bootstrap",
  { minutes: 1 },
  internal.reporting.bootstrap,
  {},
);
export default crons;
