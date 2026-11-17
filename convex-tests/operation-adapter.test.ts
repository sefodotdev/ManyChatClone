import { beforeEach, expect, it, vi } from "vitest";
const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/operation-server", () => ({ runOperation: run }));
import { legacyOperation } from "../lib/operation-adapter";
beforeEach(() => run.mockReset());
it("preserves the browser activity-log URL through the concrete operation", async () => {
  run.mockResolvedValue({
    logs: [{ action: "contacts.export" }],
    activity: [],
  });
  const result = await legacyOperation(
    "operations",
    "query",
    {},
    { view: "logs", action: "contacts.export" },
  );
  expect(run).toHaveBeenCalledWith("operations", {
    logs: "1",
    action: "contacts.export",
  });
  expect(result).toMatchObject({
    logs: [{ action: "contacts.export" }],
    activity: [],
  });
});
it.each([
  ["channels", { id: "instagram:connected", action: "typo" }, {}],
  ["workspaces", { name: "Unintended workspace", action: "typo" }, {}],
  [
    "automations",
    { id: "flow", folderId: "", action: "typo", expectedVersion: 1 },
    { method: "PATCH" },
  ],
  ["automations", { id: "flow", intent: "typo" }, {}],
  [
    "contacts",
    { id: "person", tagId: "tag", remove: true, action: "typo" },
    {},
  ],
  [
    "operations",
    {
      id: "job",
      outcome: "sent",
      note: "Unintended acceptance",
      action: "typo",
    },
    {},
  ],
] as const)(
  "rejects unknown legacy %s commands before any mutation",
  async (name, body, q) => {
    await expect(legacyOperation(name, "mutation", body, q)).rejects.toThrow(
      /action/i,
    );
    expect(run).not.toHaveBeenCalled();
  },
);
