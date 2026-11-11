"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  useAuth,
  useClerk,
  useSignIn,
  useSignUp,
  HandleSSOCallback,
} from "@clerk/nextjs";
import type {
  SignInFutureResource,
  SignUpFutureResource,
} from "@clerk/nextjs/types";
import AuthShell from "./auth-shell";
import { Icon } from "./icons";
import { clerkErrorCode, clerkErrorMessage } from "@/lib/clerk-errors";

type Stage =
  "email" | "code" | "signup-email" | "signup-code" | "mfa" | "additional";
export function ClerkAuthForm({
  signup = false,
  returnTo = "/",
}: {
  signup?: boolean;
  returnTo?: string;
}) {
  const { signIn, fetchStatus: signInStatus } = useSignIn(),
    { signUp, fetchStatus: signUpStatus } = useSignUp(),
    { isLoaded, isSignedIn } = useAuth();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [stage, setStage] = useState<Stage>("email"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [resendAt, setResendAt] = useState(0),
    [remaining, setRemaining] = useState(0),
    [notice, setNotice] = useState("");
  const codeInput = useRef<HTMLInputElement>(null);
  const destination = returnTo;
  const pending =
    busy ||
    !ready ||
    !isLoaded ||
    signInStatus === "fetching" ||
    signUpStatus === "fetching";
  useEffect(() => {
    if (isSignedIn) window.location.assign(destination);
  }, [isSignedIn, destination]);
  useEffect(() => {
    const update = () =>
      setRemaining(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);
  useEffect(() => {
    if (
      !pending &&
      (stage === "code" || stage === "signup-code" || stage === "mfa")
    )
      codeInput.current?.focus();
  }, [stage, pending]);
  const unverifiedEmail = signUp.unverifiedFields.includes("email_address");
  const missingEmail = signUp.missingFields.includes("email_address");
  const signupCodeSent =
    signUp.verifications.emailAddress.strategy === "email_code";
  const emailAttempt =
    signIn.firstFactorVerification.strategy === "email_code" &&
    signIn.firstFactorVerification.status !== "verified";
  useEffect(() => {
    if (
      signIn.status === "needs_first_factor" &&
      emailAttempt &&
      signIn.identifier
    ) {
      setEmail(signIn.identifier);
      setStage("code");
    }
    if (signUp.status === "missing_requirements") {
      if (unverifiedEmail) {
        setEmail(signUp.emailAddress || "");
        setStage(signupCodeSent ? "signup-code" : "signup-email");
      } else if (missingEmail) setStage("signup-email");
    }
    if (
      signIn.status === "needs_second_factor" ||
      signIn.status === "needs_client_trust"
    )
      setStage("mfa");
  }, [
    signUp.status,
    unverifiedEmail,
    missingEmail,
    signupCodeSent,
    emailAttempt,
    signIn.identifier,
    signUp.emailAddress,
    signIn.status,
  ]);
  async function finish(resource: SignInFutureResource | SignUpFutureResource) {
    const result = await resource.finalize({
      navigate: ({ session, decorateUrl }) => {
        if (session?.currentTask) {
          window.location.assign("/sign-in/tasks");
          return;
        }
        window.location.assign(decorateUrl(destination));
      },
    });
    if (result.error) throw result.error;
  }
  async function requireRemaining(
    resource: SignInFutureResource | SignUpFutureResource,
  ) {
    if (resource.status === "complete") {
      await finish(resource);
      return;
    }
    if (resource === signUp) {
      if (signUp.unverifiedFields.includes("email_address")) {
        setEmail(signUp.emailAddress || "");
        setStage(
          signUp.verifications.emailAddress.strategy === "email_code"
            ? "signup-code"
            : "signup-email",
        );
        return;
      }
      if (signUp.missingFields.includes("email_address")) {
        setStage("signup-email");
        return;
      }
    }
    if (
      resource === signIn &&
      (signIn.status === "needs_second_factor" ||
        signIn.status === "needs_client_trust")
    ) {
      const result = await signIn.mfa.sendEmailCode();
      if (result.error) throw result.error;
      setStage("mfa");
      setResendAt(Date.now() + 30000);
      return;
    }
    setStage("additional");
    setError(
      "This account needs an additional verification step. Please contact the workspace owner.",
    );
  }
  async function sendEmail() {
    setBusy(true);
    setError("");
    setNotice("");
    setCode("");
    try {
      if (stage === "signup-email") {
        const updated = await signUp.update({ emailAddress: email.trim() });
        if (updated.error) throw updated.error;
        const sent = await signUp.verifications.sendEmailCode();
        if (sent.error) throw sent.error;
        setStage("signup-code");
      } else {
        await signIn.reset();
        const created = await signIn.create({
          identifier: email.trim(),
          signUpIfMissing: true,
        });
        if (created.error) throw created.error;
        const sent = await signIn.emailCode.sendCode();
        if (sent.error) throw sent.error;
        setStage("code");
      }
      setResendAt(Date.now() + 30000);
      setNotice("We sent a verification code to your email.");
    } catch (err) {
      setError(clerkErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (stage === "signup-code") {
        const result = await signUp.verifications.verifyEmailCode({ code });
        if (result.error) throw result.error;
        await requireRemaining(signUp);
      } else if (stage === "mfa") {
        const result = await signIn.mfa.verifyEmailCode({ code });
        if (result.error) throw result.error;
        await requireRemaining(signIn);
      } else {
        const result = await signIn.emailCode.verifyCode({ code });
        if (
          result.error &&
          clerkErrorCode(result.error) === "sign_up_if_missing_transfer"
        ) {
          const transferred = await signUp.create({ transfer: true });
          if (transferred.error) throw transferred.error;
          await requireRemaining(signUp);
        } else {
          if (result.error) throw result.error;
          await requireRemaining(signIn);
        }
      }
    } catch (err) {
      setError(clerkErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    if (remaining || pending) return;
    setBusy(true);
    setError("");
    try {
      const result =
        stage === "signup-code"
          ? await signUp.verifications.sendEmailCode()
          : stage === "mfa"
            ? await signIn.mfa.sendEmailCode()
            : await signIn.emailCode.sendCode();
      if (result.error) throw result.error;
      setResendAt(Date.now() + 30000);
      setNotice("A new verification code is on its way.");
    } catch (err) {
      setError(clerkErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function socialSignIn(strategy: "oauth_google" | "oauth_facebook") {
    setBusy(true);
    setError("");
    try {
      const result = await signIn.sso({
        strategy,
        redirectUrl: destination,
        redirectCallbackUrl: `/sso-callback?redirect_url=${encodeURIComponent(destination)}`,
      });
      if (result.error) throw result.error;
      if (
        signIn.status === "needs_client_trust" ||
        signIn.status === "needs_second_factor"
      )
        await requireRemaining(signIn);
    } catch (err) {
      setError(clerkErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const enteringCode = ["code", "signup-code", "mfa"].includes(stage);
  return (
    <AuthShell signup={signup} returnTo={returnTo}>
      {enteringCode ? (
        <>
          <button
            className="auth-back"
            disabled={pending}
            onClick={async () => {
              await signIn.reset();
              await signUp.reset();
              setStage("email");
              setCode("");
              setError("");
              setNotice("");
            }}
          >
            <Icon name="back" size={16} />
            Use a different email
          </button>
          <div className="auth-code-icon">
            <Icon name="email" size={25} />
          </div>
          <h2 className="auth-form-title">Check your email</h2>
          <p className="auth-description">
            Enter the 6-digit code sent to{" "}
            <strong>{email || "your email address"}</strong>.
          </p>
          <form
            className="auth-login-form"
            aria-busy={pending}
            onSubmit={(e) => {
              e.preventDefault();
              verify();
            }}
          >
            <label htmlFor="auth-code">Verification code</label>
            <input
              id="auth-code"
              disabled={pending}
              ref={codeInput}
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              required
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ""));
                setError("");
              }}
              placeholder="000000"
              className="auth-code-input"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "auth-error" : undefined}
            />
            {error && (
              <p id="auth-error" className="auth-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="auth-submit"
              disabled={pending || code.length !== 6}
            >
              {busy ? "Verifying…" : "Verify and continue"}
              <Icon name="arrow" size={17} />
            </button>
          </form>
          <div className="auth-resend">
            <span>Didn’t receive it?</span>
            <button disabled={pending || remaining > 0} onClick={resend}>
              {remaining ? `Resend in ${remaining}s` : "Resend code"}
            </button>
          </div>
          {notice && (
            <p className="auth-notice" role="status">
              {notice}
            </p>
          )}
        </>
      ) : (
        <>
          <h2 className="sr-only">
            {signup ? "Create your account" : "Sign in"}
          </h2>
          {stage === "additional" ? (
            <div className="auth-error" role="alert">
              {error}
            </div>
          ) : (
            <>
              <form
                className="auth-login-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendEmail();
                }}
              >
                {stage === "signup-email" && (
                  <p className="auth-description">
                    Verify your email address to finish creating your account.
                  </p>
                )}
                <label htmlFor="auth-email">Email address</label>
                <input
                  id="auth-email"
                  disabled={pending}
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={254}
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  placeholder="you@example.com"
                  aria-describedby="auth-email-hint"
                />
                <p className="auth-input-hint" id="auth-email-hint">
                  We’ll email you a one-time code to sign in.
                </p>
                {error && (
                  <p id="auth-error" className="auth-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="auth-submit" disabled={pending}>
                  <Icon name="email" size={18} />
                  {busy
                    ? "Sending code…"
                    : signup
                      ? "Continue with email"
                      : "Sign in with email"}
                </button>
              </form>
              {stage !== "signup-email" && (
                <>
                  <div className="auth-divider">
                    <span />
                    Or sign in with
                    <span />
                  </div>
                  <button
                    type="button"
                    className="auth-google"
                    disabled={pending}
                    onClick={() => socialSignIn("oauth_google")}
                  >
                    <Icon name="google" size={19} weight="bold" />
                    Continue with Google
                  </button>
                  <button
                    type="button"
                    className="auth-facebook"
                    disabled={pending}
                    onClick={() => socialSignIn("oauth_facebook")}
                  >
                    <Icon name="facebook" size={19} weight="fill" />
                    Sign in with Facebook
                  </button>
                  <p className="auth-switch">
                    {signup
                      ? "Already have an account?"
                      : "New to Comment Studio?"}{" "}
                    <Link
                      href={`${signup ? "/sign-in" : "/sign-up"}?redirect_url=${encodeURIComponent(returnTo)}`}
                    >
                      {signup ? "Sign in" : "Sign up"}
                    </Link>
                  </p>
                </>
              )}
            </>
          )}
        </>
      )}
      <div id="clerk-captcha" />
    </AuthShell>
  );
}
export function ClerkSSOCallback({ returnTo = "/" }: { returnTo?: string }) {
  return (
    <AuthShell returnTo={returnTo}>
      <div className="auth-callback">
        <Icon name="shield" size={32} />
        <h2>Finishing your sign-in</h2>
        <p>Please keep this page open.</p>
        <HandleSSOCallback
          navigateToApp={({ session, decorateUrl }) =>
            window.location.assign(
              session?.currentTask ? "/sign-in/tasks" : decorateUrl(returnTo),
            )
          }
          navigateToSignIn={() =>
            window.location.assign(
              `/sign-in?redirect_url=${encodeURIComponent(returnTo)}`,
            )
          }
          navigateToSignUp={() =>
            window.location.assign(
              `/sign-up?redirect_url=${encodeURIComponent(returnTo)}`,
            )
          }
        />
      </div>
    </AuthShell>
  );
}
export function ClerkTaskNotice() {
  const { signOut } = useClerk();
  return (
    <AuthShell>
      <div className="auth-callback">
        <Icon name="shield" size={32} />
        <h2>Additional verification required</h2>
        <p>
          Your account has an extra verification requirement. Contact the
          service owner to finish signing in.
        </p>
        <button
          className="button secondary"
          onClick={() => signOut({ redirectUrl: "/sign-in" })}
        >
          Return to sign in
        </button>
      </div>
    </AuthShell>
  );
}
export function AuthUnavailable({ signup = false }: { signup?: boolean }) {
  return (
    <AuthShell signup={signup}>
      <h2 className="auth-form-title">Sign-in is unavailable</h2>
      <p className="auth-description">
        Authentication is not ready yet. Please try again shortly or contact the
        service owner.
      </p>
      <label className="auth-disabled-label" htmlFor="unavailable-email">
        Email address
      </label>
      <input
        id="unavailable-email"
        type="email"
        disabled
        placeholder="you@example.com"
      />
      <button className="auth-submit" disabled>
        <Icon name="email" size={18} />
        Sign in with email
      </button>
      <div className="auth-divider">
        <span />
        Or sign in with
        <span />
      </div>
      <button className="auth-facebook" disabled>
        <Icon name="facebook" size={18} weight="fill" />
        Sign in with Facebook
      </button>
    </AuthShell>
  );
}
