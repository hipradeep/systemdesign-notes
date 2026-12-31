(function () {
  // ---------- Lab 1: Key-space capacity calculator ----------
  const ksBase = document.getElementById("ksBase");
  const ksLen = document.getElementById("ksLen");
  const ksLenVal = document.getElementById("ksLenVal");
  const ksOutput = document.getElementById("ksOutput");
  const ksStatus = document.getElementById("ksStatus");

  const baseAlphabets = {
    "62": "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    "58": "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz",
    "64": "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
  };

  function fmtBig(n) {
    if (!isFinite(n)) return "∞";
    if (n < 1000) return n.toString();
    const units = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp"];
    let i = 0;
    let v = n;
    while (v >= 1000 && i < units.length - 1) {
      v /= 1000;
      i++;
    }
    return (v >= 100 ? v.toFixed(1) : v >= 10 ? v.toFixed(2) : v.toFixed(2)) + " " + units[i];
  }

  function renderKeySpace() {
    if (!ksBase || !ksLen || !ksOutput) return;
    const b = Number(ksBase.value);
    const len = Number(ksLen.value);
    if (ksLenVal) ksLenVal.textContent = len + " chars";
    const space = Math.pow(b, len);
    // Collision probability at 1 billion allocated IDs
    const n = 1e9;
    const p = 1 - Math.exp(-(n * n) / (2 * Math.max(space, 1)));
    const perDay = Math.floor(space / 1e9); // days of 1B IDs/day runway

    const rows = [
      ["Alphabet", b + " symbols"],
      ["Code length", len],
      ["Total keys", fmtBig(space) + "  (" + space.toExponential(3) + ")"],
      ["Collision @ 1B IDs", (p * 100).toExponential(2) + " %"],
      ["Years @ 1B IDs/day", fmtBig(perDay / 365) + " years"]
    ];

    ksOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    ksOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });

    if (ksStatus) {
      let cls = "status-ok";
      let msg = "Healthy headroom: key space is far above expected lifetime allocation.";
      if (space < 1e9) {
        cls = "status-bad";
        msg = "Exhaustion risk: fewer than 1 billion keys. Increase length or alphabet.";
      } else if (space < 1e12) {
        cls = "status-warn";
        msg = "Limited headroom: plan code-length migration or multi-character rotation before launch.";
      }
      ksStatus.innerHTML = `<div class="status-banner ${cls}">${msg} Current space: ${fmtBig(space)} keys.</div>`;
    }
  }

  if (ksBase && ksLen) {
    ksBase.addEventListener("change", renderKeySpace);
    ksLen.addEventListener("input", renderKeySpace);
    renderKeySpace();
  }

  // ---------- Lab 2: Birthday collision probability ----------
  const bcSpaceInput = document.getElementById("bcSpace");
  const bcCount = document.getElementById("bcCount");
  const bcCountVal = document.getElementById("bcCountVal");
  const bcOutput = document.getElementById("bcOutput");
  const bcStatus = document.getElementById("bcStatus");

  function parseApprox(s) {
    const v = Number(String(s).replace(/[^0-9.eE+-]/g, ""));
    return isFinite(v) && v > 0 ? v : 62 ** 6;
  }

  function renderBirthday() {
    if (!bcSpaceInput || !bcCount || !bcOutput) return;
    const N = parseApprox(bcSpaceInput.value);
    const n = Math.pow(10, Number(bcCount.value));
    if (bcCountVal) bcCountVal.textContent = "10^" + bcCount.value + " (" + fmtBig(n) + ")";
    const p = 1 - Math.exp(-(n * n) / (2 * N));
    const n50 = Math.sqrt(2 * N * Math.LN2);
    const n1 = Math.sqrt(2 * N * Math.log(1 / 0.99));
    const rows = [
      ["Key space N", fmtBig(N) + " (" + N.toExponential(2) + ")"],
      ["Allocated IDs n", fmtBig(n) + " (" + n.toExponential(2) + ")"],
      ["Collision prob p", (p <= 0.9999 ? p : 0.9999).toExponential(2) + "  (" + (p * 100).toFixed(4) + "%)"],
      ["n for 1% collision", fmtBig(Math.sqrt(2 * N * 0.01005))],
      ["n for 50% collision", fmtBig(n50)],
      ["Expected duplicates", fmtBig((n * n) / (2 * N))]
    ];
    bcOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    bcOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
    if (bcStatus) {
      let cls = "status-ok";
      let msg = "Collision risk is negligible for this batch size.";
      if (p >= 0.01) {
        cls = "status-bad";
        msg = "Unacceptable: ≥1% batch collision probability. Add entropy (length or salt) or enforce retry on unique violation.";
      } else if (p >= 0.0001) {
        cls = "status-warn";
        msg = "Non-trivial risk: at least one duplicate is plausible. Keep a unique index plus deterministic retry loop.";
      }
      bcStatus.innerHTML = `<div class="status-banner ${cls}">${msg}</div>`;
    }
  }

  if (bcSpaceInput && bcCount) {
    bcSpaceInput.addEventListener("input", renderBirthday);
    bcCount.addEventListener("input", renderBirthday);
    renderBirthday();
  }

  // ---------- Lab 3: Feistel + Base62 obfuscation ----------
  const fInput = document.getElementById("fInput");
  const fEncodeBtn = document.getElementById("fEncodeBtn");
  const fDecodeBtn = document.getElementById("fDecodeBtn");
  const fOutput = document.getElementById("fOutput");
  const fStatus = document.getElementById("fStatus");

  const ALPHABET = baseAlphabets["62"];
  const KEYS = [0x3f5a, 0x91c2, 0x2e77, 0xb4d1];

  function roundFn(r, k) {
    let x = (Math.imul(r, 0x9e3779b1) + k) >>> 0;
    x = (x ^ (x >>> 13)) >>> 0;
    return x & 0xffff;
  }

  function feistelEncrypt(id) {
    let L = (id >>> 16) & 0xffff;
    let R = id & 0xffff;
    for (let i = 0; i < KEYS.length; i++) {
      const nextL = R;
      const nextR = (L ^ roundFn(R, KEYS[i])) & 0xffff;
      L = nextL;
      R = nextR;
    }
    return ((L << 16) | R) >>> 0;
  }

  function feistelDecrypt(value) {
    let L = (value >>> 16) & 0xffff;
    let R = value & 0xffff;
    for (let i = KEYS.length - 1; i >= 0; i--) {
      const prevR = L;
      const prevL = (R ^ roundFn(L, KEYS[i])) & 0xffff;
      L = prevL;
      R = prevR;
    }
    return ((L << 16) | R) >>> 0;
  }

  function toBase62(value, len) {
    let out = "";
    let v = value >>> 0;
    while (out.length < len) {
      out = ALPHABET[v % 62] + out;
      v = Math.floor(v / 62);
    }
    return out;
  }

  function fromBase62(str) {
    let v = 0;
    for (const ch of str.trim()) {
      const idx = ALPHABET.indexOf(ch);
      if (idx === -1) return NaN;
      v = v * 62 + idx;
    }
    return v >>> 0;
  }

  function renderFeistel(mode) {
    if (!fInput || !fOutput) return;
    const raw = fInput.value.trim();
    if (mode === "encode") {
      const id = parseInt(raw, 10);
      if (!Number.isFinite(id) || id < 0 || id > 0xffffffff) {
        setFStatus("status-bad", "Enter an integer ID between 0 and 4,294,967,295 (32-bit).");
        return;
      }
      const enc = feistelEncrypt(id);
      const code = toBase62(enc, 6);
      const rows = [
        ["Input ID (sequence)", String(id)],
        ["Feistel output (32-bit)", String(enc)],
        ["Base62 short code", code],
        ["Round-trip decode", String(feistelDecrypt(enc))]
      ];
      fillFOutput(rows);
      setFStatus("status-ok", "Encrypted: sequential ID " + id + " → code " + code + ". Decode recovers " + feistelDecrypt(enc) + ".");
    } else {
      const value = fromBase62(raw);
      if (Number.isNaN(value)) {
        setFStatus("status-bad", "Invalid Base62 code. Use characters from the standard 62-symbol alphabet.");
        return;
      }
      const dec = feistelDecrypt(value);
      const rows = [
        ["Short code", raw],
        ["Parsed Base62 value", String(value)],
        ["Feistel decrypt (ID)", String(dec)],
        ["Re-encoded code", toBase62(feistelEncrypt(dec), 6)]
      ];
      fillFOutput(rows);
      setFStatus("status-ok", "Decrypted: code " + raw + " → ID " + dec + ".");
    }
  }

  function fillFOutput(rows) {
    fOutput.innerHTML = rows
      .map(([k]) => `<div class="kv-box"><div class="kv-label">${k}</div><div class="kv-val"></div></div>`)
      .join("");
    fOutput.querySelectorAll(".kv-val").forEach((el, i) => {
      el.textContent = rows[i][1];
    });
  }

  function setFStatus(cls, msg) {
    if (fStatus) fStatus.innerHTML = `<div class="status-banner ${cls}">${msg}</div>`;
  }

  if (fInput && fEncodeBtn && fDecodeBtn) {
    fEncodeBtn.addEventListener("click", () => renderFeistel("encode"));
    fDecodeBtn.addEventListener("click", () => renderFeistel("decode"));
    fInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") renderFeistel("encode");
    });
    renderFeistel("encode");
  }
})();
