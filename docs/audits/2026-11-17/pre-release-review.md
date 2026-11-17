# Independent pre-release review — 17 November 2026

## Scope and decision

Reviewed the actual root checkout on `main`, based on HEAD `a57b1ff1715ae9842666d051e56d013ffc1fd09d`, including tracked modifications and every untracked implementation, test, configuration, tooling, and audit file. No branch/worktree, agent/delegate, commit, push, hosted deployment, production configuration change, or real message was used. User-owned `AGENTS.md` is preserved.

**Cross-review finding R9 is corrected and freshly verified.** The earlier readiness statement missed this historical-event regression; the follow-up now passes 336 ordinary tests, typecheck, production build, isolated API smoke, lint, validator drift, and both dedicated probe configurations. The prior capacity/UI evidence is separately labeled below and was not rerun for this narrow predicate correction. The independent review found and corrected the findings below, including two P1 stop/dispatch defects. This supports proceeding to release review; live Clerk/Meta configuration, actual deployment data/schema validation, and production rollout conditions remain unverified. No release action is authorized or performed here. The handoff's green results were treated as historical claims, not current evidence.

Read the complete historical engineering audit, all five converted probes and their dedicated configuration, and the complete resolution document. Reviewed the installed Next.js route-handler and asynchronous-header guides before evaluating the web boundary. Used the Context7 and React review skills; checked current Convex transaction/read-bound documentation through Context7. Sources: [Convex transactions](https://docs.convex.dev/functions/mutation-functions), [bounded reads](https://docs.convex.dev/database/writing-data), and the installed [Next.js route guide](/home/seif/dev/AppsClone/ManyChatClone/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md).

## Findings and local fixes

### R1 — P1: Old scheduled trigger work bypassed stop fences after resume

**Scenario:** subscribe a contact to a delayed sequence, pause its automation (or disable/disconnect its channel), immediately resume/reconnect, then execute the old sequence continuation. It enqueued a new delivery after the stop, so the job's creation-time fence did not cover it. All three control variants failed the new regression before the fix. Queued contact-change events and date timers had the same current-state-only authorization pattern.

**Evidence/fix:** [triggers.ts:17](/home/seif/dev/AppsClone/ManyChatClone/convex/triggers.ts:17), [trigger_runtime.ts:361](/home/seif/dev/AppsClone/ManyChatClone/convex/trigger_runtime.ts:361), [stop_controls.ts:116](/home/seif/dev/AppsClone/ManyChatClone/convex/stop_controls.ts:116). Sequence steps now check their durable source against the automation/channel fences. Contact events capture per-flow stop generations; historical events without a generation fail closed after a stop. Date timers capture a generation and renewed scheduling replaces old tokens after resume. Generations distinguish repeated stops and fresh work even within one wall-clock millisecond. Fence cutoffs also include the newest sequence/date sources through bounded index reads. Proactive flow starts check the channel stop epoch before executing effects.

**Regressions:** [audit-hardening.test.ts:675](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/audit-hardening.test.ts:675), queued contact-event and date-token tests in the same file. Tests verify old work remains stopped, fresh contact events work, and explicit future-date rescheduling receives a new token. Existing smart-delay, dispatched-request, watchdog, and uncertainty tests remain required. Provider requests already in flight retain their original uncertainty semantics.

**Related P2 availability regression, also fixed:** a fresh reply after resume could create a new smart delay in an older conversation, but the callback rejected it using the conversation's original creation time. This was reproduced before the fix. New smart delays now capture their own stop generation; historical waits retain conservative creation-time compatibility. The new [fresh-reply regression](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/backend.test.ts:2918) passes alongside existing delay/paused-callback tests. See [conversation.ts:365](/home/seif/dev/AppsClone/ManyChatClone/convex/conversation.ts:365), [validators.ts:129](/home/seif/dev/AppsClone/ManyChatClone/convex/validators.ts:129), and [delivery.ts:23](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:23).

### R9 — P2: Historical contact events were rejected without an applicable stop

The [independent cross-review](cross-review.md) correctly found a regression in R1. An event without `stopEpochs` uses an unknown creation-time sentinel of `0`. With neither applicable fence present, [stoppedBefore](/home/seif/dev/AppsClone/ManyChatClone/convex/stop_controls.ts:146) compared it with a manufactured zero cutoff and rejected it (`0 <= 0`). `contactChanged` had already committed the dedup marker, so normal replay could not recover the missed workflow effects. The prior 329-test pass and readiness statement did not cover this case.

The correction requires an actual applicable flow or channel fence before the creation-time comparison. It preserves rejection after a real stop, including pause/resume and disable/enable/resume, while allowing historical events in unfenced scopes. Unrelated fences cannot suppress the event. Captured generations and all other review fixes remain intact.

Fresh pre-fix evidence: the retained cross-review probe reproduced **one failure and one passing generation-bearing control**. Seven new [ordinary-suite cases](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/audit-hardening.test.ts:786) reproduced three failures (no fence, unrelated flow fence, unrelated channel fence) and four passing controls before the correction. After correction, all seven and the existing queued-contact-event regression pass; invoking each event twice still creates at most one delivery. A real zero-cutoff fence is also tested, so the correction tests fence existence rather than assuming every zero cutoff is absent.

The cross-review report, reproduction assertions, and dedicated configuration are preserved. Typecheck caught one unused `contactEvents` import in the standalone reproduction; only that import was removed, and the final sequence was restarted. No existing dedup markers are deleted and no events or deliveries are automatically replayed. Determining whether an already-consumed event needs recovery requires its actual event/effect history; this task does not infer that recovery from the marker alone.

### R8 — P1: Optional content I/O outlived the delivery authorization check

**Scenario:** hold an AI or dynamic-content request after the action's initial preparation, pause and immediately resume the automation, then release the content response. The action sent to Meta without rechecking the stop fence. Both held-provider regressions failed before the fix with one Meta request instead of zero. Disable/disconnect, reconnect, delivery-gate changes, window expiry, and lease recovery also require a final check after external content preparation.

**Evidence/fix:** [send.ts:62](/home/seif/dev/AppsClone/ManyChatClone/convex/send.ts:62), [delivery.ts:504](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:504), [schema.ts:300](/home/seif/dev/AppsClone/ManyChatClone/convex/schema.ts:300). Initial preparation now reserves a durable execution token. Immediately before Meta, the owning action presents that token and original connection timestamp to the same full authorization/validation routine. It rechecks stop fences, account connection, current operational flags, delivery mode, messaging window, processing attempt, and lease outcome, then confirms dispatch once. It uses the frozen persisted content. Duplicate actions cannot acquire or confirm the token twice, nor can they cancel an already-authorized provider request after a pause. Internal execution tokens are excluded from [public attempt details](/home/seif/dev/AppsClone/ManyChatClone/convex/reads.ts:533).

**Regressions:** [fourteen held-I/O cases](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/backend.test.ts:3184) cover AI/dynamic content crossed with pause, quick pause/resume, disable, disconnect, reconnect, delivery-disabled, and watchdog controls. Another [regression](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/backend.test.ts:797) pauses while a Meta request is already in flight and invokes a duplicate action; it requires exactly one request and preserves the actual accepted outcome. Existing concurrent-send, frozen-content retry, and uncertain-provider tests remain required. The unavoidable authorization-to-network gap and already-running provider requests retain their original uncertainty caveat; no automatic uncertain-send retry was added.

### R2 — P2: The fair pump could reschedule itself forever without ready work

**Scenario:** more than 32 channel lanes contain only future work (or occupied/dependency-blocked work). The pump schedules its next page, then schedules a wrap, then schedules the same pages again at zero delay. The new regression still found another scheduled pump after ten invocations before the fix.

**Evidence/fix:** [delivery.ts:301](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:301). Continuations now carry their own cursor, original round boundary, and wrap state. A pass wraps at most once and terminates; another external wake can start a new pass. The global four-request and per-channel limits remain. Tests also start in the middle of the lane order and require ready work before that cursor to be visited.

**Regression:** [audit-hardening.test.ts:627](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/audit-hardening.test.ts:627).

### R3 — P2: Existing pending dependencies could remain blocked after upgrade

**Scenario:** an existing pending child has indexed `afterJob`, but its parent had already become sent/failed/review/cancelled (or disappeared) before the new dependency resolver was installed. The new pump examines only ready partitions, and no future parent settlement wakes that child. Five new parent-outcome regressions all failed with the child left pending before the fix.

**Evidence/fix:** [job_dependencies.ts:5](/home/seif/dev/AppsClone/ManyChatClone/convex/job_dependencies.ts:5), [delivery.ts:309](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:309), [schema.ts:109](/home/seif/dev/AppsClone/ManyChatClone/convex/schema.ts:109). The first pump atomically schedules a one-time indexed reconciliation, in pages of at most eight blocked jobs with a byte limit. Confirmed-sent parents release dependents; failed, review, cancelled, and missing parents cancel them. It never retries a review/uncertain parent. Current settlement remains transactional and bounded. Legacy normalization cancellations also wake their descendants. Application migration continues to quarantine pending/processing imports, pause sequence memberships, and cancel date timers; these safeguards are preserved.

**Regression:** [audit-hardening.test.ts:384](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/audit-hardening.test.ts:384).

### R4 — P2: Legacy adapter silently mapped unknown commands to real mutations

**Scenario:** `POST /api/channels` with a valid channel ID and `action: "typo"` became `setChannelEnabled(..., false)`, disabling the account instead of rejecting the command. Similar fallback branches could create a workspace, move an automation, change a contact tag, or resolve a delivery for an unrecognized action.

**Evidence/fix:** [operation-adapter.ts:109](/home/seif/dev/AppsClone/ManyChatClone/lib/operation-adapter.ts:109). The compatibility adapter now rejects unknown command/intent values with HTTP 400 before invoking a concrete operation. Legitimate actionless contact-tag and evidence-resolution payloads remain supported.

**Regressions:** six no-mutation adapter tests in [operation-adapter.test.ts](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/operation-adapter.test.ts), plus production API smoke verifies the connected channel remains enabled after an invalid command.

### R5 — P2: Activity-log URLs returned deliveries

**Scenario:** the typed browser helper emits `/api/operations?view=logs`; the REST adapter forwarded only `logs`, dropping `view`. The concrete operation therefore selected deliveries and returned no audit log rows.

**Evidence/fix:** [operation-adapter.ts:75](/home/seif/dev/AppsClone/ManyChatClone/lib/operation-adapter.ts:75). The adapter explicitly converts the supported legacy `view=logs` selector into the concrete `logs: "1"` input and preserves its action filter.

**Regressions:** adapter test and an API smoke request which exports fixture contacts, then requires its `contacts.export` audit entry via the browser's actual log URL.

The same contract sweep also found an unused [currentWorkspace GET mapping](/home/seif/dev/AppsClone/ManyChatClone/lib/operation-client.ts:10) to the identity-catalog URL, whose response has a different shape. That mapping was removed: imperative selection reads use the concrete RPC, do not invalidate read caches, and SWR hooks reject unsupported navigation descriptors at typecheck. A browser-cache regression and production API selection assertion verify the corrected path.

### R6 — P2: A legacy link-only edit failed to change canonical delivery content

**Scenario:** save a text-only automation, then change only its legacy `link` while returning unchanged canonical message nodes. The saved projection showed the new link, but its private-message block retained the old content. The new regression failed with `Original` instead of the expected text plus destination URL.

**Evidence/fix:** [automations.ts:139](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:139). Compatibility conversion now considers both DM and link changes when the supplied nodes are unchanged. Authoritative node edits remain authoritative; immutable published content is retained.

**Regression:** [audit-hardening.test.ts:237](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/audit-hardening.test.ts:237).

### R7 — P2: Row-count bounds did not also bound historical payload bytes

**Scenario:** 64 historical job payloads containing 350,000 text bytes represent more than 22 MB before related reads/writes. Reading all 64 in one transaction can exceed the backend's byte budget even though the row count is fixed. The same concern applies to dependency cleanup, lane candidates, automation cleanup, and reporting backfill.

**Evidence/fix:** [store.ts:20](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:20), [stop_controls.ts:98](/home/seif/dev/AppsClone/ManyChatClone/convex/stop_controls.ts:98), [reporting.ts:139](/home/seif/dev/AppsClone/ManyChatClone/convex/reporting.ts:139), [job_dependencies.ts:77](/home/seif/dev/AppsClone/ManyChatClone/convex/job_dependencies.ts:77), and [delivery.ts:331](/home/seif/dev/AppsClone/ManyChatClone/convex/delivery.ts:331). Non-paginated cleanup now stops on a conservative serialized-byte estimate as well as row count; cursor backfills set maximum bytes/rows explicitly. The pump bounds candidate and legacy-parent bytes and carries progress into its next finite page. A focused large-parent/small-child regression verifies the latter bound. Offline migration/export cursor pages also cap bytes. One oversized row is still bounded by Convex's document-size limit; no global read cap was raised.

**Verification:** the capacity script now includes a genuine wide pending queue, pause, and a full second job reconciliation requiring extra byte-split pages. The settled final run passed, including complete cancellation of all 64 wide pending jobs. The first expanded attempt reached all original 10,001-row assertions, then hit the disposable backend's 4 MiB/s write limit while seeding the wide fixture. A concurrent second attempt timed out in fixture seeding (one-second mutation limit). Those attempts are not claimed as wide-queue passes. Inspection also established that application migration quarantines pending fixture rows into review, so that seeder cannot demonstrate a pending-queue stop. The settled harness instead imports fixture JSON Lines directly into its asserted disposable loopback target through the required CLI wrapper and verifies that a wide row is actually pending before pausing. It keeps application migration's quarantine safeguards unchanged. A later wide-fixture attempt reached the exact-count assertions but encountered another confirmed local write-quota rejection after import. The harness now allows the import budget to recover, gives bounded cleanup its own interval, and retries only the idempotent reporting backfill on that explicit quota error, with a finite retry limit. Delivery and uncertain mutations are never retried.

A later fixture-only attempt also rejected the original non-UUID automation ID at pause validation. The fixture now uses a valid UUID. The first corrected genuine-wide run passed all original exact-count assertions and the wide pending pause/reconciliation. The final settled rerun additionally checks that every wide job finishes cancelled through the byte-bounded offline reader. These fixture corrections do not weaken application validators or migration quarantine.

## Coverage across all requested audit areas

| Area | Review and verification focus |
| --- | --- |
| Stop controls | Indexed pending cleanup, completed histories, large pending queues, durable fences, resume/reconnect, trigger generations, delayed sessions, content I/O, in-flight completion and watchdog behavior; R1/R7/R8 fixed. |
| Workspace binding | Concrete workspace argument and membership checks, request-scoped SSR descriptors and data, REST/RPC, legacy sessions/OAuth pending records, account discovery ownership, one channel per workspace, media membership revocation after external I/O. Existing public-operation and held-I/O regressions retained. |
| Scheduling/delivery | Lane seeking, cursor wrap, global/per-channel limits, dependencies and historical migration, immutable queued payloads, dynamic-content freezing, dispatch attempt tokens, uncertain-send review and environment/provider gates; R2/R3/R7/R8 fixed. |
| Draft concurrency | Save/publish/restore/rename/move version checks in the transaction; folder cascades advance tokens; autosave/publication serialization, recovery token acceptance/discard, conflict and local-content preservation. All callers migrated to typed commands. |
| Messaging ingress | Raw-signature check, durable receipt before optional profile I/O, enrichment before processing, per-channel ordered claims, replay deduplication, token-fenced lease recovery and atomic event/job completion. No public internal dispatcher or provider token exposed. |
| Public contracts | Concrete public query/mutation/action validators and generated references; generic dispatchers internal only; typed frontend registry; RPC rejects client workspace/credential fields; historical job/session branches and malformed current payload rejection. R4/R5 fixed; negative type tests retained. |
| Domain events | Explicit contact/tag/sequence methods, transactionally scheduled events, recursion chains, merge transfers and silent migration persistence; Store has no shape-inferred workflow hooks. Stop generations added at the explicit event source. |
| Editor cohesion | Persistence/publication/media/preview modules, stale media-response fencing, undo/recovery ownership, shared pure condition/randomizer/field decisions and publication target selection. Real effects remain backend-owned. |
| Canonical document/cache/compatibility | Current document conversion and immutable publication selection, historical text boundary, SWR generation invalidation/race tests, workspace-isolated caches, legacy auth/OAuth consumers and evidence-based retirement criteria; R6 fixed. |
| Reporting/CI/lint | Atomic contribution ledger and exact counters, repeat/interleaved reconciliation and unique contacts, bounded cursor browsing and CSV source reads, 128-row fallback with explicit reconciliation error, validator drift checks and correctness/hooks/architecture lint gates. R7 fixed. CI is inspected; no hosted CI execution is claimed. |

The entire resulting source diff was inspected, including the new public-operation registry/adapters, generated validator tooling and generated schema contracts, editor modules, capacity/UI fixtures, CI/lint configuration, negative type tests, and all modified/new tests. The dependency lockfile was structurally compared with HEAD: 126 added package records, all from `registry.npmjs.org`, all with integrity values, and none with install scripts. Installed top-level versions also match (`npm ls --depth=0` succeeds). Runtime is Node 24.14.0; installed Next.js is 16.4.5, Convex 1.49.0, React 19.3.1, Vitest 5.1.0.

## Verification before the cross-review correction

The following broad results describe the earlier reviewed tree. The fresh follow-up results after R9 are recorded separately below.

### Earlier verification results

| Check | Current evidence |
| --- | --- |
| `npm run check:validators` | PASS on settled code. |
| `npm run lint` | PASS on settled code. |
| Dedicated five-probe configuration | **PASS**, five corrected-behavior tests via `npx vitest run --config docs/audits/2026-11-16/vitest.config.mjs`, including after the final dispatch-fence change. |
| Focused new regressions | Confirmed pre-fix failures for delayed sequences (three controls), endless scheduler continuation, five historical dependency outcomes, canonical link-only edits, fresh-reply delay continuation, and both held content providers sending after pause/resume. Post-fix regressions pass, including fourteen content-I/O controls and duplicate in-flight dispatch protection. |
| Settled final `npm test` | **PASS**: 83 Node + 246 Vitest = **329 tests**, 14 Vitest files. Includes all five converted probes and 39 added regressions beyond the handoff. |
| Settled final `npm run typecheck` | **PASS**. |
| Settled final `npm run build` | **PASS**, Next.js 16.4.5 production build. |
| Settled final `npm run smoke`, after build | **PASS**, protected production Next.js server and disposable local Convex storage. Includes REST/RPC workspace isolation, selected-workspace RPC shape, actual activity-log URL/filter, unknown legacy channel-command rejection without mutation, authentication, CSRF, OAuth, publication/revisions/metadata, reports, CSV, and logout. |
| `npm run test:capacity` | **PASS** on settled code: 10,001 contacts + 10,001 completed jobs; exact workspace/channel/contact/readiness/flow/library totals; 318 original pages of at most 64 rows. Also a genuine 64-job pending queue with 350,000 text bytes per job, pause, full byte-split reconciliation, and all 64 jobs confirmed cancelled via the bounded offline reader. |
| `npm run test:ui` | **PASS** on the settled production build: graph dragging/layout persistence, adding/removing nodes, edge deletion/reconnection, publication validation, live/draft separation, preview isolation, autosave/recovery/history, contacts/settings, responsive fit, keyboard dialogs, catalog installation, full-history URL filters and evidence-based review resolution. Browser provider requests are mocked and nonlocal navigation blocked. |
| Shared T3 browser | **PASS**, owned incognito tab through T3 preview tools: fixture login, named draft autosave, reload into its saved URL, interactive local preview with actual message text, zero contacts, zero DM/reply send totals, and delivery disabled in the test environment. No inline error was present. The owned tab was closed and the disposable fixture stopped. |

An initial final-sequence typecheck caught a test-only error: the new adapter regression accessed `logs` directly on the compatibility adapter's broad return union. The assertion was corrected to verify the expected response shape, and the final sequence was restarted. This did not change application behavior.

All local backend harnesses use the official disposable backend, dedicated temporary target files through `scripts/convex-cli.mjs`, fixture credentials, and `APP_ENVIRONMENT=test` / `DELIVERY_MODE=disabled`. No connected production/preview backend or another team's credentials are used. Delivery and provider effects remain mocked or disabled.

## Remaining limitations and release conditions

- These tests do not establish live Clerk JWT/template correctness, Meta grants/subscriptions, provider approval, real message receipt/delivery, or production environment configuration. No production switch or replay of blocked/uncertain jobs is authorized by this review.
- Tightened persisted validators were tested against checked-in historical fixtures and disposable schema pushes. The intended deployment's actual historical data was not inspected or changed. Its schema-validation/reconciliation result remains a deployment-stage condition, not evidence supplied by local wrappers.
- Exact reporting can return its explicit temporary reconciliation error on a large existing deployment until the bounded backfill completes. Its counter ledger adds write/storage cost; no production throughput benchmark is claimed. The definition/tag/sequence collections retain their existing application limits; the capacity evidence concerns retained contacts/jobs and report totals, not unlimited configuration cardinality.
- Legacy password/session and workspace OAuth paths remain supported. No usage or migration evidence justifies retiring them in this task; the original resolution's retirement criteria remain applicable.
- This is a source/fixture/UI pre-release review, not an external penetration test, restore drill on production data, or live infrastructure audit.

## Preservation and final checkout state

`main` remains at `a57b1ff1715ae9842666d051e56d013ffc1fd09d`; all implementation and review fixes remain uncommitted. SHA-256 checks before/after verification confirm `.env.local` and the user-owned `AGENTS.md` are byte-for-byte unchanged. The original engineering audit, converted probes, and dedicated probe configuration were preserved; only the resolution narrative was corrected with fresh evidence. `git diff --check` passes. Temporary fixture backends, production Next.js processes, and the owned browser tab were closed by their harnesses.

## Fresh cross-review follow-up verification

- Independent reproduction: confirmed 1 failure / 1 pass before correction; **2 PASS** after correction through `npx vitest run --config docs/audits/2026-11-17/cross-review.vitest.config.mjs`.
- Ordinary historical-event cases plus existing queued-event regression: **8 PASS** after correction.
- Validator drift and lint: **PASS**.
- Fresh final sequence after the standalone-probe import cleanup: `npm test` **PASS**, 83 Node + 253 Vitest = **336**; `npm run typecheck` **PASS**; `npm run build` **PASS** (Next.js 16.4.5); isolated `npm run smoke` **PASS** after the build, with delivery disabled and disposable fixture credentials/storage.
- Both dedicated probe configurations were rerun after the standalone-probe import cleanup: **2 PASS** for the cross-review reproduction and **5 PASS** for the historical audit regressions.
- The prior capacity, full UI, and shared-browser evidence above was not rerun for this narrow predicate correction; its real-stop paths are covered by the new ordinary tests and the full backend suite.

## Subsequent authorized development deployment — 17 November 2026

After the review, the user requested deployment to Convex development and the existing stable Vercel hostname. At that point the checkout was clean at `7bd7b3379eac656dd2b1488e831bb453d4c77669`, containing the reviewed implementation and R9 correction. The earlier checkout/no-deployment statements above describe the review checkpoint. This deployment did not create a commit or push Git changes.

Convex `seif-kh0304:manychat-clone:dapper-gecko-449` accepted the functions, existing-data schema validation, and 14 new indexes through `node scripts/convex-cli.mjs dev --once --typecheck enable --env-file /tmp/manychat-convex-dev-release.env`. The dedicated target was copied from `.env.convex.local`; the CLI confirmed the exact team/project/development deployment. The reporting bootstrap completed all six tables and `report_state.ready` is true. Thus the actual development target's schema/reconciliation condition is now verified; the reserved production backend was not deployed or inspected.

Vercel deployment `dpl_C8kdPxpHFhSHoKebJGTjCSx8czU7` built successfully with Next.js 16.4.5 and is **READY**. It was staged with `--prod --skip-domain`, verified, and promoted to [the existing stable app](https://manychat-clone-lilac.vercel.app). The production frontend target continues to use the development Convex backend. Inspection of the stable hostname resolves to [this deployment](https://manychat-clone-3hrxsxa3h-seif-khaleds-projects-3ddbd0bd.vercel.app).

**Fresh hosted verification: 11 checks passed before promotion and the same 11 passed on the stable hostname.** These cover sign-in HTML, the protected automation page redirect, unauthorized automation/account/reporting APIs, unknown RPC operations, caller-supplied RPC credentials, RPC origin enforcement, the correct webhook challenge, rejection of an unsigned webhook, and a signed empty webhook reaching Convex successfully. The empty webhook contains no events and cannot initiate a recipient send. The first challenge attempt used empty encrypted values returned by Vercel's environment pull and received 403; the corrected verification harness used existing local server credentials and passed. No remote environment variable was changed.

The bounded Vercel error-log query for this deployment returned zero entries (`--level error --since 10m --limit 20 --no-branch`); this is a limited observation. The existing two jobs remained `sent`, with identical IDs/statuses before and after deployment and webhook checks. Convex settings remain `APP_ENVIRONMENT=development`, `DELIVERY_MODE=live`, `ALLOW_DEVELOPMENT_DELIVERY=true`, preserving the previously authorized opt-in. `.env.local` and `AGENTS.md` checksums are unchanged. No publication, provider consent, connection change, delivery retry/replay, or real message was initiated. Hosted authenticated editing and live Meta delivery were not exercised. Detailed sanitized results are recorded in [deployment-verification.json](deployment-verification.json).
