import "server-only";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import { cookies } from "next/headers";
import { createHmac } from "node:crypto";
import { api } from "../convex/_generated/api";
import { authProvider, clerkConfigured } from "./auth-config";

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
  const url = process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url)
    throw new Error("Configure CONVEX_URL for the verified Convex deployment.");
  // Never share a mutable authenticated client between requests/tenants.
  const client = new ConvexHttpClient(url);
  let credential;
  if (authProvider() === "clerk") {
    if (clerkConfigured()) {
      const { auth } = await import("@clerk/nextjs/server");
      const session = await auth({ acceptsToken: "session_token" });
      if (session.userId) {
        const token = await session.getToken({ template: "convex" });
        if (!token) throw new Error("Configure the Clerk Convex JWT template.");
        client.setAuth(token);
      }
    }
  } else {
    const token = (await cookies()).get("mc_session")?.value;
    credential = {
      gateway: process.env.BACKEND_GATEWAY_SECRET || "",
      session:
        token && process.env.SESSION_SECRET
          ? createHmac("sha256", process.env.SESSION_SECRET)
              .update(token)
              .digest("hex")
          : "",
    };
  }
  const credentials = credential ? { credential } : {};
  if (kind === "query" && name === "account")
    return client.query(api.account.catalog, {});
  if (kind === "query")
    return client.query(api.api.get, { name, q, ...credentials });
  if (kind === "mutation") {
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Error("Expected an operation object.");
    return client.mutation(api.api.update, {
      name,
      method: q.method || "POST",
      body: body as Record<string, unknown>,
      q,
      ...credentials,
    });
  }
  return client.action(api.integrations.execute, {
    name,
    body,
    ...credentials,
  });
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
