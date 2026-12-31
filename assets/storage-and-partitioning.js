(function () {
  // ---------- Lab 1: Collation / case-sensitivity checker ----------
  const colA = document.getElementById("colA");
  const colB = document.getElementById("colB");
  const colRule = document.getElementById("colRule");
  const colOutput = document.getElementById("colOutput");
  const colStatus = document.getElementById("colStatus");

  function stripDiacritics(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function normalizeForCollation(s, rule) {
    if (rule === "bin") return s;
    let out = stripDiacritics(s);
    if (rule === "ci_ai") out = out.toLowerCase();
    return out;
  }

  function renderCollation() {
    if (!colA || !colB || !colOutput) return;
    const a = colA.value;
    const b = colB.value;
    const rule = colRule ? colRule.value : "bin";
    const label = rule === "bin" ? "utf8mb4_bin (byte/case-sensitive)" : "utf8mb4_0900_ai_ci (case+accent-insensitive)";
    const na = normalizeForCollation(a, rule);
    const nb = normalizeForCollation(b, rule);
    const matches = na === nb;

    const rows = [
      ["Collation rule", label],
      ["Code A (raw)", JSON.stringify(a)],
      ["Code B (raw)", JSON.stringify(b)],
      ["Index equality", matches ? "EQUAL → unique violation" : "DISTINCT → both can exist"],
      ["App-level check", a === b ? "raw strings identical" : "raw strings differ"]
    ];
    colOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    colOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (colStatus) {
      if (matches && a !== b) {
        colStatus.innerHTML = '<div class="status-banner status-bad">Danger: under this collation, ' + escapeHtml(a) + ' and ' + escapeHtml(b) + ' collide in the unique index even though they are different strings. Use a binary/case-sensitive collation so Base62 is preserved.</div>';
      } else if (!matches && a.toLowerCase() === b.toLowerCase()) {
        colStatus.innerHTML = '<div class="status-banner status-ok">Correct: case-sensitive collation keeps ' + escapeHtml(a) + ' and ' + escapeHtml(b) + ' as distinct codes.</div>';
      } else if (matches) {
        colStatus.innerHTML = '<div class="status-banner status-warn">Identical strings: both collations treat these as the same key.</div>';
      } else {
        colStatus.innerHTML = '<div class="status-banner status-ok">Distinct under this collation; unique index accepts both.</div>';
      }
    }
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  if (colA && colB && colRule) {
    [colA, colB].forEach((el) => el.addEventListener("input", renderCollation));
    colRule.addEventListener("change", renderCollation);
    renderCollation();
  }

  // ---------- Lab 2: B-Tree vs LSM workload estimator ----------
  const engReads = document.getElementById("engReads");
  const engReadsVal = document.getElementById("engReadsVal");
  const engRandom = document.getElementById("engRandom");
  const engRandomVal = document.getElementById("engRandomVal");
  const engOutput = document.getElementById("engOutput");
  const engBars = document.getElementById("engBars");
  const engStatus = document.getElementById("engStatus");

  function renderEngine() {
    if (!engReads || !engRandom || !engOutput || !engBars) return;
    const readPct = Number(engReads.value);
    const randomPct = Number(engRandom.value);
    if (engReadsVal) engReadsVal.textContent = readPct + "% read / " + (100 - readPct) + "% write";
    if (engRandomVal) engRandomVal.textContent = randomPct + "% random keys";

    // Relative model, normalized 0-100 for visualization.
    const r = randomPct / 100;
    const w = (100 - readPct) / 100;

    // B-Tree: great point reads (1 leaf lookup + leaf pages cached);
    // random writes trigger page splits and random I/O.
    const btreeRead = 18 + r * 22 + w * 6;                 // ~18-46
    const btreeWrite = 20 + r * 62 + w * 10;               // ~20-92
    const btreeSpace = 12 + r * 10;                        // low overhead
    const btreePointLatency = 1.0 + r * 0.6;               // ~1.0-1.6 ms

    // LSM: reads may check multiple levels (Bloom filters help),
    // writes go to WAL+memtable sequential append; compaction cost.
    const lsmRead = 30 + r * 26 + (1 - w) * 0;             // ~30-56
    const lsmWrite = 14 + r * 14 + w * 14;                 // ~14-42
    const lsmSpace = 28 + r * 16;                          // compaction + 2x amplification
    const lsmPointLatency = 1.4 + r * 1.2;                 // ~1.4-2.6 ms

    const bestForWrites = lsmWrite < btreeWrite;
    const bestForReads = btreePointLatency < lsmPointLatency;

    const bars = [
      ["B-Tree · read cost", btreeRead, "bar-fill"],
      ["LSM · read cost", lsmRead, "bar-fill alt"],
      ["B-Tree · write cost", btreeWrite, "bar-fill warn"],
      ["LSM · write cost", lsmWrite, "bar-fill alt"],
      ["B-Tree · space amp", btreeSpace, "bar-fill"],
      ["LSM · space amp", lsmSpace, "bar-fill alt"]
    ];
    engBars.innerHTML = bars
      .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${Math.min(100, val).toFixed(0)}%"></span></span><span class="bar-val">${val.toFixed(0)}</span></div>`)
      .join("");

    const rows = [
      ["Workload profile", `${readPct}% reads, ${randomPct}% random keys`],
      ["B-Tree point latency", btreePointLatency.toFixed(2) + " ms (model)"],
      ["LSM point latency", lsmPointLatency.toFixed(2) + " ms (model)"],
      ["Write-heavy winner", bestForWrites ? "LSM-Tree" : "B-Tree"],
      ["Read-latency winner", bestForReads ? "B-Tree" : "LSM-Tree"]
    ];
    engOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    engOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (engStatus) {
      let cls = "status-ok";
      let msg;
      if (readPct >= 90 && randomPct < 30) {
        msg = "Read-dominated with mostly sequential or cached keys: a B-Tree store (PostgreSQL/InnoDB) is predictable and easy to operate.";
      } else if (readPct <= 60 && randomPct >= 50) {
        cls = "status-warn";
        msg = "Write-heavy with random keys: LSM-Tree (RocksDB/Cassandra) avoids random page splits; pin the working set with cache and tune compaction.";
      } else {
        msg = "Mixed profile: choose based on operational constraints (team familiarity, point-read SLA, compaction tuning). Cache layer (Phase 4) dominates perceived latency either way.";
      }
      engStatus.innerHTML = `<div class="status-banner ${cls}">${msg}</div>`;
    }
  }

  if (engReads && engRandom) {
    engReads.addEventListener("input", renderEngine);
    engRandom.addEventListener("input", renderEngine);
    renderEngine();
  }

  // ---------- Lab 3: Shard router ----------
  const shShort = document.getElementById("shShort");
  const shOwner = document.getElementById("shOwner");
  const shShards = document.getElementById("shShards");
  const shOutput = document.getElementById("shOutput");
  const shStatus = document.getElementById("shStatus");

  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function renderShard() {
    if (!shShort || !shOwner || !shShards || !shOutput) return;
    const code = shShort.value.trim() || "abc123";
    const owner = shOwner.value.trim() || "user_42";
    const shards = Number(shShards.value);

    const codeHash = fnv1a(code);
    const ownerHash = fnv1a("owner:" + owner);
    const codeShard = codeHash % shards;
    const ownerShard = ownerHash % shards;

    const rows = [
      ["Strategy", "SHARD KEY = short_code"],
      ["short_code", code],
      ["Hash(short_code) % shards", codeHash + " % " + shards],
      ["Redirect → primary shard", "shard-" + codeShard],
      ["Owner list query", "SCATTER-GATHER: all " + shards + " shards"],
      ["Owner direct hit shard", "shard-" + ownerShard + " (only via GSI / dual-write)"]
    ];
    shOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    shOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
    if (shStatus) {
      const same = codeShard === ownerShard;
      shStatus.innerHTML =
        '<div class="status-banner ' + (same ? "status-ok" : "status-warn") + '">' +
        "Redirect lookup touches 1 shard (shard-" + codeShard + "). Listing links by owner without a secondary index fans out to all " +
        shards + " shards. " + (same ? "This owner happens to hash to the same shard." : "Owner index lives on a different shard for this pair.") +
        "</div>";
    }
  }

  if (shShort && shOwner && shShards) {
    [shShort, shOwner].forEach((el) => el.addEventListener("input", renderShard));
    shShards.addEventListener("change", renderShard);
    renderShard();
  }
})();
