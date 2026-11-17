import { operations, type Operation, type Input } from "@/lib/operations";
import { runOperation } from "@/lib/operation-server";
import { backendError } from "@/lib/backend";
import { checkOrigin } from "@/lib/auth";
export async function POST(
  req: Request,
  context: { params: Promise<{ operation: string }> },
) {
  if (!checkOrigin(req))
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const { operation } = await context.params;
  if (
    !Object.hasOwn(operations, operation) ||
    ["login", "logout", "webhook"].includes(operation)
  )
    return Response.json({ error: "Unsupported operation." }, { status: 404 });
  const input = await req.json().catch(() => null);
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    "workspace" in input ||
    "credential" in input
  )
    return Response.json(
      { error: "Expected an operation input object." },
      { status: 400 },
    );
  try {
    return Response.json(
      await runOperation(operation as Operation, input as Input<Operation>),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return backendError(error);
  }
}
