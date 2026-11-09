import { randomBytes } from "node:crypto";
import { startLocalConvex } from "./local-convex.mjs";
export async function testBackend(overrides = {}) {
  const env = {
    AUTH_PROVIDER: "legacy",
    BACKEND_GATEWAY_SECRET: randomBytes(32).toString("hex"),
    SESSION_SECRET: randomBytes(32).toString("hex"),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    ALLOW_SIGNUP: "true",
    APP_ENVIRONMENT: "test",
    DELIVERY_MODE: "disabled",
    MIGRATION_MODE: "import",
    ...overrides,
  };
  const local = await startLocalConvex(env);
  let batch = 0;
  const seed = (table, rows) =>
    local.run("migration:importBatch", {
      batch: `fixture-${++batch}`,
      digest: "isolated",
      table,
      rows,
    });
  const rows = async (table) => {
    let cursor,
      result = [],
      done = false;
    while (!done) {
      const r = await local.query("migration:page", {
        table,
        ...(cursor ? { cursor } : {}),
      });
      result.push(...r.page);
      cursor = r.continueCursor;
      done = r.isDone;
    }
    return result;
  };
  const record = (table, id) => local.query("migration:record", { table, id });
  await seed("workspaces", [
    {
      id: "owner",
      slug: "owner",
      name: "My workspace",
      salt: "",
      password_hash: "",
      created: new Date().toISOString(),
    },
  ]);
  return {
    ...local,
    env: { ...env, CONVEX_URL: local.url, NEXT_PUBLIC_CONVEX_URL: local.url },
    seed,
    rows,
    record,
  };
}
