# Meta development configuration

Configured for the ManyChatClone Meta business app on 2026-11-07. Public-origin settings repaired on 2026-11-08 after a localhost configuration change and expired Quick Tunnels.

- App ID: `1864210051661859`
- Mode: **Live**, enabled after the owner requested an open app for sharing. The switch remained enabled after reloading Meta. No business portfolio was assigned and no App Review or business verification was submitted.
- Graph/webhook version: `v27.0`
- Facebook Login for Business configuration: `Comment to DM`, ID `1768195821147890`
- Login type: General, user access token
- Configured permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_read_user_content`, `pages_manage_engagement`, `pages_messaging`
- Privacy policy supplied by the owner: https://admanage.ai/privacy
- Temporary origin: https://recognition-gamma-manufacture-buses.trycloudflare.com
- OAuth callback: `https://recognition-gamma-manufacture-buses.trycloudflare.com/api/meta/callback`
- Webhook callback: `https://recognition-gamma-manufacture-buses.trycloudflare.com/api/meta/webhook`
- Active app-level subscriptions: Instagram `comments`; Page `feed`.

Credentials are in the ignored `.env.local` file, with owner-only file permissions. Personal sign-in now uses Clerk email OTP or its separately configured Facebook connection. Users create isolated workspaces or explicitly link existing ones; the original workspace is named `owner`. `ALLOW_SIGNUP` applies only to explicit legacy password mode. App Secret, owner password, session secret, encryption key, and webhook verification token must never be copied here.

Meta's Basic Settings screen returned a technical-error page. The privacy policy, app domain, and website were saved through Meta's documented Application API and read back successfully. `Allow API Access to app settings` was temporarily enabled to perform that repair, then disabled again.

Both Meta callback subscriptions are active. The public HTTPS verification challenge and an independently signed webhook request returned HTTP 200. This verifies the callback and signature-processing path; it is not a live comment-to-DM delivery test.

Meta accepted Live mode, but the requested permissions remain at Standard Access. Live mode does not grant Advanced Access or approval to use other people's business assets. Advanced Access requires a verified business portfolio and the relevant review. The owner chose to leave the business unassigned, so unrestricted third-party account authorization remains blocked by Meta’s access requirements. Testers need eligible app roles/access until those requirements are completed.

## Temporary tunnel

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
