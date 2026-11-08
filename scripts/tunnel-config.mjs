export function tunnelSettings(appUrl, port = "3000") {
  const url = new URL(appUrl);
  const match = url.hostname.match(/^([a-z0-9][a-z0-9-]{2,62})\.loca\.lt$/);
  if (
    url.protocol !== "https:" ||
    !match ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("APP_URL must be the requested HTTPS loca.lt origin.");
  const localPort = Number(port);
  if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535)
    throw new Error("PORT must be a valid local port.");
  return { origin: url.origin, subdomain: match[1], port: String(localPort) };
}
export function assignedTunnelOrigin(output) {
  const match = output.match(/your url is:\s*(https:\/\/[^\s]+)/i);
  if (!match) return null;
  try {
    return new URL(match[1]).origin;
  } catch {
    return null;
  }
}
