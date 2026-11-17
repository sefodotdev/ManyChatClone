# Principal engineering audit

Date: 16 November 2026  
Source revision: `a57b1ff1715ae9842666d051e56d013ffc1fd09d`  
Scope: architecture, API design, maintainability, correctness at boundaries, and YAGNI.

> Historical assessment of the source revision above. The retained probes have since been converted to corrected-behavior regressions and included in the ordinary suite. See [resolution.md](./resolution.md) for implementation and verification; the original findings and reproduction narrative below describe the pre-fix revision.

## Assessment

The app has a sound architectural foundation, but its implementation needs focused hardening before broader use. Keep the Next.js/Convex split. The highest priorities are reliable stop controls and explicit workspace scope; both currently have reproducible failure cases. Then address queue fairness, concurrent editing, and webhook durability.

Code quality is mixed. Shared validation, immutable publication snapshots, and conservative delivery handling are strong. The generic API dispatcher, flexible storage model, implicit database hooks, and oversized editor make the system harder to reason about than necessary.

YAGNI is partially applied. There is no evidence that the app needs microservices, an additional database, an event bus, or a new state-management framework. Several existing abstractions and overlapping representations deserve simplification. Feature breadth alone does not establish a YAGNI violation: the repository contains an explicit product/parity roadmap, and this audit did not establish usage or business demand for each feature.

This is a source and local-execution audit, not a live infrastructure, penetration, or Meta approval audit. No live account was authorized or messaged, and no deployment or environment configuration was changed. Findings 1–5 have isolated execution evidence. Findings 6–8 are maintainability assessments based on source structure.

## What is working well

- **Clear infrastructure ownership.** Next.js is the web boundary and Convex owns runtime state and transactions. SQLite remains offline migration/backup tooling. This is an appropriate level of infrastructure for this product.
- **Authorization inside the backend.** Membership is checked in Convex, rather than relying entirely on UI or Next.js guards. Account discovery derives ownership from authenticated identity. See [store.ts:197](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:197) and [account.ts:27](/home/seif/dev/AppsClone/ManyChatClone/convex/account.ts:27).
- **Thoughtful delivery semantics.** Durable attempts, a dispatch fence, watchdog recovery, immutable queued content, and manual review of uncertain sends address real provider limitations. Preserve these safeguards. See [delivery.ts:380](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:380) and [send.ts:99](/home/seif/dev/AppsClone/ManyChatClone/convex/send.ts:99).
- **Draft/publication separation.** Draft edits do not silently change already queued delivery content. Publication snapshots and revision references give the product a useful consistency boundary. See [automations.ts:281](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:281).
- **Shared domain logic.** Validation, keyword matching, message rendering, scheduling calculations, and parts of flow evaluation live outside UI components and have direct tests.
- **Meaningful test coverage.** Tests cover tenant isolation, delivery uncertainty, publication behavior, OAuth, provider payloads, and frontend caching. The isolated production smoke test adds useful cross-layer coverage.

## Prioritized findings

### 1. P1 — Retained history can prevent pause, disable, and disconnect

**Evidence:** [automations.ts:19](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:19), [writes.ts:335](/home/seif/dev/AppsClone/ManyChatClone/convex/writes.ts:335), [store.ts:40](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:40).

`cancelFlow` reads all jobs for an automation and only then filters pending jobs. Channel disable/disconnect does the equivalent for the channel. `Store.indexed` rejects a default read that reaches 10,001 records, including completed history.

**Reproduced:** with 10,001 completed jobs and no pending jobs, pause, disable, and disconnect all reject with the 10,000-record error. The failed pause leaves the automation active because the transaction rolls back. An operational safety control becomes unavailable as ordinary history accumulates.

**Recommendation:** commit the automation/channel stop flag independently of history volume. Delivery preparation already checks these flags. Clean up pending jobs through bounded, status-filtered batches after the stop commits. Add appropriate workspace/flow/status and workspace/channel/status indexes if needed. Do not fix this by raising the global read cap.

**Acceptance:** stopping an automation or channel succeeds with a large completed history and a large pending queue; subsequent undispatched jobs cannot send. Preserve the existing caveat for provider requests already in flight.

### 2. P1 — Workspace scope can change between the gateway check and the operation

**Evidence:** [auth.ts:36](/home/seif/dev/AppsClone/ManyChatClone/lib/auth.ts:36), [api-handler.ts:13](/home/seif/dev/AppsClone/ManyChatClone/lib/api-handler.ts:13), [api-handler.ts:105](/home/seif/dev/AppsClone/ManyChatClone/lib/api-handler.ts:105), [api.ts:62](/home/seif/dev/AppsClone/ManyChatClone/convex/api.ts:62).

The browser sends `X-Workspace-Id`. Next.js compares it to the current active workspace in one backend query. The subsequent query/mutation does not receive that expected workspace; Convex resolves the user's mutable `active_workspace` again.

**Reproduced:** read active workspace A, switch to B under the same authenticated identity, then issue the settings mutation intended for A. The mutation succeeds against B. The probe reproduces the backend interleaving; it does not force an HTTP race through a running Clerk session.

This is wrong-workspace behavior between workspaces the user owns. This audit did not demonstrate access to another user's workspace. Existing record IDs will often cause a safe rejection, but settings and create operations need no existing record ID.

**Recommendation:** pass an explicit workspace ID through the whole operation and verify membership for that ID inside the same Convex query/mutation that accesses data. Treat active workspace as a navigation preference. If retaining active-workspace semantics, atomically reject when it differs from the request's expected workspace. Apply the same scope discipline across multi-stage actions and server rendering.

**Acceptance:** switching accounts between request validation and execution either preserves the original authorized scope or returns a conflict; it never silently redirects an operation.

### 3. P2 — The global queue has head-of-line blocking across channels

**Evidence:** [delivery.ts:294](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:294), [delivery.ts:318](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:318).

The pump reads the earliest 100 due jobs globally. It skips jobs whose channel lane is occupied, but does not continue past that fixed page to find work for other channels. It can leave global concurrency unused while eligible work waits outside the page.

**Reproduced:** the first 100 due jobs belong to an occupied channel; job 101 belongs to an idle channel. The pump starts zero jobs and leaves job 101 pending. Under a sustained backlog, one workspace can materially delay another. This is a fairness/latency defect; it does not imply permanent starvation in every workload.

**Recommendation:** schedule ready channel lanes fairly and claim the earliest eligible job within each lane. An incremental bounded scan with continuation can be an interim fix, but must account for dependency-blocked jobs and avoid an unbounded transaction. Keep the existing per-channel and global concurrency limits.

**Acceptance:** an occupied channel with a large backlog does not prevent another channel from filling an available delivery slot.

### 4. P2 — Stale draft saves silently overwrite newer edits

**Evidence:** [automations.ts:45](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:45), [automations.ts:76](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:76), [automations.ts:331](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:331), [editor.tsx:497](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:497).

Save replaces the draft from the supplied document without checking an expected version. `updatedAt` is output metadata, not a conflict token. The editor serializes its own autosaves, but separate tabs are independent writers.

**Reproduced:** two tabs begin from the same snapshot. Tab A changes the DM and saves. Tab B renames the automation using its original full snapshot and saves. The original DM overwrites tab A's newer content without a conflict.

**Recommendation:** maintain an integer draft version, require `expectedVersion` for updates/publication, and compare it atomically in Convex. Return a conflict that preserves local edits and allows reload/reconciliation. Use narrow commands for library metadata where full-document replacement is unnecessary. A collaborative editing framework is not required.

**Acceptance:** a stale save cannot silently overwrite a newer committed draft, including when both writers use the same identity.

### 5. P2 — Profile enrichment blocks durable ingestion of incoming messages

**Evidence:** [integrations.ts:251](/home/seif/dev/AppsClone/ManyChatClone/convex/integrations.ts:251), [integrations.ts:300](/home/seif/dev/AppsClone/ManyChatClone/convex/integrations.ts:300), [meta.ts:43](/home/seif/dev/AppsClone/ManyChatClone/lib/meta.ts:43), [webhook/route.ts:22](/home/seif/dev/AppsClone/ManyChatClone/app/api/meta/webhook/route.ts:22).

For messaging events needing a profile, the webhook action performs sequential Meta requests before committing those events through `delivery.interact`. The Next.js webhook response waits for the action. Comment events are ingested earlier; this finding concerns incoming messaging events.

**Reproduced:** hold the mocked profile request open for a valid signed message. No messaging event has been committed while the provider request is blocked. Release the mock and the event is then committed.

Each profile fetch has a 20-second timeout, but a batch performs multiple requests serially. A slow optional read therefore delays acknowledgment and persistence of the entire remaining message batch. A request timeout or interrupted action can force provider replay before ingestion completes.

**Recommendation:** durably store validated incoming messages first, then schedule enrichment and processing. If names must be available before preparing a reply, represent that ordering explicitly in the durable processing state. Keep processing idempotent so provider replay remains safe.

**Acceptance:** a slow or unavailable profile API cannot prevent durable receipt of a valid messaging event, and reply preparation still respects the product's name-enrichment requirement.

### 6. P2 — The generic API layer weakens contracts while adding maintenance work

**Evidence:** [api.ts:34](/home/seif/dev/AppsClone/ManyChatClone/convex/api.ts:34), [api.ts:55](/home/seif/dev/AppsClone/ManyChatClone/convex/api.ts:55), [backend-contracts.ts:44](/home/seif/dev/AppsClone/ManyChatClone/lib/backend-contracts.ts:44), [shared.tsx:4](/home/seif/dev/AppsClone/ManyChatClone/components/shared.tsx:4), [schema.ts:7](/home/seif/dev/AppsClone/ManyChatClone/convex/schema.ts:7).

The request path combines HTTP resource/method, string operation names, query flags, `body.action` or `intent`, a generic Convex entry point, and central read/write dispatchers. Validators accept broad records and many persisted domain payloads use `v.any()`. Handwritten result maps describe several possible return shapes per resource. Frontend `api<T>` trusts the caller's selected type and does not connect it to the URL, method, or payload.

Authentication and business validation still exist; this is not a claim that every input is unvalidated. The problem is that the abstraction loses the relationship between an operation and its exact request/response. Typecheck can pass despite a mismatched client assumption.

**Recommendation:** retain Next.js where it provides a useful web boundary, but delegate to explicit typed Convex operations such as save draft, publish, pause, list, and detail. Give each operation a concrete input and result. Introduce versioned validators for stable persisted payloads, retaining flexible historical snapshots only where needed. Centralize error handling without centralizing every business operation. REST resource URLs and explicit command endpoints are both acceptable; endpoint spelling is secondary to a precise contract.

### 7. P2 — Generic storage operations implicitly invoke workflow orchestration

**Evidence:** [store.ts:129](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:129), [store.ts:139](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:139), [store.ts:156](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:156), [trigger_runtime.ts:406](/home/seif/dev/AppsClone/ManyChatClone/convex/trigger_runtime.ts:406).

`Store.put`, `insert`, `patch`, and `remove` can scan live automations and schedule trigger processing. `patch` and `remove` infer the table from the row's field names. The store also carries mutable event-chain/origin/suppression state. Consequently, a database-looking operation may schedule further workflows, and infrastructure depends directly on the automation runtime.

This increases the reasoning burden for imports, merges, deletes, bulk operations, and future maintenance. Bounds on recursion help, but do not make the side effects visible at the call site.

**Recommendation:** expose explicit domain operations for contact field changes, tag changes, and sequence subscriptions. They should make event production visible and share a small persistence-only store if one remains useful. If hooks remain, pass an explicit table and typed before/after documents instead of inferring their identity from shape. Keep event enqueueing in the same transaction where atomicity is needed; no external event platform is necessary.

### 8. P2 — Editor responsibilities and runtime semantics are spread too widely

**Evidence:** [editor.tsx:97](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:97), [editor.tsx:138](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:138), [editor.tsx:414](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:414), [conversation-preview.tsx:269](/home/seif/dev/AppsClone/ManyChatClone/components/conversation-preview.tsx:269), [conversation.ts:187](/home/seif/dev/AppsClone/ManyChatClone/convex/conversation.ts:187).

The 2,403-line editor combines draft history, recovery, autosave, explicit save/publication, provider media pagination, local simulation, trigger editing, revision inspection, and substantial rendering. File length is supporting evidence; the concern is the number of independently changing responsibilities and interacting effects.

The preview and backend share several pure helpers, which is good, but each separately implements substantial step interpretation, including actions and start-another-automation behavior. This creates a future drift risk. This audit did not establish that all preview outcomes currently disagree with runtime.

**Recommendation:** extract cohesive draft-persistence, publication, media-pagination, and preview responsibilities, leaving the editor as composition. Consolidate pure step decisions used by preview/runtime, while keeping simulation effects and real database/provider effects separate. Avoid replacing the editor with a new framework or building a universal workflow engine.

## YAGNI and simplification decisions

- **Keep:** uncertain-send review, deduplication, publication snapshots, membership checks, provider capability guards, and isolated test infrastructure. These solve demonstrated requirements.
- **Simplify:** the string dispatcher and manually reconstructed API contracts; database helpers with implicit workflow behavior; duplicate snapshot-selection logic such as `liveAutomation`, `currentFlow`, and inline equivalents.
- **Review carefully:** [data-cache.tsx:18](/home/seif/dev/AppsClone/ManyChatClone/components/data-cache.tsx:18) adds freshness, in-flight, and version maps around SWR. Some behavior is covered by meaningful race tests, so deleting it outright would be careless. First retain those tests, then determine which responsibilities SWR can own directly. Keep explicit cross-resource invalidation where it expresses actual product dependencies.
- **Choose one current representation:** automation legacy text/keyword fields coexist with graph/message-node/entry-trigger representations. Preserve historical input compatibility at a conversion boundary, then use a canonical versioned runtime document. Do not perpetuate every historical shape across the editor, preview, and runtime indefinitely.
- **Retire compatibility with evidence:** legacy password authentication and workspace OAuth paths are still wired into routes and tests. They are not proven dead code. Define migration completion and removal criteria rather than deleting them during a general cleanup.
- **Avoid adding:** microservices, an event bus, a second runtime datastore, a dependency-injection container, a universal repository layer, collaborative-editing infrastructure, or new feature work as a substitute for correcting these issues.

## Additional observations

Several exact-report paths read retained collections and fail once they exceed 10,000 records. Examples include readiness, contact count, per-flow metrics, and library metrics. The existing reporting tests explicitly document some of these limits. Cursor browsing is an improvement, but does not make those totals scalable. Prefer incrementally maintained counters/aggregates and indexed bounded queries. Separate this reporting work from the urgent stop-control correction.

No tracked CI workflow or lint configuration was found in the reviewed checkout. Automated test/type/build gates and a small set of correctness-oriented lint rules would help keep the codebase clean. Formatting alone cannot enforce hook dependencies or architecture boundaries.

## Verification and reproduction

- `npm test`: passed — 81 Node tests and 182 Vitest tests, 263 total.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `npm run smoke`: passed against an isolated production Next.js server and disposable local Convex backend, with fixture credentials and delivery disabled. This exercises legacy auth; it is not proof of a live Clerk or Meta integration.
- Five additional characterization probes passed, reproducing findings 1–5. These probes use isolated `convex-test` storage and mocked network calls. The workspace probe demonstrates the exact backend ordering behind the race, not a captured HTTP concurrency trace.

Run the retained probes from the repository root:

```bash
npx vitest run --config docs/audits/2026-11-16/vitest.config.mjs
```

See [reproductions.test.mjs](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-16/reproductions.test.mjs) and [the audit test configuration](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-16/vitest.config.mjs). They intentionally assert the observed defective behavior; passing is evidence of reproduction, not evidence that these behaviors are acceptable. They are excluded from the ordinary test suite. Replace them with desired-behavior regression tests as fixes land.

Browser UI smoke, opt-in live Clerk checks, load testing, restore drills, and real Meta delivery were not run. No application logic was changed. Build-generated changes to `next-env.d.ts` were restored; only this audit and its reproduction files were retained.

## Recommended sequence

1. Make pause/disable/disconnect independent of history size and bind workspace scope atomically.
2. Correct cross-channel queue fairness, add draft conflict detection, and persist messaging ingress before enrichment.
3. Replace the most frequently changed generic API branches with explicit typed operations; strengthen stable payload validators incrementally.
4. Make contact-domain side effects explicit, split editor responsibilities, and consolidate shared pure execution decisions.
5. Address exact reporting limits and remove compatibility paths only after their migration criteria are met.

The recommended investment is a bounded hardening and simplification pass while preserving the existing architecture and delivery safeguards.
