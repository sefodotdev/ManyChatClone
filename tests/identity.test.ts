import test from "node:test";
import assert from "node:assert/strict";
import { authProvider, clerkConfigured } from "../lib/auth-config";
import { safeAuthReturn } from "../lib/auth-navigation";
import { clerkErrorCode, clerkErrorMessage } from "../lib/clerk-errors";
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
test("channel setup distinguishes a local callback address from missing credentials", async () => {
  const { setupMissing, connectionSetupIssue } =
    await import("../lib/security");
  const snapshot = { ...process.env };
  try {
    Object.assign(process.env, {
      AUTH_PROVIDER: "clerk",
      NODE_ENV: "production",
      APP_URL: "http://localhost:3000",
      META_APP_ID: "fixture",
      META_APP_SECRET: "fixture",
      META_API_VERSION: "v27.0",
      META_WEBHOOK_VERIFY_TOKEN: "fixture",
      TOKEN_ENCRYPTION_KEY: "a".repeat(64),
      OWNER_PASSWORD: "valid-old-password",
    });
    assert.deepEqual(setupMissing(), ["APP_URL (public HTTPS origin)"]);
    assert.equal(connectionSetupIssue(), "public-origin");
    process.env.APP_URL = "https://workspace.example";
    assert.deepEqual(setupMissing(), []);
    assert.equal(connectionSetupIssue(), undefined);
    delete process.env.META_APP_SECRET;
    assert.equal(connectionSetupIssue(), "server-settings");
  } finally {
    for (const key of Object.keys(process.env))
      if (!(key in snapshot)) delete process.env[key];
    Object.assign(process.env, snapshot);
  }
});
