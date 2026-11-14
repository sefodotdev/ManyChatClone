> Convex/Vercel migration update — 9 November 2026: the temporary tunnel configuration described below is historical. The backend/database now run on Convex. Production must use the stable Vercel/custom origin for APP_URL, Meta OAuth and webhooks; see [deployment](vercel-deployment.md#provider-cutover). No real recipient delivery is claimed by the migration, and live sending remains disabled.

# Meta development configuration

> **14 November update:** the app is now owned by the user-selected **Opulent Agency** portfolio (Unverified). Instagram uses a separate, Instagram-compatible Unified Login configuration, ID `1403982076132958`, and the stable Vercel callback. This removes the linked-Page discovery dependency. The older direct Instagram Login setup is unavailable for this newer app. See [separate connection behavior and activation requirements](instagram-connection-options.md). Historical settings below predate that change.

Configured for the ManyChatClone Meta business app on 2026-11-07. Public-origin settings repaired on 2026-11-08 after a localhost configuration change and expired Quick Tunnels. Updated to a requested LocalTunnel hostname on 2026-11-09; see the current launcher and limitations below.

- App ID: `1864210051661859`
- Mode: **Live**, enabled after the owner requested an open app for sharing. The switch remained enabled after reloading Meta. No business portfolio was assigned and no App Review or business verification was submitted.
- Graph/webhook version: `v27.0`
- Facebook Login for Business configuration: `Comment to DM`, ID `1768195821147890`
- Login type: General, user access token
- Configured permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_read_user_content`, `pages_manage_engagement`, `pages_messaging`
- Privacy policy supplied by the owner: https://admanage.ai/privacy
- Current development origin: https://manychat-seif-connect.loca.lt
- OAuth callback: `https://manychat-seif-connect.loca.lt/api/meta/callback`
- Webhook callback: `https://manychat-seif-connect.loca.lt/api/meta/webhook`
- Active app-level subscriptions: Instagram `comments`; Page `feed`.

Credentials are in the ignored `.env.local` file, with owner-only file permissions. Personal sign-in now uses Clerk email OTP or its separately configured Facebook connection. Users create isolated workspaces or explicitly link existing ones; the original workspace is named `owner`. `ALLOW_SIGNUP` applies only to explicit legacy password mode. App Secret, owner password, session secret, encryption key, and webhook verification token must never be copied here.

Meta's Basic Settings screen returned a technical-error page. The privacy policy, app domain, and website were saved through Meta's documented Application API and read back successfully. `Allow API Access to app settings` was temporarily enabled to perform that repair, then disabled again.

Both Meta callback subscriptions are active. The public HTTPS verification challenge and an independently signed webhook request returned HTTP 200. This verifies the callback and signature-processing path; it is not a live comment-to-DM delivery test.

Meta accepted Live mode, but the requested permissions remain at Standard Access. Live mode does not grant Advanced Access or approval to use other people's business assets. Advanced Access requires a verified business portfolio and the relevant review. The owner chose to leave the business unassigned, so unrestricted third-party account authorization remains blocked by Meta’s access requirements. Testers need eligible app roles/access until those requirements are completed.

## Selected accounts missing after authorization

Selecting assets in Meta's consent dialog and obtaining usable Page credentials are separate steps. The reported consent screens selected 24 Pages and 20 Instagram accounts; the final Facebook picker displayed only Opulent AI and Golden Bull. The previous backend relied only on `/me/accounts` and discarded entries without Page tokens. It did not compare the list against Meta's granular Page grants. The documented login configuration above also omits `business_management`; Meta documents that business-linked Pages require that permission and a role in the linked business to appear in `/me/accounts`.

The discovery repair inspects the same user's token with `/debug_token`, deduplicates the paginated Page list, and attempts direct Page reads for missing IDs explicitly granted under Page permissions. Each recovered Page still requires a Page token returned by Meta; selecting an asset does not bypass provider authorization. Instagram permission target IDs are never treated as Page IDs. Partial results include warnings, and only warnings and public account identities reach the browser. Tokens remain in the encrypted, expiring workspace-bound pending record.

**14 November signup repair:** the new identity had only two Facebook Pages and one Instagram account; its stored grant lacked `business_management`. The OAuth route previously dropped both `scope` and `auth_type=rerequest` whenever `META_LOGIN_CONFIG_ID` was set. It now sends the current required scopes and rerequest parameter alongside the existing user-token configuration, retaining authorization-code exchange. Meta explicitly supports including `scope` with a user-token configuration, although it recommends maintaining permissions in the saved configuration. This behavior must not be reused for a system-user configuration, for which `scope` is unsupported.

Discovery now also reconciles the same user's accessible business portfolios through paginated `owned_pages` and `client_pages` reads when business access is granted. Explicit granular Page targets remain enforced, duplicates are removed, and each candidate still needs a usable Page token. Partial business failures retain available accounts with a warning; provider pagination URLs are never followed. Business reads are bounded to 20 portfolios and 60 requests. No other Clerk identity's cached accounts are copied.

Keep `business_management` in the existing **Facebook Login for Business → Configurations → Comment to DM** configuration, preserving its user-token type and existing permissions/assets. Appropriate access/review and the user's business role are still required. Use **Refresh Meta access** after deployment and approve the business permissions and intended assets; existing credentials cannot gain a new scope without consent. Regression fixtures recover 24 Pages and 20 linked Instagram accounts from an initial two-Page list. The complete real account set still requires a fresh user authorization to verify.

The Facebook picker intentionally shows Facebook Pages. Use the Instagram channel to select professional Instagram accounts linked to accessible Pages; this method does not support standalone Instagram login.

References: [Facebook Login for Business user-token configurations](https://developers.facebook.com/documentation/facebook-login/facebook-login-for-business), [Meta User Accounts change](https://developers.facebook.com/docs/graph-api/changelog/non-versioned-changes/nvc-2023), [token inspection](https://developers.facebook.com/docs/graph-api/reference/debug_token), [Page fields](https://developers.facebook.com/docs/graph-api/reference/page).

## Previous Quick Tunnel (historical)

The commands in this section describe the earlier Cloudflare setup. The current LocalTunnel launcher below supersedes them.

The hostname remains valid only while the current Cloudflare tunnel process is running. Restarting a Quick Tunnel normally creates a new hostname. After a tunnel hostname changes, update `APP_URL` in `.env.local`, the app domain/website, the allowed OAuth redirect, and both webhook callback subscriptions in Meta.

Commands used:

```bash
npm start
cloudflared tunnel --url http://127.0.0.1:3000 --protocol http2 --no-autoupdate
```

The server must be restarted after changes to `.env.local`. Use the HTTPS origin when logging in; OAuth cookies must remain on that same origin.

## Separate tester workspaces

Sign in with Clerk, then create a workspace or choose **Link existing workspace** with previous credentials to retain earlier channel connections. Clerk ownership and channel authorization are separate. Workspace records, OAuth state, channels and jobs remain isolated. See [Clerk setup](clerk-auth-setup.md).

## Public-origin repair — 8 November 2026

The reported “Connections are not configured” screen was caused by `APP_URL=http://localhost:3000` under `npm start`; production Meta setup requires a public HTTPS callback origin. All required Meta credentials were present. Meta still referenced an older, unreachable Quick Tunnel. The intermediate `copper-convertible-demographic-unsubscribe.trycloudflare.com` tunnel subsequently ended while work was paused, so the final repair uses the current origin listed above.

The repair changed only `APP_URL` in `.env.local`, preserving every other setting and the file's `0600` mode. It saved and reloaded the current `/api/meta/callback` in Facebook Login for Business's allowed redirects, updated the app domain/website and both existing webhook subscriptions, and verified their current callbacks and active state through the Graph API. Existing redirect/domain entries were retained during transition. Meta's broken Basic Settings page required temporarily enabling settings API access; that switch was turned **off** again and verified after reload. No app mode, permissions, business portfolio, App Review or verification assertion was changed.

`/api/meta/connect` now sends a request from localhost or another host to the canonical HTTPS **product connection page before creating OAuth state**. That page establishes its own authenticated session if required. This keeps Clerk session cookies and `mc_oauth` on the callback origin. A noncanonical request cannot create pending state; the public-host request still requires an authenticated workspace. The UI distinguishes a local callback address from missing service credentials.

The current app/worker pair was restarted with the same database after checking there were no pending or processing jobs. The tunnel serving this project was restored after its earlier process ended; the unrelated named tunnel was left untouched. A consistent SQLite backup and private configuration snapshots were saved under ignored `data/`. Existing channel rows and encrypted tokens and all workspace rows matched the pre-repair backup; no prior automation/channel/workspace IDs were removed. The pre-pause snapshot differed by one automation revision and two accepted-send records; the repair retained the current revision and history rather than restoring the older snapshot. No verification check created live message jobs or initiated real authorization.

Verification: **52 tests**, typecheck, production build, API smoke, node UI smoke and `npm run smoke:channels` passed. The channel smoke uses a temporary database, fake provider credentials and no worker; it checks canonical-host handoff, authenticated connection UI, both scoped authorization URLs and secure workspace-bound state cookies without contacting Meta. The running public sign-in returned HTTP 200, localhost handoff matched the current origin, and the public webhook verification challenge returned HTTP 200 with the expected response. Actual account consent and recipient delivery were not performed by the agent. Meta's existing Standard/Advanced Access limitations remain separate.

Use the public HTTPS workspace for channel connection. A Quick Tunnel is temporary; if it ends or the machine restarts, its replacement hostname must be synchronized across `APP_URL`, app domain/website, allowed OAuth redirects and both webhook subscriptions again. A stable domain/tunnel is still needed for dependable sharing.

## Requested LocalTunnel hostname — 9 November 2026

The remembered CLI behavior matches [LocalTunnel](https://github.com/localtunnel/localtunnel): `npx --yes localtunnel@2.0.2 --port 3000 --subdomain manychat-seif-connect`. It requests an available name under `loca.lt`; it does **not** reserve that name permanently. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) generate random names. A named Cloudflare tunnel with a custom public hostname still requires an accessible domain/zone, which the signed-in account did not contain.

From this project directory, start the app/worker in one terminal and the tunnel in another:

```bash
npm start
```

```bash
npm run tunnel
```

The app and tunnel are already running after this repair; do not launch duplicate copies. `npm run tunnel` reads the HTTPS `loca.lt` name from `.env.local` and requests it consistently. It refuses a random fallback when the name is unavailable, and reconnects after client exit without changing application or Meta configuration. It passes no application credentials to the tunnel CLI and stops only its own client processes on Ctrl+C.

Use this project launcher rather than the raw command: direct LocalTunnel connections initially worked but later returned HTTP 408 after idle time. Its client opens local HTTP sockets before requests arrive. The launcher places a loopback-only relay in front of Next.js, keeps those idle sockets away from the application's header timeout, and opens an upstream connection for each actual request. The relay restores the configured public Host and HTTPS forwarding headers, preserves the browser's Origin and cookies, streams requests/responses, and never retries a failed HTTP request.

The new origin is synchronized across `APP_URL`, the sole allowed Facebook Login for Business OAuth callback, Meta's app domain/website, and both existing webhook subscriptions. Instagram `comments` and Page `feed` fields were retained. Allowed redirects and the disabled settings API access switch were verified after reload; Graph API read-back verified the domain, website and webhook callbacks. Meta accepted both subscription verification handshakes. Old Quick Tunnel redirect entries were removed. The app and worker were restarted together after an empty-queue check; only the old project Quick Tunnel was subsequently retired. T3 Code's unrelated named tunnel was untouched.

Validation: **55 tests passed**, typecheck, isolated production build, production API smoke and isolated channel smoke passed. Repeated public sign-in and webhook challenges passed after idle periods, with browser-like and provider-like user agents and no consent/password interstitial observed. The configured-origin workspace probe returned `401` (authentication required, origin accepted); an untrusted origin returned `403`. A consistent backup was taken before the runtime change; current channel rows including encrypted credentials, workspace, automation and job rows matched it, and SQLite integrity was `ok`. Only `APP_URL` changed in `.env.local`, retaining mode `0600`; private rollback snapshots remain ignored under `data/maintenance/`.

This remains a development tunnel: hostname availability and service continuity are not guaranteed. If the requested name is unavailable, the launcher waits rather than silently moving callbacks elsewhere. No real Clerk inbox login, Meta account consent or recipient message delivery was performed during this migration. Meta approval requirements and Clerk's shared-development Facebook app blocker remain separate unresolved dependencies.
