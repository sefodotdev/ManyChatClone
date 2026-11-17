# Next.js + Convex on Vercel

> **Current development mode — 10 November 2026:** the owner explicitly requested that the existing `https://manychat-clone-lilac.vercel.app` hostname use the **development** Convex deployment, `dapper-gecko-449`. A Vercel production frontend deployment is used solely to retain that hostname; it does not mean the backend is in production. Deploy backend changes with `dev --once --env-file .env.convex.local`, never `convex deploy`, while this development mode remains in effect. The previous database reset was a one-time action; preserve current accounts, automations and history. `brainy-goldfish-703` is reserved and unused by the app. The owner has now explicitly authorized real delivery testing on development; use the opt-in described below.

Next.js runs on Vercel, Convex runs the backend/database/background jobs, and Clerk remains the identity provider. Vercel needs no persistent filesystem, SQLite volume, worker process or polling cron. Node is pinned to 24.x. `vercel.json` selects Next.js and the production Convex region's nearest Vercel region, `iad1`.

## Environment separation

| Environment                      | Backend                                                     | Sending                                        |
| -------------------------------- | ----------------------------------------------------------- | ---------------------------------------------- |
| Isolated tests/smoke             | Disposable official local Convex backend                    | Disabled; no live credentials                  |
| Local development/Vercel preview | `dapper-gecko-449` or a dedicated branch preview deployment | Disabled                                       |
| Current stable Vercel hostname   | Development `dapper-gecko-449`                              | Live development testing, with explicit opt-in |
| Reserved Convex production       | `brainy-goldfish-703`, empty and unused                     | Disabled                                       |

The existing Clerk app is retained, including its user IDs. Its `convex` JWT template uses audience `convex`. Configure `CLERK_JWT_ISSUER_DOMAIN` on each Convex deployment to that Clerk instance's HTTPS frontend issuer. Never accept a user/workspace ID from a browser as authorization. Production Clerk keys, domain configuration and enabled email/Facebook methods remain Clerk instance responsibilities; the current installation uses its existing development Clerk instance rather than silently creating new identities.

Vercel production variables:

- `CONVEX_URL` = `https://dapper-gecko-449.eu-west-1.convex.cloud` during the current development phase. `NEXT_PUBLIC_CONVEX_URL` mirrors it; there is no browser database access in this integration. `APP_ENVIRONMENT=development` identifies the current phase. Switch to the reserved production backend only after an explicit production-release instruction.
- `AUTH_PROVIDER=clerk`, existing `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, and server-only `CLERK_SECRET_KEY`.
- `APP_URL` = stable production HTTPS origin. Keep Clerk callback origins and Meta's developer app settings aligned.
- Existing server-side Meta connection settings: `META_APP_ID`, `META_APP_SECRET`, `META_API_VERSION`, optional `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`. The existing setup diagnostics also validate `TOKEN_ENCRYPTION_KEY`; this key must match Convex and remains server-only.

Convex production variables:

- `AUTH_PROVIDER=clerk`, `CLERK_JWT_ISSUER_DOMAIN`.
- The original `TOKEN_ENCRYPTION_KEY`, `META_APP_ID`, `META_APP_SECRET`, `META_API_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`, `APP_URL`.
- `OWNER_PASSWORD` only for explicit legacy-workspace claiming; existing salted password hashes are migrated unchanged.
- `APP_ENVIRONMENT=production`, `DELIVERY_MODE=disabled`, `MIGRATION_MODE=disabled` after import.

Legacy compatibility deployments additionally need matching server-only `SESSION_SECRET` and `BACKEND_GATEWAY_SECRET`, plus explicit `AUTH_PROVIDER=legacy`. Keep the default Clerk mode. Preview variables use the separate dev backend and test Clerk configuration; omit live Meta credentials. Do not copy production database contents or enable sending in previews.

## Future production release checklist

The checklist below describes a future backend production release. It does not authorize switching the current app away from development.

Before cloud setup, the owner must log in to their new Convex account through the official flow and confirm its target team. This checkpoint was completed for `seif-kh0304`. New machines must repeat authentication as the intended account; never borrow an existing deployment key from another project.

1. Deploy compatible Convex schema/functions to the verified target with `scripts/convex-cli.mjs` and a dedicated target file. Keep imports/side effects gated.
2. Run `npm test`, `npm run typecheck`, `npm run build`, then `npm run smoke`. Smoke launches a fresh local backend and the built Next.js server with temporary credentials; it does not touch the cloud data or old SQLite file.
3. Set Vercel environment variables through its dashboard/official CLI using stdin for secrets. Inspect the explicit linked project/team before deployment. Never pull environment variables over `.env.local`; use a separate filename.
4. Deploy Next.js with `vercel deploy --prod` after the production backend is compatible. `npm run build` does not deploy Convex implicitly or require a deployment key. This deliberate two-step process lets backend migration finish before application cutover. CI can perform the same steps with a **new-project-scoped** Convex key in its secret store, then build/deploy Vercel. No deploy key is embedded in source.
5. Preview deploys use Vercel's preview variables and a separate backend. For per-branch Convex previews, use the official preview deploy key workflow in CI and override the emitted deployment URL only for that preview; retain the disabled-delivery environment gate.
6. Verify deployed sign-in, unauthorized API responses, signed webhook challenge, workspace membership, and protected read/write flows. Inspect build/runtime logs and deployment state. Real Meta sends require separate provider evidence; a successful build or identity-read check is not proof of messaging permission or recipient receipt.

## Provider cutover

Set these exact Meta URLs for the stable production origin:

```text
https://YOUR-PRODUCTION-ORIGIN/api/meta/callback
https://YOUR-PRODUCTION-ORIGIN/api/meta/webhook
```

Update Facebook Login for Business's valid OAuth redirect, app domain/website and Instagram/Page webhook subscriptions in the existing Meta app. Keep the existing comments/feed fields and verify token. The deployed Next.js endpoint preserves raw-body HMAC verification and forwards the signed payload to Convex, which verifies it again before committing ingress. OAuth codes and tokens are exchanged only in Convex Node actions. Existing stored account tokens remain encrypted under their original key.

Leave delivery disabled while validating callbacks, account permissions, imported counts and operator review. Do not turn imported jobs back into pending, do not replay old webhooks, and do not send messages as part of deployment verification. Configure a custom domain if the generated Vercel origin will later change; switching domains requires coordinated APP_URL, Clerk and Meta settings updates.

## Current deployment

### Unified app framing — 11 November 2026

The Automation title bar and neutral navigation theme are now shared across the
app through `components/app-header.tsx` and common CSS tokens for header height,
title typography, branding, navigation width, content padding and panel corners.
Home, Contacts, Automation, Delivery activity, every Settings tab, Accounts,
sign-in/sign-up, workspace setup and fallback pages use the shared styling.
The editor keeps its specialized controls and mobile layout, with a matching
66px desktop toolbar and shared background. Account and sign-in headers retain
their relevant actions; mobile authentication places the header above content.

Workspace and mobile navigation buttons become available after client
initialization, preserving the first click immediately after sign-in. Existing
workspace dropdown positioning, repeat-click toggling and outside dismissal
remain covered. The consistency preference is recorded in `AGENTS.md`.

Validation passed 126 tests, typecheck, the production build, isolated API smoke,
the complete desktop/mobile editor smoke, the focused library smoke and Clerk
integration smoke. New checks compare header sizing, typography and background
across nine workspace routes at desktop/mobile widths and across authentication
and account screens. The Clerk check covers new/existing OTP sign-in, account
creation, workspace switching and session revocation using disposable identities
and an isolated backend.

Vercel deployment `dpl_G4ysvedHFQgcYdPL4LEm5D7uBGvq`
(`manychat-clone-50ahr6cyg-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY**
on `https://manychat-clone-lilac.vercel.app`. Hosted checks confirmed shared
sign-in/sign-up headers and styles, redirects for six protected page routes,
and 401 responses from protected APIs. This release changes only the frontend;
Convex `dapper-gecko-449` and delivery settings remain unchanged. Verification
did not publish automations or send Meta messages.

### Shared dropdowns — 11 November 2026

All 19 select controls in the library, editor, canvas, message composer,
templates and delivery history use `components/select.tsx`. New select controls
should use this shared component and its `SelectItem`/`SelectGroup` children.
Menus follow the reference with white surfaces, subtle borders, 44px option
rows, muted group headings, optional icons and a selected checkmark.
Mobile menu text uses 13px to stay proportionate to the surrounding controls,
while retaining 44px tap rows. Radix
provides keyboard navigation, typeahead, focus restoration and viewport-aware
positioning. Menus inside native dialogs portal into that dialog to remain in
the browser's top layer. Named fields submit their original domain values.
The shared trigger toggles once per click or tap, so pressing it again closes
the menu without a touch-generated click reopening it. Trigger presses are
handled separately from outside dismissal; selection and keyboard controls
retain their standard behavior.

Coverage includes keyboard selection, Escape and outside dismissal, mobile
viewport fit, repeated mouse/touch trigger toggles, selection inside dialogs,
disabled options, preview-panel preservation, form values and canvas connections.
This is a frontend change;
the development Convex backend and delivery configuration are preserved.

Validation passed all 126 tests, typecheck, the production build, isolated API
smoke, library smoke and the complete desktop/mobile editor smoke. Vercel
`dpl_9KvzThVMeWYMU3CF81rikAuuyRtK`
(`manychat-clone-ne0k39jqp-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY**
on `https://manychat-clone-lilac.vercel.app`. Hosted checks verified the shared
dropdown stylesheet, sign-in, protected APIs and automation sign-in redirect.
The mobile typography follow-up passed all 126 tests, typecheck, build, API
smoke and library smoke; the hosted stylesheet confirms 13px mobile text and
44px tap rows.
The toggle correction was reproduced by a failing mobile touch regression
before the fix. Repeated touch toggles, desktop toggles, dialog toggles, option
selection, keyboard navigation and outside dismissal now pass library smoke.
All 126 tests, typecheck, build, API smoke and the full editor smoke also pass.

### Automation library redesign — 11 November 2026

The Automation library now has a dedicated title bar and secondary navigation,
folder tiles, folder breadcrumbs with rename, spaced list rows with sortable
metrics and overflow actions, and grid cards with lightweight previews of each
saved flow. Search, status/channel/trigger filters, page selection, bulk actions,
Trash, and scoped saved layout preferences remain available. Metrics show real
runs, contacts and accepted DMs.

Folders support nested children through an optional, backwards compatible
`parentId`. Renaming preserves the parent. Removing a folder moves its automations
and immediate subfolders to its parent without pausing automations or changing
published revisions. New scratch and template drafts created inside a folder
retain that folder. Folder creation and mutations enforce workspace ownership.

Validation passed 126 tests, typecheck, the production build, isolated API smoke,
the complete desktop/mobile editor smoke, and `npm run test:library`. The focused
library smoke covers view persistence, flow previews, rename/move, nested
breadcrumbs, search, selection, safe folder removal, mobile fit and menus, and
new-draft folder persistence.

Development Convex `dapper-gecko-449` in verified team `seif-kh0304` was updated
through the dedicated wrapper. `.env.local` was verified unchanged. Vercel
`dpl_CZ8MBcPYCgwJTKP9fBs4T7rK4c8a`
(`manychat-clone-bk3s4e6ly-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY**
on `https://manychat-clone-lilac.vercel.app`. Hosted checks confirmed the new
library styles, sign-in, protected APIs and automation sign-in redirect. The
frontend retains the development backend, and delivery settings are unchanged.
Verification did not publish automations, send Meta messages, or replay jobs.

### Sequential phone chat animation — 10 November 2026

The local phone preview now reveals content one message block at a time with a 650ms pause, including the first response after a button, quick reply or typed answer. Animated typing dots cover the pause; incoming/outgoing bubbles enter subtly and the conversation scrolls smoothly. Configured Delay blocks retain their full timing, text and Skip action. Restart and closing cancel pending timers. Reduced-motion preferences disable bubble/dot animation and smooth scrolling while retaining message pacing. The clean chat presentation remains free of inline preview and delivery-mode captions.

Validation passed all 114 tests, typecheck, production build, isolated API smoke and the full desktop/mobile editor suite. Added browser coverage confirms immediate contact replies, typing before branch output, the short output pause, adjacent messages arriving separately, configured delays and Skip, pending-timer cancellation/restart, reduced-motion styles and unchanged contact/run/job counts. Vercel deployment `dpl_4zMwzChZ8Kpq3H2eKXwxCrf1d3t8` (`manychat-clone-5evhq4lte-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname. Hosted checks confirmed the animation/delay styles, sign-in and protected API behavior. The development backend, runtime delivery timing and delivery settings remain unchanged; verification sent no messages.

### Clean phone conversation labels — 10 November 2026

Removed the inline platform/local-preview heading and per-message private-reply/24-hour-window captions from the phone conversation. Delay and waiting indicators remain visible. Delivery methods remain represented in the editor and canvas and enforced at runtime.

Validation passed all 114 tests, typecheck, the production build, isolated API smoke, and a rendered-preview check confirming chat content and Waiting 3s remain while the removed captions are absent. Vercel deployment `dpl_5w5uvFqcExDr2tpBG4B6wc32Wm9B` (`manychat-clone-rixgz3kz7-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname. Hosted checks confirmed removed label styles, retained delay styles, sign-in and protected API behavior. The current development backend and delivery settings are retained; verification sent no messages.

### Docked interactive automation preview — 10 November 2026

Automation Preview now opens in a docked right panel beside the desktop canvas, with Preview/Test tabs and a dark phone conversation matching the supplied reference. On mobile, the panel fills the editor workspace and keeps the phone frame and Restart control visible. Buttons and quick replies append contact bubbles and follow their saved outputs; typed replies validate collected fields, carry sample variables forward, and open the appropriate response path. Within-window Next Step connections continue automatically, delays run in sequence with a Skip action, and Restart or closing the preview clears pending timers. Missing media displays a placeholder. Draft/published source selection, public-reply variants and local trigger tests remain available.

Validation passed all 114 tests, typecheck, the production build, isolated API smoke, and the full desktop/mobile editor suite. Added browser checks cover docked geometry, complete phone visibility at 320/390/760px, button branches, quick replies, typed replies, invalid/valid collection, variable propagation, real/skipped delays, automatic continuation, timer cancellation, website links preserving the private-reply window, restart, keyboard focus, and unchanged contact/run/job counts. The connection-hover regression now samples away from the two edges' overlapping hit areas.

Vercel deployment `dpl_ER76St7uVkvau6vrJtyZRaVVoWJK` (`manychat-clone-57fx8anjb-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** and aliased to the stable hostname. Hosted checks confirmed sign-in, protected APIs and the new preview styles. The existing development Convex configuration is retained; this frontend change did not change backend functions, delivery settings or published automations. Verification sent no Meta messages.

### Private-reply controls and compact blocks — 10 November 2026

Private-reply inspectors hide the content palette and After contact replies selector; within-window messages retain those controls. Empty private replies can be refilled through a small Add content action. Delay blocks now show a compact Waiting control that opens a focused seconds popup. Message bubbles grow and shrink naturally with text, media fields and block gaps use less padding, and mobile block actions use a menu to avoid overlapping short blocks.

Validation passed 114 tests, typecheck, production build, isolated API smoke, and desktop/mobile editor smoke covering text growth/shrinking, private controls, empty-reply refilling, Delay validation/editing/reload persistence, popup focus, and mobile action targets. Frontend deployment `dpl_AevMU9aCsiSju2xVkGVucXzkubdi` (`manychat-clone-7i1pa3o98-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname. Its existing development Convex configuration is retained; no backend, published automation, delivery setting, or connection was changed. Hosted checks confirmed updated styles, sign-in, protected APIs, and invalid webhook-signature rejection. Verification sent no Meta messages.

### Compact image fields and empty message drafts — 10 November 2026

Media URL/name fields now use compact shared spacing. Ineligible messages omit quick-reply controls. Every content block, including the last initial-reply block, can be deleted; the empty inspector shows the reference prompt and an enabled content palette, and the canvas shows Add content. Empty drafts autosave and survive reloads. Publication and delivery still require content, and clearing a draft preserves the existing published revision. Deleting a final text block also removes its attached quick replies and their outgoing connections.

Validation passed 114 tests, typecheck, the production build, isolated API smoke, and desktop/mobile editor checks for spacing, clearing/reloading/refilling both initial and follow-up messages, and branch cleanup. Development Convex `dapper-gecko-449` in `seif-kh0304` was synchronized through the dedicated wrapper. Vercel deployment `dpl_DM6BkUMdsYsxtTETFYkR3jj7CXA3` (`manychat-clone-5kyeprfcl-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname with the development backend retained. Hosted checks confirmed sign-in, protected API responses, invalid webhook-signature rejection, and the updated styles. Verification did not publish an automation, send Meta messages, replay jobs, or change delivery settings.

### Reference message inspector interactions — 10 November 2026

The message inspector now uses muted gray dashed add controls, right-aligned quick-reply pills, popup button/quick-reply action settings, and a vertical additive content palette. Follow-up blocks have hover/focus Delete, Move, and Duplicate controls, retained on mobile. Duplicated block buttons receive fresh IDs and preserve their outgoing targets. Quick replies require a final text block without buttons in the editor, saved-content validation, and message serialization. The initial private reply keeps its one-message limit and directs additional content into a connected follow-up.

Validation passed 111 tests, typecheck, the production build, isolated API smoke, and the complete desktop/mobile editor smoke including popup focus, website/existing-step actions, block duplication/reordering/removal, quick-reply eligibility, branch preservation, and saved reloads. Development Convex `dapper-gecko-449` in verified team `seif-kh0304` was synchronized through the dedicated wrapper. Vercel deployment `dpl_3CCe6wET8QDhRPFis94jpXceLmBD` (`manychat-clone-e5gnmwimk-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname, retaining the development backend. Delivery settings and existing records were preserved; no automation was published and no Meta messages were sent by verification.

### Instagram private replies and conversation windows — 10 November 2026

Instagram's initial comment private reply now accepts buttons and quick replies. Each message records its delivery method: **Send as a Private Reply** for the initial comment-addressed message, or **Send within 24-hour window** for recipient-addressed follow-ups. The editor, canvas, local preview, and delivery history show the distinction. Existing definitions retain the same defaults without a data migration; copies of initial nodes become window messages.

Private replies retain the single-message limit and seven-day comment deadline. Window messages require a verified recipient and contact interaction, checked again before dispatch; they cannot fall back to comment private replies. Sending the initial DM or opening a website button does not open that window. Verified replies also refresh the window while content is being delivered or when an answer fails collection validation, without advancing the flow prematurely.

Validation passed 109 tests, typecheck, the production build, and the isolated API smoke. Development Convex `dapper-gecko-449` in team `seif-kh0304` was synchronized through the dedicated wrapper; `APP_ENVIRONMENT=development`, `DELIVERY_MODE=live`, and `ALLOW_DEVELOPMENT_DELIVERY=true` were preserved. Vercel deployment `dpl_4sJWs7gSTtgkDKQDKXhsiAUt9ttV` (`manychat-clone-giupybma4-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on the stable hostname, retaining that development backend. Hosted checks cover sign-in, protected APIs, webhook verification, and invalid-signature rejection. Verification sends no real Meta messages and does not publish the owner's automation or replay prior jobs; publish the edited automation and use a fresh eligible comment to verify provider acceptance.

### Variable chip presentation — 10 November 2026

Known message variables now render as blue labeled chips in editable message fields and canvas nodes. Editing preserves the original saved placeholders, supports atomic deletion and undo/redo, and copies/pastes canonical tokens as plain text. Existing messages adopt the presentation automatically. Checks passed: 88 tests, typecheck, production build, isolated API smoke, and desktop/touch editor smoke including cursor insertion, typed variables, whole-chip deletion/undo, and mixed Arabic/English clipboard content.

Development Convex `dapper-gecko-449` was synchronized without changing delivery settings or records. Normal Vercel deployment `dpl_8aSwCRG77HHnyKxievixBmamyLnR` (`manychat-clone-igxn9f0yj-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** on `https://manychat-clone-lilac.vercel.app`, retaining the development backend.

### Message builder release — 10 November 2026

The rich message builder, per-button branches, quick replies, media, cards/galleries, data collection, Dynamic content, Messenger List opt-in widgets, and contact-variable rendering are deployed. Convex was updated only through `dev --once --env-file .env.convex.local` to development `dapper-gecko-449` in the verified `seif-kh0304` team. Vercel deployment `dpl_7g6Jb3PPDtzpPJd5GhD9hNuq9hx4` (`manychat-clone-nsaf224t8-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY** and aliased to the existing stable hostname. Its frontend variables retain the development backend and `APP_ENVIRONMENT=development`.

Read-back confirmed `DELIVERY_MODE=live`, `APP_ENVIRONMENT=development`, and `ALLOW_DEVELOPMENT_DELIVERY=true` were already active; deployment preserved these settings. Existing records and earlier delivery outcomes were preserved. Hosted checks passed for sign-in (200), protected account/automation APIs (401 without authentication), webhook verification challenge, and rejection of invalid webhook signatures. Verification sent no real messages. The preceding implementation passed all 86 tests, typecheck, production build, isolated API smoke, and desktop/touch editor smoke.

Feature-specific activation remains separate from deployment: reconnect Facebook Pages to install messaging/postback/opt-in subscriptions, retain app-level messaging webhook subscriptions, and publish edited automations. Messenger List requires Meta approval and `META_MARKETING_MESSAGES_ENABLED=true`; Dynamic content requires an endpoint origin in `DYNAMIC_CONTENT_ALLOWED_ORIGINS`; optional Facebook locale enrichment requires `pages_user_locale` and `META_USER_LOCALE_ENABLED=true`. Those three optional backend settings were unset at release. Plain messages, buttons, and ordinary contact variables do not require these optional flags.

- App: **https://manychat-clone-lilac.vercel.app**.
- Vercel project: `manychat-clone` in `seif-khaleds-projects-3ddbd0bd`; production state `READY`, framework Next.js, Node 24.x.
- Convex team/project: the explicitly verified **new** team `seif-kh0304` / `manychat-clone`.
- Active backend: **development**, `https://dapper-gecko-449.eu-west-1.convex.cloud`. Reserved production backend: `https://brainy-goldfish-703.convex.cloud`, cleared and unused by the app.
- APP_URL is set to the stable Vercel origin in the active development backend and Vercel. Migration import is disabled. Development live testing uses the explicit opt-in below; reserved production remains disabled.
- Existing Clerk development keys/identity issuer are preserved. Moving to a separate Clerk production instance requires an explicit identity/domain migration; it was not silently substituted.
- Both Meta webhook callbacks were updated and read back. The Vercel OAuth callback was added in the signed-in developer dashboard, retaining the previous URI for rollback. The production app domain was added and website updated; settings API access was enabled only for that update and restored to off.

Meta’s Redirect URI Validator confirmed the production callback as valid after reload. App-domain and website read-back matched Vercel, and the Advanced settings API-access switch was verified off after saving/reloading. Existing Meta access-level restrictions remain unchanged.

## Development cutover and clean start — 9 November 2026

At the owner's explicit request, full exports including file storage were saved before clearing **both** `brainy-goldfish-703` and `dapper-gecko-449`. Backups and their integrity/count manifest are in the ignored, private `data/convex-clean-start-QaGZwk/` directory. Convex's official empty-snapshot `import --replace-all` reset the records without introducing a destructive application endpoint. Post-reset exports verified zero application records and zero stored files in both deployments; the scheduled runtime heartbeat is recreated automatically.

The current account/workspace code and schema were deployed **only to development** with the dedicated CLI wrapper. The stable Vercel hostname now serves deployment `dpl_GYbRXyQAvWTJsksrNiss5mKTZfZ2` (`manychat-clone-a00mj391s-seif-khaleds-projects-3ddbd0bd.vercel.app`), status **READY**, configured with the development Convex URL. `.env.local` also points to that development backend, and both the active backend and frontend use the stable hostname as APP_URL. Secrets and Clerk identities were retained; live delivery remains disabled on both Convex deployments.

A disposable reserved Clerk test identity verified the hosted email-code sign-in, empty Manage Accounts catalog, New Account/channel chooser, available Meta authorization entry point, narrow-layout fit, protected APIs, webhook challenge, and sign-out. The test identity was removed afterward. No Convex workspace, account grant, or message was created by this verification. No migration is needed for the cleared test data.

## Authorized development delivery testing — 10 November 2026

The owner requested real automation testing without moving the backend to production. The delivery gate now accepts `DELIVERY_MODE=live` with `APP_ENVIRONMENT=development` **only when** `ALLOW_DEVELOPMENT_DELIVERY=true` is explicitly set on Convex. Production live delivery still requires live mode and a production environment. Unconfigured, preview and isolated test environments remain blocked even if the development opt-in is set. The opt-in is server-only; it is not a browser setting.

Keep the active deployment at `dapper-gecko-449`. Do not relabel it as production or enable the reserved production backend. Current-account settings and readiness expose the actual live-testing state. Local editor previews remain simulations; published automations can process new eligible real comments once the gate is enabled. Existing blocked or uncertain jobs are never automatically retried. This update preserves the user's connected account, published automation and recorded blocked attempt; it performs no database reset or migration.

The matching frontend is deployed as `dpl_EcGjCsF9zM2TYtVGRGvsjwo1a7XP` (`manychat-clone-iyhqir6ge-seif-khaleds-projects-3ddbd0bd.vercel.app`), **READY** on the existing stable hostname. The deployed workspace-readiness query confirmed `{ enabled: true, environment: "development", developmentTesting: true }`. The earlier blocked job remains in review; no pending jobs were replayed. Reserved production still reports `DELIVERY_MODE=disabled`. Validation passed 75 tests, typecheck, local/cloud production builds, isolated API and editor browser smoke (including automatic Facebook binding), and hosted sign-in/account routing checks. Verification itself did not send Meta messages; a fresh matching comment is required to test actual provider acceptance.

### Shared browser caching — 11 November 2026

The workspace/account shells now preserve a scoped SWR cache during navigation.
Workspace menus, folders/tags, contacts, delivery history, templates, settings,
media pages and automation details reuse fetched data. Server-rendered data
seeds the cache. The former 15-second dashboard polling cascade is replaced by
silent refreshes for mounted live views, with hidden/offline tab suppression and
mutation invalidation. Static fonts have public cache headers; private API data
remains no-store outside browser memory. See [the complete cache audit](client-caching.md).

Validation passed 124 tests, typecheck, the production build, isolated API smoke,
and the complete desktop/mobile UI smoke. Added browser assertions verify no
requests during the old polling window, presentation-only List/Grid reuse, and
navigation cache retention. API smoke verifies count-only reads, font/private
cache headers, and rejection of mismatched workspace headers.

Vercel deployment `dpl_5KcD1Aa89QVgesBWY7QLzkgD8vSr`
(`manychat-clone-2f3blb2x9-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY**
on `https://manychat-clone-lilac.vercel.app`. Hosted checks passed for sign-in,
protected APIs, deep-link redirects, font cache headers and invalid webhook
signature rejection. The bounded runtime error scan returned no entries.
The frontend retains development Convex `dapper-gecko-449` and
`APP_ENVIRONMENT=development`; no Convex functions or delivery settings changed.

The Clerk development integration smoke also passed new/existing email OTP,
account-catalog rendering, desktop/mobile workspace menus, workspace switching,
legacy ownership linking and session revocation. Its out-of-band asset fixture
now simulates the full-document OAuth return before expecting newly authorized
accounts. Disposable test identities were removed; all workspace fixtures used
an isolated local Convex backend. An initial menu-opening timing failure did
not recur on the diagnostic rerun.

### Personal profile photos and Google sign-in — 11 November 2026

Google is enabled for authentication in the existing Clerk development instance,
and the sign-in/sign-up form now offers **Continue with Google**. The shared
personal profile renderer prefers real Clerk/OAuth images and verified linked
account photos over the generated avatar. Its pencil action opens Clerk profile
settings to link a provider or upload a picture. Email-code authentication alone
cannot retrieve a Google account photo. The account header shares the same name
fallback as the profile menu.

Validation passed 131 tests, typecheck, the production build, isolated API smoke,
and Clerk integration smoke covering profile settings and Google/Facebook OAuth
initiation. Real provider sign-in still requires user consent; the previously
documented shared Facebook provider blocker remains unverified.

Vercel deployment `dpl_HTo4ULzv4TnUJVQbgWEhNJTA4BsM`
(`manychat-clone-3z59nugzt-seif-khaleds-projects-3ddbd0bd.vercel.app`) is **READY**
on `https://manychat-clone-lilac.vercel.app`. No Convex functions, runtime data,
environment variables or delivery settings were changed. The frontend retains
the existing development backend.
Hosted sign-in/sign-up checks confirmed both provider buttons. Protected account
and automation APIs still reject unauthenticated requests. The bounded runtime
error log scan returned no entries.

### Audit implementation — 13 November 2026

The codebase/UI audit fixes are deployed on the stable hostname as
`dpl_7RmiMsf8Qqmk8CxjGYZFcq2Rx7VY`, **READY**. The frontend remains connected to
development `dapper-gecko-449`. Backend changes add indexed cursor browsing and
separate essential shell hydration from optional reports. Existing environment
files and delivery configuration are unchanged; no data reset or automation
publication was performed.

Validation passed 135 tests, unused-symbol typecheck, production build, API smoke,
and desktop/mobile/tablet library and editor browser suites. Hosted read-only
checks confirmed responsive fit, contrast, stable secondary navigation, the
New Account heading and unchanged retained delivery outcomes. See the
[per-finding resolutions and evidence](audits/2026-11-13/resolution/README.md).

### Reference next-step picker and control nodes — 13 November 2026

The next-step picker now follows the supplied reference with blue plus rows,
dashed separators, and Message, AI Step, Actions, Condition, Randomizer,
Smart Delay, and Start Automation choices. Existing-step selection remains in
an expandable row. The toolbar and message-button settings expose the same
control types. New nodes have saved settings, stable branch identities, shared
canvas styling, autosave/history, publication validation, and local preview.
See [control-step behavior and activation](canvas-nodes.md#next-step-picker-and-control-steps).

Validation passed **148 tests**, typecheck, the production build, isolated API
smoke, and the full desktop/mobile editor suite. New coverage verifies every
picker choice creates and persists its node, 320/390px menu fit, conditional and
weighted routing, real contact/tag updates, durable/duplicate/paused delay
callbacks, consent preservation during delays, workspace isolation, automation
handoffs/cycles, and freezing an AI reply across a safe Meta retry. The complete
local preview path also verifies 30-day waits remain pending until Skip and
creates no jobs, contacts, or runs. Earlier browser runs exposed two corrected
new-test fixture/locator issues and an intermittent existing connection-hover
assertion; the final full suite passed without weakening assertions.

Development Convex **dapper-gecko-449** in verified team **seif-kh0304** is updated
through the dedicated CLI wrapper and a temporary target-file copy. Vercel
frontend **dpl_C2TAE6vMWEWGcjzHHRyJZZLwHqB8** is **READY** and aliased to
[the stable app](https://manychat-clone-lilac.vercel.app), with
[the deployment](https://manychat-clone-q8cdm0qby-seif-khaleds-projects-3ddbd0bd.vercel.app).
Hosted checks passed for sign-in, the new styles, protected APIs, and rejection
of invalid webhook signatures. Original environment files and the existing
`development` / `live` / explicit development opt-in settings are unchanged.
Verification used isolated fixtures and mocked provider requests; it published
no owner automations, reset no records, replayed no jobs, and sent no Meta messages.

Live AI Step activation requires **OPENAI_API_KEY** and **AI_STEP_MODEL** on
Convex; neither is configured on the current backend. Draft creation and sample
preview work without these settings. Publication returns a setup error until
they are configured. Ordinary message and control nodes need no AI credentials.

### Reference Randomizer and Smart Delay — 14 November 2026

Randomizer now uses its lavender header and split icon, distinct persistent
branch colors, colored sliders/percentages/ports/connections, an Assigned traffic
summary, per-branch next-step selection, and New Variation. Its repeat-path
switch supports a saved branch per contact across conversations. Existing
randomizers without that setting retain their previous per-visit behavior;
new randomizers default to a stable contact assignment.

Smart Delay now has a coral inspector header, pale coral canvas header, clock
icon, dashed canvas summary, Duration/Date tabs, and a next-step chooser.
Duration supports numeric contact-field arithmetic and waits up to 365 days;
Date supports a specific local date/time and stops a path when it has passed.
Allowed sending hours support daytime and overnight windows, using a valid
contact timezone or the account timezone. Durable continuation rechecks allowed
hours when callbacks run late. DST gaps/repeated hours, contact consent, pause
checks, and the existing delivery-window rules are covered by validation.

Passed: **155 tests**, typecheck, production build, isolated API smoke, and the
focused desktop/320px/390px control-step UI suite. The shared control-step checks
are in `scripts/control-steps-check.mjs`, called by both `scripts/ui-smoke.mjs`
and the independently runnable `scripts/control-steps-smoke.mjs`. They verify
colors/icons, slider updates, branch-port placement and identity, next-step
connections, mode changes, reload persistence, full-screen mobile settings,
and local preview without runtime-record changes. Screenshot review caught and
corrected native mobile range-track styling. The broader editor suite encountered
intermittent existing connection-hover and preview-typing timing assertions;
no full-suite pass is claimed for this update.

Development Convex **dapper-gecko-449**, team **seif-kh0304**, is updated through
the dedicated target-file wrapper. Stable frontend deployment
**dpl_9otg8C2sNo7XncM3XQ8gqT5UKea4** is **READY** at
[the existing app](https://manychat-clone-lilac.vercel.app), with
[the deployment](https://manychat-clone-3reafjr3v-seif-khaleds-projects-3ddbd0bd.vercel.app).
Hosted checks verified sign-in, the new control/slider styles, protected APIs,
and invalid webhook-signature rejection. Original environment files and the
existing development/live opt-in values are unchanged. Verification used isolated
fixtures and mocked requests; it did not publish owner automations, reset records,
replay uncertain jobs, or send Meta messages.

### Trigger reference UI — 14 November 2026

The trigger entry now uses the reference green frame, lightning icon, “When...”
heading, dashed New Trigger action, and Then output. Its mint-header inspector
shows configured triggers and actual outgoing response connections. Facebook
and Instagram get their respective six-choice catalogs, with a shared
Contact Events category containing all eight reference events. Comment triggers
remain functional; unsupported choices are disabled and labeled Coming soon.
Blank drafts can save without a trigger but cannot publish. Existing recipes,
legacy records, and published revisions retain their configured comment trigger.

Canvas updates retain measured node dimensions during autosave so nodes do not
briefly disappear and invalidate connection hover positions.

Validation: 59 unit tests and 98 Vitest tests, typecheck, production build,
isolated API smoke, full editor UI smoke, and the focused
`node scripts/trigger-smoke.mjs` check passed. Trigger checks cover both channels,
all contact events, 320/390px dialogs, keyboard focus, reload persistence,
legacy documents, next-step disconnection, and absence of delivery jobs.

Deployed backend functions to development `dapper-gecko-449` under
`seif-kh0304:manychat-clone`, using the isolated CLI wrapper. The original
`.env.local` checksum is unchanged. Vercel deployment
`dpl_BPPpoRdcGTh3KKUG7DSs2Rta6AHB` is READY and aliased to
<https://manychat-clone-lilac.vercel.app>; it retains the existing development
backend configuration. Live checks confirmed sign-in 200, the new trigger styles,
and unauthenticated automation API 401. No error logs were returned for the new
deployment during the post-deploy check. No live delivery tests were performed.

### Full entry-trigger runtime — 14 November 2026

Supersedes the initial Coming soon catalog above. All 20 reference event choices
now have persisted configuration and backend handling, including messages,
story replies, messaging ads, referral links, downloadable Messenger QR codes,
Shop product messages, Live comments, field/tag/sequence lifecycle events and
fixed/contact-field dates. Contacts includes field editing and sequence
management/subscription controls. Message-only entries use the full within-window
editor; comments retain private-reply limits. Shared provider origins prevent a
message/contact-created combination from starting the same automation twice.
Contact histories show skipped starts when recipient/window checks fail.

Date and sequence callbacks are durable, scoped and fenced. Contact changes are
transactional, deduplicated and bounded against action loops. Imports suppress
contact events and quarantine restored timers/memberships. Existing live revisions,
delivery environment settings and uncertain jobs are preserved. Meta activation
requirements and event semantics are in `docs/trigger-runtime.md`.

Validation passed 70 unit tests plus 124 Vitest tests (194 total), typecheck,
production build, isolated API smoke, the complete editor UI smoke and the focused
all-trigger UI smoke. The focused check covered all picker choices, persistence,
referral URLs, PNG QR download, window entry content, 320/390px dialogs, custom
and system field edits, sequence management and subscription controls. No real
Meta sends were performed.

Backend deployed to `seif-kh0304:manychat-clone` development `dapper-gecko-449` via
`node scripts/convex-cli.mjs dev --once --env-file .env.convex.local`. New
sequence/timer tables and indexes were added without a data reset. The original
`.env.local` checksum is unchanged. Frontend deployment
`dpl_8RCVrvLUxycV89qHcmivRmoot5Ja` is READY at the unchanged stable alias
<https://manychat-clone-lilac.vercel.app>. The frontend retains its development
backend configuration. Existing drafts were not automatically published.

### Trigger reference settings and Meta subscriptions — 14 November 2026

QR settings now include 100–2000px export size, normalized logo upload/removal,
background clearing behind the logo, foreground/background colors, preview,
PNG download and draft activation. Referral settings expose a copyable URL,
custom Ref override and actual contact payload-field persistence. Ads show a
truthful click-to-message setup guide with optional Ad ID; no partner-flow
listing in Ads Manager is claimed. Editable mint headers persist trigger names.
Facebook Shop is configured directly in the overview without a separate editor.
Autosave, explicit publication and mobile Done are preserved.

Validation passed 71 native unit tests and 125 Vitest tests (196 total),
typecheck, production build, isolated API smoke, full editor UI smoke and the
focused all-trigger UI smoke. The focused test decodes the customized PNG with
jsQR after adding a logo and colors, verifies 400px dimensions and persisted
activation/name/settings, and checks 320/390px inspector layouts. Backend tests
verify confirmed custom Ref storage, existing-field preservation and duplicate
event suppression. No live messages were sent.

Backend synchronized to development `dapper-gecko-449` under
`seif-kh0304:manychat-clone`. Frontend deployment
`dpl_C6o1yGT58ccK14iQrpF8KPMieZjr` is READY at the unchanged stable alias
<https://manychat-clone-lilac.vercel.app>. Its development backend and delivery
settings are unchanged; `.env.local` retains its original SHA-256 checksum.

Using the owner's signed-in T3 browser, subscribed the Page object to `messages`,
`messaging_postbacks`, `messaging_optins` and `messaging_referrals`, preserving
`feed`; subscribed the Instagram object to `live_comments`, `messages`,
`messaging_postbacks` and `messaging_referral`, preserving `comments`. Reloaded
both object pages to confirm all five required fields remain subscribed at
v27.0. Callback and verify-token configuration were preserved.

The existing Seif Khaled Page subscription still lists four fields (feed,
messages, postbacks and optins), so reconnecting through this app is needed to
include Page-level referrals. Meta permissions remain Standard Access. Messenger
setup explicitly states that interaction with everyone requires App Review;
current development use is limited to eligible app roles. Advanced Access cannot
be granted by changing webhook subscriptions. Meta review requires verification,
app settings, allowed usage, data handling and reviewer instructions.

An unsubmitted `pages_messaging` review draft was opened (submission
`1871084084307789`) to inspect Meta's actual requirements. It has not been
submitted or approved; the review form is left open in the T3 browser. Owner
verification and accurate organization/data-handling/reviewer details are still
needed. No business declarations or legal attestations were invented.

### Account reconnect notification — 14 November 2026

A dark, dismissible notice now appears above workspace headers, the automation
editor toolbar and the Accounts header for accounts requiring a connection
update. Its Reconnect action starts fresh Meta OAuth for the selected account.
The X dismisses affected connections for the current visit; it does not mark
them updated. Fresh successful authorization and confirmed installation remove
the notice, while cancelled/failed reconnects and missing grants retain it.

Connection requirements use a revision plus granted scope and Page subscription
evidence. Existing records without a revision need one reconnect for this update.
Account and workspace query responses derive notices on the server, retaining
identity/membership isolation. Confirmed authorization failures flag the affected
connection; a timestamp fence prevents an older delivery failure from flagging
a newer reconnect. Identity checks cannot acknowledge permission/subscription
updates. The existing workspace and its history are retained, and no automation
is published or earlier delivery replayed by reconnecting.

Validation passed 76 native unit tests and 130 Vitest tests (206 total), typecheck,
production build, isolated API smoke and full editor UI smoke. UI verification
covers placement above normal/editor headers, visit-scoped dismissal, automatic
removal after updated data, renewed notices for revoked access, 320/390px layouts,
and a fully visible phone preview while the banner occupies header space.
All Meta calls in verification use fixtures; no real delivery or OAuth consent
was performed. See `docs/connection-notices.md` for the update contract.

Backend synchronized through the isolated CLI wrapper to development
`seif-kh0304:manychat-clone` / `dapper-gecko-449`, preserving delivery settings and
`.env.local`. The existing stable Vercel frontend retains that development backend.

Frontend deployment `dpl_859CgUbcfvBcV9X18h6xPpF2hFAY` is READY at
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-eavg0upvp-seif-khaleds-projects-3ddbd0bd.vercel.app`). The original
`.env.local` checksum remains unchanged. No Meta dashboard settings or real
account grants were changed by this notification release.

### Workspace-specific reconnect notice — 14 November 2026

Reconnect notices now accept exactly one workspace channel. The banner targets
that Page or Instagram account, and its dismissal/completion applies only to that
workspace. The Accounts screen no longer shows an aggregate reconnect banner or
a count of other workspaces needing updates. Reconnecting the current Page
removes its notice independently of other workspaces' pending notices.

Validation passed 76 native unit tests plus 131 Vitest tests (207 total),
typecheck, production build, isolated API smoke and full desktop/mobile editor UI
smoke. The added multi-workspace test verifies that refreshing OAuth assets for
several Pages and completing installation of one Page clears only that
workspace's notice. Switching to another pending workspace retains its own
notice; switching back to the updated workspace shows none.

This release changes the frontend and tests only; the existing development
Convex runtime already persists completion per channel and remains unchanged.
The original `.env.local` checksum and delivery settings are preserved.

Frontend deployment `dpl_5ysHwrvD7e3MbimWEzYdUpseqc2z` is READY at the existing
stable URL <https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-471irjg9t-seif-khaleds-projects-3ddbd0bd.vercel.app`).

### Persist reconnect completion on OAuth return — 14 November 2026

Workspace reconnect now installs the exact channel selected in its authenticated
OAuth state before returning to the workspace. A second account-selection click
is no longer required. Fresh discovery must include that channel and its required
permissions; missing assets, denied access and unconfirmed subscriptions report
an error without acknowledging completion. Cached assets cannot substitute for
the new grant on this path. Other workspaces retain their own connection status.
The reconnect screen directs its row action through fresh authorization, and
callback errors use the existing safe backend error response.

The owner's two installed channels still had 10 November completion records;
14 November discovery refreshed other assets but omitted these two accounts and
`business_management`. This is not a verified successful live reconnect. The
saved Meta login configuration and asset access still need to yield the required
grant. See `docs/connection-notices.md` for the observed evidence and boundaries.

Validation passed **212 tests** (76 native and 136 Vitest), typecheck, production
build, isolated API smoke and full desktop/mobile editor UI smoke. Added OAuth
regressions reconnect both platforms, switch workspaces and switch back, and
verify persistence, failure handling, workspace ownership and no delivery jobs.

Development Convex `seif-kh0304:manychat-clone` / `dapper-gecko-449` was updated
through the dedicated target-file wrapper. Frontend deployment
`dpl_AJ3xSSrFdbp1Hpm44SqFY9PD2E5n` is **READY** at
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-51v7pvww9-seif-khaleds-projects-3ddbd0bd.vercel.app`). The original
`.env.local` checksum and delivery settings are unchanged. No owner channel was
force-acknowledged, no Meta dashboard setting changed, and no messages were sent.

### Separate Instagram Unified Login — 14 November 2026

Connected the Meta app to the user-selected **Opulent Agency** business portfolio;
Meta confirmed ownership. Created **Instagram Messaging**, configuration
`1403982076132958`, marked **Instagram Login Compatible**. It uses a system-user
token with no scheduled expiration, a required Instagram account, and only
`instagram_basic`, `instagram_manage_comments`, and `instagram_manage_messages`.
The stable Vercel callback was saved and read back. Existing Instagram webhook
fields and the stable webhook callback were verified. The real login dialog
shows **Continue with Instagram** alongside Facebook, without completing consent.

Instagram now uses its own configuration and assigned-account discovery, without
requiring a Facebook Page. Facebook retains its user-token/Page flow, and the
Instagram screen includes a linked-Page alternative. OAuth method/configuration
are pinned in identity-owned state. Tokens remain encrypted; native Instagram
installation targets the Instagram account, with separate subscription evidence.
Reconnect retains the existing workspace, drafts and history. New permission
scopes and consent cannot be inferred from an older cached account list.

Backend updated to development `seif-kh0304:manychat-clone` / `dapper-gecko-449`
through the dedicated CLI wrapper. `META_INSTAGRAM_LOGIN_CONFIG_ID` is configured
there and on the stable frontend only; preview variables remain separate. Delivery
settings were preserved and `.env.local` retains SHA-256
`07a9a0784dc6ac432f7af0225fc3cd5f7b36cfac7b54f90472448b6f14f217e4`.

Frontend deployment `dpl_HYqyMTJ4dLnfVtRiAw7awrL1uEAu` is **READY** at
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-a0med05ld-seif-khaleds-projects-3ddbd0bd.vercel.app`). Typecheck,
production build, isolated API smoke, OAuth route/component regressions and
backend identity/grant/reconnect tests pass. Hosted checks confirmed sign-in,
protected account/OAuth APIs and webhook verification. No live accounts were
force-reconnected, no automations were published and no Meta messages were sent.
Fresh consent is still required to verify the real account list. Opulent Agency
remains Unverified; unrestricted third-party access and comment notifications
remain subject to Meta verification and App Review. See
`docs/instagram-connection-options.md` for the provider and runtime contract.

Final verification: **232 tests passed** (81 native and 151 Vitest), typecheck,
production build, isolated production API smoke, and the full Clerk signup/sign-in
smoke. The latter verifies new/existing OTP, incorrect-code handling, profile
settings, account/workspace isolation, desktop/mobile workspace switching,
sign-out/revocation and intercepted Google/Facebook redirects. Stale header
assertions and a browser race after an intentionally aborted provider navigation
were corrected in the smoke script. Provider account consent remains unperformed.

### Instagram connection screen and automatic completion — 14 November 2026

Instagram add-account onboarding now uses the reference split layout and dedicated
connection actions. It does not load the saved-account catalog, search, counts,
account table, empty-list message or per-row Connect controls. The ordinary Accounts
screen and Facebook Page picker retain their behavior. More options groups the
Instagram sign-in handoff through Meta and the linked-Page Meta Business Suite
route; passwords remain on provider pages and no partner accreditation is claimed.

Fresh consent for exactly one Instagram account confirms its subscription and
creates or reopens its workspace immediately. The callback opens that workspace
instead of returning to a candidate table. A multi-account initial grant is rejected
with instructions to select one account in Meta, without arbitrary selection or
workspace creation. Targeted reconnects still use their exact freshly granted
account. Callback errors preserve the platform for focused recovery.

Validation: **237 tests passed** (81 native and 156 Vitest), typecheck, production
build, isolated API smoke and full Clerk authentication smoke. The latter also
verifies Instagram onboarding at 1880, 1280, 768, 390 and 320px, including the split
and stacked layouts, no horizontal overflow and no cached account rows. The design
detector reported no findings. Screenshots were inspected in one batched pass.

Backend synchronized only to development `dapper-gecko-449` through the dedicated
wrapper. Frontend deployment `dpl_5yAZdhoQpqACbPJardUHfS5aj8mr` is **READY** at
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-13m0ikv57-seif-khaleds-projects-3ddbd0bd.vercel.app`). Hosted checks
confirm the new styles and protected account/OAuth APIs. The local environment
checksum and delivery settings are unchanged. No real consent, messages, automatic
publication or replay were performed by verification.

### Facebook Page connection and loading animation — 14 November 2026

The Facebook connection screen at `/account/new?platform=facebook` now uses the
reference's split layout: gray introduction panel, Messenger artwork, Page
avatars and names, individual actions, and help/create/refresh links. The desktop
Page list scrolls inside its panel; mobile uses a stacked layout. Page actions
retain the existing authorized asset, workspace-switch and scoped reconnect
flows. Missing Page guidance opens inline. List refresh reloads the authenticated
catalog in place, while explicit access changes use Facebook authorization. No
cross-account admin lookup or access-request workflow was introduced.

The account layout streams an animated three-row skeleton while its existing
server catalog fetch is pending. The same skeleton handles an initial client
catalog request. Each row pulses with a staggered delay; reduced motion disables
the animation. Cached catalog data stays visible during background refreshes.

Validation passed 81 Node tests and 161 Vitest tests, typecheck, production build,
isolated API smoke and Clerk integration smoke. Screenshots were inspected at
desktop and mobile sizes; layout checks cover 1880, 1280, 768, 390 and 320px.
The integration check verifies actual streamed fallback markup, changing opacity,
reduced motion, Page filtering and desktop scroll containment.

Frontend deployment `dpl_AZsGWEfFotPvWZopoya9cw1yRGWQ` is **READY** on
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-95f76zjgb-seif-khaleds-projects-3ddbd0bd.vercel.app`). Hosted checks
confirmed the new Facebook styles, animation and reduced-motion rules, plus
unauthorized protection on account, workspace and automation APIs. Convex and
delivery configuration were unchanged; verification sent no real messages.

### In-place Page and account list refresh — 14 November 2026

“Refresh Page list” and the Meta Business Suite Instagram picker’s “Refresh
account list” now reload the authenticated account catalog on the current screen.
The button bypasses the browser cache and shows the existing three-row animated
skeleton until the request settles. Duplicate clicks are ignored; a failed
request restores the last list with an inline error and permits another attempt.
Automatic background revalidation continues to retain the visible cached list.
Initial connection, targeted reconnect and the separate “Update Meta permissions”
help action retain their existing authorization flows.

Validation passed 81 Node tests, 167 Vitest tests, typecheck, production build,
isolated API smoke and the full Clerk integration smoke. The browser check holds
the catalog response to verify the skeleton, then verifies changed list data,
an unchanged URL, and retention of the list after a failed refresh. An initial
Clerk attempt encountered a provider fetch error before reaching the picker;
the completed rerun passed the complete sign-in and workspace flow.

Frontend deployment `dpl_G5KKZMJiyxC3ezETbXZUvWrbtYSR` is **READY** at
<https://manychat-clone-lilac.vercel.app> (deployment:
`manychat-clone-bf0fk9nsr-seif-khaleds-projects-3ddbd0bd.vercel.app`). Hosted checks
confirmed the updated picker client bundle and protected account, workspace and
automation APIs. No Convex functions, environment settings or delivery behavior
were changed by this update.

### Reviewed runtime hardening — 17 November 2026

Following the user's deployment instruction, commit
`7bd7b3379eac656dd2b1488e831bb453d4c77669` was deployed to development
`seif-kh0304:manychat-clone:dapper-gecko-449` through the dedicated target-file
wrapper. Existing-data schema validation and 14 new indexes succeeded, and exact
reporting reconciliation completed all six tables. The historical contact-event
compatibility correction is included.

Vercel deployment `dpl_C8kdPxpHFhSHoKebJGTjCSx8czU7` is **READY** at the unchanged
stable URL <https://manychat-clone-lilac.vercel.app> ([deployment](https://manychat-clone-3hrxsxa3h-seif-khaleds-projects-3ddbd0bd.vercel.app)). Its production frontend target
retains the existing development backend. Eleven hosted HTTP checks passed on
the staged deployment and again after promotion, covering authentication guards,
typed RPC validation/origin enforcement, and webhook challenge/signature/empty
ingress behavior. The bounded Vercel runtime error scan returned no entries.

The two existing completed jobs and delivery settings are unchanged. No real
messages, publication, replay, Git push, or production Convex deployment occurred.
Local configuration and user-owned instructions are preserved. See the
[review deployment addendum](audits/2026-11-17/pre-release-review.md#subsequent-authorized-development-deployment--17-november-2026)
and [sanitized verification record](audits/2026-11-17/deployment-verification.json).
