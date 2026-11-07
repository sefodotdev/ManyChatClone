"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="error-page">
      <h1>Let’s try that again.</h1>
      <p>
        The workspace could not load. Your saved automations are still in the
        database.
      </p>
      <button className="button primary" onClick={reset}>
        Reload workspace
      </button>
    </main>
  );
}
