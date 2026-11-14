# Separate Facebook and Instagram connections

Updated 14 November 2026 after inspecting the signed-in Meta dashboard and the current Unified Login documentation.

## Connection failure investigation — 14 November 2026

The three labels did not represent three implemented authorization flows. Both **Connect Via Meta** and **Connect Via Instagram** used the same Unified Login URL. The Meta dashboard currently explicitly states: **API setup with Instagram login is not available for newer apps**. The direct Instagram option is now disabled with an explanation; it no longer promises an independent Instagram authorization flow. Unified Login remains the primary option, with `prompt=login` and the documented `display=popup` presentation. Meta controls which login choices appear. The Page-based Business Suite option stays separate. Missing Unified Login configuration no longer silently starts Page-based authorization.

The saved **Comment to DM** Facebook user-token configuration still had nine permissions and omitted `business_management`, despite the route requesting that scope. Added that permission in Meta's dashboard, saved, reopened the configuration and verified ten selected permissions. Existing grants are unchanged: Facebook and Page-based Instagram connections need fresh approval with **Edit settings**, including the intended assets and business access. A successful configuration save does not prove that all 24 Pages are now accessible.

The dashboard also explicitly warns that **Facebook Login for Business requires advanced access** to `public_profile`; it is currently Standard Access with **Verification required**. The Instagram profile/comment/message permissions and `business_management` also remain Standard Access without approved App Review. These provider restrictions are consistent with the reported **Feature unavailable** error, but that error alone does not identify a unique cause. App roles can test supported flows; independent client onboarding still needs the required verification and Advanced Access. No review or verification declaration was submitted during this repair.

The stable Vercel callback is already in the allowed OAuth redirect list. The setup screen initially selects the older tunnel callback when reopened; choosing the Vercel entry changes its generated example URL but does not persist that selection on reload. The app supplies the Vercel callback explicitly, so this UI default is not evidence that app traffic is being redirected to the old tunnel.

Failed installation now reports the exact missing permission names while retaining grant enforcement, encrypted tokens, membership checks and existing workspace data. Real account consent and the resulting account list must still be verified by the account holder.

Validation: 81 Node tests and 158 Vitest tests passed, along with `npm run typecheck`, `npm run build` and the isolated `npm run smoke`. Backend changes were deployed to the existing development target `seif-kh0304:manychat-clone:dapper-gecko-449`. No credentials were migrated, no backend was switched to production and no recipient messages were sent.

## Cause of missing accounts

The original Instagram connection depended on Facebook Login, `/me/accounts`, and the Instagram account linked to each returned Facebook Page. A missing Page therefore hid its Instagram account too. The new signup had two Facebook Pages and one Instagram account saved; the stored permissions omitted `business_management`. Another identity's cached account catalog cannot be copied to repair that grant.

The Facebook repair retains explicit required scopes when using the existing user-token configuration and reconciles authorized business-owned/client Pages. Facebook requests now contain only Facebook/Page permissions. Only the selected platform's candidates are stored by each OAuth exchange.

## Instagram Unified Login

The user's reference offers separate Instagram connection choices. Meta's dashboard explicitly says that the older **API setup with Instagram login is not available for newer apps**. This app uses **API setup with Unified login** instead. The supported flow allows Instagram or Facebook credentials without requiring a linked Facebook Page; it requires a business portfolio.

The user selected **Opulent Agency** as the app's owning portfolio. Meta confirmed the ownership connection. The portfolio is still **Unverified**.

Created configuration **Instagram Messaging**, ID `1403982076132958`. The dashboard marks it **Instagram Login Compatible** and confirms:

- General login variation; system-user access token; no scheduled expiration.
- Instagram account required; no Facebook Page or ad account requested.
- `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages` only.
- Saved redirect: `https://manychat-clone-lilac.vercel.app/api/meta/callback`.
- Existing webhook callback: `https://manychat-clone-lilac.vercel.app/api/meta/webhook`.

Opening this configuration's actual OAuth URL with `prompt=login` displayed both the signed-in Facebook option and **Continue with Instagram**. No account consent or message delivery was performed by that inspection.

## Runtime behavior

`META_INSTAGRAM_LOGIN_CONFIG_ID` selects this system-user configuration independently of `META_LOGIN_CONFIG_ID`, the Facebook user-token configuration. It is configured on the existing development Convex backend and stable Vercel frontend. Preview environments remain separate. Existing local secrets are preserved.

The authenticated, expiring OAuth state stores the selected method and server-selected configuration ID. Callback data cannot change the method or target workspace. A system-user code is exchanged once using the Meta app credentials, without the user-token `fb_exchange_token` step. Grant inspection validates the app, permissions and business identity. The same token reads `/me?fields=client_business_id` and the paginated `/me/assigned_instagram_accounts` edge. It never uses Facebook Page discovery for this method. Optional profile lookup failures retain the authorized identities. Tokens are encrypted before saving account assets.

Each Instagram account installs on its own `/{instagram-account-id}/subscribed_apps` edge on `graph.facebook.com`, using `comments`, `live_comments`, `messages`, `messaging_postbacks` and `messaging_referral`. Separate installation keys prevent mixing these fields with Page subscriptions. Existing media, profile, comment and messaging operations use the same Graph host and canonical Instagram account ID. Reconnect requirements depend on the stored connection method; Unified Instagram connections do not require Facebook Page permissions or `business_management`.

Accounts remain scoped to the verified Clerk identity. Each connection creates one workspace, and reconnecting the same Instagram account retains its existing workspace, drafts and history. A reconnect must include that account in the fresh grant and confirm its installation before acknowledging completion. Failed or cancelled consent does not complete it. Explicit grants from several portfolios accumulate in that identity's catalog; one authorization lists only the assets shared for its selected portfolio.

The direct Instagram add-account screen uses a dedicated split layout: identity, title and back navigation on a gray left surface; connection actions on a white right surface. It never loads the saved-account catalog or displays search, account counts, a table, empty account-list states or per-row Connect actions. The ordinary Accounts management screen and Facebook Page picker are preserved.

**Connect Via Meta** starts Unified Login. **See More Options** shows the unavailable direct Instagram option as disabled, explains the supported Meta alternative, and exposes **Meta Business Suite**, which starts the linked-Page/Facebook route. Passwords are entered only on the provider's page. The reference's third-party business-partner claim is not copied.

Fresh direct Unified Instagram consent for one account now confirms its installation and creates or reopens its workspace automatically. The OAuth callback returns directly to that workspace; no second account-list click is needed. If direct Unified consent unexpectedly returns several Instagram accounts, the server requests a new consent with only the intended account selected. It does not choose an arbitrary account, connect all returned accounts, or fall back to a cached list. A targeted reconnect can still find its exact workspace account within a larger fresh grant. Callback failures retain the Instagram platform so recovery stays on its focused onboarding screen.

## Remaining provider activation

Fresh user consent is required to obtain the new account list and credentials. App ownership and a successful deployment do not grant Advanced Access. The dashboard still requires App Review, and production access requires business verification. Eligible app roles can test the connection; unrestricted client onboarding and comment webhooks remain subject to Meta's access requirements. No app review was submitted, no business declarations were invented, and existing credentials were not force-upgraded.

## References

- [Unified Login overview](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/)
- [Setup, login parameters and assigned Instagram accounts](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
- [System-user token storage and lifecycle](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication)
- [Unified Login permissions and access levels](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions)
- [Account webhook installation and access requirements](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)

## Meta Business Suite account selection — 14 November 2026

Business Suite authorization may share several Instagram accounts. This is a normal result, not an authorization error. The callback saves all authorized Instagram candidates for the verified identity and returns to the Instagram account picker, including when only one account is returned. The shared Facebook/Instagram split-layout picker displays each account with its own Connect action. Selecting an account installs only that account and creates or reopens its workspace. Refresh and reconnect links retain the Business Suite method.

Targeted reconnect still requires the exact existing account in the fresh grant and returns directly to its workspace. Direct Unified onboarding retains its separate behavior. Account catalogs and connection mutations remain scoped to the authenticated identity, and credentials stay encrypted and server-only.

Validation for the Business Suite picker: 81 Node tests, 164 Vitest tests, typecheck and production build passed. Regression coverage verifies one or multiple returned accounts, no automatic installation, explicit selection, identity isolation and callback routing.
