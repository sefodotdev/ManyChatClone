import type { readiness } from "../convex/reads";
export type WorkspaceReadiness = Awaited<ReturnType<typeof readiness>>;
