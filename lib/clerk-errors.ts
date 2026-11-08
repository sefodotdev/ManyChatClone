/** Only user-facing error text is shown; provider debug data is never logged. */
export function clerkErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const value = error as {
    code?: string;
    errors?: { code?: string }[];
    cause?: unknown;
  };
  return (
    value.errors?.[0]?.code || clerkErrorCode(value.cause) || value.code || ""
  );
}
export function clerkErrorMessage(error: unknown): string {
  const code = clerkErrorCode(error);
  if (["form_code_incorrect", "verification_failed"].includes(code))
    return "That code is incorrect. Check the email and try again.";
  if (
    [
      "verification_expired",
      "form_verification_expired",
      "verification_expired_code",
    ].includes(code)
  )
    return "This code has expired. Request a new code.";
  if (code === "too_many_requests" || code === "rate_limit_exceeded")
    return "Too many attempts. Please wait before trying again.";
  if (code === "session_exists")
    return "You are already signed in. Continue to your workspace.";
  const value = error as {
    longMessage?: string;
    errors?: { longMessage?: string; message?: string }[];
  } | null;
  return (
    value?.longMessage ||
    value?.errors?.[0]?.longMessage ||
    value?.errors?.[0]?.message ||
    "Sign-in could not be completed. Please try again."
  ).slice(0, 500);
}
