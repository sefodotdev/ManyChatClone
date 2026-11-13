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
  const shell = authenticated ? await backend("shell") : null;
  return (
    <DataCacheProvider
      workspaceId={workspace?.id}
      key={`${(await clerkIdentity()) || "legacy"}:${workspace?.id || "anonymous"}`}
      initial={
        shell
          ? {
              "/api/channels": shell.channels,
              "/api/settings": shell.settings,
            }
          : {}
      }
    >
      <Studio
        initialSettings={
          shell?.settings || {
            name: "My workspace",
            timezone: "UTC",
            collapsedNav: false,
          }
        }
        initialContactCount={null}
        initial={{
          stats: {
            sentDm: 0,
            sentReply: 0,
            byAutomation: {},
          },
          automations: [],
          channels: shell?.channels || [],
          activity: [],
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
