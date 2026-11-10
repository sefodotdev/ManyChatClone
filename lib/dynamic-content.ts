// Node-only: endpoints are explicitly allowed and resolved once to a public IPv4
// address. The TLS request pins that address; redirects and credentials are refused.
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { contentBlockSchema, type ContentBlock } from "./message-content";
import type { VariableValues } from "./message-variables";
export function publicIPv4(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}
export function dynamicEndpoint(
  value: string,
  allowed = process.env.DYNAMIC_CONTENT_ALLOWED_ORIGINS || "",
) {
  const endpoint = new URL(value);
  const origins = allowed
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.hash ||
    (endpoint.port && endpoint.port !== "443") ||
    isIP(endpoint.hostname) ||
    !origins.includes(endpoint.origin)
  )
    throw new Error(
      "Enable this public HTTPS origin in DYNAMIC_CONTENT_ALLOWED_ORIGINS before using dynamic content.",
    );
  return endpoint;
}
export function dynamicBlock(input: unknown): ContentBlock {
  const parsed = contentBlockSchema.parse(input);
  if (
    ["dynamic", "delay", "collection", "messenger_list"].includes(parsed.type)
  )
    throw new Error(
      "Dynamic content must return one text, media, card or gallery block.",
    );
  const buttons =
    parsed.type === "text"
      ? parsed.buttons
      : parsed.type === "card" || parsed.type === "gallery"
        ? parsed.cards.flatMap((c) => c.buttons)
        : [];
  if (buttons.some((b) => b.action !== "url"))
    throw new Error(
      "Dynamic content buttons must use website URLs. Configure message branches in the editor.",
    );
  return parsed;
}
export async function loadDynamicContent(
  value: string,
  variables: VariableValues,
): Promise<ContentBlock> {
  const endpoint = dynamicEndpoint(value);
  for (const [key, field] of Object.entries(variables))
    if (field) endpoint.searchParams.set(key, field);
  const addresses = await lookup(endpoint.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some((a) => !publicIPv4(a.address)))
    throw new Error(
      "Dynamic content endpoints must resolve to public addresses.",
    );
  const raw = await new Promise<string>((resolve, reject) => {
    const req = request(
      endpoint,
      {
        method: "GET",
        agent: false,
        family: 4,
        signal: AbortSignal.timeout(8000),
        headers: { Accept: "application/json" },
        lookup: (_hostname, _options, callback) =>
          callback(null, addresses[0].address, 4),
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !res.headers["content-type"]?.includes("application/json")
        ) {
          res.resume();
          reject(
            new Error(
              "Dynamic endpoint must return HTTP 200 application/json without redirects.",
            ),
          );
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 65536)
            req.destroy(new Error("Dynamic response exceeds 64 KB."));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      },
    );
    req.on("error", reject);
    req.end();
  });
  return dynamicBlock(JSON.parse(raw));
}
