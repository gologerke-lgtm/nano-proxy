const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { NanoProxy } = require("./proxy");

test("NanoProxy load-balances across healthy upstreams and fails over on dead backends", async () => {
  const startServer = (id, healthy = true) =>
    new Promise((resolve) => {
      const srv = http.createServer((req, res) => {
        if (req.url === "/health") {
          res.writeHead(healthy ? 200 : 503);
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id }));
      });
      srv.listen(0, "127.0.0.1", () => resolve(srv));
    });

  const s1 = await startServer("node-a", true);
  const s2 = await startServer("node-b", false);
  const s3 = await startServer("node-c", true);

  const lb = new NanoProxy([
    `http://127.0.0.1:${s1.address().port}`,
    `http://127.0.0.1:${s2.address().port}`,
    `http://127.0.0.1:${s3.address().port}`,
  ]);

  await lb.checkHealth();
  const proxy = lb.createServer();
  await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${proxy.address().port}`;

  const r1 = await (await fetch(`${base}/test`)).json();
  const r2 = await (await fetch(`${base}/test`)).json();
  const r3 = await (await fetch(`${base}/test`)).json();

  assert.deepEqual([r1.id, r2.id, r3.id], ["node-a", "node-c", "node-a"]);

  proxy.close();
  s1.close();
  s2.close();
  s3.close();
});
