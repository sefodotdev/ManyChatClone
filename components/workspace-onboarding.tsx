"use client";
import { useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import type { IdentityWorkspace } from "@/lib/identity";
import { api } from "./shared";
import { Icon } from "./icons";
export default function WorkspaceOnboarding({
  workspaces,
  next,
}: {
  workspaces: IdentityWorkspace[];
  next: string;
}) {
  const { user } = useUser(),
    { signOut } = useClerk();
  const [mode, setMode] = useState<"create" | "claim">("create"),
    [name, setName] = useState("My workspace"),
    [slug, setSlug] = useState("owner"),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(body: Record<string, string>) {
    setBusy(true);
    setError("");
    try {
      await api("/api/workspaces", {
        method: "POST",
        body: JSON.stringify(body),
      });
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
      <header>
        <Link className="auth-brand" href="/">
          <span className="auth-brand-symbol">
            <Icon name="comment" size={23} weight="fill" />
          </span>
          Comment Studio
        </Link>
        <button
          className="text-button"
          onClick={() => signOut({ redirectUrl: "/sign-in" })}
        >
          Sign out
        </button>
      </header>
      <section>
        <span className="onboarding-eyebrow">Your account is ready</span>
        <h1>
          {workspaces.length ? "Choose a workspace" : "Set up your workspace"}
        </h1>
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
                onClick={() => submit({ action: "switch", id: w.id })}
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
        <div
          className="onboarding-choice"
          role="group"
          aria-label="Workspace setup"
        >
          <button
            className={mode === "create" ? "selected" : ""}
            aria-pressed={mode === "create"}
            onClick={() => {
              setMode("create");
              setError("");
            }}
          >
            Create a workspace
          </button>
          <button
            className={mode === "claim" ? "selected" : ""}
            aria-pressed={mode === "claim"}
            onClick={() => {
              setMode("claim");
              setError("");
            }}
          >
            Link existing workspace
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(
              mode === "create"
                ? { action: "create", name }
                : { action: "claim", slug, password },
            );
          }}
        >
          {mode === "create" ? (
            <>
              <h2>A place for your conversations</h2>
              <p>
                Keep your connected accounts, contacts and automations together.
              </p>
              <label htmlFor="new-workspace-name">Workspace name</label>
              <input
                id="new-workspace-name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </>
          ) : (
            <>
              <h2>Bring your existing automations</h2>
              <p>
                Use your previous workspace credentials once to link its data to
                this account. Your saved automations and channel credentials
                stay in place.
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
          )}
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-submit" disabled={busy}>
            {busy
              ? "Setting up…"
              : mode === "create"
                ? "Create workspace"
                : "Link workspace"}
            <Icon name="arrow" size={17} />
          </button>
        </form>
        <p className="onboarding-separation">
          <Icon name="shield" size={16} />
          Facebook sign-in identifies you. Connecting a Page for messaging is a
          separate step inside the workspace.
        </p>
      </section>
    </main>
  );
}
