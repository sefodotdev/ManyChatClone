"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./icons";

export function AppBrand({
  href = "/",
  className = "",
  compact = false,
}: {
  href?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`app-brand ${compact ? "app-brand-compact" : ""} ${className}`}
      aria-label="Comment Studio home"
    >
      <span className="app-brand-symbol">
        <Icon name="comment" size={25} weight="fill" />
      </span>
      <strong>Comment Studio</strong>
    </Link>
  );
}

export default function AppHeader({
  title,
  className = "",
  brandHref,
  onToggleNavigation,
  navigationOpen,
  navigationReady = true,
  children,
}: {
  title: string;
  className?: string;
  brandHref?: string;
  onToggleNavigation?: () => void;
  navigationOpen?: boolean;
  navigationReady?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className={`app-header ${className}`}>
      {brandHref && <AppBrand href={brandHref} compact />}
      <div className="app-header-heading">
        {onToggleNavigation && (
          <button
            className="icon-button mobile-menu"
            aria-label="Toggle navigation"
            aria-expanded={navigationOpen}
            aria-controls="workspace-navigation"
            disabled={!navigationReady}
            onClick={onToggleNavigation}
          >
            <Icon name="list" />
          </button>
        )}
        <strong className="app-page-title">{title}</strong>
      </div>
      {children && <div className="app-header-actions">{children}</div>}
    </header>
  );
}
