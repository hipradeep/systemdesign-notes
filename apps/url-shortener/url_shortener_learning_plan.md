# Deep Learning Plan: URL Shortener Engineering

A complete, end-to-end roadmap and step-by-step study guide for mastering **URL Shortener** engineering—from HTTP/URL protocol internals and bijective key-space math to storage engines, multi-tier caching, streaming analytics, security, and multi-region reliability.

---

## Master Roadmap (7 Phases)

### Phase 1: HTTP, URL & Protocol Fundamentals
- **URL Anatomy & Normalization (RFC 3986):** Scheme, authority, path, query, fragment; percent-encoding; Punycode/IDN homograph attacks; open-redirect and SSRF protection.
- **HTTP Redirect Semantics:** `301` vs `302` vs `307` vs `308`, browser disk caching pitfalls, `Cache-Control` (`max-age` vs `s-maxage`), `HEAD` handling, `Referrer-Policy`.
- **Custom Domains & TLS:** `CNAME` routing, TXT domain ownership verification, automated ACME/Let's Encrypt certificate provisioning, `(domain_id, short_code)` composite lookup.
- **API & Product Semantics:** REST contract (`POST`, `GET`, `DELETE`), `Idempotency-Key`, `404` vs `410 Gone`, 1:1 deduplication vs N:1 per-user isolation.

### Phase 2: Short Code Generation & Key-Space Math
- **Encoding & Capacity Math:** Base62 vs Base58 vs Base64url; key-space sizing ($62^6 \approx 56.8\text{B}$, $62^7 \approx 3.52\text{T}$).
- **Hash-Based Generation:** MD5/SHA-256/xxHash truncation, Birthday Paradox collision probability, salt/retry + unique constraint handling.
- **Counter & Distributed IDs:** DB sequences, Redis `INCR`, Hi/Lo Range Allocation (ZooKeeper/etcd/DB lease blocks), Snowflake/ULID trade-offs.
- **Offline Key Generation Service (KGS):** Pre-generated `unused_keys` / `used_keys` pools, `SKIP LOCKED` batch checkout, crash/leak tolerance.
- **Predictability & Enumeration Defense:** Why sequential IDs leak metrics and enable scraping; bijective obfuscation via **Feistel ciphers**, **AES-FF1 (FPE)**, and modular permutations.

### Phase 3: Storage Modeling, Indexing & Partitioning
- **Schema & Collation Traps:** Binary/case-sensitive collations (`utf8mb4_bin` / Postgres `C`) so `AbC123` and `abc123` never collide.
- **Storage Engines:** B-Tree (PostgreSQL/InnoDB page splits on random keys) vs LSM-Tree (RocksDB/Cassandra/ScyllaDB/DynamoDB MemTable, SSTables, Bloom filters) for 100:1–1000:1 read/write workloads.
- **Sharding & Partitioning:** Shard by `short_code` vs secondary lookups by `owner_id` (GSI / dual-write vs scatter-gather), consistent hashing with virtual nodes.
- **TTL & Archival:** Lazy expiration on read, native TTL compaction, time-partitioned cold archival.

### Phase 4: Extreme Read Scaling & Caching Architecture
- **Multi-Tier Read Path (`<10ms` p99):** Edge/CDN KV (Cloudflare Workers/Fastly) $\to$ L1 in-process TinyLFU/LRU $\to$ L2 Redis Cluster/Memcached.
- **Capacity & Zipf Math:** Modeling the 80/20 rule to size working-set RAM.
- **Cache Failure Modes & Defenses:** Cache penetration (Bloom filters + negative `404` caching), cache stampede (`singleflight` request coalescing, probabilistic early expiration), hot-key overload (L1 jittered TTL + key salting).
- **Invalidation:** Pub/Sub + CDN purge for deletes, edits, and abuse takedowns.

### Phase 5: Asynchronous Analytics & Streaming Pipelines
- **Decoupled Ingestion:** Non-blocking emit to Kafka/Redpanda/Pulsar (never block redirects on DB writes).
- **Bot & Unfurler Filtering:** Filtering Slack/Discord/iMessage link previewers, search crawlers, and burst scanners.
- **Stream Processing & OLAP:** Flink/Kafka Streams enrichment (GeoIP, UA parsing, IP hashing) $\to$ ClickHouse/Druid/Pinot materialized rollups (1m/1h/1d).
- **Probabilistic Data Structures:** HyperLogLog for unique visitors, Count-Min Sketch for real-time top-$K$ links.

### Phase 6: Security, Abuse Prevention & Multi-Region Reliability
- **Rate Limiting:** Token Bucket / Sliding Window Counter at Edge and API Gateway (per IP, API key, ASN).
- **Malware & Phishing Defense:** Threat feed checks (Google Safe Browsing, URLhaus), async sandboxed inspection for cloaked/multi-hop redirects, loop detection.
- **Multi-Region Design:** Anycast/GeoDNS active-active reads; region-prefixed write keys vs global consensus.
- **Graceful Degradation:** Circuit breakers so Kafka or Redis outages never break `GET /{code}` redirects.

### Phase 7: Progressive Build & Verification Milestones

| Milestone | Scope | Key Engineering Focus | Verification Target |
| :--- | :--- | :--- | :--- |
| **v1 — Correct Core** | Single API service + PostgreSQL | RFC 3986 validation, `302` headers, case-sensitive `short_code` index, Feistel/Base62 ID generation | Unit tests for edge-case URLs, redirect loop rejection, 0 collisions in 1M IDs |
| **v2 — High-Speed Reads** | + Redis + L1 Cache + Bloom Filter | Cache-aside, `singleflight` stampede protection, negative `404` caching, hot-key L1 TTL | Load test (`k6` / `wrk`) 99:1 read/write; verify p99 `<10ms` and DB QPS stays flat during 404 flood |
| **v3 — Async Analytics** | + Kafka + Consumer + ClickHouse | Non-blocking event emission, GeoIP/UA enrichment, HLL unique counts, bot filtering | Kill Kafka broker mid-load test; confirm 0% redirect error rate and full recovery on restart |
| **v4 — Production Hardening** | + Edge Worker / Rate Limiter / Chaos | Sliding-window rate limit, abuse quarantine + cache purge, graceful degradation | Simulate Redis failure + viral hot-key spike (`80%` traffic to 1 link) without cascading failure |

---

## Step 1: HTTP, URL Anatomy & Redirect Mechanics

Most people start a URL shortener at the database. In production, half of the subtle bugs, security vulnerabilities, and analytics inaccuracies happen **before the database is ever queried**—at the HTTP & URL layer.

### 1. URL Anatomy, Parsing & Security Boundaries (RFC 3986)

```text
https://user:pass@example.com:8443/path/to/page?a=1&b=2#section
\___/   \_______/ \_________/ \__/ \___________/ \_____/ \_____/
scheme  userinfo     host     port     path       query  fragment
```

#### A. Validation Rules (What Must Be Rejected)
Never trust raw input with a naive regex. Always use a strict parser (`urllib.parse`, `java.net.URI`, Go `net/url`, Node `new URL()`), then enforce:
1. **Strict Scheme Allowlist:** Only allow `http` and `https`.
   - Reject `javascript:`, `data:`, and `file://` to prevent XSS and local-file/phishing abuse.
2. **Host Presence & SSRF Protection:**
   - If the service fetches the target URL asynchronously (for titles, OpenGraph previews, or malware scanning), attackers can submit `http://169.254.169.254/latest/meta-data/` or `http://127.0.0.1:8080/admin`.
   - Resolve DNS at fetch time and block RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), loopback (`127.0.0.0/8`, `::1`), and link-local (`169.254.0.0/16`) IP ranges **after resolution** (prevents DNS rebinding and wildcard DNS tricks like `127.0.0.1.nip.io`).
3. **Self-Referential Loop Protection:**
   - Reject any URL whose host matches your own shortener domains (`short.ly` or registered custom domains) to block `short.ly/a -> short.ly/b -> short.ly/a` infinite loops and amplification chains.
4. **Length Limits:**
   - Cap `long_url` (e.g., 2,048–4,096 characters) to protect memory, indexes, and browser compatibility.

#### B. Normalization & Canonicalization Traps
- **Safe to normalize:** Lowercase `scheme` and `host`; strip default ports (`:80` for `http`, `:443` for `https`).
- **Unsafe to alter:**
  - **Path case:** `/Watch` != `/watch` on case-sensitive servers. Never lowercase paths or query strings.
  - **Trailing slash:** `/blog` vs `/blog/` can resolve differently on origin servers.
  - **Query parameter ordering:** Keep query parameters verbatim.
  - **Fragments (`#section`):** Browsers never send `#fragment` to the server in an HTTP request, *but* when your server returns `Location: https://example.com/page#section`, the browser **preserves `#section`** across the redirect. Always store fragments intact.

#### C. IDN & Punycode Homograph Attacks
- Attackers register lookalike Unicode domains (e.g., Cyrillic `а` in `аpple.com`).
- Convert internationalized domain names to **Punycode** (`xn--...`) using IDNA 2008 before storing and checking threat feeds.

---

### 2. HTTP Redirect Semantics & Caching Mechanics

| Status | Name | Method Preserved? | Browser / Proxy Caching Behavior | When to Use |
| :--- | :--- | :--- | :--- | :--- |
| **`301`** | Moved Permanently | Browsers may turn `POST` $\to$ `GET` | **Cached aggressively by browsers** (often indefinitely without explicit headers) | Only when destination is truly permanent AND you do **not** need click analytics |
| **`302`** | Found | Browsers may turn `POST` $\to$ `GET` | Not cached unless explicit `Cache-Control` / `Expires` is set | **Default for most URL shorteners** (analytics + mutable target) |
| **`307`** | Temporary Redirect | **Yes** (`POST` stays `POST`) | Same as `302` | Redirecting API webhooks/endpoints where HTTP method & body must stay intact |
| **`308`** | Permanent Redirect | **Yes** (`POST` stays `POST`) | Same as `301` | Permanent API redirects |

#### Why `301` Breaks Analytics & Takedowns
1. User clicks `short.ly/abc` once $\to$ browser caches `abc -> target.com` on disk.
2. Subsequent clicks go straight from browser cache to `target.com`—your server receives **zero requests** (analytics are lost).
3. If `target.com` is later flagged as malware and revoked, users with cached `301` entries still get redirected to the malicious site.

#### Controlling Browser vs. CDN Caching Separately
To let a CDN cache redirects at the edge while forcing browsers to always revalidate:
```http
HTTP/1.1 302 Found
Location: https://example.com/target
Cache-Control: public, max-age=0, s-maxage=600
```
- `max-age=0` (or `must-revalidate`): browser does not skip the network via local disk cache.
- `s-maxage=600`: shared CDN edge caches can serve the redirect for 10 minutes (and can be purged on delete/update).

If you do *not* want any shared caching (e.g., private/sensitive links):
```http
Cache-Control: private, no-cache, no-store, must-revalidate
```

#### Additional Redirect Edge Cases
- **`HEAD` requests:** Return the same `302` + `Location` headers with an empty body; typically exclude `HEAD` from human click analytics.
- **`Referrer-Policy`:** Decide whether to strip or restrict `Referer` headers (`no-referrer` or `strict-origin-when-cross-origin`) so private internal referrer URLs don't leak to external destinations.

---

### 3. Custom Domains & TLS Termination

1. **DNS Setup:** Customer adds `CNAME` (`go.acme.com -> cname.yourshortener.com`).
2. **Ownership Verification:** Verify a DNS `TXT` record before activating the domain to prevent domain hijacking.
3. **Automated TLS:** Edge proxy (Caddy, Envoy, Cloudflare for SaaS) provisions certificates on demand via ACME HTTP-01 / DNS-01.
4. **Composite Lookup Key:** Routing uses `(domain_id, short_code)` rather than `short_code` alone so `go.acme.com/pricing` and `go.beta.com/pricing` can coexist.

---

### 4. API Contract & Product Semantics

#### Deduplication (1:1) vs. Isolation (N:1)
- **1:1 Deduplication:** Same long URL always returns the same short code. Saves space, but leaks cross-user analytics and prevents per-user expiration, custom aliases, or deletion.
- **N:1 Isolation (Standard):** Each creation generates a new record scoped to the user/workspace. Use an `Idempotency-Key` header so client retries on network timeouts return the same created short URL rather than duplicates.

#### Minimal API Contract
- `POST /v1/urls` (supports `Idempotency-Key`, `long_url`, optional `custom_alias`, optional `expires_at`) $\to$ `201 Created` / `200 OK` (idempotent replay) / `400` / `409 Conflict` / `422`
- `GET /{code}` $\to$ `302 Found` (`Location`) / `404 Not Found` (unknown) / `410 Gone` (expired or revoked)

---

### Step 1 Checkpoint Questions
1. **Bug hunt:** A user submits `https://example.com/search?q=hello#top`. Your backend runs `url.split('#')[0]` before saving. What breaks for the end user?
2. **Header design:** You want Cloudflare CDN to serve redirects from edge cache for 10 minutes, *and* you want the user's browser to always hit Cloudflare on every click. What exact `Cache-Control` header do you send?
3. **Security:** Someone submits `http://127.0.0.1.nip.io/admin` to your link-preview fetcher, and your validator only checked `url.host != "127.0.0.1"` using string matching. Why did SSRF still succeed, and how do you fix it?
