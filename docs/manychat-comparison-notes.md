# ManyChat Comparison Notes

Inspection date: **9 November 2026 (Africa/Cairo)**. Compared the signed-in Manychat account in the T3 Code browser with **Comment Studio at http://localhost:3000**, including the authenticated `test` workspace, and cross-checked current source files. This document replaces the empty outline with a backlog; it does **not** implement the changes.

**Read this as a comparison of the current app, not the old app described in parts of [the earlier roadmap](manychat-parity-roadmap.md).** The neutral palette, Inter font, compact navigation, real routes, draft/publication separation, exclusions, random public replies, canvas, folders, Trash, contacts/tags, CSV export and delivery review already exist. Do not rebuild them as missing features. [Implementation status](implementation-status.md) is supporting context; current browser/source observations take precedence.

**Evidence and scope**

- **Observed** means the screen/control/configuration was visible during this inspection; it does not mean its side effect was executed.
- **Gated** means an upgrade, missing channel or setup requirement prevented full verification.
- **Unverified** means the exact reference behavior was not established. Proposed requirements under these headings are design decisions or follow-up inspection work, not claims of observed Manychat behavior.
- **Keep / Partial / Missing / Verify** describe our app. **P0** = correctness or reliability before wider use; **P1** = core product parity; **P2** = broader product expansion; **P3** = later commercial/ecosystem work. Priorities are recommendations, not user-approved implementation scope.
- The reference account has an expired subscription/Free-plan banner and a Messenger connection. Instagram is not connected in that account. Paid features and other-channel workflows cannot be fully specified from this account.
- Inspected both public auth forms using a separate incognito tab without logging out of the owner's account. No emails were requested, credentials entered, OAuth consent granted, templates installed, automations published/paused/deleted, messages sent, contacts exported, purchases made or workspace ownership changed in Manychat.
- Our existing workspace was read in the browser. Ran its **local preview only**. The web server was started without the delivery worker; the absent heartbeat during inspection is therefore expected. Existing accepted-send records were visible, but this audit did not witness recipient delivery.
- Desktop inspection used 1280 × 800; our editor was also inspected at 768 × 1024 and 390 × 844. Manychat was sampled at a narrow CSS viewport, not exhaustively audited on a real mobile device. Do not treat its desktop overflow as a mobile design target.
- Private customer names, message bodies, personal email addresses, identifiers and credentials are omitted here. Manychat links below require the owner's session.

**Implementation progress:** See the [implementation ledger](manychat-implementation-ledger.md) for delivered code, test evidence, limits and the remaining backlog. The observations below retain their original audit labels.

**Implementation order**

1. Finish channel/error readiness and accurate operational UX; preserve workspace isolation and delivery safeguards.
2. Improve library/editor interactions, structured messages, buttons/postbacks and the conversation runtime.
3. Add fields/segments, basic automations and sequences; then inbox/team access and reporting.
4. Add broadcasts only after consent, eligibility and scheduling exist; implement billing, AI, other channels, integrations and commerce as separate projects.

**Coverage / evidence index**

| ID | Reference inspected | Local comparison |
| --- | --- | --- |
| R01 | [Home](https://app.manychat.com/fb2605341/dashboard), expanded/collapsed rail, account/profile menus | Home, shell, help, workspace chooser |
| R02 | [Sign in](https://app.manychat.com/signin), [Sign up](https://app.manychat.com/signup) | Both public forms; authenticated onboarding |
| R03 | [Automation library](https://app.manychat.com/fb2605341/cms), row menu, template chooser | Library, filters, row actions, Trash; source for folder/bulk operations |
| R04 | [Existing draft](https://app.manychat.com/fb2605341/cms/files/content20261107222441_027426), node menu | Existing local live flow opened as draft, inspectors and local test |
| R05 | [Published Facebook comment flow](https://app.manychat.com/fb2605341/cms/files/28551089--content20250404065754_979306), trigger inspector, Basic/Flow views | Comment controls, graph constraints, message model |
| R06 | [Published follow-up flow](https://app.manychat.com/fb2605341/cms/files/content20250404023356_356195), subscription message and tag action | No interactive continuation engine |
| R07 | [Basic automations](https://app.manychat.com/fb2605341/cms#basic), [Sequences](https://app.manychat.com/fb2605341/cms#sequences), existing sequence editor | No corresponding modules |
| R08 | [Contacts](https://app.manychat.com/fb2605341/subscribers), audience groups/table | Contacts list/detail, tags, history; export implementation read |
| R09 | [Inbox](https://app.manychat.com/fb2605341/chat), [Inbox behavior](https://app.manychat.com/fb2605341/settings#chat), [Assignment](https://app.manychat.com/fb2605341/settings#autoAssignment) | No inbox module; no real conversations opened |
| R10 | [Broadcasts](https://app.manychat.com/fb2605341/posting), [Insights](https://app.manychat.com/fb2605341/insights) | Home totals, results modal source, activity/details, logs |
| R11 | [General](https://app.manychat.com/fb2605341/settings#general), [Display](https://app.manychat.com/fb2605341/settings#displayPreferences), [Notifications](https://app.manychat.com/fb2605341/settings#notifications), [Team](https://app.manychat.com/fb2605341/settings#teamMembers), [Logs](https://app.manychat.com/fb2605341/settings#logs) | General settings, access/readiness, operational logs |
| R12 | [Instagram](https://app.manychat.com/fb2605341/settings#instagram), [Messenger](https://app.manychat.com/fb2605341/settings#messenger); TikTok/SMS/Email/Telegram introductions | Channels and Instagram connection introduction |
| R13 | [Fields](https://app.manychat.com/fb2605341/settings#customFields), creation/type menu; [Tags](https://app.manychat.com/fb2605341/settings#tags) | Contact tags only |
| R14 | [Subscriptions](https://app.manychat.com/fb2605341/settings#subscriptions), [Invoices](https://app.manychat.com/fb2605341/settings#invoices) | Development-workspace access screen |
| R15 | [Integrations](https://app.manychat.com/fb2605341/settings#integrations), [API](https://app.manychat.com/fb2605341/settings#publicAPI), [Apps](https://app.manychat.com/fb2605341/settings#apps), [Payments](https://app.manychat.com/fb2605341/settings#payment), [Installed templates](https://app.manychat.com/fb2605341/settings#templates) | No corresponding execution systems |
| R16 | [AI introduction](https://app.manychat.com/fb2605341/ai), AI Step in node menu | No AI module |

**Local source anchors:** [shell](../components/studio.tsx), [styles](../app/globals.css), [auth](../components/auth-page.tsx), [Clerk auth](../components/clerk-auth.tsx), [onboarding](../components/workspace-onboarding.tsx), [Home](../components/home.tsx), [library](../components/library.tsx), [editor](../components/editor.tsx), [canvas](../components/flow-canvas.tsx), [contacts](../components/contacts.tsx), [channels](../components/channels.tsx), [settings](../components/settings.tsx), [operations](../components/operations.tsx), [validation/matching](../lib/automation.ts), [worker delivery](../lib/jobs.ts). “Source” below means these current files or their authenticated API handlers.

## App Layout and Navigation

Evidence: R01, R03, R11. Our shell already follows the reference's neutral/blue direction; remaining work is information architecture and interaction detail.

### Branding and Logo

**Keep · P1 · observed.** Our independent Comment Studio mark is appropriate. Manychat uses a small black mark in the rail and wordmark in auth. Keep independent assets; calibrate compact-mark alignment and expanded wordmark spacing. Resolve the inconsistent “Manychat Studio” README name versus “Comment Studio” product name.

### Main Sidebar and Navigation Items

**Partial · P1 · observed.** Manychat orders Home, Contacts, Automation, Manychat AI, Inbox, Broadcasts, Settings. Ours has Home, Contacts, Automation, Delivery activity, Settings. Add the three missing modules when functional; retain delivery activity as an operational destination. Add inbox unread indicators when real conversation state exists.

### Expanded and Collapsed Sidebar

**Keep/adjust · P1 · observed.** Reference rail measures 64px collapsed and 215px expanded; ours is 64px/216px. Both offer expansion. Our preference saves through General settings; the immediate toggle is local state. Decide whether the toggle should persist per user, preserve it on route changes, and retain accessible icon labels.

### Page Headers and Breadcrumbs

**Partial · P1 · observed.** Reference uses one compact module header and folder-aware editor breadcrumbs. Ours adds workspace/module breadcrumbs plus an editor header, consuming more vertical space. Consolidate repeated labels, show the actual automation/folder hierarchy, and make each ancestor navigable.

### Workspace and Account Menus

**Partial · P1 · observed.** Reference selector opens an in-place searchable account list with avatars, plan badges, pin controls and New account. Ours navigates to a full workspace chooser. Add searchable switching, selected-workspace indication and clear create/link entries; pinning is an optional parity extension.

### Help and Learning Resources

**Partial · P2 · observed.** Our Help opens a useful setup dialog; Manychat also offers a Help control and Home links to community, blog and YouTube. Add contextual help links and our own learning resources. Link documentation appropriate to the active screen and keep dialog dismissal/focus behavior.

### Page URLs and Browser Back and Forward

**Keep/extend · P1 · observed/source.** Our modules already have real paths and folder/Trash query parameters. Preserve them. Encode library search, status, channel, trigger and sort state in URLs, since these currently live in component state. Revisit editor Back, browser history and unsaved-edit recovery after future nested routing.

## Sign-Up, Sign-In, and Account Management

Evidence: R02 and current auth source. Public forms were opened without submitting. Authentication delivery, error branches and provider callbacks were not re-executed.

### Sign-Up Screen

**Partial · P1 · observed.** Both products use a split illustration/form layout. Reference has email-link signup, a Google option, Sign in and Terms/Privacy consent copy; ours offers email OTP and Facebook, with Privacy only. Add Terms/consent links, align 360px reference versus 380px local form density, and decide which identity providers to support.

### Sign-In Screen

**Partial · P1 · observed.** Reference email helper explicitly promises a one-time link; ours promises a code. Keep OTP copy accurate unless deliberately changing authentication. Reference offers compact Google/Facebook/Telegram/Apple controls; ours has a full-width Facebook button. Add providers only after configuring them, and make the visible Sign in heading useful to sighted users.

### Email Verification Codes

**Keep/verify · P0 · source/unverified.** Our OTP flow is implemented; the reference form inspected promises a link, so code-entry parity is not established. Verify expired/incorrect code, resend cooldown, email editing, refresh recovery and return URL. Do not replace functioning OTP simply because this outline names codes.

### Facebook Sign-In

**Partial · P0 · observed/source.** Both expose Facebook identity sign-in. Existing project diagnosis records an “App not active” error for Clerk's shared development provider; this audit did not retest it. Resolve and accept-test the configured provider callback. Keep identity login separate from messaging Page authorization.

### Authentication Callback and Error Screens

**Verify · P0 · source/unverified.** Our callback/task/error routes exist; reference failures were not induced. Audit cancellation, stale state, unavailable provider, lost session and safe return navigation. Show actionable retry/back controls without exposing tokens or redirecting to untrusted destinations.

### Account Recovery

**Missing/verify · P1 · unverified.** Reference recovery was not executed, and our app has no dedicated recovery/settings experience. Define recovery around email access and linked providers, with provider-supported identity verification. Include help when the original email or social identity is unavailable; do not invent a password-reset flow for OTP-only users.

### Personal Profile and Sign-In Options

**Missing · P1 · observed.** Manychat's profile menu includes identity, Manage Accounts, Message reports, My Templates, API Settings, language and Add sign-in options. Our avatar leads to workspace access. Add a personal-profile destination, linked sign-in management and distinct workspace administration.

### Sign-Out and Session Expiration

**Keep/verify · P0 · observed/source.** Our Sign out exists and server revocation is implemented. Reference logout/session-expiry transitions were not executed. Verify expiration while editing, recovery after re-authentication, workspace-specific cache clearing and a single reliable logout redirect. Preserve saved drafts and clear sensitive local state.

## Workspace Onboarding and Management

Evidence: R01/R02/R11. Our chooser, Create a workspace and Link existing workspace were visible. No workspace, invitation, clone or deletion was submitted.

### New User Welcome and Setup

**Partial · P1 · observed.** Our post-auth chooser correctly separates identity, workspaces and channel authorization. Add a concise setup journey that progresses from workspace choice to channel connection and a usable automation. Reference first-time onboarding was not completed, so exact questions and order need a fresh-account audit.

### Create a Workspace

**Keep/adjust · P1 · observed/source.** Our chooser has a workspace-name form; reference selector has New account. Preserve isolated creation, inline name errors and pending state. After creation, show the selected workspace and next setup action; verify canonical-origin failures do not strand the user.

### Link an Existing Workspace

**Keep · P0 · source.** This is our migration-specific feature, not established reference parity. Retain explicit old-workspace credential verification, duplicate-link errors and access boundaries. Explain linking versus creating without exposing another workspace's existence or credentials.

### Workspace Selection and Switching

**Partial · P1 · observed.** Our chooser lists owned workspaces with Open workspace; reference has search, avatars and pins in the rail. Add fast switching, visible active state and search for long lists. Warn before leaving dirty editor content and restore the destination within the new workspace safely.

### Workspace Access and Ownership

**Partial · P1 · observed/source.** Our model is single-owner Clerk membership. Reference Team Members describes one owner and ownership powers. Add memberships, server-enforced roles and an ownership-transfer flow; audit every scoped resource and pending OAuth selection under the expanded membership model.

### Leave or Delete a Workspace

**Missing · P2 · observed.** Reference General exposes Leave and Delete, with ownership transfer guidance before leaving. Add explicit consequences, role checks, confirmation and a deletion lifecycle covering channels, pending jobs and personal data. Manychat's final destructive dialogs were not opened.

### Clone or Share a Workspace

**Missing · P3 · observed.** Reference exposes Clone This Account and Create Account Template. Define safe exportable content, dependency mapping and destination ownership. Exclude credentials, contacts and live schedules by default; show an import review and keep resulting automations inactive until validated.

## Home

Evidence: R01/R10 and local Home. The reference changes content according to account state; our Home remains a fixed comment-automation setup dashboard.

### Welcome Header and Primary Actions

**Partial · P1 · observed.** Manychat greets the person and places connected-channel/contact totals beside See Insights; ours greets the workspace and emphasizes New automation. Add the personal greeting and Insights entry when available, with a compact workspace summary and context-sensitive primary action.

### Getting Started Checklist

**Partial · P1 · observed.** Ours shows Workspace created, Connect a channel and Publish a comment rule even when complete. Reference shows a completed “next best moves” state. Replace completed setup with relevant next actions; distinguish saved connection, verified permissions, publication and actual recipient acceptance.

### Channel Connection Recommendations

**Partial · P2 · observed.** Reference promotes TikTok and offers Add Channel through Insights. Ours recommends Instagram/Facebook setup only. Add channel recommendations driven by implemented capabilities and connection state; do not present an unsupported provider as connectable.

### Automation Recommendations

**Partial · P1 · observed.** Reference Start here recommends lead capture, quiz and ambassador templates, with upgrade badges. Ours has three comment recipes. Add recommendation cards tied to a searchable catalog, channel compatibility and actual supported steps; explain prerequisites before creating a draft.

### Workspace Totals

**Keep/extend · P1 · observed.** Our totals truthfully show enabled flows, accepted public/private sends and identified contacts. Reference emphasizes channels/contacts and dated highlights. Preserve these operational counts and definitions; add date-scoped summaries only after event aggregation supports them.

### Connected Channel Cards

**Partial · P1 · observed.** Ours shows saved identity and a basic status; reference Insights includes provider, identity, bot link and contacts. Add channel-specific contact counts, connection-health timestamps and clear reconnect actions. Do not equate an identity-read success with messaging permission or delivery.

### Comment Recipes

**Keep/extend · P1 · observed/source.** Share a link, Deliver a guide and Respond to comments already open executable local drafts. Keep them, add a preview and account/post selection before publication, and make their supported outcome explicit. They are starting points, not full installed-template lifecycle records.

### Recent Activity and Highlights

**Missing · P2 · observed.** Reference has last-seven-days cards for engagement, time saved, leads and top lead collector, with freshness and no-data explanations. Add useful recent outcomes and top automations from real events. Do not estimate time saved or lead capture without a defined, disclosed method.

### Learning Resources and Announcements

**Missing · P2 · observed.** Reference Home has a dismissible TikTok announcement and illustrated community/blog/YouTube resources. Add our own maintained resource links and dismissible announcements, keeping them secondary to work. Persist dismissal per user and avoid stale channel or feature promises.

## Automation Library

Evidence: R03; current local library and source. Manychat has list/grid views and folder cards. Our current library is table-only, despite historical roadmap descriptions of an older grid.

### All Automations View

**Partial · P1 · observed.** Reference combines module navigation, folder tiles, table/grid and trigger summaries. Ours has a folder sidebar and a table. Align information density, add Basic/Sequences as real modules when built, and clarify whether All includes folder contents or only the root.

### Automation Table and Row Details

**Partial · P1 · observed.** Reference rows combine status/name, Runs, CTR, Modified and child trigger rows with independent state/counts. Ours separates Status, Comment trigger and DMs accepted. Add run/unique-contact columns and expandable trigger summaries; show CTR as unavailable until real click tracking exists.

### Automation Cards and View Switching

**Missing · P1 · observed/source.** Reference offers View as grid; current local library has no grid toggle or card implementation. Add a persistent list/grid preference with equivalent filters, metrics and actions. Keep table accessibility and avoid presenting missing statistics as zero.

### Create an Automation

**Partial · P1 · observed.** Reference New Automation opens Templates with Start From Scratch. Ours opens a new comment canvas immediately. Add an optional chooser with templates and a direct scratch path; retain fast creation when the user's preference skips the chooser.

### Automation Search

**Keep/adjust · P1 · observed/source.** Both expose name search. Ours filters already-loaded automations locally. Move filtering into a scoped server query as the library grows, persist the query in the URL and show filtered counts/clear controls without resetting folder context unexpectedly.

### Status Filters

**Partial · P1 · observed/source.** Ours supports active/draft/paused but displays lowercase model values in the menu. Reference uses DRAFT/LIVE/STOPPED labels. Use consistent product-facing terms and distinguish publication status from trigger status and connection availability; preserve existing stored states through a display mapping.

### Channel Filters

**Keep/extend · P1 · source.** Our Instagram/Facebook filter exists. Reference template selection is channel-aware, but a separate library channel-filter menu was not fully inspected. Keep the current filter, add provider icons/counts and future channel values only when supported.

### Trigger Type and Trigger State Filters

**Partial · P1 · observed.** Reference separates Any Trigger from Any Trigger states. Ours filters enabled/disabled under All triggers but has no trigger-family filter. Rename the current control to Trigger state, then add family filtering when non-comment triggers exist.

### Sorting and Pagination

**Partial · P1 · observed/source.** Reference Name/Modified headers sort and reflect sort direction in the URL. Ours has a sort select and client-side 20-row pages. Add direction controls, URL state and server pagination across the full workspace; avoid sorting only one fetched subset.

### Automation Status and Metrics

**Partial · P1 · observed.** Reference shows flow and trigger metrics separately. Ours has live/draft/paused, publication presence and accepted DMs. Add run/unique-contact context and distinct disabled-trigger/connection warnings. Keep accepted-send labels precise and preserve historical metrics when a draft changes.

### Rename an Automation

**Partial · P1 · observed/source.** Reference row menu offers Rename; ours requires opening the editor and saving its title. Add an inline/menu rename dialog with length validation, save feedback and no accidental publication. Retain editor renaming as well.

### Duplicate an Automation

**Keep/extend · P1 · observed/source.** Duplication exists locally and creates a draft. Reference also offers cross-account duplication. Keep independent IDs and cleared publication state; add a destination/name dialog if cross-workspace copying is introduced, with dependency remapping and explicit access checks.

### Pause and Resume an Automation

**Keep/adjust · P0 · observed/source.** Local row actions pause or resume the published version. Preserve pending-send cancellation and unsaved-draft separation. Add clear blocked reasons for never-published/disconnected flows, and show trigger-disabled states so “Live” does not imply an active entry point.

### Move an Automation to a Folder

**Partial · P1 · observed/source.** Local bulk move already works; reference row menu has Move to. Add a single-row move action using a searchable folder picker, a root destination and current-location indication. Keep permissions and destination validation on the server.

### Bulk Selection and Actions

**Keep/extend · P1 · observed/source.** Local page selection, pause, move, Trash and restore exist. Reference has selection controls; exact full bulk menu was not executed. Add indeterminate selection, explicit page-versus-all scope, partial-failure reporting and stable selection behavior across server pages.

### Folder Creation and Navigation

**Partial · P1 · observed/source.** Local flat folders are real; reference renders folder tiles and New Folder in the content area. Add folder cards/counts/search if matching that layout, while keeping accessible sidebar navigation and correct empty-folder states.

### Folder Renaming and Removal

**Keep/adjust · P1 · source.** Local rename dialog and removal move contents to All automations. Keep data-safe semantics, name validation and confirmation. Explain what happens to contents before removal; reference removal consequences were not executed and should not be assumed.

### Nested Folders and Breadcrumbs

**Missing · P1 · observed/source.** Reference flow breadcrumbs show folder ancestry; ours has one folder ID with no hierarchy. Introduce parent folders, cycle/depth checks, path breadcrumbs and descendant-aware moves/search. Preserve existing flat folders as roots during migration.

### Trash

**Keep/adjust · P1 · observed.** Our Trash page and empty state exist; reference has a Trash entry. Keep removed content distinct from paused content. Add deletion time, retention rules if adopted, and clear visibility of restore/permanent-delete options; reference retention policy was not verified.

### Restore an Automation

**Keep · P0 · source.** Local restore exists and leaves the automation paused. Preserve that behavior and its explanation. Validate channel/dependencies before allowing later resumption; do not reactivate a restored flow or silently reclaim a previous trigger scope.

### Permanently Delete an Automation

**Keep/verify · P0 · source.** Local permanent delete requires confirmation from Trash. Verify removal/dependency behavior for revisions, history, jobs and contact references. Reference final deletion was not executed; define our own retention and audit requirements instead of asserting identical erasure behavior.

## Templates and Recipes

Evidence: R01/R03/R15. The reference chooser was inspected without installing templates. Category/detail/lifecycle behavior not visible in that chooser is marked for verification.

### Template Catalog

**Missing · P1 · observed.** Reference has a Templates overlay with recommended cards, Flow Builder labels and Start From Scratch. Our three Home recipes are the entire catalog. Build a channel-aware catalog with thumbnails, goals, prerequisites and real executable definitions.

### Template Search and Categories

**Partial/missing · P1 · observed.** Reference chooser groups All templates, By goal (Engage your audience/Drive traffic) and By trigger (DM/Post comment). Add category filters and results states. Search behavior was not established in the inspected chooser; add it as a proposed usability requirement.

### Template Preview and Details

**Missing · P1 · unverified.** Our recipes open drafts without a separate detail screen. Add a pre-install view showing message/graph preview, supported channel, required fields and paid/external dependencies. Exact Manychat preview controls were not opened, so validate them before pixel-level matching.

### Share a Link Recipe

**Keep/extend · P1 · observed/source.** Our LINK recipe exists; reference has an affiliate-link-drop template. Add editable keyword, destination and message setup with a preview. Later offer a real CTA button once postback/URL-button support is implemented; current links are plain text.

### Deliver a Guide Recipe

**Keep/extend · P1 · source.** Our GUIDE recipe exists. Add guide-link/file selection, validated content, optional lead capture and dependency explanation. Do not call the current one-message recipe a lead magnet that captures emails; that needs input/field/consent support.

### Respond to Comments Recipe

**Keep/extend · P1 · source.** Our any-comment recipe exists with public/private response configuration. Add clear post/account selection, public-response variants and test cases before publication. Keep own-account suppression and overlap protection; do not infer Manychat's collision semantics.

### Lead Magnet Templates

**Missing · P1 · observed.** Reference recommends capturing customer data with a lead magnet on Facebook. Implement input capture, field mapping, validation, consent and guide delivery as a complete template. Keep a simpler link-only variant clearly named until those dependencies are delivered.

### Lead Qualification Templates

**Missing · P2 · gated.** Reference quiz template is marked Upgrade in this account. Add branching questions, typed answers, qualification fields and outcomes after the conversation engine exists. Detailed quiz scoring and installation behavior remain unverified.

### Affiliate and Ambassador Templates

**Missing · P2 · observed/gated.** Reference shows affiliate-link and ambassador-program cards; ambassador is upgrade-gated. Add independent templates with configurable offer, link and application questions. Do not copy account-specific content or claim affiliate attribution before tracking supports it.

### AI Conversation Templates

**Missing · P3 · observed/gated.** “Automate conversations with AI” appears in the chooser. Define knowledge, model/usage, goal, human fallback and a safe test environment before enabling installation. The reference's actual AI template runtime was not executed.

### Template Installation and Dependencies

**Missing · P1 · unverified.** Current recipes are seeded drafts without an installer. Add an atomic install review for channels, fields, tags, referenced flows and integration credentials. Resolve names/conflicts, show unsupported steps and create inactive drafts; exact Manychat dependency handling needs inspection.

### Installed Templates

**Missing · P2 · observed.** Reference Settings has an installed-template empty state and Install Your First Template. Track template ID/version, install date and generated assets separately from ordinary flows. Provide links to resulting drafts and a meaningful empty state.

### Template Sharing, Export, Updates, and Removal

**Missing · P3 · observed/unverified.** Reference has Share, My Templates and workspace-template entries; full export/update/removal semantics were not inspected. Define a versioned portable format, access scope, dependency review and non-destructive updates. Uninstall must explain which generated assets remain.

## Automation Editor

Evidence: R04/R05/R06. Local browser and source establish separate draft/publication controls, revision history, result display and recovery. Current editor has a canvas and inspector, not a separate Basic Builder toggle.

### Editor Header and Automation Name

**Partial · P1 · observed.** Reference has compact breadcrumbs/name/status and grouped actions. Ours has an editable title plus a second workspace header and many simultaneous buttons. Reduce header wrapping, add proper folder breadcrumbs and move secondary actions into a labeled overflow menu.

### Draft and Live Status

**Keep/clarify · P0 · observed/source.** Our publication/draft split is implemented. Add a distinct “live version with unpublished changes” indication and show disabled triggers separately. Reference DRAFT/LIVE/STOPPED labels do not establish its internal state machine; preserve our explicit immutable-publication semantics.

### Save Draft and Save Feedback

**Keep/adjust · P1 · observed.** Ours has Save draft plus Saved/Unsaved changes/Saving. Reference shows Saved. Improve successful-save timestamp, retry feedback and disabled reasons. Autosave is a possible later choice, not a reason to make saving publish content.

### Publish and Publication Validation

**Keep/extend · P0 · observed/source.** Ours explicitly publishes and validates channel/graph/content. Reference uses Set Live for a draft. Add a review listing blockers and warnings with links to affected controls. Validate future field, button, delay and integration dependencies before changing live content.

### Pause and Resume Controls

**Partial · P1 · observed/source.** Ours pauses from the editor and resumes from the library. Add an explicit Resume published version control when paused, explaining that the saved live revision is used. Keep pending cancellation and disable destructive actions during in-flight saves.

### View Published Version

**Keep/adjust · P1 · observed.** Both have a published-view distinction; ours provides View published/Edit draft. Make read-only mode unmistakable, show revision time/ID on demand and retain editor context when returning. Do not let previewing a version overwrite the working draft.

### Version History

**Keep/extend · P1 · observed/source.** Our Published revisions dialog is implemented; reference exposes Version history Beta. Keep immutable entries and add author/change summary and comparison when collaboration exists. Exact reference history retention and draft-version coverage were not verified.

### Restore a Version as a Draft

**Keep · P0 · source/unverified reference.** Our restore creates a draft while leaving live content unchanged. Retain explicit restore confirmation and subsequent publish validation. Show what will replace current draft content; do not assert Manychat restore behavior without opening that workflow.

### Unsaved Changes and Draft Recovery

**Keep/verify · P0 · source.** Local tab storage and recovery/leave prompts exist. Verify refresh, browser Back/Forward, workspace switch, unavailable browser storage and expired sessions. Reference recovery semantics were not tested. Recovery must require a conscious choice and never publish automatically.

### Undo and Redo

**Missing · P1 · observed/source.** Reference draft header shows undo/redo icons; ours has no undo/redo history. Add document-level undo covering content, positions, edges and step operations, plus standard shortcuts that respect text-field editing. Saving should not silently destroy useful undo history.

### Guided or Basic Builder

**Missing · P1 · observed/source.** Reference has a real Basic Builder with Starting Step/Attached Steps and a focused content column. Our current editor exposes the same comment fields only through a selected-node inspector. Add a genuine linear/guided view backed by the same document model.

### Switching Between Builder Views

**Missing · P1 · observed.** Reference switches between Basic and Flow Builder; ours lacks the switch. Preserve selection, unsaved edits, graph connections and publication state across views. For future graphs that cannot be represented linearly, explain limitations instead of flattening or dropping branches.

### Preview and Local Test Entry Points

**Keep/extend · P1 · observed.** Our Preview opens message/public-variant preview and a working sample-comment test. Reference exposes Preview/Test in the builder. Add clear draft-versus-published selection and a richer interactive simulator when buttons/continuation exist; real-send testing must be a separate explicit action.

### Automation Results Panel

**Partial · P1 · observed/source.** Reference published view has a 380px metrics pane and trigger selector; ours has a Recorded outcomes modal. Add a persistent/collapsible results view, date/trigger filters and drill-down to matching events. Preserve current accurate accepted-send and unavailable-receipt definitions.

## Visual Flow Builder

Evidence: R04–R06 and local canvas source. Our graph is a constrained comment-trigger/public-response/private-reply graph. It is not yet a general-purpose flow runtime.

### Canvas Layout and Background

**Partial · P1 · observed.** Reference canvas is a quiet light-gray field with floating controls; ours uses a dotted background and top/bottom toolbars. Reduce competing chrome, align canvas/header heights and keep sufficient workspace when the 380px inspector is open. Background style is cosmetic, not a runtime dependency.

### Node Appearance and Summaries

**Partial · P1 · observed.** Reference has rounded cards with channel/type headers, compact content, port labels and inline metrics; ours has colored type accents and connected-state footers. Match hierarchy and summary density, render actual buttons/fields/media when supported, and show validation without requiring every node to be opened.

### Add Nodes and Open the Node Menu

**Partial · P1 · observed.** Reference menu groups Trigger, Messenger, Channel, Start Automation, AI Step, Actions, Condition, Randomizer, Smart Delay and Comment. Ours Add step can only add an optional public response. Build a capability-aware palette backed by executable node types; several reference logic entries are upgrade-gated.

### Select, Drag, and Position Nodes

**Keep/extend · P1 · observed/source.** Our nodes are selectable/draggable and positions persist with drafts/revisions. Preserve this behavior. Add multi-select and movement undo as the graph grows; verify click-versus-drag, canvas-edge movement and persistence without publishing layout edits accidentally.

### Connection Handles and Edges

**Partial · P1 · observed/source.** Ours has trigger-output and response-input handles; reference also has Next Step and button ports. Add per-output handles for future branches and button actions, clear target feedback and selected-edge styling. Current worker intentionally supports only trigger-to-response edges.

### Create, Change, and Remove Connections

**Partial · P1 · source.** Our edges can be created/removed, but reconnection is disabled and valid targets are fixed. Add explicit reconnect/reassign interactions and undo when the graph becomes general. Preserve validation: a visible unsupported edge must never imply an executable continuation.

### Pan and Zoom

**Keep/adjust · P1 · observed/source.** Both support zoom; ours adds a percentage and fit control. Verify trackpad/mouse/touch panning, practical zoom limits and stable selection during viewport changes. Distinguish viewport gestures from dragging nodes and keep floating controls reachable at narrow widths.

### Fit to View and Auto-Arrange

**Keep/verify · P1 · observed/source.** Our fit/auto-arrange and reference auto-arrange controls exist. Preserve positions unless the user requests rearrangement; make arrangement undoable. Test very long/branching graphs once supported, rather than assuming the current three-node arrangement will scale.

### Selected Node Inspector

**Partial · P1 · observed.** Reference inspector is on the left, approximately 380px wide; ours is on the right at 380px desktop. Choose the intended parity layout and keep independent scrolling, close/back controls and canvas space. Avoid hiding Done and essential status below long forms.

### Trigger Nodes and Multiple Entry Points

**Missing beyond comments · P1 · observed.** Reference When node can contain multiple triggers, including referral and contact-event entries. Ours has one comment trigger. Model trigger instances independently with IDs/state, attribution and shared destination; implement deduplication/conflict handling before multiple active entries.

### Public Reply Nodes

**Keep/clarify · P1 · observed/source.** Our public response node is executable and independent of the private job. Reference configures feed replies in the comment trigger inspector. Either retain our explicit node or group it visually, while explaining that public and private delivery outcomes remain independent.

### Private Message Nodes

**Partial · P1 · observed.** Our node sends one initial text reply; reference Send Message supports richer content and continuation. Introduce typed message blocks and provider-specific constraints, retaining the initial-private-reply designation and separate subsequent-conversation rules.

### Button and Postback Connections

**Missing · P1 · observed.** Reference Get Started button connects to Start Automation. Add URL and postback button types, output ports, signed/validated inbound event routing and contact execution state. Deduplicate button events and verify eligibility before resuming a flow.

### Action and Tag Nodes

**Missing · P1 · observed.** Reference follow-up includes an Actions node adding a tag. Local contact tagging exists but cannot run from a flow. Add executable add/remove-tag and field actions, idempotent execution records and clear missing-dependency validation.

### Condition Nodes

**Missing · P2 · gated.** Condition appears in the reference palette with Upgrade. Implement typed conditions over fields/tags/channel/consent, explicit yes/no ports and inspectable match reasons. Exact reference operator nesting remains unverified; do not copy an assumed schema.

### Delay and Wait Nodes

**Missing · P2 · gated.** Smart Delay is named in the palette. Add durable scheduled resumptions, timezone handling, cancellation and restart recovery. Recheck channel eligibility at resume time; a saved wait must not bypass the allowed messaging window.

### Random Split Nodes

**Missing · P2 · gated.** Reference Randomizer is upgrade-gated. Add weighted branches with validated totals, stable persisted branch choice and branch statistics. This differs from our existing random public-text variants, which already choose and persist one response per job.

### User Input Nodes

**Missing · P1 · unverified detail.** Input capture is required by the reference's lead/quiz use cases, but its input inspector was not opened. Define input types, timeout, validation/retry, field mapping and consent capture. Implement contact conversation state before advertising this as supported.

### Start Another Automation

**Missing · P1 · observed.** Reference has a dedicated Start Automation node with Open Automation. Add a scoped flow picker, entry parameters, execution linkage and missing/paused-target validation. Define loop/depth limits and whether execution returns; exact Manychat call semantics were not executed.

### External Request Nodes

**Missing · P3 · unverified detail.** No request node was executed; reference Logs mentions Dynamic Block requests. Define server-only requests, timeouts, response mapping, protected network access and redacted logs. Separate read-only calls from mutations and never retry ambiguous external side effects automatically.

### Delete, Duplicate, and Reorder Steps

**Partial · P1 · source.** Our optional public node can be removed; fixed trigger/private nodes cannot be duplicated/reordered into arbitrary chains. Add node operations with dependency checks, undo and clear downstream-edge consequences as new step types are implemented. Do not implement visual-only copies.

### Graph Validation and Error Display

**Keep/extend · P0 · source.** Local graph issues block publication. Extend this to missing targets, unreachable paths, cycles, invalid branch ports, missing fields and unsupported channel blocks. Show a linked error summary and per-node issues; drafts may be incomplete, live revisions must be executable.

### Node Metrics

**Missing · P2 · observed.** Reference shows sent/delivered/opened/clicked values on message nodes and detailed step tables. Ours has aggregate outcomes only, although job/revision node IDs exist. Add node execution events and receipt attribution before showing these metrics; distinguish totals, unique contacts and denominators.

### Keyboard Controls

**Partial · P1 · source/unverified reference.** Ours supports Delete/Backspace for allowed selected elements and accessible edit buttons. Add discoverable canvas shortcuts, keyboard selection/movement, undo/redo and text-field guards. A complete reference shortcut set was not inspected; verify actual keyboard behavior rather than claiming parity.

## Comment-to-DM Automation

Evidence: R05, local existing automation, editor source and matching/worker code. Facebook trigger controls were directly visible. Instagram-specific trigger semantics remain unverified because the reference Instagram channel is disconnected.

### Channel and Connected Account Selection

**Keep/adjust · P0 · observed.** Ours selects Instagram/Facebook and a saved account, with health caveats. Keep account selection prominent and disable publication with precise reconnect guidance when unusable. Show identity/avatar and avoid displaying an enabled channel as proven deliverable.

### Instagram Comment Triggers

**Partial/verify · P1 · source/gated reference.** Our Instagram comment engine exists. Do not infer its reference scopes/options from Facebook. Inspect an eligible connected Instagram account later, including reels, post eligibility and opening-DM interaction; keep current supported scope explicit.

### Facebook Comment Triggers

**Partial · P1 · observed.** Our Facebook matching/public/private delivery configuration covers most visible reference controls. Missing reference capabilities include Like comments and button-linked continuation. Verify each against our own supported provider access before enabling it.

### All Posts and Specific Post Scope

**Keep/verify · P1 · observed/source.** Local All posts/specific post is implemented; reference inspected flow uses a specific post. Retain both and show scope clearly on nodes/list rows. Additional future/next-post/ad scopes are not established by this audit.

### Post Picker and Publication Preview

**Partial · P1 · observed/source.** Reference shows publication copy, relative age, View on Facebook and Change Publication. Our picker already supports thumbnail/caption/time/permalink. Improve picker layout and selected-state clarity; do not rebuild the preview as if missing.

### Post Search, Pagination, and Loading

**Partial · P1 · source/unverified reference detail.** Local publication cursor pagination exists; search is missing. Add scoped search or clearly labeled loaded-result filtering, loading/retry controls and stable selected-post retention across pages. Reference search/pagination behavior was not exercised.

### Manual Post IDs

**Keep/clarify · P1 · source/unverified reference.** Local manual IDs are a useful fallback. Label them unverified until validated, explain expected format and retain them through pagination. Do not claim the reference has the same fallback or treat manual entry as proof the post belongs to the account.

### Missing or Deleted Posts

**Partial · P0 · source.** Local IDs outside loaded pages are correctly unverified rather than “deleted.” Add an explicit provider lookup and distinguish unloaded, inaccessible, deleted and permission failures. Preserve saved drafts and give a replace-publication action without silently widening scope.

### Any Comment Matching

**Keep · P1 · observed.** Both offer any-comment matching. Show that exclusions, depth, account and publication conditions still apply. Keep the local test explanation aligned with the same evaluator used by live processing.

### Included Keywords and Phrases

**Keep/adjust · P1 · observed/source.** Included keywords already exist. Local limits are 30 entries, 60 characters each. Improve edit-in-place behavior and inline limit feedback; preserve Unicode normalization and phrase handling. Reference keyword count limits were not measured.

### Excluded Keywords and Phrases

**Keep · P0 · observed/source.** Reference and local editor have separate exclusion lists. Preserve local exclusion-wins precedence and show which excluded phrase prevented matching. That precedence is our verified behavior; Manychat's exact collision rules were not executed.

### Keyword Chips and Editing

**Partial · P1 · observed/source.** Both have keyword chips; local uses an entry field/Add/removal. Add direct chip editing, Enter-to-add, keyboard removal, duplicate feedback and consistent included/excluded styling. Preserve whitespace/length validation and avoid saving an unfinished input silently.

### Case, Whole-Word, and Phrase Matching

**Keep/verify · P0 · observed/source.** Reference explicitly states case-insensitive matching; substring/word-boundary behavior was not tested. Ours uses normalized, case-insensitive whole words/phrases. Keep those documented semantics and add representative Unicode/punctuation preview cases before considering any matching change.

### Top-Level Comments and Nested Replies

**Keep/verify · P0 · observed/source.** Reference has Track first-level comments only; ours has the equivalent and preserves received parent IDs. Keep first-level-only default and explain provider event coverage. Disabling the filter cannot guarantee Meta supplies every nested reply.

### Trigger Enable and Disable

**Keep/adjust · P1 · observed/source.** Our independent trigger flag exists; reference also shows trigger switches. Surface it in the library with clear effective state. Verify whether edits affect the live revision only after publication, and avoid confusing disabled entry points with unpublished drafts.

### Overlapping Automation Triggers

**Keep/define · P0 · source/unverified reference.** Ours rejects overlapping live post scopes to prevent duplicate initial replies. Manychat precedence was not tested. Keep this guard until explicit priority/exclusivity rules and conflict previews exist; keyword differences alone do not justify silently allowing duplicates.

### Own-Account Comments and Duplicate Events

**Keep · P0 · source/unverified reference.** Our worker suppresses own-account comments and deduplicates received events. Preserve those protections through new triggers/continuations. Reference runtime was not exercised; no parity claim about its internal deduplication is made.

### Public Reply Enable and Disable

**Keep · P1 · observed/source.** Reference has Public auto-response in Feed; ours supports optional public response. Preserve independent outcome handling and pending-send semantics when disabling. Make the switch's effect on draft/live content clear before publication.

### Public Reply Text

**Keep/adjust · P1 · observed/source.** Text entry exists. Local limit is 1,000 characters per variant. Show inline counts, variable/fallback expansion errors and an accurate public-comment preview; do not reuse private-message presentation for feed text.

### Multiple Public Reply Variants

**Keep · P1 · observed/source.** Reference describes random replies and shows multiple texts. Ours already supports up to ten variants and fixes the chosen text at enqueue time. Keep that persistence so retries do not produce a different response.

### Add, Remove, and Reorder Reply Variants

**Keep/adjust · P1 · source.** Local variant add/remove/reorder controls exist. Improve labels, keyboard accessibility and disabled boundary states; explain that order is for editing/preview while execution randomly selects a variant. Reference reordering interaction was not executed.

### Like or React to a Comment

**Missing · P2 · observed.** Reference Facebook inspector has Like comments. Add only a verified provider-supported Facebook action with separate outcomes/errors and capability gating. Instagram reaction behavior and required access were not verified here.

### Initial Private Message

**Keep/extend · P1 · observed/source.** One initial private reply already works locally at the request-processing level. Keep that distinction while introducing structured messages. Historical accepted records do not establish a recipient-read or live end-to-end acceptance result from this audit.

### Links and Calls to Action

**Partial · P1 · observed.** Ours appends a raw URL below text; reference has an actual Get Started button with a flow connection. Add structured URL/postback CTAs with label/type validation, preview and click/event handling. A clickable raw URL is not equivalent to a button.

### First-Name Personalization and Fallback

**Partial · P1 · observed/source.** Local {{first_name}} and explicit fallback exist; reference renders a First Name token. Add a variable picker and provider-backed profile enrichment where permitted. Never derive verified first names from usernames, and validate expanded message length.

### Opening Message and Recipient Interaction

**Missing continuation · P1 · observed/unverified Instagram.** Reference Facebook flow uses a private-reply button leading onward. Implement recipient interaction tracking and resumable state separately from the initial send. Exact Instagram opening-message rules need a connected reference account and current provider documentation.

### Follow-Up Messages and Conversation Continuation

**Missing · P1 · observed.** Reference has a follow-up flow, subscription block and Add Tag action. Ours stops after the initial public/private jobs. Add inbound-message/postback processing, contact execution state, eligibility, cancellation and handoff before enabling follow-ups.

### Messaging Eligibility and Time Windows

**Partial · P0 · observed/source.** Reference labels a message “within 24 hour window” and another “as Private Reply.” Ours has a conservative comment-job age guard, not a general eligibility engine. Research current rules per provider/message type and enforce eligibility at send time; do not copy UI text as policy.

### Independent Public and Private Reply Outcomes

**Keep · P0 · observed/source.** Our separate public/private jobs, errors and accepted counts are an operational strength. Preserve partial success, immutable queued content and separate cancellation. A public success must not hide private failure, and vice versa.

## Message Composer and Preview

Evidence: R05/R06 and local private/public inspectors plus the local test run. Rich message type controls not opened in the reference are proposals or follow-up verification work.

### Message Text and Formatting

**Partial · P1 · observed.** Ours supports plain text/newlines, one variable and a link; reference shows formatted variable tokens, message blocks and CTA/subscription elements. Add block-based composition and token insertion. Do not promise arbitrary rich-text rendering that a channel cannot send.

### Character Limits and Validation

**Keep/extend · P0 · source.** Current limits: DM text 900, public variant 1,000, expanded DM plus link 1,000, fallback 60. Preserve checks and display the actual applicable rule near each field. Reference limits were not measured; future blocks need provider-specific validation and expansion checks.

### Personalization and Custom Fields

**Partial · P1 · observed/source.** Only {{first_name}} is supported locally. Reference has field tokens and a separate custom-field system. Add a searchable typed variable picker, fallbacks, unknown-field errors and safe preview values; never show unresolved internal placeholders to recipients.

### Buttons and Quick Replies

**Missing · P1 · observed/unverified quick replies.** A real button is visible in the reference; quick-reply details were not inspected. Add URL/postback buttons first, then validate quick-reply limits/payloads per channel. Include button output ports, text limits and recipient-interaction events.

### Images, Video, Audio, and Files

**Missing · P2 · observed/unverified detail.** Reference subscription block has an optional image upload; full media composer was not opened. Add secure uploads, file/type/size validation, accessible previews and provider delivery states. Store media references on published revisions and queued jobs.

### Cards, Galleries, and Other Message Types

**Missing · P2 · observed entry points.** Reference Payments describes Buy Buttons in Card/Gallery/List/Media Template elements; their composers were not tested. Implement each through a typed channel capability model, with carousel preview and validation. Avoid exposing a universal gallery that unsupported channels cannot deliver.

### Message Ordering

**Missing · P1 · unverified detail.** Ours has one private message. Add ordered blocks, insert/move/delete operations, undo and stable IDs. Define whether blocks form one provider payload or sequential sends; persist order and resumable progress rather than assuming atomic multi-message delivery.

### Channel-Specific Message Appearance

**Partial · P1 · observed.** Local preview changes the channel icon but is a generic bubble. Add distinct supported Instagram/Messenger layouts, accurate CTA/media treatment and private-reply context. Label preview approximations; exact native rendering cannot be proved from the builder alone.

### Public Reply Preview

**Keep/adjust · P1 · observed.** Local preview includes a public variant selector and text. Improve comment-thread context and show which variant is being inspected. Preserve random live selection and safe personalization; preview selection must not set the live random choice.

### Private Message Preview

**Keep/extend · P1 · observed.** Local bubble renders fallback/name and appended URL. Add channel framing and structured block/button previews when implemented. Let the user choose draft versus published content and keep the test's sample contact distinct from stored customer data.

### Sample Comment Input

**Keep · P1 · observed.** Local preview accepts comment text and Run local test; a matching test returned an explanation without sends. Retain this fast test, add example edge cases and clear prior results when any matching input changes.

### Sample Post and Nested Reply Inputs

**Keep · P1 · observed/source.** Local simulator includes comment post ID and Reply to another comment. Preserve them and show their effect on scope/depth. Add explicit channel/account context rather than making users infer which rule configuration the test evaluated.

### Sample Contact and Personalization Inputs

**Partial · P1 · observed.** Local test accepts a simulated verified first name. Add typed sample custom fields, tags and consent/window state when those features exist. Keep simulated values labeled and isolated from real contact profiles and live counters.

### Match Results and Explanations

**Keep/extend · P1 · observed/source.** Shared local evaluator explains scope, exclusions, depth and disabled conditions. Add a structured evaluation trace for complex branches and distinguish matched-but-undeliverable from not-matched. Preserve the same rules in simulation and worker execution.

### Interactive Flow Testing

**Missing · P1 · observed reference entry.** Reference exposes Test; ours tests matching once. Add button clicks, input answers, conditions, waits and handoff to a deterministic simulator with reset/step history. Full Manychat simulator semantics were not executed.

### Preview Data and Live Statistics

**Keep · P0 · observed/source.** Ours correctly says No sends and creates no contacts/runs/jobs/metrics. Preserve this isolation for all new simulation features. Show preview/test state separately from recorded accepted, delivered, read or click events.

## Basic Automations, Keywords, and Rules

Evidence: R07/R12 and Display preferences. These modules are absent locally; the reference's Keywords/Rules lists were hidden by preferences and were not enabled during the audit.

### Basic Automations Overview

**Missing · P1 · observed.** Reference Basic lists Collect Opt-Ins, Main Menu, Conversation Starters, Welcome Message and Default Reply with setup/live states. Add a channel-aware Basic module with cards linking to real settings/flows, readiness and enabled status.

### Welcome Message

**Missing · P1 · observed.** Reference Messenger settings offers create/select existing reply and explains the Get started entry. Add default welcome-flow assignment and inbound-start processing. Keep referral/ad-specific starts from incorrectly triggering the generic welcome path.

### Default Reply

**Missing · P1 · observed.** Reference configures a response when no keyword is recognized. Implement an unmatched-DM fallback with a configurable assignment, loop/rate controls and human-handoff awareness. This requires inbound DM events; comment matching cannot substitute for it.

### Conversation Starters

**Missing · P2 · observed.** Reference exposes an Edit control and explains FAQ-style entry buttons for new chats. Add channel-supported starter labels and target flows, preview and provider synchronization. Verify channel limits and availability before enabling.

### Persistent Menu

**Missing · P2 · observed.** Reference Main Menu has an Edit entry distinct from conversation starters. Add supported menu items, target actions, ordering, validation and provider sync status. The precise menu editing dialog was not inspected.

### Opt-In and Opt-Out Automations

**Missing · P0/P1 · observed.** Reference Messenger describes fixed Start/Subscribe and Stop/Unsubscribe system keywords. Add consent/subscription events and configurable actions with channel-specific rules. Opt-out must suppress future eligible campaign/sequence sends even if an automation is already scheduled.

### DM Keyword Triggers

**Missing · P1 · observed entry points.** Reference mentions keyword matching for direct messages; ours matches post comments only. Add a distinct DM trigger family, matcher, priority policy and inbound-event processing. Do not reuse comment scope or private-reply eligibility blindly.

### Referral URL Triggers

**Missing · P2 · observed.** Existing reference flow has a referral-link entry and per-trigger metrics. Add scoped referral payloads/links, target selection and acquisition attribution. Verify link format and provider behavior separately; no reference referral link was invoked.

### Ad Triggers

**Missing · P2 · observed entry points.** Reference audience lists Facebook Ads widgets and Integrations describes TikTok ad-trigger use. Add provider-specific ad entry mapping only after approval/events are supported. Exact setup screens, ad placement behavior and attribution were not tested.

### Contact Event Triggers

**Missing · P2 · observed.** Reference flow contains a contact event with a Date/Time description. Add typed contact-change events, event deduplication, re-entry rules and loop protection. Detailed reference event choices remain unverified.

### Date and Time Triggers

**Missing · P2 · observed.** Date/Time occurred is visible in the reference library. Add durable timezone-aware scheduling, missed-run/restart policy, cancellation and eligibility checks. Specify recurrence and daylight-saving behavior deliberately; the reference scheduling dialog was not opened.

### Keywords Management

**Missing · P2 · observed setting.** Display preferences offers Show Keywords section. Add a searchable DM-keyword list with channel, match mode, linked flow and state, backed by the same trigger model. Do not duplicate comment keyword data into a disconnected second system.

### Rules Management

**Missing · P2 · observed setting.** Display preferences offers Show Rules section. Define an event-condition-action rules module with validation, execution history and dependency management. Reference rule editing was not inspected, so its precise event/operator catalog remains follow-up work.

## Sequences

Evidence: R07. Opened the sequence list and existing editor: Active, Message, Sent, Clicks, Open Rate, CTR, After 1 day, Create New Reply/Select Existing and + Message. No step was changed.

### Sequence List and Creation

**Missing · P2 · observed.** Reference list shows Name, Subscribers, Messages, Open Rate and CTR plus New Sequence. Build a scoped sequence list/create flow, status, search and empty state. Metrics must come from enrollment/execution events rather than message-template counts.

### Sequence Editor and Message Order

**Missing · P2 · observed.** Reference editor has ordered scheduled messages and create/select-existing content actions. Add stable step IDs, linked flow/message selection and reorder/delete controls with downstream consequences. Reuse structured composition instead of maintaining an unrelated editor.

### Delays and Scheduling

**Missing · P2 · observed.** Existing reference step says After 1 day. Add durable per-enrollment due dates, timezone-aware send windows and restart/cancellation behavior. Enforce provider eligibility again at execution; a sequence delay does not grant permission to message.

### Enable and Disable Sequence Steps

**Missing · P2 · observed.** Reference has an Active column. Add per-step enablement separate from sequence publication, clear draft/live state and a defined policy for already-scheduled enrollments. Turning off a step must cancel or skip pending work consistently.

### Subscriber Enrollment and Removal

**Missing · P2 · observed entry/source gap.** Reference list/audience shows sequence subscribers. Add explicit/manual and automation-driven enrollment, deduplication, progress, exit/re-enrollment rules and removal. Unsubscribe/handoff/deletion must stop applicable pending messages.

### Sequence Performance

**Missing · P2 · observed.** Reference exposes sent/click/open/CTR at step level and subscribers/messages at list level. Store enrollment, reached-step and actual send/receipt/click events with dates and denominators. Show unavailable receipts as unavailable; no data is not a measured 0% success rate.

## Contacts and Audience

Evidence: R08, local contact list/detail and contacts API/source. Reference table/sidebar were visible; individual reference contact records and bulk/import/export mutations were not opened. Filter controls were visible, but the expanded filter menu could not be reliably opened in this run.

### Contact List and Columns

**Partial · P1 · observed.** Reference table has Avatar, Name, Gender, Status and Subscribed; ours has Name, Channel, Subscription, Tags and first/last observed. Add configurable columns and permitted profile data where useful. Do not invent gender or copy historical counts into our workspace.

### Contact Search

**Keep/adjust · P1 · observed/source.** Local scoped name/channel-ID search exists. Add debounced or explicit submit behavior consistently, clear-query state and highlighted results. Broader email/phone/field search depends on implementing and indexing those attributes.

### Channel and Subscription Filters

**Missing · P1 · observed/source.** Reference shows subscribed status and a display preference to hide unsubscribed/visitors. Ours has only search/tag filters. Add channel/account and explicit consent-state filters, including unknown, without treating comment authors as subscribers.

### Tag Filters

**Keep/extend · P1 · observed.** Both offer tag navigation and counts; ours filters by one tag. Add include/exclude and multi-tag conditions in an advanced filter builder. Define whether counts are workspace totals or current-query matches and keep them consistent.

### Advanced Filter Conditions

**Missing · P1 · unverified reference detail.** A reference Filter entry exists, but its expanded menu was not verified in this run. Add typed field/tag/channel/consent/time conditions and AND/OR groups as proposed functionality; inspect the reference operators before claiming exact parity.

### Sorting and Pagination

**Partial · P1 · observed/source.** Reference loads contacts with Load More; ours has server-side 25-row pages. Keep server pagination and add stable sort choices, total/page context and indexed queries. Choose pagination intentionally; matching Load More is a presentation choice.

### Contact Selection and Bulk Actions

**Missing · P1 · observed.** Reference has checkboxes, selected/total count and Bulk Actions. Add page/all-matching selection, bulk tag operations and authorized exports; destructive and messaging operations require explicit scope/review. Exact reference bulk options were not inspected.

### Contact Creation

**Missing · P2 · observed.** Reference has Create New Contact; ours only creates identities from matching events. Add validated manual creation for supported identifiers and consent provenance, without fabricating a messaging identity or granting subscription from data entry alone.

### Contact Import and Field Mapping

**Missing · P2 · observed entry.** Reference has Import; its wizard was not submitted. Add file validation, preview/mapping, duplicate resolution, error report and consent/source columns. Import into a job with progress and scoped access; never auto-send to newly imported records.

### Contact Export

**Keep/extend · P1 · source.** Our workspace CSV export exists, with 10,000-contact cap and spreadsheet-formula neutralization. Add filtered/selected export and visible cap/progress/error feedback. Reference export format was not inspected; do not claim matching columns.

### Contact Deletion and Data Erasure

**Missing · P0/P2 · unverified reference detail.** Define delete versus erasure, affected histories, queued work, media and retention. Add scoped confirmation, cancellation of pending sends and audit evidence. A table-row delete alone is insufficient for the contact lifecycle.

### Contact Profile and Avatar

**Partial · P1 · observed/source.** Our detail dialog shows identity, subscription, tags and automation runs; local avatar is an initial. Add a richer contact sidebar/profile and provider avatars when permitted. Reference individual profile layout was not opened, so treat exact tab/section layout as unverified.

### Channel Identities and Account Association

**Keep/extend · P0 · source.** Local identities are scoped by platform/account/person. Preserve this isolation. Add explicit account labels and identity linkage only through verified evidence; do not merge two people because their display names match.

### Contact Subscription and Consent

**Partial · P0 · observed/source.** Ours truthfully stores unknown for comment-acquired contacts; reference shows subscription states/lists. Add channel-specific consent events, source/time, opt-out and eligibility. Separate account contact existence from permission for campaigns or ongoing messages.

### Acquisition Source and Attribution

**Partial · P1 · observed.** Local detail has first observation/run history; reference groups acquisition Widgets. Persist trigger, automation/revision, publication/referral/ad source and time, with drill-down and retention rules. Do not overwrite original acquisition whenever a contact re-enters.

### Contact Tags and Tag Assignment

**Keep/extend · P1 · observed/source.** Local create/assign/remove/tag filters work. Add tag rename/delete management, bulk assignment and automation actions. Show dependency warnings for tags used by filters, rules and future sequences.

### Custom Contact Fields

**Missing · P1 · observed.** Reference has User Fields; ours has no arbitrary field definitions/values. Add typed workspace field schemas, contact value editing, validation and use in conditions/messages. Keep system identity/subscription fields distinct from user-created fields.

### Automation Run History

**Partial · P1 · source/observed local.** Local contact detail lists recent runs with automation links. Add revision, trigger, outcome and timestamps, pagination and deleted-flow labels. Preserve historical names/context so old runs remain understandable after edits.

### Conversation History

**Missing · P1 · unverified reference profile.** Ours has automation runs, not inbound/outbound conversation messages. Add a chronological message/event store with provider IDs, delivery states and channel context, shared with Inbox. Do not present job attempts as a complete conversation.

### Sequence and Subscription List Membership

**Missing · P2 · observed reference sidebar.** Reference audience groups sequences and subscription lists separately. Add membership records, source/time/status and scoped enroll/remove actions, with consent checks and pending-work cancellation on exit.

### Saved Segments and Audience Counts

**Missing · P2 · gated.** Reference Segments is upgrade-gated. Add named saved filter definitions and current counts, resolving membership dynamically. Do not snapshot stale recipient lists as permanently eligible audiences; expose refresh time and excluded/unknown states.

### Acquisition Widget Groups

**Missing · P2 · observed.** Reference sidebar groups Facebook Comment, Ad and Referral widgets with counts. Add trigger/acquisition-group navigation and drill-down based on stored attribution. Our tags are not a substitute for an immutable acquisition source.

## Tags and Custom Fields

Evidence: R13. Opened the reference User Field create dialog and Type menu: Text, Number, Date, Date & Time, True/False, Array. No field/tag was created.

### Tag List and Search

**Partial · P1 · observed.** Our tags live in Contacts and lack a management/search screen; reference has Tags in Settings. Add a searchable list with usage and links to affected contacts. Keep the quick-create entry in Contacts.

### Create, Rename, and Delete Tags

**Partial · P1 · source.** Create exists; rename/delete management is absent. Add validated unique names, rename propagation by stable ID and delete confirmation with usage/dependency consequences. Reference destructive operations were not performed.

### Tag Folders and Usage Counts

**Partial · P2 · observed/source.** Local tags show contact usage counts but no folders; reference Tags has New Folder. Add folders and clear count definitions, including zero-use tags. Prevent folder removal from accidentally deleting tags or contact assignments.

### Assign and Remove Tags

**Keep/extend · P1 · source.** Local contact-level operations exist. Add bulk and flow-action assignment with idempotent writes and audit history. Enforce workspace ownership of both contact and tag on every operation.

### User Fields

**Missing · P1 · observed.** Reference separates User Fields from Bot Fields, offers name search and a creation form with name/type/description/folder. Add a dedicated schema manager and per-contact values, plus rename/archive/delete dependency handling.

### Workspace and Bot Fields

**Missing · P2 · observed.** Bot Fields is a distinct reference tab. Define workspace-wide values separately from contact fields and secrets, with permissioned editing and typed defaults. Secret credentials must never become client-visible personalization fields.

### Field Types, Defaults, and Validation

**Missing · P1 · observed/unverified defaults.** Implement Text, Number, Date, Date & Time, True/False and Array as observed types. Define defaults, nullability, conversions and bounds deliberately; reference default/type-conversion behavior was not inspected. Validate server-side and preview formatted values.

### Field Usage in Filters and Automations

**Missing · P1 · observed purpose.** Reference field dialog explains storing and segmenting contact information. Add typed reads/writes, variable insertion and filter operators, with dependency checks before deletion/type change. Publish must reject unresolved field references instead of silently sending placeholders.

## Inbox and Live Chat

Evidence: R09. Reference inbox list/filter shell and behavior/assignment settings were inspected. No reference conversation was opened, avoiding read/assignment changes. Reader/composer details below are proposed requirements, not verified pixel parity. Our app has no inbox.

### Inbox Layout and Conversation List

**Missing · P1 · observed shell/proposed detail.** Reference uses folders, a conversation list and a large empty reader area. Build a list/reader/contact layout with channel badges, last message/time, unread state and list pagination. Contact context inside the reference reader was not opened.

### Conversation Search and Filters

**Missing · P1 · observed.** Reference exposes search/filter, Open Chats, Unread, Sort: Newest and All Channels. Add server-side scoped filtering, assignment/status/channel controls and persistent URLs. Exact advanced filter operators were not opened.

### Open, Closed, and Unread Conversations

**Missing · P1 · observed.** Reference behavior settings distinguish explicitly opened versus any-message conversations and describe Closed/Unassigned. Define independent open/closed and read/unread state, inbound reopening and counts. Opening a conversation must not silently assign it unless configured.

### Favorites, Labels, and Reminders

**Missing · P2 · observed.** Reference sidebar lists Reminders, Labels and Favorites. Add per-user favorites, workspace labels and scheduled reminders with clear ownership. Define reminder delivery and snooze semantics; reference reminder creation was not executed.

### Conversation Reader and Message History

**Missing · P1 · unverified detail.** Implement ordered inbound/outbound messages, channel/time separators, attachments, receipts and pagination. Share one message/event model with the contact profile; preserve provider ordering and duplicate suppression. Reference reader internals were not inspected.

### Reply Composer and Attachments

**Missing · P1 · unverified detail.** Add manual reply text, supported attachments and pending/sent/failed state with draft retention. Validate eligibility before sending and show uncertain outcomes without automatic replay. Match reference composer specifics only after a controlled reader inspection.

### Messaging Eligibility and Delivery States

**Missing · P0 · reference detail unverified.** Add a visible per-conversation channel window/permission state and blocked-send explanations. Human replies need their own supported provider policy, permissions and delivery records; a chat UI must not bypass initial-private-reply constraints.

### Contact Sidebar

**Missing · P1 · proposed layout.** Reuse contact identity, fields, tags, consent and acquisition context beside the conversation. Include automation/sequence state and links to detailed history. Reference individual-contact/sidebar arrangement was not opened, so exact sections need follow-up.

### Conversation Assignment and Unassigned Queue

**Missing · P1 · observed.** Reference describes Unassigned and assigned agents. Add claim/assign/unassign operations, concurrency protection and ownership audit events. Team members must have server-enforced access to conversations and permitted assignment actions.

### Agent Groups and Visibility

**Missing · P2 · observed.** Reference Team has Groups and Inbox Behavior can grant all-agent visibility or restrict access to new/assigned chats. Add groups, visibility rules and role checks across APIs, search, counts and exports; hiding rows client-side is insufficient.

### Human Handoff and Automation Pause

**Missing · P1 · observed.** Reference pauses automations during agent conversations for a chosen duration (30 minutes displayed). Add contact-level pause/handoff state, expiry and agent controls. Keep campaign/sequence eligibility and in-flight sends explicit when handoff occurs.

### Resume Automation

**Missing · P1 · observed purpose/unverified control.** Add explicit resume and timed expiration after handoff, preserving execution state and rechecking consent/windows. Reference exact resume control was not opened. Avoid replaying already executed steps or sending accumulated obsolete messages.

### Reopen and Reassign Conversations

**Missing · P1 · observed.** Reference settings can assign reopened conversations to the previous agent or move them to Unassigned. Add configurable behavior, unavailable-agent fallback and auditable transitions. Distinguish reopened inbound activity from agent-driven reopen actions.

### Canned Responses

**Missing · P2 · gated.** Reference has an upgrade-gated Canned Response area. Add searchable shortcuts, shared/personal ownership, variable preview and attachment compatibility. Selecting a response should prepare the composer rather than sending without review.

### Auto-Assignment Rules

**Missing · P2 · gated.** Reference describes Off/manual, Basic distribution among available members and Advanced group/member rules. Add availability/capacity, fair assignment, rule priority and reassignment safeguards. Detailed algorithm/runtime behavior was not verified.

### Inbox Notifications

**Missing · P2 · observed.** Reference configures messages assigned to me, new unassigned chats and assignment events. Add user-specific preferences, badges and delivery channels with permission-aware filtering. Avoid notifying users about conversations they cannot access.

## Broadcasts

Evidence: R10. Reference Drafts/History and creation entry points were visible with an Upgrade gate. Composer, audience, scheduling, cancellation and sending were not exercised. Our app has no broadcast subsystem.

### Broadcast List, Drafts, and History

**Missing · P2 · observed.** Reference separates drafts (Type/Name/Last Edit) from sent history (start, sent, delivered/read/clicked). Add a persistent broadcast entity with draft/scheduled/running/completed/cancelled states and separate history. Reuse saved content revisions.

### Create a Broadcast

**Missing · P2 · gated.** New Broadcast is visible, but creation was not executed. Add channel/message/audience selection and explicit draft creation, with prerequisites explained. Enable sending only after consent, eligibility, scheduler and provider delivery adapters are implemented.

### Create a Broadcast from an Automation

**Missing · P2 · observed entry.** Reference offers Broadcast From Automation. Add an eligible published-content picker and immutable snapshot/dependency review. Decide which automation steps are valid in broadcast context; comment triggers and initial private replies cannot simply be reused as proactive messages.

### Broadcast Message Composer

**Missing · P2 · unverified detail.** Reuse typed channel-specific message blocks and variables, with sample-recipient preview and validation. Separate template approval requirements from ordinary free-form composition for channels that require them; inspect the gated reference composer later.

### Audience Selection and Exclusions

**Missing · P0/P2 · unverified detail.** Add segments, include/exclude conditions, counts and a recipient preview. Evaluate eligibility at scheduling and sending, with explicit suppression reasons. Contacts from comments and CSV imports must not become opted-in broadcast recipients automatically.

### Subscription and Channel Eligibility

**Missing · P0 · observed subscription concepts.** Require recorded channel permission and any applicable subscription/template/window conditions per recipient. Keep unknown/excluded/opted-out counts visible. Research current provider rules before implementing delivery; reference UI labels alone are insufficient.

### Send Now and Schedule

**Missing · P2 · unverified detail.** Add immediate and timezone-aware scheduled starts, durable jobs, restart safety and rate limits. Define daylight-saving, late-start and content-freeze behavior. Recheck audience consent and provider permissions when jobs execute.

### Review and Send Confirmation

**Missing · P0/P2 · proposed.** Add a final review of channel, immutable content, audience, exclusions, estimated volume/cost and schedule. Confirmation creates one auditable dispatch operation; prevent double submissions and report partial recipient failures rather than claiming an all-or-nothing send.

### Cancel a Broadcast

**Missing · P0/P2 · unverified reference.** Define cancellation for scheduled/running work, stop pending recipients and show already-sent/in-flight counts. Do not promise recall. Record who cancelled and when; cancelled schedules must stay cancelled after worker restart.

### Broadcast Progress and Recipient Outcomes

**Missing · P2 · observed history/unverified progress.** Add queued/processing/accepted/failed/review/suppressed recipient states and progress timestamps. Resume jobs safely after interruption and retain ambiguous sends for review without automatic replay.

### Broadcast Performance

**Missing · P2 · observed.** Reference history can show n/a for unavailable receipts. Add sent/delivered/read/clicked counts only from supported events, denominator definitions and date/channel breakdowns. Keep absent metrics unavailable instead of converting them to zero.

## Insights and Reporting

Evidence: R01/R05/R06/R10. Reference Insights shows channels, date-scoped active/inactive/total contacts and Messenger demographics; published flow views show per-trigger/per-step metrics. Our reporting is aggregate operational data.

### Insights Overview

**Missing · P2 · observed.** Add a real Insights destination and Home link, with channel cards, contact trends and automation outcomes. Keep operational delivery inspection separate. Scope all aggregates to the workspace and expose freshness/availability.

### Date Range and Timezone Controls

**Missing reporting · P1 · observed.** Reference Insights displays a date range; local settings already store timezone. Add date controls and consistent timezone boundaries across reports/exports. Preserve UTC storage and apply workspace timezone at query/display boundaries, including daylight-saving transitions.

### Active, Inactive, and Total Contacts

**Partial · P1 · observed.** Ours counts identified contacts without a dated activity model. Add a documented active-contact definition, dated interaction events and comparable inactive/total values. Reference categories were visible, but its internal active-contact calculation was not established.

### Channel Performance

**Missing · P2 · observed.** Reference Insights lists connected providers/accounts and contacts. Add per-channel contact acquisition, automation runs, accepted sends and supported receipts for a chosen period. Do not mix contacts identified since our release with all historical provider audience totals.

### Audience Demographics

**Missing/optional · P3 · observed.** Reference shows Messenger-only language/gender distributions. Add only lawful, provider-supplied or explicitly collected data, with unknown categories and channel limitations. Do not infer demographics from customer names or treat this as required for core comment automation.

### Automation Runs and Unique Contacts

**Partial · P1 · observed/source.** Local run and distinct identified-contact counts already exist in results. Add period/trigger breakdowns and library columns, with clear tracking-start limits. Distinguish repeated runs, recipient identities and actual successful messages.

### Captured Emails and Phone Numbers

**Missing · P2 · observed.** Reference flow metrics include Emails/Phones. Implement capture fields, validation, consent/source and event attribution first. Count confirmed captures distinctly from existing field values or imported contacts, and show total/unique definitions.

### Trigger and Node Performance

**Missing · P2 · observed.** Reference supports All triggers and step reached/sent/receipt/click tables. Add stable trigger/node IDs in execution events and revision-aware attribution. Historical revisions must remain interpretable after graph edits.

### Sent, Delivered, Read, and Failed Messages

**Partial · P0/P2 · observed.** Ours truthfully shows Accepted by Meta and failures/review. Add provider receipt ingestion/correlation where supported, with event deduplication and timestamp ordering. Never relabel accepted API requests as delivered/read.

### Link Clicks, Button Clicks, and CTR

**Missing · P2 · observed.** Reference has button CTR and total/unique clicks. Add postback click events and a privacy-aware redirect tracker for supported URL clicks. Define sent/delivered/opened denominator choices; do not compare percentages with different denominators.

### Link Shortening and Tracking

**Missing · P2 · observed.** Reference General has a shortener setting and explains that disabling it removes CTR data. Add an explicit tracking preference, stable published links, safe redirects and availability labels. Preserve destination links when tracking is disabled.

### Report Export

**Missing · P2 · observed purpose/unverified format.** Reference timezone copy mentions exported data, but report export controls/formats were not inspected. Add date/filter-aware CSV with metric definitions, timezone and unavailable values. Keep report exports distinct from the existing contacts CSV.

### Data Freshness and Unavailable Metrics

**Keep/extend · P0 · observed.** Reference Home shows updated date and delayed/no-data messages; ours labels missing receipts clearly. Add query freshness/tracking-start labels and distinguish loading/error/no data/unavailable. Remove stale blanket “no verified outcome yet” copy when evidence state later changes.

## Delivery Activity

Local operational feature comparison: inspected /activity, a successful job's Delivery details, /settings/logs and API/source. Manychat exposes logs and flow statistics, but a matching worker/queue/manual-review screen was not found. Preserve this app-specific operational functionality rather than removing it for visual parity.

### Activity Table and Row Details

**Keep/extend · P1 · observed local.** Current table shows automation, author, public/private action, outcome, time and Inspect. Add channel/account, trigger/run linkage and concise error hints where useful. Preserve independent public/private outcomes and avoid exposing unnecessary personal data.

### Search and Outcome Filters

**Partial · P1 · source.** Search and status filters exist but only filter the latest loaded 100 jobs in the browser. Move them into scoped server queries over retained history, add date/channel/automation filters and show result counts. Label any retained limits explicitly.

### Refresh and Pagination

**Partial · P1 · observed/source.** Refresh exists. Activity remains latest-100 without page controls; the page parameter currently paginates audit logs, not deliveries. Implement stable delivery pagination/cursors and server filtering. Do not advertise complete history access until that endpoint changes.

### Worker Health and Heartbeat

**Keep/adjust · P0 · observed/source.** Current UI shows recent/no recent heartbeat and last cycle. In this audit the worker was intentionally stopped. Add actionable degraded-state copy and distinguish global worker heartbeat from workspace-specific queue blockage; do not claim heartbeat proves delivery.

### Queue Status and Counts

**Keep/extend · P1 · observed/source.** Workspace queue counts already exist, including retained sent records. Separate pending/processing backlog from historical outcomes, show oldest pending age and retry due times, and explain stale processing/review states.

### Public Reply and Private Message Records

**Keep · P0 · observed.** Separate records exist and were inspected. Keep distinct provider IDs, attempt histories and outcomes; link both to their shared comment/run without collapsing partial success into one success/failure badge.

### Delivery Detail Dialog

**Keep/extend · P1 · observed.** Current dialog includes outcome, automation, revision, comment, persisted text, attempts and error/review note. Add channel/account, node/run, relevant timestamps and sanitized provider response details. Preserve readable message wrapping and keyboard dismissal.

### Saved Message Content and Revision

**Keep · P0 · observed/source.** Persisted queued text/revision are visible, including fallback expansion. Keep immutable snapshots through draft changes, retries and restored revisions. Explain legacy records with missing revision/text instead of filling them from the current draft.

### Attempts and Error Details

**Partial · P1 · observed/source.** Current detail exposes attempt count and final error, not an ordered attempt timeline. Store per-attempt start/end, outcome, sanitized error and next retry information. Never display authorization headers or raw provider tokens.

### Retry Failed Deliveries

**Partial · P0 · source/unverified reference.** Worker retries explicit transient failures with backoff; no manual retry UI exists. Add manual retry only for positively known non-delivery failures, with eligibility checks and audit. Do not offer a generic Retry button for uncertain sends.

### Uncertain Deliveries and Manual Review

**Keep · P0 · source.** Review status and resolution form already exist; no uncertain record was mutated during inspection. Preserve manual verification, no automatic resend and concurrency checks. Make the queue/filter easy to find and explain what evidence the operator must check.

### Mark as Sent or Close a Delivery

**Keep · P0 · source.** Current choices are Confirmed sent in Meta and Close without counting a send. They record outcomes only. Keep explicit evidence notes and prohibit re-resolving an already closed review item; do not add a hidden send operation to these actions.

### Review Notes and Resolution History

**Partial · P1 · source.** The final note replaces job error text and an audit action records resource/time; a complete immutable review timeline is absent. Add reviewer identity, original uncertainty reason, evidence, time and outcome in separate records while keeping original attempt errors.

### Pending Delivery Cancellation

**Partial · P0 · source.** Pause/disable/Trash/disconnect cancel pending jobs indirectly; there is no individual cancel control in Activity. Add scoped single/bulk pending cancellation with confirmation and audit. Clearly explain that already in-flight provider requests may complete.

## Channel Connections

Evidence: R12 and local Channels/Instagram introduction. No connection, health check, permission refresh, disable or remove action was executed. Current Meta approval/hostname issues are separate from UI parity.

### Channel Catalog and Connection Cards

**Partial · P1 · observed.** Local catalog has Instagram/Facebook with saved identity and actions; reference lists seven channel categories. Add a capability-backed catalog and consistent connected/disconnected/error states. Mark later channels unavailable until their full authorization and delivery adapters exist.

### Connection Introduction and Requirements

**Keep/adjust · P1 · observed.** Local Instagram introduction already explains Meta authorization, Page selection and return. Condense repetitive developer-readiness wording and present account requirements/actionable help. Retain the distinction between workspace access and Meta permission.

### Instagram Connection

**Partial/verify · P0 · observed/source.** Current implementation uses professional Instagram through a linked Facebook Page. Reference has a disconnected Instagram Connect entry. Verify the real consent/discovery/selection flow against an eligible account separately; this audit did not authorize one.

### Facebook Page and Messenger Connection

**Partial/verify · P0 · observed/source.** Both products have Messenger/Page concepts; our saved Page is visible. Verify Page tasks, subscriptions, callback and actual eligible-recipient delivery with explicit live-test scope. Saved credentials alone do not establish all permissions.

### Meta Authorization and Permissions

**Keep/verify · P0 · source.** Keep official provider authorization, one-time workspace-bound state and server-only encrypted credentials. Add per-permission readiness/errors after real callbacks. Current Meta permission approval must be researched before implementation changes; Manychat's approval cannot be reused.

### Page and Instagram Account Selection

**Keep/adjust · P1 · source.** Our pending selection flow exists. Improve identity thumbnails, eligible/ineligible reasons, empty lists, refresh and selected-state clarity. Preserve authenticated-workspace scope and expiring one-time pending records; do not expose another workspace's authorized assets.

### Authorization Cancellation and Errors

**Partial/verify · P0 · source/unverified runtime.** Add clear declined-permission, expired-state, lost-session and missing-asset outcomes with safe retry/back links. Preserve existing connections on cancellation. These provider branches were not executed in this audit.

### Connection Success and Return Navigation

**Partial/verify · P1 · source.** After selection show identity, enabled state, next automation action and the originating workspace/page. Keep canonical-origin handoff and return paths stable. Live provider success/return navigation was not revalidated here.

### Account Identity and Connection Health

**Keep/extend · P0 · observed.** Our card shows identity, Not checked, associated automations and health caveats. Add last-check time and distinguish identity access, messaging permission, webhook subscription and known delivery evidence. A single green “connected” state would hide these differences.

### Refresh Permissions and Reconnect

**Keep/verify · P0 · observed.** Both expose Refresh permissions. Keep refresh separate from new connection and preserve identity/automation references when updating credentials. Explain when reauthorization is required and handle returned permission loss without silently enabling affected flows.

### Enable and Disable a Channel

**Keep · P0 · observed/source.** Local disable retains encrypted credentials and pauses rules/cancels pending work; reference Messenger has Disable. Show consequences and distinguish channel enablement from publication/trigger state. Never auto-resume paused automations without an explicit defined policy.

### Remove a Connection

**Keep/clarify · P0 · observed/source.** Both expose Remove. Reference Messenger warns about deleting Facebook contacts; our local removal semantics differ. Describe our actual credential/rule/contact consequences explicitly, provide confirmation and explain provider-side revocation separately.

### Affected Automations Confirmation

**Keep/adjust · P0 · source.** Local affected-automation information/removal confirmation exists. Show names/counts and pending-send implications before disable/remove, with accessible links. Check impact server-side immediately before mutation to avoid stale counts.

### Expired or Revoked Access

**Partial/verify · P0 · source.** Add recognizable expired/revoked/permission-lost states on cards, affected flows and delivery records, plus reconnect guidance. Do not repeatedly retry permanent authorization failures. Real revocation was not induced in either product.

### Alternate Instagram Connection Methods

**Missing/verify · P2 · prior evidence.** The earlier audit recorded Meta, Instagram and Meta Business Suite alternatives; this run did not reopen that method chooser. Our app supports Facebook Login for Business only. Reinspect current options and implement each only with its own supported approval/callback/token lifecycle.

### TikTok Connection

**Missing · P3 · observed.** Reference shows TikTok introduction and Connect. Add eligibility/onboarding, official authorization, webhook handling, identity/token lifecycle and delivery capabilities as a separate integration. The actual reference connection flow was not executed.

### WhatsApp Connection

**Missing/verify · P3 · gated/unverified this run.** WhatsApp is visible in reference navigation and earlier evidence recorded an upgrade gate. The guessed lowercase settings hash did not open its channel body in this run; do not treat that fallback page as WhatsApp behavior. Reinspect via its actual UI before specification.

### SMS Connection

**Missing · P3 · gated.** Reference SMS introduction has Upgrade and Connect. Add provider/number provisioning, consent/opt-out, country eligibility, usage/cost and delivery receipts before enabling. No number was provisioned and exact setup steps remain unverified.

### Email Connection

**Missing · P3 · gated.** Reference Email introduction has Upgrade and Connect. Add sender/domain verification, audience consent, unsubscribe/suppression, delivery feedback and reputation controls. Keep marketing email separate from Clerk authentication mail.

### Telegram Connection

**Missing · P3 · observed introduction.** Reference shows Telegram relationship/automation copy and Connect. Add bot authorization, token protection, webhook/inbound lifecycle and eligibility-aware messaging. The actual token-entry/setup UI was not opened.

## Channel-Specific Settings

Evidence: R12/R07/R15. Messenger settings were directly inspected; other-channel configurations behind disconnected/setup states were not exposed. Our app currently has shared channel cards, not per-channel settings pages.

### Instagram Settings

**Missing beyond connection · P2 · gated reference.** Add a provider-specific settings route after connection, with supported defaults, trigger/message capabilities and permission controls. Reference connected-Instagram settings were unavailable; do not clone Messenger settings under a different icon.

### Messenger Settings

**Missing beyond connection · P1 · observed.** Reference combines greeting, lists, fallback/welcome/menu/starters, opt-in/out, personas, keyboard, conversions and connection controls. Split these into clear sections, reusing shared flow selection and provider sync state.

### Messenger Greeting and Keyboard Behavior

**Missing · P2 · observed.** Reference Greeting Text has preview/save and Keyboard Input controls. Add validated greeting preview, supported provider synchronization and keyboard behavior settings with consequences. Validate current provider support before exposing switches.

### Messenger Personas

**Missing · P2 · observed.** Reference can show team member name/profile picture during Inbox conversations. Add per-agent personas after team/inbox support, with server-side identity mapping and provider capability checks. Do not expose personal agent identity by default without a product decision.

### Messenger Subscription Lists

**Missing · P2 · observed.** Reference settings and messages support Messenger Lists, including subscription UI. Implement lists, recipient opt-in evidence, allowed cadence and opt-out lifecycle using current supported policy. The reference's “after 24-hour” copy is not sufficient implementation guidance.

### Messenger Utility Message Templates

**Missing · P3 · gated.** Reference names Utility Message Templates with Upgrade. Reinspect creation/approval/status controls with access, then implement supported provider template management and eligibility. Do not assume ordinary saved text is an approved utility template.

### WhatsApp Settings and Message Templates

**Missing · P3 · unverified.** Specify approved template language/category/status, sender identity, opt-in and usage only after the channel is integrated and current provider docs reviewed. Reference connected-channel/template UI was not accessible in this audit.

### TikTok Settings

**Missing · P3 · gated by connection.** Define identity, supported message/trigger types, permission health and disconnect behavior after integration. The introduction alone does not establish supported comments, follow-ups or reporting, so keep these capabilities unverified.

### SMS Settings

**Missing · P3 · gated.** Add numbers, sender identity, consent/STOP handling, geographic restrictions, usage and cost preferences with provider-specific validation. Reference detailed SMS settings were not inspected.

### Email Settings

**Missing · P3 · gated.** Add verified domains/senders, reply-to, footer/unsubscribe settings and suppression status. Keep email-channel configuration separate from personal notification email and authentication identity. Reference detailed controls were not inspected.

### Telegram Settings

**Missing · P3 · gated by connection.** Add bot identity/token rotation, webhook health, supported commands/menu and disconnect behavior based on actual API capabilities. Exact reference settings remain unverified.

### Ads and Conversion Tracking

**Missing · P2 · observed.** Reference Messenger has Meta Conversions API dataset connection and event-manager entry. Add explicit authorization, supported conversion events, attribution settings and data-sharing preferences. Do not echo reference “no PII” claims without validating our payloads.

## AI Features

Evidence: R16 and AI-provider cards in R15. Reference AI introduction is Beta for Instagram with Test AI/Get Manychat AI; no knowledge editor, setup or actual AI conversation was executed. AI provider connectors and Manychat AI are separate concepts.

### AI Overview and Setup

**Missing · P3 · observed/gated.** Add an AI overview explaining supported channels, purpose, setup dependencies, model/usage and human fallback. A Test AI button must open an isolated test flow; production activation needs explicit configuration.

### AI Replies

**Missing · P3 · observed description.** Reference describes answering from shared knowledge. Implement retrieval-backed responses, source freshness, channel eligibility and escalation controls, with quality evaluation before release. A generic model API call is not equivalent to this product behavior.

### AI Comments

**Missing · P3 · observed description.** Reference describes tone-controlled replies to positive comments. Add explicit matching/safety criteria, rate limits, preview and independent public-action records. Keep private messages and public replies separately configurable; detailed reference moderation behavior is unverified.

### AI Goals

**Missing · P3 · observed description.** Reference names goals such as leads/followers/clicks. Add configurable measurable outcomes, permitted actions and confirmation boundaries. Do not report goal completion from generated text alone; use actual field, click or provider events.

### Knowledge Sources and Content Management

**Missing · P3 · unverified detail.** Add source documents/URLs/text, ingestion status, updates, deletion and retrieval testing with access controls. Reference source types/limits were not opened. Keep customer/workspace data isolated in indexing and retrieval.

### Tone and Response Instructions

**Missing · P3 · observed description.** Add voice guidance, language, response length, exclusions and examples with preview/versioning. Treat knowledge content as data and keep application action permissions separate from editable tone instructions.

### AI Testing and Preview

**Missing · P3 · observed entry.** Reference exposes Test AI. Add simulated conversations with source traces, missing-knowledge/handoff cases and reset, without real sends or metrics. Exact reference testing interface remains unverified.

### Enablement and Channel Availability

**Missing · P3 · observed.** Reference explicitly labels AI Beta for Instagram. Use capability/entitlement gates and per-channel enablement with visible state. Do not advertise AI execution for our unimplemented channels merely because a provider connector exists.

### Human Fallback and Handoff

**Missing · P1 dependency/P3 AI · unverified detail.** Add escalation for uncertainty, unsupported requests and user demand, preserving context and pausing automation. Depends on Inbox/team availability; an error message alone is not a completed handoff.

### AI Usage and Limits

**Missing · P3 · unverified detail.** Add measured requests/tokens or product units, limits, cost controls and exhausted-budget behavior. Keep provider credentials server-side and report usage accurately; reference pricing/quota details were not inspected.

## Settings and Administration

Evidence: R11/R13/R14/R15 and local settings/access/logs. Reference categories are much broader; local settings currently have General, Channels, Logs and Workspace access.

### Settings Navigation and Categories

**Partial · P1 · observed.** Reference groups Main, Billing, Inbox, Channels, Automation and Extensions. Add grouped navigation as functional modules arrive, with direct URLs and persistent selected state. Keep unavailable features explicit; empty or nonfunctional settings pages are not parity.

### Workspace Name and General Settings

**Keep/extend · P1 · observed/source.** Local editable workspace name exists. Preserve validation and save feedback. Reference General emphasizes timezone, URL shortener and account lifecycle; move profile identity and channel-specific settings to their own destinations instead of expanding one undifferentiated form.

### Workspace Timezone

**Partial · P0/P1 · observed/source.** Ours accepts an IANA zone; reference shows a searchable-friendly human label with UTC offset. Add friendly selection/validation and apply it consistently to library/editor/version/channel timestamps, not only contacts/logs. Test daylight-saving and export boundaries.

### Navigation and Display Preferences

**Partial · P1 · observed.** Local General stores compact navigation. Reference Display adds Keywords/Rules tabs, template chooser and subscribed-contact visibility. Add personal/workspace preference ownership and reusable controls as those modules arrive; avoid using a global workspace preference for a purely personal view choice without deciding scope.

### Template Chooser Preferences

**Missing · P2 · observed.** Reference has Show Templates modal for New Automation. Add a user preference to choose catalog-first or direct scratch creation once the catalog exists, with an always-visible Templates entry so skipping the modal never hides templates.

### Subscribed Contact Display Preferences

**Missing · P1 · observed.** Reference can hide unsubscribed contacts and visitors. Add an explicit default contact filter with a visible active-filter indicator and a way to view unknown/unsubscribed records. Do not hide consent uncertainty or alter stored subscription state.

### Workspace Access Screen

**Keep/extend · P1 · observed.** Our access page accurately explains identity, ownership, service stage and connection readiness. Retain it, add member/role/invitation management when implemented and separate operational deployment detail from ordinary member-facing settings.

### Service and Connection Readiness

**Partial · P0 · observed.** Current readiness copy is largely static and repeatedly says live delivery remains unverified despite retained accepted records. Model configuration, authorization, subscription checks and observed delivery evidence separately with timestamps. Preserve uncertainty, but replace stale blanket claims with actual known state.

### Team Member List

**Missing · P1 · observed.** Reference shows members, one Owner, Inbox seat and Billing columns. Add member identity, role, invitation/active state, seat entitlement and allowed actions. Scope list visibility and mutations to explicit roles.

### Team Invitations

**Missing · P1 · observed entry.** Reference has Invite New Member. Add email/link invitations, expiry, acceptance, revoke/resend and duplicate-membership handling. Inviting must not grant access until an authenticated identity accepts under the defined policy.

### Roles, Permissions, and Ownership Transfer

**Missing · P0/P1 · observed.** Reference describes one owner and transfer responsibilities. Implement a documented permission matrix, single-owner invariant and atomic transfer with confirmation. Enforce permissions on all APIs, downloads, jobs and pending provider-selection records; UI hiding alone is insufficient.

### Team Groups and Inbox Seats

**Missing · P2 · observed.** Reference has Groups and seat/billing columns, and plan usage shows Inbox seats. Add groups, agent availability/capacity and seat allocation tied to actual entitlements. Group removal/reassignment must preserve conversation access and avoid orphaned work.

### Personal Notification Preferences

**Missing · P2 · observed.** Reference notifications are personal, with assignee events and inbox conditions. Store preferences per member and workspace, with defaults and permission-aware channel availability. Distinguish these from customer automation sends.

### Browser and Desktop Notifications

**Missing · P2 · observed.** Reference shows disabled-browser-permission guidance. Add permission requests only after user interaction, clear blocked/unavailable states, event-specific options and in-app fallbacks. Do not request notification permission on every page load.

### Email and Channel Notifications

**Missing · P2 · observed.** Reference offers email, SMS, Telegram and mobile push plus phone ownership consent. Add verified destinations, opt-in/out and costs for implemented channels. Protect private conversation content and avoid sending notifications through unconfigured integrations.

### Operational Logs

**Partial · P1 · observed.** Local audit log table exists, with action/resource/time and 50-row pages. Add human-readable event descriptions, actor, outcome and relevant links, keeping internal IDs available on demand. Retain configuration and delivery-review events separately from provider errors.

### Log Search, Categories, and Time Filters

**Missing · P1 · observed/source.** Reference separates General/Facebook page restrictions; local logs only paginate. Add server-side action/category/actor/resource/date filters and search with accurate counts. Redact secrets and maintain consistent workspace timezone.

### Page Restriction Logs

**Missing · P2 · observed.** Reference has a Facebook page restrictions tab. Store actionable provider restriction/permission events and connect them to affected channels/flows. Distinguish provider warnings from ordinary transient job failures; exact reference event coverage remains unverified.

### Dynamic Request Logs

**Missing · P3 · observed text.** Reference empty state mentions Dynamic Block requests. Add request-node execution logs only after external requests exist, with status/duration, sanitized payload/response excerpts and correlation IDs. Never record API secrets or full sensitive bodies by default.

### Public API Credentials and Access

**Missing · P3 · gated.** Reference API key generation is a Pro feature. Our internal session APIs are not a public API product. Add scoped/revocable credentials, permissions, rate limits, usage/audit and documentation; show secrets once and keep them server-side.

## Billing and Plans

Evidence: R14 and upgrade labels across the reference. No checkout, payment-method or subscription mutation was opened. The displayed account is expired/Free; its limits/prices are account-specific observations, not a pricing recommendation for our app.

### Plan Overview and Upgrade Screens

**Missing · P3 · observed.** Reference shows current/expired plan, renewal entry, contact usage and seat usage. Add a plan/entitlement model and a clear overview only when commercial service is intended. Keep development/testing status separate from a fictitious paid plan.

### Feature Availability and Upgrade Prompts

**Missing · P3 · observed.** Reference badges appear on templates, logic, API, integrations and channels. Add server-enforced entitlements with consistent explanations and upgrade routes. Do not copy paywalls onto implemented free features without a deliberate pricing decision.

### Contact and Seat Usage

**Missing · P3 · observed.** Reference distinguishes active contacts, contact limit and Inbox seats. Define billable-contact activity, counting period, exclusions and seat allocation, then show measured usage with limits. A plain total-contact count is not necessarily a billing count.

### Subscription Management

**Missing · P3 · observed entry/unverified workflow.** Add provider-backed plan changes, renewal/cancellation, effective dates and webhook reconciliation. Exact reference change/cancel/proration workflows were not inspected. Do not present a successful subscription change before confirmed provider state.

### Payment Methods

**Missing · P3 · unverified.** Add hosted payment-method management through the selected billing provider, with authorized-role access and failure recovery. Reference method-entry details were not opened; no payment information should be stored directly in our app.

### Invoices and Billing History

**Missing · P3 · observed.** Reference has company/additional invoice information, Edit Invoice Details and View Billing History. Add accurate customer invoice data and provider-hosted downloadable invoices/history. Restrict access and preserve historical billing identities appropriately.

### Billing Permissions

**Missing · P0/P3 · observed.** Reference member table has a Billing column and owner description includes billing powers. Add explicit owner/billing-admin authorization for subscriptions, invoice data and payment methods. Enforce this on every endpoint rather than relying on settings navigation.

## Integrations and App Store

Evidence: R15. Provider cards and their described purposes/credential labels were visible, mostly upgrade-gated. None was authorized, tested or configured. All listed integrations are missing locally; cards alone would not complete them.

### Integration Catalog

**Missing · P3 · observed.** Reference lists provider cards, beta/upgrade labels and connection instructions. Add a searchable capability catalog with supported actions, setup requirements and actual connection state. Distinguish AI model connectors, CRM sync and ad-trigger integrations.

### Connect and Authorize an Integration

**Missing · P3 · observed entry points.** Add provider-specific OAuth/API-key flows with workspace-bound state, least necessary permissions, cancellation and expiring selection. Store secrets encrypted server-side; never request provider keys through ordinary chat or expose them to clients.

### Integration Settings and Field Mapping

**Missing · P3 · observed descriptions/unverified UI.** Add list/sheet/object selection, typed field mappings, required-value validation and a test operation before activation. Define conflict/upsert behavior and consent requirements. Exact reference mapping dialogs were not opened.

### Connection Health and Disconnect

**Missing · P3 · unverified detail.** Add last successful check, permission/expiry errors, reconnect and disconnect with affected-flow disclosure. Cancel pending connector operations consistently and retain sanitized history; do not silently leave flows pointing at removed credentials.

### Google Sheets

**Missing · P3 · gated.** Reference describes saving customer data to Sheets. Implement scoped authorization, spreadsheet/tab/range mapping, typed row writes and failure reporting. Specify append/upsert/deduplication semantics; uncertain writes must not be automatically duplicated.

### TikTok Ads

**Missing · P3 · gated/beta.** Reference describes clicks in Instant Messaging Ads starting WhatsApp/Messenger automation. Implement authorized ad-account linkage, validated trigger payloads and attribution after those channel runtimes exist. Detailed ad setup/provider event requirements were not executed.

### Flodesk

**Missing · P3 · gated/beta.** Reference describes creating/updating contacts using custom fields. Add consent-aware upsert, field mapping and list/workflow selection where supported. Record sync outcomes and duplicate/error behavior with current provider documentation.

### Hotmart

**Missing · P3 · gated.** Reference shows Connect Hotmart and digital-product copy. Determine the supported events/actions through further reference inspection and provider docs before specification. A generic credential form does not establish purchases, enrollment or delivery integration.

### ChatGPT

**Missing · P3 · gated.** Reference has an API Secret connection card. Add a server-side model connector, prompt/structured-output configuration, limits and mapped outputs. Keep this separate from the managed AI Replies/Comments product, with explicit usage/cost and privacy behavior.

### Claude

**Missing · P3 · gated/beta.** Reference exposes an API Secret connector. Add provider-specific model availability, request validation, timeouts, usage and safe field output mapping. Do not assume API syntax/capabilities match the ChatGPT connector.

### DeepSeek

**Missing · P3 · gated/beta.** Reference exposes an API Secret connector. Add the same product-level controls while validating its own authentication/model API and error semantics. Store per-workspace credentials and avoid leaking customer data across provider configurations.

### Klaviyo

**Missing · P3 · gated/beta.** Reference shows public/private key labels and contact/custom-field sync description. Implement supported authentication, consent-aware profile/list mapping and tested upsert behavior. Clarify which key is secret and redact all credentials in logs.

### ActiveCampaign

**Missing · P3 · gated.** Reference requests API URL/API Key. Add authenticated account validation, contact/field/list mapping and robust sync outcomes. Validate the configured API endpoint and do not permit arbitrary untrusted network destinations through a connector field.

### Mailchimp

**Missing · P3 · gated.** Reference has MailChimp authorization and contact-save description. Add audience/merge-field mapping, consent/status synchronization and duplicate/conflict handling. Unsubscribed recipients must not be resubscribed merely by a profile sync.

### HubSpot CRM

**Missing · P3 · gated.** Reference has a HubSpot connection entry. Define contact/object/property mapping and identity/upsert rules after inspecting supported actions. Include authorization scopes, token refresh and per-operation history; the card does not establish deal/pipeline support.

### Kit

**Missing · P3 · gated.** Reference requests API Secret. Add subscriber/form/tag/field actions only where verified, with consent and error reporting. Keep provider identity/naming current through documentation when implementation begins.

### External Requests and Webhooks

**Partial infrastructure/missing product · P3 · source.** Our signed Meta webhook is implemented; user-configurable requests/webhooks are not. Add scoped inbound/outbound credentials, signature validation, typed mapping, network restrictions, timeout/retry policy and redacted execution logs. Do not expose the internal Meta webhook as a generic integration.

### App Store and Installed Apps

**Missing · P3 · observed.** Reference shows Installed Apps, no installed apps and Visit App Store. Define an app manifest, authorization/permission model, installation/update/removal and dependency disclosure. Third-party executable extensions require isolation and a clear trust model, not only a gallery.

## Payments and Commerce

Evidence: R15. Reference Payments exposes Stripe/PayPal entries, currency, assignee notifications, receipt email option and purchase-history table. No payment connection, checkout, order or receipt was created. This differs from subscription billing for our own app.

### Payment Provider Connections

**Missing · P3 · observed.** Add official merchant authorization for selected providers, secure credential lifecycle and webhook verification. Reference has Stripe and PayPal Business; exact setup dialogs were not opened. Separate merchant payments from our SaaS billing account.

### Currency and Payment Settings

**Missing · P3 · observed.** Reference has a currency selector and notification/receipt options. Add supported currency/amount validation, minor-unit handling and workspace merchant settings. Freeze price/currency on published offers/orders so edits cannot rewrite past charges.

### Buy Buttons and Checkout

**Missing · P3 · observed description.** Reference says Buy Buttons can appear in supported message elements. Add product/price configuration, hosted checkout, explicit order review and payment-state handling. Requires structured messages and merchant setup; a plain URL is not completed commerce support.

### Orders and Payment History

**Missing · P3 · observed.** Reference history lists customer, date, order ID, item price/status/name and additional information. Add verified provider-event-driven orders, pagination, refunds/disputes and scoped access. Never mark an order paid from a browser return URL alone.

### Receipts and Payment Notifications

**Missing · P3 · observed.** Reference offers assignee Messenger/email notifications and customer receipt email, with provider setup guidance. Add opt-in delivery settings and event-based deduplication, with receipt failure visibility. Keep payment state authoritative even if a notification fails.

## Shared UI and Interaction Details

Evidence: browser screenshots, accessibility trees and sampled computed styles in R01–R16, compared with current local CSS/components. Style measurements below are samples, not a complete reference design-token export.

### Typography and Font Weights

**Keep/adjust · P1 · measured.** Both bodies use InterVariable, Helvetica, Arial, sans-serif. Reference Home section headings measured 24px/36px at 700; local Workspace totals/Connected channels/Comment recipes are 18px/26px at 600. Align hierarchy per screen rather than globally increasing every heading.

### Colors and Backgrounds

**Keep · P1 · measured/source.** Both body backgrounds measured #F5F5F5 and text #292929; local primary is already #006BE2, with white surfaces and #707070 secondary text. Preserve this palette. Remaining color work is consistent statuses, node types, focus, error and disabled states.

### Spacing, Sizing, and Alignment

**Partial · P1 · observed.** Reference has compact 36px controls in key desktop screens; local primary actions often measure 40–42px. Align desktop toolbar heights, header grouping and content insets while preserving touch targets. The local library's many selects and row actions consume excessive width.

### Borders, Corners, and Shadows

**Partial · P1 · observed/source.** Both use 6px action corners and 10px rail items; reference flow nodes are softer with subtle shadows, while local nodes are more squared/outlined. Tune per component, not one global radius. Keep utility tables flatter than floating menus/nodes.

### Icons and Illustrations

**Partial · P2 · observed.** Local Phosphor icons are consistent but differ from reference navigation/node symbols; reference Home/auth uses larger illustrated content. Align icon weight, 20–24px utility sizing and status meaning; create independent illustrations rather than copying proprietary assets.

### Buttons and Button States

**Partial · P1 · observed.** Add consistent primary/secondary/tertiary/destructive hierarchy, icon-only labels, pending state and disabled reasons. Reduce the editor's simultaneous competing actions. Keep clear keyboard focus and sufficiently large hit targets even when matching compact desktop visuals.

### Inputs, Text Areas, and Validation

**Partial · P1 · observed/source.** Current labeled inputs and limits exist. Standardize required/optional labels, help/error placement, character counts and invalid-field focus. Use inline errors plus a linked publication summary; preserve entered content after failed requests.

### Dropdowns, Selects, and Menus

**Partial · P1 · observed.** Manychat uses searchable menus and custom compact selects; ours frequently uses native selects. Add searchable account/folder/field pickers where lists grow, consistent placement/escape behavior and accessible keyboard selection. Native selects remain acceptable where they fit the task.

### Checkboxes, Radio Buttons, and Toggles

**Partial · P1 · observed.** Local behavioral settings often use checkboxes while reference uses labeled switches. Use switches for immediate on/off settings and checkboxes/radios for draft choices, with explicit save semantics. Announce state changes and preserve label click targets.

### Tabs, Chips, Badges, and Status Labels

**Partial · P1 · observed.** Standardize Live/Draft/Paused, enabled trigger, disconnected, accepted, failed and review treatments. Current raw lowercase enum labels appear in some menus. Distinguish state from plan/beta labels, and do not rely on color alone.

### Tables, Cards, and Pagination Controls

**Partial · P1 · observed/source.** Add reference-style compact rows, sortable header cues, expandable triggers and grid view where useful. Keep semantic tables and horizontal scroll contained. Local library paginates 20 client-side rows, contacts 25 server-side, logs 50; activity lacks true history pagination.

### Dialogs, Drawers, and Confirmation Screens

**Keep/extend · P1 · source/observed.** Local native-dialog focus handling exists. Standardize title, consequences, cancel/confirm order, in-dialog errors and pending dismissal. Use drawers for ongoing node/contact context and dialogs for focused decisions; test long forms and small screens.

### Tooltips and Helper Text

**Partial · P1 · observed/source.** Add keyboard-accessible tooltips for compact controls and clarify disabled reasons. Reduce repeated long operational disclaimers in ordinary configuration fields; place essential eligibility context near the action and detailed setup guidance behind help links.

### Success Messages, Errors, and Notifications

**Partial · P1 · source.** Toasts and inline errors exist. Use precise outcomes (saved draft, published revision, permissions refreshed, accepted request), persistent actionable errors and non-disruptive success announcements. Prevent a periodic refresh error from obscuring successful local editing.

### Loading Indicators and Skeletons

**Partial · P1 · observed.** Local modules mostly show loading text; reference shows spinners and content-loading states. Add shape-preserving skeletons where layout shifts matter, scoped busy indicators and retry. Distinguish initial loading from background refresh while retaining visible saved data.

### Empty States and No Search Results

**Keep/extend · P1 · observed.** Local empty and filtered-empty states exist; reference uses illustrations and setup links. Add context-specific create/connect/reset-filter actions and keep empty states distinct from failed loads. Never populate missing metrics with fabricated demonstration history.

### Missing Pages, Missing Records, and Access Errors

**Keep/verify · P0 · source.** Local missing-resource handling exists. Provide useful back/home/retry navigation and preserve access boundaries. Verify deleted records, stale deep links, lost membership and missing revisions without revealing foreign workspace names or IDs.

### Hover, Focus, Selected, and Disabled States

**Keep/adjust · P1 · source/observed.** Local focus-visible outlines and selected rail treatment exist. Audit menus, node handles, chips, selected rows and disabled publication controls for consistent contrast. Match selected/hover states without suppressing visible keyboard focus.

### Animations and Transitions

**Keep/adjust · P2 · source/observed.** Local transitions/reduced-motion CSS already exist. Keep rail/drawer/menu motion brief and avoid canvas refit during active dragging. Verify reduced-motion handling for later animation rules; reference timing values were not measured.

### Keyboard Navigation and Focus Management

**Partial · P1 · source.** Preserve skip link, dialog focus containment/restoration and named edit controls. Verify full tab order, Escape, combobox navigation, canvas shortcuts and mobile drawer return focus. A tree of labeled controls is not a complete keyboard acceptance test.

### Accessibility and Screen Reader Labels

**Partial · P1 · source.** Semantic tables, labels, role=status/alert and named buttons exist. Add complete menu/tab/switch semantics, heading order, error associations and non-color state cues. Run real screen-reader/contrast checks; this audit does not certify accessibility compliance.

### Desktop Layout

**Partial · P1 · observed.** At 1280 × 800 both shells fit the rail pattern, but local library rows/toolbar are denser in controls and editor stacks two headers. Rebalance workspace widths and action grouping, keeping a useful canvas beside a 380px inspector.

### Tablet Layout

**Partial/verify · P1 · observed local.** At 768 × 1024 the local editor has a 64px rail, approximately 384px canvas and 320px inspector. This leaves little graph room. Add an optional overlay/full-width inspector and compact header actions. Reference tablet layout was not separately verified.

### Mobile Layout and Navigation

**Keep/adjust · P1 · observed local.** At 390 × 844 our app has a hamburger rail and a 340px inspector overlay, with page width contained. Improve close/back discoverability and canvas/inspector switching. Manychat's sampled narrow desktop view retained crowded layout; use a usable mobile design rather than reproducing overflow.

### Scrolling, Sticky Elements, and Overflow

**Partial · P1 · observed.** Keep module/nav/canvas/inspector scrolling independent and ensure Done/actions remain discoverable in long forms. Contain table horizontal scrolling, prevent offscreen menus and test header wrapping. Reference controls also became difficult to reach in narrow/crowded layouts; that is not a target behavior.

### Dates, Times, Numbers, and Copy

**Partial · P0/P1 · observed/source.** Centralize date/number formatting and workspace timezone. Local library, editor/revision/post and channel-check dates use browser timezone while contacts/activity use the configured zone. Fix pluralization such as “1 automations/1 contacts,” raw enum labels and repetitive developer-oriented readiness copy.

## Additional Screens and Features Found During Inspection

**Account-level tools outside the original module outline**

- **Missing · P2:** Profile exposes **Manage Accounts**, **Message reports**, **My Templates**, **API Settings**, language selection and **Add sign-in options**. Only the menu was inspected; underlying report/template/API management workflows remain unverified. Give personal identity/account tools their own home rather than redirecting every avatar action to workspace readiness.
- **Missing · P2:** Account selector has **search and pinning**, plus **New account**. Our workspace chooser needs fast search/switching and clear active state; pinned accounts can follow after memberships are implemented.
- **Missing · P2:** The flow palette includes an **Extras → Comment** entry; its behavior was not executed. If adding local canvas annotations, keep them clearly non-executable and exclude them from delivery metrics.
- **Missing · P2:** Library row menu has **Convert channels**, **Share** and **Duplicate to another page**. These were visible, not executed. Channel conversion needs a compatibility/dependency review; cross-workspace copying must remap owned resources and keep resulting content inactive.
- **Missing · P2:** Reference displayed a **“Manychat has been updated; save and reload”** banner during inspection. Add app-version mismatch/reload guidance if deployment changes can invalidate open editor sessions, preserving unsaved drafts.
- **Missing/decision · P2:** Reference public auth has a real language menu and Terms/Privacy links. Ours shows a static English label and Privacy only. Keep English as the supported product language unless localization is deliberately implemented; do not present a nonfunctional language selector.
- **Partial · P0:** Local Home/Help/access copy currently contains installation-stage claims about temporary origins and “no verified live outcome.” Represent these as maintained service/evidence state, and keep infrastructure details in operator-facing areas. Existing accepted records do not by themselves prove recipient delivery, but hardcoded “never verified” copy will also become stale.

**Concrete acceptance examples for implementation**

1. New automation opens the chosen template/scratch entry, saves a draft without changing live content, validates dependencies and publishes one immutable revision.
2. A comment test explains inclusion/exclusion, post/depth and identity behavior without creating contacts, runs, jobs or counts.
3. A published CTA resumes once from a deduplicated eligible postback; it cannot resume another workspace's flow or bypass consent/window checks.
4. Library and activity filters query all authorized records, preserve state in the URL and paginate consistently; filtering is not limited to the current loaded page.
5. Every date in the editor, library, history, channels, contacts, reports and exports follows the workspace timezone and states its context where needed.
6. A team member can access only permitted workspace data; invitations, ownership transfer, exports, provider selections and billing use the same server-side permission policy.
7. Pause/disable/Trash/disconnect/cancellation stop pending work. An in-flight or uncertain provider request is represented honestly and never automatically replayed.
8. Desktop/tablet/mobile layouts keep navigation, selected-node editing, confirmation actions and errors reachable by keyboard and touch.

**Follow-up inspection still required**

- Use an eligible connected Instagram account to inspect its actual trigger/settings/opening-message controls; Facebook controls are not sufficient evidence.
- Use appropriately entitled reference access for the full AI, condition/randomizer/delay, sequence/broadcast scheduling, inbox composer, integrations and template-installation workflows. No upgrade/purchase is implied by this document.
- Inspect controlled fresh-account onboarding, auth recovery/callback failures, empty permissions/discovery, consent revocation and provider-specific connection errors without changing the owner's production setup.
- Reopen the correct WhatsApp settings entry via its navigation control; the lowercase hash used in this run fell back to General.
- Inspect contact filter operator menus, import/bulk flows and individual conversation/profile detail under a controlled read-only/test setup. The filter click could not be completed reliably in this run; no exact operator list is claimed.
- Confirm provider policies and access through current official documentation at implementation time. This audit is product evidence, not an API contract or approval guarantee.

**Document verification**

All **369 original feature subheadings** are retained and filled. Findings were checked against the current browser/source, with observed, gated and unverified distinctions. This is documentation-only work; no app implementation or live provider acceptance was performed, and no unit/build/smoke test result is claimed for this audit.
