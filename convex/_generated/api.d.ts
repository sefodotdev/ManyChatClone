/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as api_ from "../api.js";
import type * as automations from "../automations.js";
import type * as conversation from "../conversation.js";
import type * as crons from "../crons.js";
import type * as delivery from "../delivery.js";
import type * as identity from "../identity.js";
import type * as integrations from "../integrations.js";
import type * as maintenance from "../maintenance.js";
import type * as migration from "../migration.js";
import type * as reads from "../reads.js";
import type * as send from "../send.js";
import type * as sequence_runtime from "../sequence_runtime.js";
import type * as store from "../store.js";
import type * as trigger_runtime from "../trigger_runtime.js";
import type * as triggers from "../triggers.js";
import type * as writes from "../writes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  api: typeof api_;
  automations: typeof automations;
  conversation: typeof conversation;
  crons: typeof crons;
  delivery: typeof delivery;
  identity: typeof identity;
  integrations: typeof integrations;
  maintenance: typeof maintenance;
  migration: typeof migration;
  reads: typeof reads;
  send: typeof send;
  sequence_runtime: typeof sequence_runtime;
  store: typeof store;
  trigger_runtime: typeof trigger_runtime;
  triggers: typeof triggers;
  writes: typeof writes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
