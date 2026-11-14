"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { FacebookConnectionLoading } from "./facebook-connection";

export default function AccountLoading() {
  const pathname = usePathname();
  const q = useSearchParams();
  if (pathname === "/account/new" && q.get("platform") === "facebook")
    return <FacebookConnectionLoading reconnect={!!q.get("reconnect")} />;
  return (
    <p className="screen-loading" role="status">
      Loading your accounts…
    </p>
  );
}
