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

## Message inspector

Add controls and the vertical content palette use thin, muted gray dashed borders. Quick replies use separate right-aligned pills in the editor and canvas. They are available only after a final text block without buttons; adding buttons to that text is disabled until its quick replies are removed. The same rule is enforced by saved-content validation and message serialization.

Adding or editing a button or quick reply opens a focused popup with its title, supported next-step actions, existing-step selection, Delete, and Done. Message actions create and connect a window message; Smart Delay creates a delay followed by text; Data Collection creates a question. Ordinary buttons also support website URLs. Native dialogs contain keyboard focus, return focus on close, and fit above the mobile inspector.

Follow-up content-palette entries append blocks without replacing existing content. With quick replies, insert new content before the final text to retain its reply choices. Hover or keyboard focus reveals block Delete, Move, and Duplicate controls; mobile exposes them through a compact block-actions menu with full-size touch targets. Moving retains block/button identities. Duplicating generates fresh block/card/button IDs and copies each outgoing button branch to the same target. Deleting removes only the deleted block's button connections. Data collection/subscription blocks stay final and cannot be duplicated.

The initial comment private reply retains its one-message limit. Its inspector hides the content palette and After contact replies selector; window messages retain their palette and next-step controls. Changing a nonempty initial message's format remains a separate explicit setting under Delivery rules. Draft edits remain separate from publication and live delivery.

Every draft block, including the last block in the initial reply, can be deleted. An empty inspector shows “Use the buttons below to add text and pictures.”; window messages show an enabled palette, and private replies show a compact Add content action that opens supported initial message formats. The canvas shows Add content. Deleting the final text also removes its attached quick replies and their connections. Empty drafts persist across reloads, retain any existing published revision, and cannot be published or delivered until content is restored. Media fields use a compact shared grid; ineligible messages omit quick-reply controls.

Delay blocks render as a compact Waiting control with a clock and seconds. Clicking opens a focused Delay popup; only whole seconds from 1 to 60 update the saved draft. Content blocks use compact gaps and padding, and message text grows and shrinks with its content instead of reserving four blank rows. Variable tools sit below the editable text without overlaying it.
