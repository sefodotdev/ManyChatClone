# Manychat app audit and implementation roadmap

Inspection date: **8 November 2026, Africa/Cairo**. Reference: the signed-in Manychat tab supplied by the owner. Comparison target: the files currently in this workspace.

## Implementation update — 8 November 2026

Implementation has started in this project root. The audit below remains the reference record; its descriptions of the old clone are historical. See [the detailed requirement and milestone ledger](implementation-status.md) for current behavior, partial work and research gates, and [storage maintenance](storage-maintenance.md) for backup/restore procedures.

Delivered code now includes Clerk email-OTP/Facebook personal sign-in with isolated workspace create/link/switch; the neutral/blue InterVariable shell and real module URLs; guided channel onboarding and separate check/refresh/disable/remove; exclusion/depth/trigger controls; persisted random reply variants; publication preview/pagination; draft saving and immutable atomic publication; revision viewing/restoration; a default node-canvas editor with persisted positions/connections, selected-node inspector and shared comment evaluator; contacts/tags/search/pagination/CSV; flat folders/bulk actions/Trash; workspace preferences; truthful send/run counts; and operator review/queue/worker status.

**M0 live acceptance is not complete. M1 is implemented for delivered modules with team/role gaps; M2 is substantial but incomplete. M3/M4 have working foundations/subsets. M5–M7 remain mostly future implementation.** Remaining local work is not relabeled as externally blocked: team invitations/roles, general interactive flows, custom fields/segments, sequences, inbox, campaigns, dated analytics, commercial operations and expanded modules are unfinished. Meta approvals, a stable public origin and real-account delivery tests are separate external dependencies.

A checked requirement below means its described code behavior is implemented and locally verified; it does not establish live provider success or exact Manychat runtime semantics. Partial requirements stay unchecked and are explained in the ledger. No reference-account changes, real sends, review submissions, purchases or external deployment were performed. Existing encrypted credentials and original automation fields were compared against the pre-migration backup and remained unchanged; database integrity passed. The initial parity implementation did not write `.env.local`. The later user-authorized Clerk CLI setup added development keys while preserving all previous environment values; see [Clerk authentication setup](clerk-auth-setup.md).

Validation: **52 unit/API/migration tests pass; typecheck, production build, API smoke, isolated Chromium UI smoke and development Clerk integration smoke pass.** The implementation ledger records exact coverage. Browser checks use desktop and narrow viewports; all checks isolate credentials/storage and perform no real provider sends.

Follow-up acceptance finding: actual Facebook sign-in returned **App not active** for Clerk's shared development OAuth app. Redirect-generation smoke passes do not verify provider acceptance. Facebook sign-in is provider-blocked; email OTP remains enabled. [Diagnosis and required custom-credential setup](clerk-auth-setup.md#observed-facebook-provider-blocker--8-november-2026).

Channel onboarding follow-up: a localhost `APP_URL` and expired tunnel caused the app's setup gate to disable connections. Public-origin/Meta callback settings were repaired and a canonical-host handoff added before OAuth state creation. [Repair evidence and validation](meta-development-setup.md#public-origin-repair--8-november-2026). This is independent of the Clerk shared-Facebook-app blocker above.

## 1. Main finding

The current clone implements a small Instagram/Facebook comment-to-DM product. It does **not** yet resemble the signed-in Manychat application closely, and it does not implement its broader automation, contacts, inbox, or campaign systems.

The largest visual correction is straightforward: **Manychat's signed-in product uses a neutral gray/white interface, blue primary actions, and InterVariable typography.** Our app uses DM Sans, hot pink/yellow/lilac accents, a wide permanent sidebar, and marketing-style panels. Those choices reflect a different surface from the product inspected here.

The original first release should remain focused on connecting a Page/account, selecting a post, matching comments, replying publicly, and sending a private message. Full-app parity is a separate, substantially larger roadmap. This document records both scopes without making the wider features prerequisites for the first release.

## 2. Scope, evidence, and limitations

This was a read-only product inspection. I opened navigation destinations, menus, the template catalog, channel connection introduction, and existing automation views. I inspected the clone's UI, validation, storage, connection flow, delivery worker, and setup documentation. I did not create/install/publish/delete automations, edit message content, connect or disconnect a channel, change billing, send messages, or export contacts from Manychat.

The reference account displays **Free plan** and an expired-subscription notice. It has an existing Messenger connection; Instagram is not connected in the inspected account. Existing published Facebook comment automations were accessible. Some screens describe paid capabilities but do not allow their complete execution.

Evidence labels used below:

| Label          | Meaning                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Observed**   | A screen, control, layout, or existing configuration was directly visible. It does not imply that I executed its side effect. |
| **Gated**      | A capability was named or described in the product, with an upgrade or setup gate. Its complete workflow was not verified.    |
| **Proposed**   | A change recommended for this clone. It is not a claim about Manychat's internal implementation.                              |
| **Unverified** | The account, plan, or read-only inspection did not expose enough information to specify parity accurately.                    |

Customer names, contact records, message bodies, emails, phone numbers, account-specific campaign copy, and credentials are intentionally excluded from this document. Source links require the owner's Manychat session. No raw customer export or private screenshot archive was created.

### Screen coverage and source index

All seven main navigation destinations and all visible Settings categories were opened. Coverage is of the accessible product surface, not every possible plan, channel, modal, or runtime outcome.

| ID  | Source                                                                                                                                                                                           | Inspected surface / limit                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E01 | [Home](https://app.manychat.com/fb2605341/dashboard)                                                                                                                                             | Main navigation, greeting, templates, learning cards, seven-day summary, profile menu.                                                                                                        |
| E02 | [Insights](https://app.manychat.com/fb2605341/insights)                                                                                                                                          | Connected-channel cards, contact metrics, date range, demographics.                                                                                                                           |
| E03 | [My Automations](https://app.manychat.com/fb2605341/cms)                                                                                                                                         | Folders, list/grid control, search, trigger filters, status filters, run/CTR columns, Trash entry.                                                                                            |
| E04 | New Automation → Templates, from E03                                                                                                                                                             | Facebook template catalog; goal/trigger filters; Start From Scratch. No template installed.                                                                                                   |
| E05 | [Existing draft](https://app.manychat.com/fb2605341/cms/files/content20261107222441_027426)                                                                                                      | Draft editor header, Saved, Preview, Set Live, undo/redo icons, Basic Builder entry, version-history label. Empty draft; no edits.                                                            |
| E06 | [Existing comment flow](https://app.manychat.com/fb2605341/cms/files/28551089--content20250404065754_979306)                                                                                     | Published graph, Facebook Comments trigger inspector, public reply settings, private-message statistics and continuation.                                                                     |
| E07 | [Existing follow-up flow](https://app.manychat.com/fb2605341/cms/files/content20250404023356_356195)                                                                                             | Referral/contact-event triggers, message, subscription button, Add Tag action, metrics. Viewed while stopped.                                                                                 |
| E08 | [Basic Automations](https://app.manychat.com/fb2605341/cms#basic)                                                                                                                                | Collect Opt-Ins, Main Menu, Conversation Starters, Welcome Message, Default Reply.                                                                                                            |
| E09 | [Sequences](https://app.manychat.com/fb2605341/cms#sequences)                                                                                                                                    | Sequence list and existing schedule: delayed message, active column, sent/click/open/CTR columns.                                                                                             |
| E10 | [Contacts](https://app.manychat.com/fb2605341/subscribers)                                                                                                                                       | Table structure, search, filter condition menu, segments, tags, widgets, sequences, subscription lists, bulk-action entry. No import/export or individual record edits.                       |
| E11 | [Inbox](https://app.manychat.com/fb2605341/chat)                                                                                                                                                 | Conversation-list shell, folders, reminders, labels, favorites, unread/status/channel/sort/filter controls. No conversation opened or message sent.                                           |
| E12 | [Broadcasts](https://app.manychat.com/fb2605341/posting)                                                                                                                                         | Draft/history tables, Broadcast From Automation, New Broadcast. Sending is gated and was not tested.                                                                                          |
| E13 | [Manychat AI](https://app.manychat.com/fb2605341/ai)                                                                                                                                             | Instagram beta introduction: AI Replies, AI Comments, AI Goals, Test AI/Get Manychat AI. Setup and execution unverified.                                                                      |
| E14 | [General settings](https://app.manychat.com/fb2605341/settings#general)                                                                                                                          | URL shortening, timezone, account cloning, account template sharing, leave/delete entries.                                                                                                    |
| E15 | [Notifications](https://app.manychat.com/fb2605341/settings#notifications)                                                                                                                       | Assignee notifications, desktop/channel notifications, Telegram/email/phone configuration.                                                                                                    |
| E16 | [Team Members](https://app.manychat.com/fb2605341/settings#teamMembers)                                                                                                                          | Team members/Groups tabs, invitation entry, owner role explanation, inbox seat and billing columns. Other role definitions unverified.                                                        |
| E17 | [Logs](https://app.manychat.com/fb2605341/settings#logs), [Display](https://app.manychat.com/fb2605341/settings#displayPreferences)                                                              | General/Page restriction log tabs; keyword/rule navigation visibility, template-modal preference, subscribed-contacts preference.                                                             |
| E18 | [Subscriptions](https://app.manychat.com/fb2605341/settings#subscriptions), [Invoices](https://app.manychat.com/fb2605341/settings#invoices)                                                     | Plan/contact/seat usage, renewal entry, invoice data and billing-history entry. No checkout opened.                                                                                           |
| E19 | [Inbox Behavior](https://app.manychat.com/fb2605341/settings#chat), [Auto-Assignment](https://app.manychat.com/fb2605341/settings#autoAssignment)                                                | Conversation opening/closing, automation pause, visibility, reassignment, sound, canned-response gate; manual/basic/advanced assignment descriptions.                                         |
| E20 | [Instagram settings](https://app.manychat.com/fb2605341/settings#instagram) → Connect                                                                                                            | Introduction with Connect via Meta; See More Options reveals Connect via Instagram and Meta Business Suite. Stopped before external authorization.                                            |
| E21 | [Messenger settings](https://app.manychat.com/fb2605341/settings#messenger)                                                                                                                      | Greeting, subscription lists, fallback/welcome/menu/starters, opt-in/out, personas, keyboard input, ads optimization, permission refresh, disable/remove. Utility Message Templates is gated. |
| E22 | Settings → TikTok, WhatsApp, SMS, Email, Telegram                                                                                                                                                | Connection introduction for each. WhatsApp/SMS/Email display upgrade gates. No provider authorization.                                                                                        |
| E23 | [Fields](https://app.manychat.com/fb2605341/settings#customFields), [Tags](https://app.manychat.com/fb2605341/settings#tags)                                                                     | User/Bot Field tabs and creation entry; tag creation/folders. Field-type dialogs not inspected.                                                                                               |
| E24 | [API](https://app.manychat.com/fb2605341/settings#publicAPI), [Apps](https://app.manychat.com/fb2605341/settings#apps), [Integrations](https://app.manychat.com/fb2605341/settings#integrations) | API-key gate, installed apps/store entry, integration provider catalog. No credentials entered or keys generated.                                                                             |
| E25 | [Payments](https://app.manychat.com/fb2605341/settings#payment), [Installed Templates](https://app.manychat.com/fb2605341/settings#templates)                                                    | Stripe/PayPal connection entries, currency/notification controls, order-history structure; installed-template empty state.                                                                    |

## 3. What the clone already has

The following is supported by the current implementation. Real Meta account authorization and a real comment-to-DM delivery were not repeated during this audit.

| Area               | Existing implementation                                                                                                                                   | Relevant files                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Workspace access   | Unique workspace signup/login, salted password hashes, sessions, logout, workspace-scoped records.                                                        | `components/workspace-login.tsx`, `lib/accounts.ts`, `lib/auth.ts`, `app/api/session/route.ts`                   |
| Navigation         | Overview, Automation, Activity, Channels, Settings; view chosen through a query parameter and local component state.                                      | `components/studio.tsx`                                                                                          |
| Automation library | Three starter recipes, list/grid, name search, platform/status filter, edit/pause/activate/duplicate/delete.                                              | `components/studio.tsx`                                                                                          |
| Trigger editor     | Instagram/Facebook, connected account, all posts or one post, latest 30 posts or manual ID, any-comment or included keywords.                             | `components/editor.tsx`, `app/api/channels/route.ts`                                                             |
| Replies            | Optional one public reply, one plain-text private DM, optional URL appended as text.                                                                      | `components/editor.tsx`, `lib/jobs.ts`                                                                           |
| Preview            | Phone illustration and local keyword simulator; no real sends or metric inflation.                                                                        | `components/editor.tsx`                                                                                          |
| Meta connection    | Facebook Login for Business, OAuth state/callback, Page and linked-Instagram discovery, account selection, subscription request, encrypted token storage. | `components/connection-dialog.tsx`, `components/channels.tsx`, `app/api/meta/`, `lib/meta.ts`, `lib/security.ts` |
| Delivery           | Signed comment webhook ingestion, duplicate-event suppression, durable reply/DM jobs, explicit transient-error retries, uncertain-send review state.      | `lib/automation.ts`, `lib/jobs.ts`, `scripts/worker.ts`                                                          |
| Reporting          | Latest 100 delivery records; retained successful-send totals and per-automation DM counts.                                                                | `lib/db.ts`, `app/api/activity/route.ts`, `app/api/stats/route.ts`                                               |
| Runtime            | Persistent SQLite and an app/worker launcher. Local setup and Meta status documentation.                                                                  | `lib/db.ts`, `scripts/run.mjs`, `README.md`, `docs/meta-development-setup.md`                                    |

Keep workspace isolation, server-only credentials, signed webhooks, durable jobs, and the rule against automatically repeating uncertain sends throughout the redesign.

## 4. Visual and navigation changes

### Measured reference tokens

Measurements came from rendered Home controls at **1280 × 800**, with navigation collapsed. They are sampled computed styles, not a complete export of Manychat's design system.

| Token / dimension               | Observed value                                           | Clone change                                                                                          |
| ------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Font                            | `InterVariable, Helvetica, Arial, sans-serif`            | Replace the product UI's DM Sans with a suitably licensed Inter variable font and matching fallbacks. |
| Primary action / links          | `#006BE2`                                                | Replace hot-pink primary buttons, links, and focus treatment with a consistent blue system.           |
| Main background                 | `#F5F5F5`                                                | Use neutral gray application/canvas surfaces.                                                         |
| Panels                          | `#FFFFFF`                                                | Use white inspectors, tables, cards, and dialog bodies.                                               |
| Main text                       | `#292929`                                                | Adjust text tokens from the current `#171719`.                                                        |
| Secondary text / icons          | `#707070`                                                | Replace the current slightly purple-gray secondary palette.                                           |
| Selected navigation             | `#D6D6D6` background; `#292929` foreground               | Replace pink selection pills and decorative dots.                                                     |
| Other observed neutral surface  | `#EFEFEF`                                                | Add a neutral hover/subtle-surface token.                                                             |
| Primary button radius           | `6px`                                                    | Current generic button radius is `8px`; calibrate by component.                                       |
| Navigation item radius          | `10px`                                                   | Apply to the compact navigation item, not every surface.                                              |
| Typical text/action size        | `14px`; action weight `500`                              | Reduce overly bold/decorative UI copy and use measured hierarchy.                                     |
| Section titles                  | `24px / 36px`, weight `700` on Home                      | Match product title hierarchy; keep large marketing text out of utility screens.                      |
| Small template title            | `16px / 20px`, weight `500` on Home                      | Use compact titles and predictable card height.                                                       |
| Collapsed global navigation     | `64px` wide; icon target about `48 × 48px`               | Add collapse/expand support. Expanded width still needs measurement.                                  |
| Home header                     | About `60px` high without notification banner            | Separate fixed product header from scrolling content.                                                 |
| Home inset                      | Content starts `40px` to the right of the collapsed rail | Use consistent page spacing.                                                                          |
| Automation secondary navigation | About `196px` wide in the inspected library              | Add module-specific navigation beside the global rail.                                                |
| Flow inspector                  | About `380px` wide in published flow view                | Replace the current permanent three-step column with a selectable inspector for the advanced builder. |

Colorful illustrations and the dark promotional banner do appear on Home and onboarding. They do not make hot pink/yellow the primary control palette throughout the signed-in app. Reproduce the hierarchy of surfaces and controls, with independently created assets and product identity. Do not display Manychat's Meta Business Partner endorsement for our app.

### Required shell changes

- [ ] **UI-01:** Global navigation matching the observed order: Home, Contacts, Automation, AI, Inbox, Broadcasts, Settings. Add actual modules as they are delivered; do not ship dead navigation destinations.
- [ ] **UI-02:** Compact/expanded navigation, accessible labels/tooltips, persistent active state, account/workspace selector, profile/help controls.
- [ ] **UI-03 (partial):** Clerk now provides personal identity separately from owned workspaces and connected messaging channels. Workspace creation/linking/switching is implemented. Teams, roles, invitations and real plan management remain; see the [auth setup](clerk-auth-setup.md).
- [ ] **UI-04:** Real URLs for library, flow, contacts, inbox, and settings destinations; correct browser Back/Forward and deep-link restoration. Current `history.replaceState` plus local view state does not provide the full route structure.
- [ ] **UI-05:** Page header, breadcrumbs, module sidebar, search/filter row, sortable data tables, compact badges, dialog/inspector patterns.
- [x] **UI-06:** Product-oriented language: clear field labels and direct errors. Replace repeated decorative slogans in operational screens.
- [x] **UI-07:** Separate owner/operator configuration from tester-facing settings. Ordinary testers should not be instructed to edit `.env.local`, inspect SQLite, or configure our Meta developer app.
- [ ] **UI-08:** Matching loading, empty, filtered-empty, permission-denied, disconnected, upgrade/unavailable, saving, validation-error, and retry states.
- [ ] **UI-09:** Keyboard navigation, skip-to-content, focus restoration, dialog focus containment, screen-reader labels, table semantics, adequate contrast.
- [x] **UI-10:** Verify desktop and narrow-screen behavior independently. Mobile/tablet Manychat layouts were not audited, so responsive changes are proposed usability work rather than measured parity.

Primary implementation locations: `app/globals.css`, `components/studio.tsx`, `components/shared.tsx`, `components/icons.tsx`, `components/modal.tsx`, `app/layout.tsx`, and new module/route components.

## 5. Comment-to-DM: detailed first-release requirements

Evidence: E03–E08, E20–E21. Facebook trigger details were observed directly in an existing published automation. **Do not assume Instagram has identical controls or semantics.**

### Connection and account readiness

- [ ] **CM-01:** Show the selected channel identity, connection health, and actionable permission problems before activation.
- [ ] **CM-02:** Preserve the official Meta authorization and account-selection flow. Improve cancellation, declined permissions, empty Page list, missing linked Instagram, lost session, expired selection, and already-connected-account messages.
- [x] **CM-03:** Provide a permission refresh/reconnect action. Keep temporary disable separate from remove/disconnect, with the affected automations clearly identified. Messenger exposes these separately in E21.
- [x] **CM-04:** Add a guided onboarding page modeled on E20: explanation, one primary connection action, back navigation, account selection, return-to-app success state. Only offer alternate login methods after they are implemented and approved for our own Meta app.
- [x] **CM-05:** Present public signup and Meta access as separate readiness states. A tester having a workspace does not imply that Meta permits access to their assets.

### Trigger configuration

| Requirement                         | Manychat evidence                                                                                        | Current gap / required change                                                                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CM-06: Post selection**           | Specific post with a publication preview, date, View on Facebook, and Change Publication control in E06. | Current select is mainly text, latest 30 entries, with manual ID fallback. Add thumbnail/caption/date/permalink preview, pagination, selection recovery, and missing/deleted-post state. All-post scope already exists locally. Other Manychat post scopes need further inspection. |
| **CM-07: Included keywords**        | Any words or specific words; keyword chips; explicitly case-insensitive.                                 | Included keywords already work. Align editing, validation, chip removal, examples, and preview. Exact boundary/substring behavior of Manychat was not executed; do not silently change our whole-word/phrase semantics on visual evidence alone.                                    |
| **CM-08: Excluded keywords**        | Separate excluded-keyword list in E06.                                                                   | Add `excludedKeywords`, validation, matching precedence, editor, and simulator explanations. Proposed rule: an exclusion wins over an inclusion.                                                                                                                                    |
| **CM-09: Comment depth**            | Track first-level comments only switch in E06.                                                           | Current parser always discards nested replies. Preserve parent/root IDs, make depth configurable where supported, and keep own-account replies from causing loops.                                                                                                                  |
| **CM-10: Trigger status**           | Separate trigger activation switch, trigger-state filter, flow status.                                   | Current automation has one draft/active/paused status. Model trigger enablement separately from content publication for wider parity.                                                                                                                                               |
| **CM-11: Multiple rules on a post** | Library shows trigger-specific summaries and metrics; collision behavior was not tested.                 | Our API rejects any overlapping active post scopes, even with different keywords. Design explicit priority/conflict rules before loosening this guard; retain one initial private reply for a matching comment. Do not claim Manychat's precedence is known.                        |
| **CM-12: Safe test cases**          | Preview/Test controls exist in the builder.                                                              | Extend the local simulator to explain included/excluded words, depth, post scope, disabled trigger, and selected channel. Separate simulated results from live events.                                                                                                              |

### Public comment response

- [x] **CM-13:** Add multiple reply variants and random selection. E06 explicitly describes sending multiple replies randomly; our model stores one string.
- [x] **CM-14:** Preserve the optional public-response toggle, with per-variant validation, reorder/remove controls, and preview of the selected variant.
- [x] **CM-15:** Store the selected response on the job at enqueue time so a retry does not choose a new variant.
- [ ] **CM-16:** Add a channel-capability-based Like comments option for Facebook if our app has the required supported access. The reference has the checkbox; execution was not tested. Do not expose it for unsupported platforms.
- [x] **CM-17:** Record public-reply and private-DM outcomes independently. They are already independent jobs; the UI should show partial success accurately.

### Private message and continuation

Observed in E06: a Send Message step marked **as Private Reply**, a first-name variable, a button, a connection from that button to **Start Automation**, and message delivery/open/click statistics. E07 also shows a subscription button and an Add Tag action.

- [ ] **CM-18:** Add a structured message model: plain text, supported variables, buttons/actions, and channel-specific validation. Our optional link is currently appended as raw text, not a button.
- [ ] **CM-19:** Support a first-name variable with a safe fallback. Resolve variables from a channel-supported contact profile; never assume unavailable profile data exists.
- [ ] **CM-20:** Implement button/postback event processing and explicit continuation into another flow. An opening DM followed by a button-triggered sequence requires inbound messaging events and conversation state that do not exist in the current worker.
- [ ] **CM-21:** Keep initial private replies distinct from subsequent conversation messages. Enforce eligibility at send time and resume only after a supported user interaction. Revalidate current Meta documentation for each new message type before implementation.
- [ ] **CM-22:** Make a simple guided comment automation and an advanced flow view represent the same saved definition. Avoid maintaining incompatible parallel automation formats.
- [x] **CM-23:** Keep local preview safe; make any future real test explicit about the account and recipient. No live sends should happen merely by viewing a preview.

Instagram opening-DM options, follow requirements, email capture, non-click follow-ups, next-post triggers, and story/reel-specific quick-automation behavior remain **unverified** in this account. They are research items, not confirmed first-release parity requirements.

### Saving, publication, and reporting

- [x] **CM-24:** Separate editable draft content from the published version. In the clone, saving an active automation updates the live rule immediately; Manychat visibly distinguishes published viewing from editing and provides Set Live.
- [x] **CM-25:** Add reliable save status, unsaved-change protection, validation summary, explicit publish, and pause/disable behavior. Autosave must not publish incomplete content.
- [x] **CM-26:** Add per-automation runs and unique contacts, with definitions that distinguish comments matched, workflows started, API send accepted, delivery, open, and click. Current successful-job totals cannot represent all of these.
- [ ] **CM-27:** Add trigger-level and message-level reporting. Show unknown/unavailable receipt metrics as unavailable; never derive them from a successful send request.
- [x] **CM-28:** Provide delivery inspection, permission-error guidance, and an operator review path for uncertain sends. Preserve the existing protection against automatically replaying them.

## 6. Automation library, templates, and visual builder

### Library and template catalog

Evidence: E03–E04. Add the following beyond current search/list/grid/duplicate controls:

- [ ] **AU-01:** Folder hierarchy, breadcrumbs, move/rename, folder search behavior, and empty folders.
- [x] **AU-02:** Trash with restore and explicit permanent deletion. The current delete removes the automation immediately and cancels pending jobs.
- [x] **AU-03:** Bulk selection and bulk operations with clear scope and confirmation for destructive actions.
- [ ] **AU-04:** Independent trigger-type and trigger-state filters; server-side sorting/pagination for larger libraries.
- [ ] **AU-05:** Runs, CTR, modified date, status and readable trigger summary per automation. Keep unavailable metrics truthful.
- [ ] **AU-06:** Searchable template catalog with goal/trigger/channel categories, preview/details, required capabilities, and installation state.
- [ ] **AU-07:** Independently authored starter flows for the observed categories: lead magnet, lead qualification quiz, affiliate link delivery, ambassador program, AI conversation. Their complete internals were not inspected.
- [ ] **AU-08:** Template install/export/share, field/tag dependency mapping, versioning, and installed-template management. E14 and E25 expose account-template and installed-template concepts.

Do not install a template merely to view it, and do not advertise a template that our engine cannot execute.

### Advanced flow builder

Observed: directed canvas with connected trigger/message/action nodes; zoom controls; selected-node inspector; preview/test tabs; published/draft status; message metrics; entry into a Basic Builder; version-history beta label. E06 has a comment trigger → private message → button → Start Automation. E07 has multiple entry triggers and an Add Tag action.

- [ ] **AU-09:** Flow graph document with stable node/edge IDs, positions, channel context, and validated connections.
- [x] **AU-10:** Canvas pan/zoom, selection, inspector, readable node summaries, edge handles, and keyboard alternatives.
- [ ] **AU-11:** Trigger nodes, message nodes, button/postback edges, start-another-flow nodes, and contact-tag actions first.
- [ ] **AU-12:** Draft revisions, undo/redo, atomic publish, visible save failure, and published-version viewing.
- [ ] **AU-13:** Preview/test interaction that uses the same graph evaluator and validation as live execution, with side effects disabled during simulation.
- [ ] **AU-14:** Validation for missing target flows, broken buttons, cycles, unreachable steps, deleted fields/tags, unsupported channel content, and disconnected accounts.
- [x] **AU-15:** Version history and restoration as a new draft. The reference label is observed; its detailed version behavior is unverified.
- [ ] **AU-16:** Define guided/basic builder synchronization. The Basic Builder entry was observed, but switching/editing it was not tested.

Conditions, delays, random splits, additional actions, media composition, user input, and external requests should be investigated before specifying exact Manychat parity. A delayed step is directly evidenced by Sequences; dynamic-block request logging is evidenced in Settings. Other graph node menus were not exhaustively inspected.

### Basic automations and sequences

- [ ] **AU-17:** Basic automation page for welcome message, fallback/default reply, conversation starters, persistent menu, and opt-in collection (E08/E21).
- [ ] **AU-18:** Channel-level opt-in and opt-out handling, with audience subscription state separate from the existence of a contact record (E21).
- [ ] **AU-19:** Sequence model: ordered messages, delay/schedule, per-step enabled state, subscriber enrollment/removal, and sent/click/open/CTR reporting (E09).
- [ ] **AU-20:** New trigger families evidenced in the Messenger filter menu: DM Keyword, Messenger Ref URL, Ads, Contact Events, and Date/Time. Implement each only after its full configuration and provider requirements are researched.
- [ ] **AU-21:** Optional Keywords/Rules navigation preferences (E17). The navigation toggles were visible; the complete Rules editor was not inspected.

## 7. Contacts and audience management

The clone has delivery records but no contact database or audience UI. E10 and E23 establish the following missing surface:

- [ ] **CT-01:** Contact list with pagination, search, selectable rows, profile/avatar, channel identities, subscription status, and subscription timestamp. Gender is an observed legacy Messenger column; do not require it where unavailable.
- [ ] **CT-02:** Contact detail view with identity, channel subscriptions, tags, custom fields, source attribution, and relevant automation/conversation history. This detail layout is proposed; individual profiles were not audited.
- [ ] **CT-03:** Tags, tag folders, assignment/removal, usage counts, and automation actions.
- [ ] **CT-04:** Typed user fields and workspace/bot fields. Their two scopes were observed; exact field types need inspection before choosing parity rules.
- [ ] **CT-05:** Filter conditions for system fields, tags, widget/ad/API source, list subscription, sequence enrollment, and saved segments. These categories were visible in the condition menu.
- [ ] **CT-06:** Saved segments, live counts, and segment selection. The reference marks segments as paid.
- [ ] **CT-07:** Grouping by acquisition widget, sequence, and subscription list; drill-down to the relevant audience.
- [ ] **CT-08:** Bulk actions with authorization, audit trail, and safe limits. Exact action list remains unverified.
- [ ] **CT-09:** Create/import contacts with validation, deduplication, source provenance, and permission to contact. Import was an entry control only; its formats and mapping flow need inspection.
- [ ] **CT-10:** Export and erasure workflows as proposed service requirements; contact export behavior was not inspected.

Do not automatically merge people across channels by name. Keep channel-scoped identifiers and make cross-channel linking explicit.

## 8. Inbox and human handoff

Evidence: E11, E15–E16, E19, E21. The current Activity page is a send log, not an inbox.

- [ ] **IN-01:** Conversation list with search, open/closed state, unread filter, channel filter, sorting, labels, favorites, and reminders.
- [ ] **IN-02:** Conversation reader and message composer, inbound/outbound history, delivery states, supported attachments, and channel messaging eligibility. Composer details need a separate inspection; no customer thread was opened here.
- [ ] **IN-03:** Unassigned/assigned conversations, agent assignment, groups, visibility rules, and inbox seats.
- [ ] **IN-04:** Automation pause while a human handles a conversation; configurable duration and safe resumption.
- [ ] **IN-05:** Reopened-conversation reassignment and explicit conversation opening behavior.
- [ ] **IN-06:** Canned responses and basic/advanced auto-assignment, both gated in the reference. Research rule editing before claiming parity.
- [ ] **IN-07:** Desktop/in-app/channel notification preferences and agent notification events.
- [ ] **IN-08:** Contact sidebar and operational audit history as proposed usability requirements.

Human replies and automated sends must use a shared eligibility and ownership model so they do not compete during handoff.

## 9. Broadcasts, reporting, and Home

### Broadcasts

E12 exposes New Broadcast, Broadcast From Automation, Drafts, History, and sent/delivered/read/clicked columns. The composer, targeting, scheduling, and send confirmation were not opened.

- [ ] **BR-01:** Campaign drafts and reuse of a published automation/message definition.
- [ ] **BR-02:** Audience selection, exclusions, channel eligibility, and opt-out suppression. These are proposed execution requirements; exact reference controls need inspection.
- [ ] **BR-03:** Schedule/send-now, timezone display, review/confirmation, cancellation, and progress. Exact scheduling UI remains unverified.
- [ ] **BR-04:** Chunked delivery, rate limits, durable campaign jobs, deduplication, and per-recipient outcomes.
- [ ] **BR-05:** History with truthful sent/delivery/read/click metrics and unavailable-state handling.

Broadcast sending must wait for the appropriate provider permissions and audience eligibility; it cannot be implemented by looping over comment private-reply jobs.

### Analytics and Home

- [ ] **AN-01:** Home with connected channels, contact count, getting-started recommendations, templates, learning resources, and seven-day highlights (E01).
- [ ] **AN-02:** Insights with date range, active/inactive/total contacts, channel summaries, and supported demographic breakdowns (E02).
- [ ] **AN-03:** Workflow runs, unique contacts, captured emails/phones, per-trigger stats, per-message outcomes and button CTR (E06–E07).
- [ ] **AN-04:** Link/button click tracking. E14 states that disabling link shortening removes CTR reporting. Our current raw URL field has no click measurement.
- [ ] **AN-05:** Workspace timezone preferences applied consistently to reports, schedules, and exports.
- [x] **AN-06:** Define event names, denominators, deduplication, time range, and freshness for each metric before charting it. Counts shown in different reference screens should not be assumed to measure the same audience.
- [x] **AN-07:** Keep simulated previews out of live statistics, as the current clone already does.

Do not invent time-saved, revenue, delivery, open, or demographic figures when the necessary data is absent.

## 10. Settings and workspace administration

The current Settings page is mostly configuration information. Manychat has a categorized settings application.

| Group                       | Required changes                                                                                                                         | Evidence / limit                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **WS-01 General**           | Editable workspace name/timezone; link-shortening preference; leave/delete lifecycle; clone/share-template workflows later.              | E14. Deletion/clone execution not tested.                                                                             |
| **WS-02 Identity**          | Separate user accounts from workspaces, profile, sign-in options, verified recovery mechanism, workspace switching.                      | Profile menu shows Manage Accounts/Add sign-in options. Signup and account-manager details not inspected.             |
| **WS-03 Team**              | Invitations, membership, owner role, permissions, groups, seats and optional billing permission.                                         | E16. Do not invent an exact role matrix from the owner description alone.                                             |
| **WS-04 Notifications**     | Per-user preferences, browser permissions, inbox events and supported delivery channels.                                                 | E15. External notification sending not tested.                                                                        |
| **WS-05 Logs**              | Searchable operational failures, categories, time filters, redaction, and links to affected flow/channel.                                | E17 has General/Page restriction tabs and a dynamic-request empty state; enhanced search/filter behavior is proposed. |
| **WS-06 Display**           | Preferences for keyword/rule tabs, template chooser, subscribed-contact filtering.                                                       | E17.                                                                                                                  |
| **WS-07 Channel settings**  | Connection state, refresh, disable/remove, channel-specific defaults and capability controls.                                            | E20–E22.                                                                                                              |
| **WS-08 Billing**           | Our own plan/feature entitlement model, contact/seat usage, subscriptions, invoices and payment-provider integration if commercializing. | E18. Manychat's account-specific limits/pricing are not a specification for our business.                             |
| **WS-09 API**               | Scoped workspace credentials, revocation/rotation, rate limits, documentation and auditability.                                          | API-key entry is gated in E24; proposed implementation details.                                                       |
| **WS-10 Apps/integrations** | Connector catalog, authorization/secret management, connection health, mapping and automation actions.                                   | E24.                                                                                                                  |
| **WS-11 Payments**          | Payment connections, currency, order history, notifications/receipts, supported buy-button actions.                                      | E25. No checkout/refund/webhook behavior verified.                                                                    |
| **WS-12 Templates**         | Installed-template inventory, dependencies, upgrade/removal behavior, share/clone compatibility.                                         | E14/E25; detailed lifecycle unverified.                                                                               |

## 11. Other channels, AI, and integrations

These belong to later full-app parity, not the first comment-to-DM release.

### Channel expansion

Observed setup entries: Instagram, Messenger, TikTok, WhatsApp, SMS, Email, Telegram (E20–E22). The clone supports only Instagram linked through Facebook and Facebook Pages.

- [x] **CH-01:** A channel adapter/capability model; do not extend the current two-value platform enum with UI-only entries.
- [ ] **CH-02:** Evaluate Instagram's alternate connection options and professional-account requirements using current official documentation. The UI labels alone do not establish which underlying OAuth products Manychat uses.
- [ ] **CH-03:** Messenger greeting, welcome/default reply, persistent menu, starters, opt-in/out, keyboard behavior and personas.
- [ ] **CH-04:** Messenger subscription lists and utility message templates; verify current policy, review and availability before implementation.
- [ ] **CH-05:** TikTok, WhatsApp, SMS, Email and Telegram as individually scoped integrations with their own onboarding, inbound events, message formats, consent/eligibility, billing and delivery reporting.
- [ ] **CH-06:** Ads/conversion integration separately from organic comments. E21 shows ads optimization/Meta Conversions API; E03's filter menu shows Ads triggers. Exact setup and event mapping need research.

### AI

E13 describes AI Replies using supplied knowledge, AI Comments with tone, and AI Goals for outcomes. It is labeled Instagram beta.

- [ ] **AI-01:** Inspect configuration and tests before choosing exact knowledge/tone/goal controls.
- [ ] **AI-02:** Knowledge ingestion, retrieval, draft/test console, explicit enablement, and supported channel scope.
- [ ] **AI-03:** Human fallback, allowed actions, prompt/version tracking, reviewable examples, usage limits, cost controls and tracing as proposed service requirements.
- [ ] **AI-04:** Keep deterministic comment rules usable without AI. AI comment generation is distinct from the current fixed public reply.

### Integration inventory observed

E24 lists **TikTok Ads, Flodesk, Google Sheets, Hotmart, ChatGPT, Claude, DeepSeek, Klaviyo, ActiveCampaign, MailChimp, HubSpot CRM, and Kit**, plus an App Store entry. Most display upgrade gates; several are marked beta.

- [ ] **IG-01:** Define a connector contract for connection state, per-workspace secrets, mapping, execution results, retries, and revocation.
- [ ] **IG-02:** Prioritize contact export/sync and Google Sheets only after contacts/custom fields exist; do not build all connectors at once.
- [ ] **IG-03:** Add external-request actions and diagnostics after their reference behavior and security constraints are specified. Logs refer to Dynamic Block requests, but the block editor was not inspected.
- [ ] **IG-04:** Treat an App Store and third-party app installation as a separate platform project, with permissions and versioning.

## 12. Proposed backend and data changes

This section is an implementation proposal based on the gaps. Manychat's private backend/schema was not inspected.

| Current model                                         | Proposed evolution                                                                                                                                 | Needed by                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| One workspace record includes login password          | Users, workspaces, memberships, invitations, roles, sessions, recovery credentials. Migrate existing owner/tester access without losing isolation. | WS-02/03, inbox agents               |
| Automation JSON with one trigger and two text strings | Flow identity, drafts, immutable published revisions, triggers, nodes, edges, capability requirements and validation results.                      | CM-18/24, AU-09–16                   |
| `postId`, included keywords                           | Trigger config with post scope, exclusions, depth, enabled state and deterministic conflict policy.                                                | CM-06–12                             |
| One public reply string                               | Reply variants and a persisted selected variant per delivery.                                                                                      | CM-13–15                             |
| Plain DM/link                                         | Structured message content, variables, buttons and supported channel payloads.                                                                     | CM-18–21                             |
| Channels with encrypted token                         | Token metadata, permission/capability status, refresh/reconnect state, subscription health and disconnection lifecycle.                            | CM-01–05                             |
| Comment events and reply/DM jobs                      | Typed inbound events, normalized identities, flow runs, step executions, wait states, resumptions and job leases.                                  | Buttons, inbox, sequences, campaigns |
| No contacts model                                     | Contacts, channel identities, subscriptions, tags, field definitions/values, segments and acquisition attribution.                                 | CT-01–10                             |
| Delivery history only                                 | Conversations, messages, assignments, labels, reminders and automation-pause state.                                                                | IN-01–08                             |
| Sent-job aggregates                                   | Timestamped analytics events and derived aggregates; provider receipts separate from send acceptance.                                              | AN-01–07                             |
| No campaign/integration/commerce models               | Campaigns/recipients, sequences/enrollments, connections/mappings, payments/orders, entitlements/usage.                                            | Later phases                         |

### Runtime and API work

- [x] **BE-01:** Add explicit, versioned migrations and backup/restore procedures before broadening the schema. Existing startup migration is limited to adding workspace columns and indexes.
- [ ] **BE-02:** Enforce workspace scope and membership permissions on every new route, background task, cursor, resource lookup and inbound account mapping.
- [ ] **BE-03:** Extend inbound ingestion beyond comment changes only when adding conversation/postback/receipt features. Preserve provider event identifiers and idempotency boundaries.
- [x] **BE-04:** Persist flow revision and message content used for a job. Editing a draft must not alter an in-flight published run.
- [ ] **BE-05:** Support waits/resumptions, scheduling, cancellation, rate limits and queue observability. The current two-action worker is not a general flow executor.
- [ ] **BE-06:** Add authenticated, workspace-scoped API surfaces for contacts, tags/fields/segments, flows/revisions, inbox, campaigns, settings and metrics as their phases land.
- [ ] **BE-07:** Add pagination and indexed queries for media, automations, contacts, conversations and delivery history. Current automations/channels are loaded in full, media is capped at 30, activity at 100.
- [ ] **BE-08:** Redact provider errors and connector secrets; add retention and erasure across event payloads, jobs, logs, analytics and backups.
- [ ] **BE-09:** Add health monitoring for the app, worker, webhook, queue age, failed deliveries, revoked tokens and callback configuration.
- [x] **BE-10:** Keep the current persistent-host deployment until a deliberate storage/worker migration. A scalable hosted database/queue can be evaluated when workload requires it; a framework rewrite is unnecessary for the UI audit gaps.

Primary files affected early: `lib/types.ts`, `lib/automation.ts`, `lib/jobs.ts`, `lib/db.ts`, `lib/meta.ts`, `app/api/automations/route.ts`, `app/api/channels/route.ts`, and the existing `app/api/meta/` routes. New modules should not all be added to `components/studio.tsx`.

## 13. Meta and public-testing dependencies

Installation status below comes from [the local setup record](meta-development-setup.md), configured on 7 November 2026; the Meta developer tab was not re-audited for this document.

- The app was put in Live mode, with Facebook Login for Business and comment webhook callbacks configured.
- Requested permissions remain at Standard Access. No business portfolio was assigned and no App Review/business verification was submitted.
- Separate tester signup is enabled, but unrestricted third-party Meta account access remains dependent on our own app's approved access.
- The public origin is a temporary development tunnel. It depends on the local application, worker and tunnel process; a changed hostname requires callback/configuration updates.
- The configured privacy URL is the owner's supplied policy. Callback/signature-path verification is recorded; this is not evidence of a real recipient receiving a DM.

Required work before treating this as an open public service:

- [ ] **OP-01:** Stable HTTPS origin and production process/storage management, or explicitly bounded development testing while retaining the tunnel.
- [ ] **OP-02:** Complete the chosen Meta business/access/review path for the intended audience. A UI clone cannot inherit Manychat's approvals.
- [ ] **OP-03:** Record an end-to-end connection and live comment test using an eligible account and a separate commenting user, on each supported platform.
- [ ] **OP-04:** Implement and configure deauthorization/data-deletion handling, with a deletion status flow where applicable. Current routes do not supply that lifecycle.
- [ ] **OP-05:** Verify that public privacy/data handling information describes this app's actual collection, processing, retention, deletion and integrations.
- [ ] **OP-06:** Recovery, support, abuse/rate controls, data retention, backup/restore and operator visibility appropriate to independent tester workspaces.

Before implementing new OAuth methods, messaging types, subscriptions or policy-dependent capabilities, fetch current official Meta documentation and validate against this app's actual products and permissions. This audit documents observed product behavior rather than establishing new API-policy guarantees.

## 14. Delivery order and acceptance criteria

Priority definitions: **P0** = dependable first-release/public-testing foundation; **P1** = close comment automation and visible product-shell gaps; **P2** = broader automation/customer operations; **P3** = channel/platform expansion.

| Milestone                                                 | Priority | Scope                                      | Acceptance criteria                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | -------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0: Confirm a real vertical slice**                     | P0       | CM-01/02/05/17/23/28; OP-02/03             | An eligible tester creates a separate workspace, authorizes one intended account, activates one rule, receives one public reply and one private DM for a new matching comment. Nonmatching comments do not send; duplicate webhook delivery does not duplicate jobs; another workspace cannot access the data. Record provider outcomes, including access blockers. |
| **M1: Product shell and connection UX**                   | P1       | UI-01–10 for implemented modules; CM-03/04 | Measured neutral/blue style, compact navigation, proper deep links, clear selected workspace/account, guided connection, usable recovery/errors. No misleading unimplemented navigation or Meta endorsement.                                                                                                                                                        |
| **M2: Comment automation parity**                         | P1       | CM-06–19, CM-24–28                         | Publication preview/pagination, exclusions, configurable depth, reply variants, supported comment likes, structured messages/variables, separate draft/publish state, truthful metrics. Unsupported platform capabilities are hidden or explained.                                                                                                                  |
| **M3: Contacts and interactive flows**                    | P2       | CT-01–07; CM-20–22; AU-09–14; BE-01–08     | A comment starts a published revision; a supported button event resumes once into the intended next step; contact/tag state is correct; editing a draft does not alter live runs. Basic inspector/canvas and guided editor share one representation.                                                                                                                |
| **M4: Automation management and sequences**               | P2       | AU-01–08/15–21; remaining CT work          | Folders/Trash/bulk actions, template dependencies, safe revisions, basic channel automations and durable sequence schedules. Pausing/removing enrollment prevents future eligible sends.                                                                                                                                                                            |
| **M5: Inbox and team operations**                         | P2       | IN-01–08; WS-02–06                         | Authorized agents can handle assigned conversations, automation pauses during handoff, visibility is enforced, incoming messages and notifications update correctly, and roles do not leak workspace data.                                                                                                                                                          |
| **M6: Campaigns, reporting and commercial operations**    | P2/P3    | BR-01–05; AN-01–07; WS-08/09               | Eligible audience targeting, scheduled delivery/cancellation, reconciled reporting, contact/seat usage and our own billing lifecycle where required.                                                                                                                                                                                                                |
| **M7: Expanded channels, AI, commerce and app ecosystem** | P3       | CH-01–06; AI-01–04; IG-01–04; WS-10–12     | Each addition has its own inspected specification, provider approval, capability matrix, isolation tests, failure handling and end-to-end evidence.                                                                                                                                                                                                                 |

M0 and the Meta access work can proceed independently of visual refinements. Do not wait for AI, billing, WhatsApp, or an App Store to finish the original comment-to-DM product.

## 15. Verification checklist for implementation

The original audit defined these acceptance checks. Implementation now executes local unit, production API and browser checks; see the implementation ledger for actual coverage and results. Live Meta outcomes and broader module acceptance remain outstanding.

| Area                 | Cases to verify                                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matching             | Any/included/excluded keywords, Unicode/case handling, punctuation, phrases, empty input, per-post scope, nested comments, own-account suppression and rule conflicts. |
| Reply variants       | Empty/invalid variants rejected; chosen text fixed before send; retry retains that choice; public failure does not fabricate DM failure or vice versa.                 |
| Workspace isolation  | Accounts, flows, revisions, contacts, media, pending OAuth, messages, metrics, jobs and exports cannot cross workspaces; worker routing agrees with API authorization. |
| OAuth                | Cancel/deny/partial permissions, no eligible assets, wrong workspace, expired state, replayed callback, revoked token, refresh and duplicate-account handling.         |
| Publication          | Draft changes do not affect live content; publish is atomic; deleted dependencies block publish; queued/running jobs use a known revision.                             |
| Interactive messages | Button/postback resume, duplicate inbound event, unknown payload, unavailable contact field, supported message types and expired messaging eligibility.                |
| Delivery             | Signature failure, duplicate events, explicit transient failure, permanent failure, ambiguous send, worker crash/restart, pause/delete/disconnect during pending work. |
| Reporting            | Accepted send versus receipt, total versus unique, click deduplication, timezone/date range, unavailable metrics, preview exclusion and deleted-data treatment.        |
| UI                   | Deep links and Back/Forward, narrow screens, keyboard/focus, loading/empty/error states, stale selection, unsaved edits and failed saves.                              |
| Operations           | Worker/tunnel loss, callback change, backup restore, deletion lifecycle, queue backlog, redaction and connection-health alerts.                                        |

Use the repository's relevant unit/API checks, type check, build and smoke tests as implementation changes land. Add browser checks for actual edited user flows and live Meta tests only with intended eligible accounts.

## 16. Remaining research before claiming full parity

- [ ] **Q-01:** Instagram-connected quick automation: every post scope, keyword behavior, opening DM, link buttons, follow/email gates, follow-ups, stories/reels and account eligibility.
- [ ] **Q-02:** Full node/trigger/action menus, conditions, user-input types, media/card/gallery content, delays, splits and external requests.
- [ ] **Q-03:** Exact keyword precedence, substring/boundary matching, repeated-comment behavior, multi-trigger conflicts and publication/version semantics.
- [ ] **Q-04:** Basic Builder editing and synchronization, version-history actions, template preview/install/share/update behavior and Trash retention.
- [ ] **Q-05:** Contact profile, import mapping, bulk-action list, export, segment condition operators and field types.
- [ ] **Q-06:** Inbox conversation/composer, reminders/labels, assignment rules, canned responses and agent role permissions.
- [ ] **Q-07:** Broadcast composer, audience targeting, scheduling, rate controls and cancellation; subscription-list and sequence eligibility details.
- [ ] **Q-08:** AI knowledge/tone/goal setup, test behavior, controls, usage and current supported channels.
- [ ] **Q-09:** Actual provider onboarding for alternate Instagram login and every additional channel/integration.
- [ ] **Q-10:** Billing checkout/invoice lifecycle, commerce purchase/refund behavior, API endpoints/scopes, app-store installation permissions and full profile/account-management screens.
- [ ] **Q-11:** Expanded-sidebar measurements, mobile/tablet layouts, component token coverage, accessibility behavior and motion states beyond the desktop sample.

These gaps require additional eligible reference access or focused documentation research. They should remain explicit rather than being filled with assumptions from another Manychat plan, older UI, or marketing page.

## 17. Original recommended implementation order (progress tracked above)

1. Prove M0 against the existing app and the intended testing accounts, recording any Meta-access blockers.
2. Build the neutral/blue product shell and revised channel onboarding around the existing functionality.
3. Add exclusions, reply variants, a richer publication picker and separate draft/published state.
4. Introduce structured messages and contacts, then button-driven continuation and the flow graph.

This sequence addresses the owner's original comment-to-DM goal while establishing the data and execution foundations needed for the larger application.
