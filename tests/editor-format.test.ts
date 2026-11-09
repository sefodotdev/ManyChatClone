import test from "node:test";
import assert from "node:assert/strict";
import {
  draftContent,
  draftHistoryReducer,
  type DraftHistory,
} from "../lib/draft-history";
import { dayBoundary, formatDate, nextDay, plural } from "../lib/format";
test("undo and redo preserve operational state and publication while restoring document edges and positions", () => {
  let state: DraftHistory = {
    present: {
      dm: "First",
      status: "active",
      triggerEnabled: true,
      graph: {
        version: 1,
        positions: {},
        edges: [
          { id: "dm", source: "comment-trigger", target: "private-reply" },
        ],
      },
    },
    past: [],
    future: [],
  };
  state = draftHistoryReducer(state, {
    type: "edit",
    patch: { dm: "Second", publicReply: "Public" },
  });
  assert.equal(state.present.graph?.edges.length, 2);
  state = draftHistoryReducer(state, {
    type: "replace",
    value: {
      ...state.present,
      triggerEnabled: false,
      status: "paused",
      published: { dm: "Published" } as never,
    },
  });
  state = draftHistoryReducer(state, { type: "undo" });
  assert.equal(state.present.dm, "First");
  assert.equal(state.present.graph?.edges.length, 1);
  assert.equal(state.present.status, "paused");
  assert.equal(state.present.triggerEnabled, false);
  assert.equal(state.present.published?.dm, "Published");
  state = draftHistoryReducer(state, { type: "redo" });
  assert.equal(state.present.dm, "Second");
  assert.equal(state.present.graph?.edges.length, 2);
  assert.equal(draftContent(state.present).published, undefined);
});
test("workspace calendar boundaries honor daylight saving and invalid dates", () => {
  assert.equal(
    dayBoundary("2026-03-08", "America/New_York"),
    "2026-03-08T05:00:00.000Z",
  );
  assert.equal(
    Date.parse(dayBoundary("2026-03-09", "America/New_York")) -
      Date.parse(dayBoundary("2026-03-08", "America/New_York")),
    23 * 3600000,
  );
  assert.equal(
    Date.parse(dayBoundary("2026-11-02", "America/New_York")) -
      Date.parse(dayBoundary("2026-11-01", "America/New_York")),
    25 * 3600000,
  );
  assert.equal(nextDay("2026-12-31"), "2027-01-01");
  assert.throws(() => dayBoundary("2026-02-30", "UTC"), /valid date/);
  assert.notEqual(
    formatDate("2026-01-01T23:00:00Z", "Africa/Cairo", true),
    formatDate("2026-01-01T23:00:00Z", "UTC", true),
  );
  assert.equal(plural(1, "automation"), "1 automation");
  assert.equal(plural(2, "pending delivery"), "2 pending deliveries");
});
test("draft comparisons ignore API field ordering", () => {
  assert.equal(
    JSON.stringify(draftContent({ name: "A", dm: "Text", link: "" })),
    JSON.stringify(draftContent({ link: "", dm: "Text", name: "A" })),
  );
});
