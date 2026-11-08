import Link from "next/link";
export default function NotFound() {
  return (
    <main className="empty-state not-found">
      <h1>Page not found</h1>
      <p>This destination is unavailable.</p>
      <Link href="/" className="button primary">
        Return home
      </Link>
    </main>
  );
}
