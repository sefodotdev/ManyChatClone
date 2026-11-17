import { backend, backendError } from "./backend";
import { workspaceScope } from "./workspace-scope";
import { authorizeRequest } from "./auth";
import { csvDocument } from "./export";
import { formatDate } from "./format";
import { isMutationName, isQueryName } from "./backend-contracts";
import type { QueryName, MutationName } from "./backend-contracts";

export function apiHandler(
  name: QueryName | MutationName,
  method: "GET" | "POST" | "PATCH" | "DELETE",
) {
  return async (req: Request) => {
    const authorization = await authorizeRequest(req, method !== "GET");
    if (authorization.denied) return authorization.denied;
    const scope = authorization.workspace.id;
    return workspaceScope.run(scope, async () => {
      const q = Object.fromEntries(new URL(req.url).searchParams),
        mutate = method !== "GET";
      let body: Record<string, unknown> = {};
      if (mutate && method !== "DELETE") {
        try {
          body = await req.json();
        } catch {
          return Response.json({ error: "Invalid JSON." }, { status: 400 });
        }
        if (!body || typeof body !== "object" || Array.isArray(body))
          return Response.json(
            { error: "Expected a JSON object." },
            { status: 400 },
          );
      }
      try {
        if (name === "channels" && method === "GET" && q.media)
          return Response.json(
            await backend("channels.media", "action", {
              id: q.media,
              after: q.after || "",
            }),
          );
        if (name === "channels" && method === "POST" && body.action === "check")
          return Response.json(await backend("channels.check", "action", body));
        if (name === "contacts" && method === "GET" && q.count === "1")
          return Response.json({ total: await backend("contactCount") });
        if (name === "contacts" && method === "GET" && q.format === "csv") {
          const { items, timezone } = await backend(
            "contacts",
            "query",
            {},
            { export: "1" },
          );
          const csv = csvDocument([
            [
              "ID",
              "Name",
              "Channel",
              "Account ID",
              "Person ID",
              "Subscription",
              "Subscribed at (UTC)",
              "Email",
              "Phone",
              "First name",
              "Last name",
              "Locale",
              "Last text input",
              "Tags",
              "First observed (UTC)",
              "Last observed (UTC)",
              `First observed (workspace: ${timezone})`,
              `Last observed (workspace: ${timezone})`,
            ],
            ...items.map((r) => [
              r.id,
              r.name,
              r.platform,
              r.accountId,
              r.authorId,
              r.subscription,
              r.fields?.subscribed,
              r.fields?.email,
              r.fields?.phone,
              r.fields?.first_name,
              r.fields?.last_name,
              r.fields?.locale,
              r.fields?.last_text_input,
              r.tags.map((t) => t.name).join(", "),
              r.createdAt,
              r.updatedAt,
              formatDate(r.createdAt, timezone),
              formatDate(r.updatedAt, timezone),
            ]),
          ]);
          await backend("contacts.export", "mutation", { count: items.length });
          return new Response(csv, {
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="contacts.csv"',
              "Cache-Control": "no-store",
            },
          });
        }
        if (mutate ? !isMutationName(name) : !isQueryName(name))
          return Response.json(
            { error: "Unsupported operation." },
            { status: 404 },
          );
        const params = { ...q, method };
        const result =
          mutate && isMutationName(name)
            ? await backend(name, "mutation", body, params)
            : isQueryName(name)
              ? await backend(name, "query", body, params)
              : null;
        return Response.json(result, {
          headers: { "Cache-Control": "private, no-store" },
        });
      } catch (e) {
        return backendError(e);
      }
    });
  };
}
