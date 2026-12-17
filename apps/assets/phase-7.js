(function () {
  // ---------- Lab 1: Milestone readiness checklist ----------
  const checks = Array.from(document.querySelectorAll(".readiness-check"));
  const readyOutput = document.getElementById("readyOutput");
  const readyBars = document.getElementById("readyBars");
  const readyStatus = document.getElementById("readyStatus");

  const milestoneGroups = ["v1", "v2", "v3", "v4"];

  function renderReadiness() {
    if (!checks.length || !readyOutput) return;
    const results = {};
    milestoneGroups.forEach((g) => {
      const items = checks.filter((c) => c.dataset.group === g);
      const done = items.filter((c) => c.checked).length;
      results[g] = { done, total: items.length, pct: (done / items.length) * 100 };
    });
    const totalDone = checks.filter((c) => c.checked).length;
    const pct = Math.round((totalDone / checks.length) * 100);

    let next = "v1";
    for (const g of milestoneGroups) {
      if (results[g].pct < 100) { next = g; break; }
      next = null;
    }

    const labels = { v1: "v1 — Correct Core", v2: "v2 — High-Speed Reads", v3: "v3 — Async Analytics", v4: "v4 — Production Hardening" };
    const rows = milestoneGroups.map((g) => [
      labels[g],
      results[g].done + "/" + results[g].total + " (" + results[g].pct.toFixed(0) + "%)"
    ]);
    rows.push(["Overall readiness", pct + "%"]);
    rows.push(["Next milestone", next ? labels[next] : "All milestones complete"]);

    readyOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    readyOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (readyBars) {
      readyBars.innerHTML = milestoneGroups
        .map((g) => {
          const v = results[g].pct;
          const cls = v === 100 ? "bar-fill alt" : v > 0 ? "bar-fill" : "bar-fill danger";
          return `<div class="bar-row"><span class="bar-label">${labels[g]}</span><span class="bar-track"><span class="${cls}" style="width:${v.toFixed(0)}%"></span></span><span class="bar-val">${v.toFixed(0)}%</span></div>`;
        })
        .join("");
    }

    if (readyStatus) {
      readyStatus.innerHTML = next
        ? `<div class="status-banner status-warn">Not yet milestone-complete: finish the criteria in ${labels[next]} before moving to the next phase.</div>`
        : '<div class="status-banner status-ok">All milestone criteria checked: the system is ready for production hardening and chaos validation.</div>';
    }
  }

  if (checks.length) {
    checks.forEach((c) => c.addEventListener("change", renderReadiness));
    renderReadiness();
  }

  // ---------- Lab 2: Architecture latency & DB load estimator ----------
  const estQps = document.getElementById("estQps");
  const estQpsVal = document.getElementById("estQpsVal");
  const estHit = document.getElementById("estHit");
  const estHitVal = document.getElementById("estHitVal");
  const estDbLat = document.getElementById("estDbLat");
  const estDbLatVal = document.getElementById("estDbLatVal");
  const estOutput = document.getElementById("estOutput");
  const estBars = document.getElementById("estBars");
  const estStatus = document.getElementById("estStatus");

  function renderEstimator() {
    if (!estQps || !estHit || !estDbLat || !estOutput) return;
    const R = Number(estQps.value);
    const hit = Number(estHit.value) / 100;
    const dbLat = Number(estDbLat.value);
    if (estQpsVal) estQpsVal.textContent = R.toLocaleString() + " req/s";
    if (estHitVal) estHitVal.textContent = (hit * 100).toFixed(1) + "% cache hit";
    if (estDbLatVal) estDbLatVal.textContent = dbLat + " ms DB latency";

    const v1 = { dbQps: R, p99: dbLat };
    const v2 = { dbQps: R * (1 - hit), p99: Math.max(1.5, dbLat * (1 - hit) + 1.5) };
    const v3 = { dbQps: v2.dbQps, p99: v2.p99 + 0.2 };
    // v4 adds edge caching: ~+10% of traffic served at edge (capped)
    const edgeHit = Math.min(0.98, hit + (1 - hit) * 0.1);
    const v4 = { dbQps: R * (1 - edgeHit), p99: Math.max(1.0, dbLat * (1 - edgeHit) + 1.0) };

    const archs = [
      ["v1 — DB only", v1],
      ["v2 — Redis + L1", v2],
      ["v3 — + async analytics", v3],
      ["v4 — + edge cache/limits", v4]
    ];

    estOutput.innerHTML = archs
      .map(([label, a]) => `<div class="kv-box"><div class="kv-label">${label}</div><div class="kv-val">DB ${a.dbQps.toFixed(0)} qps · p99 ~${a.p99.toFixed(1)} ms</div></div>`)
      .join("");

    if (estBars) {
      const maxQ = Math.max(R, 1);
      estBars.innerHTML = archs
        .map(([label, a], idx) => {
          const pct = (a.dbQps / maxQ) * 100;
          const cls = idx === 0 ? "bar-fill danger" : idx === 1 ? "bar-fill" : idx === 2 ? "bar-fill warn" : "bar-fill alt";
          return `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${pct.toFixed(1)}%"></span></span><span class="bar-val">${a.dbQps.toFixed(0)} qps</span></div>`;
        })
        .join("");
    }

    if (estStatus) {
      const dbSafe = v2.dbQps < R * 0.1;
      let cls = "status-ok";
      let msg = "Caching keeps origin DB QPS low and cuts p99 toward the cache hit path. Async analytics (v3) adds no redirect-path cost.";
      if (hit < 0.5) {
        cls = "status-warn";
        msg = "Low cache hit ratio (<50%): origin DB still receives most traffic. Increase cache capacity/TTL or investigate hot-key distribution (Phase 4).";
      } else if (!dbSafe && R > 50000) {
        cls = "status-warn";
        msg = "At this QPS, even a small miss ratio produces significant DB QPS. Add edge caching (v4) and verify DB capacity headroom.";
      }
      estStatus.innerHTML = `<div class="status-banner ${cls}">${msg}</div>`;
    }
  }

  if (estQps && estHit && estDbLat) {
    [estQps, estHit, estDbLat].forEach((el) => el.addEventListener("input", renderEstimator));
    renderEstimator();
  }

  // ---------- Lab 3: Chaos scenario validation ----------
  const chaosButtons = Array.from(document.querySelectorAll("#chaosScenarios .pill"));
  const chaosOutput = document.getElementById("chaosOutput");
  const chaosStatus = document.getElementById("chaosStatus");

  const scenarios = {
    kafka: {
      title: "Kill Kafka broker mid-load (v3)",
      expected: {
        "Redirect error rate": "0% (analytics emit is async and bounded)",
        "Redirect p99": "unchanged (analytics off the hot path)",
        "Analytics impact": "events buffered briefly then sampled/dropped; consumer resumes after broker restart",
        "Recovery": "producer reconnects; consumer lag drains; no manual intervention",
        "Acceptance": "PASS if 0% redirect errors and full analytics recovery"
      }
    },
    redis: {
      title: "Redis failure + viral hot-key spike (80% to 1 link)",
      expected: {
        "Redirect error rate": "0% for hot cached keys; cold misses may 503 if DB also saturated",
        "Redirect p99": "elevated for misses; L1 keeps hot link fast",
        "Origin DB load": "rises to ~40% miss traffic; circuit breaker + concurrency caps protect DB",
        "Hot-key handling": "L1 per-pod cache + jittered TTL serves the viral link locally",
        "Acceptance": "PASS if no cascading failure and hot link keeps serving"
      }
    },
    flood: {
      title: "404 flood: 50k req/s random nonexistent codes",
      expected: {
        "Redirect error rate": "404/410 as expected (no 5xx)",
        "Origin DB QPS": "stays flat due to Bloom filter + negative cache",
        "Cache impact": "negative entries absorb repeats; short TTL limits memory",
        "Acceptance": "PASS if DB QPS flat and p99 <10ms for valid links"
      }
    },
    collision: {
      title: "Generate 1M IDs / codes under concurrency (v1)",
      expected: {
        "Duplicate short codes": "0 (unique index + retry/bijective mapping)",
        "Collision handling": "hash/salt retries or Feistel bijection verified",
        "Unit tests": "edge-case URLs, loops, scheme rejection all pass",
        "Acceptance": "PASS if 0 duplicates in 1M and all URL edge tests pass"
      }
    }
  };

  function renderChaos(key) {
    if (!chaosOutput) return;
    const s = scenarios[key];
    if (!s) return;
    const rows = [["Scenario", s.title], ...Object.entries(s.expected)];
    chaosOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    chaosOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
    if (chaosStatus) {
      chaosStatus.innerHTML = `<div class="status-banner status-ok">Target outcome for "${s.title}": validated during Phase 7 milestone sign-off.</div>`;
    }
  }

  chaosButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      chaosButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderChaos(btn.dataset.scenario);
    });
  });
  if (chaosButtons.length) renderChaos(chaosButtons[0].dataset.scenario);
})();
