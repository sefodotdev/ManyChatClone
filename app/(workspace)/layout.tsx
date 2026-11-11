import WorkspacePage from "@/components/workspace-page";
export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <WorkspacePage />
    </>
  );
}
