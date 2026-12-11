const test = require('node:test');
const assert = require('node:assert/strict');
const { UpstreamPool } = require('./balancer');

test('UpstreamPool distributes traffic across healthy backends via round-robin', () => {
  const pool = new UpstreamPool([
    { id: 'n1', host: '127.0.0.1', port: 7101 },
    { id: 'n2', host: '127.0.0.1', port: 7102 },
  ]);

  assert.equal(pool.pickNode('round-robin').id, 'n1');
  assert.equal(pool.pickNode('round-robin').id, 'n2');
  assert.equal(pool.pickNode('round-robin').id, 'n1');
});

test('UpstreamPool routes to backend with lowest active connections', () => {
  const pool = new UpstreamPool([
    { id: 'busy', host: '127.0.0.1', port: 7101 },
    { id: 'idle', host: '127.0.0.1', port: 7102 },
  ]);
  pool.nodes[0].activeConnections = 5;
  pool.nodes[1].activeConnections = 1;

  assert.equal(pool.pickNode('least-connections').id, 'idle');
});

test('Circuit breaker trips OPEN on consecutive failures and recovers after cooldown', async () => {
  const pool = new UpstreamPool(
    [
      { id: 'flaky', host: '127.0.0.1', port: 7101 },
      { id: 'solid', host: '127.0.0.1', port: 7102 },
    ],
    { failureThreshold: 2, resetTimeoutMs: 60 }
  );

  pool.recordFailure('flaky');
  pool.recordFailure('flaky');
  assert.equal(pool.nodes[0].state, 'OPEN');

  // Should only pick 'solid' while 'flaky' is OPEN
  assert.equal(pool.pickNode('round-robin').id, 'solid');
  assert.equal(pool.pickNode('round-robin').id, 'solid');

  // Wait for cooldown -> transitions to HALF_OPEN on next pick
  await new Promise((r) => setTimeout(r, 80));
  const probe = pool.pickNode('least-connections');
  assert.equal(probe.id, 'flaky');
  assert.equal(probe.state, 'HALF_OPEN');

  pool.recordSuccess('flaky', 5);
  assert.equal(pool.nodes[0].state, 'CLOSED');
});
