import "server-only";
import { workspaceScope } from "./workspace-scope";
import { ConvexHttpClient } from "convex/browser";
import type { FunctionReference } from "convex/server";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { createHmac } from "node:crypto";
import { authProvider, clerkConfigured } from "./auth-config";
import {
  operations,
  type Operation,
  type Input,
  type Output,
} from "./operations";
const connection = cache(async () => {
  const url = process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url)
    throw new Error("Configure CONVEX_URL for the verified Convex deployment.");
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
  return { client, credential };
});
export const requestWorkspace = cache(async () => {
  const { client, credential } = await connection();
  const workspace = (await headers()).get("X-Workspace-Id");
  return client.query(operations.currentWorkspace.ref, {
    ...(credential ? { credential } : {}),
    ...(workspace ? { workspace } : {}),
  });
});
export async function runOperation<N extends Operation>(
  name: N,
  input: Input<N>,
): Promise<Output<N>> {
  const spec = operations[name];
  const { client, credential } = await connection();
  const workspace = spec.scoped
    ? workspaceScope.getStore() ||
      (await headers()).get("X-Workspace-Id") ||
      (await requestWorkspace())?.id
    : undefined;
  if (spec.scoped && !workspace)
    throw new Error("Sign in to your workspace to continue.");
  const args = {
    ...input,
    ...(spec.credential && credential ? { credential } : {}),
    ...(workspace ? { workspace } : {}),
  };
  // The registry fixes each function reference and kind; its concrete Convex
  // validator checks the untrusted HTTP input. There is no public string dispatcher.
  const ref = spec.ref as FunctionReference<typeof spec.kind>;
  if (spec.kind === "query")
    return client.query(ref as FunctionReference<"query">, args);
  if (spec.kind === "mutation")
    return client.mutation(ref as FunctionReference<"mutation">, args);
  return client.action(ref as FunctionReference<"action">, args);
}
