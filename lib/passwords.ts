import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { promisify } from "node:util";
import { authProvider } from "./auth-config";
const scrypt = promisify(scryptCallback);
export const signupEnabled = () =>
  authProvider() === "legacy" &&
  process.env.ALLOW_SIGNUP === "true" &&
  !!process.env.SESSION_SECRET &&
  process.env.SESSION_SECRET.length >= 32;
export function normalizeWorkspace(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
export function validWorkspace(slug: string) {
  return (
    /^[a-z0-9][a-z0-9-]{2,39}$/.test(slug) &&
    !["admin", "owner", "api", "support", "system"].includes(slug)
  );
}
export async function hashPassword(password: string, salt: string) {
  return (await scrypt(password, salt, 64)) as Buffer;
}
export async function verifyPassword(
  password: string,
  salt: string,
  hash: string,
) {
  const computed = await hashPassword(password, salt),
    stored = Buffer.from(hash, "hex");
  return computed.length === stored.length && timingSafeEqual(computed, stored);
}
export function clientKey(req: Request) {
  const ip = req.headers.get("cf-connecting-ip") || "direct";
  return createHmac("sha256", process.env.SESSION_SECRET || "local-development")
    .update(ip)
    .digest("hex");
}
