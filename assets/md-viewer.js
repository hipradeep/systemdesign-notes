(function () {
  const FILES = {
    "spotify_design.md": { title: "Spotify — System Design Notes", path: "spotify/spotify_design.md" },
    "irctc_design.md": { title: "IRCTC — System Design Notes", path: "irctc/irctc_design.md" },
    "blinkit_zepto_design.md": { title: "Blinkit / Zepto — Quick Commerce Design", path: "blinkit-zepto/blinkit_zepto_design.md" },
    "url-shortener/url_shortener_learning_plan.md": {
      title: "URL Shortener — Deep Learning Plan",
      path: "url-shortener/url_shortener_learning_plan.md"
    }
  };

  const iframe = document.getElementById("mdFrame");
  const statusEl = document.getElementById("mdStatus");
  const currentEl = document.getElementById("mdCurrent");
  const links = Array.from(document.querySelectorAll("[data-md-file]"));
  const fileInput = document.getElementById("mdOpenFile");

  let currentEntry = null;
  let lastMd = null;
  let currentBase = null;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  // ---------- Inline markdown ----------
  function inline(text) {
    const codeSpans = [];
    let s = text.replace(/`([^`]+)`/g, (m, code) => {
      codeSpans.push(code);
      return "\u0000CODE" + (codeSpans.length - 1) + "\u0000";
    });

    s = escapeHtml(s);

    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<img alt="$1" src="$2">');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");

    s = s.replace(/\u0000CODE(\d+)\u0000/g, (m, idx) => {
      return "<code>" + escapeHtml(codeSpans[Number(idx)]) + "</code>";
    });

    return s;
  }

  // ---------- Block markdown ----------
  function splitRow(row) {
    let r = row.trim();
    if (r.startsWith("|")) r = r.slice(1);
    if (r.endsWith("|")) r = r.slice(0, -1);
    return r.split("|").map((c) => c.trim());
  }

  function isTableSep(line) {
    const t = line.trim();
    if (!t.includes("-") || !t.includes("|")) return false;
    return /^\|?[\s:|-]+\|?$/.test(t) && t.split("|").length >= 2;
  }

  function renderList(lines, start) {
    let html = "";
    const stack = [];
    let i = start;

    function closeTop() {
      const s = stack.pop();
      if (s.liOpen) html += "</li>";
      html += "</" + s.tag + ">";
    }

    function openList(indent, tag) {
      html += "<" + tag + ">";
      stack.push({ indent, tag, liOpen: false });
    }

    while (i < lines.length) {
      const line = lines[i];
      if (/^\s*$/.test(line)) break;

      const m = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (!m) {
        if (stack.length && /^\s+/.test(line)) {
          const top = stack[stack.length - 1];
          if (top.liOpen) html += " " + inline(line.trim());
          i++;
          continue;
        }
        break;
      }

      const indent = m[1].replace(/\t/g, "  ").length;
      const ordered = /^\d/.test(m[2]);
      const tag = ordered ? "ol" : "ul";
      const text = m[3];

      if (!stack.length) {
        openList(indent, tag);
      } else {
        let top = stack[stack.length - 1];
        if (indent > top.indent) {
          openList(indent, tag);
        } else {
          while (stack.length && indent < stack[stack.length - 1].indent) closeTop();
          top = stack[stack.length - 1];
          if (!top) {
            openList(indent, tag);
          } else if (tag !== top.tag) {
            closeTop();
            openList(indent, tag);
          } else if (top.liOpen) {
            html += "</li>";
            top.liOpen = false;
          }
        }
      }

      stack[stack.length - 1].liOpen = true;
      html += "<li>" + inline(text);
      i++;
    }

    while (stack.length) closeTop();
    return { html, next: i };
  }

  function renderBlocks(lines) {
    let out = "";
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }

      const fence = line.match(/^\s*```(\S*)\s*$/);
      if (fence) {
        const lang = fence[1] || "";
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        out += "<pre><code" + (lang ? ' class="language-' + escapeHtml(lang) + '"' : "") + ">" +
          escapeHtml(buf.join("\n")) + "</code></pre>";
        continue;
      }

      const heading = line.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (heading) {
        const lvl = heading[1].length;
        out += "<h" + lvl + ">" + inline(heading[2]) + "</h" + lvl + ">";
        i++;
        continue;
      }

      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        out += "<hr>";
        i++;
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const header = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        let table = '<div class="table-wrap"><table><thead><tr>' +
          header.map((c) => "<th>" + inline(c) + "</th>").join("") +
          "</tr></thead><tbody>";
        for (const row of rows) {
          table += "<tr>" + header.map((_, idx) => "<td>" + inline(row[idx] || "") + "</td>").join("") + "</tr>";
        }
        table += "</tbody></table></div>";
        out += table;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        out += "<blockquote>" + renderBlocks(buf) + "</blockquote>";
        continue;
      }

      if (/^(\s*)([-*+]|\d+\.)\s+/.test(line)) {
        const res = renderList(lines, i);
        out += res.html;
        i = res.next;
        continue;
      }

      const para = [];
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^\s*#{1,6}\s+/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^(\s*)([-*+]|\d+\.)\s+/.test(lines[i]) &&
        !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i]) &&
        !(lines[i].includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        para.push(inline(lines[i].trim()));
        i++;
      }

      if (para.length) {
        out += "<p>" + para.join(" ") + "</p>";
      } else {
        i++;
      }
    }

    return out;
  }

  // ---------- iframe document ----------
  function buildFrameHtml(md, theme, baseUrl) {
    const bodyHtml = renderBlocks(md.replace(/\r\n/g, "\n").split("\n"));
    const dark = theme === "dark";
    const css = `
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body {
        padding: 28px 34px 64px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        font-size: 15px;
        line-height: 1.68;
        color: #1e293b;
        background: #ffffff;
      }
      body.dark { color: #e2e8f0; background: #0b1120; }
      .md-body { max-width: 900px; margin: 0 auto; }
      h1, h2 { font-family: Georgia, "Times New Roman", serif; line-height: 1.3; }
      h1 { font-size: 1.95rem; margin: 0 0 14px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
      h2 { font-size: 1.45rem; margin: 32px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #e2e8f0; }
      h3 { font-size: 1.15rem; margin: 22px 0 8px; }
      h4 { font-size: 1rem; margin: 16px 0 6px; color: #475569; }
      body.dark h1, body.dark h2 { border-color: #1e293b; }
      body.dark h4 { color: #cbd5e1; }
      p { margin: 0 0 12px; }
      ul, ol { margin: 0 0 14px; padding-left: 24px; }
      li { margin: 4px 0; }
      a { color: #2563eb; text-decoration: none; }
      a:hover { text-decoration: underline; }
      body.dark a { color: #60a5fa; }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.87em;
        background: #f1f5f9;
        border: 1px solid #e2e8f0;
        border-radius: 4px;
        padding: 1.5px 5px;
      }
      body.dark code { background: #1e293b; border-color: #334155; }
      pre {
        background: #0f172a;
        color: #e2e8f0;
        border: 1px solid #1e293b;
        border-radius: 8px;
        padding: 13px 15px;
        overflow-x: auto;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 13px;
        line-height: 1.55;
        margin: 12px 0 18px;
      }
      pre code { background: transparent; border: none; padding: 0; color: inherit; font-size: inherit; }
      blockquote {
        margin: 12px 0;
        padding: 6px 14px;
        border-left: 3px solid #3b82f6;
        background: #f8fafc;
        color: #475569;
      }
      body.dark blockquote { background: #111827; color: #cbd5e1; }
      hr { border: none; border-top: 1px solid #e2e8f0; margin: 26px 0; }
      body.dark hr { border-color: #1e293b; }
      .table-wrap { overflow-x: auto; margin: 14px 0 20px; }
      table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
      th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; font-weight: 600; }
      tr:nth-child(even) td { background: #f8fafc; }
      body.dark th, body.dark td { border-color: #1e293b; }
      body.dark th { background: #1e293b; }
      body.dark tr:nth-child(even) td { background: #111827; }
      img { max-width: 100%; height: auto; }
    `;
    const baseTag = baseUrl ? '<base href="' + escapeHtml(baseUrl) + '">' : "";
    return "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" + baseTag +
      "<style>" + css + "</style></head><body" + (dark ? ' class="dark"' : "") +
      "><article class=\"md-body\">" + bodyHtml + "</article></body></html>";
  }

  function setStatus(kind, msg) {
    if (!statusEl) return;
    statusEl.innerHTML = "";
    const div = document.createElement("div");
    div.className = "status-banner " + kind;
    div.textContent = msg;
    statusEl.appendChild(div);
  }

  function renderCurrent() {
    if (!iframe || lastMd === null) return;
    const theme = document.documentElement.getAttribute("data-theme") || "light";
    iframe.removeAttribute("src");
    iframe.srcdoc = buildFrameHtml(lastMd, theme, currentBase);
  }

  function updateActive(key) {
    links.forEach((a) => {
      a.classList.toggle("active", a.dataset.mdFile === key);
    });
  }

  function keyFromLocation() {
    const q = new URLSearchParams(location.search).get("file");
    return q && FILES[q] ? q : Object.keys(FILES)[0];
  }

  async function loadEntry(key) {
    const entry = FILES[key] || FILES[Object.keys(FILES)[0]];
    currentEntry = entry;
    updateActive(key);
    if (currentEl) {
      currentEl.innerHTML = "Viewing: <strong>" + escapeHtml(entry.title) + "</strong> · " +
        "<code>" + escapeHtml(entry.path) + "</code>";
    }
    setStatus("status-warn", "Loading markdown...");

    const resolved = new URL(entry.path, location.href);
    try {
      const res = await fetch(resolved.href, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      lastMd = await res.text();
      currentBase = new URL(".", resolved).href;
      renderCurrent();
      setStatus("status-ok", "Rendered " + entry.path + " in the iframe preview.");
    } catch (err) {
      lastMd = null;
      if (iframe) {
        iframe.removeAttribute("srcdoc");
        iframe.src = entry.path;
      }
      setStatus(
        "status-warn",
        "Couldn't fetch the markdown automatically (browsers block fetch on file://). " +
        "Showing the raw file in the iframe instead. Use \"Open .md file\" to render a local copy, " +
        "or serve this folder over http://localhost for formatted rendering."
      );
    }
  }

  links.forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const key = a.dataset.mdFile;
      history.pushState({}, "", a.getAttribute("href"));
      loadEntry(key);
    });
  });

  window.addEventListener("popstate", () => loadEntry(keyFromLocation()));

  if (fileInput) {
    fileInput.addEventListener("change", () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      file.text().then((txt) => {
        currentEntry = { title: file.name, path: file.name };
        currentBase = null;
        lastMd = txt;
        if (currentEl) {
          currentEl.innerHTML = "Viewing local file: <strong>" + escapeHtml(file.name) + "</strong>";
        }
        renderCurrent();
        setStatus("status-ok", "Rendered local file " + file.name + " in the iframe preview.");
      });
      fileInput.value = "";
    });
  }

  new MutationObserver(() => {
    if (lastMd !== null) renderCurrent();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  if (iframe) loadEntry(keyFromLocation());
})();
