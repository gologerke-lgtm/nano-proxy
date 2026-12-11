const http = require('http');

const NODES = [
  { id: 'backend-1', port: 7101 },
  { id: 'backend-2', port: 7102 },
  { id: 'backend-3', port: 7103 },
];

const servers = NODES.map((node) => {
  const srv = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, node: node.id }));
    }
    // Simulate realistic 5-15ms backend processing time
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        servedBy: node.id,
        port: node.port,
        path: req.url,
        ts: new Date().toISOString(),
      }));
    }, 8);
  });

  srv.listen(node.port, '127.0.0.1', () => {
    console.log(`[CLUSTER] ${node.id} listening on 127.0.0.1:${node.port}`);
  });
  return srv;
});

process.on('SIGINT', () => { servers.forEach((s) => s.close()); process.exit(0); });
process.on('SIGTERM', () => { servers.forEach((s) => s.close()); process.exit(0); });
