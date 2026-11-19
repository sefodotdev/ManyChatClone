# Phase 1 implementation results

Goal: strengthen the shared interface system while preserving the approved Automation library and canvas. Phase 1 resolves F1, F2 and F3. Delivery activity, Contacts hierarchy and the remaining page migrations are deferred.

## Application changes

| Finding | Change | Ownership |
| --- | --- | --- |
| F1 | The mobile sidebar is a full-height overlay with an independent close button, scrim, focus containment, main-content inertness and focus restoration after closing. It handles the actual notice/header stack without a fixed offset. | `components/studio.tsx`, `components/app-header.tsx`, `components/editor.tsx`, `app/styles/frame.css` |
| F1 | The existing guarded document click handler owns route-link dismissal. Declining the unsaved-draft confirmation preserves the drawer, URL and editor value. Current-route links dismiss the drawer. Nested native dialogs handle Escape first. | `components/studio.tsx` |
| F2 | Ordinary mobile/coarse-pointer icon/text controls and checkbox labels, shared modal close controls and reconnect controls use the existing44px token. Visible icon sizes and desktop density remain. Editor geometry is excluded from the ordinary-control selectors. | `app/styles/frame.css` |
| F3 | Home and Account settings share the same status badge and presentation helper. Missing/unknown health is Not checked; a successful identity check is Check passed. Saved authorization, check results and reason-specific reconnect instructions are separate facts. Sending availability remains owned by ReadinessSummary. | `lib/account-status.ts`, `components/account-status-badge.tsx`, `components/home.tsx`, `components/channels.tsx`, `components/reconnect-banner.tsx` |
| Reference prerequisite | A menu resize handler no longer passes a non-Node target to Node.contains. Resizing closes the menu without a runtime exception. | `components/editor-overflow.tsx` |
| Foundations | The modal backdrop and field-label size use visually equivalent aliases. DESIGN.md documents typography, touch sizing, focus/dismissal, feedback, layering and account-status facts. Existing PageHeading, Modal and Select remain. | `app/styles/base.css`, `DESIGN.md` |

There are no new dependencies, backend behavior changes, readiness calculations, network checks or connection-record mutations. The existing palette, InterVariable, control density and specialized editor CSS remain.

## Before and after evidence

The [archived critique](../critique/critique-and-plan.md) and [sanitized manifest](../critique/manifest.json) preserve the original assessment independently of temporary storage. These contain fabricated local fixtures, not customer records.

The [fresh before report](before/report.json) records15 reference states captured before UI edits. Its final no-page-errors assertion failed on the pre-existing menu resize exception. All15 captures were produced; the failed behavioral result is preserved rather than relabelled as a pass. Earlier capture-helper attempts also exposed the native-dialog role of the mobile inspector; the completed set uses its real edit path.

The [after capture report](visual-capture-report.json) retains the separate visual batch and its then-failing route check. Subsequent corrections only changed event/focus behavior. The [passing final behavior report](behavior-report.json) proves the final implementation and cleanup. Final shared-browser captures corroborate the resulting drawer, row menu, canvas, preview and local match action.

| Reference state | Result |
| --- | --- |
| Desktop library list/grid | Zero changed decoded RGBA pixels in the protected main-content captures. Modification-time cells are masked. |
| Desktop canvas inspector/preview | Zero changed pixels and unchanged image dimensions. |
| Mobile native inspector | Zero changed pixels and unchanged image dimensions. |
| Mobile list/no-banner library | Header toggle expands from34px to44px. Its icon stays the same size and the module label moves10px. The no-banner difference is906 pixels, restricted to that header area. |
| Mobile grid | A residual17-pixel edge difference occurs at the folder-row border. The screenshot dimensions and remaining pixels match. This is not reported as pixel equality. |
| Mobile preview with notice | The shortened, reason-specific reconnect copy reduces the notice by18px; the larger action adds4px. The editor gains14px of available height. No specialized preview layout rule changed. |
| Menus | The corrected after capture avoids scrolling after opening because scrolling dismisses menus. Framing differs from before, so no pixel-equality claim is made. Pointer activation was checked in the shared browser; keyboard/touch/dismissal and viewport checks passed the library journey. |
| Mobile drawer | Its deliberate new overlay geometry, reachable close control and scrim differ from the defective baseline. Banner-present and banner-absent dismissal are verified. |

See [comparison.json](comparison.json), [before screenshots](before/), [after screenshots](after/), and [final shared-browser captures](after/shared-browser/). The [evidence viewer](evidence.html) compares selected captures. [manifest.json](manifest.json) records image checksums and final application-source hashes.

The visual review used two batched after-capture passes. Targeted behavioral proofs then verified the focus and route-guard corrections. No further visual polishing or page redesign followed.

## Checks and results

| Check | Result | Evidence |
| --- | --- | --- |
| `npm test` | Passed.83 Node tests and267 Vitest tests, including14 rendered account-status cases. | [tests.log](checks/tests.log) |
| `npm run typecheck` | Passed, exit0. | [typecheck.log](checks/typecheck.log) |
| Isolated production build | Passed, exit0. Built with NEXT_VALIDATION_BUILD=true, DELIVERY_MODE=disabled, APP_ENVIRONMENT=test and ALLOW_DEVELOPMENT_DELIVERY=false. | [build.log](checks/build.log) |
| Post-build `npm run smoke` | Passed, exit0. Protected API, isolation, persistence, CSRF and delivery gates. | [api-smoke.log](checks/api-smoke.log) |
| Phase1 focused browser proof | Passed. Drawer behavior, focus, targets, required width matrix, status agreement and declined unsaved-draft navigation. | [behavior-report.json](behavior-report.json) |
| `npm run test:library` | Passed with an explicit child exit0 and no signal. Dropdowns, keyboard/touch, list/grid, thumbnails, menus, filtering, sorting, selection, folder operations and persistence. | [library.log](checks/library.log), [library-exit.json](checks/library-exit.json) |
| `npm run test:ui` | Passed with an explicit child exit0 and no signal. Canvas gestures/persistence, publication guards, preview isolation, recovery/history, keyboard dialogs and synthesized touch paths. | [ui.log](checks/ui.log), [ui-exit.json](checks/ui-exit.json) |
| Scoped ESLint | Passed. | [lint.log](checks/lint.log) |
| Impeccable detector on components | Exit0; no findings. This is not a complete accessibility audit. | [detector.json](checks/detector.json) |
| Prettier and `git diff --check` | Passed for changed application/helper files. | Recorded in the task run. |

The focused proof uses the real production Next build and disposable local Convex. It checks authenticated scope, anonymous401, disabled delivery in the test environment and zero accepted sends before driving. It uses actual UI controls, with external browser requests blocked. The editor failure case deliberately aborts autosave at the request boundary, declines the real confirmation, and independently reads the original persisted name. It finishes with zero jobs, attempts, runs and accepted sends. Cleanup confirms serverStopped, backendScratchRemoved and envFilesUnchanged.

The required layout widths320/390,761/768/820,1024 and1280 were exercised for library/Settings page fit. Drawer focus and dismissal were driven with and without the notice at390px; the broader reconnect journey also covers320px editor fit. Mobile shared-browser pointer activation and normal-motion presentation were inspected. The scripted proof uses reduced-motion emulation; the broader UI/library journeys include synthesized Chromium touch behavior.

The shared-browser local Test automation action produced “Matched. This comment would start the automation.” It is a client-only simulation. A final readiness read still reported delivery disabled in test and zero accepted sends. All owned tabs were closed.

## Harness repairs, separate from application changes

These changes repair prerequisites or input selection without changing application behavior to satisfy tests.

- UI/library legacy greeting assertions now expect Welcome.
- The library first-save listener follows `/api/rpc/saveDraft` and its document shape.
- Artifact output uses a fresh UI_ARTIFACT_DIR; the default library destination no longer overwrites a historical audit directory.
- Lower mobile controls are scrolled into view before visibility assertions. The44px requirement is unchanged. A0.99 intersection ratio permits less than half a CSS pixel of scroll rounding on a44px control; document-overflow assertions remain strict.
- The touch selector matches the CSS-visible status trigger while Radix temporarily removes background controls from the accessibility tree. Hidden retained route copies are excluded.
- The grid-menu check separates scrolling/focus from keyboard activation, so its own scroll does not dismiss the menu.
- Local-test labels, sample-name labels, matching-result text and reason-specific reconnect text follow the current UI.
- The shared dialog locator selects accessible native dialogs, so the new navigation-dialog role does not make Help assertions ambiguous.
- Initial node-action checks use the existing keyboard-focus path. The dense composer fixture selects its visible heading rather than a center point intercepted by an edge hit area.
- A pending first-save listener has a rejection handler so cleanup cannot replace an earlier assertion failure with an unhandled listener rejection. The original promise is still awaited for its assertion.

One earlier broad run overlapped a validation rebuild and was discarded. All accepted final runs use the stable final build. One early unhandled-listener failure left an owned Next/backend pair; cleanup matched its exact fixture origin and backend port, stopped those exact PIDs, and removed only its scratch directory. Final focused proof cleanup and the final process audit are recorded independently.

## Risks and unverified states

- Live Clerk account discovery, real Meta authorization/subscriptions, provider readiness and delivery acceptance were not performed. The legacy fixture and rendered tests do not certify those integrations.
- Physical Safari/iOS and Android input were not tested. Chromium viewport and synthesized-touch results are stated separately.
- Specialized node, inspector and preview control geometry was regression-tested and preserved. The new ordinary-control target rule does not claim every specialized control is44px.
- A dense pre-existing graph fixture has an edge interaction hit area crossing a node-card center. The UI helper uses the visible heading to select it. This phase leaves the approved canvas hit-area geometry unchanged.
- Menu before/after framing differs because the capture method was corrected. Those images are visually reviewed; they are not a pixel-equality certificate.
- No Delivery activity redesign, Contacts hierarchy migration, F7 metadata fix or broad feedback-component migration is included.

## Changed files and next phase

Application files are listed in the ownership table. New reusable presentation is limited to `lib/account-status.ts` and `components/account-status-badge.tsx`; its rendered tests are in `client-tests/account-status.test.tsx`.

Verification adds `scripts/foundations-smoke.mjs`, `scripts/foundations-check.mjs` and `scripts/compare-foundations.mjs`; repairs `scripts/ui-smoke.mjs`, `scripts/library-smoke.mjs` and `scripts/reconnect-banner-check.mjs`; and updates the existing verification skill/maps with the shared-foundations journey. DESIGN.md and this audit directory contain the contract and evidence.

The pre-existing AGENTS.md edit and unrelated .agents content were preserved. The build-generated next-env.d.ts change was restored. No dependencies, merge or deployment were introduced. Changes remain local and uncommitted.

The recommended next phase is Delivery activity as the representative screen. Reuse these foundations for filter grouping, contextual async states and mobile outcome hierarchy, then validate that screen before migrating Contacts or other pages.

Fix Root Causes moved dismissal to the existing guarded navigation decision and removed the stale offset. Laziness Protocol kept one status presenter and visually equivalent aliases. Test Behavior, Not Implementation kept UI outcomes and independent persisted reads as assertions. Prove It Works required actual browser evidence and clean runtime teardown. Sequence work into verifiable units kept the reference baseline ahead of implementation and separated the representative-screen migration.

The specialist and parent used the inherited session model. No cross-vendor review was requested or performed. The decision trail is in [decisions.tsv](decisions.tsv); its evidence was checked against this task's tool results. No unrelated session history was accessed.
