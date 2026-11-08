import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { safeAuthReturn } from "../lib/auth-navigation";
import { authProvider, clerkConfigured } from "../lib/auth-config";
import { clerkErrorCode, clerkErrorMessage } from "../lib/clerk-errors";
const dir = mkdtempSync(join(tmpdir(), "comment-identities-"));
process.env.DATABASE_PATH = join(dir, "test.sqlite");
process.env.AUTH_PROVIDER = "clerk";
process.env.OWNER_PASSWORD = "isolated-owner-password";
const { db } = await import("../lib/db");
const { createWorkspace } = await import("../lib/accounts");
const {
  createIdentityWorkspace,
  identityWorkspaces,
  activeIdentityWorkspace,
  switchIdentityWorkspace,
  claimIdentityWorkspace,
} = await import("../lib/identity");
after(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
test("Clerk is the default and missing keys do not enable password access", () => {
  delete process.env.AUTH_PROVIDER;
  delete process.env.CLERK_SECRET_KEY;
  delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  assert.equal(authProvider(), "clerk");
  assert.equal(clerkConfigured(), false);
  process.env.AUTH_PROVIDER = "legacy";
  assert.equal(authProvider(), "legacy");
  process.env.AUTH_PROVIDER = "clerk";
});
test("identities can switch only among their own workspaces", () => {
  const first = createIdentityWorkspace("user_alpha", "First"),
    second = createIdentityWorkspace("user_alpha", "Second"),
    other = createIdentityWorkspace("user_beta", "Other");
  assert.equal(activeIdentityWorkspace("user_alpha")?.id, second.id);
  assert.equal(identityWorkspaces("user_alpha").length, 2);
  assert.equal(
    Object.getPrototypeOf(identityWorkspaces("user_alpha")[0]),
    Object.prototype,
  );
  assert.throws(
    () => switchIdentityWorkspace("user_alpha", other.id),
    /not found/,
  );
  switchIdentityWorkspace("user_alpha", first.id);
  assert.equal(activeIdentityWorkspace("user_alpha")?.id, first.id);
  // Even a stale or tampered active pointer cannot cross a membership boundary.
  db.prepare("UPDATE app_users SET active_workspace=? WHERE id=?").run(
    other.id,
    "user_alpha",
  );
  assert.equal(activeIdentityWorkspace("user_alpha"), null);
  assert.throws(() => createIdentityWorkspace("", "Invalid"), /Sign in/);
});
test("linking verifies old credentials, preserves records, and invalidates old sessions", async () => {
  const w = await createWorkspace("older-workspace", "isolated-old-password");
  db.prepare(
    "INSERT INTO channels(id,data,token,workspace) VALUES(?,?,?,?)",
  ).run("old-channel", "{}", "opaque-encrypted-token", w.id);
  db.prepare("INSERT INTO sessions(id,expires,workspace) VALUES(?,?,?)").run(
    "old-session",
    Date.now() + 60000,
    w.id,
  );
  await assert.rejects(
    claimIdentityWorkspace("user_alpha", w.slug, "wrong"),
    /Incorrect/,
  );
  assert.equal(
    identityWorkspaces("user_alpha").some((x) => x.id === w.id),
    false,
  );
  const linked = await claimIdentityWorkspace(
    "user_alpha",
    w.slug,
    "isolated-old-password",
  );
  assert.equal(linked.id, w.id);
  assert.equal(activeIdentityWorkspace("user_alpha")?.id, w.id);
  assert.equal(
    db.prepare("SELECT id FROM sessions WHERE workspace=?").get(w.id),
    undefined,
  );
  assert.equal(
    (
      db.prepare("SELECT token FROM channels WHERE workspace=?").get(w.id) as {
        token: string;
      }
    ).token,
    "opaque-encrypted-token",
  );
  await assert.rejects(
    claimIdentityWorkspace("user_beta", w.slug, "isolated-old-password"),
    /already linked/,
  );
  await claimIdentityWorkspace("user_alpha", w.slug, "isolated-old-password");
  assert.equal(
    identityWorkspaces("user_alpha").filter((x) => x.id === w.id).length,
    1,
  );
});
test("signing in never grants owner access without an explicit credential link", async () => {
  assert.equal(identityWorkspaces("new-user").length, 0);
  await assert.rejects(
    claimIdentityWorkspace("new-user", "owner", "incorrect"),
    /Incorrect/,
  );
  assert.equal(activeIdentityWorkspace("new-user"), null);
  await claimIdentityWorkspace("new-user", "owner", "isolated-owner-password");
  assert.equal(activeIdentityWorkspace("new-user")?.id, "owner");
});
test("login return links accept product routes and reject external or API destinations", () => {
  for (const value of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/api/session",
    "/sign-in",
    "/onboarding",
    "/%0d%0a//evil.test",
    "/automation/../../api/session",
    undefined,
  ])
    assert.equal(safeAuthReturn(value), "/");
  assert.equal(
    safeAuthReturn("/automation/new?template=comment#preview"),
    "/automation/new?template=comment#preview",
  );
  assert.equal(safeAuthReturn("/settings/channels"), "/settings/channels");
});
test("authentication errors show actionable messages without debug details", () => {
  assert.match(
    clerkErrorMessage({
      code: "form_code_incorrect",
      message: "provider debug",
    }),
    /incorrect/,
  );
  assert.doesNotMatch(
    clerkErrorMessage(new Error("internal diagnostic")),
    /diagnostic/,
  );
  assert.match(clerkErrorMessage({ code: "verification_expired" }), /expired/);
});

test("API detail codes take precedence over the Core 3 error envelope", () => {
  const error = {
    code: "api_response_error",
    errors: [{ code: "sign_up_if_missing_transfer" }],
  };
  assert.equal(clerkErrorCode(error), "sign_up_if_missing_transfer");
  assert.match(
    clerkErrorMessage({
      code: "api_response_error",
      errors: [{ code: "form_code_incorrect" }],
    }),
    /incorrect/,
  );
});

test("missing Clerk keys keep product API guards closed despite legacy owner credentials", async () => {
  process.env.AUTH_PROVIDER = "clerk";
  delete process.env.CLERK_SECRET_KEY;
  process.env.SESSION_SECRET = "s".repeat(64);
  const { currentWorkspace, guard } = await import("../lib/auth");
  assert.equal(await currentWorkspace(), null);
  assert.equal(
    (await guard(new Request("http://localhost/api/automations")))?.status,
    401,
  );
});
