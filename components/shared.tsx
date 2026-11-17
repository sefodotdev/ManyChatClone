"use client";
import type { Operation, OperationRequest } from "@/lib/operation-client";
import type { Output } from "@/lib/operations";
import type { Platform } from "@/lib/types";
import { Icon } from "./icons";
export async function requestJson(
  url: string,
  options?: RequestInit,
): Promise<unknown> {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const data: unknown = await res.json();
  if (!res.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : "Something went wrong. Please try again.";
    throw new Error(message);
  }
  return data;
}
export function execute<N extends Operation>(
  request: OperationRequest<N>,
): Promise<Output<N>> {
  return requestJson(`/api/rpc/${request.operation}`, {
    method: "POST",
    body: JSON.stringify(request.input),
  }) as Promise<Output<N>>;
}
export function signInWorkspace(body: {
  mode: "login" | "register";
  workspace: string;
  password: string;
}): Promise<{ ok: boolean }> {
  return sessionResult({ method: "POST", body: JSON.stringify(body) });
}
export function signOutWorkspace(): Promise<{ ok: boolean }> {
  return sessionResult({ method: "DELETE" });
}
async function sessionResult(options: RequestInit): Promise<{ ok: boolean }> {
  const data = await requestJson("/api/session", options);
  if (
    !data ||
    typeof data !== "object" ||
    !("ok" in data) ||
    typeof data.ok !== "boolean"
  )
    throw new Error("Invalid sign-in response.");
  return { ok: data.ok };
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
