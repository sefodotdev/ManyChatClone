import { redirect } from "next/navigation";
import { clerkIdentity } from "@/lib/auth";
import { identityWorkspaces } from "@/lib/identity";
import { safeAuthReturn } from "@/lib/auth-navigation";
import WorkspaceOnboarding from "@/components/workspace-onboarding";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await clerkIdentity();
  if (!userId) redirect("/sign-in");
  const params = await searchParams;
  if (params.legacy !== "1") redirect("/account");
  return (
    <WorkspaceOnboarding
      workspaces={await identityWorkspaces(userId)}
      next={safeAuthReturn(params.next)}
    />
  );
}
