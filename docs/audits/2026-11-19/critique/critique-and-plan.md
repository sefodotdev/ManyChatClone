# Comment Studio consistency critique and implementation plan

Goal: make the rest of Comment Studio as coherent and predictable as the approved Automation page and canvas. Preserve their visual identity, functionality, and interaction patterns.

Method: dual-agent assessment. Independent design review A (`/root/design_assessment`) and detector/browser review B (`/root/evidence_assessment`) used separate browser tabs. A completed before detector findings entered synthesis. The parent traced the shared system and inspected Automation. These were independent assessments using the inherited session model, not a cross-vendor panel.

## Verdict

Keep the current visual identity. The shared frame already supplies much of the desired consistency. The largest remaining problems concern mobile navigation, account-status meaning, operational filtering, and contact-detail hierarchy. Another round of independent screen redesigns would increase fragmentation.

The approved reference has a clear task model: compact navigation, neutral working space, blue primary actions, restrained rounded panels, contextual row menus, a specialized node inspector, and a preview that distinguishes simulation from publishing. Carry that language into ordinary screens while retaining layouts appropriate to each task.

Priority definitions: P1 blocks or seriously obstructs a common task. P2 creates repeated friction or misleading feedback. P3 is a contained quality defect. No P0 was established.

## Evidence and limits

The current source at `d8903e3cb007ee20a976a2c0704ec0ed9066abce` was built with `NEXT_VALIDATION_BUILD=true DELIVERY_MODE=disabled APP_ENVIRONMENT=test ALLOW_DEVELOPMENT_DELIVERY=false npm run build`. It exited successfully. Runtime used the existing disposable Convex harness and a dedicated local Next server. Data was fabricated: one channel, two drafts, two folders, one contact, and one tag. The readiness API reported delivery disabled in the test environment. Fixture setup was isolated from real workspaces.

Browser review used desktop CSS widths 1280/1440, selected 1024 checks, and mobile 390×844. Mobile was viewport resizing, not physical-device or touch-UA testing. Screenshots and DOM bounds were collected from the running production build. Some browser-provided desktop captures were cropped or rescaled; findings about layout use DOM geometry, not the capture edge. Captures do not certify every requested breakpoint.

No application code or DESIGN.md changed. A build-generated next-env.d.ts change was restored. Existing AGENTS.md and .agents changes were preserved. No UI record saves, deletes, publishing, connection checks, OAuth, or real sends were performed. One client-only Test automation action produced a successful match. This is a local simulation, not delivery acceptance.

The scoped detector ran once on `components`, exited 0, and returned `[]`. It found no rules or locations. This does not certify accessibility or UX. See [detector.json](./detector.json) and [build.log](./build.log).

## Approved patterns to preserve

- InterVariable, #f5f5f5 canvas/background, white panels, blue #006be2 actions, restrained borders, compact navigation, and current icon language.
- Shared 66px header and ordinary PageHeading hierarchy. Keep the canvas toolbar, channel chooser, inspector, and phone preview specialized.
- Automation list/grid choice, filters, sorting, folder organization, selection, row menus, disabled publication actions, and mobile name/status/actions layout.
- Native shared Modal behavior. Escape closed the inspected dialogs and returned focus. Automation Trash confirmation returned focus to its row-menu trigger. The destructive action was not confirmed.
- Shared Select keyboard/focus behavior. Outcome options were 44px tall; Escape returned to the trigger, and Tab displayed the next control's visible focus outline.
- Canvas inspector, save/publish distinction, preview/Test tabs, undo/redo vocabulary, and simulation messaging. The local test said “Matched. This comment would start the automation.”
- Dense tables where density helps. White space in the canvas supports spatial editing and must not be normalized into ordinary form spacing.

Reference screenshots: [Automation list](./screenshots/reference-list.png), [Automation canvas](./screenshots/reference-canvas.png), [mobile library](./screenshots/libraryM.png), [mobile row menu](./screenshots/library-menuM.png), [confirmation](./screenshots/confirmD.png), [local test success](./screenshots/test-successM.png).

## Prioritized findings

### F1. P1. Shared mobile navigation cannot be dismissed reliably

Observed at 390×844 with the reconnect notice visible. The drawer starts at y=60, while the header toggle moves to y=161. The drawer covers its own toggle. Escape and an outside click left it open; selecting another route closed it. Both independent assessments reproduced this.

[Supporting screenshot](./screenshots/navigation-mobile.png).

Ownership: [base.css:2145](../../../../app/styles/base.css:2145), [studio.tsx:257](../../../../components/studio.tsx:257), [AppHeader](../../../../components/app-header.tsx:50). The drawer uses a fixed historical 60px offset. Studio closes mobile navigation on route changes, while its Escape/outside handlers apply to the workspace switcher.

Effect: opening navigation interrupts the current task with no obvious way back. This affects ordinary pages and the editor shell.

Smallest coherent correction: provide a reachable drawer close control, Escape dismissal, a dismissal scrim, and focus restoration. Define the drawer against the actual banner/header stack instead of a fixed offset. Keep desktop navigation and canvas interactions unchanged. Verify the banner both present and absent, including wrapped text.

### F2. P2. Shared mobile hit areas exclude utility controls

Primary buttons and the contact details link reach 44px height. The hamburger, dialog close, and contact-tag plus controls are 34×34px. Contacts Search and Clear filters are about 28px high. The compact-navigation checkbox label is 22px high. Automation's mobile row actions already use 44px targets.

[Create tag dialog](./screenshots/targets-mobile.png), [Settings mobile](./screenshots/settings-mobile.png), [approved mobile row menu](./screenshots/library-menuM.png).

Ownership: [base.css:957](../../../../app/styles/base.css:957), [base.css:969](../../../../app/styles/base.css:969), [base.css:908](../../../../app/styles/base.css:908), [frame.css:326](../../../../app/styles/frame.css:326). Mobile rules enlarge .button and selected controls but omit .icon-button, .text-button, and checkbox labels.

Effect: ordinary navigation/filtering is harder to tap than the approved library actions. Adjacent controls communicate different interaction density without a task reason.

Smallest coherent correction: expand the hit boxes of ordinary mobile utility controls to at least 44×44px, preserving visible icon size and compact desktop appearance. Scope the first change outside the specialized canvas. Check neighboring targets and wrapping; a larger invisible hit area must not overlap another action.

### F3. P2. Shared account-status language contradicts itself

The same unchecked fixture account says “Connected” on Home, “Not checked” in Account settings, and receives a reconnect notice. A missing health check and an authorization/subscription notice are separate facts, but the interface does not explain their relationship. The disabled sending notice is expected fixture configuration and is not a defect.

[Home status](./screenshots/home-status.png), [Account settings status](./screenshots/account-status.png).

Ownership: [home.tsx:178](../../../../components/home.tsx:178), [channels.tsx:130](../../../../components/channels.tsx:130), [ReconnectBanner](../../../../components/reconnect-banner.tsx:23), and [meta-connection.ts](../../../../lib/meta-connection.ts). Home labels all non-error, enabled accounts Connected. Account settings explicitly handles unchecked health.

Effect: users cannot judge whether they can trust the connection or what Reconnect will resolve. Real unchecked accounts can follow the same divergent source branches.

Smallest coherent correction: share the status presentation and its wording. Preserve separate meanings for account authorization, latest check, event subscription updates, and sending availability. Reuse the existing connection domain logic instead of inventing another boolean. Keep essential text labels alongside semantic colors.

### F4. P2. Delivery activity exposes advanced filters before outcomes

At 390px, the filter form is 306px tall. A raw Automation ID field requires retrieving an internal identifier. The empty table still has 589px of content inside a 341px client area. Outcome and Details are offscreen horizontally. The empty-state heading begins at y=899, below the initial viewport. Contacts and Automation already adapt their core row information on mobile.

[Mobile evidence](./screenshots/activity-mobile.png), [desktop evidence](./screenshots/activity-desktop.png).

Ownership: [operations.tsx:184](../../../../components/operations.tsx:184), [operations.tsx:256](../../../../components/operations.tsx:256), [operations.tsx:309](../../../../components/operations.tsx:309), [base.css:1197](../../../../app/styles/base.css:1197), [base.css:1233](../../../../app/styles/base.css:1233).

Effect: finding an outcome competes with configuring the query. Empty content still costs a full table and extensive scrolling.

Smallest first correction: retain search/outcome in the primary filter group and place advanced automation/date inputs in a labelled More filters disclosure. Preserve query parameters, explicit Apply behavior, scope, and active-filter visibility. Hide the table header when there are no records. Then provide a mobile row summary containing automation, outcome, time, and Inspect, with remaining details reachable. A name-based automation chooser is a later recognition improvement; preserve direct ID deep links and use only authorized records. Do not add that dependency to the initial styling patch.

### F5. P2. Contact details put unavailable data before useful actions

The sparse fixture contact produced a dialog with about 1785px of scrollable content inside an 820px-high mobile dialog. Technical identifiers come first, followed by the full field inventory with repeated “Not collected”. Tags and automation history appear near the end. No horizontal dialog overflow was observed.

[Supporting screenshot](./screenshots/contact-detail.png).

Ownership: [contacts.tsx:285](../../../../components/contacts.tsx:285), [contacts.tsx:300](../../../../components/contacts.tsx:300), [ContactEventControls](../../../../components/contact-event-controls.tsx:43), and [.detail-grid](../../../../app/styles/base.css:1627).

Effect: a user who opens a person to tag them or inspect history must read or scroll through missing information. Equal formatting gives absence the same priority as useful data.

Smallest coherent correction: lead with identity, subscription context, tags, and recent activity. Put technical identifiers and uncollected fields in labelled disclosures. Retain an explicit way to view/edit the complete field inventory, the consent explanation, and the existing modal/field editor. Preserve the deep link and return-focus behavior.

### F6. P2. Shared empty-state presentation lacks contextual recovery

Unfiltered Delivery activity says “Try clearing filters or viewing the next page” when both pagination buttons are disabled. Filtered Contacts no results explains “provider author ID” and “channel-scoped contact records” and directs users to Automation. That explanation describes acquisition mechanics rather than recovery from the current search. Installed templates already has a clearer first-use explanation and relevant action.

[Delivery empty](./screenshots/activity-empty.png), [Contacts no results](./screenshots/contacts-empty.png), [templates first use](./screenshots/templates-empty.png).

Ownership: [operations.tsx:412](../../../../components/operations.tsx:412), [contacts.tsx:238](../../../../components/contacts.tsx:238), [installed-templates.tsx:73](../../../../components/installed-templates.tsx:73), [.empty-state](../../../../app/styles/base.css:1361).

Effect: users receive actions they cannot take or advice unrelated to their task. First use, no matches, and a failed request become hard to distinguish.

Smallest coherent correction: use shared first-use, no-results, loading, and failure variants with page-owned copy/actions. Offer Clear filters inside a filtered state. In a genuine first-use state, explain how records appear in ordinary product language. Never offer Next when no next page exists. Keep Contacts' page-scoped search explicit; do not silently change its backend search scope to match Automation.

### F7. P3. Contacts shows mobile metadata twice on desktop

The desktop name cell contains “instagram · unknown” while Channel and Subscription columns repeat those values. The design contract says this compact metadata belongs to mobile.

[Supporting screenshot](./screenshots/contacts-desktop.png).

Ownership: [.table-name small](../../../../app/styles/base.css:1285), [.contact-mobile-meta](../../../../app/styles/frame.css:241), and [Contacts identity cell](../../../../components/contacts.tsx:211). Source tracing shows the generic .table-name small selector has higher specificity than the desktop hide rule.

Effect: redundant rows add visual noise and weaken column scanning. This is a page-specific cascade defect, not a reason to replace the shared table.

Smallest coherent correction: make the Contacts-specific desktop hiding rule win, and retain the explicit mobile display rule. Check desktop and mobile identity cells together.

## Design-contract verification

| Rule in DESIGN.md | Current evidence | Proposed contract update |
| --- | --- | --- |
| InterVariable, light neutrals, blue primary | Present in implementation and screenshots | Preserve. No second font or gradient system needed. |
| PageHeading and compact module header | Ordinary inspected pages follow the hierarchy | Preserve specialized editor and chooser exceptions. |
| Gutters 44/28/16, headings 28/23, panel 24/20 | Sampled desktop/mobile values match. The 28px intermediate rule exists in source; not every breakpoint was driven | Retain values and add a mandatory viewport regression matrix. |
| Body14 and label12 | Body14 exists. Page descriptions13, hints12, field labels13 and compact table12/headers11 are independent roles | Document separate reading, field-label, compact-label, data, metadata and validation roles. Avoid increasing all text globally. |
| Mobile fields16 and important controls44 | Sampled editable Settings fields match; utility hit areas do not | Extend target sizing to ordinary icon/text/check controls. Preserve canvas geometry exceptions. |
| Mobile Contacts metadata only | Specificity defeats desktop hiding | Record exact component ownership and the correction in F7. |
| Secondary navigation is one horizontal row | Observed in mobile Automation/Settings | Preserve intentional internal scrolling; do not call it page overflow. |
| Muted #707070 with 4.5:1 contrast | Sampled pairs meet the threshold narrowly on the page background | Require measurements per foreground/background/state; prohibit opacity reductions on essential text. |
| CSS import/ownership contract | Current imports include trigger and Instagram/Facebook connection styles after library.css | Update the complete import map and protect specialization against global selector changes. |
| Loading, empty, error and feedback | Existing role=status/alert and inline notes, but no complete shared semantic contract | Add variants, recovery rules, focus restoration and state-announcement requirements. |
| Mobile drawer/banner interaction | Not documented | Add banner-present/absent navigation and dismissal behavior. |

No DESIGN.md edits were made. PRODUCT.md is absent. That is a context-documentation gap, not a reason to replace the incumbent design or block this critique.

## Proposed shared tokens

Keep these as semantic aliases of approved values first. Do not normalize the reference screens as part of extraction.

| Group | Proposal | Application |
| --- | --- | --- |
| Spacing | 4, 8, 12, 16, 20, 24, 28, 32, 40, 44, 48, 64px | Common component gaps/padding. Preserve shell gutters44/28/16, section gaps32/24, panel padding24/20. |
| Exceptions | 1px borders, optical icon offsets, specialized canvas dimensions; documented inherited reference details | Evaluate purpose before changing an off-scale value. Never bulk-round approved library/canvas geometry. |
| Type | Page28/35, mobile23/29; section18/26; dialog20/26; body14/21; reading15/24 or16/25; field-label13/20; compact-label12/18; metadata11–12/16–18; validation13/20 | InterVariable throughout. Reading role is opt-in for substantial help, onboarding and dialog explanations. Keep compact data/control density. |
| Typography detail | Heading tracking−0.025em; section−0.015em; normal body tracking; prose max-width65–75ch | Preserve existing heading identity. Data tables and canvas labels are exempt from prose width. Keep existing tabular numerals for metrics. |
| Color | Existing --bg #f5f5f5, --surface #fff, --line #e4e4e4, --ink #292929, --muted #707070, --primary #006be2, --primary-hover #0056b7, --danger #b42318 | Preserve necessary channel branding, success, warning and error palettes. Accent marks action and selection. No percentage quotas. |
| Controls | Existing32/40/44px minimum sizes plus mobile/coarse utility hit areas | Visual icon size remains separate from target size. |
| Radius/depth | Roles for control6, table7–8, dialog10, panel11px; elevation-panel none/subtle, menu, dialog | Alias existing roles first. Panels, menus and dialogs need related treatment, not identical shadows. Keep layers that clarify overlap. |
| Motion | Fast150ms, standard200ms, decelerate cubic-bezier(0.2,0,0,1) for opening/moving UI | Add aliases selectively. Preserve responsive feedback, stable loading layouts and reduced motion. No library or decorative animation added. |

Computed-color samples used the WCAG relative-luminance formula. #707070 on #f5f5f5 was4.54:1; on white4.95:1; white on #006be2 was5.00:1; blue on #f5f5f5 was4.58:1; #292929 on #f5f5f5 was13.34:1. These are sampled normal-text pairs, not an exhaustive accessibility pass. Geometry and colors were read once per state; no latency or performance claim is made.

Depth is largely related already. Menus use a border and light shadow; dialogs use a stronger shadow and backdrop; panels mostly use borders. Tokenizing those roles can prevent later drift. A new gradient, new font, 3D treatment, or animation library has no demonstrated product need.

Motion/focus source confirms150ms button changes and a global prefers-reduced-motion rule that removes transitions/animations. Keyboard focus and Escape were exercised on selected dialogs/selects/menus. Pressed, hover, disabled and selection examples were observed, but all component/state combinations and reduced-motion runtime behavior were not tested.

## Component responsibility map

| Responsibility | Current owner | Proposed reuse |
| --- | --- | --- |
| Shared shell, module selection, notifications | Studio, AppHeader; base.css and frame.css | Keep shell ownership explicit; add MobileNavigation dismissal behavior here. |
| Ordinary page heading and gutters | PageHeading; frame.css | Keep existing component. It wraps children, so semantic headings remain the caller's responsibility. |
| Dialog focus, Escape and top layer | Modal; base.css | Reuse. Add contextual confirmation copy through a small ConfirmDialog adapter only when migrating actual callers. |
| Select keyboard/portal/top-layer handling | Select | Reuse. Preserve dialog portal handling; do not replace it with screen-specific dropdowns. |
| Contextual action menu | EditorOverflow; message-editor/library styles | Preserve approved menu. Generalize only the necessary naming/style interface after proving a second caller. |
| Status and connection explanation | Home, Channels, ReconnectBanner and meta-connection logic | Shared AccountStatus presentation using existing domain facts. |
| Search/filter grouping | Library and .table-toolbar callers | Reusable SearchField and FilterBar layout with explicit scope/submission behavior; retain each domain's query semantics. |
| Empty/loading/error/inline success | .empty-state, .screen-loading, inline status/error styles and callers | AsyncState/EmptyState and InlineFeedback with variants; page supplies contextual recovery. |
| Contact detail content | Contacts and ContactEventControls | Identity/actions first, labelled disclosures for missing and technical fields. No generic all-domain detail view. |

Sources: [Studio](../../../../components/studio.tsx), [frame.css](../../../../app/styles/frame.css), [Modal](../../../../components/modal.tsx), [Select](../../../../components/select.tsx), [EditorOverflow](../../../../components/editor-overflow.tsx), [globals.css](../../../../app/globals.css). Ownership here means code responsibility. No named human maintainer was established.

## Migration plan

### 1. Shared foundations and reference protection

Record current Automation library list/grid, menu, confirmation, toolbar, canvas, selected-node inspector, preview and Test behavior. Capture banner-present and banner-absent conditions before global changes. Maintain the existing behavior assertions for draft/publication, undo/redo, folders, list/grid, sorting and selection.

Extract semantic aliases without changing computed reference values. Add the missing ordinary-control touch sizing and shared mobile-drawer dismissal. Unify account-status wording with the existing connection model. Add shared feedback/async variants and document CSS responsibility. Keep each change small enough to compare against the approved captures.

Exit gate: reference screenshots and core interactions stay stable; mobile drawer can close with button, Escape and scrim; sampled status labels agree across Home/Settings; enlarged targets do not collide. No backend ownership, delivery or authorization behavior changes.

### 2. Prove the system on Delivery activity

Use Delivery activity as the representative screen. It exercises the shared heading, filter bar, table, paging, loading/error/no-results feedback and modal entry points. Preserve its operational purpose and URL filters. Start with filter grouping, contextual empty states and mobile information order. Defer the optional automation-name chooser if it requires additional data ownership work.

Exit gate: inspect unfiltered-empty, filtered-empty, populated, pending/failed/review outcomes, a loading response, a recoverable request error, Inspect details and keyboard/mobile filtering using disposable fixtures. Verify filter values survive navigation and clarify page-scoped search. Do not treat today's empty fixture as proof of populated delivery behavior.

### 3. Migrate the remaining pages by responsibility

Contacts first. Fix desktop metadata, reuse filter/empty-state patterns, and reorganize the detail dialog while retaining all field/tag/history capabilities. Then migrate General/Account/Workspace access Settings, installed templates and Home copy/status roles. Finally verify account catalog, chooser, connection screens and Clerk menus in a dedicated authenticated test setup; these cannot be accepted from the legacy fixture.

Change one responsibility per wave and delete superseded CSS only after its callers migrate. Do not create a parallel theme or force identical page layouts. Automation remains the comparison reference, not a redesign target.

## Verification requirements and risks

For implementation, run the AGENTS checks: npm test, npm run typecheck, npm run build with the isolated validation flags, and post-build npm run smoke. Use the existing [verification skill](../../../../.agents/skills/verify-comment-studio/SKILL.md) and feature map to select each changed journey. Required future browser widths are320/390,761/768/820,1024 and1280px, plus the desktop reference width. This critique did not execute that full matrix.

Run the folder proof for folder behavior. Use the mapped canvas/draft/contacts/delivery journeys for their respective changes. Existing broader UI scripts contain stale Welcome My/Welcome Regression assertions, and test:library has a stale /api/automations save-response listener while the editor uses /api/rpc/saveDraft. Repair those harness prerequisites before claiming those suites passed. Do not alter product behavior to satisfy stale assertions or overwrite old screenshot evidence.

Add checks for long names, scrolling Settings, mobile menus, stacked reconnect/error notices, coarse-pointer targets, keyboard select inside dialog, focus return, screen-reader announcements, zoom, reduced motion, both library views and query-string persistence. Use fixture-only create/save/delete/publish workflows to verify feedback in the implementation phase. Retain the disabled-delivery gate and independent persisted reads where mutations are under test.

Main risks to Automation are global input/button font changes affecting canvas labels, new target sizing changing inspector geometry, changed import order overriding editor CSS, modal/menu layering changes, and navigation work interfering with unsaved-draft guards. Keep typography roles opt-in, selectors scoped, import order fixed, top-layer behavior preserved and a separate regression gate for each. Never collapse draft saving and publication into one action.

Source-only follow-up: Sequence Delete is styled as a secondary action and calls deleteSequence directly. There was no existing sequence in the fixture, so its deletion/confirmation/undo behavior was not browser-tested. Validate it on a disposable sequence and align destructive feedback without assuming every action needs a modal. Source: [contact-event-controls.tsx:262](../../../../components/contact-event-controls.tsx:262).

## State coverage

| Screen or state | Current evidence | Not established |
| --- | --- | --- |
| Home | Desktop/mobile, first-use checklist, metrics/status | Populated active-account variants and live updates |
| Automation | Desktop list/grid, mobile list/menu, folder empty, loading, destructive dialog open/Escape | Save, publish, delete, restore, bulk persistence, mobile grid and all long-name breakpoints |
| Canvas | Desktop inspector/preview, mobile preview/Test, local Matched result, missing-record state | Drag/connect persistence, publication, recovery, all node types, reduced-motion runtime |
| Contacts | Desktop/mobile row, no results, detail, Create tag, Manage sequences, missing-record error | Tag/field/sequence saves, CSV download, existing-sequence deletion, larger cursor pages |
| Delivery activity | Desktop/mobile empty, dropdown/focus, loading transition, filters inspected | Populated Inspect/review/cancel, live acceptance, network-error recovery |
| Settings | General desktop/mobile, Account, Installed templates mobile empty | Save success/error, account checks/disable/disconnect; access/logs mostly source review |
| Account catalog/chooser/Clerk menus | Source review; route access attempted | Browser acceptance unavailable in legacy auth fixture |
| Auth | Legacy fixture login succeeded | Clerk sign-in/sign-up, Meta OAuth, onboarding and account discovery |

Representative supporting states: [contact error](./screenshots/contact-error.png), [outcome menu](./screenshots/outcome-menu.png), [sequence dialog](./screenshots/sequence-dialog.png), [loading](./screenshots/library-loading.png), [unavailable automation](./screenshots/unavailableM.png), [local success](./screenshots/test-successM.png).

## Heuristic judgment

These are design judgments over inspected behavior, not measured test pass rates. Source-only risks and inaccessible flows limit certainty. The parent reference review did not change Assessment A's24/40 judgment.

| Heuristic | Score out of4 | Reason |
| --- | --- | --- |
| Visibility of system status | 2 | Useful feedback; conflicting account labels. |
| Match with real world | 3 | Familiar main tasks; internal IDs and acquisition jargon. |
| User control and freedom | 2 | Dialog dismissal works; drawer dismissal fails. |
| Consistency and standards | 3 | Shared headings/buttons; utility targets and status diverge. |
| Error prevention | 2 | Confirmation patterns exist; sequence deletion remains unverified. |
| Recognition over recall | 2 | Named navigation; raw-ID filter and low-priority detail inventory. |
| Flexibility and efficiency | 2 | Filtering/export present; mobile information access is slow. |
| Aesthetic and minimalist design | 3 | Coherent restraint; advanced forms and missing data need better priority. |
| Error recovery | 2 | Existing clear/error controls; empty-state advice can be impossible. |
| Help and documentation | 3 | Guidance exists; some explanations prioritize implementation mechanics. |
| Total | 24/40 | A usable foundation with specific interaction and hierarchy defects. |

For a power user, the main friction is recalling IDs and changing search models. For a keyboard user, dialog focus works while drawer dismissal does not. For a mobile user, utility targets and lengthy detail/filter content delay the main action. The first impression is calm; confidence drops when status labels disagree and empty-state advice cannot be followed. Keep established five-item navigation groups. Reducing them to satisfy a numerical choice heuristic would harm recognition.

## Run notes

Target slug `components`. No critique ignore list was present. No overlay was injected and no live detector server started because the pass was read-only. No .impeccable snapshot or DESIGN.md update was written into the checkout. Evidence and this plan are archived outside it. All owned browser tabs were closed, and the owned Next process and disposable backend were stopped; backend scratch storage was removed.

Throughput checkpoint: n/a, read-only investigation.

Principles applied: Experience First preserved the approved identity and prioritized task completion. Prove It Works required browser evidence and source trace before a finding. Sequence work into verifiable units determined the foundations, representative-screen, remaining-pages migration gates. Explain the Number kept computed-color/geometry claims scoped to their samples. Unslop and Technical writing guided the report. No performance benchmark was run.

Questions skipped: the user already specified the read-only scope, approved reference, evaluation criteria and required migration sequence. The plan resolves routine choices without requesting implementation approval.
