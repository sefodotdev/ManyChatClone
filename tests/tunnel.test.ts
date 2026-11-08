import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { createTunnelRelay } from "../scripts/tunnel-relay.mjs";
import {
  tunnelSettings,
  assignedTunnelOrigin,
} from "../scripts/tunnel-config.mjs";
test("public tunnel configuration requires a single HTTPS hostname and a valid local port", () => {
  assert.deepEqual(tunnelSettings("https://manychat-test.loca.lt", "3000"), {
    origin: "https://manychat-test.loca.lt",
    subdomain: "manychat-test",
    port: "3000",
  });
  for (const url of [
    "http://manychat-test.loca.lt",
    "https://evil.example",
    "https://user:password@manychat-test.loca.lt",
    "https://manychat-test.loca.lt/path",
    "https://manychat-test.loca.lt?change=1",
  ])
    assert.throws(() => tunnelSettings(url));
  assert.throws(() =>
    tunnelSettings("https://manychat-test.loca.lt", "3000;echo"),
  );
});
test("assigned tunnel URL is read explicitly so an unavailable requested name cannot silently replace the canonical address", () => {
  assert.equal(
    assignedTunnelOrigin("starting…\nyour url is: https://requested.loca.lt\n"),
    "https://requested.loca.lt",
  );
  assert.notEqual(
    assignedTunnelOrigin("your url is: https://random-name.loca.lt"),
    tunnelSettings("https://requested.loca.lt").origin,
  );
  assert.equal(assignedTunnelOrigin("waiting for a connection"), null);
});
test("tunnel relay accepts idle sockets without opening the app connection and preserves request safety boundaries", async () => {
  let requests = 0;
  let connections = 0;
  const app = createServer(async (req, res) => {
    requests++;
    let body = "";
    for await (const chunk of req) body += chunk;
    res.setHeader("set-cookie", "session=fixture; Secure; HttpOnly");
    res.end(
      JSON.stringify({
        host: req.headers.host,
        origin: req.headers.origin,
        method: req.method,
        body,
      }),
    );
  });
  app.on("connection", () => connections++);
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const appAddress = app.address();
  assert.ok(appAddress && typeof appAddress !== "string");
  const relay = createTunnelRelay({
    origin: "https://fixture.loca.lt",
    port: appAddress.port,
  });
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const relayAddress = relay.address();
  assert.ok(relayAddress && typeof relayAddress !== "string");
  const socket = connect(relayAddress.port, "127.0.0.1");
  try {
    await once(socket, "connect");
    assert.equal(relay.headersTimeout, 0);
    assert.equal(
      connections,
      0,
      "an idle LocalTunnel connection must not reach the app",
    );
    const response = once(socket, "data");
    socket.write(
      "POST /api/workspaces HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: https://untrusted.example\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}",
    );
    const [raw] = await response;
    const wire = raw.toString();
    assert.match(wire, /session=fixture; Secure; HttpOnly/);
    assert.match(wire, /\"host\":\"fixture.loca.lt\"/);
    assert.match(wire, /\"origin\":\"https:\/\/untrusted.example\"/);
    assert.match(wire, /\"method\":\"POST\"/);
    assert.equal(requests, 1, "the relay must never replay a POST");
  } finally {
    socket.destroy();
    relay.closeAllConnections();
    app.closeAllConnections();
    await Promise.all([
      new Promise((r) => relay.close(r)),
      new Promise((r) => app.close(r)),
    ]);
  }
});
