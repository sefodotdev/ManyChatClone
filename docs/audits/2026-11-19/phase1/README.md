# Phase 1 shared foundations

Goal: fix mobile navigation, ordinary touch targets and shared account-status presentation while preserving the approved Automation library and canvas.

The prior [critique](../critique/critique-and-plan.md) and its sanitized screenshots are archived separately. [Before captures](before/report.json) were made from the current production build before UI edits. All15 requested states were captured. That run failed its final no-page-errors check because an existing menu resize handler passed a Window event target to Node.contains. The failure is retained as evidence; it is not a passing baseline journey.

The first after pass found focus restoration occurred while main content was inert. The correction restores focus after the close render. Subsequent route tests showed that Next Link default prevention and React event ordering made a separate drawer click handler unreliable. The existing document-level unsaved-draft guard now owns link dismissal after its confirmation decision. These are correctness fixes within F1, not additional visual redesign passes.

Two batched visual capture rounds follow the baseline. Final targeted behavioral checks cover the resulting drawer implementation. Complete results, accepted differences and unverified states are recorded in results.md after verification finishes.

The baseline library modification-time cells are masked. Pixel comparisons use decoded RGBA pixels and record dimensions. Menu captures must not scroll after opening; scrolling deliberately dismisses the menu. Visual differences are inspected and explained rather than accepted through a permissive percentage threshold.
