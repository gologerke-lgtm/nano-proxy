# NanoProxy — Zero-Dependency Node.js HTTP/1.1 Reverse Proxy & Load Balancer

A lightweight HTTP/1.1 reverse proxy and round-robin load balancer in pure Node.js featuring active health probing, automatic failover, and `X-Forwarded-*` header injection.

## Architecture & Modules
- **Proxy & Load Balancer (`proxy.js`)**: Round-robin upstream scheduler, concurrent HTTP `/health` probing, hop-by-hop header sanitization, and `502 Bad Gateway` isolation.
- **Automated Regression Suite (`proxy.test.js`)**: `node:test` verification spinning up live ephemeral HTTP backends to validate round-robin routing and unhealthy backend bypass.
