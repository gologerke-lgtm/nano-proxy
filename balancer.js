class UpstreamPool {
  constructor(targets = [], { failureThreshold = 3, resetTimeoutMs = 5000 } = {}) {
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.rrIndex = 0;
    this.nodes = targets.map((t) => ({
      id: t.id,
      host: t.host,
      port: t.port,
      activeConnections: 0,
      totalRequests: 0,
      consecutiveFailures: 0,
      state: 'CLOSED', // CLOSED (healthy) | OPEN (tripped) | HALF_OPEN (probing)
      nextRetryAt: 0,
      lastLatencyMs: 0,
    }));
  }

  _eligibleNodes() {
    const now = Date.now();
    const healthy = [];
    for (const node of this.nodes) {
      if (node.state === 'OPEN' && now >= node.nextRetryAt) {
        node.state = 'HALF_OPEN';
      }
      if (node.state === 'CLOSED' || node.state === 'HALF_OPEN') {
        healthy.push(node);
      }
    }
    return healthy;
  }

  pickNode(strategy = 'round-robin') {
    const candidates = this._eligibleNodes();
    if (candidates.length === 0) return null;

    if (strategy === 'least-connections') {
      candidates.sort((a, b) => a.activeConnections - b.activeConnections || a.totalRequests - b.totalRequests);
      return candidates[0];
    }

    const chosen = candidates[this.rrIndex % candidates.length];
    this.rrIndex = (this.rrIndex + 1) % candidates.length;
    return chosen;
  }

  recordSuccess(nodeId, latencyMs = 0) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.consecutiveFailures = 0;
    node.state = 'CLOSED';
    node.lastLatencyMs = latencyMs;
  }

  recordFailure(nodeId) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.consecutiveFailures += 1;
    if (node.state === 'HALF_OPEN' || node.consecutiveFailures >= this.failureThreshold) {
      node.state = 'OPEN';
      node.nextRetryAt = Date.now() + this.resetTimeoutMs;
    }
  }

  snapshot() {
    return this.nodes.map((n) => ({
      id: n.id,
      target: `${n.host}:${n.port}`,
      state: n.state,
      activeConn: n.activeConnections,
      totalReqs: n.totalRequests,
      failures: n.consecutiveFailures,
      latencyMs: n.lastLatencyMs,
    }));
  }
}

if (require.main === module) {
  const pool = new UpstreamPool(
    [
      { id: 'app-1', host: '127.0.0.1', port: 7101 },
      { id: 'app-2', host: '127.0.0.1', port: 7102 },
    ],
    { failureThreshold: 2, resetTimeoutMs: 100 }
  );

  // Simulate app-1 failing twice -> trips Circuit Breaker to OPEN
  pool.recordFailure('app-1');
  pool.recordFailure('app-1');

  console.log('1. After 2 failures on app-1 (routes exclusively to app-2):');
  console.table(pool.snapshot());
  console.log('   Next routed target:', pool.pickNode().id);

  // Wait 120ms for resetTimeoutMs -> transitions to HALF_OPEN, then recovers on success
  setTimeout(() => {
    const probe = pool.pickNode();
    console.log('\n2. After cooldown window, probe target:', probe.id, '| state:', probe.state);
    pool.recordSuccess(probe.id, 4);
    console.log('3. After successful probe response:');
    console.table(pool.snapshot());
  }, 120);
}

module.exports = { UpstreamPool };
