# Meta development configuration

Configured for the ManyChatClone Meta business app on 2026-11-07.

- App ID: `1864210051661859`
- Mode: **Live**, enabled after the owner requested an open app for sharing. The switch remained enabled after reloading Meta. No business portfolio was assigned and no App Review or business verification was submitted.
- Graph/webhook version: `v27.0`
- Facebook Login for Business configuration: `Comment to DM`, ID `1768195821147890`
- Login type: General, user access token
- Configured permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_read_user_content`, `pages_manage_engagement`, `pages_messaging`
- Privacy policy supplied by the owner: https://admanage.ai/privacy
- Temporary origin: https://payday-ringtone-loans-lovers.trycloudflare.com
- OAuth callback: `https://payday-ringtone-loans-lovers.trycloudflare.com/api/meta/callback`
- Webhook callback: `https://payday-ringtone-loans-lovers.trycloudflare.com/api/meta/webhook`
- Active app-level subscriptions: Instagram `comments`; Page `feed`.

Credentials are in the ignored `.env.local` file, with owner-only file permissions. Public registration is enabled. Each tester has a separate password-protected workspace; the original workspace is named `owner`. App Secret, owner password, session secret, encryption key, and webhook verification token must never be copied here.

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

`ALLOW_SIGNUP=true` is enabled. Testers open the HTTPS origin, choose **Create your own workspace**, then pick a unique name and a password of at least 12 characters. The name is the login identifier; there is no email/password recovery in this testing release. Each workspace owns its automations, connections, pending OAuth records, and delivery records. Existing owner data was migrated under the `owner` workspace.
