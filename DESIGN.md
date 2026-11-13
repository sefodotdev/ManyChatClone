# Interface contract

Comment Studio is a task-focused workspace. Preserve the Automation visual language: InterVariable, a light neutral surface, blue primary actions, restrained borders, compact navigation, and clear page hierarchy. The channel chooser, message canvas, inspector and phone preview are specialized surfaces.

## Shared layout

`PageHeading` owns ordinary page headings, descriptions and actions. Header labels identify the module in compact 14px text; the content contains the page's primary h1. Account headers use “Accounts”, with the task title in content. Keep the New Account chooser's larger heading.

| Token | Desktop | ≤1250px | Mobile ≤760px |
| --- | --- | --- | --- |
| `--shell-gutter` | 44px | 28px | 16px |
| `--page-heading-size` | 28px | 28px | 23px |
| `--section-gap` | 32px | 32px | 24px |
| `--panel-padding` | 24px | 24px | 20px |
| `--body-size` / `--label-size` | 14px / 12px | same | same |
| `--control-compact` / `--control-default` / `--control-touch` | 32px / 40px / 44px | same | same |

Control tokens set minimum hit areas; content and vertical padding may make controls taller. Header and content gutters share the same token. Heading actions wrap rather than overflow. Secondary navigation is a single horizontally scrolling row at ≤1100px, with nonshrinking links and no wrapping. This accommodates the primary sidebar at tablet widths. Mobile editable fields use 16px text; dropdown options retain compact text with accessible row heights. Canvas controls, row menus and library sort/view controls have 44px touch targets.

Desktop Contacts and Automation retain dense tables. Mobile Contacts shows name, platform and subscription together; its details link exposes the remaining data. Mobile Automation preserves selection, name/status and actions without horizontal scrolling. Sorting remains available through the sort menu. List/grid preference is preserved. Folders scroll in one row on mobile.

## Colors and styles

Use `--muted` (#707070) for active secondary text on #f5f5f5 or white. Essential normal text must meet 4.5:1; decorative icons may be lighter. Active status text and On/Off badges use darker green/gray values with measured contrast. Do not lower essential text opacity.

`app/globals.css` imports feature styles in their original cascade order: base primitives, canvas layout, account/auth, library controls, message editor/preview, shared frame, library presentation. `frame.css` owns ordinary headings, gutters and navigation. Avoid reintroducing competing base rules in feature files. Responsive library controls and specialized editor surfaces stay in their feature files. React Flow vendor CSS loads through the deferred canvas component.

Validate the production build at 320/390, 761/768/820, 1024 and 1280px. Include long folder names, scrollbar-producing Settings content, mobile row menus, keyboard dropdowns and both library views. `npm run test:library` writes synthetic screenshots and computed measurements into the audit resolution directory.
