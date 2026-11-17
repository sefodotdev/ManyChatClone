import { operation } from "../lib/operations";
import type { useApi, useCachedQuery } from "../components/data-cache";
declare const request: ReturnType<typeof useApi>;
declare const read: typeof useCachedQuery;
// Compiled by npm run typecheck. These assertions bind frontend inputs and
// results to the same concrete Convex functions used by the gateway.
export async function operationContracts() {
  // @ts-expect-error Navigation selection has no REST/SWR read adapter.
  read(operation("currentWorkspace", {}));
  const page = await request(operation("contacts", {}));
  page.items.map((contact) => contact.name);
  // @ts-expect-error Cursor browsing does not claim an exact filtered total.
  page.total;
  // @ts-expect-error Updates require an optimistic version token.
  operation("renameAutomation", { id: "id", name: "Name" });
  // @ts-expect-error Callers cannot choose a fabricated response type.
  request<{ token: string }>(operation("settings", {}));
  operation("saveSettings", {
    name: "Name",
    timezone: "UTC",
    collapsedNav: false,
    // @ts-expect-error Ownership is derived from the verified identity.
    owner: "someone-else",
  });
}
