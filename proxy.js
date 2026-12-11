const http = require("node:http");

class NanoProxy {
  constructor(targets = []) {
    this.backends = targets.map((url) => {
      const parsed = new URL(url);
      return {
        url,
        hostname: parsed.hostname,
        port: Number(parsed.port) || 80,
        healthy: true,
        requests: 0,
      };
    });
    this.cursor = 0;
  }

  nextBackend() {
    const healthy = this.backends.filter((b) => b.healthy);
    if (healthy.length === 0) return null;
    const backend = healthy[this.cursor % healthy.length];
    this.cursor = (this.cursor + 1) % healthy.length;
    backend.requests += 1;
    return backend;
  }

  async checkHealth(path = "/health", timeoutMs = 500) {
    await Promise.all(
      this.backends.map(
        (b) =>
          new Promise((resolve) => {
            const req = http.get(
              { hostname: b.hostname, port: b.port, path, timeout: timeoutMs },
              (res) => {
                b.healthy = res.statusCode >= 200 && res.statusCode < 400;
                res.resume();
                resolve();
              }
            );
            req.on("error", () => {
              b.healthy = false;
              resolve();
            });
            req.on("timeout", () => {
              req.destroy();
              b.healthy = false;
              resolve();
            });
          })
      )
    );
    return this.backends.map(({ url, healthy, requests }) => ({ url, healthy, requests }));
  }

  createServer() {
    return http.createServer((clientReq, clientRes) => {
      const backend = this.nextBackend();
      if (!backend) {
        clientRes.writeHead(502, { "content-type": "application/json" });
        clientRes.end(JSON.stringify({ error: "Bad Gateway: no healthy upstream backends" }));
        return;
      }

      const headers = {
        ...clientReq.headers,
        host: `${backend.hostname}:${backend.port}`,
        "x-forwarded-for": clientReq.socket.remoteAddress || "127.0.0.1",
        "x-forwarded-proto": "http",
      };
      delete headers.connection;

      const proxyReq = http.request(
        {
          hostname: backend.hostname,
          port: backend.port,
          path: clientReq.url,
          method: clientReq.method,
          headers,
        },
        (proxyRes) => {
          clientRes.writeHead(proxyRes.statusCode || 502, {
            ...proxyRes.headers,
            "x-upstream-backend": backend.url,
          });
          proxyRes.pipe(clientRes);
        }
      );

      proxyReq.on("error", () => {
        backend.healthy = false;
        if (!clientRes.headersSent) {
          clientRes.writeHead(502, { "content-type": "application/json" });
          clientRes.end(JSON.stringify({ error: `Upstream failed: ${backend.url}` }));
        }
      });

      clientReq.pipe(proxyReq);
    });
  }
}

if (require.main === module) {
  (async () => {
    const makeBackend = (name, port) =>
      new Promise((resolve) => {
        const srv = http.createServer((req, res) => {
          if (req.url === "/health") {
            res.writeHead(200);
            res.end("ok");
            return;
          }
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ backend: name, path: req.url, xff: req.headers["x-forwarded-for"] }));
        });
        srv.listen(port, "127.0.0.1", () => resolve(srv));
      });

    const b1 = await makeBackend("app-1", 0);
    const b2 = await makeBackend("app-2", 0);
    const u1 = `http://127.0.0.1:${b1.address().port}`;
    const u2 = `http://127.0.0.1:${b2.address().port}`;

    const lb = new NanoProxy([u1, u2]);
    await lb.checkHealth();
    const proxy = lb.createServer();
    await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
    const proxyPort = proxy.address().port;

    for (let i = 1; i <= 4; i++) {
      const res = await fetch(`http://127.0.0.1:${proxyPort}/api/v1/items/${i}`);
      console.log(`Req #${i} ->`, await res.json(), "| upstream:", res.headers.get("x-upstream-backend"));
    }

    proxy.close();
    b1.close();
    b2.close();
  })();
}

module.exports = { NanoProxy };
