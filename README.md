# Comment Studio

An independent comment automation app with isolated tester workspaces, a neutral white/gray product interface, blue actions and self-hosted InterVariable. The implementation includes explicit draft/publication revisions, guided and graph views of the comment rule, contact records/tags, library folders/Trash, channel onboarding and delivery inspection.

This is not full Manychat parity. See [implementation status](docs/implementation-status.md) and [the original evidence and phased roadmap](docs/manychat-parity-roadmap.md) for delivered, partial, unverified and externally blocked work. Inbox, sequences, campaigns, team invitations/roles, billing, AI and expanded channels remain unfinished.

## Run locally

Requires **Node.js 24 or later**.

```bash
npm install
npm run dev
```

Open **http://localhost:3000**. Next.js starts here; Convex runs the backend and scheduled delivery independently. Select the verified development backend in `.env.convex.local` and sync it in a separate terminal with the dedicated target wrapper. See [Convex setup and migration](docs/convex-migration.md). You can create, save, edit, duplicate, delete, and preview drafts without Meta credentials. The workspace initially has no connected accounts or sent-message history. Local previews are simulations.

On a fresh installation, copy `.env.example` to `.env.local`, configure Clerk with a `convex` JWT template (`aud: convex`), and select a Convex development backend before signing in. **Do not overwrite an existing `.env.local`.** The current installation already has a CLI-created Clerk development app and keys. Only the Clerk publishable key belongs in `NEXT_PUBLIC_`; never expose secret keys or Meta credentials. See [Clerk access setup](docs/clerk-auth-setup.md).

```bash
cp .env.example .env.local
```

## Shared testing

Send testers the app origin. They sign in through Clerk with an **email verification code** or **Facebook**, then open **Manage Accounts → New Account**. Choose Instagram or Facebook Messenger, authorize with Meta, and connect a specific account to create its own isolated workspace. **My Profile → Manage Accounts** lists connected accounts with profile photos and platform badges. Existing users can **Link a previous workspace** with their earlier workspace name/password. New identities never inherit the owner workspace. `ALLOW_SIGNUP` controls only the explicit legacy password mode; Clerk registration is controlled by its instance settings. See [account and channel workspaces](docs/account-workspaces.md).

Meta Live mode and Meta permission approval are separate. Public app signup does not grant Facebook/Instagram access. Standard Access is limited by Meta; unrestricted account connections require the appropriate App Review and business verification. See [the current Meta configuration](docs/meta-development-setup.md) for this installation’s status and temporary URL.

## What works in this release

- Clerk personal accounts with email OTP and Facebook only, an account manager, one-channel workspace creation/linking/switching, and server-side session revocation. The split login layout follows the supplied reference with independent branding.
- Existing official Facebook Login for Business, Page discovery/selection, encrypted credentials, subscriptions and signed comment webhooks for Instagram linked through Facebook and Facebook Pages.
- Any-comment or NFKC case-insensitive whole-word/phrase included/excluded keywords. Exclusion wins. Top-level comments remain the default; received nested comments can be enabled. Own-account comments are suppressed.
- Publication thumbnails/captions/dates/permalinks, cursor pagination and manual IDs. IDs outside loaded pages are labeled unverified rather than declared deleted.
- Up to ten optional public-response variants; the selected text is fixed when enqueuing. One initial private reply with platform-appropriate content, an optional raw URL and `{{first_name}}` with an explicit safe fallback. No verified first name is inferred from a comment username.
- Separate draft saving and atomic publication of immutable revisions. View/restore published versions as drafts. Pending jobs retain original text/revision/node IDs. Local unsaved edits can be recovered in the same browser tab; they are never automatically published.
- Automation creation opens a draggable node canvas with connection handles, pan/zoom, fit/auto-arrange and a right-hand inspector. Node positions/connections persist with the draft and published revision; incomplete connections block publication. On-demand preview uses the same evaluator. Button, quick-reply and typed-response branches continue after a verified interaction within the messaging window; see Message content and variables below.
- Nested library folders, filters/sorting, bulk pause/move/Trash/restore, duplicate, permanent deletion from Trash, and three executable comment recipes. Automation pagination currently operates on loaded workspace rules.
- Channel-scoped contacts from new matching events, cursor-paginated search, contact profile/history, tag creation/assignment/removal/filtering, and workspace CSV export (maximum 10,000 contacts; spreadsheet formulas neutralized). Subscription remains unknown without explicit consent. No historical contacts are fabricated.
- Independent public/private delivery records, actual accepted-send totals, new runs and unique identified contacts, queue counts, worker heartbeat and operator resolution of uncertain sends without resending. Delivery/open/click receipts are unavailable.
- Guided connection and separate permission refresh, disable/enable and remove. An identity-read health check does not prove messaging permissions or real delivery. Disabling retains credentials and pauses associated rules.
- Real module URLs, browser Back/Forward, compact navigation preference, keyboard dialogs, responsive layouts, workspace name/timezone preferences and audit logs.
- Existing workspace isolation, password hashing, durable jobs, deduplication and no automatic retry of uncertain sends remain enforced. Versioned migrations preserve existing IDs/credentials and snapshot existing live content.

Likes, Live broadcasts, ad-specific triggers, alternate Instagram Login, a human-agent inbox, campaign audience management and automated erasure are not implemented. Buttons, postbacks, quick replies and follow-ups are implemented within provider restrictions described below. Meta approval, connection permissions and recipient delivery remain separate from implementation and automated verification.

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
| `SESSION_SECRET`            | An independent random secret, at least 32 characters; required for legacy password sessions and retained for rate-limit identifiers.                                         |
| `OWNER_PASSWORD`            | Previous `owner` password, at least 12 characters, for explicitly linking existing data to a Clerk identity; also used in legacy mode.                                       |
| `ALLOW_SIGNUP`              | Legacy mode only: allow separate workspace/password registrations. Does not control Clerk registration.                                                                      |
| `DATABASE_PATH`             | Offline SQLite migration/backup source only. Never used by the running app.                                                                                                  |

Generate independent values for the encryption key, session secret, verification token, and workspace password, using a password manager or `openssl rand -hex 32`. Do not reuse your Meta app secret as an encryption key.

### 3. Register OAuth

Add this exact valid OAuth redirect URI:

```text
https://YOUR-DOMAIN/api/meta/callback
```

Set `APP_URL` to that same origin, configure your app domains, and use the same hostname when opening the workspace. From **New Account**, choose Instagram or Facebook Messenger. OAuth uses an expiring, one-time state value bound to an HTTP-only browser cookie and the signed-in identity. The callback discovers authorized Pages and linked Instagram accounts. Connecting a listed account creates its workspace. Tokens are exchanged and stored only on the server.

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
- With the implemented **Facebook Login** approach, the app enables account notifications through the linked **Page ID** `/subscribed_apps` edge with `subscribed_fields=["feed"]` for both platforms. Instagram `comments` belongs to the app-level Instagram object and must never be sent to the Page edge. See [Meta's Instagram webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram/).

The endpoint responds to Meta’s verification challenge and requires a valid `X-Hub-Signature-256` for event notifications. Signed events are committed to Convex before acknowledgment; scheduled actions perform delivery independently, with live sending disabled by default.

### 6. Connect and test

1. Restart with your settings, sign in, and open the account's workspace. **Settings → Account** manages only that account.
2. If you need a new account, open **Manage Accounts → New Account** and choose Instagram or Facebook Messenger.
3. Authorize with Meta and connect a listed account to create its workspace.
4. Create a draft in that workspace. Its account is automatic; choose all posts or a specific post, then write its trigger and messages.
5. Use **Run local test** to check keyword matching locally.
6. Click **Publish**, then have another eligible account leave a new top-level comment on the selected post.
7. Check the public reply, the recipient’s inbox/message requests, and **Delivery activity**. Meta’s sample webhook may contain placeholder account IDs and will be ignored unless they match a connected account.

A real Meta authorization and live message delivery cannot be verified until credentials, approved access, and eligible accounts are provided. The automated suite verifies request construction and local processing with mocked Meta sends.

## Message content and variables

The message editor supports text with up to three buttons, up to 13 quick replies, image/audio/video/file URLs, delays, email/phone/name/text collection, cards, and galleries of up to 10 cards. Each button has its own output and next message. Text fields have a searchable `{ }` picker. Variables appear as blue labeled chips in the editor and canvas, remain atomic when editing, and retain their original placeholders when saved or copied. Available fields are first/last/full name, email, phone, last text input, subscription date, subscription status, contact ID, locale, and timezone. `Subscribed` stores the first verified opt-in date, following the date semantics in [Manychat’s System Fields reference](https://help.manychat.com/en/articles/17741980-system-fields). Names are captured from Facebook comment identity where available. For both Instagram and Messenger, the first verified incoming message loads available names from Meta’s profile API before the automation prepares its reply; no previous conversation is required. Current saved contact fields also refresh follow-ups and collection retries. Instagram profile access requires a user message or supported messaging interaction, so a first comment-only private reply uses the configured first-name fallback until a name is known. Other missing values render empty. Email, phone, and IANA timezone come from collected or saved contact fields, not automatically from an Instagram or Facebook profile; subscription date requires a verified marketing opt-in. Collected fields appear in Contact details and CSV exports. Facebook locale enrichment additionally requires `pages_user_locale` and `META_USER_LOCALE_ENABLED=true` in Convex. A comment, response or button click never establishes marketing consent.

Message nodes expose and save their delivery method. **Send as a Private Reply** addresses the initial DM to the comment ID, permits one message within seven days, and does not open the conversation window. **Send within 24-hour window** addresses follow-ups to the verified recipient and requires a verified interaction in the last 24 hours, checked again immediately before dispatch. Legacy nodes keep these defaults automatically; duplicating an initial message creates a window message.

Facebook initial private replies support templates. Instagram comment private replies support one text or image message, including buttons or quick replies (use a Card for an image with buttons). Follow-ups wait for a postback button, quick reply, or a typed response through **After contact replies**; opening a website button alone does not open the messaging window. Instagram does not support file attachments or Messenger List widgets. Reconnect Facebook Pages to install `messages`, `messaging_postbacks`, and `messaging_optins` subscriptions; retain the app dashboard Instagram `messages` and `messaging_postbacks` subscriptions alongside `comments`.

**Messenger List** requests Meta marketing-message consent. Enable `META_MARKETING_MESSAGES_ENABLED=true` in Convex only after Meta approval. Verified opt-in and stop/resume webhook events update subscription status. This editor does not send marketing campaigns.

**Dynamic** blocks fetch one content block from an HTTPS endpoint. Add its exact origin to the comma-separated Convex variable `DYNAMIC_CONTENT_ALLOWED_ORIGINS` before publishing. The endpoint receives available contact variables as query parameters and returns `application/json`, for example `{ "id": "offer", "type": "text", "text": "Hello {{first_name}}", "buttons": [] }`. Supported responses are text, image/audio/video/file, card and gallery blocks; dynamic buttons may open HTTPS websites. Branches remain configured in the editor. Requests refuse private addresses, IP-literal hosts, redirects, embedded credentials, responses above 64 KB and requests longer than eight seconds. Resolved content is stored before sending so a safe retry uses the same payload. Local preview never fetches dynamic endpoints.

## Delivery behavior

- One initial private reply per qualifying comment. The worker conservatively enforces a seven-day maximum age for comment jobs; that guard is not a guarantee of provider eligibility. Further conversation requires the recipient to respond, and subsequent messaging is governed by Meta’s messaging window. Published button branches, quick replies and typed responses continue the conversation within 24 hours of the user interaction. The initial private reply always waits for a user interaction before continuing.
- The public reply and private DM are independent delivery jobs. An explicit failure of one does not prevent the other from being attempted.
- Repeated webhook deliveries create no duplicate jobs. Overlapping active automations on the same account/post scope are rejected to avoid multiple initial DMs.
- Explicit transient API errors retry with exponential backoff, up to five attempts. Permanent errors appear in Activity.
- A network failure after a send, or a process interrupted mid-send, is marked **Needs review**. Meta does not expose idempotency keys for these sends, so uncertain deliveries are not automatically repeated. Check the social account before taking any manual action. This does not promise distributed exactly-once delivery.
- Pausing/deleting a rule or disconnecting an account prevents pending sends. An API request already in flight can still complete. Disconnect removes the locally stored token and pauses associated rules; revoke the app in Facebook Business Integrations to remove Meta-side authorization as well.
- Tokens may expire or be revoked by Meta. Errors appear in Activity; reconnect through Channels to refresh authorization.
- Home activity reads the latest 100 deliveries through the workspace/date index. Contacts and delivery/log history use bounded cursor pages; residual text/platform/tag filters may produce an empty page with Next still available. Exact dashboard totals and exports retain explicit capacity guards and show errors when unavailable; they cannot block the persistent shell. There is no automatic personal-data retention or erasure policy; configure one appropriate to your business before operating a public service.

## Production runtime

Deploy the existing Next.js app on **Vercel** and its backend/database on **Convex**. `npm start` runs only Next.js; there is no polling worker or persistent application database file. Clerk identity and authenticated workspace membership are retained. See [deployment environments and commands](docs/vercel-deployment.md).

The app uses the development Convex deployment in the user-verified team `seif-kh0304`. Actual sending requires `DELIVERY_MODE=live` and either production mode or the explicit development opt-in: `APP_ENVIRONMENT=development` plus `ALLOW_DEVELOPMENT_DELIVERY=true`. The owner has authorized live testing on development. Local previews still send nothing, and earlier blocked or uncertain jobs are never replayed automatically. Never enable automatic action retries for message sends.

## Backup, migration and recovery

The existing SQLite database is preserved as an offline source. `npm run backup` creates a consistent source snapshot, while `npm run migrate:sqlite -- --output data/a-new-migration-directory` produces a consistent snapshot plus a hashed, resumable import manifest. Import quarantines pending/processing deliveries, preserves sent/uncertain records and deduplication IDs, and invalidates old OAuth pending material.

Current runtime backup/export and recovery use Convex. Preserve the original encryption key, and reconcile sends before restoring older data. See [the full reversible cutover procedure](docs/convex-migration.md) and [storage maintenance](docs/storage-maintenance.md). Never overwrite an existing `.env.local` or source database.

## Verification

```bash
npm test
npm run typecheck
npm run build
npm run smoke
npm run smoke:channels
npx playwright install chromium
npm run test:ui
# Opt-in: real DEVELOPMENT Clerk integration, reserved test emails, no emails sent
npm run test:auth
```

The channel smoke uses an isolated Next server, fake credentials and no worker to verify the public-host handoff, connection UI and OAuth state without contacting Meta.

The production API and browser smoke checks start an isolated app and local Convex backend with temporary credentials/storage. They check workspace isolation for all new APIs, login/logout, draft/publication behavior, request origins, webhook verification, navigation/history, local recovery, contact tagging, settings, narrow layouts and keyboard dialog behavior. Browser checks block non-local browser requests and mock publication reads; all checks use temporary storage and credentials.

The additional Clerk smoke checks use a development instance and reserved `+clerk_test@example.com` addresses, delete only the exact random test identities they create, and never start the delivery worker. They verify OTP enrollment/sign-in, workspace create/link/switch, access boundaries, logout and Facebook authorization initiation without completing a real social login.

Tests cover workspace isolation, worker routing, password hashing, matching, validation, payload parsing, authenticated token encryption, signature verification, queue deduplication, both Graph message payloads, pause behavior, retry handling, uncertain delivery review, draft persistence, and conflicting activation. Tests use the in-memory Convex test runtime or a disposable official local Convex backend and never send real messages. SQLite tests cover offline source migrations only.

## Implementation

- `components/`: routed workspace shell and independent Home, library, contact, settings, channel, activity and editor modules.
- `app/api/automations/`: authenticated validation and persistence.
- `app/api/meta/`: authorization, callbacks, Page selection, subscriptions, and webhook ingestion.
- `lib/automation.ts`, `lib/flow.ts`, `lib/capabilities.ts`: rule validation, shared comment graph/evaluator and implemented delivery capabilities.
- `convex/schema.ts`, `convex/reads.ts`, `convex/writes.ts`: indexed storage, contacts/tags, settings, metrics and transactional business logic.
- `lib/migrations.ts`: offline legacy SQLite migration regression support only.
- `convex/delivery.ts`, `convex/send.ts`, `convex/crons.ts`: atomic ingestion, bounded scheduling, safe delivery and watchdog recovery.
- `convex/api.ts`, `convex/integrations.ts`, `lib/backend.ts`: authenticated Convex access, server-only OAuth/provider actions and the Next.js boundary.
- `lib/security.ts`, `lib/auth.ts`, `lib/passwords.ts`: encryption, signatures, session guards and password hashing.
- `scripts/run.mjs`: starts only Next.js with separate app/Convex target configuration.
- `convex-tests/backend.test.ts`: tenant isolation, publication, scheduling, recovery, OAuth and import tests.
- `scripts/smoke.mjs`: built Next.js API verification against isolated local Convex.

InterVariable is self-hosted under the SIL Open Font License in `public/fonts/Inter-LICENSE.txt`. Legacy DM Sans assets remain available for existing cached pages. This project is independent of Manychat and Meta.

## API references

- [Instagram private replies](https://developers.facebook.com/documentation/instagram-platform/private-replies)
- [Instagram webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)
- [Messenger private replies](https://developers.facebook.com/documentation/business-messaging/messenger-platform/discovery/private-replies)
- [Next.js route handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
