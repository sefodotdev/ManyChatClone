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
export async function discoverPages(token: string): Promise<Candidate[]> {
  type Page = {
    id: string;
    name: string;
    access_token: string;
    instagram_business_account?: { id: string; username?: string };
  };
  const pages: Page[] = [];
  let cursor = "";
  // Follow Graph cursors without ever accepting an external pagination URL.
  for (let n = 0; n < 20; n++) {
    const result = await graph<{
      data: Page[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(
      `me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`,
      token,
    );
    pages.push(...result.data);
    if (!result.paging?.next || !result.paging.cursors?.after) break;
    cursor = result.paging.cursors.after;
  }
  return pages
    .filter((p) => p.access_token)
    .map((p) => ({
      id: p.id,
      name: p.name,
      token: p.access_token,
      instagram: p.instagram_business_account,
    }));
}

export function redactProviderError(message: string, token = "") {
  let text = String(message);
  if (token) text = text.replaceAll(token, "[redacted]");
  return text
    .replace(
      /(access_token|appsecret_proof|client_secret)=([^&\s]+)/gi,
      "$1=[redacted]",
    )
    .slice(0, 1000);
}
