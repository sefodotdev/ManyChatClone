import type { ReactNode } from "react";

/** Ordinary page hierarchy; chooser heroes and the canvas toolbar stay specialized. */
export default function PageHeading({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`page-heading ${className}`}>{children}</div>;
}
