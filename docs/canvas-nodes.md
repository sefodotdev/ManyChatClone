# Automation canvas nodes

Use `CanvasNodeFrame` from `components/canvas-node.tsx` for every new canvas step. `CanvasMessageContent` renders the supported message blocks. The shared `.automation-node` rules and `--canvas-*` tokens in `app/globals.css` define the default theme for both existing and future nodes.

- The white frame is 326px wide with 20px corners, a subtle lower shadow, and a channel logo beside a small channel label and the step name.
- Content uses pale gray bubbles with 14px corners. Show the complete message, including line breaks and RTL text. Canvas variable labels are orange as in the reference; editable fields retain their blue atomic variable chips and serialized placeholders.
- Message buttons appear as white rows inside their content bubble. Each branch has a circular connection port at the right. Subscription content uses a pale lavender block with its own Get updates port.
- Next Step sits at the bottom right with its connector on the frame edge. Do not restore the old divided header, separate blue output rows, plus icons, or connection-status strip.
- Keep desktop single-click editing, hover Duplicate/Delete, keyboard access, dragging, and mobile select-then-Edit behavior.
- Connection lines have no visible text labels or selection banner. Use the shared `CanvasConnection` edge renderer: float Delete above the first hover entry point with a 24px gap, keeping that position while moving along the connection or onto the button. Leaving and re-entering chooses a fresh position. Keyboard focus uses the edge midpoint; mobile selection uses the tap position. Edge controls keep a usable size when the canvas zooms; published revisions expose no delete control.

`nodeOutputs` is the shared projection of valid button, subscription, and default outputs. Ports retain these IDs through rendering, reordering, saving, and delivery. Clicking a dot or dropping a connector onto empty canvas opens the next-step picker. Cancel changes no records; choosing a message creates or replaces that output's connection. Existing-message choices exclude invalid targets and cycles.

An initial private reply waits for a contact response. Interactive messages without a collection keep their buttons available, with Next Step serving as a fallback after a contact reply. A subscription advances only after a verified subscription event, using its opt-in output or its Next Step fallback. A normal reply does not grant consent. Noninteractive message continuations retain their existing automatic behavior. Preview simulation never records real consent or sends messages.

## Trigger entry

The entry card uses a green outline, a lightning icon, “When...”, a dashed
“+ New Trigger” control, and a Then output. Its inspector uses a mint header,
configured trigger cards, and a Then section showing the actual outgoing graph
connections. Removing a next-step card disconnects that edge without deleting the
message. Comment rules open from the configured trigger card.

The trigger picker defaults to the workspace channel: Messenger for Facebook,
or Instagram. Both also offer Contact Events through the category selector.
All twenty event choices are implemented: six Facebook events, six Instagram
events, and eight shared contact events. An automation can configure one entry
per event type. Settings and enablement persist independently in `entryTriggers`.
Blank drafts start without a configured trigger; recipe drafts and legacy records
retain their comment trigger. Removing all entries blocks publication and leaves
any previously published revision intact. See [trigger runtime](trigger-runtime.md)
for event handling, scheduling, sequence controls, and Meta activation requirements.

Message/contact-only automations use the full within-window message editor at
the entry node. Automations that also include comment events retain a single
private-reply-compatible entry; runtime selects comment addressing for comments
and verified recipient addressing for messaging/contact events. Public replies
are only available with comment entries. Preview follows the same message modes
without creating contacts, timers, subscriptions, or delivery jobs.

## Message inspector

Add controls and the vertical content palette use thin, muted gray dashed borders. Quick replies use separate right-aligned pills in the editor and canvas. They are available only after a final text block without buttons; adding buttons to that text is disabled until its quick replies are removed. The same rule is enforced by saved-content validation and message serialization.

Adding or editing a button or quick reply opens a focused popup with its title, supported next-step actions, existing-step selection, Delete, and Done. Message actions create and connect a window message; Smart Delay creates a scheduled delay node; Data Collection creates a question. The popup also offers the shared control-step choices and existing messages/control steps, excluding cycles. Ordinary buttons also support website URLs. Native dialogs contain keyboard focus, return focus on close, and fit above the mobile inspector.

Follow-up content-palette entries append blocks without replacing existing content. With quick replies, insert new content before the final text to retain its reply choices. Hover or keyboard focus reveals block Delete, Move, and Duplicate controls; mobile exposes them through a compact block-actions menu with full-size touch targets. Moving retains block/button identities. Duplicating generates fresh block/card/button IDs and copies each outgoing button branch to the same target. Deleting removes only the deleted block's button connections. Data collection/subscription blocks stay final and cannot be duplicated.

The initial comment private reply retains its one-message limit. Its inspector hides the content palette and After contact replies selector; window messages retain their palette and next-step controls. Changing a nonempty initial message's format remains a separate explicit setting under Delivery rules. Draft edits remain separate from publication and live delivery.

Every draft block, including the last block in the initial reply, can be deleted. An empty inspector shows “Use the buttons below to add text and pictures.”; window messages show an enabled palette, and private replies show a compact Add content action that opens supported initial message formats. The canvas shows Add content. Deleting the final text also removes its attached quick replies and their connections. Empty drafts persist across reloads, retain any existing published revision, and cannot be published or delivered until content is restored. Media fields use a compact shared grid; ineligible messages omit quick-reply controls.

Delay blocks render as a compact Waiting control with a clock and seconds. Clicking opens a focused Delay popup; only whole seconds from 1 to 60 update the saved draft. Content blocks use compact gaps and padding, and message text grows and shrinks with its content instead of reserving four blank rows. Variable tools sit below the editable text without overlaying it.

## Next-step picker and control steps

The canvas picker follows the reference's blue plus rows and dashed separators: Messenger/Instagram message, AI Step, Actions, Condition, Randomizer, Smart Delay, Start Automation, and Cancel. Existing-step selection is an expandable row. The menu stays unscaled, fits within the canvas, scrolls on short screens, supports arrow/Home/End/Tab navigation, and returns focus on Escape/Cancel. Creating a step replaces only the selected output's connection and preserves the drop position; cancellation leaves the graph untouched. The toolbar and message-button settings expose the same step types. No subscription or upgrade restriction is simulated.

Control nodes persist in `Automation.steps`, separate from message content, with stable IDs and graph ports. They use the shared canvas frame, mobile inspector, autosave/history, Basic builder, revision details, and graph thumbnail. Drafts may contain incomplete settings; publication requires all nodes to be reachable, valid, and connected without cycles.

- **Actions:** sequentially set supported contact fields (with variable expansion) and add/remove existing workspace tags. Consent and contact identity cannot be written through field actions.
- **Condition:** compare a saved contact variable using equals, not equals, contains, is set, or is not set. Text comparisons ignore case. Both Yes and No outputs must be connected.
- **Randomizer:** lavender header and split icon, with persistent branch colors shared by sliders, percentages, canvas ports, and connections. Two to ten named branches have positive integer percentages totaling 100, an Assigned traffic summary, per-branch next-step controls, and New Variation. New variations redistribute traffic evenly; removing a branch removes only its outgoing connection. The repeat-path switch chooses a random branch on each visit when on; when off, a contact retains its saved valid branch across conversations. New randomizers default to a fixed branch per contact; older definitions without the switch retain their previous random-every-time behavior.
- **Smart Delay:** coral header and clock icon, Duration/Date tabs, a dashed canvas summary, and an inspector next-step chooser. Duration accepts seconds, minutes, hours, or days up to 365 days, plus safe arithmetic using numeric contact variables. Date waits for a specific local date/time and stops if it has already passed. Optional sending hours support daytime and overnight windows. Date calculations and allowed hours use a valid contact IANA timezone, then the workspace timezone, then UTC; they handle daylight-saving gaps and repeated hours. Convex schedules a durable, fenced continuation and rechecks allowed hours if execution is late, rejecting early, duplicate, stale, or foreign-workspace callbacks. Paused/deleted automations and disabled channels cannot resume. Genuine contact replies during a delay refresh the interaction window without advancing early. Following messages still require a verified recipient and an open 24-hour window.
- **Start Automation:** transfer the conversation to another live automation on the same workspace/account, skipping its comment trigger and public reply. Send its entry message within the existing conversation window, retain contact variables, record the new run/revision, and follow its connections. Publication rejects cross-automation cycles; runtime has a 100-step bound across handoffs. Unavailable targets stop the path.
- **AI Step:** generate one plain-text reply from the configured instructions and latest contact input through OpenAI Chat Completions. The backend requires `OPENAI_API_KEY` and an explicitly selected `AI_STEP_MODEL` before publication. Keys stay on Convex. Generation has a timeout, uses `store: false`, and rejects empty, incomplete, or oversized responses. Generated content is frozen before Meta dispatch so safe provider retries reuse it. Delivery uses the existing dispatch fence, development/live gate, and interaction-window checks.

Conversation preview simulates field updates, conditions, random branches, delay/Skip, and same-account automation handoffs. AI uses the configured sample reply and makes no AI requests. Preview never changes contacts/tags, records runtime runs/jobs, grants consent, or sends Meta messages.

Trigger detail inspectors retain the mint header and support inline names.
Facebook QR offers pixel size, logo/background handling, colors and a downloadable
PNG preview; its activation changes the draft until Publish. Ref URL inspectors
show a copyable link, custom routing Ref and optional contact payload field.
Ads inspectors show click-to-message instructions and optional Ad ID filtering.
Facebook Shop has no separate settings panel and can be toggled in the overview.
