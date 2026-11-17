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
import type * as actions from "../actions.js";
import type * as api_ from "../api.js";
import type * as automations from "../automations.js";
import type * as contact_events from "../contact_events.js";
import type * as conversation from "../conversation.js";
import type * as crons from "../crons.js";
import type * as delivery from "../delivery.js";
import type * as domain_validators from "../domain_validators.js";
import type * as identity from "../identity.js";
import type * as ingress from "../ingress.js";
import type * as ingress_enrichment from "../ingress_enrichment.js";
import type * as integrations from "../integrations.js";
import type * as job_dependencies from "../job_dependencies.js";
import type * as maintenance from "../maintenance.js";
import type * as migration from "../migration.js";
import type * as navigation from "../navigation.js";
import type * as reads from "../reads.js";
import type * as report_reads from "../report_reads.js";
import type * as reporting from "../reporting.js";
import type * as send from "../send.js";
import type * as sequence_runtime from "../sequence_runtime.js";
import type * as stop_controls from "../stop_controls.js";
import type * as store from "../store.js";
import type * as trigger_runtime from "../trigger_runtime.js";
import type * as triggers from "../triggers.js";
import type * as validators from "../validators.js";
import type * as workspace from "../workspace.js";
import type * as writes from "../writes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  actions: typeof actions;
  api: typeof api_;
  automations: typeof automations;
  contact_events: typeof contact_events;
  conversation: typeof conversation;
  crons: typeof crons;
  delivery: typeof delivery;
  domain_validators: typeof domain_validators;
  identity: typeof identity;
  ingress: typeof ingress;
  ingress_enrichment: typeof ingress_enrichment;
  integrations: typeof integrations;
  job_dependencies: typeof job_dependencies;
  maintenance: typeof maintenance;
  migration: typeof migration;
  navigation: typeof navigation;
  reads: typeof reads;
  report_reads: typeof report_reads;
  reporting: typeof reporting;
  send: typeof send;
  sequence_runtime: typeof sequence_runtime;
  stop_controls: typeof stop_controls;
  store: typeof store;
  trigger_runtime: typeof trigger_runtime;
  triggers: typeof triggers;
  validators: typeof validators;
  workspace: typeof workspace;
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
