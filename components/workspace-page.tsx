import { authProvider } from "@/lib/auth-config";
import { currentWorkspace, loginRequired, clerkIdentity } from "@/lib/auth";
import { backend } from "@/lib/backend";
import { appUrl, setupMissing, connectionSetupIssue } from "@/lib/security";
import { signupEnabled } from "@/lib/passwords";
import Studio from "@/components/studio";
import { DataCacheProvider } from "./data-cache";
export const dynamic = "force-dynamic";
export default async function Page() {
  const workspace = await currentWorkspace(),
    authenticated = !!workspace,
    missing = setupMissing();
  // The route page preserves the exact return URL when redirecting unauthenticated
  // Clerk users. This layout persists the workspace shell during navigation.
  if (authProvider() === "clerk" && !authenticated) return null;
  const dashboard = authenticated ? await backend("dashboard") : null;
  return (
    <DataCacheProvider
      workspaceId={workspace?.id}
      key={`${(await clerkIdentity()) || "legacy"}:${workspace?.id || "anonymous"}`}
      initial={
        dashboard
          ? {
              "/api/automations": dashboard.automations,
              "/api/channels": dashboard.channels,
              "/api/activity": dashboard.activity,
              "/api/stats": dashboard.stats,
              "/api/readiness": dashboard.readiness,
              "/api/settings": dashboard.settings,
              "/api/contacts?count=1": { total: dashboard.contactCount },
            }
          : {}
      }
    >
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
    </DataCacheProvider>
  );
}
