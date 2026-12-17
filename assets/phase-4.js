(function () {
  // ---------- Lab 1: Zipf cache hit-ratio simulator ----------
  const zipfAlpha = document.getElementById("zipfAlpha");
  const zipfAlphaVal = document.getElementById("zipfAlphaVal");
  const zipfCap = document.getElementById("zipfCap");
  const zipfCapVal = document.getElementById("zipfCapVal");
  const zipfOutput = document.getElementById("zipfOutput");
  const zipfBars = document.getElementById("zipfBars");
  const zipfStatus = document.getElementById("zipfStatus");

  function mulberry32(seed) {
    return function () {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function renderZipf() {
    if (!zipfAlpha || !zipfCap || !zipfOutput || !zipfBars) return;
    const alpha = Number(zipfAlpha.value);
    const capacity = Number(zipfCap.value);
    if (zipfAlphaVal) zipfAlphaVal.textContent = alpha.toFixed(2);
    if (zipfCapVal) zipfCapVal.textContent = capacity.toLocaleString() + " entries";

    const N = 20000;          // catalog size (rank space)
    const REQUESTS = 40000;   // simulated requests
    const cdf = new Float64Array(N);
    let acc = 0;
    for (let k = 1; k <= N; k++) {
      acc += 1 / Math.pow(k, alpha);
      cdf[k - 1] = acc;
    }
    const totalW = acc;

    // Ideal static-frequency hit ratio (top `capacity` ranks always cached)
    let idealW = 0;
    for (let k = 1; k <= capacity && k <= N; k++) idealW += 1 / Math.pow(k, alpha);
    const idealHit = idealW / totalW;

    const rand = mulberry32(12345);
    function sampleRank() {
      const x = rand() * totalW;
      let lo = 0, hi = N - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < x) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    // LRU simulation
    const lru = new Map();
    let lruHits = 0;
    for (let i = 0; i < REQUESTS; i++) {
      const rank = sampleRank();
      if (lru.has(rank)) {
        lruHits++;
        lru.delete(rank);
        lru.set(rank, 1);
      } else {
        lru.set(rank, 1);
        if (lru.size > capacity) {
          const oldest = lru.keys().next().value;
          lru.delete(oldest);
        }
      }
    }
    const lruHit = lruHits / REQUESTS;

    const rows = [
      ["Catalog (N)", N.toLocaleString() + " distinct links"],
      ["Zipf exponent α", alpha.toFixed(2)],
      ["Cache capacity", capacity.toLocaleString() + " (" + ((capacity / N) * 100).toFixed(1) + "% of catalog)"],
      ["LRU hit ratio", (lruHit * 100).toFixed(1) + "%"],
      ["Ideal frequency hit ratio", (idealHit * 100).toFixed(1) + "%"],
      ["Cold cache (no cache)", "0.0%"]
    ];
    zipfOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    zipfOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    const bars = [
      ["No cache", 0, "bar-fill danger"],
      ["LRU (capacity)", lruHit * 100, "bar-fill"],
      ["Ideal (top-K)", idealHit * 100, "bar-fill alt"]
    ];
    zipfBars.innerHTML = bars
      .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${Math.min(100, val).toFixed(1)}%"></span></span><span class="bar-val">${val.toFixed(1)}%</span></div>`)
      .join("");

    if (zipfStatus) {
      const gap = idealHit - lruHit;
      let cls = "status-ok";
      let msg = "A small cache absorbs most traffic—Zipf skew means the hot working set is tiny compared to the catalog.";
      if (alpha < 0.8) {
        cls = "status-warn";
        msg = "Low skew (α < 0.8): capacity must grow substantially to keep hit ratio high. Expect more origin load and size cache by measured hit-ratio target.";
      } else if (gap > 0.05) {
        cls = "status-warn";
        msg = "LRU trails the ideal frequency cache: consider TinyLFU/W-TinyLFU admission (admits only likely-useful entries) to approach the ideal curve.";
      }
      zipfStatus.innerHTML = `<div class="status-banner ${cls}">${msg} LRU is ${(lruHit * 100).toFixed(1)}% vs ideal ${(idealHit * 100).toFixed(1)}%.</div>`;
    }
  }

  if (zipfAlpha && zipfCap) {
    zipfAlpha.addEventListener("input", renderZipf);
    zipfCap.addEventListener("input", renderZipf);
    renderZipf();
  }

  // ---------- Lab 2: Stampede / singleflight simulator ----------
  const sfConc = document.getElementById("sfConc");
  const sfConcVal = document.getElementById("sfConcVal");
  const sfMode = document.getElementById("sfMode");
  const sfOutput = document.getElementById("sfOutput");
  const sfStatus = document.getElementById("sfStatus");

  function renderStampede() {
    if (!sfConc || !sfOutput) return;
    const C = Number(sfConc.value);
    const mode = sfMode ? sfMode.value : "singleflight";
    if (sfConcVal) sfConcVal.textContent = C + " concurrent requests";

    let dbQueries, waitMs, statusClass, statusMsg;
    if (mode === "none") {
      dbQueries = C;
      waitMs = 25;
      statusClass = "status-bad";
      statusMsg = "No protection: every concurrent request misses the cache and hammers the database with the same query.";
    } else if (mode === "singleflight") {
      dbQueries = 1;
      waitMs = 25;
      statusClass = "status-ok";
      statusMsg = "singleflight / request coalescing: only one leader query hits the database; followers share the result after it completes.";
    } else {
      dbQueries = 2;
      waitMs = 1;
      statusClass = "status-ok";
      statusMsg = "Probabilistic early expiration (XFetch): serve stale immediately and refresh asynchronously in the background; one leader does the refresh.";
    }

    const rows = [
      ["Concurrent misses", String(C)],
      ["DB queries issued", String(dbQueries)],
      ["DB load avoided", (100 - (dbQueries / C) * 100).toFixed(1) + "%"],
      ["Perceived p99 latency", waitMs + " ms (model)"],
      ["Amplification factor", (C / dbQueries).toFixed(1) + "×"]
    ];
    sfOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    sfOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
    if (sfStatus) sfStatus.innerHTML = `<div class="status-banner ${statusClass}">${statusMsg}</div>`;
  }

  if (sfConc) {
    sfConc.addEventListener("input", renderStampede);
    if (sfMode) sfMode.addEventListener("change", renderStampede);
    renderStampede();
  }

  // ---------- Lab 3: Cache penetration defense ----------
  const penRps = document.getElementById("penRps");
  const penRpsVal = document.getElementById("penRpsVal");
  const penMissing = document.getElementById("penMissing");
  const penMissingVal = document.getElementById("penMissingVal");
  const penDefense = document.getElementById("penDefense");
  const penOutput = document.getElementById("penOutput");
  const penBars = document.getElementById("penBars");
  const penStatus = document.getElementById("penStatus");

  function renderPenetration() {
    if (!penRps || !penMissing || !penOutput || !penBars) return;
    const R = Number(penRps.value);
    const missPct = Number(penMissing.value) / 100;
    const defense = penDefense ? penDefense.value : "both";
    if (penRpsVal) penRpsVal.textContent = R.toLocaleString() + " req/s";
    if (penMissingVal) penMissingVal.textContent = (missPct * 100).toFixed(0) + "% unknown codes";

    const existing = 1 - missPct;
    const bloomFP = 0.01;            // 1% false positive rate
    const negRepeatAbsorb = 0.30;    // 30% of missing traffic repeats a known-missing code

    let dbNo = R;
    let dbBloom = R * (existing + missPct * bloomFP);
    let dbNeg = R * (existing + missPct * (1 - negRepeatAbsorb));
    let dbBoth = R * (existing + missPct * bloomFP * (1 - negRepeatAbsorb));
    let dbCur;
    if (defense === "none") dbCur = dbNo;
    else if (defense === "bloom") dbCur = dbBloom;
    else if (defense === "neg") dbCur = dbNeg;
    else dbCur = dbBoth;

    const rows = [
      ["Incoming QPS", R.toLocaleString()],
      ["With no defense → DB QPS", dbNo.toFixed(0)],
      ["Bloom filter only → DB QPS", dbBloom.toFixed(0)],
      ["Negative 404 cache only → DB QPS", dbNeg.toFixed(0)],
      ["Both combined → DB QPS", dbBoth.toFixed(0)],
      ["Selected strategy → DB QPS", dbCur.toFixed(0) + " (" + ((dbCur / R) * 100).toFixed(1) + "% of traffic)"]
    ];
    penOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    penOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    const max = R;
    const bars = [
      ["No defense", dbNo, "bar-fill danger"],
      ["Bloom only", dbBloom, "bar-fill warn"],
      ["Neg cache only", dbNeg, "bar-fill"],
      ["Both", dbBoth, "bar-fill alt"]
    ];
    penBars.innerHTML = bars
      .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${Math.min(100, (val / max) * 100).toFixed(1)}%"></span></span><span class="bar-val">${val.toFixed(0)} qps</span></div>`)
      .join("");

    if (penStatus) {
      let cls = "status-ok";
      let msg = "Selected defense keeps origin QPS low even under a high-miss flood.";
      if (defense === "none") {
        cls = "status-bad";
        msg = "Every unknown-code request reaches the database. A random 404 flood can saturate origin reads even with a warm cache.";
      } else if (defense === "bloom" || defense === "neg") {
        cls = "status-warn";
        msg = "One layer helps, but combine both: Bloom filter rejects most nonexistent keys outright, while a short-TTL negative cache handles repeated probes and Bloom false positives.";
      }
      penStatus.innerHTML = `<div class="status-banner ${cls}">${msg}</div>`;
    }
  }

  if (penRps && penMissing) {
    penRps.addEventListener("input", renderPenetration);
    penMissing.addEventListener("input", renderPenetration);
    if (penDefense) penDefense.addEventListener("change", renderPenetration);
    renderPenetration();
  }
})();
