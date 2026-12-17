(function () {
  // ---------- Lab 1: HyperLogLog simulator ----------
  const hllN = document.getElementById("hllN");
  const hllNVal = document.getElementById("hllNVal");
  const hllP = document.getElementById("hllP");
  const hllPVal = document.getElementById("hllPVal");
  const hllOutput = document.getElementById("hllOutput");
  const hllBars = document.getElementById("hllBars");
  const hllStatus = document.getElementById("hllStatus");

  function splitmix32(x) {
    x = (x + 0x9e3779b9) | 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  }

  function fmt(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(Math.round(n));
  }

  function hllEstimate(n, p) {
    const m = 1 << p;
    const registers = new Uint8Array(m);
    for (let i = 0; i < n; i++) {
      const h = splitmix32(i + 1);
      const idx = h >>> (32 - p);
      const w = (h << p) >>> 0;
      const rho = w === 0 ? (32 - p) + 1 : Math.clz32(w) - p + 1;
      if (rho > registers[idx]) registers[idx] = rho;
    }
    let sum = 0;
    let zeros = 0;
    for (let i = 0; i < m; i++) {
      sum += Math.pow(2, -registers[i]);
      if (registers[i] === 0) zeros++;
    }
    const alpha = m === 16 ? 0.673 : m === 32 ? 0.697 : m === 64 ? 0.709 : 0.7213 / (1 + 1.079 / m);
    let est = alpha * m * m / sum;
    if (est <= 2.5 * m && zeros > 0) est = m * Math.log(m / zeros);
    return { est, m };
  }

  function renderHll() {
    if (!hllN || !hllP || !hllOutput) return;
    const n = Number(hllN.value);
    const p = Number(hllP.value);
    if (hllNVal) hllNVal.textContent = n.toLocaleString() + " unique visitors";
    if (hllPVal) hllPVal.textContent = "p = " + p + " (" + Math.pow(2, p) + " registers)";

    const { est, m } = hllEstimate(n, p);
    const errPct = ((est - n) / n) * 100;
    const stdErr = (1.04 / Math.sqrt(m)) * 100;
    const hllMem = m * 1; // ~1 byte/register (real impl ~6 bits)
    const exactMem = n * 8; // 8 bytes per 64-bit ID in a set

    const rows = [
      ["True distinct count", n.toLocaleString()],
      ["HLL estimate", Math.round(est).toLocaleString()],
      ["Relative error", (errPct >= 0 ? "+" : "") + errPct.toFixed(2) + "%"],
      ["Theoretical std error", "±" + stdErr.toFixed(2) + "%"],
      ["HLL memory (approx)", hllMem.toLocaleString() + " bytes"],
      ["Exact set memory", exactMem.toLocaleString() + " bytes (" + (exactMem / hllMem).toFixed(0) + "×)"]
    ];
    hllOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    hllOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    const bars = [
      ["True count", n, "bar-fill"],
      ["HLL estimate", Math.round(est), "bar-fill alt"]
    ];
    if (hllBars) {
      hllBars.innerHTML = bars
        .map(([label, val, cls]) => `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="${cls}" style="width:${Math.min(100, (val / n) * 100).toFixed(1)}%"></span></span><span class="bar-val">${fmt(val)}</span></div>`)
        .join("");
    }

    if (hllStatus) {
      const within = Math.abs(errPct) <= 3 * stdErr;
      hllStatus.innerHTML =
        `<div class="status-banner ${within ? "status-ok" : "status-warn"}">` +
        (within
          ? "Estimate within the expected error band (±" + stdErr.toFixed(2) + "% std error). HLL answers 'how many unique?' with kilobytes instead of gigabytes."
          : "Error exceeds 3σ—expected occasionally when hashing small samples or when p is very low. Increase precision or verify the estimator's bias correction.") +
        "</div>";
    }
  }

  if (hllN && hllP) {
    hllN.addEventListener("input", renderHll);
    hllP.addEventListener("input", renderHll);
    renderHll();
  }

  // ---------- Lab 2: Count-Min Sketch heavy hitters ----------
  const cmsShare = document.getElementById("cmsShare");
  const cmsShareVal = document.getElementById("cmsShareVal");
  const cmsOutput = document.getElementById("cmsOutput");
  const cmsStatus = document.getElementById("cmsStatus");

  function renderCms() {
    if (!cmsShare || !cmsOutput) return;
    const heavyShare = Number(cmsShare.value) / 100;
    if (cmsShareVal) cmsShareVal.textContent = (heavyShare * 100).toFixed(0) + "% to top link";

    const D = 3, W = 64;
    const table = Array.from({ length: D }, () => new Uint32Array(W));
    const counts = new Int32Array(50);
    const TOTAL = 20000;
    const heavy = 0; // "link-0" gets heavyShare of traffic
    function hash(i, j) {
      let x = (i * 2654435761 + j * 40503) >>> 0;
      x ^= x >>> 15;
      x = Math.imul(x, 0x2c1b3c6d) >>> 0;
      x ^= x >>> 12;
      return x % W;
    }
    function add(item) {
      counts[item]++;
      for (let j = 0; j < D; j++) table[j][hash(item, j)]++;
    }
    function query(item) {
      let m = Infinity;
      for (let j = 0; j < D; j++) m = Math.min(m, table[j][hash(item, j)]);
      return m;
    }
    let seed = 42;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < TOTAL; i++) {
      if (rand() < heavyShare) add(heavy);
      else add(1 + Math.floor(rand() * 49));
    }
    const truth0 = counts[heavy];
    const est0 = query(heavy);
    const top = Array.from(counts.keys()).sort((a, b) => counts[b] - counts[a]).slice(0, 3);
    const rows = [
      ["Stream events", TOTAL.toLocaleString()],
      ["Heavy-hitter true count", truth0.toLocaleString()],
      ["CMS estimate (link-0)", est0.toLocaleString()],
      ["Over-estimation", ((est0 - truth0) / Math.max(truth0, 1) * 100).toFixed(1) + "%"],
      ["Top-1 tracked by CMS", "link-0 = " + est0.toLocaleString()],
      ["Sketch memory", (D * W * 4) + " bytes (3×64 uint32 counters)"]
    ];
    cmsOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    cmsOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (cmsStatus) {
      const over = (est0 - truth0) / Math.max(truth0, 1);
      cmsStatus.innerHTML =
        `<div class="status-banner ${over < 0.25 ? "status-ok" : "status-warn"}">` +
        "Count-Min Sketch never underestimates, only overestimates due to hash collisions. " +
        (over < 0.25
          ? "With 3 rows × 64 counters, heavy-hitter estimates stay useful for real-time top-K."
          : "Over-estimation is high at this stream shape—increase sketch width/depth or age counts with a sliding window.") +
        "</div>";
    }
  }

  if (cmsShare) {
    cmsShare.addEventListener("input", renderCms);
    renderCms();
  }

  // ---------- Lab 3: Bot / unfurler filter ----------
  const botUa = document.getElementById("botUa");
  const botReferer = document.getElementById("botReferer");
  const botMethod = document.getElementById("botMethod");
  const botOutput = document.getElementById("botOutput");
  const botStatus = document.getElementById("botStatus");
  const botSamples = Array.from(document.querySelectorAll("#botSamples .pill"));

  const BOT_RE = /(bot|crawler|spider|slurp|slackbot|discordbot|telegrambot|whatsapp|facebookexternalhit|twitterbot|linkedinbot|embedly|pinterest|applebot|vkshare|skypeuripreview|curl\/|python-requests|wget|headlesschrome)/i;

  function classify(ua, referer, method) {
    const reasons = [];
    if (BOT_RE.test(ua)) reasons.push("User-Agent matches known bot / link-preview unfurler pattern");
    if (/bot|crawler|spider/i.test(referer)) reasons.push("Referer indicates crawler");
    if (method === "HEAD") reasons.push("HEAD request (unfurlers / monitors commonly use HEAD, not a human click)");
    if (!ua || ua.trim() === "") reasons.push("Missing User-Agent (synthetic client)");
    const isBot = reasons.length > 0;
    return { isBot, reasons };
  }

  function renderBot() {
    if (!botUa || !botOutput) return;
    const ua = botUa.value;
    const ref = botReferer ? botReferer.value : "";
    const method = botMethod ? botMethod.value : "GET";
    const { isBot, reasons } = classify(ua, ref, method);
    const rows = [
      ["User-Agent", ua || "(empty)"],
      ["Method", method],
      ["Classification", isBot ? "BOT / UNFURLER — do not count as human click" : "LIKELY HUMAN — count click analytics"],
      ["Signals", reasons.length ? reasons.join(" · ") : "No bot signals matched"],
      ["Analytics action", isBot ? "Drop or route to separate bot-metrics topic" : "Emit click event to Kafka → enrichment"]
    ];
    botOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    botOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
    if (botStatus) {
      botStatus.innerHTML =
        `<div class="status-banner ${isBot ? "status-warn" : "status-ok"}">` +
        (isBot
          ? "Filtered out of human analytics. Slack/Discord/iMessage unfurlers generate HEAD/GET bursts that would otherwise inflate clicks."
          : "Will be counted as a human click and enriched with GeoIP/UA parsing downstream.") +
        "</div>";
    }
  }

  botSamples.forEach((btn) => {
    btn.addEventListener("click", () => {
      botSamples.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (botUa) botUa.value = btn.dataset.ua || "";
      if (botReferer) botReferer.value = btn.dataset.ref || "";
      if (botMethod) botMethod.value = btn.dataset.method || "GET";
      renderBot();
    });
  });
  if (botUa) {
    [botUa, botReferer].forEach((el) => { if (el) el.addEventListener("input", renderBot); });
    if (botMethod) botMethod.addEventListener("change", renderBot);
    renderBot();
  }
})();
