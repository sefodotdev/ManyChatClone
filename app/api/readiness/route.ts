import { guard, workspaceId } from "@/lib/auth";
import { workspaceReadiness } from "@/lib/readiness";
export async function GET(req: Request) {
  const denied = await guard(req);
  return (
    denied ||
    Response.json(workspaceReadiness(await workspaceId()), {
      headers: { "Cache-Control": "private, no-store" },
    })
  );
}
