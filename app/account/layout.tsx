import { clerkIdentity } from "@/lib/auth";
import { backend } from "@/lib/backend";
import { DataCacheProvider } from "@/components/data-cache";
export default async function AccountLayout({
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
