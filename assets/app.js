(function () {
  // Theme toggle (persisted in localStorage)
  const root = document.documentElement;
  const themeBtn = document.getElementById("themeToggle");
  const savedTheme = localStorage.getItem("wiki_theme");
  const SUN_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const MOON_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

  function applyTheme(dark) {
    if (dark) {
      root.setAttribute("data-theme", "dark");
      if (themeBtn) {
        themeBtn.innerHTML = SUN_ICON;
        themeBtn.setAttribute("aria-label", "Switch to light mode");
        themeBtn.setAttribute("title", "Switch to light mode");
      }
    } else {
      root.removeAttribute("data-theme");
      if (themeBtn) {
        themeBtn.innerHTML = MOON_ICON;
        themeBtn.setAttribute("aria-label", "Switch to dark mode");
        themeBtn.setAttribute("title", "Switch to dark mode");
      }
    }
  }
  applyTheme(savedTheme === "dark");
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

// Sidebar toggle button
(function () {
  var layout = document.querySelector(".layout");
  var sidebar = document.querySelector(".sidebar");
  var sidebarBox = document.querySelector(".sidebar-box");
  var actions = document.querySelector(".topbar-actions");
  if (!layout || !sidebar || !sidebarBox || !actions) return;

  sidebarBox.style.position = "relative";

  var hideBtn = document.createElement("button");
  hideBtn.type = "button";
  hideBtn.className = "btn";
  hideBtn.id = "sidebarHideBtn";
  hideBtn.title = "Hide sidebar";
  hideBtn.textContent = "«";
  hideBtn.style.cssText = "position:absolute;top:8px;right:8px;padding:2px 8px;font-size:0.85rem;line-height:1.2;";
  sidebarBox.appendChild(hideBtn);

  var showBtn = document.createElement("button");
  showBtn.type = "button";
  showBtn.className = "btn";
  showBtn.id = "sidebarShowBtn";
  showBtn.title = "Show sidebar";
  showBtn.textContent = "»";
  showBtn.style.cssText = "position:fixed;left:12px;top:72px;z-index:50;padding:4px 10px;font-size:0.95rem;box-shadow:0 2px 8px rgba(0,0,0,0.12);";
  document.body.appendChild(showBtn);

  function applyState(hidden) {
    layout.classList.toggle("sidebar-hidden", hidden);
    showBtn.style.display = hidden ? "" : "none";
  }

  var saved = localStorage.getItem("sdnotes_sidebar_hidden") === "1";
  applyState(saved);

  hideBtn.addEventListener("click", function () {
    localStorage.setItem("sdnotes_sidebar_hidden", "1");
    applyState(true);
  });

  showBtn.addEventListener("click", function () {
    localStorage.setItem("sdnotes_sidebar_hidden", "0");
    applyState(false);
  });
})();

// Centered z-index image lightbox for diagram images
(function () {
  var lightbox = document.createElement("div");
  lightbox.className = "img-lightbox";
  lightbox.id = "imgLightbox";
  lightbox.setAttribute("aria-hidden", "true");
  lightbox.innerHTML =
    '<div class="img-lightbox-inner">' +
      '<button type="button" class="img-lightbox-close" aria-label="Close image">Close &times;</button>' +
      '<img src="" alt="" />' +
    '</div>';
  document.body.appendChild(lightbox);

  var lbImg = lightbox.querySelector("img");
  var closeBtn = lightbox.querySelector(".img-lightbox-close");

  function openLightbox(src, alt) {
    lbImg.src = src;
    lbImg.alt = alt || "";
    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    lightbox.classList.remove("open");
    lightbox.setAttribute("aria-hidden", "true");
  }

  document.addEventListener("click", function (e) {
    var img = e.target.closest(".diagram img");
    if (img) {
      openLightbox(img.currentSrc || img.src, img.alt);
    }
  });

  closeBtn.addEventListener("click", closeLightbox);
  lbImg.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", function (e) {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && lightbox.classList.contains("open")) {
      closeLightbox();
    }
  });
})();

// Fixed-position floating popover for .term-popover (avoids table-wrap clipping)
(function () {
  var pop = document.createElement("div");
  pop.className = "floating-popover";
  pop.id = "floatingPopover";
  pop.setAttribute("role", "tooltip");
  document.body.appendChild(pop);

  var activeTrigger = null;

  function showPopover(trigger) {
    var box = trigger.querySelector(".term-popover-box");
    if (!box) return;
    activeTrigger = trigger;
    pop.innerHTML = box.innerHTML;
    pop.classList.add("open");

    var rect = trigger.getBoundingClientRect();
    var popRect = pop.getBoundingClientRect();
    var left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - popRect.width - 12));

    var top = rect.bottom + 8;
    if (top + popRect.height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popRect.height - 8);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }

  function hidePopover() {
    activeTrigger = null;
    pop.classList.remove("open");
  }

  document.addEventListener("mouseover", function (e) {
    var t = e.target.closest(".term-popover");
    if (t) showPopover(t);
  });
  document.addEventListener("mouseout", function (e) {
    var t = e.target.closest(".term-popover");
    if (t && (!e.relatedTarget || !t.contains(e.relatedTarget))) {
      hidePopover();
    }
  });
  document.addEventListener("focusin", function (e) {
    var t = e.target.closest(".term-popover");
    if (t) showPopover(t);
  });
  document.addEventListener("focusout", function (e) {
    var t = e.target.closest(".term-popover");
    if (t && (!e.relatedTarget || !t.contains(e.relatedTarget))) {
      hidePopover();
    }
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest(".term-popover");
    if (t) {
      if (activeTrigger === t && pop.classList.contains("open")) {
        hidePopover();
      } else {
        showPopover(t);
      }
    } else if (!e.target.closest("#floatingPopover")) {
      hidePopover();
    }
  });
  window.addEventListener("scroll", hidePopover, { passive: true });
})();
