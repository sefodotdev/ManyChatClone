import "server-only";
import { ConvexError } from "convex/values";
import { legacyOperation } from "./operation-adapter";

import type {
  QueryName,
  QueryResults,
  MutationName,
  MutationResults,
  ActionName,
  ActionResults,
  ContactExport,
} from "./backend-contracts";

export function backend(
  name: "contacts",
  kind: "query",
  body: unknown,
  q: { export: "1" },
): Promise<ContactExport>;
export function backend<N extends QueryName>(
  name: N,
  kind?: "query",
  body?: unknown,
  q?: Record<string, string>,
): Promise<QueryResults[N]>;
export function backend<N extends MutationName>(
  name: N,
  kind: "mutation",
  body?: unknown,
  q?: Record<string, string>,
): Promise<MutationResults[N]>;
export function backend<N extends ActionName>(
  name: N,
  kind: "action",
  body?: unknown,
  q?: Record<string, string>,
): Promise<ActionResults[N]>;
export async function backend(
  name: QueryName | MutationName | ActionName,
  kind: "query" | "mutation" | "action" = "query",
  body: unknown = {},
  q: Record<string, string> = {},
): Promise<unknown> {
  return legacyOperation(name, kind, body, q);
}

export function backendError(error: unknown) {
  const data = error instanceof ConvexError ? error.data : null;
  const message =
    data && typeof data === "object" && "message" in data
      ? String(data.message)
      : "The backend request failed. Check the server configuration and try again.";
  const status =
    data && typeof data === "object" && "status" in data
      ? Number(data.status)
      : 502;
  return Response.json(
    { error: message },
    {
      status:
        Number.isInteger(status) && status >= 400 && status <= 599
          ? status
          : 502,
    },
  );
}
