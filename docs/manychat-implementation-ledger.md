# Manychat implementation ledger

Updated: 9 November 2026. Source backlog: [comparison notes](manychat-comparison-notes.md). **The 369-feature backlog is not complete.** Audit labels remain historical observations; changes here describe this implementation batch only. No paid/gated feature, real OAuth callback, recipient delivery, receipt, team permission model or general conversation runtime is claimed as complete.

## Delivered code

| Package | Working behavior and evidence |
| --- | --- |
| OP1 | Evidence-based Home/access/channel readiness; workspace-scoped full-history Activity/log filters and pagination; durable attempt/provider-ID history; append-only operator reviews; atomic single/bulk pending cancellation. See [operations](../lib/operations.ts), [worker](../lib/jobs.ts), [readiness](../lib/readiness.ts), [Activity UI](../components/operations.tsx). Unknown transport outcomes enter review without replay. Identity-check races preserve concurrent channel changes. |
| LIB1 | Server-side complete-library filters/sorts/pages, runs/unique-contact counts, list/grid views, page-scoped selection, row rename/move, and latest-draft duplicate/operational mutations. See [library query/actions](../lib/library.ts), [library UI](../components/library.tsx). Renaming/moving does not rewrite a published revision. |
| ED1 | Document undo/redo, shared Basic/Flow views, publication review with step links, explicit resume-published, draft/published local previews, editable keyword chips and labeled loaded-post filtering. Existing graph/matching/draft recovery behavior retained. See [editor](../components/editor.tsx), [history reducer](../lib/draft-history.ts), [publication validation](../lib/publication.ts). |
| TPL1 | Three independent executable comment recipes promoted to a searchable goal/channel-aware catalog, preview/configuration/review, atomic inactive draft installation, version/install records and Settings → Installed templates. See [catalog](../components/template-catalog.tsx), [definitions](../lib/templates.ts), [installer](../lib/template-install.ts). No email capture, CTA button, follow-up, AI, credentials, schedules or provider consent is installed. |
| WS1 | Searchable owned-workspace switching with active state, create/link entry, dirty warning, safe module destination and full reload; browser/workspace-scoped immediate navigation preference. Existing single-owner membership model unchanged. See [switcher](../components/workspace-switcher.tsx), [shell](../components/studio.tsx). |
| FMT1 | Shared workspace-zone date/outcome formatting, DST-safe day boundaries for Activity/log filtering, zone-labeled CSV columns plus UTC originals, targeted pluralization and README product name. See [formatting](../lib/format.ts), [contact export](../app/api/contacts/route.ts). |

## Validation

- `npm test`: 68 tests passed on the final code. Tests use temporary databases and injected send functions; no live Meta sends.
- `npm run typecheck`: passed. Installed Next.js guides and Context7 documentation were read; installed framework is Next.js 16.4.5 (package range begins at 16.2.9).
- `NEXT_VALIDATION_BUILD=true npm run build`: passed using a temporary database and separate `.next-validation` artifacts.
- `NEXT_VALIDATION_BUILD=true npm run smoke`: passed with temporary credentials/storage and an isolated app/worker. Existing retained-data worker was not started.
- `NEXT_VALIDATION_BUILD=true npm run test:ui`: passed, including catalog installation, full-history URL search and pending cancellation. The automated suite uses its own isolated production server/browser and blocks non-local browser requests. It does not use the signed-in reference account.
- Migrations 4/5 add attempt/review/installation tables without rewriting published content or credentials. Existing migration rollback/repeatability tests pass. Generated `next-env.d.ts` paths were restored after validation.

## Remaining dependencies and limits

1. **Local implementation still pending:** general typed message blocks, URL/postback buttons, inbound messages, contact execution state, eligibility/consent events, safe continuation and richer executable node types. Existing initial text replies remain the supported runtime. No general Inbox, broadcast, AI or other-channel shell was added.
2. **Then local product work:** custom fields/segments, Basic automations, durable sequences, Inbox/handoff/team permission enforcement and event-backed reporting. Broadcast delivery must follow consent/eligibility/scheduling. The full index below retains every untouched feature; “unchanged” does not mean externally blocked or delivered.
3. **Provider acceptance external to these tests:** eligible controlled Meta assets, approved access, callback/selection/refresh/revocation branches, Clerk OTP/social provider acceptance and explicitly authorized recipient-side live tests. Existing accepted requests do not prove delivered/read outcomes. No credentials or purchases were requested and no real authorization or send was attempted.
4. **Reference inspection still needed:** connected Instagram semantics, gated rich-message/AI/logic/sequence/broadcast/integration flows, recovery/onboarding failures, contact filter operator menus and the correct WhatsApp settings entry. See the comparison document's follow-up limits. These are unverified semantics, not grounds for copying assumptions into production.
5. **Known smaller gaps in delivered areas:** nested/searchable folder hierarchy, expandable trigger rows, all-matching bulk selection, full actor/category audit metadata, manual retry of positively non-delivered failures, app-version mismatch handling, personal profile/providers, skip-template preference, richer published/draft comparison, targeted provider post lookup, comprehensive screen-reader/device audit and report/date aggregates. Readiness records subscription acknowledgement at authorization time; it does not perform a fresh permission/subscription probe. Receipt availability stays explicit.
6. **Operational semantics:** legacy attempt details and acceptance timestamps cannot be reconstructed. Review notes keep the original uncertainty reason; legacy access identifies the shared workspace operator rather than inventing a personal reviewer. Original UTC export columns and positions are retained; two distinctly named workspace-zone columns are appended. Consumers requiring an exact column count must account for the additions.

## Complete backlog index

“Changed” references the delivered packages above and states remaining limits. “Unchanged baseline” preserves the original audit status without claiming new implementation or verification. All 369 original feature headings are indexed across the 26 feature-bearing sections. The 27th section, Additional Screens and Features Found During Inspection, remains in the source audit; its extra bullets and follow-up inspection limits are not claimed delivered. None are removed from scope.


### App Layout and Navigation

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 001 | Branding and Logo | Keep · P1 · observed. | Changed (FMT1): README name aligned; mark spacing unchanged. |
| 002 | Main Sidebar and Navigation Items | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 003 | Expanded and Collapsed Sidebar | Keep/adjust · P1 · observed. | Changed (WS1): Immediate toggle persists in this browser per workspace and survives routes; existing workspace default retained. |
| 004 | Page Headers and Breadcrumbs | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 005 | Workspace and Account Menus | Partial · P1 · observed. | Changed (WS1): Searchable owned-workspace dialog with current state and create/link entry. Pinning remains absent. |
| 006 | Help and Learning Resources | Partial · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 007 | Page URLs and Browser Back and Forward | Keep/extend · P1 · observed/source. | Changed (LIB1/OP1): Library/activity filters, sort and pages in URLs; existing editor recovery retained. |

### Sign-Up, Sign-In, and Account Management

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 008 | Sign-Up Screen | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 009 | Sign-In Screen | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 010 | Email Verification Codes | Keep/verify · P0 · source/unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 011 | Facebook Sign-In | Partial · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 012 | Authentication Callback and Error Screens | Verify · P0 · source/unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 013 | Account Recovery | Missing/verify · P1 · unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 014 | Personal Profile and Sign-In Options | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 015 | Sign-Out and Session Expiration | Keep/verify · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |

### Workspace Onboarding and Management

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 016 | New User Welcome and Setup | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 017 | Create a Workspace | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 018 | Link an Existing Workspace | Keep · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 019 | Workspace Selection and Switching | Partial · P1 · observed. | Changed (WS1): Search/current indication, dirty warning, full reload and safe module destination. Fresh Clerk acceptance still unverified. |
| 020 | Workspace Access and Ownership | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 021 | Leave or Delete a Workspace | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 022 | Clone or Share a Workspace | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Home

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 023 | Welcome Header and Primary Actions | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 024 | Getting Started Checklist | Partial · P1 · observed. | Changed (OP1): Published workspaces receive monitoring next actions; connection and publication evidence are distinct. |
| 025 | Channel Connection Recommendations | Partial · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 026 | Automation Recommendations | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 027 | Workspace Totals | Keep/extend · P1 · observed. | Changed (OP1): Existing accepted public/private counts preserved; no receipt metrics invented. |
| 028 | Connected Channel Cards | Partial · P1 · observed. | Changed (OP1): Channel screen includes scoped contact counts, identity time, recorded subscription and accepted-job evidence; Home retains compact cards. |
| 029 | Comment Recipes | Keep/extend · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 030 | Recent Activity and Highlights | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 031 | Learning Resources and Announcements | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Automation Library

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 032 | All Automations View | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 033 | Automation Table and Row Details | Partial · P1 · observed. | Changed (LIB1): Runs/unique contacts/accepted DMs from scoped history; published trigger summary. Expandable child-trigger rows remain pending. |
| 034 | Automation Cards and View Switching | Missing · P1 · observed/source. | Changed (LIB1): List/grid render the same server results and actions; URL state and browser/workspace layout preference. |
| 035 | Create an Automation | Partial · P1 · observed. | Changed (TPL1): Catalog-first creation and direct scratch path. Skip-chooser preference remains pending. |
| 036 | Automation Search | Keep/adjust · P1 · observed/source. | Changed (LIB1): Scoped full-library queries, stable sorts/pages, URL state and latest-draft rename. Regression tested. |
| 037 | Status Filters | Partial · P1 · observed/source. | Changed (LIB1): Product status names and explicit trigger-state filtering; additional trigger families remain unsupported. |
| 038 | Channel Filters | Keep/extend · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 039 | Trigger Type and Trigger State Filters | Partial · P1 · observed. | Changed (LIB1): Product status names and explicit trigger-state filtering; additional trigger families remain unsupported. |
| 040 | Sorting and Pagination | Partial · P1 · observed/source. | Changed (LIB1): Scoped full-library queries, stable sorts/pages, URL state and latest-draft rename. Regression tested. |
| 041 | Automation Status and Metrics | Partial · P1 · observed. | Changed (LIB1): Runs/unique contacts/accepted DMs from scoped history; published trigger summary. Expandable child-trigger rows remain pending. |
| 042 | Rename an Automation | Partial · P1 · observed/source. | Changed (LIB1): Scoped full-library queries, stable sorts/pages, URL state and latest-draft rename. Regression tested. |
| 043 | Duplicate an Automation | Keep/extend · P1 · observed/source. | Changed (LIB1): Operational requests preserve latest draft; duplicate reads latest draft and clears publication; never-published resume blocked. |
| 044 | Pause and Resume an Automation | Keep/adjust · P0 · observed/source. | Changed (LIB1): Operational requests preserve latest draft; duplicate reads latest draft and clears publication; never-published resume blocked. |
| 045 | Move an Automation to a Folder | Partial · P1 · observed/source. | Changed (LIB1): Single-row root/folder picker and scoped latest-draft mutation; search and nesting remain pending. |
| 046 | Bulk Selection and Actions | Keep/extend · P1 · observed/source. | Changed (LIB1): Explicit page scope, indeterminate selection, stable background selection and per-item failure reporting. All-matching selection remains pending. |
| 047 | Folder Creation and Navigation | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 048 | Folder Renaming and Removal | Keep/adjust · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 049 | Nested Folders and Breadcrumbs | Missing · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 050 | Trash | Keep/adjust · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 051 | Restore an Automation | Keep · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 052 | Permanently Delete an Automation | Keep/verify · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |

### Templates and Recipes

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 053 | Template Catalog | Missing · P1 · observed. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 054 | Template Search and Categories | Partial/missing · P1 · observed. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 055 | Template Preview and Details | Missing · P1 · unverified. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 056 | Share a Link Recipe | Keep/extend · P1 · observed/source. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 057 | Deliver a Guide Recipe | Keep/extend · P1 · source. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 058 | Respond to Comments Recipe | Keep/extend · P1 · source. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 059 | Lead Magnet Templates | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 060 | Lead Qualification Templates | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 061 | Affiliate and Ambassador Templates | Missing · P2 · observed/gated. | Unchanged baseline; original requirements and verification limits remain. |
| 062 | AI Conversation Templates | Missing · P3 · observed/gated. | Unchanged baseline; original requirements and verification limits remain. |
| 063 | Template Installation and Dependencies | Missing · P1 · unverified. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 064 | Installed Templates | Missing · P2 · observed. | Changed (TPL1): Three supported versioned comment templates, goal/search/channel controls, setup preview, atomic inactive installation and installed-assets screen. No fields, credentials or external steps are installed; broader templates remain pending. |
| 065 | Template Sharing, Export, Updates, and Removal | Missing · P3 · observed/unverified. | Unchanged baseline; original requirements and verification limits remain. |

### Automation Editor

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 066 | Editor Header and Automation Name | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 067 | Draft and Live Status | Keep/clarify · P0 · observed/source. | Changed (ED1): Unsaved live edits identified; read-only published mode retained. Comparison of a saved draft against live content remains pending. |
| 068 | Save Draft and Save Feedback | Keep/adjust · P1 · observed. | Changed (ED1): History survives saves; unfinished keyword input blocks save with guidance. Save timestamp and broader inline validation remain pending. |
| 069 | Publish and Publication Validation | Keep/extend · P0 · observed/source. | Changed (ED1): Review lists local blockers with step links; authoritative server validation still runs atomically before immutable publication. |
| 070 | Pause and Resume Controls | Partial · P1 · observed/source. | Changed (ED1): Paused editor can explicitly resume the saved published revision. Pending cancellation preserved. |
| 071 | View Published Version | Keep/adjust · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 072 | Version History | Keep/extend · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 073 | Restore a Version as a Draft | Keep · P0 · source/unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 074 | Unsaved Changes and Draft Recovery | Keep/verify · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 075 | Undo and Redo | Missing · P1 · observed/source. | Changed (ED1): Document history for content/layout/edges; buttons/shortcuts; preserves operational state and history after draft saves. Text fields retain native shortcuts. |
| 076 | Guided or Basic Builder | Missing · P1 · observed/source. | Changed (ED1): Basic and Flow edit the same comment document without dropping positions/connections; independent response semantics explicit. |
| 077 | Switching Between Builder Views | Missing · P1 · observed. | Changed (ED1): Basic and Flow edit the same comment document without dropping positions/connections; independent response semantics explicit. |
| 078 | Preview and Local Test Entry Points | Keep/extend · P1 · observed. | Changed (ED1): Explicit draft/published content selector; no contacts/runs/jobs created. Interactive continuation simulator remains absent. |
| 079 | Automation Results Panel | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |

### Visual Flow Builder

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 080 | Canvas Layout and Background | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 081 | Node Appearance and Summaries | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 082 | Add Nodes and Open the Node Menu | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 083 | Select, Drag, and Position Nodes | Keep/extend · P1 · observed/source. | Changed (ED1): Existing canvas retained; document undo covers graph changes. Multi-select, richer ports and complete shortcut audit remain pending. |
| 084 | Connection Handles and Edges | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 085 | Create, Change, and Remove Connections | Partial · P1 · source. | Changed (ED1): Existing canvas retained; document undo covers graph changes. Multi-select, richer ports and complete shortcut audit remain pending. |
| 086 | Pan and Zoom | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 087 | Fit to View and Auto-Arrange | Keep/verify · P1 · observed/source. | Changed (ED1): Existing canvas retained; document undo covers graph changes. Multi-select, richer ports and complete shortcut audit remain pending. |
| 088 | Selected Node Inspector | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 089 | Trigger Nodes and Multiple Entry Points | Missing beyond comments · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 090 | Public Reply Nodes | Keep/clarify · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 091 | Private Message Nodes | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 092 | Button and Postback Connections | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 093 | Action and Tag Nodes | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 094 | Condition Nodes | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 095 | Delay and Wait Nodes | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 096 | Random Split Nodes | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 097 | User Input Nodes | Missing · P1 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 098 | Start Another Automation | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 099 | External Request Nodes | Missing · P3 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 100 | Delete, Duplicate, and Reorder Steps | Partial · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 101 | Graph Validation and Error Display | Keep/extend · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 102 | Node Metrics | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 103 | Keyboard Controls | Partial · P1 · source/unverified reference. | Changed (ED1): Existing canvas retained; document undo covers graph changes. Multi-select, richer ports and complete shortcut audit remain pending. |

### Comment-to-DM Automation

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 104 | Channel and Connected Account Selection | Keep/adjust · P0 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 105 | Instagram Comment Triggers | Partial/verify · P1 · source/gated reference. | Unchanged baseline; original requirements and verification limits remain. |
| 106 | Facebook Comment Triggers | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 107 | All Posts and Specific Post Scope | Keep/verify · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 108 | Post Picker and Publication Preview | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 109 | Post Search, Pagination, and Loading | Partial · P1 · source/unverified reference detail. | Changed (ED1): Explicit loaded-publication filter preserves selected result. Provider search and targeted lookup remain pending. |
| 110 | Manual Post IDs | Keep/clarify · P1 · source/unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 111 | Missing or Deleted Posts | Partial · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 112 | Any Comment Matching | Keep · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 113 | Included Keywords and Phrases | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 114 | Excluded Keywords and Phrases | Keep · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 115 | Keyword Chips and Editing | Partial · P1 · observed/source. | Changed (ED1): Direct edit, update/cancel, duplicate/limit feedback, Enter/add and keyboard edit-last; unfinished input cannot silently save. |
| 116 | Case, Whole-Word, and Phrase Matching | Keep/verify · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 117 | Top-Level Comments and Nested Replies | Keep/verify · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 118 | Trigger Enable and Disable | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 119 | Overlapping Automation Triggers | Keep/define · P0 · source/unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 120 | Own-Account Comments and Duplicate Events | Keep · P0 · source/unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 121 | Public Reply Enable and Disable | Keep · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 122 | Public Reply Text | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 123 | Multiple Public Reply Variants | Keep · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 124 | Add, Remove, and Reorder Reply Variants | Keep/adjust · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 125 | Like or React to a Comment | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 126 | Initial Private Message | Keep/extend · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 127 | Links and Calls to Action | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 128 | First-Name Personalization and Fallback | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 129 | Opening Message and Recipient Interaction | Missing continuation · P1 · observed/unverified Instagram. | Unchanged baseline; original requirements and verification limits remain. |
| 130 | Follow-Up Messages and Conversation Continuation | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 131 | Messaging Eligibility and Time Windows | Partial · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 132 | Independent Public and Private Reply Outcomes | Keep · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |

### Message Composer and Preview

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 133 | Message Text and Formatting | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 134 | Character Limits and Validation | Keep/extend · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 135 | Personalization and Custom Fields | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 136 | Buttons and Quick Replies | Missing · P1 · observed/unverified quick replies. | Unchanged baseline; original requirements and verification limits remain. |
| 137 | Images, Video, Audio, and Files | Missing · P2 · observed/unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 138 | Cards, Galleries, and Other Message Types | Missing · P2 · observed entry points. | Unchanged baseline; original requirements and verification limits remain. |
| 139 | Message Ordering | Missing · P1 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 140 | Channel-Specific Message Appearance | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 141 | Public Reply Preview | Keep/adjust · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 142 | Private Message Preview | Keep/extend · P1 · observed. | Changed (ED1): Draft/published selection and stale-result clearing improved; existing matching and preview isolation tested. No continuation or custom fields added. |
| 143 | Sample Comment Input | Keep · P1 · observed. | Changed (ED1): Draft/published selection and stale-result clearing improved; existing matching and preview isolation tested. No continuation or custom fields added. |
| 144 | Sample Post and Nested Reply Inputs | Keep · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 145 | Sample Contact and Personalization Inputs | Partial · P1 · observed. | Changed (ED1): Draft/published selection and stale-result clearing improved; existing matching and preview isolation tested. No continuation or custom fields added. |
| 146 | Match Results and Explanations | Keep/extend · P1 · observed/source. | Changed (ED1): Draft/published selection and stale-result clearing improved; existing matching and preview isolation tested. No continuation or custom fields added. |
| 147 | Interactive Flow Testing | Missing · P1 · observed reference entry. | Unchanged baseline; original requirements and verification limits remain. |
| 148 | Preview Data and Live Statistics | Keep · P0 · observed/source. | Changed (ED1): Draft/published selection and stale-result clearing improved; existing matching and preview isolation tested. No continuation or custom fields added. |

### Basic Automations, Keywords, and Rules

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 149 | Basic Automations Overview | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 150 | Welcome Message | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 151 | Default Reply | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 152 | Conversation Starters | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 153 | Persistent Menu | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 154 | Opt-In and Opt-Out Automations | Missing · P0/P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 155 | DM Keyword Triggers | Missing · P1 · observed entry points. | Unchanged baseline; original requirements and verification limits remain. |
| 156 | Referral URL Triggers | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 157 | Ad Triggers | Missing · P2 · observed entry points. | Unchanged baseline; original requirements and verification limits remain. |
| 158 | Contact Event Triggers | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 159 | Date and Time Triggers | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 160 | Keywords Management | Missing · P2 · observed setting. | Unchanged baseline; original requirements and verification limits remain. |
| 161 | Rules Management | Missing · P2 · observed setting. | Unchanged baseline; original requirements and verification limits remain. |

### Sequences

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 162 | Sequence List and Creation | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 163 | Sequence Editor and Message Order | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 164 | Delays and Scheduling | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 165 | Enable and Disable Sequence Steps | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 166 | Subscriber Enrollment and Removal | Missing · P2 · observed entry/source gap. | Unchanged baseline; original requirements and verification limits remain. |
| 167 | Sequence Performance | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Contacts and Audience

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 168 | Contact List and Columns | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 169 | Contact Search | Keep/adjust · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 170 | Channel and Subscription Filters | Missing · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 171 | Tag Filters | Keep/extend · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 172 | Advanced Filter Conditions | Missing · P1 · unverified reference detail. | Unchanged baseline; original requirements and verification limits remain. |
| 173 | Sorting and Pagination | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 174 | Contact Selection and Bulk Actions | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 175 | Contact Creation | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 176 | Contact Import and Field Mapping | Missing · P2 · observed entry. | Unchanged baseline; original requirements and verification limits remain. |
| 177 | Contact Export | Keep/extend · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 178 | Contact Deletion and Data Erasure | Missing · P0/P2 · unverified reference detail. | Unchanged baseline; original requirements and verification limits remain. |
| 179 | Contact Profile and Avatar | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 180 | Channel Identities and Account Association | Keep/extend · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 181 | Contact Subscription and Consent | Partial · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 182 | Acquisition Source and Attribution | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 183 | Contact Tags and Tag Assignment | Keep/extend · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 184 | Custom Contact Fields | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 185 | Automation Run History | Partial · P1 · source/observed local. | Unchanged baseline; original requirements and verification limits remain. |
| 186 | Conversation History | Missing · P1 · unverified reference profile. | Unchanged baseline; original requirements and verification limits remain. |
| 187 | Sequence and Subscription List Membership | Missing · P2 · observed reference sidebar. | Unchanged baseline; original requirements and verification limits remain. |
| 188 | Saved Segments and Audience Counts | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 189 | Acquisition Widget Groups | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Tags and Custom Fields

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 190 | Tag List and Search | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 191 | Create, Rename, and Delete Tags | Partial · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 192 | Tag Folders and Usage Counts | Partial · P2 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 193 | Assign and Remove Tags | Keep/extend · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 194 | User Fields | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 195 | Workspace and Bot Fields | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 196 | Field Types, Defaults, and Validation | Missing · P1 · observed/unverified defaults. | Unchanged baseline; original requirements and verification limits remain. |
| 197 | Field Usage in Filters and Automations | Missing · P1 · observed purpose. | Unchanged baseline; original requirements and verification limits remain. |

### Inbox and Live Chat

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 198 | Inbox Layout and Conversation List | Missing · P1 · observed shell/proposed detail. | Unchanged baseline; original requirements and verification limits remain. |
| 199 | Conversation Search and Filters | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 200 | Open, Closed, and Unread Conversations | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 201 | Favorites, Labels, and Reminders | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 202 | Conversation Reader and Message History | Missing · P1 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 203 | Reply Composer and Attachments | Missing · P1 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 204 | Messaging Eligibility and Delivery States | Missing · P0 · reference detail unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 205 | Contact Sidebar | Missing · P1 · proposed layout. | Unchanged baseline; original requirements and verification limits remain. |
| 206 | Conversation Assignment and Unassigned Queue | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 207 | Agent Groups and Visibility | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 208 | Human Handoff and Automation Pause | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 209 | Resume Automation | Missing · P1 · observed purpose/unverified control. | Unchanged baseline; original requirements and verification limits remain. |
| 210 | Reopen and Reassign Conversations | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 211 | Canned Responses | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 212 | Auto-Assignment Rules | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 213 | Inbox Notifications | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Broadcasts

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 214 | Broadcast List, Drafts, and History | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 215 | Create a Broadcast | Missing · P2 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 216 | Create a Broadcast from an Automation | Missing · P2 · observed entry. | Unchanged baseline; original requirements and verification limits remain. |
| 217 | Broadcast Message Composer | Missing · P2 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 218 | Audience Selection and Exclusions | Missing · P0/P2 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 219 | Subscription and Channel Eligibility | Missing · P0 · observed subscription concepts. | Unchanged baseline; original requirements and verification limits remain. |
| 220 | Send Now and Schedule | Missing · P2 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 221 | Review and Send Confirmation | Missing · P0/P2 · proposed. | Unchanged baseline; original requirements and verification limits remain. |
| 222 | Cancel a Broadcast | Missing · P0/P2 · unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 223 | Broadcast Progress and Recipient Outcomes | Missing · P2 · observed history/unverified progress. | Unchanged baseline; original requirements and verification limits remain. |
| 224 | Broadcast Performance | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Insights and Reporting

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 225 | Insights Overview | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 226 | Date Range and Timezone Controls | Missing reporting · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 227 | Active, Inactive, and Total Contacts | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 228 | Channel Performance | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 229 | Audience Demographics | Missing/optional · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 230 | Automation Runs and Unique Contacts | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 231 | Captured Emails and Phone Numbers | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 232 | Trigger and Node Performance | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 233 | Sent, Delivered, Read, and Failed Messages | Partial · P0/P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 234 | Link Clicks, Button Clicks, and CTR | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 235 | Link Shortening and Tracking | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 236 | Report Export | Missing · P2 · observed purpose/unverified format. | Unchanged baseline; original requirements and verification limits remain. |
| 237 | Data Freshness and Unavailable Metrics | Keep/extend · P0 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Delivery Activity

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 238 | Activity Table and Row Details | Keep/extend · P1 · observed local. | Unchanged baseline; original requirements and verification limits remain. |
| 239 | Search and Outcome Filters | Partial · P1 · source. | Changed (OP1): Full retained scoped history, search/status/channel/automation/date filters, URL state, stable 50-row pages and exact totals. |
| 240 | Refresh and Pagination | Partial · P1 · observed/source. | Changed (OP1): Full retained scoped history, search/status/channel/automation/date filters, URL state, stable 50-row pages and exact totals. |
| 241 | Worker Health and Heartbeat | Keep/adjust · P0 · observed/source. | Changed (OP1): Global heartbeat distinguished from workspace queue; pending backlog age and per-job retry due time exposed. No heartbeat delivery claim. |
| 242 | Queue Status and Counts | Keep/extend · P1 · observed/source. | Changed (OP1): Global heartbeat distinguished from workspace queue; pending backlog age and per-job retry due time exposed. No heartbeat delivery claim. |
| 243 | Public Reply and Private Message Records | Keep · P0 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 244 | Delivery Detail Dialog | Keep/extend · P1 · observed. | Changed (OP1): Per-attempt start/end/outcome/provider ID/error; account/node/revision context and due time. Legacy details explicitly unavailable. |
| 245 | Saved Message Content and Revision | Keep · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 246 | Attempts and Error Details | Partial · P1 · observed/source. | Changed (OP1): Per-attempt start/end/outcome/provider ID/error; account/node/revision context and due time. Legacy details explicitly unavailable. |
| 247 | Retry Failed Deliveries | Partial · P0 · source/unverified reference. | Unchanged baseline; original requirements and verification limits remain. |
| 248 | Uncertain Deliveries and Manual Review | Keep · P0 · source. | Changed (OP1): Append-only reviews include actor, original uncertainty, evidence/time/outcome; repeat resolution blocked and no replay endpoint. |
| 249 | Mark as Sent or Close a Delivery | Keep · P0 · source. | Changed (OP1): Append-only reviews include actor, original uncertainty, evidence/time/outcome; repeat resolution blocked and no replay endpoint. |
| 250 | Review Notes and Resolution History | Partial · P1 · source. | Changed (OP1): Append-only reviews include actor, original uncertainty, evidence/time/outcome; repeat resolution blocked and no replay endpoint. |
| 251 | Pending Delivery Cancellation | Partial · P0 · source. | Changed (OP1): Single/page-selection pending cancellation, explicit confirmation and atomic scoped state checks; processing/review untouched. |

### Channel Connections

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 252 | Channel Catalog and Connection Cards | Partial · P1 · observed. | Changed (OP1): Identity time, authorization subscription response, messaging verification uncertainty and retained accepted outcomes separated for implemented channels. |
| 253 | Connection Introduction and Requirements | Keep/adjust · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 254 | Instagram Connection | Partial/verify · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 255 | Facebook Page and Messenger Connection | Partial/verify · P0 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 256 | Meta Authorization and Permissions | Keep/verify · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 257 | Page and Instagram Account Selection | Keep/adjust · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 258 | Authorization Cancellation and Errors | Partial/verify · P0 · source/unverified runtime. | Unchanged baseline; original requirements and verification limits remain. |
| 259 | Connection Success and Return Navigation | Partial/verify · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 260 | Account Identity and Connection Health | Keep/extend · P0 · observed. | Changed (OP1): Identity time, authorization subscription response, messaging verification uncertainty and retained accepted outcomes separated for implemented channels. |
| 261 | Refresh Permissions and Reconnect | Keep/verify · P0 · observed. | Changed (OP1): Subscription result recorded on confirmed authorization; async identity checks cannot overwrite concurrent disable/reauthorization. Live callback acceptance remains unverified. |
| 262 | Enable and Disable a Channel | Keep · P0 · observed/source. | Changed (OP1): Disable/remove confirmation explains retained contacts/credentials and in-flight effects; server impact/cancellation and audit retained. |
| 263 | Remove a Connection | Keep/clarify · P0 · observed/source. | Changed (OP1): Disable/remove confirmation explains retained contacts/credentials and in-flight effects; server impact/cancellation and audit retained. |
| 264 | Affected Automations Confirmation | Keep/adjust · P0 · source. | Changed (OP1): Disable/remove confirmation explains retained contacts/credentials and in-flight effects; server impact/cancellation and audit retained. |
| 265 | Expired or Revoked Access | Partial/verify · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 266 | Alternate Instagram Connection Methods | Missing/verify · P2 · prior evidence. | Unchanged baseline; original requirements and verification limits remain. |
| 267 | TikTok Connection | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 268 | WhatsApp Connection | Missing/verify · P3 · gated/unverified this run. | Unchanged baseline; original requirements and verification limits remain. |
| 269 | SMS Connection | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 270 | Email Connection | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 271 | Telegram Connection | Missing · P3 · observed introduction. | Unchanged baseline; original requirements and verification limits remain. |

### Channel-Specific Settings

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 272 | Instagram Settings | Missing beyond connection · P2 · gated reference. | Unchanged baseline; original requirements and verification limits remain. |
| 273 | Messenger Settings | Missing beyond connection · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 274 | Messenger Greeting and Keyboard Behavior | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 275 | Messenger Personas | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 276 | Messenger Subscription Lists | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 277 | Messenger Utility Message Templates | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 278 | WhatsApp Settings and Message Templates | Missing · P3 · unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 279 | TikTok Settings | Missing · P3 · gated by connection. | Unchanged baseline; original requirements and verification limits remain. |
| 280 | SMS Settings | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 281 | Email Settings | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 282 | Telegram Settings | Missing · P3 · gated by connection. | Unchanged baseline; original requirements and verification limits remain. |
| 283 | Ads and Conversion Tracking | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### AI Features

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 284 | AI Overview and Setup | Missing · P3 · observed/gated. | Unchanged baseline; original requirements and verification limits remain. |
| 285 | AI Replies | Missing · P3 · observed description. | Unchanged baseline; original requirements and verification limits remain. |
| 286 | AI Comments | Missing · P3 · observed description. | Unchanged baseline; original requirements and verification limits remain. |
| 287 | AI Goals | Missing · P3 · observed description. | Unchanged baseline; original requirements and verification limits remain. |
| 288 | Knowledge Sources and Content Management | Missing · P3 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 289 | Tone and Response Instructions | Missing · P3 · observed description. | Unchanged baseline; original requirements and verification limits remain. |
| 290 | AI Testing and Preview | Missing · P3 · observed entry. | Unchanged baseline; original requirements and verification limits remain. |
| 291 | Enablement and Channel Availability | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 292 | Human Fallback and Handoff | Missing · P1 dependency/P3 AI · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 293 | AI Usage and Limits | Missing · P3 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |

### Settings and Administration

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 294 | Settings Navigation and Categories | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 295 | Workspace Name and General Settings | Keep/extend · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 296 | Workspace Timezone | Partial · P0/P1 · observed/source. | Changed (FMT1): Shared formatting across editor/library/channels/contacts/activity/evidence; CSV adds workspace-zone columns and retains explicit UTC originals. DST boundary tests. |
| 297 | Navigation and Display Preferences | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 298 | Template Chooser Preferences | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 299 | Subscribed Contact Display Preferences | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 300 | Workspace Access Screen | Keep/extend · P1 · observed. | Changed (OP1): Dynamic scoped evidence replaces static no-live-outcome claims. Configuration remains distinct from approval/delivery evidence. |
| 301 | Service and Connection Readiness | Partial · P0 · observed. | Changed (OP1): Dynamic scoped evidence replaces static no-live-outcome claims. Configuration remains distinct from approval/delivery evidence. |
| 302 | Team Member List | Missing · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 303 | Team Invitations | Missing · P1 · observed entry. | Unchanged baseline; original requirements and verification limits remain. |
| 304 | Roles, Permissions, and Ownership Transfer | Missing · P0/P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 305 | Team Groups and Inbox Seats | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 306 | Personal Notification Preferences | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 307 | Browser and Desktop Notifications | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 308 | Email and Channel Notifications | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 309 | Operational Logs | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 310 | Log Search, Categories, and Time Filters | Missing · P1 · observed/source. | Changed (OP1): Server action/resource search, exact action, workspace-day filters and count/page context. Actor/category fields are not yet general audit metadata. |
| 311 | Page Restriction Logs | Missing · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 312 | Dynamic Request Logs | Missing · P3 · observed text. | Unchanged baseline; original requirements and verification limits remain. |
| 313 | Public API Credentials and Access | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |

### Billing and Plans

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 314 | Plan Overview and Upgrade Screens | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 315 | Feature Availability and Upgrade Prompts | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 316 | Contact and Seat Usage | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 317 | Subscription Management | Missing · P3 · observed entry/unverified workflow. | Unchanged baseline; original requirements and verification limits remain. |
| 318 | Payment Methods | Missing · P3 · unverified. | Unchanged baseline; original requirements and verification limits remain. |
| 319 | Invoices and Billing History | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 320 | Billing Permissions | Missing · P0/P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Integrations and App Store

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 321 | Integration Catalog | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 322 | Connect and Authorize an Integration | Missing · P3 · observed entry points. | Unchanged baseline; original requirements and verification limits remain. |
| 323 | Integration Settings and Field Mapping | Missing · P3 · observed descriptions/unverified UI. | Unchanged baseline; original requirements and verification limits remain. |
| 324 | Connection Health and Disconnect | Missing · P3 · unverified detail. | Unchanged baseline; original requirements and verification limits remain. |
| 325 | Google Sheets | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 326 | TikTok Ads | Missing · P3 · gated/beta. | Unchanged baseline; original requirements and verification limits remain. |
| 327 | Flodesk | Missing · P3 · gated/beta. | Unchanged baseline; original requirements and verification limits remain. |
| 328 | Hotmart | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 329 | ChatGPT | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 330 | Claude | Missing · P3 · gated/beta. | Unchanged baseline; original requirements and verification limits remain. |
| 331 | DeepSeek | Missing · P3 · gated/beta. | Unchanged baseline; original requirements and verification limits remain. |
| 332 | Klaviyo | Missing · P3 · gated/beta. | Unchanged baseline; original requirements and verification limits remain. |
| 333 | ActiveCampaign | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 334 | Mailchimp | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 335 | HubSpot CRM | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 336 | Kit | Missing · P3 · gated. | Unchanged baseline; original requirements and verification limits remain. |
| 337 | External Requests and Webhooks | Partial infrastructure/missing product · P3 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 338 | App Store and Installed Apps | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Payments and Commerce

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 339 | Payment Provider Connections | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 340 | Currency and Payment Settings | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 341 | Buy Buttons and Checkout | Missing · P3 · observed description. | Unchanged baseline; original requirements and verification limits remain. |
| 342 | Orders and Payment History | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 343 | Receipts and Payment Notifications | Missing · P3 · observed. | Unchanged baseline; original requirements and verification limits remain. |

### Shared UI and Interaction Details

| ID | Feature | Audit | Implementation delta |
| --- | --- | --- | --- |
| 344 | Typography and Font Weights | Keep/adjust · P1 · measured. | Unchanged baseline; original requirements and verification limits remain. |
| 345 | Colors and Backgrounds | Keep · P1 · measured/source. | Unchanged baseline; original requirements and verification limits remain. |
| 346 | Spacing, Sizing, and Alignment | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 347 | Borders, Corners, and Shadows | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 348 | Icons and Illustrations | Partial · P2 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 349 | Buttons and Button States | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 350 | Inputs, Text Areas, and Validation | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 351 | Dropdowns, Selects, and Menus | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 352 | Checkboxes, Radio Buttons, and Toggles | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 353 | Tabs, Chips, Badges, and Status Labels | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 354 | Tables, Cards, and Pagination Controls | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 355 | Dialogs, Drawers, and Confirmation Screens | Keep/extend · P1 · source/observed. | Unchanged baseline; original requirements and verification limits remain. |
| 356 | Tooltips and Helper Text | Partial · P1 · observed/source. | Unchanged baseline; original requirements and verification limits remain. |
| 357 | Success Messages, Errors, and Notifications | Partial · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 358 | Loading Indicators and Skeletons | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 359 | Empty States and No Search Results | Keep/extend · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 360 | Missing Pages, Missing Records, and Access Errors | Keep/verify · P0 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 361 | Hover, Focus, Selected, and Disabled States | Keep/adjust · P1 · source/observed. | Unchanged baseline; original requirements and verification limits remain. |
| 362 | Animations and Transitions | Keep/adjust · P2 · source/observed. | Unchanged baseline; original requirements and verification limits remain. |
| 363 | Keyboard Navigation and Focus Management | Partial · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 364 | Accessibility and Screen Reader Labels | Partial · P1 · source. | Unchanged baseline; original requirements and verification limits remain. |
| 365 | Desktop Layout | Partial · P1 · observed. | Unchanged baseline; original requirements and verification limits remain. |
| 366 | Tablet Layout | Partial/verify · P1 · observed local. | Changed (ED1): Tablet overlay inspector, mobile Basic editing, sticky Done controls and responsive cards. Isolated UI regressions cover narrow editor overflow; no exhaustive device/accessibility certification. |
| 367 | Mobile Layout and Navigation | Keep/adjust · P1 · observed local. | Changed (ED1): Tablet overlay inspector, mobile Basic editing, sticky Done controls and responsive cards. Isolated UI regressions cover narrow editor overflow; no exhaustive device/accessibility certification. |
| 368 | Scrolling, Sticky Elements, and Overflow | Partial · P1 · observed. | Changed (ED1): Tablet overlay inspector, mobile Basic editing, sticky Done controls and responsive cards. Isolated UI regressions cover narrow editor overflow; no exhaustive device/accessibility certification. |
| 369 | Dates, Times, Numbers, and Copy | Partial · P0/P1 · observed/source. | Changed (FMT1): Shared dates/outcome labels and targeted pluralization; zone-aware day filters and exports. Not a full product copy audit. |
