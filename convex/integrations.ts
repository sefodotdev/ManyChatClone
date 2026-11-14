"use node";
import { nameVariables } from "../lib/message-variables";
import { extractMessaging } from "../lib/messaging-events";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { randomBytes, createHmac } from "node:crypto";
import { encrypt, decrypt, equal, validSignature } from "../lib/security";
import {
  graph,
  exchangeCode,
  discoverPages,
  redactProviderError,
  safeProfilePicture,
  MetaError,
} from "../lib/meta";
import {
  hashPassword,
  verifyPassword,
  validWorkspace,
  normalizeWorkspace,
} from "../lib/passwords";
import { extractComments } from "../lib/automation";
import { discoverInstagramAccounts } from "../lib/instagram-unified";
import { fail, clean, trusted } from "./store";
import {
  META_CONNECTION_REVISION,
  requiredMetaPermissions,
  requiredPageSubscriptions,
} from "../lib/meta-connection";

// This validator is kept here too because a Node action cannot import a file
// registering query/mutation functions into its runtime bundle.
const credential = v.optional(
  v.object({ gateway: v.string(), session: v.string() }),
);
export const execute = action({
  args: { name: v.string(), body: v.any(), credential },
  handler: async (ctx, a): Promise<any> => {
    const b = a.body;
    const read = (kind: string, id?: string): Promise<any> =>
      ctx.runQuery(internal.api.integrationRead, {
        kind,
        ...(id ? { id } : {}),
        ...(a.credential ? { credential: a.credential } : {}),
      });
    const update = (kind: string, body: any): Promise<any> =>
      ctx.runMutation(internal.api.integrationUpdate, {
        kind,
        body: clean(body),
        ...(a.credential ? { credential: a.credential } : {}),
      });
    const account = (kind: string, body: any = {}): Promise<any> =>
      ctx.runMutation(internal.account.change, { kind, body: clean(body) });
    const connectAccount = async (assetId: string) => {
      const asset = await account("reserve", { assetId });
      const unified = asset.data.connection?.method === "instagram_unified";
      // Facebook credentials install through the Page; Unified Login installs
      // on the Instagram account itself. Their subscription fields never mix.
      const fields = [
        ...new Set([
          ...(unified ? [] : asset.subscribedFields || []),
          ...requiredPageSubscriptions(
            asset.platform,
            asset.data.connection?.method,
          ),
        ]),
      ];
      try {
        const result = await graph<{ success?: boolean }>(
          `${unified ? asset.account_id : asset.pageId}/subscribed_apps`,
          decrypt(asset.token),
          "POST",
          { subscribed_fields: fields },
        );
        if (result.success !== true)
          fail(
            "Meta did not confirm the connection. Reauthorize your accounts and try again.",
            502,
          );
        return await account("finish", {
          assetId: asset.id,
          attempt: asset.attempt,
          fields,
        });
      } catch (error) {
        await account("release", {
          assetId: asset.id,
          attempt: asset.attempt,
        }).catch(() => {});
        if (error instanceof MetaError) fail(error.message, 502);
        throw error;
      }
    };
    if (a.name === "account.oauth.start")
      return account("state", {
        platform: b.platform,
        reconnectId: b.reconnectId,
        method: b.method,
      });
    if (a.name === "account.oauth.exchange") {
      const selection = await account("consumeState", {
        state: String(b.state || ""),
      });
      if (b.cancelled)
        fail("Connection cancelled. Your existing workspaces are unchanged.");
      if (typeof b.code !== "string" || !b.code)
        fail("Meta did not return an authorization code.");
      let items: any[], warnings: string[];
      if (selection.method === "instagram_unified") {
        try {
          const discovered = await discoverInstagramAccounts(
            await exchangeCode(b.code, true),
            selection.configId,
          );
          items = discovered.items.map((item) => ({
            ...item,
            token: encrypt(item.token),
          }));
          warnings = discovered.warnings;
        } catch (error) {
          if (error instanceof MetaError) fail(error.message, 502);
          throw error;
        }
      } else {
        const discovered = await discoverPages(
          await exchangeCode(b.code),
          selection.platform === "instagram",
        );
        warnings = discovered.warnings;
        items = discovered.pages
          .flatMap((p) => [
            {
              platform: "facebook",
              accountId: p.id,
              pageId: p.id,
              name: p.name,
              username: p.name,
              pictureUrl: p.pictureUrl,
              token: encrypt(p.token),
              connection: {
                revision: META_CONNECTION_REVISION,
                permissions: p.permissions || [],
              },
            },
            ...(p.instagram?.id
              ? [
                  {
                    platform: "instagram",
                    accountId: p.instagram.id,
                    pageId: p.id,
                    name: p.instagram.username || p.name,
                    username: p.instagram.username || "",
                    pictureUrl: safeProfilePicture(
                      p.instagram.profile_picture_url,
                    ),
                    token: encrypt(p.token),
                    connection: {
                      revision: META_CONNECTION_REVISION,
                      permissions: p.permissions || [],
                    },
                  },
                ]
              : []),
          ])
          .filter((item) => item.platform === selection.platform);
      }
      if (!items.length)
        fail(
          ["Meta did not return any accessible accounts.", ...warnings].join(
            " ",
          ),
        );
      if (
        selection.platform === "instagram" &&
        selection.method === "instagram_unified" &&
        !selection.reconnectId &&
        items.length !== 1
      )
        fail(
          "Meta shared more than one Instagram account. Connect again and select only the Instagram account you want to add. No workspace was created.",
        );
      // A reconnect must use this approval's exact asset, never a cached Page
      // that Meta omitted. Other granted assets remain available for onboarding.
      const saved = await account("saveAssets", { items });
      const installId =
        selection.reconnectId ||
        (selection.platform === "instagram" &&
        selection.method === "instagram_unified"
          ? `instagram:${items[0].accountId}`
          : undefined);
      if (installId) {
        const item = items.find(
          (item) => `${item.platform}:${item.accountId}` === installId,
        );
        if (!item)
          fail(
            [
              "Meta did not grant access to the Page or Instagram account for this workspace. Reconnect and select this account in Meta's access settings. Your workspace has not been updated.",
              ...warnings,
            ].join(" "),
          );
        const missingPermissions = requiredMetaPermissions(
          item.platform as "facebook" | "instagram",
          item.connection.method,
        ).filter((scope) => !item.connection.permissions.includes(scope));
        if (missingPermissions.length)
          fail(
            `Meta did not grant all permissions needed for this workspace. Missing permissions: ${missingPermissions.join(", ")}. Open Edit settings when reconnecting and allow the requested access for this account. If Meta does not offer it, the service operator must update the app's Facebook Login for Business configuration and check its access level.`,
          );
        const asset = saved.assets.find(
          (asset: { channelId: string }) => asset.channelId === installId,
        );
        await connectAccount(asset.assetId);
      }
      return {
        count: items.length,
        warnings,
        platform: selection.platform,
        ...(selection.platform === "instagram"
          ? selection.method === "instagram_unified"
            ? { connected: true }
            : { chooseAccount: true }
          : {}),
        ...(selection.reconnectId
          ? { reconnectId: selection.reconnectId, reconnected: true }
          : {}),
      };
    }
    if (a.name === "account.connect")
      return connectAccount(String(b.assetId || ""));
    if (a.name === "webhook") {
      if (typeof b.raw !== "string" || b.raw.length > 1000000)
        fail("Payload too large.", 413);
      if (!validSignature(b.raw, b.signature || null))
        fail("Invalid signature.", 401);
      let events, messages;
      try {
        const payload = JSON.parse(b.raw);
        events = extractComments(payload);
        messages = extractMessaging(payload);
      } catch {
        fail("Invalid webhook JSON.");
      }
      // Bound each transaction while accepting the complete verified batch.
      // If a later chunk fails, Meta's replay is safe through event deduplication.
      for (let offset = 0; offset < events.length; offset += 50)
        await ctx.runMutation(internal.delivery.ingest, {
          events: events.slice(offset, offset + 50),
        });
      for (const event of messages) {
        if (
          !/^\d+$/u.test(event.senderId) ||
          event.optinStatus ||
          event.opensWindow === false ||
          Date.now() - event.timestamp > 24 * 3600000 ||
          event.timestamp > Date.now() + 300000
        )
          continue;
        try {
          const context = await ctx.runQuery(internal.delivery.profileContext, {
            platform: event.platform,
            accountId: event.accountId,
            senderId: event.senderId,
            eventId: event.id,
          });
          if (!context) continue;
          const fields =
            event.platform === "instagram"
              ? "name,username"
              : "first_name,last_name" +
                (process.env.META_USER_LOCALE_ENABLED === "true"
                  ? ",locale"
                  : "");
          const profile = await graph<Record<string, unknown>>(
            `${event.senderId}?fields=${fields}`,
            decrypt(context.token),
          );
          const field = (key: string, max = 100) =>
            typeof profile[key] === "string"
              ? (profile[key] as string).slice(0, max).trim()
              : "";
          const fullName =
            field("name") ||
            [field("first_name"), field("last_name")].filter(Boolean).join(" ");
          event.variables = Object.fromEntries(
            Object.entries({
              ...nameVariables(fullName),
              ...(field("first_name")
                ? { first_name: field("first_name") }
                : {}),
              ...(field("last_name") ? { last_name: field("last_name") } : {}),
              ...(field("locale", 30) ? { locale: field("locale", 30) } : {}),
            }).filter(([, value]) => !!value),
          );
        } catch {
          /* Missing profile permissions do not prevent a conversation. */
        }
      }
      for (let offset = 0; offset < messages.length; offset += 50)
        await ctx.runMutation(internal.delivery.interact, {
          events: messages.slice(offset, offset + 50),
        });
      return { received: true };
    }
    if (a.name === "oauth.start")
      return update("state", {
        platform: b.platform === "facebook" ? "facebook" : "instagram",
      });
    if (a.name === "oauth.exchange") {
      const state = await update("consumeState", {
        state: String(b.state || ""),
      });
      if (b.cancelled)
        fail("Connection cancelled. You can reconnect whenever you are ready.");
      if (typeof b.code !== "string" || !b.code)
        fail("Meta did not return an authorization code.");
      const { pages, warnings } = await discoverPages(
        await exchangeCode(b.code),
      );
      const eligible =
        state.platform === "instagram"
          ? pages.filter((p) => p.instagram?.id)
          : pages;
      if (!eligible.length)
        fail(
          state.platform === "instagram"
            ? [
                "No eligible Instagram accounts found. This connection requires a professional Instagram account linked to an accessible Facebook Page.",
                ...warnings,
              ].join(" ")
            : [
                "No Facebook Pages found. Grant access to at least one Page you manage.",
                ...warnings,
              ].join(" "),
        );
      if (state.platform === "instagram" && eligible.length < pages.length)
        warnings.push(
          `${pages.length - eligible.length} of your accessible Facebook Pages did not return a linked Instagram account. Instagram access selected in Meta still requires an accessible Page link for this connection method.`,
        );
      return update("savePages", {
        workspace: state.workspace,
        data: encrypt(
          JSON.stringify({
            platform: state.platform,
            pages: eligible,
            warnings,
          }),
        ),
      });
    }
    if (a.name === "oauth.pages" || a.name === "oauth.select") {
      const r = await read("pages", String(b.key || "")),
        data = JSON.parse(decrypt(r.data));
      if (a.name === "oauth.pages")
        return clean({
          platform: data.platform,
          warnings: data.warnings || [],
          pages: data.pages.map((p: any) => ({
            id: p.id,
            name: p.name,
            instagram: p.instagram,
          })),
        });
      const p = data.pages.find((p: any) => p.id === b.pageId);
      if (!p) fail("Select an authorized Page.");
      const accountId = data.platform === "instagram" ? p.instagram.id : p.id,
        id = `${data.platform}:${accountId}`;
      const reserved = await update("reservePages", {
        workspace: r.workspace,
        key: b.key,
        channelId: id,
        pageId: p.id,
      });
      // The legacy Facebook Login path uses the same linked-Page installation.
      // Instagram comments are subscribed separately in the app dashboard.
      const fields = [
        ...new Set([
          ...(reserved.subscribedFields || []),
          ...requiredPageSubscriptions(data.platform),
        ]),
      ];
      const subscription = await graph(
        `${p.id}/subscribed_apps`,
        p.token,
        "POST",
        { subscribed_fields: fields },
      );
      if (subscription.success !== true)
        fail(
          "Meta did not confirm the webhook subscription. Reconnect; existing saved connections are retained.",
          502,
        );
      const channel = {
        id,
        platform: data.platform,
        accountId,
        pageId: p.id,
        name: p.name,
        username:
          data.platform === "instagram"
            ? p.instagram.username || p.name
            : p.name,
        connectedAt: new Date().toISOString(),
        pictureUrl:
          data.platform === "instagram"
            ? safeProfilePicture(p.instagram.profile_picture_url)
            : p.pictureUrl,
        subscription: { fields, checkedAt: new Date().toISOString() },
        connection: {
          revision: META_CONNECTION_REVISION,
          permissions: p.permissions || [],
        },
      };
      return update("saveChannel", {
        workspace: r.workspace,
        channel,
        token: encrypt(p.token),
      });
    }
    if (a.name === "channels.media" || a.name === "channels.check") {
      const r = await read("channel", String(b.id || "")),
        c = r.data,
        token = decrypt(r.token);
      if (a.name === "channels.media") {
        if (typeof b.after !== "string" || b.after.length > 2000)
          fail("Invalid publication cursor.");
        const result = await graph<any>(
          `${c.accountId}/${c.platform === "instagram" ? "media?fields=id,caption,media_url,thumbnail_url,permalink,timestamp&limit=30" : "posts?fields=id,message,full_picture,permalink_url,created_time&limit=30"}${b.after ? `&after=${encodeURIComponent(b.after)}` : ""}`,
          token,
        );
        return {
          data: result.data,
          after: result.paging?.next
            ? result.paging.cursors?.after || null
            : null,
        };
      }
      let reauthorizationRequired = false;
      let health = "healthy",
        healthMessage =
          "Meta accepted an identity read. This check does not verify messaging permission or recipient delivery.";
      try {
        const identity = await graph<{ id: string }>(
          `${c.accountId}?fields=id`,
          token,
        );
        if (identity.id !== c.accountId)
          throw new MetaError(
            "Meta returned a different account identity. Reconnect this account.",
            false,
            false,
            true,
          );
      } catch (e) {
        health = "error";
        reauthorizationRequired =
          e instanceof MetaError && e.reauthorizationRequired;
        healthMessage = redactProviderError(
          e instanceof Error ? e.message : "Connection check failed.",
          token,
        );
      }
      return update("check", {
        workspace: r.workspace,
        id: c.id,
        connectedAt: c.connectedAt,
        health,
        healthMessage,
        reauthorizationRequired,
      });
    }
    if (a.name === "workspaces.claim") {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) fail("Sign in to continue.", 401);
      if (
        typeof b.slug !== "string" ||
        !b.slug ||
        b.slug.length > 40 ||
        typeof b.password !== "string" ||
        !b.password ||
        b.password.length > 200
      )
        fail("Enter the existing workspace name and password.");
      if (
        await ctx.runMutation(internal.api.limit, {
          id: `workspace-claim:${identity.subject}`,
          max: 10,
          window: 900000,
        })
      )
        fail("Too many attempts. Try again in 15 minutes.", 429);
      const r = await ctx.runQuery(internal.api.legacyRead, {
        slug: b.slug.trim().toLowerCase(),
      });
      const valid =
        r?.id === "owner"
          ? !!process.env.OWNER_PASSWORD &&
            process.env.OWNER_PASSWORD.length >= 12 &&
            equal(b.password, process.env.OWNER_PASSWORD)
          : await verifyPassword(
              b.password,
              r?.salt || "missing-workspace",
              r?.password_hash || "0".repeat(128),
            );
      if (!r || !valid) fail("Incorrect workspace name or password.", 401);
      return ctx.runMutation(internal.api.claimFinish, {
        workspace: r.id,
        salt: r.salt,
        hash: r.password_hash,
      });
    }
    if (a.name === "session.login" || a.name === "session.logout") {
      trusted(a.credential);
      if (process.env.AUTH_PROVIDER !== "legacy")
        fail("Sign in with an email code or Facebook.", 410);
      if (a.name === "session.logout")
        return ctx.runMutation(internal.api.legacyFinish, {
          credential: a.credential,
          body: { logout: true },
        });
      const slug = normalizeWorkspace(b.workspace || "owner"),
        register = b.mode === "register";
      if (
        typeof b.password !== "string" ||
        b.password.length > 200 ||
        slug.length > 40
      )
        fail("Enter a valid workspace name and password.");
      const key = register ? `signup:${b.client}` : `login:${b.client}:${slug}`;
      if (
        await ctx.runMutation(internal.api.limit, {
          id: key,
          max: 10,
          window: register ? 3600000 : 900000,
        })
      )
        fail("Too many attempts. Please try again later.", 429);
      let details: any = {};
      if (register) {
        if (!validWorkspace(slug))
          fail(
            "Use 3–40 lowercase letters, numbers, or hyphens for your workspace name. “owner” is reserved.",
          );
        if (b.password.length < 12)
          fail("Choose a password of at least 12 characters.");
        if (
          await ctx.runMutation(internal.api.limit, {
            id: "signup:global",
            max: 100,
            window: 3600000,
          })
        )
          fail("Too many signups. Please try again later.", 429);
        const salt = randomBytes(24).toString("hex");
        details = {
          register: true,
          slug,
          salt,
          hash: (await hashPassword(b.password, salt)).toString("hex"),
        };
      } else {
        const r = await ctx.runQuery(internal.api.legacyRead, { slug });
        const valid =
          r?.id === "owner"
            ? !!process.env.OWNER_PASSWORD &&
              process.env.OWNER_PASSWORD.length >= 12 &&
              equal(b.password, process.env.OWNER_PASSWORD)
            : await verifyPassword(
                b.password,
                r?.salt || "missing-workspace",
                r?.password_hash || "0".repeat(128),
              );
        if (!r || !valid || r.claimed)
          fail("Incorrect workspace name or password.", 401);
        details = { workspace: r.id };
      }
      const token = randomBytes(32).toString("hex");
      if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
        fail("Workspace access is not configured.", 503);
      const session = createHmac("sha256", process.env.SESSION_SECRET)
        .update(token)
        .digest("hex");
      await ctx.runMutation(internal.api.legacyFinish, {
        credential: a.credential,
        body: { ...details, session },
      });
      return { token, workspace: slug };
    }
    fail("Unknown integration action.", 404);
  },
});
