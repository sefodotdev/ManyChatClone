# Workspace instructions

- Always reply in English, regardless of the language in prompts, code, or terminal output.
- Use Context7 for current library, framework, SDK, API, CLI, and cloud-service documentation when the task asks about those technologies. Start with `resolve-library-id` unless an exact `/org/project` ID is supplied, then use `query-docs` for each distinct concept. Prefer official, reputable sources and version-specific IDs when a version is specified.
- Context7 is not needed for library-independent business logic, general programming concepts, ordinary code review, or scripts written from scratch.
- Next.js is the UI/API boundary on Vercel. Convex owns all runtime records, authorization, business transactions, and scheduled delivery. `npm run dev` and `npm start` run Next.js only; do not reintroduce a polling worker or runtime SQLite. SQLite is used only by offline backup/migration tools and their tests. Scope workspace operations and workspace OAuth pending records to authenticated membership. Account-level Meta discovery uses `account_assets` and expiring `account_pending` records owned by the verified Clerk identity, including before the first workspace exists. Never accept a client-supplied owner ID. New connections create one workspace per Facebook Page or Instagram account; reconnects preserve that workspace. Account lists read only the caller's memberships and authorized assets. Internal connection reservations may check a granted Page's existing subscriptions/ownership to prevent duplicate ownership and preserve subscriptions; only internal delivery/maintenance/migration functions otherwise read across workspaces.
- The user required a NEW Convex account. The official login was completed and the user explicitly verified team `seif-kh0304`. Project `manychat-clone` belongs to that team. Do not reuse other teams/deploy keys. Use `node scripts/convex-cli.mjs ... --env-file <dedicated-target>` so CLI-generated configuration cannot alter `.env.local`. Keep production and preview deployments separate. Live delivery requires `DELIVERY_MODE=live` and either `APP_ENVIRONMENT=production` or the explicitly authorized development opt-in (`APP_ENVIRONMENT=development` and `ALLOW_DEVELOPMENT_DELIVERY=true`). The user authorized live testing on the current development backend; do not switch the backend to production or replay earlier blocked/uncertain jobs.
- Never place Meta tokens or secrets in client code. Keep local previews separate from real delivery counts. Do not automatically retry uncertain message deliveries.
- Validate relevant changes with `npm test`, `npm run typecheck`, and `npm run build`. After a build, `npm run smoke` tests the protected production API with temporary credentials and storage.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Learned AI preferences

- List authorized Instagram accounts from Meta Business Suite grants for explicit selection, like the Facebook Page picker. Keep direct Instagram Unified onboarding and targeted reconnect. <!-- ai-preference: AP-20261114-144839 -->

- Use connection-focused direct Instagram Unified onboarding with the reference split layout, no account table, search, count, or separate Connect row; connect the freshly authenticated account directly. Retain the Facebook and Meta Business Suite account pickers and verify supported provider options. <!-- ai-preference: AP-20261114-140000 -->

- Support separate Facebook and Instagram connection choices, including direct Instagram authorization without requiring a linked Facebook Page; retain the Facebook flow and verify provider details rather than inferring them from a screenshot. <!-- ai-preference: AP-20261114-130000 -->

- Scope reconnect notices, actions, dismissal and completion to the current workspace Page. Do not show an account-wide banner or remaining-workspace count; reconnecting one workspace clears its notice without acknowledging others. <!-- ai-preference: AP-20261114-033120 -->

- Match trigger-specific reference settings with editable mint headers: QR size, logo, background removal, colors, preview, download and activation; Ads setup guidance; referral URL copy, custom Ref and payload field. Keep Facebook Shop as a trigger without a separate edit page. <!-- ai-preference: AP-20261114-120000 -->

- Match the Randomizer and Smart Delay reference colors, icons, and corresponding settings; retain distinct Randomizer branch colors across canvas ports and settings. <!-- ai-preference: AP-20261113-120000 -->

- Apply the Automation visual language across shared headers, navigation, and common page surfaces, preserving page-specific actions and specialized editor controls. <!-- ai-preference: AP-20261111-171241 -->

- Toggle shared dropdowns open and closed on repeated trigger clicks or taps; prevent immediate reopening and preserve selection, keyboard interaction, and outside dismissal. <!-- ai-preference: AP-20261111-152529 -->

- Keep mobile dropdown option typography compact and proportionate to surrounding controls, while retaining accessible tap rows and desktop styles. <!-- ai-preference: AP-20261111-120000 -->

- Pace phone preview messages sequentially after button presses with a short pause and Instagram-like animation. Preserve configured delay text and timing, reduced-motion support, and the absence of inline preview and delivery-mode labels. <!-- ai-preference: AP-20261110-234239 -->

- Keep the phone conversation preview like a normal Instagram chat without inline preview or delivery-mode labels; retain delay and wait indicators, editor and canvas delivery-mode distinctions, and runtime rules. <!-- ai-preference: AP-20261110-235959 -->

- Hide the content palette and After contact replies selector for private replies; retain the corresponding controls for within-window messages. Preserve refilling an empty private reply through a small add-content action. Render Delay as a compact Waiting control with popup seconds settings, and keep blocks compact while allowing text to grow with its content. <!-- ai-preference: AP-20261110-230001 -->

- Allow every content block to be deleted from a draft message node. When empty, show “Use the buttons below to add text and pictures.” with usable add-content controls. Keep image field spacing compact and consistent, and block publication of empty messages. <!-- ai-preference: AP-20261110-230000 -->

- Use soft, low-opacity gray dashed add controls in the automation message editor. Show right-aligned pill quick replies only for eligible text without buttons. Open button and quick-reply settings in a popup with a title and next-node creation or selection. Keep the content palette additive with hover delete, move, and duplicate controls, preserving branch identities, mobile usability, and the private-reply limit. <!-- ai-preference: AP-20261110-220000 -->

- Distinguish Instagram `private_reply` and `within_window` delivery methods end-to-end: persist the method per node, show it in the editor and canvas, and enforce the correct addressing and interaction-window rules. Permit buttons in the initial private reply while preserving the one-message limit; a website click alone does not open the messaging window. <!-- ai-preference: AP-20261110-190457 --> <!-- ai-preference: AP-20261110-212524 -->
- While this project is in development, target development Convex for backend code and current app traffic. The stable Vercel hostname may use a production frontend deployment connected to that development backend. Treat the database reset authorized on 9 November 2026 as a one-time action. <!-- ai-preference: AP-20261109-232530 -->
- Carry domain-flow changes through all affected app screens and backend behavior, preserving distinctions such as post selection versus Page identity. <!-- ai-preference: AP-20261109-235326 -->
- Open the account/workspace switcher below its sidebar trigger on mobile and desktop. <!-- ai-preference: AP-20261110-120000 -->
- In the mobile automation editor, open node settings full screen with usable scrolling and a Done action; align and group Preview, Undo/Redo, Save, and Publish deliberately. <!-- ai-preference: AP-20261110-120001 -->
- Carry verified changes for the current app through to its existing authorized development Convex backend and stable Vercel frontend when task scope and authorization support deployment; explain remaining live activation requirements. This does not authorize a production-backend switch or new live delivery. <!-- ai-preference: AP-20261110-120003 -->
- Render inserted variables as labeled atomic chips, retaining raw placeholders for runtime. Use blue in editable message fields and the current reference theme on canvas nodes. <!-- ai-preference: AP-20261110-120004 -->
- Open node settings on a single desktop click; retain node selection followed by an explicit Edit action on mobile, and preserve dragging. <!-- ai-preference: AP-20261110-120005 -->
- On the desktop automation canvas, show Duplicate and Delete on node hover while retaining keyboard access; preserve mobile Edit and Delete on selection. <!-- ai-preference: AP-20261110-161304 -->
- In the automation node inspector, edit the node name in its header using a pencil icon. Place button rows between the message and Add Button, with nine-dot reorder handles; preserve branch identities. <!-- ai-preference: AP-20261110-170000 -->
- Consolidate the automation editor header into a compact toolbar, placing secondary actions in an accessible overflow menu while preserving all actions and mobile usability. <!-- ai-preference: AP-20261110-180000 -->
- Automatically save automation draft edits by default, show accurate Saving, Saved, and error indicators, and keep publishing a separate explicit action. <!-- ai-preference: AP-20261110-190000 -->
- Apply the reference theme consistently to existing and future automation canvas nodes through the shared node renderer and styles, preserving interactions and branches. <!-- ai-preference: AP-20261110-172148 -->
- Keep automation canvas connection lines unlabeled. Float Delete above the first hover entry point with a larger visible gap; hold its position while moving along the connection or onto the button, and choose a fresh position after leaving and re-entering. Preserve keyboard access using the edge midpoint and mobile selection using the tap position. <!-- ai-preference: AP-20261110-200000 --> <!-- ai-preference: AP-20261110-181231 --> <!-- ai-preference: AP-20261110-201000 --> <!-- ai-preference: AP-20261110-210000 -->
