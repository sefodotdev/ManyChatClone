import { activity } from "@/lib/db";
import { guard, workspaceId } from "@/lib/auth";
export async function GET(req: Request) {
  const denied = await guard(req);
  return denied || Response.json(activity(await workspaceId()));
}
