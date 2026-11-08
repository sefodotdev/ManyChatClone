/** Server-side authentication selection. Missing Clerk keys never enable legacy access. */
export function authProvider(): "clerk" | "legacy" {
  return process.env.AUTH_PROVIDER === "legacy" ? "legacy" : "clerk";
}
export function clerkConfigured() {
  return (
    /^pk_(test|live)_/.test(
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "",
    ) && /^sk_(test|live)_/.test(process.env.CLERK_SECRET_KEY || "")
  );
}
