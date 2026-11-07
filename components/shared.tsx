"use client";
import type { Platform } from "@/lib/types";
import { Icon } from "./icons";
export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <span />
        <span />
        <span />
      </span>
      <span>
        manychat<span className="brand-period">.</span>
      </span>
    </div>
  );
}
export function PlatformIcon({
  platform,
  size = 19,
}: {
  platform: Platform;
  size?: number;
}) {
  return (
    <span className={`platform-icon ${platform}`}>
      <Icon name={platform} size={size} />
    </span>
  );
}
