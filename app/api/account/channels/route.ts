import { clerkIdentity, checkOrigin } from "@/lib/auth";
import { backend, backendError } from "@/lib/backend";

export async function GET() {
  if (!(await clerkIdentity()))
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  try {
    return Response.json(await backend("account"), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return backendError(error);
  }
}
export async function POST(req: Request) {
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  if (!(await clerkIdentity()))
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body.assetId !== "string" || body.assetId.length > 500)
    return Response.json(
      { error: "Choose an authorized account." },
      { status: 400 },
    );
  try {
    return Response.json(
      await backend("account.connect", "action", { assetId: body.assetId }),
    );
  } catch (error) {
    return backendError(error);
  }
}
