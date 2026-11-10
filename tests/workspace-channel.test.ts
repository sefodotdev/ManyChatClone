import test from "node:test";
import assert from "node:assert/strict";
import { bindWorkspaceChannel } from "../lib/workspace-channel";
import { deliveryMode } from "../lib/delivery-mode";

test("a workspace account supplies the platform and Page for new and recovered drafts", () => {
  const account = { id: "facebook:123", platform: "facebook" as const };
  assert.deepEqual(
    bindWorkspaceChannel(
      { name: "New", platform: "instagram", channelId: "", postId: "" },
      account,
    ),
    {
      name: "New",
      platform: "facebook",
      channelId: "facebook:123",
      postId: "",
    },
  );
  assert.equal(
    bindWorkspaceChannel({ channelId: "instagram:456", postId: "999" }, account)
      .postId,
    "",
  );
  assert.equal(
    bindWorkspaceChannel({ channelId: account.id, postId: "123_999" }, account)
      .postId,
    "123_999",
  );
});

test("development sends require both live mode and a development-only opt-in", () => {
  assert.equal(
    deliveryMode({ DELIVERY_MODE: "live", APP_ENVIRONMENT: "development" })
      .enabled,
    false,
  );
  assert.deepEqual(
    deliveryMode({
      DELIVERY_MODE: "live",
      APP_ENVIRONMENT: "development",
      ALLOW_DEVELOPMENT_DELIVERY: "true",
    }),
    { enabled: true, environment: "development", developmentTesting: true },
  );
  for (const environment of ["test", "preview", undefined])
    assert.equal(
      deliveryMode({
        DELIVERY_MODE: "live",
        APP_ENVIRONMENT: environment,
        ALLOW_DEVELOPMENT_DELIVERY: "true",
      }).enabled,
      false,
    );
  assert.equal(
    deliveryMode({
      DELIVERY_MODE: "disabled",
      APP_ENVIRONMENT: "development",
      ALLOW_DEVELOPMENT_DELIVERY: "true",
    }).enabled,
    false,
  );
  assert.equal(
    deliveryMode({ DELIVERY_MODE: "live", APP_ENVIRONMENT: "production" })
      .enabled,
    true,
  );
});
