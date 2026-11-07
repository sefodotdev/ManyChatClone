import { currentWorkspace, loginRequired } from "@/lib/auth";
import { automations, channels, activity, stats } from "@/lib/db";
import { appUrl, setupMissing } from "@/lib/security";
import { signupEnabled } from "@/lib/accounts";
import Studio from "@/components/studio";
export const dynamic = "force-dynamic";
export default async function Page() {
  const workspace = await currentWorkspace(),
    authenticated = !!workspace,
    missing = setupMissing();
  return (
    <Studio
      initial={{
        stats: authenticated
          ? stats(workspace!.id)
          : { sentDm: 0, sentReply: 0, byAutomation: {} },
        automations: authenticated ? automations(workspace!.id) : [],
        channels: authenticated ? channels(workspace!.id) : [],
        activity: authenticated ? activity(workspace!.id) : [],
        setup: {
          workspaceName: workspace?.name,
          workspaceSlug: workspace?.slug,
          signupEnabled: signupEnabled(),
          configured: missing.length === 0,
          missing,
          appUrl: appUrl(),
          authenticated,
          loginRequired: loginRequired(),
          production: process.env.NODE_ENV === "production",
        },
      }}
    />
  );
}
