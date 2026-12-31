/* Metro Atlas: a static explorer for Metroportal open data. No build step, no dependencies. */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const main = $("#main");
  const root = document.documentElement;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = new Intl.NumberFormat("en");
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? "–" : n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d }));
  const fmtPop = (n) => (n == null ? "–" : n >= 1e6 ? fmt(n / 1e6, 1) + "M" : nf.format(n));
  const fmtPopLong = (n) => (n == null ? "–" : n >= 1e6 ? fmt(n / 1e6, 1) + " million" : nf.format(n));
  const fmtMoney = (n) => (n == null ? "–" : n >= 1e12 ? "$" + fmt(n / 1e12, 2) + "T" : n >= 1e9 ? "$" + fmt(n / 1e9, 0) + "B" : "$" + nf.format(Math.round(n)));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
  const ext = (u, label) => (safeUrl(u) ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(label)}</a>` : esc(label));
  const reduceMotion = () => root.hasAttribute("data-reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Appearance settings ----------
  const sBtn = $("#settings-btn"), sPanel = $("#settings");
  const syncSettings = () => {
    $$("[data-theme-btn]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeBtn === root.dataset.theme));
    $$("[data-accent-btn]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.accentBtn === (root.dataset.accent || "")));
    $("#rm").checked = root.hasAttribute("data-reduce-motion");
    $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--bar").trim() || "#000";
  };
  const toggleSettings = (open) => { sPanel.classList.toggle("open", open); sBtn.setAttribute("aria-expanded", open); };
  sBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleSettings(!sPanel.classList.contains("open")); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".settings-wrap")) toggleSettings(false); });
  $$("[data-theme-btn]").forEach((b) => b.addEventListener("click", () => { root.dataset.theme = b.dataset.themeBtn; localStorage.setItem("theme", b.dataset.themeBtn); syncSettings(); }));
  $$("[data-accent-btn]").forEach((b) => b.addEventListener("click", () => {
    const a = b.dataset.accentBtn;
    if (a) { root.dataset.accent = a; localStorage.setItem("accent", a); } else { delete root.dataset.accent; localStorage.removeItem("accent"); }
    syncSettings();
  }));
  $("#rm").addEventListener("change", (e) => { root.toggleAttribute("data-reduce-motion", e.target.checked); localStorage.setItem("reduceMotion", e.target.checked ? "1" : "0"); });
  syncSettings();

  // ---------- Images ----------
  // Fade every image in once it has loaded; fall back to the original file if a resized thumbnail is missing.
  document.addEventListener("load", (e) => {
    if (e.target.tagName !== "IMG") return;
    e.target.classList.add("loaded");
    e.target.closest(".ph")?.classList.add("done");
  }, true);
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img.tagName !== "IMG") return;
    if (img.dataset.full && img.src !== img.dataset.full) { img.src = img.dataset.full; return; }
    img.closest(".ph")?.classList.add("done");
    img.style.visibility = "hidden";
  }, true);

  let IDX, COM, LOCAL = {}, WIKI = {};
  const BUCKETS = [330, 500, 960, 1280, 1920];
  function wikiSized(u, w) {
    const b = BUCKETS.find((x) => x >= w) || 1920;
    if (/\/\d+px-[^/]+$/.test(u)) return u.replace(/\/\d+px-([^/]+)$/, `/${b}px-$1`);
    const m = u.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
    return m ? `https://upload.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${m[3]}/${b}px-${m[3]}${/\.png$/i.test(m[3]) ? "" : ""}` : u;
  }
  /** Photo for a metro or catalogue entry, from the mirror's own images first, then Wikimedia Commons. */
  function photo(id) {
    const g = (LOCAL[id] || [])[0];
    if (g) return { src: () => g.f, full: g.f, a: g.a, l: g.l, lu: g.lu, s: g.s };
    const w = WIKI[id];
    if (w) return { src: (px) => wikiSized(w.u, px), full: w.u, a: w.a, l: w.l, lu: w.lu, s: w.s };
    return null;
  }
  const img = (p, px, cls = "", alt = "", eager = false) => p ? `<img class="fade ${cls}" src="${esc(p.src(px))}" data-full="${esc(p.full)}" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : "";
  const credit = (p) => p ? `Photo: ${esc(p.a || "Unknown")}, ${p.lu ? ext(p.lu, p.l) : esc(p.l)}, via ${ext(p.s, "Wikimedia Commons")}` : "";

  // ---------- Data ----------
  const CATS = ["hospitalityLuxury", "economicCommand", "connectivity", "skylineArchitecture", "governanceInstitutions", "cultureTourism", "knowledgeInnovation", "urbanQualityPublicRealm"];
  const SHORT = { hospitalityLuxury: "Hospitality", economicCommand: "Economy", connectivity: "Connectivity", skylineArchitecture: "Skyline", governanceInstitutions: "Influence", cultureTourism: "Heritage", knowledgeInnovation: "Knowledge", urbanQualityPublicRealm: "Air quality" };
  const color = (k) => `var(--c-${k})`;
  let OFFICIAL = {};
  let weights = null;
  const PRESETS = [
    { id: "official", label: "Official", w: null },
    { id: "equal", label: "Equal", w: Object.fromEntries(CATS.map((k) => [k, 12.5])) },
    { id: "business", label: "Business trip", w: { economicCommand: 40, connectivity: 25, governanceInstitutions: 15, knowledgeInnovation: 20 } },
    { id: "visitor", label: "City break", w: { hospitalityLuxury: 30, cultureTourism: 35, urbanQualityPublicRealm: 20, connectivity: 15 } },
    { id: "skyline", label: "Skyline only", w: { skylineArchitecture: 100 } },
    { id: "air", label: "Clean air first", w: { urbanQualityPublicRealm: 45, cultureTourism: 20, knowledgeInnovation: 20, governanceInstitutions: 15 } },
  ];

  async function load() {
    const get = (u, optional) => fetch(u).then((r) => { if (!r.ok) { if (optional) return {}; throw new Error(u + " returned " + r.status); } return r.json(); });
    const [a, b, c, d] = await Promise.all([get("data/index.json"), get("data/community.json"), get("data/gallery.json"), get("data/wiki-images.json", true)]);
    IDX = a; COM = b; WIKI = d || {};
    for (const g of c) (LOCAL[g.subject] ||= []).push(g);
    OFFICIAL = Object.fromEntries(CATS.map((k) => [k, Math.round(IDX.weights[k] * 100)]));
    weights = { ...OFFICIAL };
    IDX.byId = Object.fromEntries(IDX.metros.map((m) => [m.id, m]));
    COM.towers = COM.entries.filter((e) => e.k === "s");
    COM.byId = Object.fromEntries(COM.entries.map((e) => [e.id, e]));
    IDX.hotelsBy = {};
    for (const h of IDX.hotels) (IDX.hotelsBy[h.m] ||= []).push(h);
  }

  // ---------- Scoring ----------
  const sumW = (w) => CATS.reduce((s, k) => s + (w[k] || 0), 0);
  const score = (m, w = weights) => CATS.reduce((s, k) => s + (w[k] || 0) * (m.cats[k] ?? 0), 0) / (sumW(w) || 1);
  const isOfficial = (w) => CATS.every((k) => (w[k] || 0) === OFFICIAL[k]);
  function ranked(w = weights) {
    // With the official weights, use the published scores and ranks (category scores are rounded, so recomputing could swap close pairs).
    if (isOfficial(w)) return IDX.metros.map((m) => ({ m, s: m.score, r: m.rank })).sort((a, b) => a.r - b.r);
    const rows = IDX.metros.map((m) => ({ m, s: score(m, w) })).sort((a, b) => b.s - a.s);
    let prev = null, r = 0;
    rows.forEach((x, i) => { const v = Math.round(x.s * 100); if (v !== prev) r = i + 1; prev = v; x.r = r; });
    return rows;
  }
  const wParam = (w) => CATS.map((k) => +(w[k] || 0).toFixed(1)).join(",");
  function readW(q) {
    const raw = q.get("w");
    if (!raw) return null;
    const parts = raw.split(",").map(Number);
    if (parts.length !== CATS.length || parts.some((x) => isNaN(x) || x < 0)) return null;
    return Object.fromEntries(CATS.map((k, i) => [k, Math.min(100, parts[i])]));
  }
  /** Rank of metro m among all metros on a value; lowerBetter flips the order. */
  function rankOn(m, get, lowerBetter = false) {
    const v = get(m);
    if (v == null) return null;
    const vals = IDX.metros.map(get).filter((x) => x != null);
    return 1 + vals.filter((x) => (lowerBetter ? x < v : x > v)).length + "";
  }
  function strip(m, get, lowerBetter = false) {
    const vals = IDX.metros.map((x) => [x.id, get(x)]).filter((x) => x[1] != null);
    if (!vals.length) return "";
    const lo = Math.min(...vals.map((x) => x[1])), hi = Math.max(...vals.map((x) => x[1])), span = hi - lo || 1;
    const pos = (v) => (lowerBetter ? (hi - v) / span : (v - lo) / span) * 100;
    return `<div class="strip" aria-hidden="true">${vals.filter((x) => x[0] !== m.id).map((x) => `<i style="left:${pos(x[1])}%"></i>`).join("")}${get(m) != null ? `<i class="me" style="left:${pos(get(m))}%"></i>` : ""}</div>`;
  }

  // ---------- Tooltip ----------
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true;
  document.body.append(tip);
  const showTip = (html, x, y) => { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 8, x + 14) + "px"; tip.style.top = y + 16 + "px"; };
  const hideTip = () => (tip.hidden = true);

  // ---------- Modal ----------
  const modal = $("#modal");
  let lastFocus = null;
  function openModal(html) {
    lastFocus = document.activeElement;
    $(".modal-body", modal).innerHTML = html;
    modal.hidden = false;
    requestAnimationFrame(() => modal.classList.add("show"));
    $(".close", modal).focus();
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    modal.classList.remove("show");
    document.body.style.overflow = "";
    setTimeout(() => (modal.hidden = true), reduceMotion() ? 0 : 190);
    lastFocus?.focus();
  }
  modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest(".close")) closeModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (!modal.hidden) closeModal(); toggleSettings(false); }
  });

  function entryModal(e) {
    const p = photo(e.id);
    const metro = e.m && IDX.byId[e.m];
    const host = (safeUrl(e.s) || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
    openModal(`
      ${p ? `<div class="ph">${img(p, 1280, "m-img", e.n, true)}</div>` : ""}
      <div class="m-body">
        <h2 id="modal-title" style="margin:0 2.5rem 0 0;font-size:1.5rem">${esc(e.n)}</h2>
        <p class="small" style="margin:.3rem 0 0">${esc(e.c)}, ${esc(e.co)}${metro ? `, in the <a href="#/metro/${esc(metro.id)}">${esc(metro.name)}</a> metro` : ""}</p>
        <dl class="kpis">
          ${e.h ? `<div><dt>Height</dt><dd>${e.h} m</dd></div>` : ""}
          ${e.y ? `<div><dt>Completed</dt><dd>${e.y}</dd></div>` : ""}
          ${e.f ? `<div><dt>Note</dt><dd style="font-size:1rem">${esc(e.f)}</dd></div>` : ""}
          <div><dt>Community votes</dt><dd>${e.v || 0}${e.r ? `<small>Rank ${e.r}, ${e.sp}% support</small>` : ""}</dd></div>
        </dl>
        <p class="small" style="margin-top:1rem">Source: ${host ? ext(e.s, host) : "not listed"}</p>
        ${p ? `<p class="credit">${credit(p)}</p>` : ""}
      </div>`);
  }

  // ---------- Router ----------
  let firstRender = true;
  function route() {
    const [path, qs] = location.hash.replace(/^#\/?/, "").split("?");
    const q = new URLSearchParams(qs || "");
    const [page, arg] = path.split("/");
    const views = { "": viewHome, metro: viewMetro, compare: viewCompare, towers: viewTowers, hotels: viewHotels, votes: viewVotes, data: viewData };
    const render = () => {
      $$(".top nav a").forEach((a) => {
        const p = a.getAttribute("href").replace(/^#\/?/, "");
        if (p === (page === "metro" ? "" : page || "")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      });
      hideTip();
      window.scrollTo({ top: 0, behavior: "instant" });
      (views[page] || viewNotFound)(q, arg ? decodeURIComponent(arg) : undefined);
      document.body.dataset.page = page || "home";
    };
    if (!firstRender && document.startViewTransition && !reduceMotion()) {
      const vt = document.startViewTransition(render);
      vt.ready.catch(() => {}); vt.finished.catch(() => {}); vt.updateCallbackDone.catch(() => {});
    } else render();
    firstRender = false;
  }
  const setTitle = (t) => { document.title = t ? `${t}: Metro Atlas` : "Metro Atlas: an explorer for the Metropolitan Prestige Index"; };

  // ---------- Home ----------
  let heroId = null, railTimer = null;
  function viewHome(q) {
    setTitle("");
    weights = readW(q) || weights || { ...OFFICIAL };
    main.innerHTML = `
      <section class="hero">
        <div class="hero-bg" id="hero-bg" aria-hidden="true"></div>
        <h1>Rebuild the city ranking with your own weights</h1>
        <p class="lede">The Metropolitan Prestige Index scores ${IDX.metros.length} of the world’s largest metros on eight categories, from luxury hotels to air links. Each tower is one metro, stacked by what earns it points. Move a slider and the skyline reorders.</p>
        <div class="hero-grid">
          <div class="panel chart-panel">
            <div class="chart-head"><h2 id="sky-title">Official index</h2><span class="small" id="sky-note">Model ${esc(IDX.model)}, data as of ${esc(IDX.updated)}</span></div>
            <div class="skyline-wrap"><svg class="skyline" id="skyline" viewBox="0 0 1000 560" role="img" aria-label="Skyline chart of metro scores"></svg></div>
            <ul class="legend">${CATS.map((k) => `<li><i style="background:${color(k)}"></i>${esc(SHORT[k])}</li>`).join("")}</ul>
          </div>
          <form class="panel mixer" id="mixer" onsubmit="return false">
            <h2>Category weights</h2>
            <p class="small" style="margin:.15rem 0 .5rem" id="wsum"></p>
            ${CATS.map((k) => `<label class="row" for="w-${k}"><span class="sw" style="background:${color(k)}"></span><span>${esc(SHORT[k])}<input type="range" id="w-${k}" data-k="${k}" min="0" max="50" step="1" value="${weights[k]}"></span><output id="o-${k}">${Math.round(weights[k])}</output></label>`).join("")}
            <div class="presets" role="group" aria-label="Presets">${PRESETS.map((p) => `<button type="button" class="chip" data-preset="${p.id}">${esc(p.label)}</button>`).join("")}</div>
            <button type="button" class="btn" id="share"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg><span>Copy link to these weights</span></button>
          </form>
        </div>
      </section>
      <h2 id="rail-title">Top 10</h2>
      <div class="rail" id="rail"></div>
      <h2 id="rank-h">Ranking</h2>
      <div class="tbl-wrap"><table>
        <thead><tr><th class="r">Rank</th><th>Metro</th><th class="r">Score</th><th>Score by category</th><th class="r">Population</th><th class="r">Towers 150 m+</th></tr></thead>
        <tbody id="rank-body"></tbody></table></div>
      <p class="small">Official weights show the published scores and ranks. Custom weights are recomputed from category scores rounded to one decimal, so they can differ by a few hundredths. <a href="#/data">Methodology and data</a>.</p>`;

    buildSkyline();
    updateHome(false, true);

    $("#mixer").addEventListener("input", (e) => {
      const k = e.target.dataset.k;
      if (!k) return;
      weights[k] = +e.target.value;
      $("#o-" + k).textContent = e.target.value;
      updateHome(true);
    });
    $$("[data-preset]").forEach((b) => b.addEventListener("click", () => {
      const p = PRESETS.find((x) => x.id === b.dataset.preset);
      weights = p.w ? Object.fromEntries(CATS.map((k) => [k, p.w[k] || 0])) : { ...OFFICIAL };
      CATS.forEach((k) => { $("#w-" + k).value = weights[k]; $("#o-" + k).textContent = Math.round(weights[k]); });
      updateHome(true);
    }));
    $("#share").addEventListener("click", async (e) => {
      const span = $("span", e.currentTarget);
      try { await navigator.clipboard.writeText(location.href); span.textContent = "Link copied"; }
      catch { span.textContent = "Copy the address bar"; }
      setTimeout(() => (span.textContent = "Copy link to these weights"), 2000);
    });
  }

  const SK = { W: 1000, H: 560, base: 530, top: 140 };
  function buildSkyline() {
    const svg = $("#skyline");
    const n = IDX.metros.length, slot = SK.W / n, tw = slot * 0.74;
    let html = [25, 50, 75].map((p) => `<line class="grid" x1="0" x2="${SK.W}" data-p="${p}"/><text class="gl" x="0" data-p="${p}"></text>`).join("");
    html += `<line class="ground" x1="0" x2="${SK.W}" y1="${SK.base}" y2="${SK.base}"/>`;
    for (const m of IDX.metros) {
      html += `<g class="tower" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="${esc(m.name)}">
        ${CATS.map((k) => `<rect class="seg" data-k="${k}" x="0" width="${tw}" y="${SK.base}" height="0" rx="1" fill="${color(k)}"/>`).join("")}
        <rect class="hl" x="0" width="${tw}" y="${SK.base}" height="0" rx="1.5" fill="none"/>
        <text class="nm" transform="rotate(-90)" x="0" y="${tw / 2 + 4.5}" text-anchor="start"></text>
        <text class="rk" x="${tw / 2}" y="${SK.base + 20}"></text>
      </g>`;
    }
    svg.innerHTML = html;
    const go = (g) => (location.hash = "#/metro/" + g.dataset.id);
    $$(".tower", svg).forEach((g) => {
      g.addEventListener("click", () => go(g));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter") go(g); });
      g.addEventListener("mousemove", (e) => {
        const r = ranked().find((x) => x.m.id === g.dataset.id);
        showTip(`<b>${r.r}. ${esc(r.m.name)}</b><br><span class="small">${fmt(r.s, 1)} points${isOfficial(weights) ? "" : `, official rank ${r.m.rank}`}</span>`, e.clientX, e.clientY);
      });
      g.addEventListener("mouseleave", hideTip);
    });
  }

  function setHeroBg(id) {
    if (id === heroId) return;
    heroId = id;
    const bg = $("#hero-bg"), p = photo(id);
    if (!bg || !p) return;
    const el = document.createElement("img");
    el.className = "fade"; el.alt = ""; el.decoding = "async"; el.dataset.full = p.full;
    el.style.position = "absolute"; el.style.inset = "0";
    el.addEventListener("load", () => { [...bg.querySelectorAll("img")].slice(0, -1).forEach((old) => { old.classList.remove("loaded"); setTimeout(() => old.remove(), 700); }); }, { once: true });
    el.src = p.src(1920);
    bg.append(el);
  }

  function updateHome(pushUrl, intro = false) {
    const rows = ranked();
    const n = rows.length, slot = SK.W / n, tw = slot * 0.74;
    const t = sumW(weights) || 1;
    const max = Math.max(1, rows[0].s);
    const scale = (SK.base - SK.top) / max;
    const svg = $("#skyline");
    // gridlines at 25/50/75 points
    $$("[data-p]", svg).forEach((el) => {
      const y = SK.base - +el.dataset.p * scale;
      if (el.tagName === "line") { el.setAttribute("y1", y); el.setAttribute("y2", y); el.style.opacity = y > SK.top - 10 ? 1 : 0; }
      else { el.setAttribute("y", y - 4); el.textContent = y > SK.top - 10 ? el.dataset.p : ""; }
    });
    rows.forEach((x, i) => {
      const g = $(`.tower[data-id="${x.m.id}"]`, svg);
      g.style.transform = `translate(${i * slot + (slot - tw) / 2}px, 0)`;
      const raw = CATS.reduce((s, c) => s + (weights[c] || 0) * (x.m.cats[c] ?? 0) / t, 0) || 1;
      let y = SK.base;
      for (const k of CATS) {
        const h = ((weights[k] || 0) * (x.m.cats[k] ?? 0) / t) * (x.s / raw) * scale;
        y -= h;
        const rect = $(`rect[data-k="${k}"]`, g);
        rect.style.y = y + "px"; rect.style.height = Math.max(0, h) + "px";
      }
      const hl = $(".hl", g); hl.style.y = y + "px"; hl.style.height = SK.base - y + "px";
      const nm = $(".nm", g);
      nm.textContent = i < 12 ? x.m.name : "";
      nm.setAttribute("x", -(y - 7));
      nm.classList.toggle("moved", x.r !== x.m.rank);
      $(".rk", g).textContent = x.r;
      g.setAttribute("aria-label", `${x.r}. ${x.m.name}, ${fmt(x.s, 1)} points`);
    });
    if (intro && !reduceMotion()) {
      // one orchestrated moment: the skyline rises from the ground on first view
      $$(".tower rect", svg).forEach((r) => { r.dataset.y = r.style.y; r.dataset.h = r.style.height; r.style.transition = "none"; r.style.y = SK.base + "px"; r.style.height = "0px"; });
      svg.getBoundingClientRect();
      $$(".tower", svg).forEach((g, i) => {
        const delay = Math.min(i, 50) * 12;
        $$("rect", g).forEach((r) => { r.style.transition = ""; r.style.transitionDelay = delay + "ms"; r.style.y = r.dataset.y; r.style.height = r.dataset.h; setTimeout(() => (r.style.transitionDelay = ""), 900 + delay); });
      });
    }

    const total = sumW(weights);
    $("#wsum").textContent = total === 0 ? "Set at least one weight above zero." : `Shares of ${fmt(total)}; only proportions matter.`;
    const off = isOfficial(weights);
    $$("[data-preset]").forEach((b) => {
      const p = PRESETS.find((x) => x.id === b.dataset.preset);
      const pw = p.w ? Object.fromEntries(CATS.map((k) => [k, p.w[k] || 0])) : OFFICIAL;
      b.setAttribute("aria-pressed", CATS.every((k) => weights[k] === pw[k]));
    });
    $("#sky-title").textContent = off ? "Official index" : "Your index";
    $("#sky-note").textContent = off ? `Model ${IDX.model}, data as of ${IDX.updated}` : "Highlighted names moved from their official rank";
    $("#rank-h").textContent = off ? "Official ranking" : "Your ranking";
    $("#rail-title").textContent = off ? "Top 10 metros" : "Top 10 with your weights";
    setHeroBg(rows.find((x) => photo(x.m.id))?.m.id);

    clearTimeout(railTimer);
    railTimer = setTimeout(() => {
      const rail = $("#rail");
      if (!rail) return;
      const want = rows.slice(0, 10).map((x) => x.m.id).join();
      if (rail.dataset.ids === want) return;
      rail.dataset.ids = want;
      rail.innerHTML = rows.slice(0, 10).map((x) => { const p = photo(x.m.id); return `<a class="card-photo ph" href="#/metro/${esc(x.m.id)}">${img(p, 500, "", "")}<span class="badge">${x.r}</span><span class="body"><b>${esc(x.m.name)}</b><span>${esc(x.m.country)}, ${fmt(x.s, 1)} points</span></span></a>`; }).join("");
    }, intro ? 0 : 250);

    $("#rank-body").innerHTML = rows.map((x) => {
      const d = x.m.rank - x.r;
      const delta = off || d === 0 ? "" : `<span class="delta ${d > 0 ? "up" : "down"}" aria-label="${d > 0 ? "up" : "down"} ${Math.abs(d)}">${d > 0 ? "↑" : "↓"}${Math.abs(d)}</span>`;
      const stack = CATS.map((k) => `<span style="width:${((weights[k] || 0) * (x.m.cats[k] ?? 0) / t)}%;background:${color(k)}" title="${esc(SHORT[k])}: ${x.m.cats[k]}"></span>`).join("");
      const p = photo(x.m.id);
      return `<tr class="link" data-id="${esc(x.m.id)}"><td class="r"><span class="rank">${x.r}</span>${delta}</td>
        <td><div class="mcell">${p ? img(p, 330, "thumb round", "") : '<span class="thumb round"></span>'}<div><a href="#/metro/${esc(x.m.id)}">${esc(x.m.name)}</a><div class="small">${esc(x.m.country)}</div></div></div></td>
        <td class="r">${fmt(x.s, 1)}</td><td><div class="stack" aria-hidden="true">${stack}</div></td>
        <td class="r">${fmtPop(x.m.pop)}</td><td class="r">${x.m.sky["150"] ?? "–"}</td></tr>`;
    }).join("");
    $$("#rank-body tr").forEach((tr) => tr.addEventListener("click", (e) => { if (!e.target.closest("a")) location.hash = "#/metro/" + tr.dataset.id; }));

    if (pushUrl) history.replaceState(null, "", off ? "#/" : "#/?w=" + wParam(weights));
  }

  // ---------- Metro ----------
  function viewMetro(q, id) {
    const m = IDX.byId[id];
    if (!m) return viewNotFound();
    setTitle(m.name);
    const custom = !isOfficial(weights) ? ranked().find((x) => x.m.id === id) : null;
    const towers = COM.towers.filter((t) => (t.m === id || (!t.m && t.c === m.name)) && t.h).sort((a, b) => b.h - a.h);
    const withPhotos = towers.filter((t) => photo(t.id));
    const hotels = IDX.hotelsBy[id] || [];
    const p = photo(id);
    const met = m.metrics;
    const byCat = {};
    for (const c of m.components) (byCat[c.c] ||= []).push(c);
    const prev = IDX.metros.find((x) => x.rank === m.rank - 1), next = IDX.metros.find((x) => x.rank === m.rank + 1);
    const metric = (k) => (x) => x.metrics[k]?.v ?? null;
    const hotelCount = (x) => (IDX.hotelsBy[x.id] || []).length;
    const kpi = (label, value, sub, get, lower) => { const r = get ? rankOn(m, get, lower) : null; return `<div><dt>${label}</dt><dd>${value}<small>${sub || ""}${r ? `${sub ? ", " : ""}#${r} of ${IDX.metros.length}` : ""}</small></dd>${get ? strip(m, get, lower) : ""}</div>`; };

    main.innerHTML = `
      <section class="city-hero">
        ${p ? img(p, 1920, "", `${m.name}`, true) : ""}
        ${p ? `<p class="credit">${credit(p)}</p>` : ""}
        <div class="in">
          <a href="#/">← Rankings</a>
          <h1>${esc(m.name)}</h1>
          <div class="sub">${esc(m.country)}</div>
          <dl class="hero-stats">
            <div><dt>Prestige rank</dt><dd>#${m.rank}${custom ? ` <span style="font-size:.8rem;font-weight:500;opacity:.8">(#${custom.r} yours)</span>` : ""}</dd></div>
            <div><dt>Score</dt><dd>${fmt(m.score, 1)}</dd></div>
            <div><dt>2025 metro population</dt><dd>${fmtPop(m.pop)}</dd></div>
            <div><dt>World population rank</dt><dd>#${m.popRank}</dd></div>
            <div><dt>Area</dt><dd>${nf.format(m.area)} km²</dd></div>
          </dl>
        </div>
      </section>
      <nav class="tabs" aria-label="On this page">
        <a href="#" data-go="s-summary" class="on">Summary</a><a href="#" data-go="s-score">Prestige index</a>${towers.length ? '<a href="#" data-go="s-towers">Towers</a>' : ""}<a href="#" data-go="s-hotels">Hospitality</a><a href="#" data-go="s-places">Airports and landmarks</a>
      </nav>

      <section id="s-summary">
        <h2 style="margin-top:0">Summary</h2>
        <dl class="kpis">
          ${kpi("2025 metro population", fmtPopLong(m.pop), m.pop2015 ? `${m.pop > m.pop2015 ? "+" : ""}${fmt((m.pop / m.pop2015 - 1) * 100, 1)}% since 2015` : "", (x) => x.pop)}
          ${kpi("GDP per resident", fmtMoney(met.metroGdpPerCapita?.v), met.metroGdpPerCapita ? "PPP, " + met.metroGdpPerCapita.y : "", metric("metroGdpPerCapita"))}
          ${kpi("Tracked luxury hotels", hotels.length, `${hotels.filter((h) => h.t === "ultraLuxury").length} ultra-luxury`, hotelCount)}
          ${kpi("Buildings 150 m+", m.sky["150"] ?? "–", `${m.sky["300"] ?? 0} at 300 m+`, (x) => x.sky["150"])}
          ${kpi("Direct air destinations", met.airDestinations?.v ?? "–", "", metric("airDestinations"))}
          ${kpi("PM2.5 air pollution", met.pm25 ? fmt(met.pm25.v, 1) + " µg/m³" : "–", "lower is better", metric("pm25"), true)}
          ${kpi("Metro GDP", fmtMoney(met.metroGdp?.v), met.metroGdp ? "PPP" : "", metric("metroGdp"))}
          ${kpi("City proper", fmtPopLong(m.cityPop), esc(m.cityPopSrc || ""))}
          ${kpi("GaWC world city class", esc(met.gawc?.v ?? "–"), "")}
        </dl>
        <p class="small">Each strip places the ${IDX.metros.length} metros from lowest to highest; the large dot is ${esc(m.name)}.</p>
      </section>

      <section id="s-score">
        <h2>Prestige index</h2>
        <div class="grid2">
          <div class="panel panel-pad">
            <div class="chart-head"><h3 style="margin:0">Points by category</h3><span class="small">${fmt(m.score, 1)} of 100, #${m.rank}</span></div>
            <div class="bars" style="margin-top:.8rem">${CATS.map((k) => { const av = IDX.weights[k] * 100, ea = IDX.weights[k] * m.cats[k]; return `<div class="bar-row"><span>${esc(SHORT[k])}</span><span class="track"><i style="width:${(ea / 27) * 100}%;background:${color(k)}"></i></span><span class="num small" style="text-align:right"><b style="color:var(--text)">${fmt(ea, 1)}</b> / ${fmt(av)}</span></div>`; }).join("")}</div>
            <p class="small" style="margin-bottom:0">Bars share one scale; hospitality can earn up to 27 points.</p>
          </div>
          <div class="panel panel-pad">
            <div class="chart-head"><h3 style="margin:0">Where it stands in each category</h3><span class="small">0–100</span></div>
            <div class="dots" style="margin-top:.8rem">${CATS.map((k) => { const r = 1 + IDX.metros.filter((x) => x.cats[k] > m.cats[k]).length; return `<div class="dot-row"><span>${esc(SHORT[k])}</span><span class="line">${IDX.metros.filter((x) => x.id !== m.id).map((x) => `<i style="left:${x.cats[k]}%"></i>`).join("")}<i class="me" style="left:${m.cats[k]}%"></i></span><span class="num small" style="text-align:right"><b style="color:var(--text)">${fmt(m.cats[k])}</b> #${r}</span></div>`; }).join("")}</div>
            <p class="small" style="margin-bottom:0">Faint dots are the other metros.</p>
          </div>
        </div>
        <div class="panel panel-pad" style="margin-top:1rem">
          <h3 style="margin:0 0 .3rem">Score breakdown</h3>
          <p class="small" style="margin:0 0 .4rem">Open a category for its components and the rule behind each.</p>
          ${CATS.map((k) => {
            const comps = byCat[k] || [];
            return `<details class="cat"><summary><span><b>${esc(IDX.catLabels[k])}</b> <span class="small">${Math.round(IDX.weights[k] * 100)}%</span></span>
              <span class="num" style="text-align:right"><b>${m.cats[k]}</b></span><span class="track"><i style="width:${m.cats[k]}%;background:${color(k)}"></i></span><span class="small pts num" style="text-align:right">${fmt(IDX.weights[k] * m.cats[k], 1)} pts</span></summary>
              <div class="inner">${comps.map((c) => `<div class="comp"><span>${esc(c.label)}</span><span class="num" style="text-align:right">${c.p ?? "–"}</span><span class="small num" style="text-align:right">${Math.round(c.w * 100)}%</span><p>${esc(c.ns ? "Not scored: " + c.ns : c.rule)}</p></div>`).join("") || '<p class="small">No component detail published.</p>'}</div></details>`;
          }).join("")}
        </div>
      </section>

      ${towers.length ? `<section id="s-towers">
        <h2>Towers</h2>
        <div class="panel panel-pad">
          <div class="chart-head"><h3 style="margin:0">${towers.length} catalogued towers by height</h3><span class="small">Bars start at 120 m. Select one for details.</span></div>
          <div class="towers-chart" id="tchart">${towers.slice(0, 70).map((t, i) => `<button type="button" data-i="${i}" style="height:${Math.max(4, ((t.h - 120) / (towers[0].h - 120)) * 100)}%;animation-delay:${i * 8}ms" aria-label="${esc(t.n)}, ${t.h} m"></button>`).join("")}</div>
        </div>
        ${withPhotos.length ? `<h3>In pictures</h3><div class="mini-grid">${withPhotos.slice(0, 12).map((t) => `<button type="button" class="mini ph" data-id="${esc(t.id)}">${img(photo(t.id), 330, "", "")}<span><b>${esc(t.n)}</b>${t.h} m${t.y ? ", " + t.y : ""}</span></button>`).join("")}</div>` : ""}
        <p><a class="btn" href="#/towers?metro=${esc(id)}">All towers in ${esc(m.name)}</a></p>
      </section>` : ""}

      <section id="s-hotels">
        <h2>Hospitality</h2>
        ${hotels.length ? `<div class="tbl-wrap"><table><thead><tr><th>Hotel</th><th>Brand</th><th>Area</th></tr></thead><tbody>${hotels.slice(0, 16).map((h) => `<tr><td>${ext(h.url, h.n)}</td><td><span class="tier ${esc(h.t)}">${esc(h.b)}</span></td><td class="small">${esc(h.loc || "")}</td></tr>`).join("")}</tbody></table></div>
        ${hotels.length > 16 ? `<p><a class="btn" href="#/hotels?metro=${esc(id)}">All ${hotels.length} hotels</a></p>` : ""}` : '<p class="small">No tracked luxury hotels.</p>'}
      </section>

      <section id="s-places">
        <h2>Airports and landmarks</h2>
        <div class="grid2">
          <div class="panel panel-pad"><h3 style="margin-top:0">Airports</h3><ul class="plain">${m.airports.map((a) => `<li>${esc(a.n)}<span class="num small">${esc(a.iata || "")}</span></li>`).join("") || "<li>None listed</li>"}</ul>
            ${m.unis.length ? `<h3>Ranked universities</h3><ul class="plain">${m.unis.map((u) => `<li>${ext(u.s, u.n)}<span class="num small">#${esc(u.rank)}</span></li>`).join("")}</ul>` : ""}</div>
          <div class="panel panel-pad"><h3 style="margin-top:0">World Heritage</h3>${m.heritage.length ? `<ul class="plain">${m.heritage.map((h) => `<li>${ext(h.s, h.n)}<span class="num small">${esc(h.y || "")}</span></li>`).join("")}</ul>` : '<p class="small">No World Heritage sites in the metro.</p>'}</div>
        </div>
      </section>

      <div style="display:flex;justify-content:space-between;gap:1rem;margin-top:2.4rem;flex-wrap:wrap">
        ${prev ? `<a class="btn" href="#/metro/${esc(prev.id)}">← ${prev.rank}. ${esc(prev.name)}</a>` : "<span></span>"}
        <a class="btn" href="#/compare?a=${esc(id)}&b=${esc(m.rank === 1 ? IDX.metros[1].id : IDX.metros[0].id)}">Compare ${esc(m.name)}</a>
        ${next ? `<a class="btn" href="#/metro/${esc(next.id)}">${next.rank}. ${esc(next.name)} →</a>` : "<span></span>"}
      </div>
      <p class="small">Original profile and evidence: ${ext(m.links.page, "Metroportal page")}, ${ext(m.links.evidence, "evidence file")}.</p>`;

    // in-page tabs: smooth scroll and highlight the section in view
    const tabs = $$(".tabs a");
    tabs.forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      const el = $("#" + a.dataset.go);
      window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 110, behavior: reduceMotion() ? "auto" : "smooth" });
    }));
    const io = new IntersectionObserver((ents) => {
      for (const en of ents) if (en.isIntersecting) tabs.forEach((a) => a.classList.toggle("on", a.dataset.go === en.target.id));
    }, { rootMargin: "-120px 0px -60% 0px" });
    tabs.forEach((a) => { const el = $("#" + a.dataset.go); if (el) io.observe(el); });

    $$("#tchart button").forEach((b) => {
      b.addEventListener("click", () => entryModal(towers[+b.dataset.i]));
      b.addEventListener("mousemove", (e) => { const t = towers[+b.dataset.i]; showTip(`<b>${esc(t.n)}</b><br><span class="small">${t.h} m${t.y ? ", " + t.y : ""}</span>`, e.clientX, e.clientY); });
      b.addEventListener("mouseleave", hideTip);
    });
    $$(".mini[data-id]").forEach((b) => b.addEventListener("click", () => entryModal(COM.byId[b.dataset.id])));
  }

  // ---------- Compare ----------
  function viewCompare(q) {
    setTitle("Compare metros");
    const a = IDX.byId[q.get("a")] || IDX.metros[0];
    const b = IDX.byId[q.get("b")] || IDX.metros[1];
    const opts = (sel) => [...IDX.metros].sort((x, y) => x.name.localeCompare(y.name)).map((m) => `<option value="${esc(m.id)}" ${m.id === sel.id ? "selected" : ""}>${esc(m.name)}</option>`).join("");
    const R = 150, cx = 230, cy = 200;
    const pt = (i, v) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / CATS.length; return [cx + Math.cos(ang) * R * v / 100, cy + Math.sin(ang) * R * v / 100]; };
    const poly = (m) => CATS.map((k, i) => pt(i, m.cats[k]).join(",")).join(" ");
    const hc = (m) => (IDX.hotelsBy[m.id] || []).length;
    const rows = [
      ["Official rank", a.rank, b.rank, true], ["Score", a.score, b.score], ...CATS.map((k) => [IDX.catLabels[k], a.cats[k], b.cats[k]]),
      ["Population (millions)", a.pop / 1e6, b.pop / 1e6], ["Towers 150 m+", a.sky["150"], b.sky["150"]], ["Air destinations", a.metrics.airDestinations?.v, b.metrics.airDestinations?.v],
      ["GDP per resident ($)", a.metrics.metroGdpPerCapita?.v, b.metrics.metroGdpPerCapita?.v], ["Tracked luxury hotels", hc(a), hc(b)],
    ];
    const head = (m, c) => { const p = photo(m.id); return `<a class="card-photo ph" href="#/metro/${esc(m.id)}" style="border-color:${c}">${img(p, 960, "", "")}<span class="badge">#${m.rank}</span><span class="body"><b>${esc(m.name)}</b><span>${esc(m.country)}, ${fmt(m.score, 1)} points</span></span></a>`; };
    main.innerHTML = `
      <div class="page-head"><div><h1>Compare two metros</h1><p class="lede">Pick any two of the ${IDX.metros.length} metros to see their category scores side by side.</p></div>
      <div class="cmp-pick">
        <label>First metro<select id="ca">${opts(a)}</select></label>
        <label>Second metro<select id="cb">${opts(b)}</select></label>
        <button class="btn" id="swap" type="button">Swap</button>
      </div></div>
      <div class="cmp-heads">${head(a, "var(--accent)")}${head(b, "var(--amber)")}</div>
      <div class="cmp-grid">
        <div class="panel panel-pad"><svg class="radar" viewBox="-50 0 560 400" role="img" aria-label="Radar chart of category scores for ${esc(a.name)} and ${esc(b.name)}">
          ${[25, 50, 75, 100].map((v) => `<polygon class="grid" points="${CATS.map((_, i) => pt(i, v).join(",")).join(" ")}"/>`).join("")}
          ${CATS.map((k, i) => { const [x, y] = pt(i, 100); const [lx, ly] = pt(i, 116); return `<line class="grid" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/><text x="${lx}" y="${ly}" text-anchor="${lx < cx - 5 ? "end" : lx > cx + 5 ? "start" : "middle"}" dominant-baseline="middle">${esc(SHORT[k])}</text>`; }).join("")}
          <polygon class="a" points="${poly(a)}" fill="var(--accent)" fill-opacity=".22" stroke="var(--accent)" stroke-width="2"/>
          <polygon class="b" points="${poly(b)}" fill="var(--amber)" fill-opacity=".22" stroke="var(--amber)" stroke-width="2"/>
        </svg></div>
        <div class="tbl-wrap"><table><thead><tr><th></th><th class="r" style="color:var(--accent-text)">${esc(a.name)}</th><th class="r" style="color:var(--amber)">${esc(b.name)}</th><th class="r">Difference</th></tr></thead><tbody>
          ${rows.map(([l, x, y, lowerBetter]) => { const d = x != null && y != null ? x - y : null; const good = d == null || d === 0 ? "" : (lowerBetter ? d < 0 : d > 0) ? "up" : "down"; const dp = lowerBetter ? 0 : Math.abs(x) < 1000 ? 1 : 0; return `<tr><td>${esc(l)}</td><td class="r">${fmt(x, dp)}</td><td class="r">${fmt(y, dp)}</td><td class="r diff ${good}">${d == null ? "–" : (d > 0 ? "+" : "") + fmt(d, dp)}</td></tr>`; }).join("")}
        </tbody></table></div>
      </div>
      <p class="small">Difference is the first metro minus the second. Green means the first metro does better.</p>`;
    const upd = () => (location.hash = `#/compare?a=${$("#ca").value}&b=${$("#cb").value}`);
    $("#ca").addEventListener("change", upd);
    $("#cb").addEventListener("change", upd);
    $("#swap").addEventListener("click", () => (location.hash = `#/compare?a=${b.id}&b=${a.id}`));
  }

  // ---------- Towers ----------
  function viewTowers(q) {
    setTitle("Skyscraper database");
    const all = COM.towers;
    const countries = [...new Set(all.map((t) => t.co))].sort();
    const st = { q: q.get("q") || "", co: q.get("country") || "", metro: q.get("metro") || "", min: +(q.get("min") || 0), from: +(q.get("from") || 0), to: +(q.get("to") || 0), photo: q.get("photo") === "1", sort: q.get("sort") || "h", dir: q.get("dir") || "desc", view: q.get("view") || "table", page: 0 };
    const tallest = all.reduce((a, b) => ((b.h || 0) > (a.h || 0) ? b : a));
    main.innerHTML = `
      <div class="page-head"><div><h1>${nf.format(all.length)} skyscrapers</h1>
      <p class="lede">Every tower in the Community catalogue, from 150 m to ${esc(tallest.n)} at ${tallest.h} m. Filter, sort, and open any tower for its source and photo.</p></div>
      <div class="seg view-toggle" role="group" aria-label="View"><button type="button" data-view="table">Table</button><button type="button" data-view="gallery">Gallery</button></div></div>
      <div class="panel filters">
        <label>Name or city<input type="search" id="fq" value="${esc(st.q)}" placeholder="Try Dubai or Tower"></label>
        <label>Country<select id="fco"><option value="">All countries</option>${countries.map((c) => `<option ${c === st.co ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label>Index metro<select id="fm"><option value="">Any</option>${[...IDX.metros].sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${esc(m.id)}" ${m.id === st.metro ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>
        <label>At least (m)<input type="number" id="fmin" min="0" step="10" value="${st.min || ""}" placeholder="150"></label>
        <label>Built from<input type="number" id="ffrom" min="1800" max="2100" value="${st.from || ""}" placeholder="1900"></label>
        <label>to<input type="number" id="fto" min="1800" max="2100" value="${st.to || ""}" placeholder="2026"></label>
        <label class="check"><input type="checkbox" id="fph" ${st.photo ? "checked" : ""}> With photo</label>
      </div>
      <div class="panel panel-pad" style="margin-top:1rem">
        <div class="chart-head"><h3 style="margin:0" id="tcount" aria-live="polite"></h3><span class="small">Completions by five-year period</span></div>
        <div class="hist" id="hist" aria-hidden="true" style="margin-top:.8rem"></div><div class="hist-axis"><span>1900 or earlier</span><span>1960</span><span>2030</span></div>
      </div>
      <div id="results" style="margin-top:1rem"></div>
      <div class="pager"><button class="btn" id="prev" type="button">Previous</button><span id="pinfo"></span><button class="btn" id="next" type="button">Next</button></div>`;

    let rows = [];
    const per = () => (st.view === "gallery" ? 48 : 50);
    const sync = () => {
      const p = new URLSearchParams();
      if (st.q) p.set("q", st.q); if (st.co) p.set("country", st.co); if (st.metro) p.set("metro", st.metro);
      if (st.min) p.set("min", st.min); if (st.from) p.set("from", st.from); if (st.to) p.set("to", st.to); if (st.photo) p.set("photo", "1");
      if (st.sort !== "h" || st.dir !== "desc") { p.set("sort", st.sort); p.set("dir", st.dir); }
      if (st.view !== "table") p.set("view", st.view);
      history.replaceState(null, "", "#/towers" + (p.toString() ? "?" + p : ""));
    };
    function apply() {
      const needle = st.q.trim().toLowerCase();
      const needPhoto = st.photo || st.view === "gallery";
      rows = all.filter((t) => (!needle || t.n.toLowerCase().includes(needle) || t.c.toLowerCase().includes(needle)) && (!st.co || t.co === st.co) && (!st.metro || t.m === st.metro || (!t.m && t.c === IDX.byId[st.metro]?.name))
        && (!st.min || (t.h || 0) >= st.min) && (!st.from || (t.y && t.y >= st.from)) && (!st.to || (t.y && t.y <= st.to)) && (!needPhoto || photo(t.id)));
      const s = st.sort, dir = st.dir === "asc" ? 1 : -1;
      rows.sort((a, b) => { const x = a[s] ?? (s === "n" || s === "c" ? "" : -Infinity), y = b[s] ?? (s === "n" || s === "c" ? "" : -Infinity); return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir || (b.h || 0) - (a.h || 0); });
      const hs = rows.filter((t) => t.h);
      $("#tcount").textContent = `${nf.format(rows.length)} towers match${hs.length ? `, average ${fmt(hs.reduce((s, t) => s + t.h, 0) / hs.length)} m` : ""}`;
      const bins = {}; for (let y = 1900; y <= 2030; y += 5) bins[y] = 0;
      for (const t of rows) if (t.y) bins[Math.max(1900, Math.min(2030, Math.floor(t.y / 5) * 5))]++;
      const mx = Math.max(1, ...Object.values(bins));
      const hist = $("#hist");
      if (!hist.children.length) hist.innerHTML = Object.keys(bins).map((y) => `<div title="${y}"></div>`).join("");
      [...hist.children].forEach((d, i) => { const y = 1900 + i * 5; d.style.height = (bins[y] / mx) * 100 + "%"; d.title = `${y}–${y + 4}: ${bins[y]}`; });
      $$("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === st.view));
      $("#fph").disabled = st.view === "gallery";
      render(); sync();
    }
    function render() {
      const PER = per();
      const pages = Math.max(1, Math.ceil(rows.length / PER));
      st.page = Math.min(st.page, pages - 1);
      const slice = rows.slice(st.page * PER, st.page * PER + PER);
      const res = $("#results");
      if (st.view === "gallery") {
        res.innerHTML = slice.length ? `<div class="gallery enter">${slice.map((t, i) => `<button type="button" class="mini ph" data-i="${st.page * PER + i}">${img(photo(t.id), 330, "", "")}<span><b>${esc(t.n)}</b>${esc(t.c)}${t.h ? `, ${t.h} m` : ""}</span></button>`).join("")}</div>` : `<p class="loading">No photographed towers match. Clear a filter to see more.</p>`;
      } else {
        res.innerHTML = `<div class="tbl-wrap"><table><thead><tr><th style="width:56px"></th><th data-s="n"><button>Name</button></th><th data-s="c"><button>City</button></th><th data-s="h" class="r"><button>Height</button></th><th data-s="y" class="r"><button>Year</button></th><th data-s="v" class="r"><button>Votes</button></th></tr></thead><tbody>
          ${slice.map((t, i) => { const p = photo(t.id); return `<tr class="link" data-i="${st.page * PER + i}"><td>${p ? img(p, 330, "thumb", "") : ""}</td>
            <td><a href="#" data-open>${esc(t.n)}</a>${t.add ? ' <span class="tier">Community addition</span>' : ""}</td><td>${esc(t.c)}<div class="small">${esc(t.co)}</div></td>
            <td class="r">${t.h ? t.h + " m" : "–"}</td><td class="r">${t.y ?? "–"}</td><td class="r">${t.v || ""}</td></tr>`; }).join("") || `<tr><td colspan="6" class="loading">No towers match. Clear a filter to see more.</td></tr>`}
          </tbody></table></div>`;
        $$("th[data-s]", res).forEach((th) => th.setAttribute("aria-sort", th.dataset.s === st.sort ? (st.dir === "asc" ? "ascending" : "descending") : "none"));
        $$("th[data-s] button", res).forEach((b) => b.addEventListener("click", () => { const s = b.parentElement.dataset.s; st.dir = st.sort === s ? (st.dir === "asc" ? "desc" : "asc") : s === "n" || s === "c" ? "asc" : "desc"; st.sort = s; apply(); }));
      }
      $("#pinfo").textContent = `Page ${st.page + 1} of ${pages}`;
      $("#prev").disabled = st.page === 0; $("#next").disabled = st.page >= pages - 1;
    }
    $("#results").addEventListener("click", (e) => { const el = e.target.closest("[data-i]"); if (!el || e.target.closest("th")) return; e.preventDefault(); entryModal(rows[+el.dataset.i]); });
    let deb;
    const bind = (id, key, fn = (v) => v) => $(id).addEventListener("input", (e) => { clearTimeout(deb); deb = setTimeout(() => { st[key] = fn(e.target.type === "checkbox" ? e.target.checked : e.target.value); st.page = 0; apply(); }, 140); });
    bind("#fq", "q"); bind("#fco", "co"); bind("#fm", "metro"); bind("#fmin", "min", Number); bind("#ffrom", "from", Number); bind("#fto", "to", Number); bind("#fph", "photo");
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => { st.view = b.dataset.view; st.page = 0; apply(); }));
    const page = (d) => { st.page += d; render(); window.scrollTo({ top: $("#results").getBoundingClientRect().top + scrollY - 80, behavior: reduceMotion() ? "auto" : "smooth" }); };
    $("#prev").addEventListener("click", () => page(-1));
    $("#next").addEventListener("click", () => page(1));
    apply();
  }

  // ---------- Hotels ----------
  function viewHotels(q) {
    setTitle("Hotels");
    const st = { brand: q.get("brand") || "", metro: q.get("metro") || "", tier: q.get("tier") || "", q: "" };
    const tiers = [...new Set(IDX.brands.map((b) => b.t))];
    const tierLabel = (t) => ({ ultraLuxury: "Ultra-luxury", luxury: "Luxury", upperUpscale: "Upper upscale" }[t] || t.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()));
    main.innerHTML = `
      <div class="page-head"><div><h1>${nf.format(IDX.hotels.length)} hotels, ${IDX.brands.length} brands</h1>
      <p class="lede">The hotel inventory behind the index’s largest category, worth 27 of 100 points. Pick a brand to see where it operates.</p></div></div>
      <div class="panel filters">
        <label>Search<input type="search" id="hq" placeholder="Hotel name or area"></label>
        <label>Metro<select id="hm"><option value="">All metros</option>${[...IDX.metros].sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${esc(m.id)}" ${m.id === st.metro ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>
        <label>Tier<select id="ht"><option value="">All tiers</option>${tiers.map((t) => `<option value="${esc(t)}" ${t === st.tier ? "selected" : ""}>${esc(tierLabel(t))}</option>`).join("")}</select></label>
      </div>
      <h2>Brands</h2>
      <div class="brands" id="brands"></div>
      <h2 id="hh">Hotels</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Hotel</th><th>Brand</th><th>Metro</th><th>Area</th></tr></thead><tbody id="hbody"></tbody></table></div>`;
    function render() {
      const brands = IDX.brands.filter((b) => (!st.tier || b.t === st.tier) && (!st.metro || b.metros.includes(st.metro))).sort((a, b) => b.hotels - a.hotels);
      $("#brands").innerHTML = brands.map((b) => `<button type="button" class="brand-card" data-b="${esc(b.n)}" aria-pressed="${st.brand === b.n}"><b>${esc(b.n)}</b><span>${b.hotels} hotels in ${b.metros.length} metros</span> <span class="tier ${esc(b.t)}">${esc(tierLabel(b.t))}</span></button>`).join("");
      const needle = st.q.toLowerCase();
      const hs = IDX.hotels.filter((h) => (!st.brand || h.b === st.brand) && (!st.metro || h.m === st.metro) && (!st.tier || h.t === st.tier) && (!needle || (h.n + " " + (h.loc || "")).toLowerCase().includes(needle)));
      $("#hh").textContent = `${hs.length} hotels${st.brand ? " from " + st.brand : ""}`;
      $("#hbody").innerHTML = hs.map((h) => { const p = photo(h.m); return `<tr><td>${ext(h.url, h.n)}${h.st && h.st !== "open" ? ` <span class="tier">${esc(h.st)}</span>` : ""}</td><td><span class="tier ${esc(h.t)}">${esc(h.b)}</span></td><td><div class="mcell">${p ? img(p, 330, "thumb round", "") : ""}<a href="#/metro/${esc(h.m)}">${esc(IDX.byId[h.m]?.name || h.m)}</a></div></td><td class="small">${esc(h.loc || "")}</td></tr>`; }).join("") || `<tr><td colspan="4" class="loading">No hotels match these filters.</td></tr>`;
      $$("#brands [data-b]").forEach((b) => b.addEventListener("click", () => { st.brand = st.brand === b.dataset.b ? "" : b.dataset.b; render(); }));
    }
    $("#hq").addEventListener("input", (e) => { st.q = e.target.value; render(); });
    $("#hm").addEventListener("change", (e) => { st.metro = e.target.value; render(); });
    $("#ht").addEventListener("change", (e) => { st.tier = e.target.value; render(); });
    render();
  }

  // ---------- Votes ----------
  function viewVotes(q) {
    setTitle("Community votes");
    const scopes = Object.keys(COM.votes);
    const cur = scopes.includes(q.get("r")) ? q.get("r") : scopes[0];
    const v = COM.votes[cur];
    const rk = COM.rankings.find((r) => r.scope === cur);
    const maxSp = Math.max(1, ...v.rows.map((r) => r.sp || 0));
    const leader = v.rows[0], lp = leader && (photo(leader.id) || (leader.img && { src: () => leader.img.f, full: leader.img.f, ...leader.img }));
    main.innerHTML = `
      <div class="page-head"><div><h1>What the community votes for</h1>
      <p class="lede">Metroportal Community lets visitors vote for their favourite towers, hotels and developments. Aggregate counts as of ${new Date(COM.asOf).toLocaleDateString("en", { dateStyle: "long" })}. Community votes don’t change the index.</p></div></div>
      <div class="presets" role="tablist" style="margin:0 0 1rem">${scopes.map((s) => `<a class="chip" role="tab" aria-selected="${s === cur}" aria-pressed="${s === cur}" href="#/votes?r=${esc(s)}">${esc(COM.votes[s].title)}</a>`).join("")}</div>
      ${lp ? `<a class="card-photo ph" href="#" data-lead style="aspect-ratio:21/8;margin-bottom:1rem">${img(lp, 1280, "", "", true)}<span class="badge">Leader</span><span class="body"><b style="font-size:1.5rem">${esc(leader.n)}</b><span>${esc(leader.c)}, ${esc(leader.co)}, ${fmt(leader.sp, 1)}% support</span></span></a>` : ""}
      <div class="panel">
        <div class="panel-pad" style="padding-bottom:.4rem"><h2 style="margin:0">${esc(v.title)}</h2>
        <p class="small" style="margin:.3rem 0 .4rem">${v.ballots} ballots, ${v.rows.length} entries with votes. ${esc(rk?.rule || "")} Support is the share of ballots that include an entry.</p></div>
        <div id="ballots">${v.rows.map((r, i) => { const p = photo(r.id) || (r.img && { src: () => r.img.f, full: r.img.f }); return `<div class="ballot"><span class="rank">${r.r}</span>${p ? `<span class="ph thumb" style="overflow:hidden">${img(p, 330, "thumb", "")}</span>` : '<span class="thumb"></span>'}<span><a href="#" data-i="${i}">${esc(r.n)}</a><div class="small">${esc(r.c)}, ${esc(r.co)}${r.h ? `, ${r.h} m` : ""}</div></span><span class="track"><i style="width:${(r.sp / maxSp) * 100}%;animation-delay:${Math.min(i, 30) * 15}ms"></i></span><span class="num" style="text-align:right">${fmt(r.sp, 1)}%</span></div>`; }).join("") || '<p class="loading" style="padding:1rem 1.1rem">No votes yet in this ranking.</p>'}</div>
      </div>
      <h2>Rules</h2><p>${esc(COM.methodology.votingLimits)}</p>
      <ul>${(COM.methodology.rankingRules || []).map((x) => `<li><p>${esc(x)}</p></li>`).join("")}</ul>
      <p class="small">To vote, visit ${ext("https://mpc.vstxx.com", "Metroportal Community")}.</p>`;
    const open = (r) => {
      const entry = COM.byId[r.id] || COM.entries.find((x) => x.n === r.n && x.c === r.c) || { id: r.id, n: r.n, c: r.c, co: r.co, h: r.h, y: r.y, s: r.s };
      if (!photo(entry.id) && r.img) LOCAL[entry.id] = [r.img];
      entryModal({ ...entry, v: r.v, r: r.r, sp: r.sp });
    };
    $$("#ballots [data-i]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); open(v.rows[+a.dataset.i]); }));
    $("[data-lead]")?.addEventListener("click", (e) => { e.preventDefault(); open(leader); });
  }

  // ---------- Data ----------
  function viewData() {
    setTitle("Data and licences");
    const s = IDX.stats;
    const files = [
      ["Index rankings", "raw/index/rankings.csv", "CC BY 4.0"], ["Metropolitan areas", "raw/index/metros.csv", "CC BY 4.0"], ["Category scores", "raw/index/category-scores.csv", "CC BY 4.0"],
      ["Component scores", "raw/index/component-scores.csv", "CC BY 4.0"], ["Hotel inventory", "raw/index/hotels.csv", "CC BY 4.0"], ["Hotel brands", "raw/index/brands.csv", "CC BY 4.0"],
      ["Skyline counts", "raw/index/skyline.csv", "CC BY 4.0"], ["Methodology", "raw/index/methodology.md", "CC BY 4.0"], ["Community catalogue", "raw/community/catalogue.csv", "CC BY-SA 4.0"],
      ["Skyscraper database", "raw/community/skyscrapers.csv", "CC BY-SA 4.0"], ["Community hotels", "raw/community/hotels.csv", "CC BY-SA 4.0"], ["Cities", "raw/community/cities.csv", "CC BY-SA 4.0"],
      ["Community rankings", "raw/community/rankings.csv", "CC BY 4.0"], ["Photo credits (mirror)", "raw/images/credits.csv", "Per image"], ["Photo credits (Wikimedia Commons)", "data/wiki-images.json", "Per image"],
    ];
    main.innerHTML = `
      <div class="page-head"><div><h1>Data and licences</h1>
      <p class="lede">Everything here comes from Metroportal’s public data mirror, model ${esc(IDX.model)}, data as of ${esc(IDX.updated)}. The research behind it draws on ${nf.format(s.sourceObservations)} observations from ${nf.format(s.distinctPublishers)} publishers.</p></div></div>
      <dl class="kpis">
        <div><dt>Metros scored</dt><dd>${s.scoredMetros}</dd></div><div><dt>Countries</dt><dd>${s.countries}</dd></div>
        <div><dt>Scored components</dt><dd>${s.scoredComponents}</dd></div><div><dt>Fields per metro</dt><dd>${s.requiredFieldsPerMetro}</dd></div>
        <div><dt>Hotels tracked</dt><dd>${nf.format(s.trackedHotels)}</dd></div><div><dt>Catalogue entries</dt><dd>${nf.format(COM.entries.length)}</dd></div>
        <div><dt>Photos</dt><dd>${nf.format(Object.keys(LOCAL).length + Object.keys(WIKI).length)}</dd></div>
      </dl>
      <h2>Download</h2>
      <p>Get the whole site as one zip (about 45 MB, with every photo and data file). Unzip it, run <code>python -m http.server</code> in the folder, then open <code>http://localhost:8000</code>.</p>
      <p><a class="btn" href="https://github.com/upwraps/metro-atlas/releases/latest/download/metro-atlas.zip">Download Metro Atlas (.zip)</a></p>
      <div class="tbl-wrap"><table><thead><tr><th>Dataset</th><th>File</th><th>Licence</th></tr></thead><tbody>
        ${files.map(([n, f, l]) => `<tr><td>${esc(n)}</td><td><a href="${esc(f)}" download>${esc(f.split("/").pop())}</a></td><td>${esc(l)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="small">The large evidence registers (observations, source evidence, input register) and the JSON editions are in the ${ext("https://github.com/vstxx/metroportal-public", "original repository")}. The bundles this site loads are in <code>data/</code>.</p>
      <h2>Weights in the official model</h2>
      <div class="panel panel-pad bars" style="max-width:560px">${CATS.map((k) => `<div class="bar-row"><span>${esc(SHORT[k])}</span><span class="track"><i style="width:${(IDX.weights[k] / 0.27) * 100}%;background:${color(k)}"></i></span><span class="num small" style="text-align:right">${Math.round(IDX.weights[k] * 100)}%</span></div>`).join("")}</div>
      <h2>Licences and credit</h2>
      <p>Index data, scores, weights and methodology are © Metroportal under ${ext("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Credit: Metroportal, Metropolitan Prestige Index, model ${esc(IDX.model)}, ${ext("https://mp.vstxx.com/", "mp.vstxx.com")}.</p>
      <p>Community catalogue entries are under ${ext("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}. Most are adapted from Wikipedia building lists. This site’s reshaped copies of those files are shared under the same licence.</p>
      <p>Photos come from Wikimedia Commons. Some are copies from the Metroportal mirror; the rest are the lead photos of the matching Wikipedia articles, shown from Wikimedia’s servers. Only files under a Creative Commons or public-domain licence are used. Each photo is credited where it appears, with its author, licence and file page.</p>
      <p>Changes made here: the data was reshaped into compact bundles. Custom rankings are recomputed in your browser from the published category scores; with the official weights the published ranking is shown. Third-party figures belong to their original publishers, named in the evidence files.</p>
      <h2>About this site</h2>
      <p>Metro Atlas is an independent, unofficial explorer. It is not run by or affiliated with Metroportal; its colour themes follow the Metroportal research site so the two feel familiar side by side. For the official index, methodology and APIs, visit ${ext("https://mp.vstxx.com/", "Metroportal")}. Source code: ${ext("https://github.com/upwraps/metro-atlas", "GitHub")}.</p>`;
  }

  function viewNotFound() {
    setTitle("Not found");
    main.innerHTML = `<div class="page-head"><div><h1>Nothing at this address</h1><p class="lede">The page may have moved. <a href="#/">Go to the rankings</a>.</p></div></div>`;
  }

  // ---------- Boot ----------
  load().then(() => { addEventListener("hashchange", route); route(); }).catch((e) => {
    main.innerHTML = `<div class="page-head"><div><h1>The data didn’t load</h1><p class="lede">${esc(e.message)}. Reload the page. If you opened the file directly from disk, serve the folder over HTTP instead.</p></div></div>`;
  });
})();
