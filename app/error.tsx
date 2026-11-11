"use client";
import AppHeader from "@/components/app-header";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="app-status-page">
      <AppHeader title="Workspace unavailable" brandHref="/" />
      <main className="empty-state not-found">
        <h1>Workspace could not load</h1>
        <p>The workspace could not load. Please retry.</p>
        <button className="button primary" onClick={reset}>
          Reload workspace
        </button>
      </main>
    </div>
  );
}
