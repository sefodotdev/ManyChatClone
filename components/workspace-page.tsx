import { redirect } from "next/navigation";
import { authProvider } from "@/lib/auth-config";
import { safeAuthReturn } from "@/lib/auth-navigation";
import { currentWorkspace, loginRequired, clerkIdentity } from "@/lib/auth";
import { backend } from "@/lib/backend";
import { appUrl, setupMissing, connectionSetupIssue } from "@/lib/security";
import { signupEnabled } from "@/lib/passwords";
import Studio from "@/components/studio";
export const dynamic = "force-dynamic";
export default async function Page({ returnTo = "/" }: { returnTo?: string }) {
  const workspace = await currentWorkspace(),
    authenticated = !!workspace,
    missing = setupMissing();
  if (authProvider() === "clerk" && !authenticated) {
    const target = safeAuthReturn(returnTo);
    redirect(
      (await clerkIdentity())
        ? `/onboarding?next=${encodeURIComponent(target)}`
        : `/sign-in?redirect_url=${encodeURIComponent(target)}`,
    );
  }
  const dashboard = authenticated ? await backend("dashboard") : null;
  return (
    <Studio
      initialSettings={
        dashboard?.settings || {
          name: "My workspace",
          timezone: "UTC",
          collapsedNav: false,
        }
      }
      initialContactCount={dashboard?.contactCount ?? null}
      initial={{
        readiness: dashboard?.readiness,
        stats: dashboard?.stats || {
          sentDm: 0,
          sentReply: 0,
          byAutomation: {},
        },
        automations: dashboard?.automations || [],
        channels: dashboard?.channels || [],
        activity: dashboard?.activity || [],
        setup: {
          authProvider: authProvider(),
          workspaceName: workspace?.name,
          workspaceSlug: workspace?.slug,
          signupEnabled: signupEnabled(),
          configured: missing.length === 0,
          connectionIssue: connectionSetupIssue(missing),
          missing: workspace?.slug === "owner" ? missing : [],
          appUrl: appUrl(),
          authenticated,
          loginRequired: loginRequired(),
          production: process.env.NODE_ENV === "production",
        },
      }}
    />
  );
}
