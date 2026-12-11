const http = require('http');

const DASH_PORT = 7071;
const PROXY_BASE = ['http://127.0.0.1', '7070'].join(':');

const HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>NanoProxy Traffic & Circuit Monitor</title>
<style>
  body { font-family: system-ui, monospace; background: #0d1117; color: #c9d1d9; padding: 24px; }
  h1 { color: #58a6ff; margin-bottom: 6px; }
  .cards { display: flex; gap: 14px; margin: 16px 0; }
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 14px 20px; min-width: 140px; }
  .num { font-size: 1.7rem; font-weight: 700; color: #7ee787; }
  table { width: 100%; border-collapse: collapse; background: #161b22; margin-top: 16px; }
  th, td { border: 1px solid #30363d; padding: 10px 14px; text-align: left; }
  th { color: #58a6ff; }
  button { background: #21262d; color: #58a6ff; border: 1px solid #30363d; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-weight: 600; }
</style></head>
<body>
  <h1>NanoProxy Layer-7 Load Balancer & Circuit Breaker UI</h1>
  <div class="cards">
    <div class="card"><div>Edge Cache Keys</div><div class="num" id="cKeys">0</div></div>
    <div class="card"><div>Edge Cache Hits</div><div class="num" id="cHits">0</div></div>
  </div>
  <button onclick="sendBurst()">Fire 10-Request Burst</button>
  <table>
    <thead><tr><th>Node ID</th><th>Target</th><th>Circuit State</th><th>Active Conn</th><th>Total Reqs</th><th>Failures</th><th>Latency</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
  <script>
    async function poll() {
      try {
        const data = await (await fetch('/api/proxy-status')).json();
        document.getElementById('cKeys').textContent = data.cacheEntries;
        document.getElementById('cHits').textContent = data.cacheHits;
        document.getElementById('rows').innerHTML = data.nodes.map(n =>
          '<tr><td>' + n.id + '</td><td>' + n.target + '</td><td>' + n.state + '</td><td>' + n.activeConn + '</td><td>' + n.totalReqs + '</td><td>' + n.failures + '</td><td>' + n.latencyMs + ' ms</td></tr>'
        ).join('');
      } catch {}
    }
    async function sendBurst() {
      await fetch('/api/burst', { method: 'POST' });
      poll();
    }
    setInterval(poll, 1200);
    poll();
  </script>
</body></html>`;

http.createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(HTML);
  }
  if (req.url === '/api/proxy-status') {
    try {
      const r = await fetch(PROXY_BASE + '/admin/status');
      const body = await r.text();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(body);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: err.message }));
    }
  }
  if (req.url === '/api/burst' && req.method === 'POST') {
    for (let i = 1; i <= 10; i++) {
      await fetch(PROXY_BASE + '/api/item/' + ((i % 3) + 1));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }
  res.writeHead(404);
  res.end();
}).listen(DASH_PORT, '127.0.0.1', () => {
  console.log(`NanoProxy Dashboard UI listening at http://127.0.0.1:${DASH_PORT}`);
});
