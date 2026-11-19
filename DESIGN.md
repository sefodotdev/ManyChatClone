# Interface contract

Comment Studio is a task-focused workspace. Preserve the Automation visual language: InterVariable, a light neutral surface, blue primary actions, restrained borders, compact navigation, and clear page hierarchy. The channel chooser, message canvas, inspector and phone preview are specialized surfaces.

## Shared layout

`PageHeading` owns ordinary page headings, descriptions and actions. Header labels identify the module in compact 14px text; the content contains the page's primary h1. Account headers use “Accounts”, with the task title in content. Keep the New Account chooser's larger heading.

| Token                                                         | Desktop            | ≤1250px | Mobile ≤760px |
| ------------------------------------------------------------- | ------------------ | ------- | ------------- |
| `--shell-gutter`                                              | 44px               | 28px    | 16px          |
| `--page-heading-size`                                         | 28px               | 28px    | 23px          |
| `--section-gap`                                               | 32px               | 32px    | 24px          |
| `--panel-padding`                                             | 24px               | 24px    | 20px          |
| `--body-size` / `--label-size`                                | 14px / 12px        | same    | same          |
| `--control-compact` / `--control-default` / `--control-touch` | 32px / 40px / 44px | same    | same          |

Control tokens set minimum hit areas; content and vertical padding may make controls taller. Header and content gutters share the same token. Heading actions wrap rather than overflow. Secondary navigation is a single horizontally scrolling row at ≤1100px, with nonshrinking links and no wrapping. This accommodates the primary sidebar at tablet widths. Mobile editable fields use 16px text; dropdown options retain compact text with accessible row heights. Canvas controls, row menus and library sort/view controls have 44px touch targets.

On mobile or coarse pointers, ordinary icon buttons, text actions, checkbox labels, and shared modal close controls use the existing 44px touch token. The visible icon stays the same size. These rules are scoped outside the automation editor; its node actions, inspector and preview own their specialized geometry. Do not expand invisible targets into neighboring actions. Reconnect actions and dismissal remain reachable above the app header.

The mobile workspace sidebar is a full-height overlay with its own close control and dismissal scrim. It does not assume a fixed header offset. The reconnect notice can wrap or disappear without moving its close control offscreen. Opening moves focus into the drawer and makes main content inert. Tab stays inside; close, Escape and scrim dismissal restore the opening control. Nested menus and native dialogs handle Escape first. Leaving through a link retains the existing unsaved-draft confirmation; a declined confirmation keeps the drawer and edits intact. Desktop navigation stays in the normal shell.

Desktop Contacts and Automation retain dense tables. Mobile Contacts shows name, platform and subscription together; its details link exposes the remaining data. Mobile Automation preserves selection, name/status and actions without horizontal scrolling. Sorting remains available through the sort menu. List/grid preference is preserved. Folders scroll in one row on mobile.

## Colors and styles

Use `--muted` (#707070) for active secondary text on #f5f5f5 or white. Essential normal text must meet 4.5:1; decorative icons may be lighter. Active status text and On/Off badges use darker green/gray values with measured contrast. Do not lower essential text opacity.

`app/globals.css` imports feature styles in their original cascade order: base primitives, canvas layout, account/auth, library controls, message editor/preview, shared frame, library presentation, triggers, Instagram connection, Facebook connection. `frame.css` owns ordinary headings, gutters and navigation. Avoid reintroducing competing base rules in feature files. Responsive library controls and specialized editor surfaces stay in their feature files. React Flow vendor CSS loads through the deferred canvas component.

The existing modal backdrop is also the navigation scrim through `--overlay-backdrop`. Field labels use the visually equivalent `--field-label-size` alias. Aliases must preserve computed reference values unless an observed defect justifies a deliberate change. Panels retain restrained borders, menus retain subtle elevation, and dialogs retain their backdrop and stronger elevation. Do not add gradients or decorative elevation to ordinary pages.

## Typography and feedback

Keep InterVariable as the only interface family. Ordinary page headings use 28px/1.25, 700 weight and -0.025em tracking, falling to 23px on mobile. Section headings use 18px/26px, and modal headings use 20px/26px. Body text stays 14px/21px. Page descriptions use 13px; field labels use 13px; compact labels and hints use 12px; dense table text uses 12px with 11px headers/metadata. Validation uses 13px. These roles serve different reading tasks and must not be globally enlarged to make pages uniform.

Substantial explanatory prose can opt into 15–16px reading text and a 65–75ch measure in a later scoped change. Data tables and canvas geometry are exempt from prose width. Preserve tabular numerals for aligned metrics. Keep compact navigation and current icon sizes.

Reuse `PageHeading`, `Modal`, and `Select`. Native dialogs own protected focus and Escape; selects retain their top-layer handling inside dialogs. Use visible focus outlines, labelled icon controls, and text alongside semantic status colors. Loading, success and informational updates use `role="status"`; actionable errors use `role="alert"` with a recovery action when available. Saving and publishing remain separate operations. Do not automatically retry uncertain deliveries.

Short existing transitions explain hover and disclosure. Respect `prefers-reduced-motion`; keep feedback responsive and layouts stable. No additional animation library is needed. Shared loading/empty/error redesigns and page migrations are outside Phase 1.

## Account status

Home and Account settings share account-status presentation derived from the existing connection domain model. An explicit server `reconnect: null` overrides client fallback calculation. Keep four facts separate: saved authorization metadata, the latest health check, the reason to reconnect, and sending availability. Missing/unknown health is unchecked; a passed identity check does not prove subscriptions or delivery readiness. Reconnect notices identify authorization, permissions, connection-update or event-subscription reasons. Existing readiness data alone owns sending-availability feedback. Presentation must not change connection records, infer readiness, or add network checks.

Validate the production build at 320/390, 761/768/820, 1024 and 1280px. Include long folder names, scrollbar-producing Settings content, mobile row menus, keyboard dropdowns and both library views. `npm run test:library` writes synthetic screenshots and computed measurements into the audit resolution directory.

Phase 1 uses `scripts/foundations-smoke.mjs` with isolated fixtures and disabled delivery for reference captures and shared behavior checks. Preserve before/after Automation list/grid, menu, inspector and preview evidence, including mobile and reconnect-banner variants. Its coverage supplements the mapped canvas/draft/library journeys; it does not certify live Clerk/Meta behavior or physical-device gestures. The archived critique is in `docs/audits/2026-11-19/critique/`.
