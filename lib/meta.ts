import { createHmac } from "node:crypto";
import { appUrl } from "./security";
import type { Candidate } from "./types";
export class MetaError extends Error {
  constructor(
    message: string,
    public retryable = false,
    public uncertain = false,
    public reauthorizationRequired = false,
  ) {
    super(message);
  }
}
export async function graph<T = Record<string, unknown>>(
  path: string,
  token: string,
  method = "GET",
  body?: Record<string, unknown>,
): Promise<T> {
  const version = process.env.META_API_VERSION;
  if (!version) throw new Error("Set META_API_VERSION in .env.local.");
  const url = new URL(
    `https://graph.facebook.com/${version}/${path.replace(/^\//, "")}`,
  );
  // App secret proof is required by Meta when enabled in app settings.
  if (process.env.META_APP_SECRET)
    url.searchParams.set(
      "appsecret_proof",
      createHmac("sha256", process.env.META_APP_SECRET)
        .update(token)
        .digest("hex"),
    );
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new MetaError(
      "Meta did not confirm the request. Check the account before retrying to avoid duplicate messages.",
      false,
      method === "POST",
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new MetaError(
      "Meta returned an unreadable response. Check the account before trying again.",
      false,
      method === "POST",
    );
  }
  if (!response.ok || data.error) {
    const err = data.error;
    throw new MetaError(
      err?.code === 190
        ? "Meta authorization expired or was revoked. Reconnect the selected account."
        : err?.code === 10 || err?.code === 200
          ? "Meta denied the requested permission. Reconnect and grant access. Independent accounts may require approved Advanced Access."
          : redactProviderError(
              err?.message || `Meta request failed (${response.status}).`,
              token,
            ),
      !!err &&
        typeof err.code === "number" &&
        (!!err.is_transient || response.status === 429) &&
        response.status < 500,
      method === "POST" &&
        (response.status >= 500 || !err || typeof err.code !== "number"),
      [190, 10, 200].includes(err?.code),
    );
  }
  return data as T;
}
export const callbackUrl = () => `${appUrl()}/api/meta/callback`;
export async function exchangeCode(code: string, systemUser = false) {
  const url = new URL(
    `https://graph.facebook.com/${process.env.META_API_VERSION}/oauth/access_token`,
  );
  url.search = new URLSearchParams({
    client_id: process.env.META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    redirect_uri: callbackUrl(),
    code,
  }).toString();
  const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    }),
    data = await response.json();
  if (
    !response.ok ||
    data.error ||
    typeof data.access_token !== "string" ||
    !data.access_token
  )
    throw new Error(
      "Meta could not authorize this connection. Please reconnect and grant the requested permissions.",
    );
  // Unified Login already returns a business integration system-user token.
  // fb_exchange_token applies to user tokens and must not be used here.
  if (systemUser) return data.access_token as string;
  // Exchange for a long-lived user token before discovering page tokens.
  const longUrl = new URL(
    `https://graph.facebook.com/${process.env.META_API_VERSION}/oauth/access_token`,
  );
  longUrl.search = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    fb_exchange_token: data.access_token,
  }).toString();
  const longResponse = await fetch(longUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    }),
    longData = await longResponse.json();
  if (!longResponse.ok || longData.error || !longData.access_token)
    throw new Error(
      "Meta could not create a long-lived connection. Please reconnect.",
    );
  return longData.access_token as string;
}
export async function discoverPages(token: string, includeInstagram = true): Promise<{
  pages: Candidate[];
  warnings: string[];
}> {
  type Page = {
    id: string;
    name: string;
    access_token?: string;
    picture?: { data?: { url?: string } };
    instagram_business_account?: {
      id: string;
      username?: string;
      profile_picture_url?: string;
    };
  };
  const fields = "id,name,access_token,picture{url}" +
    (includeInstagram ? ",instagram_business_account{id,username,profile_picture_url}" : "");
  const pages: Page[] = [];
  const warnings: string[] = [];
  // Inspect the grant independently of /me/accounts: a selected Page may not
  // appear in that edge, particularly with business/task-based access.
  const grantPromise =
    process.env.META_APP_ID && process.env.META_APP_SECRET
      ? graph<{
          data: {
            app_id: string;
            is_valid: boolean;
            scopes?: string[];
            granular_scopes?: { scope: string; target_ids?: string[] }[];
          };
        }>(
          `debug_token?input_token=${encodeURIComponent(token)}`,
          `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`,
        ).then(
          (r) => r.data,
          () => null,
        )
      : Promise.resolve(null);
  let cursor = "";
  // Follow Graph cursors without ever accepting an external pagination URL.
  for (let n = 0; n < 20; n++) {
    const result = await graph<{
      data: Page[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(
      `me/accounts?fields=${fields}&limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
      token,
    );
    pages.push(...result.data);
    if (!result.paging?.next) break;
    if (
      !result.paging.cursors?.after ||
      result.paging.cursors.after === cursor ||
      n === 19
    ) {
      warnings.push(
        "Meta's Page list could not be fully loaded. Reconnect to try again.",
      );
      break;
    }
    cursor = result.paging.cursors.after;
  }
  const grant = await grantPromise;
  if (grant && (!grant.is_valid || grant.app_id !== process.env.META_APP_ID))
    throw new MetaError(
      "Meta authorization is invalid for this app. Reconnect your account.",
    );
  if (!grant) {
    warnings.push(
      "The app could not verify which Pages Meta granted. Some selected Pages may be missing; reconnect to check again.",
    );
  } else if (!grant.scopes?.includes("business_management")) {
    warnings.push(
      "Meta did not grant business access (business_management), so business-owned Pages may be missing. Refresh Meta access and allow the requested business permissions. If Meta does not offer them, the service operator must check the login configuration and the app's approved access.",
    );
  }
  const pageGrants = (grant?.granular_scopes || []).filter((s) =>
    s.scope.startsWith("pages_"),
  );
  const grantedIds = new Set(
    pageGrants
      .flatMap((s) => s.target_ids || [])
      .filter((id) => typeof id === "string" && /^\d+$/.test(id)),
  );
  // /me/accounts can omit task-based/business Pages. Enumerate only businesses
  // accessible with this same user's token, and preserve explicit Page grants.
  // A business asset alone is insufficient: it must still yield a Page token.
  if (grant?.scopes?.includes("business_management")) {
    let incomplete = false;
    let requests = 0;
    async function businessEdge<T>(path: string): Promise<T[]> {
      const found: T[] = [];
      let after = "";
      const seen = new Set<string>();
      try {
        for (;;) {
          if (++requests > 60) {
            incomplete = true;
            break;
          }
          const result = await graph<{
            data: T[];
            paging?: { cursors?: { after?: string }; next?: string };
          }>(
            `${path}&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
            token,
          );
          found.push(...result.data);
          if (!result.paging?.next) break;
          const next = result.paging.cursors?.after;
          if (!next || seen.has(next)) {
            incomplete = true;
            break;
          }
          seen.add(next);
          after = next;
        }
      } catch {
        incomplete = true;
      }
      return found;
    }
    const businesses = await businessEdge<{ id: string }>(
      "me/businesses?fields=id",
    );
    const ids = [...new Set(businesses.map((b) => b.id))].filter((id) =>
      /^\d+$/.test(id),
    );
    if (ids.length > 20) incomplete = true;
    const restricted = pageGrants.some((s) => Array.isArray(s.target_ids));
    for (let offset = 0; offset < Math.min(ids.length, 20); offset += 3) {
      const results = await Promise.all(
        ids
          .slice(offset, Math.min(offset + 3, 20))
          .flatMap((id) =>
            ["owned_pages", "client_pages"].map((edge) =>
              businessEdge<Page>(`${id}/${edge}?fields=${fields}`),
            ),
          ),
      );
      for (const result of results)
        pages.push(
          ...result.filter((page) => !restricted || grantedIds.has(page.id)),
        );
    }
    if (incomplete)
      warnings.push(
        "Some business Pages could not be checked. Available accounts are shown; check your business access and refresh Meta access to try again.",
      );
  }
  const byId = new Map<string, Page>();
  for (const page of pages)
    if (!byId.has(page.id) || page.access_token) byId.set(page.id, page);
  const missing = [...new Set([...grantedIds, ...byId.keys()])].filter(
    (id) => !byId.get(id)?.access_token,
  );
  // Only inspect IDs supplied by Meta for this user's Page grant. The user
  // token must still authorize each read and yield an actual Page token.
  for (let offset = 0; offset < Math.min(missing.length, 200); offset += 5) {
    const results = await Promise.allSettled(
      missing
        .slice(offset, Math.min(offset + 5, 200))
        .map((id) => graph<Page>(`${id}?fields=${fields}`, token)),
    );
    results.forEach((result, index) => {
      const id = missing[offset + index];
      if (
        result.status === "fulfilled" &&
        result.value.id === id &&
        result.value.access_token
      )
        byId.set(id, result.value);
    });
  }
  const unavailable = [...new Set([...grantedIds, ...byId.keys()])].filter(
    (id) => !byId.get(id)?.access_token,
  ).length;
  if (unavailable)
    warnings.push(
      `${unavailable} selected Page${unavailable === 1 ? " could" : "s could"} not be made available. Selecting a Page in Meta does not guarantee a usable Page token. Check your Page tasks and the app's approved permissions, then reconnect.`,
    );
  return {
    pages: [...byId.values()]
      .filter((p) => p.access_token)
      .map((p) => ({
        id: p.id,
        name: p.name,
        token: p.access_token!,
        permissions: (grant?.scopes || []).filter((scope) => {
          const granular = grant?.granular_scopes?.find(
            (item) => item.scope === scope,
          );
          return (
            !granular?.target_ids ||
            granular.target_ids.includes(p.id) ||
            (!!p.instagram_business_account?.id &&
              granular.target_ids.includes(p.instagram_business_account.id))
          );
        }),
        pictureUrl: safeProfilePicture(p.picture?.data?.url),
        instagram: p.instagram_business_account
          ? {
              id: p.instagram_business_account.id,
              username: p.instagram_business_account.username,
              profile_picture_url: safeProfilePicture(
                p.instagram_business_account.profile_picture_url,
              ),
            }
          : undefined,
      })),
    warnings,
  };
}

export function safeProfilePicture(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      [...url.searchParams.keys()].some((key) =>
        /token|secret|proof/i.test(key),
      )
    )
      return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function redactProviderError(message: string, token = "") {
  let text = String(message);
  if (token) text = text.replaceAll(token, "[redacted]");
  return text
    .replace(
      /(access_token|input_token|appsecret_proof|client_secret)=([^&\s]+)/gi,
      "$1=[redacted]",
    )
    .slice(0, 1000);
}
