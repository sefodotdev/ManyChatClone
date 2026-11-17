import { AsyncLocalStorage } from "node:async_hooks";
/** Carries a previously authorized scope through multi-stage server requests. */
export const workspaceScope = new AsyncLocalStorage<string>();
