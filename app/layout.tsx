import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { authProvider, clerkConfigured } from "@/lib/auth-config";
import "@xyflow/react/dist/style.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Comment Studio · Workspace",
  description:
    "Manage Instagram and Facebook comment automations in an isolated workspace.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const content =
    authProvider() === "clerk" && clerkConfigured() ? (
      <ClerkProvider
        dynamic
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
      >
        {children}
      </ClerkProvider>
    ) : (
      children
    );
  return (
    <html lang="en">
      <body>{content}</body>
    </html>
  );
}
