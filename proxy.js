const http = require('http');
const { UpstreamPool } = require('./balancer');

const PROXY_PORT = 7070;
const HOST = '127.0.0.1';
const CACHE_TTL_MS = 3000;

const pool = new UpstreamPool(
  [
    { id: 'backend-1', host: '127.0.0.1', port: 7101 },
    { id: 'backend-2', host: '127.0.0.1', port: 7102 },
    { id: 'backend-3', host: '127.0.0.1', port: 7103 },
  ],
  { failureThreshold: 2, resetTimeoutMs: 5000 }
);

const edgeCache = new Map(); // url -> { status, headers, body, expiresAt }
let totalEdgeHits = 0;

function forwardAttempt(node, req, reqBody) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    node.activeConnections += 1;
    node.totalRequests += 1;

    const upReq = http.request(
      {
        hostname: node.host,
        port: node.port,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress || '127.0.0.1' },
        timeout: 1500,
      },
      (upRes) => {
        const chunks = [];
        upRes.on('data', (c) => chunks.push(c));
        upRes.on('end', () => {
          node.activeConnections -= 1;
          const latency = Math.round(performance.now() - start);
          pool.recordSuccess(node.id, latency);
          resolve({ status: upRes.statusCode, headers: upRes.headers, body: Buffer.concat(chunks), nodeId: node.id, latency });
        });
      }
    );

    upReq.on('timeout', () => upReq.destroy(new Error('UPSTREAM_TIMEOUT')));
    upReq.on('error', (err) => {
      node.activeConnections -= 1;
      pool.recordFailure(node.id);
      reject(err);
    });

    if (reqBody.length > 0) upReq.write(reqBody);
    upReq.end();
  });
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/admin/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ cacheEntries: edgeCache.size, cacheHits: totalEdgeHits, nodes: pool.snapshot() }, null, 2));
  }

  // Check TTL Edge Cache for GET requests
  if (req.method === 'GET' && edgeCache.has(req.url)) {
    const cached = edgeCache.get(req.url);
    if (Date.now() < cached.expiresAt) {
      totalEdgeHits += 1;
      res.writeHead(cached.status, { ...cached.headers, 'X-Cache': 'HIT' });
      return res.end(cached.body);
    }
    edgeCache.delete(req.url);
  }

  const bodyChunks = [];
  for await (const chunk of req) bodyChunks.push(chunk);
  const reqBody = Buffer.concat(bodyChunks);

  // Retry up to 3 upstream nodes on failure
  for (let attempt = 1; attempt <= 3; attempt++) {
    const target = pool.pickNode('least-connections');
    if (!target) break;

    try {
      const result = await forwardAttempt(target, req, reqBody);
      const outHeaders = {
        ...result.headers,
        'X-Cache': 'MISS',
        'X-Upstream-Node': result.nodeId,
        'X-Upstream-Latency': `${result.latency}ms`,
      };

      if (req.method === 'GET' && result.status === 200) {
        edgeCache.set(req.url, { status: result.status, headers: outHeaders, body: result.body, expiresAt: Date.now() + CACHE_TTL_MS });
      }

      res.writeHead(result.status, outHeaders);
      return res.end(result.body);
    } catch {
      // Circuit breaker recorded failure; loop immediately retries another healthy node
    }
  }

  res.writeHead(502, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: '502 Bad Gateway: All upstream backends unavailable' }));
});

server.listen(PROXY_PORT, HOST, () => {
  console.log(`NanoProxy Layer-7 Load Balancer active at http://${HOST}:${PROXY_PORT}`);
});
