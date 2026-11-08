import { createServer, request } from "node:http";

// LocalTunnel eagerly opens local sockets. Keep those idle sockets away from
// Next's HTTP header timeout, and connect upstream only for an actual request.
export function createTunnelRelay({ origin, port }) {
  const host = new URL(origin).host;
  const server = createServer((incoming, outgoing) => {
    if (!incoming.url?.startsWith("/") || incoming.url.startsWith("//")) {
      outgoing.writeHead(400).end();
      return;
    }
    const upstream = request(
      {
        hostname: "127.0.0.1",
        port,
        method: incoming.method,
        path: incoming.url,
        agent: false,
        headers: {
          ...incoming.headers,
          host,
          "x-forwarded-host": host,
          "x-forwarded-proto": "https",
          connection: "close",
        },
      },
      (response) => {
        outgoing.writeHead(response.statusCode || 502, response.headers);
        response.pipe(outgoing);
      },
    );
    upstream.on("error", () => {
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end();
    });
    incoming.on("aborted", () => upstream.destroy());
    outgoing.on("close", () => {
      if (!outgoing.writableFinished) upstream.destroy();
    });
    // Never replay a failed request, particularly a state-changing POST.
    incoming.pipe(upstream);
  });
  server.headersTimeout = 0;
  server.requestTimeout = 0;
  server.on("upgrade", (_request, socket) => socket.destroy());
  return server;
}
