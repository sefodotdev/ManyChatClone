// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  useDraftPersistence,
  type SaveDraft,
} from "../components/editor-persistence";
import type { Automation } from "../lib/types";
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const initial: Automation = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "Draft",
  platform: "instagram",
  channelId: "",
  postId: "",
  trigger: "any",
  keywords: [],
  publicReply: "",
  dm: "Original",
  link: "",
  status: "draft",
  createdAt: "old",
  updatedAt: "old",
  draftVersion: 4,
};
const key = "audit-editor-recovery";
let root: Root,
  host: HTMLDivElement,
  state: ReturnType<typeof useDraftPersistence>;
const onDirty = vi.fn();
function Harness({ save }: { save: SaveDraft }) {
  state = useDraftPersistence({
    initial,
    onSave: save,
    onDirty,
    draftStorageKey: key,
    published: false,
  });
  return <div>{state.form.dm}</div>;
}
async function render(save: SaveDraft) {
  await act(async () => root.render(<Harness save={save} />));
}
async function edit(dm: string) {
  await act(async () => {
    state.hasEdited.current = true;
    state.dispatch({ type: "edit", patch: { dm } });
    state.setDirty(true);
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.clearAllTimers();
  vi.useRealTimers();
  sessionStorage.clear();
});
it("preserves local content and recovery after a conflicting save", async () => {
  const save = vi.fn<SaveDraft>(async () => {
    throw new Error("This draft changed in another tab. Reload and reconcile.");
  });
  await render(save);
  await edit("Local edits");
  await act(async () => {
    expect(await state.save("save")).toBe(false);
  });
  expect(state.form.dm).toBe("Local edits");
  expect(state.dirty).toBe(true);
  expect(state.error).toContain("another tab");
  expect(JSON.parse(sessionStorage.getItem(key)!).draft.dm).toBe("Local edits");
  expect(save.mock.calls[0][0].draftVersion).toBe(4);
});
it("publishes edits made during autosave using the newly committed version", async () => {
  let release!: (value: Automation) => void;
  const gate = new Promise<Automation>((resolve) => {
    release = resolve;
  });
  const save = vi
    .fn<SaveDraft>()
    .mockImplementationOnce(() => gate)
    .mockImplementationOnce(async (a) => ({
      ...initial,
      ...a,
      draftVersion: 6,
      status: "active",
    }));
  await render(save);
  await edit("Autosave content");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(701);
  });
  expect(save).toHaveBeenCalledTimes(1);
  await edit("Latest local content");
  let publication!: Promise<boolean>;
  await act(async () => {
    publication = state.save("publish");
  });
  await act(async () => {
    release({ ...initial, dm: "Autosave content", draftVersion: 5 });
    await publication;
  });
  expect(save.mock.calls[1][0]).toMatchObject({
    dm: "Latest local content",
    draftVersion: 5,
  });
  expect(state.form.dm).toBe("Latest local content");
});
it("discarding old recovery retains the current token while restoring it retains its original token", async () => {
  sessionStorage.setItem(
    key,
    JSON.stringify({
      version: 1,
      draft: { ...initial, dm: "Stale recovery", draftVersion: 2 },
    }),
  );
  const save = vi.fn<SaveDraft>(async (a) => ({
    ...initial,
    ...a,
    draftVersion: 5,
  }));
  await render(save);
  await act(async () => {
    state.setRecovery(null);
    state.setDirty(false);
  });
  await edit("Fresh edit");
  await act(async () => {
    await state.save("save");
  });
  expect(save.mock.calls[0][0].draftVersion).toBe(4);
});
it("restoring a stale recovery cannot overwrite a newer server draft", async () => {
  sessionStorage.setItem(
    key,
    JSON.stringify({
      version: 1,
      draft: { ...initial, dm: "Stale recovery", draftVersion: 2 },
    }),
  );
  const save = vi.fn<SaveDraft>(async () => {
    throw new Error("This draft changed in another tab.");
  });
  await render(save);
  await act(async () => state.restoreRecovery());
  await act(async () => {
    expect(await state.save("save")).toBe(false);
  });
  expect(save.mock.calls[0][0].draftVersion).toBe(2);
  expect(state.form.dm).toBe("Stale recovery");
  expect(state.dirty).toBe(true);
});
it("first autosave cannot replace a public-response connection added while it was in flight", async () => {
  let release!: (value: Automation) => void;
  const gate = new Promise<Automation>((resolve) => {
    release = resolve;
  });
  const save = vi.fn<SaveDraft>().mockImplementationOnce(() => gate);
  await render(save);
  await edit("First edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(701);
  });
  const snapshot = save.mock.calls[0][0];
  await act(async () => {
    state.dispatch({ type: "edit", patch: { publicReply: "Public response" } });
    state.setDirty(true);
  });
  await act(async () => release({ ...initial, ...snapshot, draftVersion: 5 }));
  expect(state.form.publicReply).toBe("Public response");
  expect(state.form.graph!.edges.map((edge) => edge.target).sort()).toEqual([
    "private-reply",
    "public-response",
  ]);
});
