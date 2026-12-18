(function () {
  // ---------- Lab 1: Capacity calculator ----------
  const capMonthly = document.getElementById("capMonthly");
  const capRatio = document.getElementById("capRatio");
  const capBytes = document.getElementById("capBytes");
  const capMonths = document.getElementById("capMonths");
  const capPeak = document.getElementById("capPeak");
  const capOutput = document.getElementById("capOutput");
  const capStatus = document.getElementById("capStatus");

  function fmtNum(n, digits) {
    if (!isFinite(n)) return "∞";
    return n.toLocaleString(undefined, { maximumFractionDigits: digits || 0 });
  }

  function fmtBytes(b) {
    if (!isFinite(b)) return "∞";
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    let v = b;
    while (v >= 1000 && i < units.length - 1) {
      v /= 1000;
      i++;
    }
    const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
    return v.toFixed(digits) + " " + units[i];
  }

  function renderCapacity() {
    if (!capMonthly || !capOutput) return;

    const monthly = Number(capMonthly.value) * 1e6;
    const ratio = Number(capRatio.value);
    const bytes = Number(capBytes.value);
    const months = Number(capMonths.value);
    const peak = Number(capPeak.value);

    if (document.getElementById("capMonthlyVal")) document.getElementById("capMonthlyVal").textContent = capMonthly.value + "M";
    if (document.getElementById("capRatioVal")) document.getElementById("capRatioVal").textContent = ratio + ":1";
    if (document.getElementById("capBytesVal")) document.getElementById("capBytesVal").textContent = bytes + " B";
    if (document.getElementById("capMonthsVal")) document.getElementById("capMonthsVal").textContent = months;
    if (document.getElementById("capPeakVal")) document.getElementById("capPeakVal").textContent = peak + "x";

    const secPerMonth = 30 * 86400;
    const writeQps = monthly / secPerMonth;
    const readQps = writeQps * ratio;
    const totalRecords = monthly * months;
    const logicalBytes = totalRecords * bytes;
    const replicatedBytes = logicalBytes * 3;
    const dailyReads = readQps * 86400;
    const cacheBytes = dailyReads * 0.2 * 750;

    const rows = [
      ["Write QPS (avg)", fmtNum(writeQps, 1)],
      ["Write QPS (peak)", fmtNum(writeQps * peak, 0)],
      ["Read QPS (avg)", fmtNum(readQps, 0)],
      ["Read QPS (peak)", fmtNum(readQps * peak, 0)],
      ["Total records", fmtNum(totalRecords, 0)],
      ["Logical storage", fmtBytes(logicalBytes)],
      ["Replicated (3x)", fmtBytes(replicatedBytes)],
      ["Daily reads", fmtNum(dailyReads, 0)],
      ["Cache working set", fmtBytes(cacheBytes)],
      ["Concurrent @ peak", fmtNum(readQps * peak * 0.01, 0) + " in-flight"]
    ];

    capOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    capOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (capStatus) {
      let cls = "status-ok";
      let msg = "Modest scale: a single primary database plus a cache tier can handle this with headroom.";
      if (replicatedBytes > 100e12) {
        cls = "status-bad";
        msg = "Very large footprint: plan sharding, tiered storage, and cold archival before launch.";
      } else if (replicatedBytes > 20e12 || readQps * peak > 50000) {
        cls = "status-warn";
        msg = "High scale: partitioning, multi-tier caching, and edge offload become mandatory.";
      }
      capStatus.innerHTML = `<div class="status-banner ${cls}">${msg} Peak reads: ${fmtNum(readQps * peak, 0)}/s · Replicated storage: ${fmtBytes(replicatedBytes)}.</div>`;
    }
  }

  if (capMonthly) {
    [capMonthly, capRatio, capBytes, capMonths, capPeak].forEach((el) => {
      if (el) el.addEventListener("input", renderCapacity);
    });
    renderCapacity();
  }

  // ---------- Lab 2: Availability & error budget ----------
  const availSelect = document.getElementById("availSelect");
  const availOutput = document.getElementById("availOutput");
  const availStatus = document.getElementById("availStatus");

  function fmtDuration(minutes) {
    const totalSec = Math.round(minutes * 60);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const parts = [];
    if (d > 0) parts.push(d + "d");
    if (h > 0) parts.push(h + "h");
    if (m > 0) parts.push(m + "m");
    if (s > 0 || parts.length === 0) parts.push(s + "s");
    return parts.join(" ");
  }

  function renderAvailability() {
    if (!availSelect || !availOutput) return;

    const pct = Number(availSelect.value);
    const yearMinutes = 365 * 24 * 60;
    const downtime = yearMinutes * (1 - pct / 100);
    const nines = Math.log10(1 / (1 - pct / 100));

    const rows = [
      ["Target SLA", pct + "%"],
      ["Nines", nines.toFixed(2) + " nines"],
      ["Downtime / year", fmtDuration(downtime)],
      ["Downtime / month", fmtDuration(downtime / 12)],
      ["Downtime / week", fmtDuration(downtime / 52)],
      ["Downtime / day", fmtDuration(downtime / 365)],
      ["Error budget (min/yr)", fmtNum(downtime, 1) + " min"]
    ];

    availOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    availOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (availStatus) {
      let cls = "status-ok";
      let msg = "Achievable with redundant read replicas, health-gated deploys, and graceful degradation.";
      if (pct >= 99.999) {
        cls = "status-bad";
        msg = "Five nines is extremely expensive: multi-region active-active, zero-downtime deploys, and rigorous chaos testing are required.";
      } else if (pct >= 99.99) {
        cls = "status-warn";
        msg = "Four nines demands disciplined deploys: one bad release can consume the entire monthly budget.";
      }
      availStatus.innerHTML = `<div class="status-banner ${cls}">${msg} Allowed downtime this month: ${fmtDuration(downtime / 12)}.</div>`;
    }
  }

  if (availSelect) {
    availSelect.addEventListener("change", renderAvailability);
    renderAvailability();
  }
})();
