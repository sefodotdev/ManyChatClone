# Manychat Studio

An independent Manychat-inspired app with separate tester workspaces for **Instagram and Facebook comment-to-DM automations**. The interface follows Manychat’s current black, white, hot pink, and yellow palette. It includes a dashboard, templates, an automation editor, a phone preview, social account connections, and a delivery log.

This is the first comment-automation release, not a full implementation of Manychat’s CRM, inbox, broadcasts, billing, or other channels.

## Run locally

Requires **Node.js 24 or later**.

```bash
npm install
npm run dev
```

Open **http://localhost:3000**. Both the Next.js app and the delivery worker start together. You can create, save, edit, duplicate, delete, and preview drafts without Meta credentials. The workspace initially has no connected accounts or sent-message history. Public example conversations are illustrations.

For live connections, copy `.env.example` to `.env.local`, fill in the settings below, and restart. Never place secrets in `NEXT_PUBLIC_` variables or commit `.env.local`.

```bash
cp .env.example .env.local
```

## Shared testing

With `ALLOW_SIGNUP=true`, send testers the public HTTPS origin. Each person selects **Create your own workspace**, chooses a unique workspace name and a password of at least 12 characters, and connects their own accounts from **Channels**. New workspaces do not inherit another workspace’s connections or automations.

Meta Live mode and Meta permission approval are separate. Public app signup does not grant Facebook/Instagram access. Standard Access is limited by Meta; unrestricted account connections require the appropriate App Review and business verification. See [the current Meta configuration](docs/meta-development-setup.md) for this installation’s status and temporary URL.

## What works in this release

- Instagram professional accounts linked to a Facebook Page, and Facebook Pages.
- Official Facebook Login authorization, return callback, Page discovery, account selection, and webhook subscription.
- Any-comment or case-insensitive whole-word/phrase keyword triggers, including Unicode keywords.
- All current/future posts, or one selected post. The editor loads the latest 30 posts from connected accounts and supports manual Meta post IDs.
- Optional public comment reply followed by one initial private DM, with an optional plain-text URL.
- A local trigger simulator and phone preview. Previews never send messages or inflate statistics.
- SQLite persistence, encrypted tokens, signed webhook validation, webhook deduplication, durable jobs, and delivery history.
- Pause, reactivate, duplicate, delete, and disconnect controls.
- Public registration for separate password-protected workspaces when `ALLOW_SIGNUP=true`. Page connections, automations, OAuth state, delivery logs, and statistics are isolated by workspace.
- Existing installations migrate into the `owner` workspace without changing saved automation IDs. Local development is open only when authentication and signup are both disabled.

The release handles top-level comments on ordinary posts and reels. Live broadcasts, paid-ad comment integrations, story triggers, follow-up DM flows, and Instagram Login without a linked Facebook Page are outside this release.

## Configure Meta

Real authorization and live sends require **your own Meta developer app**. Manychat’s credentials, approval, and business verification cannot be inherited by a clone.

### 1. Create and configure the app

Create the appropriate business app in [Meta for Developers](https://developers.facebook.com/apps/). Enable Facebook Login for Business, Instagram API with Facebook Login, and Messenger as appropriate for your chosen channels. Complete the app’s required business details, privacy policy, and data deletion configuration using your actual business information.

Instagram accounts must be professional, public, and linked to a Facebook Page you manage. Facebook Pages need the appropriate management and messaging tasks for the person authorizing the app.

### 2. Fill in the environment

| Setting                     | Purpose                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                   | Your canonical public HTTPS origin, with no trailing slash. Local UI-only default: `http://localhost:3000`.                                                                  |
| `META_APP_ID`               | Your Meta app ID.                                                                                                                                                            |
| `META_APP_SECRET`           | Your Meta app secret. Also verifies webhook signatures.                                                                                                                      |
| `META_API_VERSION`          | A Graph version supported by your app. The example uses `v27.0`, shown in the current Meta documentation inspected for this implementation.                                  |
| `META_LOGIN_CONFIG_ID`      | Your Facebook Login for Business configuration ID, if your app uses one. Configure its permissions to match the list below. When absent, the app requests scopes explicitly. |
| `META_WEBHOOK_VERIFY_TOKEN` | A random verification string you choose; enter the exact same value in Meta’s webhook setup.                                                                                 |
| `TOKEN_ENCRYPTION_KEY`      | Exactly 64 hexadecimal characters, representing an AES-256 key. Keep stable so stored account tokens remain decryptable.                                                     |
| `SESSION_SECRET`            | An independent random secret, at least 32 characters.                                                                                                                        |
| `OWNER_PASSWORD`            | Original `owner` workspace password, at least 12 characters. Required before Meta connections can start.                                                                     |
| `ALLOW_SIGNUP`              | Set `true` to allow separate tester registrations; set `false` to close new registrations.                                                                                   |
| `DATABASE_PATH`             | Persistent SQLite file. Default: `./data/manychat.sqlite`.                                                                                                                   |

Generate independent values for the encryption key, session secret, verification token, and workspace password, using a password manager or `openssl rand -hex 32`. Do not reuse your Meta app secret as an encryption key.

### 3. Register OAuth

Add this exact valid OAuth redirect URI:

```text
https://YOUR-DOMAIN/api/meta/callback
```

Set `APP_URL` to that same origin, configure your app domains, and use the same hostname when opening the workspace. OAuth uses an expiring, one-time state value bound to an HTTP-only browser cookie. The callback discovers authorized Pages and sends you back to select an account. Tokens are exchanged and stored only on the server.

### 4. Configure permissions

The Instagram flow requests:

- `pages_show_list`
- `pages_read_engagement`
- `pages_manage_metadata`
- `instagram_basic`
- `instagram_manage_comments`
- `instagram_manage_messages`

The Facebook flow requests:

- `pages_show_list`
- `pages_read_engagement`
- `pages_read_user_content`
- `pages_manage_metadata`
- `pages_manage_engagement`
- `pages_messaging`

If you use `META_LOGIN_CONFIG_ID`, configure these permissions in that Meta login configuration. Meta may require additional permissions for assets granted through Business Manager; follow the app dashboard’s requirements for your asset arrangement.

Permissions and access levels must match the selected products and your app’s approved use case. **Instagram comment webhook notifications require Advanced Access and a published/Live app** under the current documentation. Complete App Review and business verification for production access. Standard Access for Facebook is limited to people with appropriate app roles. Simply clicking Connect cannot grant an app approval it does not have.

### 5. Configure webhooks

Use this callback for the Instagram and Page webhook objects:

```text
https://YOUR-DOMAIN/api/meta/webhook
```

Use `META_WEBHOOK_VERIFY_TOKEN` as the verify token. Enable webhook values, not changed-field names only.

- Subscribe the **Instagram object** to **comments**.
- Subscribe the **Page object** to **feed** for Facebook comment events.
- With the implemented **Facebook Login** approach, the app enables account notifications through the linked **Page ID** `/subscribed_apps` edge. It preserves the fields needed by both connected channels on that Page. An Instagram-ID subscription is used by other Instagram login approaches, not this one.

The endpoint responds to Meta’s verification challenge and requires a valid `X-Hub-Signature-256` for event notifications. Events are committed to SQLite before acknowledgment, and the worker sends replies independently.

### 6. Connect and test

1. Restart with your settings, sign in, and open **Channels**.
2. Click **Connect Instagram** or **Connect Facebook**.
3. Authorize access in Facebook, return to the app, and choose a Page/account.
4. Create a draft, select the connected account and post scope, and write its trigger and messages.
5. Use **Give it a little test** to check keyword matching locally.
6. Click **Go live**, then have another eligible account leave a new top-level comment on the selected post.
7. Check the public reply, the recipient’s inbox/message requests, and **Activity**. Meta’s sample webhook may contain placeholder account IDs and will be ignored unless they match a connected account.

A real Meta authorization and live message delivery cannot be verified until credentials, approved access, and eligible accounts are provided. The automated suite verifies request construction and local processing with mocked Meta sends.

## Delivery behavior

- One initial private reply per qualifying comment. Instagram and Facebook both limit the initial reply to seven days. Further conversation requires the recipient to respond, and subsequent messaging is governed by Meta’s messaging window. Follow-up sends are not implemented here.
- The public reply and private DM are independent delivery jobs. An explicit failure of one does not prevent the other from being attempted.
- Repeated webhook deliveries create no duplicate jobs. Overlapping active automations on the same account/post scope are rejected to avoid multiple initial DMs.
- Explicit transient API errors retry with exponential backoff, up to five attempts. Permanent errors appear in Activity.
- A network failure after a send, or a process interrupted mid-send, is marked **Needs review**. Meta does not expose idempotency keys for these sends, so uncertain deliveries are not automatically repeated. Check the social account before taking any manual action. This does not promise distributed exactly-once delivery.
- Pausing/deleting a rule or disconnecting an account prevents pending sends. An API request already in flight can still complete. Disconnect removes the locally stored token and pauses associated rules; revoke the app in Facebook Business Integrations to remove Meta-side authorization as well.
- Tokens may expire or be revoked by Meta. Errors appear in Activity; reconnect through Channels to refresh authorization.
- Activity shows the latest 100 deliveries. Dashboard totals aggregate all retained deliveries. There is no automatic personal-data retention or erasure policy; configure one appropriate to your business before operating a public service.

## Production runtime

```bash
npm run build
npm start
```

`npm start` starts both the Next.js production server and the worker. Set a stable HTTPS `APP_URL`, `OWNER_PASSWORD`, `SESSION_SECRET`, and all Meta settings. Deploy behind a TLS reverse proxy on a persistent Node host. A plain ephemeral/serverless deployment is not suitable for this SQLite file and always-running worker. Keep the database, WAL, and encryption key backed up securely, and run a single shared database workspace.

If your process manager runs services separately, run the Next server and `npm run worker` with identical environment settings and the same database path. Stop the worker before maintenance or changing its database. Do not run two separate app workspaces against the same Meta account unless you intend both to receive events.

Testers can create their own workspace using **Create your own workspace** on the sign-in page. Workspace names are unique, and passwords are stored with a random salt and scrypt. The original workspace is named `owner` and uses `OWNER_PASSWORD`. Store the workspace name and password: email verification and password recovery are not included in this testing release. A social account can be connected to one workspace at a time, preventing multiple initial DMs from competing workspaces.

Set `ALLOW_SIGNUP=false` to close registration. Existing workspaces can still sign in. Team invitations within a workspace, hosted billing, password recovery, and a complete production SaaS operations layer would be separate work.

## Verification

```bash
npm test
npm run typecheck
npm run build
npm run smoke
```

The production smoke check starts an isolated app and worker with temporary credentials/storage. It checks login/logout, protected APIs, draft persistence, activation guards, request origins, webhook verification, and missing-configuration handling.

Tests cover workspace isolation, worker routing, password hashing, matching, validation, payload parsing, authenticated token encryption, signature verification, queue deduplication, both Graph message payloads, pause behavior, retry handling, uncertain delivery review, draft persistence, and conflicting activation. Tests use an isolated temporary database and never send real messages.

## Implementation

- `components/`: responsive workspace UI, automation editor, phone preview, and connection dialogs.
- `app/api/automations/`: authenticated validation and persistence.
- `app/api/meta/`: authorization, callbacks, Page selection, subscriptions, and webhook ingestion.
- `lib/automation.ts`: rule validation, comment parsing, and matching.
- `lib/jobs.ts`: persistent queue and delivery processing.
- `lib/security.ts`, `lib/auth.ts`, `lib/accounts.ts`: encryption, signatures, workspace sessions, and password hashing.
- `scripts/run.mjs`: starts the app and worker together.
- `tests/automation.test.ts`: isolated processing and API tests.

DM Sans is self-hosted under the SIL Open Font License in `public/DM-Sans-OFL.txt`. This project is independent of Manychat and Meta.

## API references

- [Instagram private replies](https://developers.facebook.com/documentation/instagram-platform/private-replies)
- [Instagram webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- [Messenger private replies](https://developers.facebook.com/documentation/business-messaging/messenger-platform/discovery/private-replies)
- [Next.js route handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
