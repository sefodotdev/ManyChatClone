import { notFound, redirect } from "next/navigation";
import WorkspacePage from "@/components/workspace-page";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { path = [] } = await params;
  const search = await searchParams;
  const legacy = search.view;
  if (!path.length && typeof legacy === "string") {
    const routes: Record<string, string> = {
      overview: "/",
      automation: "/automation",
      activity: "/activity",
      channels: "/settings/channels",
      settings: "/settings/general",
    };
    if (routes[legacy]) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(search))
        if (k !== "view" && typeof v === "string") q.set(k, v);
      redirect(`${routes[legacy]}${q.size ? "?" + q : ""}`);
    }
  }
  const [module, section, action, platform] = path;
  const valid =
    !path.length ||
    (module === "automation" && path.length <= 2) ||
    (module === "contacts" && path.length <= 2) ||
    (module === "activity" && path.length === 1) ||
    (module === "settings" &&
      ((path.length === 2 &&
        ["general", "channels", "logs", "access", "templates"].includes(
          section,
        )) ||
        (path.length === 4 &&
          section === "channels" &&
          action === "connect" &&
          ["instagram", "facebook"].includes(platform))));
  if (!valid) notFound();
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(search))
    if (typeof value === "string") q.set(key, value);
  return (
    <WorkspacePage returnTo={`/${path.join("/")}${q.size ? `?${q}` : ""}`} />
  );
}
