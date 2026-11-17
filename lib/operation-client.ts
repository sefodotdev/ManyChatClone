import type {
  Operation,
  Input,
  OperationRequest,
  QueryOperation,
} from "./operations";
export { operation } from "./operations";
// Navigation selection has no GET adapter: /api/workspaces returns the
// identity catalog. Imperative currentWorkspace calls use their concrete RPC.
export type ReadOperation =
  Exclude<QueryOperation, "currentWorkspace"> | "media";
const queryPaths: Record<ReadOperation, string> = {
  media: "/api/channels",
  identity: "/api/workspaces",
  account: "/api/account/channels",
  listAutomations: "/api/automations",
  automationRecord: "/api/automations",
  automationDetail: "/api/automations",
  automationLibrary: "/api/automations",
  shell: "/api/shell",
  settings: "/api/settings",
  channels: "/api/channels",
  stats: "/api/stats",
  readiness: "/api/readiness",
  dashboard: "/api/dashboard",
  activity: "/api/activity",
  contactCount: "/api/contacts",
  tags: "/api/tags",
  folders: "/api/folders",
  sequences: "/api/sequences",
  installedTemplates: "/api/templates",
  contacts: "/api/contacts",
  contactDetail: "/api/contacts",
  operations: "/api/operations",
  deliveryDetail: "/api/operations",
};
export function queryUrl<N extends ReadOperation>(
  request: OperationRequest<N>,
) {
  const params = new URLSearchParams(request.input as Record<string, string>);
  if (request.operation === "operations" && params.get("logs") === "1") {
    params.set("view", "logs");
    params.delete("logs");
  }
  if (request.operation === "media") {
    params.set("media", parameterFromInput(request.input));
    params.delete("id");
  }
  if (request.operation === "automationLibrary") params.set("view", "library");
  if (request.operation === "automationRecord") params.set("record", "1");
  if (request.operation === "contactCount") params.set("count", "1");
  if (request.operation === "contacts" || request.operation === "operations")
    params.set("browse", "1");
  return `${queryPaths[request.operation]}${params.size ? `?${params}` : ""}`;
}
export function isQuery(operation: Operation): operation is ReadOperation {
  return operation in queryPaths;
}
export function queryInput(url: string): Record<string, string> {
  const params = new URL(url, "http://local.invalid").searchParams;
  const result = Object.fromEntries(params);
  if (result.view === "logs") result.logs = "1";
  for (const key of ["view", "browse", "layout", "templates", "method"])
    delete result[key];
  return result;
}
export function parameter(url: string, name: string) {
  return new URL(url, "http://local.invalid").searchParams.get(name) || "";
}
export function mediaRequest(
  id: string,
  after = "",
): OperationRequest<"media"> {
  return { operation: "media", input: { id, after } };
}
export type { Operation, Input, OperationRequest, QueryOperation };

function parameterFromInput(input: object) {
  return "id" in input ? String(input.id) : "";
}
