import { redirect } from "next/navigation";
import { authProvider } from "@/lib/auth-config";
import { safeAuthReturn } from "@/lib/auth-navigation";
import { currentWorkspace, loginRequired, clerkIdentity } from "@/lib/auth";
import { automations, channels, activity, stats } from "@/lib/db";
import { appUrl, setupMissing, connectionSetupIssue } from "@/lib/security";
import { signupEnabled } from "@/lib/accounts";
import { workspaceSettings } from "@/lib/contacts";
import { db } from "@/lib/db";
import { workspaceReadiness } from "@/lib/readiness";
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
  return (
    <Studio
      initialSettings={
        authenticated
          ? workspaceSettings(workspace!.id)
          : { name: "My workspace", timezone: "UTC", collapsedNav: false }
      }
      initialContactCount={
        authenticated
          ? (
              db
                .prepare("SELECT COUNT(*) AS n FROM contacts WHERE workspace=?")
                .get(workspace!.id) as { n: number }
            ).n
          : null
      }
      initial={{
        readiness: authenticated
          ? workspaceReadiness(workspace!.id)
          : undefined,
        stats: authenticated
          ? stats(workspace!.id)
          : { sentDm: 0, sentReply: 0, byAutomation: {} },
        automations: authenticated ? automations(workspace!.id) : [],
        channels: authenticated ? channels(workspace!.id) : [],
        activity: authenticated ? activity(workspace!.id) : [],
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
