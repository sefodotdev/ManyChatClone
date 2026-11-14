import { clerkIdentity } from "@/lib/auth";
import { backend } from "@/lib/backend";
import { DataCacheProvider } from "@/components/data-cache";
import { Suspense } from "react";
import AccountLoading from "@/components/account-loading";

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<AccountLoading />}>
      <AccountCatalogProvider>{children}</AccountCatalogProvider>
    </Suspense>
  );
}

async function AccountCatalogProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const identity = await clerkIdentity();
  if (!identity) return children;
  return (
    <DataCacheProvider
      key={identity}
      initial={{ "/api/account/channels": await backend("account") }}
    >
      {children}
    </DataCacheProvider>
  );
}
