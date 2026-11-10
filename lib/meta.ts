import { createHmac } from "node:crypto";
import { appUrl } from "./security";
import type { Candidate } from "./types";
export class MetaError extends Error {
  constructor(
    message: string,
    public retryable = false,
    public uncertain = false,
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
    );
  }
  return data as T;
}
export const callbackUrl = () => `${appUrl()}/api/meta/callback`;
export async function exchangeCode(code: string) {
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
  if (!response.ok || data.error)
    throw new Error(
      "Meta could not authorize this connection. Please reconnect and grant the requested permissions.",
    );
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
export async function discoverPages(token: string): Promise<{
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
  const fields =
    "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}";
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
      "Some business-owned Pages may be missing because Meta has not granted business access. The service operator must add business_management to the Meta login configuration, then you must reconnect.",
    );
  }
  const byId = new Map<string, Page>();
  for (const page of pages)
    if (!byId.has(page.id) || page.access_token) byId.set(page.id, page);
  const grantedIds = new Set(
    (grant?.granular_scopes || [])
      .filter((s) => s.scope.startsWith("pages_"))
      .flatMap((s) => s.target_ids || [])
      .filter((id) => typeof id === "string" && /^\d+$/.test(id)),
  );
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
