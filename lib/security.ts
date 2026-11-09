import { authProvider } from "./auth-config";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
export function equal(a: string, b: string) {
  const aa = Buffer.from(a),
    bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
function encryptionKey() {
  const key = process.env.TOKEN_ENCRYPTION_KEY;
  if (!key || !/^[a-f\d]{64}$/i.test(key))
    throw new Error(
      "TOKEN_ENCRYPTION_KEY must contain 64 hexadecimal characters.",
    );
  return Buffer.from(key, "hex");
}
export function encrypt(text: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
export function decrypt(value: string) {
  const bytes = Buffer.from(value, "base64url"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      bytes.subarray(0, 12),
    );
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([
    cipher.update(bytes.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export function validSignature(body: string, signature: string | null) {
  const secret = process.env.META_APP_SECRET;
  return (
    !!secret &&
    !!signature &&
    equal(
      signature,
      `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    )
  );
}
export function appUrl() {
  const vercelHost =
    process.env.VERCEL_ENV === "preview"
      ? process.env.VERCEL_URL
      : process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (
    process.env.APP_URL ||
    (vercelHost ? `https://${vercelHost}` : "http://localhost:3000")
  ).replace(/\/$/, "");
}
export function setupMissing() {
  const names = [
    "META_APP_ID",
    "META_APP_SECRET",
    "META_API_VERSION",
    "META_WEBHOOK_VERIFY_TOKEN",
    "TOKEN_ENCRYPTION_KEY",
    ...(authProvider() === "legacy"
      ? ["SESSION_SECRET", "OWNER_PASSWORD"]
      : []),
  ];
  const missing = names.filter((n) => !process.env[n]);
  if (
    process.env.TOKEN_ENCRYPTION_KEY &&
    !/^[a-f\d]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY)
  )
    missing.push("TOKEN_ENCRYPTION_KEY (64 hex characters)");
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32)
    missing.push("SESSION_SECRET (at least 32 characters)");
  if (process.env.OWNER_PASSWORD && process.env.OWNER_PASSWORD.length < 12)
    missing.push("OWNER_PASSWORD (at least 12 characters)");
  if (
    process.env.META_API_VERSION &&
    !/^v\d+\.\d+$/.test(process.env.META_API_VERSION)
  )
    missing.push("META_API_VERSION (vXX.X)");
  if (process.env.NODE_ENV === "production" && !appUrl().startsWith("https://"))
    missing.push("APP_URL (public HTTPS origin)");
  return missing;
}

export function connectionSetupIssue(
  missing = setupMissing(),
): "public-origin" | "server-settings" | undefined {
  if (!missing.length) return undefined;
  return missing.every((item) => item.startsWith("APP_URL"))
    ? "public-origin"
    : "server-settings";
}
