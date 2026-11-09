"use node";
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
} from "../lib/meta";
import {
  hashPassword,
  verifyPassword,
  validWorkspace,
  normalizeWorkspace,
} from "../lib/passwords";
import { extractComments } from "../lib/automation";
import { fail, clean, trusted } from "./store";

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
    if (a.name === "webhook") {
      if (typeof b.raw !== "string" || b.raw.length > 1000000)
        fail("Payload too large.", 413);
      if (!validSignature(b.raw, b.signature || null))
        fail("Invalid signature.", 401);
      let events;
      try {
        events = extractComments(JSON.parse(b.raw));
      } catch {
        fail("Invalid webhook JSON.");
      }
      // Bound each transaction while accepting the complete verified batch.
      // If a later chunk fails, Meta's replay is safe through event deduplication.
      for (let offset = 0; offset < events.length; offset += 50)
        await ctx.runMutation(internal.delivery.ingest, {
          events: events.slice(offset, offset + 50),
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
      const pages = await discoverPages(await exchangeCode(b.code));
      const eligible =
        state.platform === "instagram"
          ? pages.filter((p) => p.instagram?.id)
          : pages;
      if (!eligible.length)
        fail(
          state.platform === "instagram"
            ? "No eligible Instagram accounts found. Link a professional Instagram account to a Facebook Page you manage."
            : "No Facebook Pages found. Grant access to at least one Page you manage.",
        );
      return update("savePages", {
        workspace: state.workspace,
        data: encrypt(
          JSON.stringify({ platform: state.platform, pages: eligible }),
        ),
      });
    }
    if (a.name === "oauth.pages" || a.name === "oauth.select") {
      const r = await read("pages", String(b.key || "")),
        data = JSON.parse(decrypt(r.data));
      if (a.name === "oauth.pages")
        return clean({
          platform: data.platform,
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
      const platforms = new Set([data.platform, ...reserved.platforms]),
        fields = [
          ...(platforms.has("facebook") ? ["feed"] : []),
          ...(platforms.has("instagram") ? ["comments"] : []),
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
        subscription: { fields, checkedAt: new Date().toISOString() },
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
      let health = "healthy",
        healthMessage =
          "Meta accepted an identity read. This check does not verify messaging permission or recipient delivery.";
      try {
        const identity = await graph<{ id: string }>(
          `${c.accountId}?fields=id`,
          token,
        );
        if (identity.id !== c.accountId)
          throw new Error(
            "Meta returned a different account identity. Reconnect this account.",
          );
      } catch (e) {
        health = "error";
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
