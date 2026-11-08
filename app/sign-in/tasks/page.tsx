import { ClerkTaskNotice, AuthUnavailable } from "@/components/clerk-auth";
import { authProvider, clerkConfigured } from "@/lib/auth-config";
export const dynamic = "force-dynamic";
export default function Page() {
  return authProvider() === "clerk" && clerkConfigured() ? (
    <ClerkTaskNotice />
  ) : (
    <AuthUnavailable />
  );
}
