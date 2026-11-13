// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useCursorNavigation } from "../components/cursor-navigation";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root,
  host: HTMLDivElement,
  navigation: ReturnType<typeof useCursorNavigation>;
function Harness() {
  navigation = useCursorNavigation();
  return null;
}
const render = () => act(async () => root.render(<Harness />));
beforeEach(async () => {
  window.history.replaceState(null, "", "/contacts");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
async function next(cursor: string) {
  await act(async () => navigation.next(cursor));
  await render();
}
async function historyMove(delta: number) {
  await act(async () => {
    const changed = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    window.history.go(delta);
    await changed;
  });
  await render();
}

test("Previous follows the current cursor after browser Back and Forward", async () => {
  await next("second");
  await next("third");
  await historyMove(-1);
  expect(navigation.cursor).toBe("second");
  await historyMove(1);
  expect(navigation.cursor).toBe("third");
  await historyMove(-1);
  await act(async () => navigation.previous());
  await render();
  expect(navigation.cursor).toBe("");
  expect(navigation.canPrevious).toBe(false);
});

test("filter changes and copied cursor links cannot reuse another query's trail", async () => {
  await next("second");
  await next("third");
  window.history.pushState(null, "", "/contacts?tag=another&cursor=copied");
  await render();
  await act(async () => navigation.previous());
  await render();
  expect(window.location.search).toBe("?tag=another");
  window.history.pushState(null, "", "/activity?cursor=delivery");
  await render();
  await act(async () => navigation.previous());
  await render();
  expect(window.location.pathname).toBe("/activity");
  expect(navigation.cursor).toBe("");
});
