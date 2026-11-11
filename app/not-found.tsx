import Link from "next/link";
import AppHeader from "@/components/app-header";
export default function NotFound() {
  return (
    <div className="app-status-page">
      <AppHeader title="Page not found" brandHref="/" />
      <main className="empty-state not-found">
        <h1>Page not found</h1>
        <p>This destination is unavailable.</p>
        <Link href="/" className="button primary">
          Return home
        </Link>
      </main>
    </div>
  );
}
