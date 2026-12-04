/* shell.js — shared app chrome for every page (v3 mobile makeover).
 * 1) Loads theme.css and injects the chrome styles.
 * 2) Adds a slim app bar at the top of the page (scrolls away, so it never covers a page's own popups or sticky bars): logo + Home on the left, page name, and an "Apps" button.
 * 3) "Apps" opens a bottom sheet with every tool as a tap-friendly icon grid, plus Lock
 *    and the "Update available" action.
 * Non-destructive: only ADDS elements; never rewrites a page's markup or logic.
 */
(function () {
  "use strict";
  if (window.__shellLoaded) return;
  window.__shellLoaded = true;

  var FILE = (location.pathname.split("/").pop() || "home.html").toLowerCase();
  var APP_VERSION = 205; // keep in sync with version.json

  // Simple line icons (24x24, stroke = currentColor)
  var I = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
    crypto: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8h4a2 2 0 0 1 0 4h-4m0 0h4.5a2 2 0 0 1 0 4H9.5zM9.5 8v8M11 6v2m0 8v2"/>',
    signals: '<path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/>',
    salary: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    debt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    cards: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
    bills: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    budget: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
    networth: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    receivables: '<path d="M12 20V8"/><path d="m7 13 5-5 5 5"/><path d="M5 4h14"/>',
    soa: '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 13h7M9 17h5"/>',
    windfall: '<path d="M12 3l2.5 5.5L20 9.5l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-1z"/>',
    itinerary: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    fittrack: '<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    apps: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>'
  };
  function svg(name, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[name] || "") + "</svg>";
  }

  // Grouped so the sheet reads simply: money first, then plans, then life.
  var GROUPS = [
    { name: "Money", items: [
      { href: "index.html", label: "Crypto", full: "Crypto Tracker", ico: "crypto", c: "#f7b955" },
      { href: "signals.html", label: "Signals", full: "Market Signals", ico: "signals", c: "#5ccfe6" },
      { href: "salary.html", label: "Salary", full: "Salary", ico: "salary", c: "#3ad29f" },
      { href: "debt.html", label: "Debt", full: "Debt Tracker", ico: "debt", c: "#ff6f7d" },
      { href: "cards.html", label: "Cards", full: "Card Tracker", ico: "cards", c: "#a3adff" },
      { href: "bills.html", label: "Bills", full: "Bills", ico: "bills", c: "#ffb35c" },
      { href: "budget.html", label: "Budget", full: "Budget", ico: "budget", c: "#c792ff" },
      { href: "networth.html", label: "Net Worth", full: "Net Worth", ico: "networth", c: "#3ad29f" }
    ]},
    { name: "Records", items: [
      { href: "receivables.html", label: "Receivables", full: "Receivables", ico: "receivables", c: "#5ccfe6" },
      { href: "soa.html", label: "SOA", full: "Statement of Account", ico: "soa", c: "#a3adff" },
      { href: "windfall.html", label: "Windfall", full: "Windfall Planner", ico: "windfall", c: "#f7b955" }
    ]},
    { name: "Life", items: [
      { href: "itinerary.html", label: "Itinerary", full: "Itinerary", ico: "itinerary", c: "#ff8fb1" },
      { href: "kanban.html", label: "Kanban", full: "Kanban", ico: "kanban", c: "#7d8bff" },
      { href: "fittrack.html", label: "FitTrack", full: "FitTrack AI", ico: "fittrack", c: "#3ad29f" }
    ]}
  ];
  window.__shellTools = GROUPS; // home.html reuses these for its tool grid
  window.__shellIcon = svg;

  function currentName() {
    if (FILE === "home.html" || FILE === "") return "Home";
    for (var g = 0; g < GROUPS.length; g++) for (var i = 0; i < GROUPS[g].items.length; i++)
      if (GROUPS[g].items[i].href === FILE) return GROUPS[g].items[i].full;
    return "";
  }

  var css =
    "#shAppbar{position:absolute;top:0;left:0;right:0;z-index:80;padding-top:env(safe-area-inset-top);" +
      "background:rgba(11,12,16,.78);-webkit-backdrop-filter:saturate(160%) blur(16px);backdrop-filter:saturate(160%) blur(16px);" +
      "border-bottom:1px solid rgba(255,255,255,.06);font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;}" +
    "#shAppbar .sh-in{max-width:1200px;margin:0 auto;height:56px;display:flex;align-items:center;gap:10px;padding:0 12px;}" +
    "#shAppbar .sh-home{display:flex;align-items:center;gap:10px;text-decoration:none;color:#eef0f6;min-width:0;flex:1;}" +
    "#shAppbar .sh-logo{flex:0 0 34px;width:34px;height:34px;border-radius:11px;background:linear-gradient(135deg,#7d8bff,#5ccfe6);" +
      "display:flex;align-items:center;justify-content:center;font-weight:800;color:#071019;font-size:16px;box-shadow:0 4px 14px rgba(93,140,240,.35);}" +
    "#shAppbar .sh-txt{display:flex;flex-direction:column;min-width:0;line-height:1.15;}" +
    "#shAppbar .sh-kicker{font-size:11px;color:#8c92a6;letter-spacing:.3px;}" +
    "#shAppbar .sh-page{font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
    "#shAppbar .sh-btn{flex:0 0 auto;height:40px;min-width:40px;border-radius:12px;border:1px solid #252935;background:#15171e;color:#eef0f6;" +
      "display:flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;position:relative;}" +
    "#shAppbar .sh-btn:active{transform:scale(.96);}" +
    "#shAppbar .sh-dot{position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:#5ccfe6;box-shadow:0 0 0 2px #15171e;display:none;}" +
    "#shAppbar.has-update .sh-dot{display:block;}" +
    "body.locked #shAppbar,body.locked #shSheet,body.locked #shScrim{display:none !important;}" +
    "#shScrim{position:fixed;inset:0;z-index:9001;background:rgba(3,4,8,.6);opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
    "#shScrim.open{opacity:1;pointer-events:auto;}" +
    "#shSheet{position:fixed;left:0;right:0;bottom:0;z-index:9002;max-width:560px;margin:0 auto;max-height:86vh;overflow-y:auto;" +
      "background:#13151b;border:1px solid #252935;border-bottom:none;border-radius:24px 24px 0 0;" +
      "padding:8px 16px calc(18px + env(safe-area-inset-bottom));transform:translateY(105%);visibility:hidden;transition:transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s linear .26s;" +
      "font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#eef0f6;}" +
    "#shSheet.open{transform:translateY(0);visibility:visible;transition:transform .26s cubic-bezier(.2,.8,.2,1);box-shadow:0 -20px 60px rgba(0,0,0,.5);}" +
    "#shSheet .sh-grab{width:40px;height:5px;border-radius:3px;background:#2d3240;margin:4px auto 12px;}" +
    "#shSheet .sh-head{display:flex;align-items:center;justify-content:space-between;margin:0 2px 6px;}" +
    "#shSheet .sh-h{font-size:18px;font-weight:800;}" +
    "#shSheet .sh-x{background:#1c1f28;border:1px solid #252935;color:#8c92a6;width:34px;height:34px;border-radius:50%;font-size:18px;line-height:1;cursor:pointer;}" +
    "#shSheet .sh-grp{color:#8c92a6;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.7px;margin:16px 4px 8px;}" +
    "#shSheet .sh-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}" +
    "#shSheet a.sh-tool{display:flex;flex-direction:column;align-items:center;gap:7px;padding:10px 2px;border-radius:16px;text-decoration:none;color:#d9dce6;font-size:12px;font-weight:600;text-align:center;}" +
    "#shSheet a.sh-tool:active{background:#1c1f28;}" +
    "#shSheet a.sh-tool.active{background:rgba(125,139,255,.12);box-shadow:inset 0 0 0 1px rgba(125,139,255,.35);color:#fff;}" +
    "#shSheet .sh-ic{width:48px;height:48px;border-radius:15px;display:flex;align-items:center;justify-content:center;}" +
    "#shSheet .sh-foot{display:flex;gap:8px;margin-top:18px;}" +
    "#shSheet .sh-act{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;height:48px;border-radius:14px;border:1px solid #252935;background:#1c1f28;color:#eef0f6;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;}" +
    "#shSheet .sh-upd{display:none;background:linear-gradient(135deg,#7d8bff,#5ccfe6);color:#071019;border:none;}" +
    "#shSheet .sh-ver{text-align:center;color:#5d6274;font-size:11px;margin-top:12px;}" +
    "@media (min-width:821px){#shSheet{bottom:auto;top:72px;border-radius:24px;border-bottom:1px solid #252935;transform:translateY(-12px);opacity:0;pointer-events:none;transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s;}" +
      "#shSheet.open{transform:none;opacity:1;pointer-events:auto;transition:opacity .18s ease,transform .18s ease;}#shSheet .sh-grab{display:none;}}" +
    /* Legacy chrome replaced by the app bar */
    "#updateBanner{display:none !important;}";

  function injectTheme() {
    if (!document.querySelector('link[href="theme.css"]')) {
      var link = document.createElement("link");
      link.rel = "stylesheet"; link.href = "theme.css";
      document.head.appendChild(link);
    }
    var s = document.createElement("style");
    s.id = "shellTheme"; s.textContent = css;
    document.head.appendChild(s);
  }

  var bar, sheet, scrim;
  function openSheet() { sheet.classList.add("open"); scrim.classList.add("open"); sheet.setAttribute("aria-hidden", "false"); }
  function closeSheet() { sheet.classList.remove("open"); scrim.classList.remove("open"); sheet.setAttribute("aria-hidden", "true"); }

  function build() {
    document.documentElement.setAttribute("data-page", currentName());
    bar = document.createElement("header");
    bar.id = "shAppbar";
    bar.innerHTML = '<div class="sh-in">' +
      '<a class="sh-home" href="home.html" aria-label="Home"><div class="sh-logo">D</div>' +
        '<div class="sh-txt"><span class="sh-page">My Dashboard</span></div></a>' +
      '<button class="sh-btn" id="shAppsBtn" aria-label="All tools">' + svg("apps", 20) + '<span>Apps</span><i class="sh-dot"></i></button>' +
    '</div>';
    document.body.appendChild(bar);

    scrim = document.createElement("div");
    scrim.id = "shScrim";
    document.body.appendChild(scrim);

    var h = '<div class="sh-grab"></div><div class="sh-head"><div class="sh-h">All tools</div><button class="sh-x" id="shClose" aria-label="Close">&#215;</button></div>';
    GROUPS.forEach(function (g) {
      h += '<div class="sh-grp">' + g.name + '</div><div class="sh-grid">';
      g.items.forEach(function (t) {
        h += '<a class="sh-tool' + (t.href === FILE ? " active" : "") + '" href="' + t.href + '">' +
          '<span class="sh-ic" style="color:' + t.c + ';background:' + t.c + '1f;">' + svg(t.ico, 24) + '</span>' + t.label + '</a>';
      });
      h += '</div>';
    });
    h += '<div class="sh-foot">' +
      '<a class="sh-act" href="home.html">' + svg("home", 18) + 'Home</a>' +
      '<button class="sh-act" id="shLock">' + svg("lock", 18) + 'Lock</button></div>' +
      '<div class="sh-foot"><button class="sh-act sh-upd" id="shUpdate">Update available</button></div>' +
      '<div class="sh-ver">v' + APP_VERSION + '</div>';
    sheet = document.createElement("nav");
    sheet.id = "shSheet";
    sheet.setAttribute("aria-hidden", "true");
    sheet.innerHTML = h;
    document.body.appendChild(sheet);

    document.getElementById("shAppsBtn").onclick = function () { sheet.classList.contains("open") ? closeSheet() : openSheet(); };
    scrim.onclick = closeSheet;
    document.getElementById("shClose").onclick = closeSheet;
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    document.getElementById("shLock").onclick = function () { try { sessionStorage.removeItem("ctUnlocked"); } catch (x) {} location.reload(); };

    // Swipe the sheet down to close
    var y0 = null;
    sheet.addEventListener("touchstart", function (e) { y0 = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    sheet.addEventListener("touchmove", function (e) {
      if (y0 == null) return; var dy = e.touches[0].clientY - y0;
      if (dy > 0) { sheet.style.transition = "none"; sheet.style.transform = "translateY(" + dy + "px)"; }
    }, { passive: true });
    sheet.addEventListener("touchend", function (e) {
      if (y0 == null) return; var dy = e.changedTouches[0].clientY - y0; y0 = null;
      sheet.style.transition = ""; sheet.style.transform = "";
      if (dy > 90) closeSheet();
    });
  }

  // ---- Update check: a dot on the Apps button + an action inside the sheet ----
  function checkUpdate() {
    fetch("version.json?ts=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || typeof j.version !== "number" || j.version <= APP_VERSION) return;
        var u = document.getElementById("shUpdate");
        if (!u) return;
        bar.classList.add("has-update");
        u.style.display = "flex";
        u.textContent = "Update available (v" + j.version + ") — tap to refresh";
        u.onclick = function () {
          u.textContent = "Updating…";
          var done = function () { var url = new URL(location.href); url.searchParams.set("v", String(j.version) + "." + Date.now()); location.replace(url.toString()); };
          if (window.caches && caches.keys) { caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }).then(done, done); }
          else done();
        };
      })
      .catch(function () {});
  }

  function init() {
    injectTheme();
    build();
    checkUpdate();
    setInterval(checkUpdate, 60000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
