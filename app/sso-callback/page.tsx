import { ClerkSSOCallback, AuthUnavailable } from "@/components/clerk-auth";
import { authProvider, clerkConfigured } from "@/lib/auth-config";
import { safeAuthReturn } from "@/lib/auth-navigation";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = await searchParams;
  return authProvider() === "clerk" && clerkConfigured() ? (
    <ClerkSSOCallback returnTo={safeAuthReturn(search.redirect_url)} />
  ) : (
    <AuthUnavailable />
  );
}
