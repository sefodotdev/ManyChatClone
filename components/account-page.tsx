import { redirect } from "next/navigation";
import { clerkIdentity } from "@/lib/auth";
import { backend } from "@/lib/backend";
import { setupMissing } from "@/lib/security";
import AccountManager from "./account-manager";

export default async function AccountPage({
  creating = false,
}: {
  creating?: boolean;
}) {
  if (!(await clerkIdentity()))
    redirect(
      `/sign-in?redirect_url=${encodeURIComponent(creating ? "/account/new" : "/account")}`,
    );
  return (
    <AccountManager
      initial={await backend("account")}
      creating={creating}
      configured={setupMissing().length === 0}
    />
  );
}
