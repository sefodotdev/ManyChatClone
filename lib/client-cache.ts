/** Browser cache policy. Authenticated responses are never persisted to disk/CDN. */
export const LIVE_REFRESH_MS = 60_000;
export function cacheKey(url: string) {
  const [path, search = ""] = url.split("?");
  const params = new URLSearchParams(search);
  if (path === "/api/automations" && params.get("view") === "library") {
    params.delete("layout");
    params.delete("templates");
  }
  for (const [key, value] of [...params]) if (!value) params.delete(key);
  params.sort();
  return `${path}${params.size ? `?${params}` : ""}`;
}
export function cacheLifetime(url: string) {
  const key = cacheKey(url);
  if (/^\/api\/(workspaces|folders|tags|templates|settings)(\?|$)/.test(key))
    return 5 * 60_000;
  if (key.startsWith("/api/channels?")) return 5 * 60_000;
  if (key === "/api/channels" || key === "/api/readiness") return 60_000;
  return 30_000;
}
/** Invalidate lists, details, metrics and dependent summaries together. */
export function affectedResources(url: string): string[] {
  if (url.startsWith("/api/rpc/")) {
    const name = url.slice("/api/rpc/".length);
    if (name === "currentWorkspace") return []; // RPC query, no write invalidation.
    const resource = /Automation|Draft|Revision|Trigger/.test(name)
      ? "automations"
      : /Folder/.test(name)
        ? "folders"
        : /Tag/.test(name) && !/Contact/.test(name)
          ? "tags"
          : /Contact/.test(name)
            ? "contacts"
            : /Sequence/.test(name)
              ? "sequences"
              : /Template/.test(name)
                ? "templates"
                : /Settings/.test(name)
                  ? "settings"
                  : /Delivery/.test(name)
                    ? "operations"
                    : /Channel|Account/.test(name)
                      ? "channels"
                      : "workspaces";
    return affectedResources(`/api/${resource}`);
  }
  switch (url.split("?")[0]) {
    case "/api/automations":
      return ["automations", "templates", "operations", "readiness"];
    case "/api/folders":
      return ["folders", "automations", "operations"];
    case "/api/tags":
    case "/api/contacts":
      return ["tags", "contacts", "operations"];
    case "/api/sequences":
      return ["sequences", "contacts", "automations"];
    case "/api/templates":
      return ["templates", "automations", "operations", "readiness"];
    case "/api/channels":
    case "/api/account/channels":
      return [
        "channels",
        "account/channels",
        "workspaces",
        "automations",
        "readiness",
        "operations",
      ];
    case "/api/settings":
      return ["settings", "workspaces", "account/channels", "operations"];
    case "/api/operations":
      return ["operations", "activity", "stats", "automations", "readiness"];
    case "/api/workspaces":
    case "/api/session":
      return ["*"];
    default:
      return [];
  }
}
export function matchesResource(key: string, resources: string[]) {
  return (
    resources.includes("*") ||
    resources.some((resource) => key.split("?")[0] === `/api/${resource}`)
  );
}
