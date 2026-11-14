import test from "node:test";
import assert from "node:assert/strict";
import {
  META_CONNECTION_REVISION,
  reconnectNotice,
  reconnectHref,
  requiredMetaPermissions,
  requiredPageSubscriptions,
  metaLoginParameters,
} from "../lib/meta-connection";
import type { Channel } from "../lib/types";
const channel = (platform: Channel["platform"] = "facebook"): Channel => ({
  id: `${platform}:123`,
  platform,
  accountId: "123",
  pageId: "123",
  name: "Studio",
  username: "studio",
  connectedAt: "2026-11-14T01:00:00Z",
  connection: {
    revision: META_CONNECTION_REVISION,
    permissions: requiredMetaPermissions(platform),
  },
  subscription: {
    fields: requiredPageSubscriptions(platform),
    checkedAt: "2026-11-14T01:00:00Z",
  },
});
test("Facebook user-token configurations retain business access and platform-specific scopes", () => {
  for (const configId of [undefined, "older-saved-configuration"]) {
    const params = metaLoginParameters("instagram", true, configId);
    const scopes = params.scope.split(",");
    assert.equal(params.config_id, configId);
    assert.equal(params.auth_type, "rerequest");
    assert.equal(params.response_type, "code");
    assert.equal(params.override_default_response_type, "true");
    assert.equal(scopes.length, new Set(scopes).size);
    for (const permission of requiredMetaPermissions("instagram"))
      assert.ok(scopes.includes(permission));
  }
  assert.ok(
    !metaLoginParameters("facebook", false, "saved").scope.includes(
      "instagram_basic",
    ),
  );
  assert.ok(
    !metaLoginParameters("instagram", false, "saved").scope.includes(
      "pages_messaging",
    ),
  );
});
test("Unified Instagram Login uses its own configuration and never sends user-token scopes", () => {
  const params = metaLoginParameters(
    "instagram",
    true,
    "instagram-config",
    "instagram_unified",
  );
  assert.equal(params.config_id, "instagram-config");
  assert.equal(params.prompt, "login");
  assert.equal(params.response_type, "code");
  assert.ok(!("scope" in params));
  assert.ok(!("auth_type" in params));
  assert.throws(
    () =>
      metaLoginParameters("instagram", true, undefined, "instagram_unified"),
    /Configure/,
  );
  const c = channel("instagram");
  c.connection = {
    revision: META_CONNECTION_REVISION,
    method: "instagram_unified",
    permissions: requiredMetaPermissions("instagram", "instagram_unified"),
  };
  c.subscription = {
    fields: requiredPageSubscriptions("instagram", "instagram_unified"),
    checkedAt: "now",
  };
  assert.equal(reconnectNotice(c), null);
  assert.ok(!c.connection.permissions.includes("business_management"));
  assert.equal(
    reconnectNotice({
      ...c,
      subscription: { fields: ["feed"], checkedAt: "now" },
    })?.reason,
    "subscriptions",
  );
});
test("old connections need the update; only current authorization plus subscriptions clears it", () => {
  assert.equal(
    reconnectNotice({ ...channel(), connection: undefined })?.reason,
    "update",
  );
  assert.equal(reconnectNotice(channel()), null);
  assert.equal(
    reconnectNotice({ ...channel(), subscription: undefined })?.reason,
    "subscriptions",
  );
  assert.equal(
    reconnectNotice({
      ...channel(),
      subscription: {
        fields: ["feed", "messages", "messaging_postbacks", "messaging_optins"],
        checkedAt: "now",
      },
    })?.reason,
    "subscriptions",
  );
});
test("Instagram installs on the linked Page, but requires its own messaging grant", () => {
  const c = channel("instagram");
  assert.equal(reconnectNotice(c), null);
  assert.equal(
    reconnectNotice({
      ...c,
      connection: {
        ...c.connection!,
        permissions: c.connection!.permissions.filter(
          (scope) => scope !== "instagram_manage_messages",
        ),
      },
    })?.reason,
    "permissions",
  );
});
test("transient identity errors do not demand reauthorization; confirmed grant errors and future requirements do", () => {
  const c = channel();
  assert.equal(reconnectNotice({ ...c, health: "error" }), null);
  const expired = reconnectNotice({ ...c, reauthorizationRequired: true });
  assert.equal(expired?.reason, "authorization");
  assert.notEqual(
    expired?.key,
    reconnectNotice({
      ...c,
      connectedAt: "2026-11-15T01:00:00Z",
      reauthorizationRequired: true,
    })?.key,
  );
  assert.equal(
    reconnectNotice({
      ...c,
      connection: { ...c.connection!, revision: META_CONNECTION_REVISION - 1 },
    })?.reason,
    "update",
  );
});
test("reconnect starts OAuth for the exact account, including encoded identifiers", () => {
  assert.equal(
    reconnectHref(channel(), true),
    "/api/meta/connect?account=1&platform=facebook&reconnect=facebook%3A123",
  );
  assert.equal(
    reconnectHref(channel("instagram"), false),
    "/api/meta/connect?platform=instagram",
  );
});
