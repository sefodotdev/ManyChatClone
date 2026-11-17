# Engineering audit implementation resolution

Source audit revision: `a57b1ff1715ae9842666d051e56d013ffc1fd09d`. Implementation is in the existing root checkout; no commit, PR, deployment, production environment change, or real provider message is part of this work. The original audit is a historical assessment of that revision. Its five probes now assert corrected behavior and run in the ordinary suite as well as through their dedicated configuration.

Implementation handoff status: all eight findings, the YAGNI decisions, and the additional reporting/CI observations were reported implemented and locally verified. The independent 17 November review found further stop-fence, scheduling, historical-dependency, compatibility-adapter, canonical-content, and byte-capacity gaps. Local corrections and fresh verification are recorded in [the pre-release review](../2026-11-17/pre-release-review.md); the handoff results below are historical evidence, not a release approval. Existing audit artifacts and user changes, including `AGENTS.md`, are preserved.

## 1. Stop controls

`convex/stop_controls.ts` commits durable stop fences and a first bounded batch of 64 pending jobs with the stop flag. Workspace/flow/status and workspace/channel/status indexes exclude completed history. Scheduled mutations continue cleanup with a fixed creation-time fence. Channel-wide automation pausing also pages through 64 definitions at a time. Pause and draft writes look up their own automation instead of scanning the library.

Stop fences survive quick resume and disconnect/reconnect, so cleanup cannot resurrect old jobs or cancel jobs created after a subsequent authorized resume. Channel stop epochs prevent automation definitions outside the first cleanup batch from sending if the account is enabled early. Scheduled continuations and automatic post-delivery continuations respect the fence; a genuine new incoming reply can continue a conversation after explicit resume. Already-dispatched provider requests retain the original uncertainty caveat.

17 November correction: that continuation claim originally missed queued contact-change events, date timers, and delayed sequence steps after resume. They now check captured stop generations or their durable source fence. Fresh events and explicitly rescheduled date tokens are separately tested. New smart delays capture their own generation so a fresh reply after resume can continue an older conversation without reviving an old wait. Cleanup also bounds bytes, so 64 large historical payloads are not read as one batch.

The independent review also found that initial dispatch preparation preceded optional AI/dynamic-content I/O. The send action now rechecks all delivery authorization with a durable execution token immediately before Meta. Held-I/O regressions cover both providers and seven stop/reconnect/environment/watchdog scenarios; duplicate invocations preserve an already-authorized provider request's actual outcome. See finding R8 in the pre-release review.

Evidence: the retained history probe exercises pause, disable, and disconnect against 10,001 completed jobs. `convex-tests/audit-hardening.test.ts` exercises each control against 10,001 pending jobs, verifies the 64-row first batch and bounded continuation, and checks that an old job cannot dispatch after resume/reconnect. Existing dispatch, watchdog, delay, and uncertainty tests remain required.

## 2. Explicit workspace scope

Concrete workspace queries/mutations require `workspace`; their transaction rechecks membership for that exact workspace. Active workspace is a navigation preference. The gateway binds `X-Workspace-Id`, or a request-scoped server-rendered selection, and carries it through every backend call. HTTP multi-stage operations use an `AsyncLocalStorage` scope. Integration actions carry scope through internal reads and mutations and recheck authorization after external media I/O. Account discovery/onboarding derives ownership from the verified identity and remains usable before the first workspace. Legacy access validates the session's exact workspace and rejects claimed workspaces.

The cached server-rendered workspace descriptor honors the same explicit header, so shell labels and shell data cannot select different workspaces. Unauthorized explicit scopes return 403 through both REST and RPC; backend configuration errors remain errors.

Evidence: both the converted interleaving probe and public-operation regressions switch workspaces between selection and execution; settings remain in the specified workspace. Public-operation regressions revoke membership and assert that both reads and writes reject access. Two media-action regressions hold provider I/O open: switching navigation preserves the original workspace, and revoking its membership prevents returning the provider result. Legacy OAuth gateway tests verify that the initially authorized scope is carried into subsequent stages. Existing tenant isolation, account discovery, legacy session, OAuth, and one-channel tests pass.

## 3. Fair bounded scheduling

The pump seeks distinct channel keys instead of taking the first 100 jobs globally. It rotates a durable cursor through at most 32 lanes per transaction and claims at most one dispatch per lane, retaining the four-request global limit. Ready dependency partitions let the pump find a parent behind a backlog of blocked children. Dependency resolution/cancellation is bounded and scheduled; delayed content, immutable payloads, attempt fences, lane cooling, watchdog review, and uncertain-send rules remain intact.

17 November correction: continuation pages now carry a finite round boundary, preventing an endless zero-delay loop across waiting lanes. The first pump also schedules bounded reconciliation of historical blocked children whose parents had already settled before the new resolver existed. Neither repair retries uncertain parents.

Evidence: the converted occupied-lane probe starts another channel's job; public regressions place a ready parent behind 100 blocked children and assert four distinct lanes across repeated pumps. Existing ordering, safe retry, dispatch-fence, watchdog, dynamic-content, and AI freezing tests remain required.

## 4. Draft concurrency

Draft saves, publication, revision restoration, rename, and move compare an expected integer draft version atomically. Content-changing writers advance it. Operational pause/trigger actions do not replace draft content. Templates and duplicates initialize a draft version; folder cascades advance affected versions. Concrete public contracts require the version. The internal historical adapter also recognizes the draft's returned version token.

The persistence hook serializes autosave and explicit publication, uses the committed autosave token, retains edits and recovery storage after conflicts, and adopts a recovered document's original token only when recovery is accepted. Discarding recovery keeps the current server token. Library metadata commands update only their intended fields.

Evidence: the converted stale-tab probe; stale save/publication/metadata regressions; and `client-tests/editor-persistence.test.tsx` covering conflict preservation, edits during autosave followed by publication, stale recovery, discarded recovery, and adding a public-response edge during the first autosave.

## 5. Durable messaging ingress

Signed, parsed messaging events enter a validated durable inbox before optional profile I/O. A scheduled internal action claims one receipt per channel, enriches names, then atomically processes the event, enqueues work, records deduplication, and completes the receipt. Leases and token-fenced recovery handle interrupted enrichment safely. Replays do not duplicate receipts or workflow effects; one receipt finishes before the next channel receipt is processed. Missing optional profile permission still permits the established fallback behavior.

Evidence: the converted held-profile probe observes a durable inbox receipt while the profile request is blocked and observes no processed event until enrichment finishes. Regressions exercise duplicate receipts, abandoned leases, stale completion tokens, ordering, and enriched fields. Existing first-message personalization tests run through the scheduled enrichment stage.

## 6. Concrete contracts and persisted validators

The public Convex surface exposes named workspace operations, navigation commands, and integration actions with concrete argument validators and operation-specific return types. The former generic resource dispatchers are internal only. The Next.js compatibility adapter calls these concrete functions; frontend calls use descriptors whose input and response types derive from the generated Convex references. The frontend cannot select a response type independently of an operation. The RPC boundary rejects supplied workspace/credential fields; the server supplies scope and credentials.

17 November correction: the legacy adapter now rejects unknown command/intent values instead of selecting fallback mutations, and preserves the browser's `view=logs` selector. Both are covered by focused adapter tests and production API fixture smoke assertions.

Generated domain validators derive structural contracts from the existing Zod schemas, while business refinements remain in the transaction. Automation/revision, sequence, contact field, durable inbox, job, and conversation-session payloads have concrete validators. Current jobs carry payload version 1; historical jobs retain a structurally checked compatibility branch. Incomplete historical delivery content goes to review before dispatch. The compact historical collection-wait shape remains supported. Opaque provider message JSON and encrypted provider-discovery data remain flexible at their external-data boundaries.

Evidence: `type-tests/operation-contracts.ts` asserts invalid client-selected result types, missing versions, fabricated ownership, and invented totals fail typecheck. Runtime regressions reject malformed version-1 jobs and retain historical records. `npm run check:validators` detects validator drift. Isolated backend smoke also pushes schema/functions using the dedicated local CLI target.

## 7. Explicit domain events

`Store` is persistence infrastructure and aggregate maintenance. It no longer imports workflow orchestration, infers tables from field shape, or owns event chain/origin/suppression flags. Contact creation/change, tag application/removal, and sequence subscription/unsubscription explicitly use `contact_events.ts`. That domain context owns chain/origin and enqueues events in the same transaction. Migration stays silent; merge operations deliberately transfer persistence records without inventing tag/sequence events while maintaining reporting contributions.

Evidence: the generic-persistence silence regression and existing contact-created, field, tag, sequence, date, cycle, merge, and migration tests.

## 8. Editor modules and shared decisions

The editor composes `editor-persistence.ts`, `editor-media.ts`, `editor-preview.tsx`, and `editor-publication.tsx`. Persistence owns history, recovery, autosave, version tokens, and save coordination. Media loading owns cursor state and stale-response fencing. Publication and local preview have separate components. `lib/step-decisions.ts` supplies pure condition/randomizer/field-action decisions to both preview and runtime; target selection is shared. Database writes, provider effects, and actual scheduling remain backend responsibilities.

Evidence: pure step-decision tests, the existing runtime control-step suite, editor persistence race tests, and the required isolated UI smoke.

## 9. Canonical document and compatibility simplification

`lib/automation-document.ts` converts historical text/implicit-graph documents to version-1 current documents with explicit messages, triggers, steps, and graph edges. Publication selection and display selection are centralized, preserving current operational flags over immutable published content. Legacy text edits are converted only when their supplied node/graph definition is unchanged; key ordering is not treated as a content change. Legacy text fields remain compatibility/editor projections rather than a second runtime interpreter.

Editable drafts and recovered history are normalized before the first autosave. This prevents an older server response from introducing a private-only implicit graph over a public response added while that request was in flight. The UI smoke exposed this race and now passes with the regression retained.

17 November correction: a legacy link-only edit now updates unchanged canonical text nodes as well as the compatibility projection; its published snapshot stays immutable.

The redundant imperative-reader generation check around SWR was removed; the fetcher owns generation fencing. Explicit cross-resource invalidation, per-workspace caches, freshness policy, and the pending map remain because imperative readers and SWR hooks share them. Existing race tests are retained; no new state framework was introduced.

Legacy password sessions and workspace OAuth are supported, active paths. Retirement requires: all affected workspaces demonstrably linked to verified memberships; successful Clerk JWT and onboarding verification in the intended deployment; no legacy session issuance/use over at least the seven-day session lifetime; no outstanding workspace OAuth states/selections beyond their ten-minute lifetime; migrated clients and bookmarks; and tested rollback/restore. Route/test wiring alone is evidence to keep compatibility, not evidence to remove it. No retirement is claimed here.

## 10. Exact reports, reconciliation, and CI

A per-record contribution ledger maintains workspace/channel/flow counts, unique flow contacts, tag usage, status/queue totals, and acceptance timestamps. Mutations update contributions atomically. Indexed totals and boundaries replace scans of retained jobs, runs, contacts, attempts, reviews, and tag links. Cursor contact/history browsing and paginated CSV export avoid full retained-collection reads. Small unreconciled fixtures can be counted in a bounded 128-row fallback; larger histories return an explicit temporary reconciliation error, never a fabricated zero or truncated exact count.

The unused dashboard `Stats.byAutomation` map was removed; no frontend consumer read it. Dashboard send totals use workspace aggregates, while detail and library reports own per-flow metrics. The smoke contract now checks those actual consumers. Ordinary contact browsing returns cursor pages; exact contact totals use the count operation.

The internal backfill processes 64 rows per transaction and schedules continuation. Contribution replacement makes repeats and concurrent record changes idempotent. Completed table tracking prevents an isolated last-table scan from claiming the whole dataset is ready. The bootstrap cron initializes existing deployments; an operator can run the same internal function to reconcile. Manual verification uses `schedule: false` to avoid launching duplicate continuation chains. Backfill does not emit contact events or replay delivery.

`eslint.config.mjs` gates hook ordering/dependencies and a focused set of correctness rules, plus client/server and Convex runtime architecture imports. `.github/workflows/ci.yml` runs validator drift, lint, tests, typecheck, build, and isolated production API smoke on Node 24. Meaningful hook dependency findings were fixed.

Evidence: retained-history cursor tests; interleaved-update/deletion/unique-contact reconciliation regressions; and `npm run test:capacity` against the official disposable local Convex backend with 10,001 contacts and 10,001 completed jobs. Capacity checks assert exact contact, sent, readiness, flow, and library totals after bounded reconciliation.

## Historical implementation handoff verification results

The required final sequence is `npm test`, `npm run typecheck`, `npm run build`, then `npm run smoke`. Results below refer to the settled implementation and disposable local fixtures.

- Final `npm test`: **PASS**, 83 Node tests + 207 Vitest tests = **290**. This includes the converted five audit probes and the additional capacity/concurrency, membership-interleaving, ingress recovery, domain-event, draft conflict and editor race regressions.
- Final `npm run typecheck`: **PASS**, including concrete frontend operation contracts and generated Convex types.
- Final `npm run build`: **PASS**, Next.js 16.4.5 production build.
- Final `npm run smoke` after build: **PASS**, using a production Next.js process and disposable local Convex target. Covered legacy authentication, REST/RPC unauthorized explicit-scope rejection, cross-workspace reads/writes/deletes, OAuth state and Page-choice isolation, publication/revision/metadata guards, CSV, exact counts/readiness, malformed input, deep links, CSRF, webhook verification and logout. Unauthorized workspace selection now returns the backend membership result (403), replacing the former navigation-preference mismatch (409).
- `npm run lint` and `npm run check:validators`: **PASS**.
- Dedicated probe configuration: **PASS**, `npx vitest run --config docs/audits/2026-11-16/vitest.config.mjs`, five corrected-behavior tests.
- `npm run test:capacity`: **PASS**, 10,001 contacts and 10,001 completed jobs, 318 pages of at most 64 rows. Exact workspace/channel contacts, send totals, readiness, flow metrics and library metric sorting were checked against real local Convex indexes and transaction limits.
- `npm run test:ui`: **PASS**, including graph dragging/layout persistence, adding/removing nodes, deleting/reconnecting edges, publication validation, live/draft separation, autosave/recovery/history, preview isolation, responsive fit, keyboard dialogs, catalog installation, history filtering and review resolution. Browser provider requests were mocked and nonlocal navigation blocked.
- Shared-browser incognito check: **PASS**, legacy fixture login, named draft save, reload into the library, and local conversation preview. Send totals and contact count remained zero after preview. The fixture's unusable provider credential produces the expected optional media error; it is not evidence of a live connection. The owned tab was closed and the disposable fixture stopped.

No live Clerk/Meta account, production deployment, provider approval, or real delivery is used as verification evidence. Published content in UI/backend fixtures exists only inside disposable local test storage with delivery disabled.

## Independent pre-release verification before cross-review — 17 November 2026

The [independent review](../2026-11-17/pre-release-review.md) corrected additional stop/dispatch, finite scheduling, historical-dependency, adapter, canonical-link, and byte-capacity defects. Fresh final checks passed in order: `npm test` (**83 Node + 246 Vitest = 329**), `npm run typecheck`, `npm run build`, and `npm run smoke`. Validator drift, lint, the dedicated five-probe configuration, full isolated editor/flow UI smoke, and the shared-browser fixture check also passed. Capacity verified 10,001 contacts and 10,001 completed jobs in 318 bounded original pages, plus a genuine 64-job queue with 350,000 text bytes per job, complete bounded cancellation, byte-split reconciliation and bounded offline reads.

The initial no-local-blocker assessment missed the historical-event compatibility regression subsequently confirmed by cross-review; see R9 and the fresh follow-up in the pre-release report. Live Clerk/Meta configuration and actual target data/schema validation remain release-stage conditions. No commit, push, hosted deployment, real message, or production configuration change occurred; user-owned `AGENTS.md` and `.env.local` remain unchanged.

## Cross-review compatibility correction — 17 November 2026

The independent cross-review correctly reproduced a historical contact event being consumed without effects when no applicable stop fence existed: its unknown creation-time sentinel compared as `0 <= 0`. `stoppedBefore` now requires an actual applicable flow/channel fence before comparing creation times. Historical events work without a fence or with only unrelated fences, while real flow/channel stops still reject old events after resume. Seven ordinary-suite cases cover these boundaries and replay deduplication; the independent two-case reproduction now passes. No dedup markers are cleared and no old events or deliveries are automatically replayed. Other review fixes remain intact. Fresh verification passed in order: `npm test` (**83 Node + 253 Vitest = 336**), typecheck, production build, and isolated API smoke with delivery disabled. Validator drift, lint, and both dedicated probe configurations also pass. Typecheck required removing one unused import from the standalone cross-review reproduction; its assertions/configuration remain unchanged. Earlier capacity/UI results are retained as earlier evidence and were not rerun for this narrow predicate correction. See the pre-release report for the full follow-up and unchanged release-stage conditions.
