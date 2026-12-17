(function () {
  // Theme toggle (persisted in localStorage)
  const root = document.documentElement;
  const themeBtn = document.getElementById("themeToggle");
  const savedTheme = localStorage.getItem("wiki_theme");
  function applyTheme(dark) {
    if (dark) {
      root.setAttribute("data-theme", "dark");
      if (themeBtn) themeBtn.textContent = "Light mode";
    } else {
      root.removeAttribute("data-theme");
      if (themeBtn) themeBtn.textContent = "Dark mode";
    }
  }
  if (savedTheme === "dark") applyTheme(true);
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const isDark = root.getAttribute("data-theme") === "dark";
      localStorage.setItem("wiki_theme", isDark ? "light" : "dark");
      applyTheme(!isDark);
    });
  }

  // Reading progress + active TOC link
  const progressBar = document.getElementById("progressBar");
  const tocLinks = Array.from(document.querySelectorAll(".toc a"))
    .filter((a) => (a.getAttribute("href") || "").startsWith("#"));
  const sections = tocLinks
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter((el) => el && el.id);

  function onScroll() {
    const doc = document.documentElement;
    if (progressBar) {
      const maxScroll = doc.scrollHeight - doc.clientHeight;
      const pct = maxScroll > 0 ? Math.min(100, (window.scrollY / maxScroll) * 100) : 0;
      progressBar.style.width = pct.toFixed(1) + "%";
    }
    let activeId = sections[0] ? sections[0].id : "";
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= 110) activeId = sec.id;
    }
    tocLinks.forEach((a) => {
      a.classList.toggle("active", a.getAttribute("href") === "#" + activeId);
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // TOC filter
  const tocSearch = document.getElementById("tocSearch");
  if (tocSearch) {
    tocSearch.addEventListener("input", () => {
      const q = tocSearch.value.trim().toLowerCase();
      Array.from(document.querySelectorAll(".toc > li")).forEach((li) => {
        const text = li.textContent.toLowerCase();
        li.style.display = !q || text.includes(q) ? "" : "none";
      });
    });
  }

  // Copy buttons on every <pre>
  document.querySelectorAll("pre").forEach((pre) => {
    if (pre.closest(".diagram")) return;
    const btn = document.createElement("button");
    btn.className = "copy-btn";
    btn.type = "button";
    btn.textContent = "Copy";
    btn.addEventListener("click", () => {
      const code = pre.querySelector("code");
      const text = code ? code.textContent : pre.textContent;
      const clipboard = navigator.clipboard && navigator.clipboard.writeText
        ? navigator.clipboard.writeText(text)
        : Promise.reject();
      clipboard.then(
        () => {
          btn.textContent = "Copied";
          setTimeout(() => (btn.textContent = "Copy"), 1200);
        },
        () => {
          btn.textContent = "Copy failed";
          setTimeout(() => (btn.textContent = "Copy"), 1400);
        }
      );
    });
    pre.appendChild(btn);
  });
})();
