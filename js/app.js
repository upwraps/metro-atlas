/* Metro Atlas: a static explorer for Metroportal open data. No build step, no dependencies. */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const main = $("#main");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = new Intl.NumberFormat("en");
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? "–" : n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d }));
  const fmtPop = (n) => (n == null ? "–" : n >= 1e6 ? fmt(n / 1e6, 1) + " million" : nf.format(n));
  const fmtMoney = (n) => (n == null ? "–" : n >= 1e12 ? "$" + fmt(n / 1e12, 2) + " trillion" : n >= 1e9 ? "$" + fmt(n / 1e9, 0) + " billion" : "$" + nf.format(Math.round(n)));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
  const ext = (u, label) => (safeUrl(u) ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(label)}</a>` : esc(label));

  // ---------- Theme ----------
  const themeBtn = $("#theme");
  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === "dark" ? "☀" : "☾";
    themeBtn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
  };
  applyTheme(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  themeBtn.addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", t);
    applyTheme(t);
  });

  // ---------- Data ----------
  let IDX, COM, GAL, IMG = {};
  const CATS = ["hospitalityLuxury", "economicCommand", "connectivity", "skylineArchitecture", "governanceInstitutions", "cultureTourism", "knowledgeInnovation", "urbanQualityPublicRealm"];
  const SHORT = { hospitalityLuxury: "Hospitality", economicCommand: "Economy", connectivity: "Connectivity", skylineArchitecture: "Skyline", governanceInstitutions: "Governance", cultureTourism: "Heritage & events", knowledgeInnovation: "Knowledge", urbanQualityPublicRealm: "Air quality" };
  const color = (k) => `var(--c-${k})`;
  let OFFICIAL = {};
  let weights = {};
  const PRESETS = [
    { id: "official", label: "Official", w: null },
    { id: "equal", label: "Equal weights", w: Object.fromEntries(CATS.map((k) => [k, 12.5])) },
    { id: "business", label: "Business trip", w: { economicCommand: 40, connectivity: 25, governanceInstitutions: 15, knowledgeInnovation: 20 } },
    { id: "visitor", label: "City break", w: { hospitalityLuxury: 30, cultureTourism: 35, urbanQualityPublicRealm: 20, connectivity: 15 } },
    { id: "skyline", label: "Skyline only", w: { skylineArchitecture: 100 } },
    { id: "liveable", label: "Clean air first", w: { urbanQualityPublicRealm: 45, cultureTourism: 20, knowledgeInnovation: 20, governanceInstitutions: 15 } },
  ];

  async function load() {
    const [a, b, c] = await Promise.all(["data/index.json", "data/community.json", "data/gallery.json"].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + " returned " + r.status); return r.json(); })));
    IDX = a; COM = b; GAL = c;
    for (const g of GAL) (IMG[g.subject] ||= []).push(g);
    OFFICIAL = Object.fromEntries(CATS.map((k) => [k, Math.round(IDX.weights[k] * 100)]));
    IDX.byId = Object.fromEntries(IDX.metros.map((m) => [m.id, m]));
    COM.towers = COM.entries.filter((e) => e.k === "s");
  }

  // ---------- Scoring ----------
  const sumW = (w) => CATS.reduce((s, k) => s + (w[k] || 0), 0);
  function score(m, w = weights) {
    const t = sumW(w) || 1;
    return CATS.reduce((s, k) => s + (w[k] || 0) * (m.cats[k] ?? 0), 0) / t;
  }
  function ranked(w = weights) {
    if (isOfficial(w)) return IDX.metros.map((m) => ({ m, s: m.score, r: m.rank })).sort((a, b) => a.r - b.r);
    const rows = IDX.metros.map((m) => ({ m, s: score(m, w) })).sort((a, b) => b.s - a.s);
    let prev = null, r = 0;
    rows.forEach((x, i) => { const v = Math.round(x.s * 100); if (v !== prev) r = i + 1; prev = v; x.r = r; });
    return rows;
  }
  const isOfficial = (w) => CATS.every((k) => (w[k] || 0) === OFFICIAL[k]);
  const wParam = (w) => CATS.map((k) => +(w[k] || 0).toFixed(1)).join(",");
  function readW(q) {
    const raw = q.get("w");
    if (!raw) return { ...OFFICIAL };
    const parts = raw.split(",").map(Number);
    if (parts.length !== CATS.length || parts.some((x) => isNaN(x) || x < 0)) return { ...OFFICIAL };
    return Object.fromEntries(CATS.map((k, i) => [k, Math.min(100, parts[i])]));
  }

  // ---------- Tooltip ----------
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true; tip.setAttribute("role", "status");
  document.body.append(tip);
  const showTip = (html, x, y) => { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 8, x + 14) + "px"; tip.style.top = y + 14 + "px"; };
  const hideTip = () => (tip.hidden = true);

  // ---------- Modal ----------
  const modal = $("#modal");
  let lastFocus = null;
  function openModal(html) {
    lastFocus = document.activeElement;
    $(".modal-body", modal).innerHTML = html;
    modal.hidden = false;
    $(".close", modal).focus();
  }
  function closeModal() { modal.hidden = true; lastFocus?.focus(); }
  modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest(".close")) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  const credit = (g) => g ? `Photo: ${esc(g.a || "unknown")}, ${ext(g.lu, g.l)}, via ${ext(g.s, "Wikimedia Commons")}` : "";

  function towerModal(e) {
    const g = (IMG[e.id] || [])[0];
    const metro = e.m && IDX.byId[e.m];
    openModal(`
      <h2 id="modal-title" style="margin:0 2rem 0 0">${esc(e.n)}</h2>
      <p class="small">${esc(e.c)}, ${esc(e.co)}${metro ? `, in the <a href="#/metro/${esc(metro.id)}">${esc(metro.name)}</a> metro` : ""}</p>
      ${g ? `<figure class="photo"><img src="${esc(g.f)}" alt="${esc(e.n)}"><figcaption>${credit(g)}</figcaption></figure>` : ""}
      <dl class="facts">
        ${e.h ? `<div><dt>Height</dt><dd>${e.h} m</dd></div>` : ""}
        ${e.y ? `<div><dt>Completed</dt><dd>${e.y}</dd></div>` : ""}
        ${e.f ? `<div><dt>Note</dt><dd style="font-size:1rem">${esc(e.f)}</dd></div>` : ""}
        <div><dt>Community votes</dt><dd>${e.v || 0}${e.r ? `<small>Rank ${e.r}, ${e.sp}% support</small>` : ""}</dd></div>
      </dl>
      <p class="small">Source: ${ext(e.s, (safeUrl(e.s) || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || "not listed")}</p>`);
  }

  // ---------- Router ----------
  function route() {
    const [path, qs] = location.hash.replace(/^#\/?/, "").split("?");
    const q = new URLSearchParams(qs || "");
    const [page, arg] = path.split("/");
    $$(".top nav a").forEach((a) => {
      const p = a.getAttribute("href").replace(/^#\/?/, "");
      a.toggleAttribute("aria-current", p === (page === "metro" ? "" : page || ""));
      if (a.hasAttribute("aria-current")) a.setAttribute("aria-current", "page");
    });
    hideTip();
    const views = { "": viewHome, metro: viewMetro, compare: viewCompare, towers: viewTowers, hotels: viewHotels, votes: viewVotes, data: viewData };
    (views[page] || viewNotFound)(q, arg ? decodeURIComponent(arg) : undefined);
    if (!(page === "" && q.has("w") && document.body.dataset.page === "home")) window.scrollTo(0, 0);
    document.body.dataset.page = page || "home";
  }
  function setTitle(t) { document.title = t ? `${t}: Metro Atlas` : "Metro Atlas: an explorer for the Metropolitan Prestige Index"; }

  // ---------- Home ----------
  function viewHome(q) {
    setTitle("");
    weights = readW(q);
    main.innerHTML = `
      <section class="hero">
        <h1>Rebuild the city ranking<br>with your own weights</h1>
        <p class="lede">The Metropolitan Prestige Index scores ${IDX.metros.length} of the world’s largest metros on eight categories, from luxury hotels to air connections. Each tower below is one metro, stacked by what earns it points. Move the sliders and watch the skyline reorder.</p>
        <div class="hero-grid">
          <div>
            <div class="skyline-wrap"><svg class="skyline" id="skyline" viewBox="0 0 1000 440" role="img" aria-label="Skyline chart of metro scores"></svg></div>
            <ul class="legend">${CATS.map((k) => `<li><i style="background:${color(k)}"></i>${esc(IDX.catLabels[k])}</li>`).join("")}</ul>
          </div>
          <form class="mixer" id="mixer" onsubmit="return false">
            <h2>Category weights</h2>
            <p class="small" style="margin:0" id="wsum"></p>
            ${CATS.map((k) => `<label class="row" for="w-${k}"><span class="sw" style="background:${color(k)}"></span><span>${esc(SHORT[k])}<input type="range" id="w-${k}" data-k="${k}" min="0" max="50" step="1" value="${weights[k]}"></span><output id="o-${k}">${Math.round(weights[k])}</output></label>`).join("")}
            <div class="presets" role="group" aria-label="Presets">${PRESETS.map((p) => `<button type="button" class="chip" data-preset="${p.id}">${esc(p.label)}</button>`).join("")}</div>
            <div class="btns"><button type="button" class="btn" id="share">Copy link to these weights</button></div>
          </form>
        </div>
      </section>
      <h2 id="rank-h">Ranking</h2>
      <p class="small" id="rank-note"></p>
      <div class="tbl-wrap"><table>
        <thead><tr><th class="r">Rank</th><th>Metro</th><th class="r">Score</th><th>Score by category</th><th class="r">Population</th><th class="r">Towers 150 m+</th></tr></thead>
        <tbody id="rank-body"></tbody></table></div>
      <p class="small">Scores are the index’s published category scores (0–100), combined with the weights above. With the official weights you see the published scores and ranks; custom weights are recomputed from category scores rounded to one decimal, so they can differ by a few hundredths. Methodology: <a href="#/data">data and licences</a>.</p>`;

    buildSkyline();
    updateHome(false);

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
      const url = location.href;
      try { await navigator.clipboard.writeText(url); e.target.textContent = "Link copied"; }
      catch { e.target.textContent = "Copy the address bar"; }
      setTimeout(() => (e.target.textContent = "Copy link to these weights"), 2000);
    });
  }

  const SK = { W: 1000, H: 440, base: 410, top: 40 };
  function buildSkyline() {
    const svg = $("#skyline");
    const n = IDX.metros.length, slot = SK.W / n, tw = slot * 0.72;
    let html = `<line class="ground" x1="0" x2="${SK.W}" y1="${SK.base}" y2="${SK.base}"/>`;
    for (const m of IDX.metros) {
      html += `<g class="tower" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="${esc(m.name)}">
        ${CATS.map((k) => `<rect data-k="${k}" x="0" width="${tw}" y="${SK.base}" height="0" fill="${color(k)}"/>`).join("")}
        <rect class="outline" x="0" width="${tw}" y="${SK.base}" height="0" fill="none"/>
        <text class="nm" transform="rotate(-90)" x="0" y="${tw / 2 + 4}"></text>
        <text class="rk" x="${tw / 2}" y="${SK.base + 16}"></text>
      </g>`;
    }
    svg.innerHTML = html;
    const go = (g) => (location.hash = "#/metro/" + g.dataset.id);
    $$(".tower", svg).forEach((g) => {
      g.addEventListener("click", () => go(g));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter") go(g); });
      g.addEventListener("mousemove", (e) => {
        const m = IDX.byId[g.dataset.id];
        const r = ranked().find((x) => x.m.id === m.id);
        showTip(`<b>${r.r}. ${esc(m.name)}</b><br>${fmt(r.s, 1)} points${isOfficial(weights) ? "" : ` (official rank ${m.rank})`}`, e.clientX, e.clientY);
      });
      g.addEventListener("mouseleave", hideTip);
    });
  }

  function updateHome(pushUrl) {
    const rows = ranked();
    const n = rows.length, slot = SK.W / n, tw = slot * 0.72;
    const t = sumW(weights) || 1;
    const scale = (SK.base - SK.top) / Math.max(1, rows[0].s);
    const svg = $("#skyline");
    rows.forEach((x, i) => {
      const g = $(`.tower[data-id="${x.m.id}"]`, svg);
      g.style.transform = `translate(${i * slot + (slot - tw) / 2}px, 0)`;
      let y = SK.base;
      for (const k of CATS) {
        const raw = CATS.reduce((s, c) => s + (weights[c] || 0) * (x.m.cats[c] ?? 0) / t, 0) || 1;
        const h = ((weights[k] || 0) * (x.m.cats[k] ?? 0) / t) * (x.s / raw) * scale;
        y -= h;
        const rect = $(`rect[data-k="${k}"]`, g);
        rect.style.y = y + "px"; rect.style.height = h + "px";
      }
      const o = $(".outline", g); o.style.y = y + "px"; o.style.height = SK.base - y + "px";
      const nm = $(".nm", g);
      nm.textContent = i < 12 ? x.m.name : "";
      nm.setAttribute("x", -(y - 6));
      nm.setAttribute("text-anchor", "start");
      nm.classList.toggle("moved", x.r !== x.m.rank);
      $(".rk", g).textContent = x.r;
      g.setAttribute("aria-label", `${x.r}. ${x.m.name}, ${fmt(x.s, 1)} points`);
    });
    // vertical names above towers: rotate(-90) maps x->-y, so position via x attr = -(top-6)
    $$(".nm", svg).forEach((el) => el.setAttribute("dx", "0"));

    const total = sumW(weights);
    $("#wsum").textContent = total === 0 ? "Set at least one weight above zero." : `Weights are shares of ${fmt(total)}, so only their proportions matter.`;
    const off = isOfficial(weights);
    $$("[data-preset]").forEach((b) => {
      const p = PRESETS.find((x) => x.id === b.dataset.preset);
      const pw = p.w ? Object.fromEntries(CATS.map((k) => [k, p.w[k] || 0])) : OFFICIAL;
      b.setAttribute("aria-pressed", CATS.every((k) => weights[k] === pw[k]));
    });
    $("#rank-h").textContent = off ? "Official ranking" : "Your ranking";
    $("#rank-note").textContent = off ? `Model ${IDX.model}, data as of ${IDX.updated}.` : "Arrows show the change from the official rank.";

    $("#rank-body").innerHTML = rows.map((x) => {
      const d = x.m.rank - x.r;
      const delta = off || d === 0 ? "" : `<span class="delta ${d > 0 ? "up" : "down"}" aria-label="${d > 0 ? "up" : "down"} ${Math.abs(d)}">${d > 0 ? "▲" : "▼"}${Math.abs(d)}</span>`;
      const stack = CATS.map((k) => `<span style="width:${((weights[k] || 0) * (x.m.cats[k] ?? 0) / t)}%;background:${color(k)}" title="${esc(SHORT[k])}: ${x.m.cats[k]}"></span>`).join("");
      return `<tr class="link" data-id="${esc(x.m.id)}"><td class="r"><span class="rank">${x.r}</span>${delta}</td>
        <td><a href="#/metro/${esc(x.m.id)}">${esc(x.m.name)}</a><div class="small">${esc(x.m.country)}</div></td>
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
    const cur = ranked(weights.hospitalityLuxury !== undefined ? weights : OFFICIAL);
    const custom = weights.hospitalityLuxury !== undefined && !isOfficial(weights) ? cur.find((x) => x.m.id === id) : null;
    const towers = COM.towers.filter((t) => t.m === id && t.h).sort((a, b) => b.h - a.h);
    const hotels = IDX.hotels.filter((h) => h.m === id);
    const g = m.img || (IMG[id] || [])[0];
    const met = m.metrics;
    const byCat = {};
    for (const c of m.components) (byCat[c.c] ||= []).push(c);
    const neighbours = IDX.metros.filter((x) => Math.abs(x.rank - m.rank) <= 2 && x.id !== m.id);

    main.innerHTML = `
      <p class="crumb"><a href="#/">Ranking</a> / ${esc(m.country)}</p>
      <div class="metro-head">
        <div>
          <h1>${esc(m.name)}</h1>
          <div class="bigrank"><b class="num">${m.rank}</b><span>of ${IDX.metros.length} in the official index, ${fmt(m.score, 2)} points${custom ? `<br>${custom.r} with your weights` : ""}</span></div>
          <div class="stack" style="width:100%;height:16px;margin-top:1.2rem" aria-hidden="true">${CATS.map((k) => `<span style="width:${IDX.weights[k] * m.cats[k]}%;background:${color(k)}"></span>`).join("")}</div>
          <p class="small">Bar length is the official score out of 100, split by category points.</p>
          <p><a class="btn ghost" href="#/compare?a=${esc(id)}&b=${esc(m.rank === 1 ? IDX.metros[1].id : IDX.metros[0].id)}">Compare with another metro</a></p>
        </div>
        ${g ? `<figure class="photo"><img src="${esc(g.f)}" alt="${esc(m.name)} skyline"><figcaption>${credit(g)}</figcaption></figure>` : ""}
      </div>
      <dl class="facts">
        <div><dt>Metro population, 2025</dt><dd>${fmtPop(m.pop)}<small>${m.pop2015 ? `${m.pop > m.pop2015 ? "+" : ""}${fmt((m.pop / m.pop2015 - 1) * 100, 1)}% since 2015` : ""}</small></dd></div>
        <div><dt>City proper</dt><dd>${fmtPop(m.cityPop)}<small>${esc(m.cityPopSrc || "")}</small></dd></div>
        <div><dt>Area</dt><dd>${nf.format(m.area)} km²<small>${nf.format(m.density)} people per km²</small></dd></div>
        <div><dt>Metro GDP</dt><dd>${fmtMoney(met.metroGdp?.v)}<small>${met.metroGdp ? esc(met.metroGdp.y) + ", PPP" : ""}</small></dd></div>
        <div><dt>GDP per resident</dt><dd>${fmtMoney(met.metroGdpPerCapita?.v)}</dd></div>
        <div><dt>GaWC world city class</dt><dd>${esc(met.gawc?.v ?? "–")}</dd></div>
        <div><dt>Direct air destinations</dt><dd>${met.airDestinations?.v ?? "–"}</dd></div>
        <div><dt>Towers 150 m and taller</dt><dd>${m.sky["150"] ?? "–"}<small>${m.sky["200"] ?? 0} at 200 m+, ${m.sky["300"] ?? 0} at 300 m+</small></dd></div>
        <div><dt>PM2.5 air pollution</dt><dd>${met.pm25 ? fmt(met.pm25.v, 1) + " µg/m³" : "–"}<small>${met.pm25 ? "WHO guideline is 5" : ""}</small></dd></div>
      </dl>

      <h2>How the score is made</h2>
      <p class="small">Open a category to see the components and the rule behind each.</p>
      <div class="cats">${CATS.map((k) => {
        const comps = byCat[k] || [];
        return `<details class="cat"><summary><span><b>${esc(IDX.catLabels[k])}</b> <span class="small">${Math.round(IDX.weights[k] * 100)}% weight</span></span>
          <span class="num r"><b>${m.cats[k]}</b></span><span class="bar"><i style="width:${m.cats[k]}%;background:${color(k)}"></i></span><span class="small pts num">${fmt(IDX.weights[k] * m.cats[k], 1)} pts</span></summary>
          <div class="inner">${comps.map((c) => `<div class="comp"><span>${esc(c.label)}</span><span class="num r">${c.p ?? "–"}</span><span class="small num r">${Math.round(c.w * 100)}%</span><p>${esc(c.ns ? "Not scored: " + c.ns : c.rule)}</p></div>`).join("") || '<p class="small">No component detail published.</p>'}</div></details>`;
      }).join("")}</div>

      ${towers.length ? `<h2>Tallest towers in the catalogue</h2>
        <p class="small">${towers.length} towers with a known height; bars start at 120 m. Select a bar for details.</p>
        <div class="towers-chart" id="tchart">${towers.slice(0, 60).map((t, i) => `<button type="button" data-i="${i}" style="height:${Math.max(4, ((t.h - 120) / (towers[0].h - 120)) * 100)}%" aria-label="${esc(t.n)}, ${t.h} m"></button>`).join("")}</div>
        <ul class="plain" style="margin-top:1rem">${towers.slice(0, 8).map((t, i) => `<li><a href="#" data-t="${i}">${esc(t.n)}</a><span class="num">${t.h} m${t.y ? ", " + t.y : ""}</span></li>`).join("")}</ul>
        <p><a href="#/towers?metro=${esc(id)}">See all towers in ${esc(m.name)}</a></p>` : ""}

      <div class="cols">
        <section><h2>Luxury hotels tracked</h2>
          ${hotels.length ? `<ul class="plain">${hotels.slice(0, 14).map((h) => `<li>${ext(h.url, h.n)}<span class="tier ${esc(h.t)}">${esc(h.b)}</span></li>`).join("")}</ul>
          ${hotels.length > 14 ? `<p><a href="#/hotels?metro=${esc(id)}">All ${hotels.length} hotels</a></p>` : ""}` : '<p class="small">No tracked luxury hotels.</p>'}
        </section>
        <section><h2>Airports and universities</h2>
          <ul class="plain">${m.airports.map((a) => `<li>${esc(a.n)}<span class="num">${esc(a.iata || "")}</span></li>`).join("") || "<li>None listed</li>"}</ul>
          ${m.unis.length ? `<h3>Ranked universities</h3><ul class="plain">${m.unis.map((u) => `<li>${ext(u.s, u.n)}<span class="num">#${esc(u.rank)}</span></li>`).join("")}</ul>` : ""}
        </section>
        ${m.heritage.length ? `<section><h2>World Heritage</h2><ul class="plain">${m.heritage.map((h) => `<li>${ext(h.s, h.n)}<span class="num">${esc(h.y || "")}</span></li>`).join("")}</ul></section>` : ""}
      </div>

      <h2>Nearby in the ranking</h2>
      <ul class="plain">${neighbours.map((x) => `<li><a href="#/metro/${esc(x.id)}">${x.rank}. ${esc(x.name)}</a><span class="num">${fmt(x.score, 1)}</span></li>`).join("")}</ul>
      <p class="small">Original profile and evidence: ${ext(m.links.page, "Metroportal page")}, ${ext(m.links.evidence, "evidence file")}.</p>`;

    const open = (i) => towerModal(towers[i]);
    $$("#tchart button").forEach((b) => {
      b.addEventListener("click", () => open(+b.dataset.i));
      b.addEventListener("mousemove", (e) => { const t = towers[+b.dataset.i]; showTip(`<b>${esc(t.n)}</b><br>${t.h} m${t.y ? ", " + t.y : ""}`, e.clientX, e.clientY); });
      b.addEventListener("mouseleave", hideTip);
    });
    $$("[data-t]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); open(+a.dataset.t); }));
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
    const rows = [
      ["Official rank", a.rank, b.rank, true], ["Score", a.score, b.score], ...CATS.map((k) => [IDX.catLabels[k], a.cats[k], b.cats[k]]),
      ["Population (millions)", a.pop / 1e6, b.pop / 1e6], ["Towers 150 m+", a.sky["150"], b.sky["150"]], ["Air destinations", a.metrics.airDestinations?.v, b.metrics.airDestinations?.v],
      ["GDP per resident ($)", a.metrics.metroGdpPerCapita?.v, b.metrics.metroGdpPerCapita?.v], ["Tracked luxury hotels", IDX.hotels.filter((h) => h.m === a.id).length, IDX.hotels.filter((h) => h.m === b.id).length],
    ];
    main.innerHTML = `
      <h1 style="margin-top:2rem">Compare two metros</h1>
      <div class="cmp-pick">
        <label class="small">First metro<br><select id="ca">${opts(a)}</select></label>
        <label class="small">Second metro<br><select id="cb">${opts(b)}</select></label>
        <button class="btn ghost" id="swap" type="button">Swap</button>
      </div>
      <div class="cmp-grid">
        <svg class="radar" viewBox="-50 0 560 400" role="img" aria-label="Radar chart of category scores for ${esc(a.name)} and ${esc(b.name)}">
          ${[25, 50, 75, 100].map((v) => `<polygon class="grid" points="${CATS.map((_, i) => pt(i, v).join(",")).join(" ")}"/>`).join("")}
          ${CATS.map((k, i) => { const [x, y] = pt(i, 100); const [lx, ly] = pt(i, 118); return `<line class="grid" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/><text x="${lx}" y="${ly}" text-anchor="${lx < cx - 5 ? "end" : lx > cx + 5 ? "start" : "middle"}" dominant-baseline="middle">${esc(SHORT[k])}</text>`; }).join("")}
          <polygon points="${poly(a)}" fill="var(--steel)" fill-opacity=".25" stroke="var(--steel)" stroke-width="2"/>
          <polygon points="${poly(b)}" fill="var(--sodium)" fill-opacity=".3" stroke="var(--sodium)" stroke-width="2"/>
        </svg>
        <div class="tbl-wrap"><table><thead><tr><th></th><th class="r" style="color:var(--steel)">${esc(a.name)}</th><th class="r" style="color:var(--sodium-ink)">${esc(b.name)}</th><th class="r">Difference</th></tr></thead><tbody>
          ${rows.map(([l, x, y, lowerBetter]) => { const d = x != null && y != null ? x - y : null; const good = d == null ? "" : (lowerBetter ? d < 0 : d > 0) ? "up" : d === 0 ? "" : "down"; const dp = Math.abs(x) < 1000 ? 1 : 0; return `<tr><td>${esc(l)}</td><td class="r">${fmt(x, lowerBetter ? 0 : dp)}</td><td class="r">${fmt(y, lowerBetter ? 0 : dp)}</td><td class="r diff ${good}">${d == null ? "–" : (d > 0 ? "+" : "") + fmt(d, lowerBetter ? 0 : dp)}</td></tr>`; }).join("")}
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
    const st = { q: q.get("q") || "", co: q.get("country") || "", metro: q.get("metro") || "", min: +(q.get("min") || 0), from: +(q.get("from") || 0), to: +(q.get("to") || 0), photo: q.get("photo") === "1", sort: q.get("sort") || "h", dir: q.get("dir") || "desc", page: 0 };
    const tallest = all.reduce((a, b) => ((b.h || 0) > (a.h || 0) ? b : a));
    main.innerHTML = `
      <h1 style="margin-top:2rem">${nf.format(all.length)} skyscrapers</h1>
      <p class="lede">Every tower in the Community catalogue, from ${Math.min(...all.filter((t) => t.h).map((t) => t.h))} m to ${esc(tallest.n)} at ${tallest.h} m. Filter, sort, and open any tower for its source and photo.</p>
      <div class="filters">
        <label>Name or city<input type="search" id="fq" value="${esc(st.q)}" placeholder="Try Dubai or Tower"></label>
        <label>Country<select id="fco"><option value="">All countries</option>${countries.map((c) => `<option ${c === st.co ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label>Index metro<select id="fm"><option value="">Any</option>${[...IDX.metros].sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${esc(m.id)}" ${m.id === st.metro ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>
        <label>At least (m)<input type="number" id="fmin" min="0" step="10" value="${st.min || ""}" placeholder="150"></label>
        <label>Built from<input type="number" id="ffrom" min="1800" max="2100" value="${st.from || ""}" placeholder="1900"></label>
        <label>to<input type="number" id="fto" min="1800" max="2100" value="${st.to || ""}" placeholder="2026"></label>
        <label style="grid-auto-flow:column;align-items:center;gap:.4rem"><input type="checkbox" id="fph" ${st.photo ? "checked" : ""}> With photo</label>
      </div>
      <p class="small" id="tcount" aria-live="polite"></p>
      <div class="hist" id="hist" aria-hidden="true"></div><div class="hist-axis small"><span>1900 or earlier</span><span>Completions by five-year period</span><span>2030</span></div>
      <div class="tbl-wrap" style="margin-top:1.5rem"><table><thead><tr>
        <th></th><th data-s="n"><button>Name</button></th><th data-s="c"><button>City</button></th><th data-s="h" class="r"><button>Height</button></th><th data-s="y" class="r"><button>Year</button></th><th data-s="v" class="r"><button>Votes</button></th>
      </tr></thead><tbody id="tbody"></tbody></table></div>
      <div class="pager"><button class="btn ghost" id="prev" type="button">Previous</button><span id="pinfo"></span><button class="btn ghost" id="next" type="button">Next</button></div>`;

    const PER = 50;
    let rows = [];
    const sync = () => {
      const p = new URLSearchParams();
      if (st.q) p.set("q", st.q); if (st.co) p.set("country", st.co); if (st.metro) p.set("metro", st.metro);
      if (st.min) p.set("min", st.min); if (st.from) p.set("from", st.from); if (st.to) p.set("to", st.to); if (st.photo) p.set("photo", "1");
      if (st.sort !== "h" || st.dir !== "desc") { p.set("sort", st.sort); p.set("dir", st.dir); }
      history.replaceState(null, "", "#/towers" + (p.toString() ? "?" + p : ""));
    };
    function apply() {
      const needle = st.q.trim().toLowerCase();
      rows = all.filter((t) => (!needle || t.n.toLowerCase().includes(needle) || t.c.toLowerCase().includes(needle)) && (!st.co || t.co === st.co) && (!st.metro || t.m === st.metro)
        && (!st.min || (t.h || 0) >= st.min) && (!st.from || (t.y && t.y >= st.from)) && (!st.to || (t.y && t.y <= st.to)) && (!st.photo || IMG[t.id]));
      const s = st.sort, dir = st.dir === "asc" ? 1 : -1;
      rows.sort((a, b) => { const x = a[s] ?? (typeof b[s] === "string" ? "" : -Infinity), y = b[s] ?? (typeof a[s] === "string" ? "" : -Infinity); return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir || (b.h || 0) - (a.h || 0); });
      $("#tcount").textContent = `${nf.format(rows.length)} towers match${rows.length ? `, average height ${fmt(rows.reduce((s, t) => s + (t.h || 0), 0) / rows.filter((t) => t.h).length || 0)} m` : ""}.`;
      // histogram
      const bins = {}; for (let y = 1900; y <= 2030; y += 5) bins[y] = 0;
      for (const t of rows) if (t.y) bins[Math.max(1900, Math.min(2030, Math.floor(t.y / 5) * 5))]++;
      const mx = Math.max(1, ...Object.values(bins));
      $("#hist").innerHTML = Object.entries(bins).map(([y, c]) => `<div style="height:${(c / mx) * 100}%" title="${y}–${+y + 4}: ${c}"></div>`).join("");
      $$("th[data-s]").forEach((th) => th.setAttribute("aria-sort", th.dataset.s === st.sort ? (st.dir === "asc" ? "ascending" : "descending") : "none"));
      render(); sync();
    }
    function render() {
      const pages = Math.max(1, Math.ceil(rows.length / PER));
      st.page = Math.min(st.page, pages - 1);
      const slice = rows.slice(st.page * PER, st.page * PER + PER);
      $("#tbody").innerHTML = slice.map((t, i) => { const g = (IMG[t.id] || [])[0]; return `<tr class="link" data-i="${st.page * PER + i}">
        <td>${g ? `<img class="thumb" loading="lazy" src="${esc(g.f)}" alt="">` : ""}</td>
        <td><a href="#" data-open>${esc(t.n)}</a>${t.add ? ' <span class="tier">Community addition</span>' : ""}</td><td>${esc(t.c)}<div class="small">${esc(t.co)}</div></td>
        <td class="r">${t.h ? t.h + " m" : "–"}</td><td class="r">${t.y ?? "–"}</td><td class="r">${t.v || ""}</td></tr>`; }).join("") || `<tr><td colspan="6" class="empty">No towers match. Clear a filter to see more.</td></tr>`;
      $("#pinfo").textContent = `Page ${st.page + 1} of ${pages}`;
      $("#prev").disabled = st.page === 0; $("#next").disabled = st.page >= pages - 1;
    }
    $("#tbody").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-i]"); if (!tr) return; e.preventDefault(); towerModal(rows[+tr.dataset.i]); });
    let deb;
    const bind = (id, key, fn = (v) => v) => $(id).addEventListener("input", (e) => { clearTimeout(deb); deb = setTimeout(() => { st[key] = fn(e.target.type === "checkbox" ? e.target.checked : e.target.value); st.page = 0; apply(); }, 120); });
    bind("#fq", "q"); bind("#fco", "co"); bind("#fm", "metro"); bind("#fmin", "min", Number); bind("#ffrom", "from", Number); bind("#fto", "to", Number); bind("#fph", "photo");
    $$("th[data-s] button").forEach((b) => b.addEventListener("click", () => { const s = b.parentElement.dataset.s; st.dir = st.sort === s ? (st.dir === "asc" ? "desc" : "asc") : s === "n" || s === "c" ? "asc" : "desc"; st.sort = s; apply(); }));
    $("#prev").addEventListener("click", () => { st.page--; render(); $("#tcount").scrollIntoView({ block: "start" }); });
    $("#next").addEventListener("click", () => { st.page++; render(); $("#tcount").scrollIntoView({ block: "start" }); });
    apply();
  }

  // ---------- Hotels ----------
  function viewHotels(q) {
    setTitle("Hotels");
    const st = { brand: q.get("brand") || "", metro: q.get("metro") || "", tier: q.get("tier") || "", q: "" };
    const tiers = [...new Set(IDX.brands.map((b) => b.t))];
    const tierLabel = (t) => ({ ultraLuxury: "Ultra-luxury", luxury: "Luxury", upperUpscale: "Upper upscale" }[t] || t.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()));
    main.innerHTML = `
      <h1 style="margin-top:2rem">${nf.format(IDX.hotels.length)} high-end hotels, ${IDX.brands.length} brands</h1>
      <p class="lede">The hotel inventory behind the index’s largest category. Pick a brand to see where it operates.</p>
      <div class="filters">
        <label>Search<input type="search" id="hq" placeholder="Hotel name or area"></label>
        <label>Metro<select id="hm"><option value="">All metros</option>${[...IDX.metros].sort((a, b) => a.name.localeCompare(b.name)).map((m) => `<option value="${esc(m.id)}" ${m.id === st.metro ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>
        <label>Tier<select id="ht"><option value="">All tiers</option>${tiers.map((t) => `<option value="${esc(t)}" ${t === st.tier ? "selected" : ""}>${esc(tierLabel(t))}</option>`).join("")}</select></label>
      </div>
      <div class="brands" id="brands"></div>
      <h2 id="hh">Hotels</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Hotel</th><th>Brand</th><th>Metro</th><th>Area</th></tr></thead><tbody id="hbody"></tbody></table></div>`;
    function render() {
      const brands = IDX.brands.filter((b) => (!st.tier || b.t === st.tier) && (!st.metro || b.metros.includes(st.metro))).sort((a, b) => b.hotels - a.hotels);
      $("#brands").innerHTML = brands.map((b) => `<button type="button" class="brand-card" data-b="${esc(b.n)}" aria-pressed="${st.brand === b.n}"><b>${esc(b.n)}</b><span>${b.hotels} hotels in ${b.metros.length} metros</span> <span class="tier ${esc(b.t)}">${esc(tierLabel(b.t))}</span></button>`).join("");
      const needle = st.q.toLowerCase();
      const hs = IDX.hotels.filter((h) => (!st.brand || h.b === st.brand) && (!st.metro || h.m === st.metro) && (!st.tier || h.t === st.tier) && (!needle || (h.n + " " + (h.loc || "")).toLowerCase().includes(needle)));
      $("#hh").textContent = `${hs.length} hotels${st.brand ? " from " + st.brand : ""}`;
      $("#hbody").innerHTML = hs.map((h) => `<tr><td>${ext(h.url, h.n)}${h.st && h.st !== "open" ? ` <span class="tier">${esc(h.st)}</span>` : ""}</td><td>${esc(h.b)}</td><td><a href="#/metro/${esc(h.m)}">${esc(IDX.byId[h.m]?.name || h.m)}</a></td><td>${esc(h.loc || "")}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">No hotels match these filters.</td></tr>`;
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
    main.innerHTML = `
      <h1 style="margin-top:2rem">What the community votes for</h1>
      <p class="lede">Metroportal Community lets visitors vote for their favourite towers, hotels and developments. These are the aggregate counts as of ${new Date(COM.asOf).toLocaleDateString("en", { dateStyle: "long" })}. Community votes don’t change the index.</p>
      <div class="tabs" role="tablist">${scopes.map((s) => `<a class="chip" role="tab" aria-selected="${s === cur}" aria-pressed="${s === cur}" href="#/votes?r=${esc(s)}">${esc(COM.votes[s].title)}</a>`).join("")}</div>
      <h2>${esc(v.title)}</h2>
      <p class="small">${v.ballots} ballots, ${v.rows.length} entries with votes. ${esc(rk?.rule || "")} Support is the share of ballots that include an entry.</p>
      <div id="ballots">${v.rows.map((r, i) => `<div class="ballot"><span class="rank">${r.r}</span>${r.img ? `<img class="thumb" loading="lazy" src="${esc(r.img.f)}" alt="">` : "<span></span>"}<span><a href="#" data-i="${i}">${esc(r.n)}</a><div class="small">${esc(r.c)}, ${esc(r.co)}${r.h ? `, ${r.h} m` : ""}</div></span><span class="bar"><i style="width:${(r.sp / maxSp) * 100}%"></i></span><span class="num r">${fmt(r.sp, 1)}%</span></div>`).join("") || '<p class="empty">No votes yet in this ranking.</p>'}</div>
      <h2>Rules</h2><p>${esc(COM.methodology.votingLimits)}</p>
      <ul>${(COM.methodology.rankingRules || []).map((x) => `<li><p>${esc(x)}</p></li>`).join("")}</ul>
      <p class="small">To vote, visit ${ext("https://mpc.vstxx.com", "Metroportal Community")}.</p>`;
    $$("#ballots [data-i]").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      const r = v.rows[+a.dataset.i];
      const entry = COM.entries.find((x) => x.n === r.n && x.c === r.c) || { id: r.id, n: r.n, c: r.c, co: r.co, h: r.h, y: r.y, s: r.s, v: r.v, r: r.r, sp: r.sp };
      if (!IMG[entry.id] && r.img) IMG[entry.id] = [r.img];
      towerModal({ ...entry, v: r.v, r: r.r, sp: r.sp });
    }));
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
      ["Community rankings", "raw/community/rankings.csv", "CC BY 4.0"], ["Photo credits", "raw/images/credits.csv", "Per image"],
    ];
    main.innerHTML = `
      <h1 style="margin-top:2rem">Data and licences</h1>
      <p class="lede">Everything on this site comes from Metroportal’s public data mirror, model ${esc(IDX.model)}, data as of ${esc(IDX.updated)}. The research behind it draws on ${nf.format(s.sourceObservations)} observations from ${nf.format(s.distinctPublishers)} publishers.</p>
      <dl class="facts">
        <div><dt>Metros scored</dt><dd>${s.scoredMetros}</dd></div><div><dt>Countries</dt><dd>${s.countries}</dd></div>
        <div><dt>Scored components</dt><dd>${s.scoredComponents}</dd></div><div><dt>Fields per metro</dt><dd>${s.requiredFieldsPerMetro}</dd></div>
        <div><dt>Hotels tracked</dt><dd>${nf.format(s.trackedHotels)}</dd></div><div><dt>Catalogue entries</dt><dd>${nf.format(COM.entries.length)}</dd></div>
      </dl>
      <h2>Download</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Dataset</th><th>File</th><th>Licence</th></tr></thead><tbody>
        ${files.map(([n, f, l]) => `<tr><td>${esc(n)}</td><td><a href="${esc(f)}" download>${esc(f.split("/").pop())}</a></td><td>${esc(l)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="small">The large evidence registers (observations, source evidence, input register) and the JSON editions are in the ${ext("https://github.com/vstxx/metroportal-public", "original repository")}. The bundles this site loads are in <code>data/</code>.</p>
      <h2>Weights in the official model</h2>
      <ul class="plain" style="max-width:520px">${CATS.map((k) => `<li><span><i style="display:inline-block;width:10px;height:10px;background:${color(k)};border-radius:2px;margin-right:.5rem"></i>${esc(IDX.catLabels[k])}</span><span class="num">${Math.round(IDX.weights[k] * 100)}%</span></li>`).join("")}</ul>
      <h2>Licences and credit</h2>
      <p>Index data, scores, weights and methodology are © Metroportal under ${ext("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Credit: Metroportal, Metropolitan Prestige Index, model ${esc(IDX.model)}, ${ext("https://mp.vstxx.com/", "mp.vstxx.com")}.</p>
      <p>Community catalogue entries are under ${ext("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}. Most are adapted from Wikipedia building lists. This site’s reshaped copies of those files are shared under the same licence.</p>
      <p>Photos come from Wikimedia Commons. Each keeps its own licence, credited where it appears and listed in the photo credits file.</p>
      <p>Changes made here: the data was reshaped into compact bundles. Custom rankings are recomputed in your browser from the published category scores; with the official weights they match the published ranking. Third-party figures belong to their original publishers, named in the evidence files.</p>
      <h2>About this site</h2>
      <p>Metro Atlas is an independent, unofficial explorer. It is not run by or affiliated with Metroportal. For the official index, methodology and APIs, visit ${ext("https://mp.vstxx.com/", "Metroportal")}.</p>`;
  }

  function viewNotFound() {
    setTitle("Not found");
    main.innerHTML = `<h1 style="margin-top:2rem">Nothing at this address</h1><p class="lede">The page may have moved. <a href="#/">Go to the ranking</a>.</p>`;
  }

  // ---------- Boot ----------
  load().then(() => { addEventListener("hashchange", route); route(); }).catch((e) => {
    main.innerHTML = `<h1 style="margin-top:2rem">The data didn’t load</h1><p class="lede">${esc(e.message)}. Reload the page. If you opened the file directly from disk, serve the folder over HTTP instead.</p>`;
  });
})();
