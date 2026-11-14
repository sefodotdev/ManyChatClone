import { redirect } from "next/navigation";
import { clerkIdentity } from "@/lib/auth";
import { setupMissing } from "@/lib/security";
import AccountManager from "./account-manager";

export default async function AccountPage({
  creating = false,
}: {
  creating?: boolean;
}) {
  const identity = await clerkIdentity();
  if (!identity)
    redirect(
      `/sign-in?redirect_url=${encodeURIComponent(creating ? "/account/new" : "/account")}`,
    );
  return (
    <AccountManager
      creating={creating}
      configured={setupMissing().length === 0}
      instagramUnifiedConfigured={!!process.env.META_INSTAGRAM_LOGIN_CONFIG_ID}
    />
  );
}
