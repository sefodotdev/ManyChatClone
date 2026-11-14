import { graph, MetaError, safeProfilePicture } from "./meta";
import {
  META_CONNECTION_REVISION,
  requiredMetaPermissions,
} from "./meta-connection";

/** Read only the accounts assigned to this freshly authorized business token. */
export async function discoverInstagramAccounts(
  token: string,
  configId: string,
) {
  const { data: grant } = await graph<{
    data: {
      app_id: string;
      is_valid: boolean;
      scopes?: string[];
      expires_at?: number;
      granular_scopes?: { scope: string; target_ids?: string[] }[];
    };
  }>(
    `debug_token?input_token=${encodeURIComponent(token)}`,
    `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`,
  );
  if (!grant?.is_valid || grant.app_id !== process.env.META_APP_ID)
    throw new MetaError(
      "Instagram authorization is invalid for this app. Connect again.",
    );
  const required = requiredMetaPermissions("instagram", "instagram_unified");
  if (required.some((scope) => !grant.scopes?.includes(scope)))
    throw new MetaError(
      "Meta did not grant the Instagram profile, comment and messaging permissions. Allow the requested access. Accounts outside the app's test roles require approved Advanced Access.",
    );
  const business = await graph<{ client_business_id?: string }>(
    "me?fields=client_business_id",
    token,
  );
  if (
    !business.client_business_id ||
    !/^\d+$/.test(business.client_business_id)
  )
    throw new MetaError(
      "Meta did not return the business portfolio for this Instagram connection. Connect again using Instagram Unified Login.",
    );
  type Account = {
    id: string;
    username?: string;
    name?: string;
    profile_picture_url?: string;
  };
  const accounts = new Map<string, Account>();
  const warnings: string[] = [];
  let after = "";
  const seen = new Set<string>();
  for (let n = 0; n < 20; n++) {
    const result = await graph<{
      data: Account[];
      paging?: { next?: string; cursors?: { after?: string } };
    }>(
      `me/assigned_instagram_accounts?fields=id,username&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      token,
    );
    for (const account of result.data) {
      if (!/^\d+$/.test(account.id)) continue;
      const allowed = required.every((scope) => {
        const targets = grant.granular_scopes?.find(
          (s) => s.scope === scope,
        )?.target_ids;
        return !targets || targets.includes(account.id);
      });
      if (allowed) accounts.set(account.id, account);
      else if (!warnings.length)
        warnings.push(
          "Some shared Instagram accounts lack the required permissions. Select them for profile, comment and messaging access when connecting again.",
        );
    }
    if (!result.paging?.next) break;
    const cursor = result.paging.cursors?.after;
    if (!cursor || seen.has(cursor) || n === 19) {
      warnings.push(
        "Meta's Instagram account list could not be fully loaded. Refresh Instagram access to try again.",
      );
      break;
    }
    seen.add(cursor);
    after = cursor;
  }
  // Display enrichment is optional and cannot hide a granted account.
  const values = [...accounts.values()];
  for (let offset = 0; offset < Math.min(values.length, 200); offset += 5) {
    await Promise.all(
      values.slice(offset, offset + 5).map(async (account) => {
        try {
          const profile = await graph<Account>(
            `${account.id}?fields=id,username,name,profile_picture_url`,
            token,
          );
          if (profile.id === account.id)
            accounts.set(account.id, { ...account, ...profile });
        } catch {
          /* Retain the authorized identity if optional profile fields fail. */
        }
      }),
    );
  }
  return {
    warnings,
    items: [...accounts.values()].map((account) => ({
      platform: "instagram" as const,
      accountId: account.id,
      // A distinct installation key keeps Page subscriptions and locks separate.
      pageId: `instagram:${account.id}`,
      name: account.name || account.username || "Instagram account",
      username: account.username || "",
      pictureUrl: safeProfilePicture(account.profile_picture_url),
      token,
      connection: {
        revision: META_CONNECTION_REVISION,
        method: "instagram_unified" as const,
        permissions: required,
        configId,
        clientBusinessId: business.client_business_id,
        ...(grant.expires_at ? { expiresAt: grant.expires_at * 1000 } : {}),
      },
    })),
  };
}
