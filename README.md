# NanoProxy — Zero-Dependency Node.js Layer-7 Reverse Proxy & Circuit Breaker

A lightweight HTTP reverse proxy, load balancer, edge response cache, and fault-tolerant circuit breaker built with pure Node.js built-ins.

## Architecture & Modules
- **Load Balancer & Circuit Breaker (`balancer.js`)**: Round-Robin and Least-Connections routing with a 3-state circuit breaker (`CLOSED` -> `OPEN` -> `HALF_OPEN`) that isolates failing upstreams and probes recovery automatically.
- **Reverse Proxy & Edge Cache (`proxy.js`)**: Layer-7 proxy on `127.0.0.1:7070` featuring automatic failover retries across healthy nodes, TTL `GET` response caching (`X-Cache: HIT/MISS`), and `/admin/status` telemetry.
- **Backend Cluster Simulator (`cluster.js`)**: Multi-node HTTP upstream cluster (`7101`, `7102`, `7103`) with `/health` endpoints.
- **Traffic & Circuit Dashboard (`dashboard.js`)**: Real-time web monitor on `127.0.0.1:7071` with one-click burst testing.
- **Automated Regression Suite (`proxy.test.js`)**: `node:test` verification covering routing strategies, circuit breaker tripping, and cooldown recovery.
