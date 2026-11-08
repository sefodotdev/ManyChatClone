import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
export default function AuthShell({
  children,
  signup = false,
  returnTo = "/",
}: {
  children: ReactNode;
  signup?: boolean;
  returnTo?: string;
}) {
  const href = `${signup ? "/sign-in" : "/sign-up"}?redirect_url=${encodeURIComponent(returnTo)}`;
  return (
    <main className="auth-page">
      <section className="auth-story-panel">
        <Link className="auth-brand" href="/sign-in">
          <span className="auth-brand-symbol">
            <Icon name="comment" size={25} weight="fill" />
          </span>
          Comment Studio
        </Link>
        <div className="auth-story">
          <div className="auth-art" aria-hidden="true">
            <svg viewBox="0 0 220 190" fill="none">
              <path
                d="M37 54C37 31 55 14 78 14H139C162 14 180 31 180 54V98C180 120 162 138 139 138H100L65 161V133C48 127 37 114 37 98V54Z"
                fill="#dce7fa"
              />
              <path
                d="M68 72C68 51 84 35 105 35H164C185 35 201 51 201 72V114C201 135 185 151 164 151H147V175L118 151H105C84 151 68 135 68 114V72Z"
                fill="#006BE2"
              />
              <rect x="95" y="73" width="79" height="9" rx="4.5" fill="white" />
              <rect x="95" y="94" width="53" height="9" rx="4.5" fill="white" />
              <circle cx="43" cy="51" r="28" fill="#7CDBCF" />
              <path
                d="M31 51L40 60L55 43"
                stroke="#135F58"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="183" cy="24" r="8" fill="#CFDFF8" />
            </svg>
          </div>
          <h1>{signup ? "Start a conversation" : "Welcome back"}</h1>
          <p>
            {signup
              ? "Create your account. Make every conversation count."
              : "Let’s get you signed in."}
          </p>
        </div>
        <span className="auth-story-footnote">
          Your conversations, in one place.
        </span>
      </section>
      <section className="auth-main">
        <header className="auth-topbar">
          <span className="auth-language">
            <Icon name="globe" size={17} />
            English
          </span>
          <Link className="auth-create-link" href={href}>
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </header>
        <div className="auth-form-position">
          <div className="auth-form-content">{children}</div>
        </div>
        <footer className="auth-footer">
          <a
            href="https://admanage.ai/privacy"
            target="_blank"
            rel="noreferrer"
          >
            Privacy policy
          </a>
          <span>Secure sign-in with Clerk</span>
        </footer>
      </section>
    </main>
  );
}
