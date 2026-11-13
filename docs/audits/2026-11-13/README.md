# Codebase and interface audit — 13 November 2026

The app needs consolidation of its layout rules and removal of abandoned presentation code. Its existing functional and authorization safeguards are worth preserving. A rewrite or another UI framework would add cost without addressing the observed defects.

**13 findings: 0 P0, 3 P1, 10 P2, 0 P3.** P1 means fix before release or before exceeding the stated capacity; P2 means a concrete quality or maintenance improvement. No application code was changed, no connections or published automations were changed, and no delivery was initiated.

## Scope and evidence

- Baseline commit: `1e39135`, initially clean working tree; 193 tracked files.
- Repository-wide inventory and TypeScript reference analysis; focused source review across all route families, UI modules, shared styles, auth/account boundaries, Convex reads/writes, delivery, integrations, migration tools, and tests.
- T3 shared Chromium browser: hosted sign-in; authenticated Home, Automation, Manage Accounts, New Account, Instagram account selection, and profile menu. Hosted account inspection was read-only after the user signed in.
- Disposable local Convex + production Next.js build: Home, Automation library, Contacts, General settings, Account settings, Workspace access, Installed templates, Logs, Delivery activity, canvas editor, full-screen message inspector, and phone preview. Fixtures used synthetic accounts, contacts, folders, and draft automations; delivery was disabled.
- Main captures: desktop 1280×800, mobile CSS viewport 390×844. Additional library/settings probes at 320, 768, and 1024px. The tablet defect was reproduced on the hosted app.
- Mobile results are Chromium viewport emulation. T3 resizing changes CSS viewport dimensions, not the user agent or pointer type. Physical-device gestures, mobile Safari keyboard zoom, screen-reader output, production load, and actual Meta authorization/delivery were not tested.
- This is an engineering and UI audit, not a proof that every branch is defect-free. Screenshots show the current selected states; they are not exhaustive visual regression goldens.

The 25 repository screenshots contain synthetic fixture data. Authenticated hosted captures remain in the local browser-artifact directory because they include real account/profile information; their paths are indexed in [hosted-captures.json](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/hosted-captures.json).

## Health rubric

These are inspection scores, not measured performance benchmarks or WCAG certification.

| Dimension | Score | Evidence |
|---|---:|---|
| Accessibility | 2/4 | Labels, focus handling and keyboard support exist; library text contrast fails AA and some controls are cramped. |
| Performance | 2/4 | Query caching and bounded delivery scans exist; screen code is eagerly imported and several reporting reads scan whole workspace collections. |
| Responsive design | 2/4 | Mobile inspector and preview adapt well; tablet CTA overflow, wrapping subnavigation and compressed contact columns remain. |
| Theming/tokens | 2/4 | Shared palette/frame tokens exist; spacing/control-size tokens are incomplete and many values are duplicated. Dark mode is not a requirement of this audit. |
| Implementation integrity | 2/4 | Product-specific automation model and shared renderers are present; abandoned styles, disconnected UI and repeated overrides undermine consistency. |
| **Total** | **10/20** | **Acceptable: significant targeted work remains.** |

**Consistency verdict: fail.** The current implementation does not yet enforce one predictable system for gutters, secondary navigation, page headings and control sizing. Its domain model and functional behavior remain product-specific.

## Findings

### UI-01 · P1 · Tablet Automation page clips its primary action

**Location:** [app/globals.css:5238](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5238), [app/globals.css:5783](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5783), [app/globals.css:5801](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5801).

At a 768px viewport the document is **780px wide**. “New automation” starts at x≈602 and ends at x≈780. Both the 216px primary sidebar and 180px secondary navigation remain visible. After content padding, the heading has only ≈301px of usable width. The heading wraps, while its nonshrinking action overflows the viewport.

**Impact:** the primary action is clipped and the whole document gains horizontal scrolling. This is distinct from intentional table scrolling.

**Fix:** switch the secondary navigation/heading to a compact layout before the remaining content becomes too narrow; allow the heading/action group to wrap deliberately. Preserve desktop navigation and the compact editor toolbar. Do not hide the overflow to conceal the clipped action.

**Acceptance:** no document overflow and the full primary action remains visible at 761, 768, 820, 1024 and 1280px, including long folder names. **UI pass:** `$impeccable adapt`.

![768px Automation overflow with synthetic data](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/screenshots/tablet-overflow.png)

### UI-02 · P1 · Library labels and controls fail normal-text contrast

**Location:** [app/globals.css:5452](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5452), [app/globals.css:5459](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5459), [app/globals.css:5492](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5492).

Computed browser colors confirm 12px library labels on the effective `#f5f5f5` surface. Relative-luminance calculations give:

| Text | Foreground | Contrast |
|---|---|---:|
| Table headings | `#8b8b8b` | 3.13:1 |
| Sort dropdown | `#858585` | 3.38:1 |
| View toggle | `#777777` | 4.11:1 |

**Impact:** these active labels are below WCAG 2.2 SC 1.4.3's 4.5:1 requirement for normal text. They are not disabled controls.

**Fix:** use a tested muted-text token for the actual surface; keep decorative icons separate from essential text. **Acceptance:** measure all default/hover/focus/selected variants after consolidation. **UI pass:** `$impeccable harden`.

### UI-03 · P2 · Mobile subnavigation changes page height between routes

**Location:** [app/globals.css:2539](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:2539), [app/globals.css:5841](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5841).

The old mobile rule sets `flex-wrap: wrap`. The later shared-frame rule adds horizontal scrolling and nonshrinking links but never resets wrapping. At the same requested 390px viewport, Settings navigation is 93px high on General settings and 136px on Account settings. A vertical scrollbar reduces the latter's available width enough to create another row. The content heading moves from y=177 to y=220.

**Impact:** navigation feels unstable; large blocks of vertical space appear before content.

**Fix:** choose one explicit mobile pattern: a single horizontally scrolling row, or a compact section selector. Apply it to Settings, Contacts and Automation while preserving page-specific controls. **Acceptance:** the same Settings navigation consumes the same number of rows regardless of page length. **UI pass:** `$impeccable layout`.

![Mobile Account settings navigation wraps over three rows](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/screenshots/settings-channels-mobile.png)

### UI-04 · P2 · Gutters, headings and control sizes lack one shared contract

**Location:** [app/globals.css:5089](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5089), [app/globals.css:310](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:310), [app/globals.css:906](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:906).

The workspace header uses fixed 44px gutters, while content uses `40px 5.6% 40px 6%`. At 1280px, Home/Activity content begins ≈63px inside its shell while the header begins 44px inside it. At 1024px content switches to 28px while the header remains 44px. The account manager has another content gutter and heading family.

On mobile, workspace section headings are 23px, ordinary account-list headings 25px, and the account chooser has a separate 32px hero style. The chooser's larger type has a clear purpose; the two ordinary page-heading sizes have no documented distinction. Page-heading actions, form actions and account-row actions inherit different size rules.

**Impact:** local changes can appear correct while neighboring screens drift. Full-size header titles also repeat the same page title directly below on Contacts, Activity and Manage Accounts, weakening hierarchy.

**Fix:** define a small semantic set of tokens for shell gutter, section gap, panel padding, page heading, body/label type and compact/default/touch control sizes. Use one PageHeading pattern for ordinary screens. Keep the chooser hero, canvas nodes and editor toolbar as intentional specialized surfaces. Decide whether the top title is a module label or the page title. **UI pass:** `$impeccable layout`, then `$impeccable document`.

### UI-05 · P2 · Mobile data tables preserve desktop columns without preserving readability

**Location:** [components/contacts.tsx:181](/home/seif/dev/AppsClone/ManyChatClone/components/contacts.tsx:181), [app/globals.css:1331](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:1331), [app/globals.css:5477](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5477).

Contacts scroll horizontally, and generic `overflow-wrap: anywhere` breaks “instagram” into “instagr” / “am” in the narrow channel column. Automation's default list has a 720px minimum width; important row actions sit beyond the initial mobile viewport. Its folder/filter/navigation stack pushes the first automation far down the page.

**Impact:** simple scanning and reaching row actions require extra horizontal and vertical navigation.

**Fix:** retain a dense desktop table, but prioritize mobile name/status/action columns or use compact mobile rows. The existing account manager already demonstrates a workable name-plus-action mobile row. Do not split short platform names midword. Keep the user's chosen list/grid preference. **UI pass:** `$impeccable adapt`.

![Mobile Contacts with split platform names](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/screenshots/contacts-mobile.png)

### UI-06 · P2 · Touch and editable-field sizing are only partially standardized

**Location:** [app/globals.css:3175](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:3175), [app/globals.css:3570](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:3570), [app/globals.css:5941](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5941), [components/settings.tsx:76](/home/seif/dev/AppsClone/ManyChatClone/components/settings.tsx:76).

Canvas zoom/fit/arrange buttons measure ≈29×30px on mobile. Library sort buttons are only 20px tall. Other components already provide 44px touch adaptations, but there is no uniform rule. General-settings and account-search inputs remain 14px, whereas the mobile message editor correctly uses 16px editable text.

**Impact:** inconsistent precision requirements on touch; smaller mobile input text may trigger Safari focus zoom. The Safari behavior is a risk from source inspection, not a device-tested failure. Small targets are not automatically WCAG violations: spacing exceptions and associated hit regions must be considered.

**Fix:** use consistent hit areas with compact visible icons/text; audit actual clickable regions and adjacent spacing. Keep dropdown option text compact as required by existing preferences. Apply 16px to editable mobile text inputs where appropriate, rather than enlarging every label. **UI pass:** `$impeccable harden`.

### UI-07 · P2 · Mobile New Account heading joins two words

**Location:** [components/account-manager.tsx:98](/home/seif/dev/AppsClone/ManyChatClone/components/account-manager.tsx:98), [app/globals.css:633](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:633).

“Where would you” and “like to start?” are separated by a `br`. Mobile CSS hides that element, leaving no text space. The hosted mobile screenshot visibly reads “youlike”.

**Fix:** keep a literal space at the join or use text wrapping without removing its separator. **Acceptance:** rendered text reads “Where would you like to start?” at both sizes. **UI pass:** `$impeccable clarify`.

## Engineering findings

### ENG-01 · P1 · Whole-workspace reporting reads can block the persistent app shell

**Location:** [convex/store.ts:25](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:25), [convex/reads.ts:79](/home/seif/dev/AppsClone/ManyChatClone/convex/reads.ts:79), [convex/reads.ts:150](/home/seif/dev/AppsClone/ManyChatClone/convex/reads.ts:150), [convex/reads.ts:177](/home/seif/dev/AppsClone/ManyChatClone/convex/reads.ts:177), [convex/reads.ts:336](/home/seif/dev/AppsClone/ManyChatClone/convex/reads.ts:336), [components/workspace-page.tsx:20](/home/seif/dev/AppsClone/ManyChatClone/components/workspace-page.tsx:20).

`Store.all` reads up to 10,001 records and throws at that boundary. Contacts, activity, readiness, metrics and operations often filter/sort/slice only after that read. Dashboard hydration invokes several of these reads, including jobs more than once, and every authenticated workspace entry loads that dashboard.

**Impact:** once a required collection exceeds the limit, even a narrow filter cannot rescue the request because the failure occurs first. A jobs/contacts/attempts threshold can fail initial shell rendering, beyond just its reporting page. Per-request work also grows with retained history. This is a deterministic code path, not an observed production outage or load benchmark.

The 10,000-row policy is already documented in [docs/convex-migration.md:39](/home/seif/dev/AppsClone/ManyChatClone/docs/convex-migration.md:39). It is not a new discovery that the limit exists; the important consequence is its coupling to all workspace entry points.

**Fix:** first decouple essential shell data from optional dashboard reporting, with explicit partial-error handling. Before expanding capacity, push status/date/ownership bounds into indexed reads and use cursor pagination. Maintain narrowly scoped counters only where exact totals are required. Preserve immutable history and existing delivery semantics. Do not remove the guard or silently truncate records.

This follows current [Convex query recommendations](https://docs.convex.dev/understanding/best-practices/other-recommendations) and [pagination guidance](https://docs.convex.dev/database/pagination), checked through Context7. No new reporting service is needed for the first step.

### ENG-02 · P2 · Generic dispatch erases useful type checks across the backend boundary

**Location:** [lib/backend.ts:9](/home/seif/dev/AppsClone/ManyChatClone/lib/backend.ts:9), [lib/api-handler.ts:17](/home/seif/dev/AppsClone/ManyChatClone/lib/api-handler.ts:17), [convex/api.ts:30](/home/seif/dev/AppsClone/ManyChatClone/convex/api.ts:30), [convex/store.ts:12](/home/seif/dev/AppsClone/ManyChatClone/convex/store.ts:12), [convex/schema.ts:8](/home/seif/dev/AppsClone/ManyChatClone/convex/schema.ts:8).

The request path uses string names, `Promise<any>`, `Record<string, any>`, generic database types and flexible `v.any()` payloads. Client `api<T>` declarations assert a response type without checking that the dispatched backend actually returns it. Domain validators and authorization checks do exist; this finding does not mean inputs are universally unvalidated.

**Impact:** renames and return-shape changes can pass typecheck while breaking a screen. Indexed-field mistakes also lose generated-schema assistance.

**Fix:** add a concrete request/result map for the existing supported operations and use generated document/context types where possible. Keep `unknown` at genuinely untrusted boundaries and narrow it. Introduce precise payload validators incrementally, accounting for stored historical revisions. Prefer a small typed adapter over an extensible repository/service framework. See [Convex TypeScript guidance](https://docs.convex.dev/using/typescript) and [validation](https://docs.convex.dev/functions/validation).

### ENG-03 · P2 · The persistent client shell imports every screen eagerly

**Location:** [components/studio.tsx:14](/home/seif/dev/AppsClone/ManyChatClone/components/studio.tsx:14), [components/editor.tsx:1](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:1), [components/library.tsx:1](/home/seif/dev/AppsClone/ManyChatClone/components/library.tsx:1), [app/layout.tsx:6](/home/seif/dev/AppsClone/ManyChatClone/app/layout.tsx:6).

Studio statically imports the editor, contacts, operations, settings and other screens into one persistent client boundary. The root also loads React Flow CSS on account/auth pages. The editor is 2,139 lines, library 1,088, flow canvas 1,018 and message composer 1,005.

**Impact:** coarse loading boundaries and broad maintenance scope. This audit did not measure a reliable production bundle/latency delta; the sizes are source facts, not proof that each large component needs arbitrary splitting.

**Fix:** defer the heavy editor/canvas until needed while preserving the persistent shell and draft/history behavior. Separate editor state/save coordination from inspector sections only along actual responsibilities. Scope canvas styling where feasible. Reuse existing shared components; do not create dozens of tiny wrappers solely to reduce line counts.

### ENG-04 · P2 · Confirmed unused code and a retired font can be removed

The compiler found **10 unused declarations/parameters/imports** with `--noUnusedLocals --noUnusedParameters`. A whole-repository reference pass also found disconnected exports and a UI module. Details are in the deletion inventory below.

**Impact:** misleading APIs and unused presentation paths increase the number of places future changes appear to require updates.

**Fix:** make one mechanical cleanup change, updating call sites and associated obsolete selectors/assets. No new abstractions or replacement feature are required. Repeat the existing checks afterward.

### ENG-05 · P2 · Stylesheet accumulation obscures which design rules are authoritative

**Location:** [app/globals.css:1168](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:1168), [app/globals.css:1919](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:1919), [app/globals.css:5088](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:5088).

PostCSS parsing found 1,494 rule nodes, 41 repeated selector/context groups and 575 declarations containing literal hex colors. There are 64 conservative candidate rules, spanning 304 source lines, whose class names have no literal reference in tracked TS/TSX/MJS files.

These are maintenance indicators, not 41 proven errors or 304 automatically safe deletions. Some repeated rules deliberately extend earlier rules; vendor-generated/dynamic classes cannot be removed by text search alone.

**Impact:** late overrides coexist with earlier layout rules, as the mobile wrapping defect demonstrates. Legacy builder/channel-card styles also remain alongside their replacements.

**Fix:** remove verified obsolete selectors, then consolidate shared tokens/base rules and scope page-specific styles by feature. Keep editor/canvas/preview identities intentional. Validate responsive states after moving rules because cascade order is behavior. A switch to Tailwind, shadcn or another design system is not necessary.

The Impeccable detector returned `[]`. That result does not supersede the browser contrast/overflow findings or the reference analysis.

### ENG-06 · P2 · Current capability copy contradicts implemented behavior

**Location:** [lib/templates.ts:31](/home/seif/dev/AppsClone/ManyChatClone/lib/templates.ts:31), [README.md:46](/home/seif/dev/AppsClone/ManyChatClone/README.md:46), [README.md:140](/home/seif/dev/AppsClone/ManyChatClone/README.md:140).

The Share a link recipe says buttons are unavailable, although current content models and editor support them. The README's early limitations say postbacks/buttons/follow-ups are not implemented, while later sections describe implemented continuation and content support.

**Impact:** users and future engineers receive incompatible descriptions of what the product supports. Historical implementation notes also need to remain clearly dated rather than treated as current instructions.

**Fix:** distinguish a recipe's intentionally simple output from the editor's broader capabilities. Consolidate current capability statements, preserving actual provider restrictions and unverified delivery/approval status. Do not remove historical migration evidence simply because it describes an older architecture.

## Deletion inventory

### Confirmed mechanical candidates

| Candidate | Evidence / exact scope |
|---|---|
| [components/connection-dialog.tsx:1](/home/seif/dev/AppsClone/ManyChatClone/components/connection-dialog.tsx:1) | No application/test/script imports. `ConnectionDialog` and `SetupDialog` have no callers; `ConnectionDetails` is only used inside this disconnected file. One historical roadmap mention is documentation, not a runtime dependency. Remove the module and styles exclusively owned by it. |
| [components/shared.tsx:14](/home/seif/dev/AppsClone/ManyChatClone/components/shared.tsx:14) | `Brand` has no callers; current branding uses `AppBrand`. Remove this export and exclusively associated `.brand` / `.brand-mark` rules, retaining `api` and `PlatformIcon`. |
| [lib/auth.ts:27](/home/seif/dev/AppsClone/ManyChatClone/lib/auth.ts:27) | `workspaceId()` has no callers. Retain `currentWorkspace`, authorization and guards. |
| [lib/comment-graph.ts:9](/home/seif/dev/AppsClone/ManyChatClone/lib/comment-graph.ts:9) | `commentNodeIds` has no references. Retain graph validation, arbitrary stable message IDs and branch handling. |
| [components/library.tsx:19](/home/seif/dev/AppsClone/ManyChatClone/components/library.tsx:19) | `automations` prop is unused because the library queries its own filtered results. Remove the prop/type member and its Studio call-site argument. Do not remove Studio's automation query without reviewing other uses. |
| [lib/identity.ts:13](/home/seif/dev/AppsClone/ManyChatClone/lib/identity.ts:13) | `identityWorkspaces(_userId)` ignores its argument; authorization comes from the verified backend identity. Remove the unused argument and update onboarding's call site. Never replace it with client-selected ownership. |
| [public/dm-sans.woff2](/home/seif/dev/AppsClone/ManyChatClone/public/dm-sans.woff2) | No font-face or runtime reference; InterVariable is the current font. Remove the 40KiB file, its dedicated license if no copy remains, and its stale header entry in [next.config.ts:18](/home/seif/dev/AppsClone/ManyChatClone/next.config.ts:18). This saves repository/static-asset baggage; it is not currently a measured page-download saving. |

Compiler-confirmed unused imports/declarations:

- [components/editor.tsx:16](/home/seif/dev/AppsClone/ManyChatClone/components/editor.tsx:16): `PlatformIcon`.
- [components/flow-canvas.tsx:24](/home/seif/dev/AppsClone/ManyChatClone/components/flow-canvas.tsx:24): `CommentNodeId`; [line 37](/home/seif/dev/AppsClone/ManyChatClone/components/flow-canvas.tsx:37): `PlatformIcon`.
- [convex/automations.ts:5](/home/seif/dev/AppsClone/ManyChatClone/convex/automations.ts:5): `now`.
- [convex/writes.ts:10](/home/seif/dev/AppsClone/ManyChatClone/convex/writes.ts:10): `Channel`.
- [lib/passwords.ts:2](/home/seif/dev/AppsClone/ManyChatClone/lib/passwords.ts:2): `randomBytes`.
- [client-tests/profile-menu.test.tsx:2](/home/seif/dev/AppsClone/ManyChatClone/client-tests/profile-menu.test.tsx:2): default `React` import.
- [convex-tests/backend.test.ts:8](/home/seif/dev/AppsClone/ManyChatClone/convex-tests/backend.test.ts:8): `MetaError`.
- [tests/automation.test.ts:41](/home/seif/dev/AppsClone/ManyChatClone/tests/automation.test.ts:41): unused `channel` fixture.

The unused Library parameter above is the tenth compiler diagnostic.

### CSS candidates to verify selector by selector

- Old channel cards: `.channels-grid`, `.channel-card*`, `.connection-record*`, starting at [app/globals.css:1732](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:1732).
- Old guided builder: `.editor-layout`, `.builder-steps`, `.builder-step`, `.step-number`, `.builder-note`, `.trigger-control`, starting at [app/globals.css:1919](/home/seif/dev/AppsClone/ManyChatClone/app/globals.css:1919).
- Old folder/preview/presentation classes such as `.folder-row`, `.preview-title`, `.studio-mark`.

The complete conservative selector list is in [css-analysis.json](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/css-analysis.json). Mixed selectors containing live classes need surgical changes, not deletion of a whole source range. This candidate scan can miss dead selectors and can falsely flag dynamically constructed names.

### Retain

- Legacy workspace linking, password verification and membership/session revocation: reachable from “Link a previous workspace”, account switching and compatibility-mode verification.
- SQLite backup/migration helpers and their tests: explicitly retained offline recovery tools; no runtime SQLite or polling worker was found.
- Convex migration exports: used by offline reconciliation and disposable test seeding.
- `dm`, `publicReply`, historical graph/message normalization and immutable revision support: still used to interpret existing records.
- Framework entry points, route exports, generated Convex modules, proxy configuration and vendor classes: “no static importer” does not establish dead code.
- All 10 direct production dependencies have source references. No production dependency was confirmed removable.

## What is already working

- 131 tests passed: 51 Node tests plus 80 Vitest tests.
- Production build, ordinary typecheck, API smoke, editor UI smoke and focused library smoke all passed.
- Workspace/account authorization uses verified identity/membership; account discovery is separate from workspace-scoped runtime data.
- Tokens stay server-side; credentials use authenticated encryption; webhooks verify signatures.
- Scheduled delivery is owned by Convex. Queue processing uses bounded scans and per-account lanes. Uncertain provider sends are reviewed rather than automatically replayed.
- Draft saving and explicit publishing are separate; branch identities, revision snapshots and preview isolation have meaningful regression coverage.
- SWR caching is scoped to identity/workspace, includes write invalidation and stale-response protection.
- Shared dropdowns, native dialogs, keyboard edge operations, reduced-motion handling, mobile full-screen inspector and phone preview already have substantial implementation/verification.
- Hosted Manage Accounts and profile popovers fit the desktop/mobile viewports inspected. The account manager's mobile row pattern is useful to reuse.
- `npm audit --omit=dev` returned **0 known production dependency vulnerabilities** on this run. This is a registry audit result, not a security certification.

## Recommended implementation sequence

1. **Mechanical dead-code cleanup.** Remove only the confirmed inventory, with no behavioral redesign. Enable unused-local/parameter checks once the current diagnostics are resolved. Keep framework/dynamic-entry exclusions in any future unused-export scanner.
2. **P1 responsive and contrast fixes.** Fix the 768px primary-action overflow and active library text colors. Add focused regression checks at 761/768/820px; existing passing mobile/desktop suites missed this transition.
3. **One UI consistency pass.** Consolidate tokens and authoritative base rules; make mobile subnavigation deterministic; align page headings, gutters, hit regions and input sizing; reuse mobile row treatment. Preserve specialized editor controls and learned preferences.
4. **Boundary and loading improvements.** Type existing request/result contracts and defer heavy screen code. Extract editor responsibilities only where ownership and reuse justify it.
5. **Capacity work before scaling.** Separate shell reads from reporting failure, then introduce indexed cursor pagination/counters where actual growth requires them. Do not delete retained history to hide query limits.
6. **Current copy and documentation.** Resolve capability contradictions and document the resulting token/size rules so future pages follow them.

Use the current stack and existing components. Add abstractions only after identifying real repeated behavior. Avoid generic plugin architectures, a new state store, a second UI framework, speculative features, or large test suites that merely mirror markup.

Suggested UI workflow: `$impeccable adapt` → `$impeccable harden` → `$impeccable layout` → `$impeccable document` → `$impeccable polish`. These passes can be run individually or together; re-run `$impeccable audit` after the fixes.

## Verification record and artifacts

| Check | Result |
|---|---|
| `npm test` | Passed, 131 tests |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, installed Next.js 16.4.5 |
| `npm run smoke` | Passed, disposable backend and temporary credentials |
| `npm run test:ui` | Passed |
| `npm run test:library` | Passed |
| `tsc --noEmit --noUnusedLocals --noUnusedParameters` | Failed with the 10 expected cleanup diagnostics |
| `npm audit --omit=dev --json` | 0 known vulnerabilities |
| Impeccable detector | No detector findings; manual findings above remain |

The hosted account/profile session was inspected, but the separate Clerk OTP/account-mutation smoke suite was not run in this audit. Live Meta sends, OAuth grants, and recovery/restore operations were not exercised.

- [Browser measurements](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/measurements.json)
- [TypeScript unused diagnostics](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/unused-typescript.txt)
- [Reference analysis](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/static-analysis.txt)
- [CSS analysis](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/css-analysis.json)
- [Dependency audit](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/dependencies.json)
- [Test log](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/tests.txt), [typecheck](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/typecheck.txt), [build](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/build.txt), [API smoke](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/smoke.txt), [UI smoke](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/ui.txt), [library smoke](/home/seif/dev/AppsClone/ManyChatClone/docs/audits/2026-11-13/library.txt)

Review criteria included the current [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), inspected source, computed browser styles, screenshot evidence and current Convex documentation.
