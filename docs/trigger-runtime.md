# Automation entry triggers

The picker implements all 20 reference event types. Saved `entryTriggers` contain
one configuration per event type. Missing arrays preserve the legacy comment
entry unless `commentTriggerConfigured` is false; an explicit empty array is an
empty draft. Saving an incomplete trigger is allowed. Publication validates its
fields, account, tag/sequence ownership, graph, and any future fixed date. Draft
edits do not mutate a published revision. The global operational trigger switch
and channel/automation pause state apply to every entry.

| Event                            | Source and configuration                                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facebook/Instagram comments      | Verified feed/comments webhooks, shared publication and comment keyword rules                                                                                    |
| Facebook/Instagram messages      | Genuine inbound messages, included/excluded whole words or phrases                                                                                               |
| Facebook/Instagram ads           | Messaging-ad referrals, optional ad ID (legacy message filters remain supported); ordinary website-ad clicks do not qualify                                      |
| Instagram story reply            | `message.reply_to.story`, optional story ID and keywords                                                                                                         |
| Instagram Live comments          | `live_comments`, including `comment_id`; separate from ordinary comments, uses private replies                                                                   |
| Facebook/Instagram referral      | Exact custom Ref, or generated `ref` fallback, from a verified referral or Get Started postback; generated `m.me`/`ig.me` URL and optional contact payload field |
| Facebook QR                      | Customizable 100–2000px PNG with colors and optional logo, encoding a unique Messenger referral URL; starts on the verified referral, not a browser request      |
| Facebook Shop                    | Product attachments or Shop referrals; enabled directly from the overview with no separate edit page (legacy product/keyword filters remain supported)           |
| New contact                      | Contact creation through verified event handling, excluding imports and identity reconciliation                                                                  |
| Custom/system field change       | An actual value change, optionally restricted to an exact new value                                                                                              |
| Tag applied/removed              | Actual membership transitions, including contact UI and automation actions; duplicate application/removal is a no-op                                             |
| Sequence subscribed/unsubscribed | Actual sequence membership transitions; membership does not grant messaging consent                                                                              |
| Date/time                        | Fixed local date/time for contacts, or a custom date/time field, timezone and minute offset                                                                      |

Trigger settings use editable names in the mint inspector header, with autosave
and an explicit Save/retry control. Publishing remains a separate action. A newly
added QR trigger starts inactive in the draft; Activate enables the draft entry,
and Publish applies that state to the live revision. QR exports use high error
correction, a four-module quiet zone, optional centered raster logo, and a toggle
to clear the code behind the logo. Uploaded PNG/JPEG/WebP logos are normalized
and bounded before persistence. The download uses the configured pixel size and
colors. Changing a custom Ref changes routing and overlap checks; clearing it
restores the generated Ref. The optional payload field stores Meta's confirmed
Ref parameter on the same contact before starting the automation, retaining
existing fields and the 100-field limit. These changes generate ordinary contact
field events and retain the provider origin for deduplication.

Ads settings explain click-to-message setup and optional Ad ID filtering. This
app does not implement ManyChat's partner-flow listing in Ads Manager; the UI
does not claim those automations can be selected there. An ordinary website-ad
click never opens a messaging window.

`lib/messaging-events.ts` normalizes message, ad, story, referral, product and
postback payloads. Echoes, read receipts, deleted messages, recipient mismatches,
non-opening referrals and repeated events do not start flows. Internal `mc:`
conversation buttons retain their immutable session/branch routing. A typed
answer continues an active collection or reply branch before any catch-all
message entry is considered. Explicit ad/story/referral context can start its
own entry. Comment identity and messaging identity are reconciled only after a
provider-confirmed recipient binding; contact fields, tags, history and sequence
memberships remain scoped to the verified account.

## Contact changes and delivery

Store mutations schedule contact-change handlers atomically. Only actual field,
tag and sequence changes generate events. Each event is deduplicated. Derived contact events retain their provider origin,
so a message that also creates or updates a contact starts a multi-entry
automation only once. Its chain
retains visited automation IDs across message deliveries and action steps.
Re-entering a visited automation is suppressed and chains are capped at 20.
Import operations suppress contact events. A two-automation tag-action cycle is
covered by backend tests.

Message-origin entries require verified platform interaction. Contact, date and
sequence entries reuse a verified messaging recipient and its latest genuine
interaction; they never create or extend a messaging window. Without an open
24-hour window, or when a proactive contact has unsubscribed, the matched run is
recorded as skipped with a reason. Contact automation history displays the reason.
No private-reply fallback is possible for a contact event.

Comment entries still use comment addressing and the one-message private-reply
limit. Live comments must be recent (60 seconds); delayed/retryable Live jobs are
not automatically replayed. Meta also enforces whether the broadcast is still
live. All sends retain the existing environment gate, dispatch fence, uncertainty
handling, channel pacing, pause checks and delivery history.

## Fields, dates and sequences

Contacts → contact profile → Edit contact fields edits allowed system fields and
up to 100 named custom fields. Identity and consent fields cannot be manually
written. System fields updated by validated collection, opt-in, or action handling
also generate change events. Re-saving the same value generates no event.

Manage sequences in Contacts defines up to 30 ordered steps, each referencing a
live automation in the workspace and a delay of up to 365 days. Contacts can
subscribe/unsubscribe from their profile. Each subscription freezes its step
list. Delays are measured from subscription, then the preceding step's due time.
Every callback verifies membership token, step number, due time, account, and
current target state. Unsubscribe/delete invalidates remaining work. Sequence
membership is separate from provider marketing-message consent.

Date publication schedules a paginated workspace-scoped contact sweep. Date field
changes replace a timer token; clearing or invalidating a value cancels the old
one. Callbacks verify workspace, token, due time, published revision, trigger,
contact and operational state. Old callbacks cannot send after a changed date,
republish, pause, deletion, or disconnection. Closed windows are recorded as
skipped, not held for an automatic replay. Imports quarantine sequence memberships
and date timers; they are never resumed implicitly.

## Meta activation

Code deployment does not grant Meta App Review. On 14 November 2026, the owner
authorized dashboard configuration and the required app-level fields below were
subscribed in the signed-in T3 browser and verified after reload. Account-level
subscriptions and permission approval remain separate:

- Page webhooks: `feed`, `messages`, `messaging_postbacks`, `messaging_optins`,
  `messaging_referrals`. Reconnecting a Facebook Page now includes referrals and
  preserves its existing subscriptions.
- Instagram object: `comments`, `live_comments`, `messages`,
  `messaging_postbacks`, `messaging_referral` as needed. Instagram subscriptions
  belong to its dashboard object, not the Page subscribed-apps field list.
- Keep required messaging/comment permissions and any Advanced Access/App Review
  in place. Instagram referral links require the actual account username.
- Publish configured drafts explicitly. No existing automation is automatically
  converted, published or activated by this release. The authorized backend
  remains the development deployment; delivery environment settings are unchanged.

Primary references: [Messenger referrals](https://developers.facebook.com/documentation/business-messaging/messenger-platform/webhooks/webhook-events/messaging_referrals.md),
[Instagram webhook examples](https://developers.facebook.com/documentation/instagram-platform/webhooks/examples),
[Instagram webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-instagram/),
[Convex scheduling](https://docs.convex.dev/scheduling/scheduled-functions).

## Verification

Unit/backend tests cover provider payloads, event kinds and filters, all new
runtime entries, workspace authorization, duplicates, field and membership
transitions, closed windows, date rescheduling/stale callbacks, sequence steps,
active collection continuation and real tag-action cycles. The focused
`node scripts/trigger-smoke.mjs` check exercises all picker entries, persisted
settings, reference layouts on narrow screens, referral links/QR, the complete
window-message editor, contact fields and sequence management against a disposable
backend. No real Meta sends are made by these tests.
