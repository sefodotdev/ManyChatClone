import { redirect } from "next/navigation";
import { authProvider, clerkConfigured } from "@/lib/auth-config";
import { clerkIdentity } from "@/lib/auth";
import { safeAuthReturn } from "@/lib/auth-navigation";
import { ClerkAuthForm, AuthUnavailable } from "./clerk-auth";
export default async function AuthPage({
  signup = false,
  searchParams,
}: {
  signup?: boolean;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = await searchParams,
    returnTo = safeAuthReturn(search.redirect_url);
  if (authProvider() === "legacy") redirect("/");
  if (!clerkConfigured()) return <AuthUnavailable signup={signup} />;
  if (await clerkIdentity()) redirect(returnTo);
  return <ClerkAuthForm signup={signup} returnTo={returnTo} />;
}
