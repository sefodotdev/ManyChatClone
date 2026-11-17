"use client";
import { useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import type { IdentityWorkspace } from "@/lib/identity";
import { execute } from "./shared";
import { operation, type OperationRequest } from "@/lib/operation-client";
import { Icon } from "./icons";
import AppHeader from "./app-header";
export default function WorkspaceOnboarding({
  workspaces,
  next,
}: {
  workspaces: IdentityWorkspace[];
  next: string;
}) {
  const { user } = useUser(),
    { signOut } = useClerk();
  const [slug, setSlug] = useState("owner"),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(
    request:
      OperationRequest<"switchWorkspace"> | OperationRequest<"claimWorkspace">,
  ) {
    setBusy(true);
    setError("");
    try {
      await execute(request);
      window.location.assign(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  return (
    <main className="workspace-onboarding">
      <AppHeader title="Workspace setup" brandHref="/account">
        <button
          className="text-button"
          onClick={() => signOut({ redirectUrl: "/sign-in" })}
        >
          Sign out
        </button>
      </AppHeader>
      <section>
        <span className="onboarding-eyebrow">Your account is ready</span>
        <h1>Link a previous workspace</h1>
        <p className="onboarding-account">
          Signed in as{" "}
          {user?.primaryEmailAddress?.emailAddress ||
            user?.fullName ||
            "your Clerk account"}
        </p>
        {workspaces.length > 0 && (
          <div className="owned-workspaces">
            {workspaces.map((w) => (
              <button
                disabled={busy}
                key={w.id}
                onClick={() =>
                  submit(operation("switchWorkspace", { id: w.id }))
                }
              >
                <span className="workspace-avatar">{w.name[0]}</span>
                <span>
                  <strong>{w.name}</strong>
                  <small>Open workspace</small>
                </span>
                <Icon name="arrow" size={18} />
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(operation("claimWorkspace", { slug, password }));
          }}
        >
          <>
            <h2>Bring your existing automations</h2>
            <p>
              Use your previous workspace credentials once to link its data to
              this account. Your saved automations and channel credentials stay
              in place.
            </p>
            <label htmlFor="existing-workspace-slug">
              Existing workspace name
            </label>
            <input
              id="existing-workspace-slug"
              required
              maxLength={40}
              autoComplete="username"
              value={slug}
              autoCapitalize="none"
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
            />
            <label htmlFor="existing-workspace-password">
              Existing workspace password
            </label>
            <input
              id="existing-workspace-password"
              required
              maxLength={200}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-submit" disabled={busy}>
            {busy ? "Linking…" : "Link workspace"}
            <Icon name="arrow" size={17} />
          </button>
        </form>
        <p className="onboarding-separation">
          <Icon name="shield" size={16} />
          New channels create their own workspace from New Account.
        </p>
        <Link href="/account" className="text-button">
          Back to Manage Accounts
        </Link>
      </section>
    </main>
  );
}
