(function () {
  // Lab 1: URL Inspector
  const urlInput = document.getElementById("urlInput");
  const inspectBtn = document.getElementById("inspectBtn");
  const urlParsedGrid = document.getElementById("urlParsedGrid");
  const urlStatus = document.getElementById("urlStatus");
  const sampleButtons = Array.from(document.querySelectorAll("#urlSamples .pill"));

  function isPrivateOrBlockedHost(host) {
    const lower = host.toLowerCase();
    if (lower === "localhost" || lower === "::1" || lower === "[::1]") return "Loopback host";
    if (lower.endsWith(".nip.io") || lower.endsWith(".xip.io")) return "Wildcard DNS resolving internal IP risk";
    if (/^127\./.test(lower)) return "IPv4 loopback range (127.0.0.0/8)";
    if (/^169\.254\./.test(lower)) return "Cloud metadata / link-local (169.254.0.0/16)";
    if (/^10\./.test(lower)) return "RFC 1918 private network (10.0.0.0/8)";
    if (/^192\.168\./.test(lower)) return "RFC 1918 private network (192.168.0.0/16)";
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(lower)) return "RFC 1918 private network (172.16.0.0/12)";
    return null;
  }

  function inspectUrl(raw) {
    let parsed;
    try {
      parsed = new URL(raw.trim());
    } catch {
      urlParsedGrid.innerHTML = "";
      urlStatus.innerHTML = '<div class="status-banner status-bad">Rejected (400): Invalid URL syntax per RFC 3986 / WHATWG parser.</div>';
      return;
    }

    const scheme = parsed.protocol.replace(":", "").toLowerCase();
    const host = parsed.hostname;
    const hasNonAscii = /[^\x00-\x7F]/.test(raw);
    const normalized = parsed.href;

    const fields = [
      ["Scheme", scheme || "(none)"],
      ["Host (ASCII/Punycode)", host || "(none)"],
      ["Port", parsed.port || "(default stripped)"],
      ["Path", parsed.pathname || "/"],
      ["Query", parsed.search || "(none)"],
      ["Fragment (kept)", parsed.hash || "(none)"]
    ];

    urlParsedGrid.innerHTML = fields
      .map(([k, v]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    urlParsedGrid.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = fields[i][1];
    });

    function setStatus(cls, msg) {
      urlStatus.innerHTML = "";
      const div = document.createElement("div");
      div.className = "status-banner " + cls;
      div.textContent = msg;
      urlStatus.appendChild(div);
    }

    const ownDomains = ["short.ly", "go.acme.com"];
    const privateReason = isPrivateOrBlockedHost(host);

    if (scheme !== "http" && scheme !== "https") {
      setStatus("status-bad", `Rejected (400): Disallowed scheme "${scheme}:". Only http and https are permitted.`);
    } else if (ownDomains.includes(host.toLowerCase())) {
      setStatus("status-bad", `Rejected (422): Self-referential shortener domain "${host}" blocked to prevent redirect loops.`);
    } else if (privateReason) {
      setStatus("status-bad", `Blocked SSRF Risk (422): ${privateReason}. Real backend must also re-check resolved socket IP at connect time.`);
    } else if (hasNonAscii || host.startsWith("xn--")) {
      setStatus("status-warn", `Accepted with Warning: IDN detected (Punycode host: ${host}). Screen against homograph spoofing before display/redirect.`);
    } else {
      setStatus("status-ok", `Accepted (201): Safe scheme, public host, fragment preserved. Stored URL: ${normalized}`);
    }
  }

  if (urlInput && inspectBtn && urlParsedGrid && urlStatus) {
    sampleButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        sampleButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        urlInput.value = btn.dataset.url;
        inspectUrl(urlInput.value);
      });
    });
    inspectBtn.addEventListener("click", () => inspectUrl(urlInput.value));
    urlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") inspectUrl(urlInput.value);
    });
    inspectUrl(urlInput.value);
  }

  // Lab 2: Redirect & Cache-Control Simulator
  let currentCode = "302";
  let currentCache = "edge";
  const statusPills = Array.from(document.querySelectorAll("#statusPills .pill"));
  const cachePills = Array.from(document.querySelectorAll("#cachePills .pill"));
  const redirectOutput = document.getElementById("redirectOutput");

  function renderRedirectSim() {
    if (!redirectOutput) return;
    const isPerm = currentCode === "301" || currentCode === "308";
    const preservesMethod = currentCode === "307" || currentCode === "308";

    let browserCached = false;
    let cdnCached = false;
    let headerText = "";

    if (currentCache === "edge") {
      browserCached = false;
      cdnCached = true;
      headerText = "public, max-age=0, s-maxage=600";
    } else if (currentCache === "nostore") {
      browserCached = false;
      cdnCached = false;
      headerText = "private, no-cache, no-store, must-revalidate";
    } else {
      browserCached = isPerm;
      cdnCached = isPerm;
      headerText = "(omitted)";
    }

    const click2Target = browserCached
      ? "Browser disk cache (origin & CDN bypassed)"
      : cdnCached
      ? "CDN Edge POP (origin bypassed, edge logs click)"
      : "Origin Server (full DB/Redis lookup)";

    const analyticsImpact = browserCached
      ? "Broken: repeat browser clicks never reach CDN or origin"
      : cdnCached
      ? "Intact at Edge: CDN logs clicks and emits async events"
      : "Intact at Origin: every click hits backend";

    const takedownSpeed = browserCached
      ? "Broken: stale browser 301 cache survives deletion"
      : cdnCached
      ? "Fast: purge CDN key or wait s-maxage TTL"
      : "Instant: next request sees 410 Gone immediately";

    const rows = [
      ["HTTP Response", `${currentCode} | Cache-Control: ${headerText}`],
      ["Click #2 Destination", click2Target],
      ["POST -> Redirect Method", preservesMethod ? "Stays POST (body kept)" : "May rewrite POST -> GET"],
      ["Analytics Integrity", analyticsImpact],
      ["Revoke / Takedown", takedownSpeed]
    ];

    redirectOutput.innerHTML = rows
      .map(([k, v]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    redirectOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
  }

  statusPills.forEach((btn) => {
    btn.addEventListener("click", () => {
      statusPills.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentCode = btn.dataset.code;
      renderRedirectSim();
    });
  });
  cachePills.forEach((btn) => {
    btn.addEventListener("click", () => {
      cachePills.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentCache = btn.dataset.cache;
      renderRedirectSim();
    });
  });
  renderRedirectSim();
})();
