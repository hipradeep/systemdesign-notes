(function () {
  // ---------- Lab 1: Rate limiter algorithms ----------
  const rlRate = document.getElementById("rlRate");
  const rlRateVal = document.getElementById("rlRateVal");
  const rlLimit = document.getElementById("rlLimit");
  const rlLimitVal = document.getElementById("rlLimitVal");
  const rlOutput = document.getElementById("rlOutput");
  const rlBars = document.getElementById("rlBars");
  const rlStatus = document.getElementById("rlStatus");

  function maxSliding(times, windowSec) {
    let best = 0;
    let left = 0;
    for (let right = 0; right < times.length; right++) {
      while (times[right] - times[left] >= windowSec) left++;
      if (right - left + 1 > best) best = right - left + 1;
    }
    return best;
  }

  function renderRateLimiter() {
    if (!rlRate || !rlLimit || !rlOutput || !rlBars) return;
    const rate = Number(rlRate.value);      // requests per second
    const limit = Number(rlLimit.value);    // allowed per 1s window
    if (rlRateVal) rlRateVal.textContent = rate + " req/s";
    if (rlLimitVal) rlLimitVal.textContent = limit + " / sec";

    const DURATION = 6;
    const total = Math.floor(DURATION * rate);
    const reqTimes = [];
    for (let i = 0; i < total; i++) reqTimes.push(i / rate);

    // Token bucket
    let tokens = limit;
    let last = 0;
    const tbAllowed = [];
    for (const t of reqTimes) {
      tokens = Math.min(limit, tokens + (t - last) * limit);
      last = t;
      if (tokens >= 1) {
        tokens -= 1;
        tbAllowed.push(t);
      }
    }

    // Fixed window
    const fwCounts = {};
    const fwAllowed = [];
    for (const t of reqTimes) {
      const w = Math.floor(t);
      fwCounts[w] = (fwCounts[w] || 0) + 1;
      if (fwCounts[w] <= limit) fwAllowed.push(t);
    }

    // Sliding window log (exact)
    const swAllowed = [];
    const recent = [];
    for (const t of reqTimes) {
      while (recent.length && t - recent[0] >= 1) recent.shift();
      if (recent.length < limit) {
        recent.push(t);
        swAllowed.push(t);
      }
    }

    const tbMax = maxSliding(tbAllowed, 1);
    const fwMax = maxSliding(fwAllowed, 1);
    const swMax = maxSliding(swAllowed, 1);

    const rows = [
      ["Incoming load", total + " requests over " + DURATION + "s (" + rate + " req/s)"],
      ["Limit", limit + " requests per 1s window"],
      ["Token bucket · allowed", tbAllowed.length + " (max " + tbMax + " in any 1s)"],
      ["Fixed window · allowed", fwAllowed.length + " (max " + fwMax + " in any 1s)"],
      ["Sliding window log · allowed", swAllowed.length + " (max " + swMax + " in any 1s)"],
      ["Strict conformance (≤ limit)", "Sliding window only: " + (swMax <= limit ? "PASS" : "FAIL")]
    ];
    rlOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    rlOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    const bars = [
      ["Token bucket allowed", tbAllowed.length, "bar-fill"],
      ["Fixed window allowed", fwAllowed.length, "bar-fill warn"],
      ["Sliding log allowed", swAllowed.length, "bar-fill alt"],
      ["Total requests", total, "bar-fill danger"]
    ];
    const maxVal = Math.max(total, tbAllowed.length, fwAllowed.length, swAllowed.length);
    rlBars.innerHTML = bars
      .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${((val / maxVal) * 100).toFixed(1)}%"></span></span><span class="bar-val">${val}</span></div>`)
      .join("");

    if (rlStatus) {
      const bursty = fwMax > limit || tbMax > limit;
      rlStatus.innerHTML =
        `<div class="status-banner ${bursty ? "status-warn" : "status-ok"}">` +
        "Fixed windows allow boundary bursts (up to ~2× the limit across a window edge); token bucket smooths bursts while allowing a controlled burst; sliding-window log enforces the strictest per-window ceiling at higher memory cost. " +
        "In production, use a sliding-window counter (approx) or token bucket at the edge per IP/API key." +
        "</div>";
    }
  }

  if (rlRate && rlLimit) {
    rlRate.addEventListener("input", renderRateLimiter);
    rlLimit.addEventListener("input", renderRateLimiter);
    renderRateLimiter();
  }

  // ---------- Lab 2: Circuit breaker / graceful degradation ----------
  const cbRedis = document.getElementById("cbRedis");
  const cbKafka = document.getElementById("cbKafka");
  const cbDbSlow = document.getElementById("cbDbSlow");
  const cbOutput = document.getElementById("cbOutput");
  const cbStatus = document.getElementById("cbStatus");

  function renderBreaker() {
    if (!cbRedis || !cbOutput) return;
    const redisDown = cbRedis.checked;
    const kafkaDown = cbKafka.checked;
    const dbSlow = cbDbSlow.checked;

    let success = 100;
    let p99 = 12;
    let dbQpsMult = 1;
    let state = "CLOSED (normal)";
    let notes = [];

    // L1 can serve ~60% of hot read traffic even if Redis is down.
    if (redisDown) {
      dbQpsMult += 0.5;        // ~40% misses (L1 hit ~60%)
      p99 += 18;
      notes.push("Redis circuit breaker OPEN: fall back to L1 cache + DB. Only ~40% of reads hit DB instead of ~5%.");
    }
    if (dbSlow) {
      dbQpsMult += 1.0;
      p99 += 80;
      notes.push("DB slow/overloaded: cache misses are expensive. Enable request shedding / stale-if-error.");
    }
    if (redisDown && dbSlow) {
      success = 72;
      notes.push("Both cache tier and DB degraded: circuit breaker sheds 28% of miss traffic with 503, keeping hot cached redirects at 100%.");
    } else if (redisDown && !dbSlow) {
      success = 100;
      notes.push("Redirects stay 100% successful: DB absorbs the extra miss traffic.");
    } else if (!redisDown && dbSlow) {
      success = 100;
      notes.push("Cache absorbs most reads; only cache misses experience elevated latency.");
    }
    if (kafkaDown) {
      notes.push("Kafka unavailable: analytics events are dropped/sampled asynchronously. Redirect success and latency unaffected.");
    }
    if (notes.length === 0) notes.push("All dependencies healthy: cache hit path serves <10ms p99.");

    const rows = [
      ["Redis", redisDown ? "DOWN" : "healthy"],
      ["Kafka", kafkaDown ? "DOWN" : "healthy"],
      ["Origin DB", dbSlow ? "SLOW / overloaded" : "healthy"],
      ["Redirect success rate", success + "%"],
      ["Estimated p99 latency", p99 + " ms"],
      ["Origin DB load", dbQpsMult.toFixed(1) + "× baseline"],
      ["Breaker state", redisDown ? "OPEN (skip Redis)" : "CLOSED"]
    ];
    cbOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    cbOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (cbStatus) {
      let cls = "status-ok";
      if (redisDown && dbSlow) cls = "status-bad";
      else if (redisDown || kafkaDown || dbSlow) cls = "status-warn";
      cbStatus.innerHTML = `<div class="status-banner ${cls}">${notes.join(" ")}</div>`;
    }
  }

  if (cbRedis) {
    [cbRedis, cbKafka, cbDbSlow].forEach((el) => { if (el) el.addEventListener("change", renderBreaker); });
    renderBreaker();
  }

  // ---------- Lab 3: Multi-region routing ----------
  const mrRegion = document.getElementById("mrRegion");
  const mrMode = document.getElementById("mrMode");
  const mrOutput = document.getElementById("mrOutput");
  const mrBars = document.getElementById("mrBars");
  const mrStatus = document.getElementById("mrStatus");

  const regionData = {
    "us-east": { label: "US East (us-east-1)", edge: 4, local: 9, remote: { "eu-west": 85, "ap-south": 140 } },
    "eu-west": { label: "EU West (eu-west-1)", edge: 5, local: 11, remote: { "us-east": 85, "ap-south": 120 } },
    "ap-south": { label: "AP South (ap-south-1)", edge: 7, local: 14, remote: { "us-east": 140, "eu-west": 120 } }
  };

  function renderMultiRegion() {
    if (!mrRegion || !mrOutput) return;
    const region = mrRegion.value;
    const mode = mrMode ? mrMode.value : "regional";
    const info = regionData[region];
    const remoteLatency = Math.max.apply(null, Object.values(info.remote));

    const readLatency = mode === "global" ? info.edge + 22 : info.edge + Math.round(info.local * 0.4);
    const writeLatency = mode === "global" ? remoteLatency + 25 : info.local;

    const rows = [
      ["User region", info.label],
      ["Nearest Anycast edge POP", info.edge + " ms"],
      ["Read path", mode === "global" ? "Edge → regional cache → global quorum on miss" : "Edge → regional cache → local region DB on miss"],
      ["Read p99 (model)", readLatency + " ms"],
      ["Write path", mode === "global" ? "Cross-region consensus / leader round-trip" : "Write to local region only; region-prefixed short code"],
      ["Write p50 (model)", writeLatency + " ms"],
      ["Cross-region dependency", mode === "global" ? "Strong: all writes wait for remote regions" : "None for writes; async replication for analytics/DR"]
    ];
    mrOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    mrOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (mrBars) {
      const bars = [
        ["Edge POP read", info.edge, "bar-fill alt"],
        ["Regional read p99", readLatency, "bar-fill"],
        ["Global write", remoteLatency + 25, "bar-fill warn"],
        ["Regional write", info.local, "bar-fill alt"]
      ];
      const max = Math.max(160, ...bars.map((b) => b[1]));
      mrBars.innerHTML = bars
        .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${((val / max) * 100).toFixed(1)}%"></span></span><span class="bar-val">${val} ms</span></div>`)
        .join("");
    }

    if (mrStatus) {
      const msg = mode === "global"
        ? "Global writes require a cross-region round trip; users far from the leader see 100ms+ write latency and reads may need quorum or leader reads. Good for strong consistency, bad for write latency and regional isolation."
        : "Region-prefixed keys (e.g., base62 code embedded with owning region ID, or a region lookup prefix) let each region allocate and write locally ~10ms. Cross-region reads either route to the owning region or replicate asynchronously; conflicts are impossible because code spaces are disjoint.";
      mrStatus.innerHTML = `<div class="status-banner ${mode === "global" ? "status-warn" : "status-ok"}">${msg}</div>`;
    }
  }

  if (mrRegion) {
    mrRegion.addEventListener("change", renderMultiRegion);
    if (mrMode) mrMode.addEventListener("change", renderMultiRegion);
    renderMultiRegion();
  }
})();
