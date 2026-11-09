import { guard, workspaceId } from "@/lib/auth";
import { installTemplate, installedTemplates } from "@/lib/template-install";
import { OperationError } from "@/lib/operations";
export async function GET(req: Request) {
  const denied = await guard(req);
  return denied || Response.json(installedTemplates(await workspaceId()));
}
export async function POST(req: Request) {
  const denied = await guard(req, true);
  if (denied) return denied;
  let input;
  try {
    input = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    return Response.json({ error: "Expected a JSON object." }, { status: 400 });
  try {
    return Response.json(installTemplate(await workspaceId(), input));
  } catch (e) {
    if (e instanceof OperationError)
      return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
