import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Manychat Studio · Comment to DM",
  description:
    "Turn your comments into conversations. Create Instagram and Facebook comment automations in your own workspace.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
