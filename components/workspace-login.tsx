"use client";
import { useState } from "react";
import type { Setup } from "@/lib/types";
import { api } from "./shared";
import AppHeader, { AppBrand } from "./app-header";
import { Icon } from "./icons";
export default function WorkspaceLogin({ setup }: { setup: Setup }) {
  const [register, setRegister] = useState(false),
    [workspace, setWorkspace] = useState("owner"),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <AppHeader title={register ? "Create workspace" : "Sign in"} />
      <div className="login-page">
        <div className="login-story">
          <AppBrand className="auth-brand" />
          <div>
            <span className="eyebrow">COMMENT AUTOMATION WORKSPACE</span>
            <h1>
              Manage comment replies.
              <br />
              Keep live content controlled.
            </h1>
            <div className="login-bubbles">
              <span>Hey! Can you send me the link?</span>
              <span>
                Already in your DMs. <Icon name="send" />
              </span>
            </div>
          </div>
          <small>Your own workspace. Your own conversations.</small>
        </div>
        <form
          className="login-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await api("/api/session", {
                method: "POST",
                body: JSON.stringify({
                  mode: register ? "register" : "login",
                  workspace,
                  password,
                }),
              });
              location.reload();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="tiny-label">
            {register ? "CREATE A WORKSPACE" : "WELCOME BACK"}
          </span>
          <h2>
            {register ? (
              <>
                A space that’s
                <br />
                all yours.
              </>
            ) : (
              <>
                Good conversations
                <br />
                start here.
              </>
            )}
          </h2>
          <p>
            {register
              ? "Create a separate workspace for your Pages, automations, and messages."
              : "Sign in to manage your automations and connections."}
          </p>
          <label>
            Workspace name
            <input
              aria-label="Workspace name"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={40}
              pattern="[a-z0-9][a-z0-9-]{2,39}"
              placeholder="e.g. your-studio"
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value.toLowerCase())}
            />
          </label>
          <small className="login-hint">
            {register
              ? "Use 3–40 lowercase letters, numbers, or hyphens. Keep this name to sign in again."
              : "Use your workspace name. The original workspace is named “owner”."}
          </small>
          <label>
            Workspace password
            <input
              aria-label="Workspace password"
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              required
              minLength={register ? 12 : undefined}
              maxLength={200}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {register && (
            <small className="login-hint">
              At least 12 characters. There is no password recovery in this
              testing release.
            </small>
          )}
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy
              ? register
                ? "Creating workspace…"
                : "Signing in…"
              : register
                ? "Create workspace"
                : "Sign in"}
            <Icon name="arrow" />
          </button>
          {setup.signupEnabled && (
            <div className="login-switch">
              <span>
                {register ? "Already have a workspace?" : "Here to try it out?"}
              </span>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setRegister(!register);
                  setWorkspace(register ? "owner" : "");
                  setPassword("");
                  setError("");
                }}
              >
                {register ? "Sign in" : "Create your own workspace"}
                <Icon name="arrow" size={15} />
              </button>
            </div>
          )}
          {register && (
            <p className="signup-policy">
              Your workspace is private to your login. Meta access requires
              eligible permissions separately. Connecting a social account opens
              Meta’s authorization flow.{" "}
              <a
                href="https://admanage.ai/privacy"
                target="_blank"
                rel="noreferrer"
              >
                Privacy policy
              </a>
            </p>
          )}
        </form>
      </div>
    </>
  );
}
